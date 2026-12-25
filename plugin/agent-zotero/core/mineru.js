/* Agent-Zotero — MinerU v4 Cloud API Parser
 * Follows the exact OSS upload & nsIZipReader extraction flow verified on Zotero 11:
 *   1. POST /file-urls/batch (model_version: "vlm", enable_table/formula)
 *   2. PUT PDF bytes with Content-Type: "multipart/form-data" (Zotero.HTTP strips it
 *      so OSS presigned empty Content-Type does not 403 SignatureDoesNotMatch)
 *   3. Poll GET /extract-results/batch/{batchId} with live progress callback
 *   4. Extract full.md + images via nsIZipReader and rewrite image paths to file:// URIs
 *   5. Parse Markdown into structured blocks ready for bilingual stacked/side-by-side view
 */

(function (global) {
  "use strict";

  const Cache =
    global.CLICompanionCache ||
    (typeof require !== "undefined" ? require("./cache.js") : null);
  const RepairRules =
    global.AgentZoteroRepairRules ||
    (typeof require !== "undefined" ? require("./repair-rules.js") : null);

  const MINERU_BASE_DEFAULT = "https://mineru.net/api/v4";
  const MINERU_MAX_BYTES = 200 * 1024 * 1024;
  const MINERU_DEADLINE_MS = 600 * 1000;
  const MINERU_POLL_MS = 5 * 1000;
  const PARSER_SCHEMA_VERSION = 3;

  function sanitizeMineruText(input) {
    if (RepairRules && typeof RepairRules.applyTextRules === "function") {
      return RepairRules.applyTextRules(input);
    }
    return String(input ?? "");
  }

  function isDocTextCorrupted(doc) {
    if (!doc || !Array.isArray(doc.blocks) || !doc.blocks.length) return false;
    let body = "";
    for (const b of doc.blocks) {
      if (!b || b.type === "figure" || b.type === "code") continue;
      body += "\n" + String(b.text || "");
      if (body.length > 120000) break;
    }
    if (!body) return false;
    if (RepairRules && typeof RepairRules.detectCorruption === "function") {
      return RepairRules.detectCorruption(body).corrupted;
    }
    return false;
  }

  function tokenFilePath() {
    return global.PathUtils.join(Cache.getRootDir(), "mineru-token");
  }

  function zamTokenFilePath() {
    try {
      if (global.Zotero?.DataDirectory?.dir) {
        return global.PathUtils.join(global.Zotero.DataDirectory.dir, "zotero-agent-mcp", "mineru-token");
      }
    } catch (e) {}
    return "";
  }

  function zamMineruCacheFilePath(attKey, fp) {
    try {
      if (global.Zotero?.DataDirectory?.dir && attKey && fp) {
        return global.PathUtils.join(global.Zotero.DataDirectory.dir, "zotero-agent-mcp", "mineru", `${attKey}-${fp}.md`);
      }
    } catch (e) {}
    return "";
  }

  async function restoreToken(prefsWrapper) {
    try {
      const f = tokenFilePath();
      const zf = zamTokenFilePath();
      let saved = "";
      let zamSaved = "";
      if (await global.IOUtils.exists(f)) {
        saved = (await global.IOUtils.readUTF8(f)).trim();
      }
      if (zf && (await global.IOUtils.exists(zf))) {
        zamSaved = (await global.IOUtils.readUTF8(zf)).trim();
      }
      const cur = String(prefsWrapper.get("mineruApiToken") || "").trim();
      let zamCur = "";
      try {
        zamCur = String(global.Zotero.Prefs.get("zotero-agent-mcp.mineruToken") || "").trim();
      } catch (e) {}
      const resolved = saved || cur || zamSaved || zamCur;
      if (resolved) {
        if (cur !== resolved) prefsWrapper.set("mineruApiToken", resolved);
        if (zamCur !== resolved) {
          try { global.Zotero.Prefs.set("zotero-agent-mcp.mineruToken", resolved); } catch (e) {}
        }
        if (saved !== resolved) {
          await Cache.ensureDir(Cache.getRootDir());
          await global.IOUtils.writeUTF8(f, resolved);
        }
      }
    } catch (e) {}
  }

  async function saveToken(value, prefsWrapper) {
    const tok = String(value || "").trim();
    if (prefsWrapper) prefsWrapper.set("mineruApiToken", tok);
    try {
      if (global.Zotero?.AgentMCP && typeof global.Zotero.AgentMCP.setMineruToken === "function") {
        await global.Zotero.AgentMCP.setMineruToken(tok);
      } else {
        try { global.Zotero.Prefs.set("zotero-agent-mcp.mineruToken", tok); } catch (e) {}
      }
    } catch (e) {}
    try {
      await Cache.ensureDir(Cache.getRootDir());
      const f = tokenFilePath();
      if (tok) {
        await global.IOUtils.writeUTF8(f, tok);
      } else {
        await global.IOUtils.remove(f, { ignoreAbsent: true });
      }
    } catch (e) {}
    return tok;
  }

  function randomStr(len = 6) {
    return Math.random().toString(36).slice(2, 2 + len);
  }

  async function fingerprint(filePath) {
    const stat = await global.IOUtils.stat(filePath);
    return `${stat.size}-${Math.round(stat.lastModified || 0)}`;
  }

  function responseError(res) {
    let data = null;
    try {
      data = JSON.parse(res.responseText);
    } catch (e) {}
    if (res.status === 401 || res.status === 403) {
      return new Error("MinerU API Key 无效或已过期，请在 设置 → Agent-Zotero 中检查。");
    }
    if (!data) {
      return new Error(`MinerU 返回异常 HTTP ${res.status}`);
    }
    return new Error(`MinerU 错误：${data.msg || "code " + data.code}`);
  }

  async function mineruPost(base, path, payload, token) {
    const res = await global.Zotero.HTTP.request("POST", base + path, {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      timeout: 30000,
      successCodes: false,
      errorDelayMax: 0,
    });
    let data = null;
    try {
      data = JSON.parse(res.responseText);
    } catch (e) {}
    if (data && data.code === 0) return data.data || {};
    throw responseError(res);
  }

  async function mineruGet(base, path, token) {
    const res = await global.Zotero.HTTP.request("GET", base + path, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 30000,
      successCodes: false,
      errorDelayMax: 0,
    });
    let data = null;
    try {
      data = JSON.parse(res.responseText);
    } catch (e) {}
    if (data && data.code === 0) return data.data || {};
    throw responseError(res);
  }

  async function extractZipMarkdown(zipPath, destDir) {
    const tmpDir = global.PathUtils.join(Cache.getRootDir(), "_tmp", `mz_${Date.now()}_${randomStr()}`);
    await Cache.ensureDir(tmpDir);
    const reader = global.Cc["@mozilla.org/libjar/zip-reader;1"].createInstance(
      global.Ci.nsIZipReader,
    );
    try {
      reader.open(global.Zotero.File.pathToFile(zipPath));
      let chosen = null;
      let contentListEntry = null;
      const images = [];
      const entries = reader.findEntries("*");
      while (entries.hasMore()) {
        const name = entries.getNext();
        if (name.includes("__MACOSX")) continue;
        if (name === "full.md" || name.endsWith("/full.md")) {
          chosen = name;
          continue;
        }
        if (!contentListEntry && /_content_list\.json$/i.test(name)) {
          contentListEntry = name;
          continue;
        }
        if (!chosen && /\.md$/i.test(name)) chosen = name;
        if (/\.(png|jpe?g|webp|gif|bmp|svg|tiff?)$/i.test(name)) {
          images.push(name);
        }
      }
      if (!chosen && !contentListEntry) {
        throw new Error("MinerU 返回的压缩包中未找到 Markdown 或 content_list.json");
      }

      let md = "";
      if (chosen) {
        const outMd = global.PathUtils.join(tmpDir, "full.md");
        reader.extract(chosen, global.Zotero.File.pathToFile(outMd));
        md = await global.IOUtils.readUTF8(outMd);
      }

      let contentList = null;
      if (contentListEntry) {
        try {
          const outCl = global.PathUtils.join(tmpDir, "content_list.json");
          reader.extract(contentListEntry, global.Zotero.File.pathToFile(outCl));
          const parsed = JSON.parse(await global.IOUtils.readUTF8(outCl));
          if (Array.isArray(parsed)) contentList = parsed;
        } catch (e) {
          contentList = null;
        }
      }

      const imageUriMap = {};
      let figCount = 0;
      if (destDir && images.length) {
        const imgDir = global.PathUtils.join(destDir, "images");
        await Cache.ensureDir(imgDir);
        for (const name of images) {
          const base = name.split("/").pop();
          if (!base) continue;
          const target = global.PathUtils.join(imgDir, base);
          try {
            reader.extract(name, global.Zotero.File.pathToFile(target));
            const uri = global.Services.io.newFileURI(global.Zotero.File.pathToFile(target)).spec;
            imageUriMap[base] = uri;
            md = md.split(`images/${base}`).join(uri);
            md = md.split(`(${base})`).join(`(${uri})`);
            md = md.split(`"${base}"`).join(`"${uri}"`);
            figCount++;
          } catch (e) {}
        }
      }
      return { markdown: md, contentList, imageUriMap, figureCount: figCount };
    } finally {
      try {
        reader.close();
      } catch (e) {}
      await global.IOUtils.remove(tmpDir, { recursive: true, ignoreAbsent: true }).catch(() => {});
    }
  }

  async function downloadZip(url, destDir) {
    const tmpDir = global.PathUtils.join(Cache.getRootDir(), "_tmp");
    await Cache.ensureDir(tmpDir);
    const tmp = global.PathUtils.join(tmpDir, `mineru_${Date.now()}_${randomStr()}.zip`);
    try {
      if (typeof global.Zotero.HTTP.download === "function") {
        await global.Zotero.HTTP.download(url, tmp, { timeout: 0, successCodes: [200], errorDelayMax: 0 });
      } else {
        const res = await global.Zotero.HTTP.request("GET", url, {
          responseType: "arraybuffer",
          timeout: 0,
          successCodes: false,
          errorDelayMax: 0,
        });
        if (res.status !== 200 || !res.response) {
          throw new Error(`下载 MinerU 结果失败（HTTP ${res.status}）`);
        }
        await global.IOUtils.write(tmp, new Uint8Array(res.response));
      }
      return await extractZipMarkdown(tmp, destDir);
    } finally {
      await global.IOUtils.remove(tmp, { recursive: true, ignoreAbsent: true }).catch(() => {});
    }
  }

  function markdownToBlocks(rawMd, totalPages = 1) {
    const src = String(rawMd || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = src.split("\n");
    const rawChunks = [];
    let i = 0;
    let curPage = 1;
    let curSection = "";

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        i++;
        continue;
      }

      // Page marker if present
      const pm = trimmed.match(/^<!--\s*p\.?\s*(\d+)\s*-->$/i);
      if (pm) {
        curPage = parseInt(pm[1], 10) || curPage;
        i++;
        continue;
      }

      // Fenced code block
      if (trimmed.startsWith("```")) {
        const buf = [lines[i]];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          buf.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          buf.push(lines[i]);
          i++;
        }
        rawChunks.push({ type: "code", md: buf.join("\n"), text: buf.join("\n"), page: curPage, section: curSection });
        continue;
      }

      // Display math $$...$$
      if (trimmed.startsWith("$$")) {
        const buf = [lines[i]];
        if (!(trimmed.endsWith("$$") && trimmed.length > 4)) {
          i++;
          while (i < lines.length && !lines[i].trim().endsWith("$$")) {
            buf.push(lines[i]);
            i++;
          }
          if (i < lines.length) buf.push(lines[i]);
        }
        i++;
        const txt = buf.join("\n");
        rawChunks.push({ type: "paragraph", md: txt, text: txt, page: curPage, section: curSection });
        continue;
      }

      // HTML table emitted by MinerU or GFM pipe table
      if (/^<table[\s>]/i.test(trimmed)) {
        const buf = [lines[i]];
        i++;
        while (i < lines.length && !/<\/table>/i.test(lines[i - 1])) {
          buf.push(lines[i]);
          i++;
        }
        const txt = buf.join("\n");
        rawChunks.push({ type: "table", md: txt, text: txt.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), page: curPage, section: curSection });
        continue;
      }
      if (trimmed.includes("|") && i + 1 < lines.length && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(lines[i + 1].trim())) {
        const buf = [lines[i], lines[i + 1]];
        i += 2;
        while (i < lines.length && lines[i].trim().includes("|")) {
          buf.push(lines[i]);
          i++;
        }
        const txt = buf.join("\n");
        rawChunks.push({ type: "table", md: txt, text: txt, page: curPage, section: curSection });
        continue;
      }

      // Heading
      const hm = trimmed.match(/^(#{1,6})\s+(.*)$/);
      if (hm) {
        const level = Math.min(3, hm[1].length);
        const text = hm[2].trim();
        curSection = text;
        rawChunks.push({ type: "heading", level, md: trimmed, text, page: curPage, section: curSection });
        i++;
        continue;
      }

      // Standalone image
      if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)) {
        rawChunks.push({ type: "figure", md: trimmed, text: trimmed, page: curPage, section: curSection });
        i++;
        continue;
      }

      // Paragraph accumulation
      const pBuf = [trimmed];
      i++;
      while (i < lines.length) {
        const nx = lines[i].trim();
        if (
          !nx ||
          nx.startsWith("#") ||
          nx.startsWith("```") ||
          nx.startsWith("$$") ||
          /^<table[\s>]/i.test(nx) ||
          /^!\[[^\]]*\]\(/.test(nx) ||
          /^<!--\s*p\.?\s*\d+/i.test(nx)
        ) {
          break;
        }
        pBuf.push(nx);
        i++;
      }
      const text = sanitizeMineruText(pBuf.join("\n").trim());
      const type = /^[-*+]\s+/.test(text) || /^\d+[.)]\s+/.test(text) ? "list" : text.startsWith(">") ? "quote" : "paragraph";
      rawChunks.push({ type, md: text, text, page: curPage, section: curSection });
    }

    const blocks = rawChunks.map((c, idx) => {
      const entry = {
        id: `b${String(idx + 1).padStart(4, "0")}`,
        page: c.page,
        type: c.type,
        text: c.text,
        md: c.md,
      };
      if (c.section) entry.section = c.section;
      if (c.level) entry.level = c.level;
      return entry;
    });

    const titleGuess = (blocks.find((b) => b.type === "heading" && b.level === 1) || {}).text || "";
    const hasTables = blocks.some((b) => b.type === "table");

    return cleanParsedDoc(
      {
        engine: "mineru",
        pages: totalPages,
        totalPages,
        hasTables,
        titleGuess,
        blocks,
        markdown: src,
      },
      { reindex: true },
    );
  }

  const IGNORED_MINERU_TYPES = new Set([
    "header",
    "footer",
    "page_number",
    "page_header",
    "page_footer",
    "aside_text",
    "discarded",
  ]);
  const REF_HEADING_RE = /^(?:\d+(?:\.\d+)*\.?\s*)?[\[【（(]?\s*(references|bibliography|works\s+cited|literature\s+cited|参考文献|引用文献)\s*[\]】）)]?\s*[:：]?$/i;
  const CNKI_WATERMARK_RE =
    (RepairRules && RepairRules.WATERMARK_PATTERNS && RepairRules.WATERMARK_PATTERNS.cnkiCopyright) ||
    /(?:\(C\)|©)\s*199\d[-–—. ]*202\d\s*China Academic Journal Electronic Publishing House[\s\S]*$/i;
  const SENTENCE_END_RE = /[.!?:;)"”’\]。！？：；」』）】]$/;

  function isNoiseFurniture(raw) {
    if (RepairRules && typeof RepairRules.isNoiseFurnitureLine === "function") {
      return RepairRules.isNoiseFurnitureLine(raw);
    }
    const t = String(raw || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!t) return false;
    if (/^[（(【\[〔]?\s*(?:下转|上接|转第|接第)\s*第?\s*\d{1,4}\s*页\s*[）)】\]〕]?$/.test(t)) return true;
    return (
      t.length < 360 &&
      (CNKI_WATERMARK_RE.test(t) ||
        /(?:This\s+content\s+downloaded\s+from\s+\S+\s+on\b|All\s+use\s+subject\s+to\s+[^\n]{0,100}Terms\s+and\s+Conditions\b)/i.test(t))
    );
  }

  function hasCitationYear(text) {
    return /(?:18|19|20)\d{2}[a-z]?/.test(String(text || ""));
  }

  function isExplicitSuperscriptFootnoteLine(text) {
    const t = String(text || "").trim();
    if (!t) return false;
    const m =
      t.match(/^\$\^\s*\{?\s*(\d{1,3}|[①-⑳]|\\?[*＊∗†‡])\s*\}?\s*\$\s*([\s\S]+)$/) ||
      t.match(/^<sup[^>]*>\s*(\d{1,3}|[①-⑳]|\\?[*＊∗\uf02a†‡])\s*<\/sup>\s*([\s\S]+)$/i) ||
      t.match(/^([¹²³⁴⁵⁶⁷⁸⁹⁰]{1,3}|[∗†‡])\s+([A-Z\u3400-\u9fff][\s\S]+)$/);
    if (!m) return false;
    const tok = m[1];
    const rest = m[2].trim();
    if (!rest || /^[=<>+\-×÷\d]/.test(rest)) return false;
    if (/^\d+$/.test(tok)) {
      const n = parseInt(tok, 10);
      if (n < 1 || n > 250) return false;
    }
    return true;
  }

  function isNotesHeading(raw) {
    if (RepairRules && typeof RepairRules.isNotesHeading === "function") {
      return RepairRules.isNotesHeading(raw);
    }
    return /^(?:注释|尾注|注解|注脚|endnotes?|notes?|footnotes?)\s*[:：]?$/i.test(String(raw || "").trim());
  }

  function isRefBoilerplateSubheading(raw) {
    if (RepairRules && typeof RepairRules.isReferenceBoilerplateSubheading === "function") {
      return RepairRules.isReferenceBoilerplateSubheading(raw);
    }
    return /^All\s+[A-Za-z][A-Za-z0-9\s&-]{0,40}\s+publications\s+are\s+available\s+at\b/i.test(String(raw || "").trim());
  }

  function isCircledFootnoteLine(raw, options = {}) {
    if (RepairRules && typeof RepairRules.isCircledFootnoteLine === "function") {
      return RepairRules.isCircledFootnoteLine(raw, options);
    }
    return /^[①-⑳]\s*\S/.test(String(raw || "").replace(/^>\s*/, "").trim());
  }

  function isFootnoteQuoteLine(raw) {
    if (RepairRules && typeof RepairRules.isFootnoteQuoteLine === "function") {
      return RepairRules.isFootnoteQuoteLine(raw);
    }
    const t = String(raw || "").replace(/^>\s*/, "").trim();
    if (!t) return false;
    if (isCircledFootnoteLine(t)) return true;
    if (/^(?:\\?\*|∗|†|‡)\s*[A-Z\u3400-\u9fff]/.test(t)) return true;
    const nm = t.match(/^(\d{1,3})\s+[A-Z]/);
    return Boolean(nm && parseInt(nm[1], 10) >= 1 && parseInt(nm[1], 10) <= 250);
  }

  function isBioOrMetaLine(raw) {
    if (RepairRules && typeof RepairRules.isBioOrMetaLine === "function") {
      return RepairRules.isBioOrMetaLine(raw);
    }
    return /^(?:DOI\s*[:：]\s*10\.\d{4,}\/|数据来源\s*[:：]|资料来源\s*[:：]|【?责任编辑[:：]|作者简介[:：])/.test(String(raw || "").trim());
  }

  function isBareUrlLine(raw) {
    const t = String(raw || "").trim();
    return /^https?:\/\/\S+(?:\s+\(accessed\b[^)]{0,40}\))?[.,;]?$/i.test(t);
  }

  function splitGluedCircledFootnotes(raw) {
    const src = String(raw || "").trim();
    if (!src || !/[①-⑳]/.test(src)) return [src];
    // Never split questionnaire choice lists (e.g. "① 是 ② 否")
    if (/^[①-⑳]\s*[^。\n；！？]{1,16}\s+[②-⑳]\s*[^。\n；！？]{1,16}(?:\s|$)/.test(src)) return [src];
    // Split on newlines before a circled digit, and after sentence-ending punctuation before ②-⑳
    const parts = [];
    for (const line of src.split(/\r?\n+\s*(?=[①-⑳])/)) {
      const sub = line
        .split(/(?<=[。；！？])\s*(?=[②-⑳](?:\s|[\u3400-\u9fffA-Za-z《“‘「]))/)
        .map((x) => x.trim())
        .filter(Boolean);
      for (const s of sub) parts.push(s);
    }
    return parts.length >= 2 && parts.every((p) => p.length >= 4) ? parts : [src];
  }

  function computeTitleGuess(blocks, fallback = "") {
    const h1 = (blocks || []).find((b) => b && b.type === "heading" && b.level === 1);
    let raw = (h1 && h1.text) || "";
    if (!raw && !fallback) {
      const first = (blocks || [])[0];
      if (
        first &&
        first.type === "heading" &&
        first.text &&
        first.text.length >= 4 &&
        !isRefHeading(first.text) &&
        !isNotesHeading(first.text) &&
        !isNoiseFurniture(first.text)
      ) {
        raw = first.text;
      }
    }
    return stripTitleFootnoteMarker(String(raw || fallback || "").replace(/\\\*/g, "*"));
  }

  function stripTitleFootnoteMarker(raw) {
    return String(raw || "")
      .replace(/(?:\$\^\{[^}]*\}\$|<sup>[^<]*<\/sup>|\\\*|[*∗†‡]|\[\s*(?:\d{1,2}|[*∗†‡])\s*\])+\s*$/gi, "")
      .trim();
  }

  function isRefHeading(raw) {
    if (RepairRules && typeof RepairRules.isReferenceHeading === "function") {
      return RepairRules.isReferenceHeading(raw);
    }
    return REF_HEADING_RE.test(String(raw || "").trim());
  }

  function isRefSubheading(raw) {
    if (RepairRules && typeof RepairRules.isReferenceSubheading === "function") {
      return RepairRules.isReferenceSubheading(raw);
    }
    return /^(?:中文文献|英文文献|外文文献|中文|英文|chinese|english)\s*[:：]?$/i.test(String(raw || "").trim());
  }

  function isRefStopMarker(raw) {
    if (RepairRules && typeof RepairRules.isReferenceStopMarker === "function") {
      return RepairRules.isReferenceStopMarker(raw);
    }
    return /^(?:appendix|附录|acknowledg|致谢|bio\b|biographical|author|作者简介|作者单位|责任编辑)/i.test(
      String(raw || "").replace(/^[\s（(【\[]+/, "").trim(),
    );
  }

  function matchInlineRefStart(line) {
    if (RepairRules && typeof RepairRules.matchInlineRefStart === "function") {
      return RepairRules.matchInlineRefStart(line);
    }
    const clean = String(line || "").replace(/<[^>]+>/g, "").trim();
    const en = clean.match(/^(REFERENCES|BIBLIOGRAPHY|WORKS\s+CITED|LITERATURE\s+CITED)\s+([A-Z][A-Za-zÀ-ÿ'`-]+(?:,\s+[A-Z]|\s+[A-Z]\.|\s+&\s+).*)$/);
    if (en) return en[2].trim();
    const zh = clean.match(/^(?:主\s*要\s*)?参\s*考\s*文\s*献\s*[:：]\s*(.{6,})$/);
    if (zh) return zh[1].trim();
    return null;
  }

  function normMatchText(s) {
    return String(s || "")
      .replace(/<[^>]+>/g, "")
      .replace(/[`*_~\\]/g, "")
      .replace(/[\s\u3000\u00a0,.;:!?'"“”‘’()（）\[\]【】{}《》、。；：，．·—–\-]/g, "")
      .toLowerCase();
  }

  function buildNormBlob(blocks) {
    const parts = [];
    for (const b of blocks || []) {
      if (!b) continue;
      const n = normMatchText(b.text || b.md || "");
      if (n) parts.push(n);
    }
    return parts.join("\n");
  }

  // Shift-invariant substring probe coverage (immune to 1-char offset shifts from AI proofreading!)
  function blobCoverage(text, blob, probeLen = 14, maxProbes = 20) {
    const n = normMatchText(text);
    if (!n) return 1;
    if (!blob) return 0;
    if (n.length <= probeLen) {
      return blob.includes(n) ? 1 : 0;
    }
    const maxStart = n.length - probeLen;
    const count = Math.min(maxProbes, Math.max(3, Math.floor(maxStart / Math.max(4, Math.floor(probeLen / 2))) + 1));
    let hit = 0;
    for (let i = 0; i < count; i++) {
      const pos = count === 1 ? 0 : Math.floor((i * maxStart) / (count - 1));
      if (blob.includes(n.slice(pos, pos + probeLen))) hit++;
    }
    return hit / count;
  }

  function isTocLeaderLine(t) {
    return /(?:…\s*){3,}|\.{6,}/.test(t) && /\(\s*\d{1,4}\s*\)\s*$/.test(t);
  }

  function looksLikeCitationLine(line) {
    const t = String(line || "").replace(/<[^>]+>/g, "").trim();
    if (t.length < 22 || t.length > 600) return false;
    if (isTocLeaderLine(t) || isRefStopMarker(t)) return false;
    if (/^(?:Table|Fig\.?|Figure|Panel|Appendix\s+Table)\s+\d*\b/i.test(t)) return false;
    // Exclude body prose containing LaTeX math or obvious section-explanation phrases
    if (t.includes("$") || /\\(?:mathrm|textbf|begin|frac|sum|alpha|beta)/.test(t)) return false;
    if (/(?:本文|本研究|我们参照|具体测度|实证结果|回归模型|调查发现)/.test(t)) return false;
    if (!/(?:18|19|20)\d{2}[a-z]?/.test(t)) return false;
    return /^(?:\[\d{1,3}\]|\d{1,3}[.．、]\s*(?:[A-Z]|[\u3400-\u9fff]{2,5}[，,、．.])|[A-Z][A-Za-zÀ-ÿ'`-]+,\s+[A-Z]|[\u3400-\u9fff]{2,5}[，,、．.])/.test(t);
  }

  function normalizeHeaderKey(text) {
    return String(text || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/\b\d+\b/g, "#")
      .replace(/^#+\s*/, "");
  }

  function isStandalonePageNumber(text) {
    const t = String(text || "").trim();
    if (!t || t.length > 24) return false;
    return /^(?:page\s*)?\d{1,4}(?:\s*\/\s*\d{1,4})?$/i.test(t) || /^[-–—]\s*\d{1,4}\s*[-–—]$/.test(t);
  }

  const SKIPPABLE_INTERVENING_TYPES = new Set(["footnote", "figure", "table", "quote"]);
  const CITATION_FULL_END_RE = /[.!?。”’」』】]$/;

  function getUnclosedCitationParen(text) {
    const s = String(text || "").trim();
    if (s.length < 15 || CITATION_FULL_END_RE.test(s)) return null;
    const stack = [];
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "(" || ch === "（") {
        stack.push({ ch, pos: i });
      } else if (ch === ")" || ch === "）") {
        // Pop interchangeably so OCR/typo mixed （...) never leaves phantom unclosed depth
        if (stack.length) stack.pop();
      }
    }
    if (!stack.length) return null;
    const top = stack[stack.length - 1];
    const tail = s.slice(top.pos + 1).trim();
    if (!tail || tail.length > 420) return null;
    const hasYear = /(?:18|19|20)\d{2}[a-z]?/.test(tail);
    const hasContTail = /(?:[,，;；:：]|\b(?:and|or)|&|[和与及、])$/i.test(tail);
    if (!hasYear && !hasContTail) return null;
    return { openCh: top.ch, tail };
  }

  function isCitationContinuationHead(text, openInfo) {
    const s = String(text || "").trim();
    if (!s || !openInfo) return false;
    const limit = Math.min(s.length, 160);
    let depth = 1;
    let closePos = -1;
    for (let i = 0; i < limit; i++) {
      const ch = s[i];
      if (ch === "(" || ch === "（") depth++;
      else if (ch === ")" || ch === "）") {
        depth--;
        if (depth === 0) {
          closePos = i;
          break;
        }
      }
    }
    if (closePos < 0) return false;
    const beforeClose = s.slice(0, closePos).trim();
    if (!beforeClose) return false;
    if (!/(?:18|19|20)\d{2}[a-z]?/.test(openInfo.tail + " " + beforeClose)) return false;
    // Direct year continuation, page number continuation, pp./et al., or Author[, ]YYYY
    if (/^(?:18|19|20)\d{2}[a-z]?(?:[\s,.;:；，]|$)/.test(beforeClose)) return true;
    if (/^(?:[ivxlcdm]+|\d{1,4})(?:\s*[-–—]\s*(?:[ivxlcdm]+|\d{1,4}))?$/i.test(beforeClose)) return true;
    if (/^(?:pp?\.\s*\d+|et\s+al\.?\s*[,，]?\s*(?:18|19|20)\d{2})/i.test(beforeClose)) return true;
    if (/^[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\-]+(?:\s+(?:et\s+al\.?(?=[\s,.;:；，]|$)|(?:and|&|van|von|de|der|la|le|di|du|da)\b)|\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\-]+){0,8}\s*[,，:：]?\s*(?:18|19|20)\d{2}[a-z]?/i.test(beforeClose)) return true;
    if (/^[\u3400-\u9fff]{2,5}(?:[、，,和与及等]{1,2}[\u3400-\u9fff]{2,5})*\s*[,，:：]?\s*(?:18|19|20)\d{2}/.test(beforeClose)) return true;
    return false;
  }

  function joinSplitParagraphs(prevText, nextText) {
    const a = String(prevText || "").trimEnd();
    const b = String(nextText || "").trimStart();
    if (!a) return b;
    if (!b) return a;
    if (/[a-zA-Z]-$/.test(a) && !a.endsWith("--") && /^[a-z]/.test(b)) {
      return a.slice(0, -1) + b;
    }
    const cjkA = /[\u3400-\u9fff]$/.test(a);
    const cjkB = /^[\u3400-\u9fff]/.test(b);
    return cjkA && cjkB ? a + b : `${a} ${b}`;
  }

  function findHeadinglessNumberedRefStart(lines) {
    const startSearch = Math.floor(lines.length * 0.15);
    // C1: [1] ... [2] ...
    for (let i = startSearch; i < lines.length; i++) {
      if (!/^\[1\]\s+\S/.test(lines[i].trim())) continue;
      let hits = 1;
      let saw2 = false;
      for (let j = i + 1; j < Math.min(lines.length, i + 160); j++) {
        const tj = lines[j].trim();
        if (/^\[2\]\s+\S/.test(tj)) saw2 = true;
        if (/^\[\d{1,3}\]\s+\S/.test(tj)) hits++;
        if (saw2 && hits >= 4) return { index: i, mode: "bracketed" };
      }
    }
    // C2: 1. / 1． / 1、 Author ... year
    for (let i = Math.floor(lines.length * 0.25); i < lines.length; i++) {
      const ti = lines[i].trim();
      if (!/^1\s*[.．、]\s*\S/.test(ti) || !/(?:18|19|20)\d{2}/.test(ti)) continue;
      let hits = 1;
      let saw2 = false;
      for (let j = i + 1; j < Math.min(lines.length, i + 120); j++) {
        const tj = lines[j].trim();
        if (/^2\s*[.．、]\s*\S/.test(tj) && /(?:18|19|20)\d{2}/.test(tj)) saw2 = true;
        if (/^\d{1,3}\s*[.．、]\s*\S/.test(tj) && /(?:18|19|20)\d{2}/.test(tj)) hits++;
        if (saw2 && hits >= 4) return { index: i, mode: "dotted" };
      }
    }
    // D: Author-year cluster (>=5 consecutive citation-shaped lines)
    let runStart = -1;
    let runCount = 0;
    for (let i = Math.floor(lines.length * 0.2); i < lines.length; i++) {
      const tj = lines[i].trim();
      if (!tj || /^<!--[\s\S]*-->$/.test(tj) || isStandalonePageNumber(tj)) continue;
      if (looksLikeCitationLine(tj)) {
        if (runStart === -1) runStart = i;
        runCount++;
        if (runCount >= 5) return { index: runStart, mode: "author-year" };
      } else {
        runStart = -1;
        runCount = 0;
      }
    }
    return null;
  }

  function extractReferencesFromMarkdown(fullMd, startPage = 1, sectionTitle = "REFERENCES") {
    const src = String(fullMd || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!src.trim()) return [];
    const lines = src.split("\n");
    let refStart = -1;
    let firstOverride = "";
    let mode = "heading";

    // Strategy A1: explicit Markdown heading matching normalized isRefHeading
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].trim().match(/^#{1,6}\s+(.*)$/);
      if (m && isRefHeading(m[1])) {
        refStart = i + 1;
        mode = "heading";
        break;
      }
    }
    // Strategy A2: standalone short non-# line matching isRefHeading (e.g. **References**)
    if (refStart === -1) {
      for (let i = Math.floor(lines.length * 0.15); i < lines.length; i++) {
        const t = lines[i].trim();
        if (t && t.length <= 64 && !t.startsWith("#") && isRefHeading(t)) {
          refStart = i + 1;
          mode = "heading";
          break;
        }
      }
    }
    // Strategy B: inline headingless start (e.g. "REFERENCES Abraham, M., ..." or "参考文献：...")
    if (refStart === -1) {
      for (let i = Math.floor(lines.length * 0.1); i < lines.length; i++) {
        const rest = matchInlineRefStart(lines[i]);
        if (rest) {
          refStart = i + 1;
          firstOverride = rest;
          mode = "inline";
          break;
        }
      }
    }
    // Strategy C/D: headingless numbered ([1]..[N] / 1..N) or author-year cluster
    if (refStart === -1) {
      const found = findHeadinglessNumberedRefStart(lines);
      if (found) {
        refStart = found.index;
        mode = found.mode;
      }
    }
    if (refStart === -1) return [];

    const refs = [];
    let buf = [];
    const flush = () => {
      const entry = sanitizeMineruText(buf.join(" "))
        .replace(CNKI_WATERMARK_RE, "")
        .replace(/\s+/g, " ")
        .trim();
      buf = [];
      if (!entry) return;
      if (isStandalonePageNumber(entry)) return;
      if (isNoiseFurniture(entry) || isRefHeading(entry)) return;
      if (/^#{1,6}\s+/.test(entry)) return;
      if (entry.length < 8) return;
      refs.push({
        type: "reference",
        page: startPage,
        section: sectionTitle,
        text: entry,
        md: entry,
      });
    };

    if (firstOverride) {
      buf.push(firstOverride);
      flush();
    }

    const tail = lines.slice(refStart);
    let stoppedAtIndex = refStart + tail.length;
    for (let k = 0; k < tail.length; k++) {
      const t = tail[k].trim();
      if (!t) {
        flush();
        continue;
      }
      if (/^<!--[\s\S]*-->$/.test(t)) continue;
      if (/^#{1,6}\s+/.test(t)) {
        const hm = t.replace(/^#{1,6}\s+/, "").trim();
        if (isRefSubheading(hm)) {
          flush();
          continue;
        }
        // Any top-level or non-ref-subheading heading ends reference classification (subsequent blocks stay intact!)
        flush();
        stoppedAtIndex = refStart + k;
        break;
      }
      if (/^<table[\s>]/i.test(t)) {
        flush();
        stoppedAtIndex = refStart + k;
        break;
      }
      if (/^!\[[^\]]*\]\(/.test(t) || /^(?:Figure|Fig\.?|Table|Panel|Appendix\s+Table)\s+\d+(?:[:.\s]|$)/i.test(t)) {
        if (refs.length >= 3) {
          flush();
          stoppedAtIndex = refStart + k;
          break;
        }
        continue;
      }
      if (isRefStopMarker(t)) {
        flush();
        stoppedAtIndex = refStart + k;
        break;
      }
      if (isNoiseFurniture(t) || (CNKI_WATERMARK_RE.test(t) && t.length < 180)) {
        flush();
        continue;
      }
      // Split compact numbered entries emitted without blank lines
      if (
        buf.length &&
        ((mode === "bracketed" && /^\[\d{1,3}\]\s+\S/.test(t)) ||
          (mode === "dotted" && /^\d{1,3}\s*[.．、]\s*\S/.test(t)) ||
          /^\[\d{1,3}\]\s+[A-Z\u3400-\u9fff]/.test(t) ||
          /^\d{1,3}\s*[.．]\s+[A-Z\u3400-\u9fff]/.test(t))
      ) {
        flush();
      }
      buf.push(t);
    }
    flush();

    // Attach non-persistent metadata for caller anchor detection
    const anchorLine = (() => {
      for (let i = Math.max(0, refStart - (firstOverride ? 2 : 2)); i >= Math.max(0, refStart - 12); i--) {
        const lt = sanitizeMineruText(lines[i] || "").trim();
        if (lt && !/^<!--/.test(lt) && !isRefHeading(lt) && normMatchText(lt).length >= 12) {
          return lt;
        }
      }
      return "";
    })();
    refs._anchorBefore = anchorLine;
    refs._anchorAfter = (() => {
      for (let i = stoppedAtIndex; i < Math.min(lines.length, stoppedAtIndex + 10); i++) {
        const lt = sanitizeMineruText(lines[i] || "").trim();
        if (lt && !/^<!--/.test(lt) && normMatchText(lt).length >= 10) {
          return lt;
        }
      }
      return "";
    })();
    return refs;
  }

  function reconcileMissingReferences(blocks, fullMd) {
    if (!Array.isArray(blocks) || !blocks.length || !fullMd) {
      return { blocks, recoveredRefs: 0, upgradedRefs: 0 };
    }
    let refIdx = -1;
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      if (!b) continue;
      if (b.type === "heading" && isRefHeading(b.text)) {
        refIdx = i;
        break;
      }
    }
    if (refIdx === -1) {
      for (let i = blocks.length - 1; i >= Math.floor(blocks.length * 0.15); i--) {
        const b = blocks[i];
        if (!b || b.type === "figure" || b.type === "table") continue;
        const bt = String(b.text || "").trim();
        if (bt.length <= 64 && isRefHeading(bt)) {
          refIdx = i;
          break;
        }
      }
    }

    const sectionTitle = (refIdx !== -1 && blocks[refIdx].text) || "参考文献";
    const startPage = (refIdx !== -1 && blocks[refIdx].page) || (blocks[blocks.length - 1] && blocks[blocks.length - 1].page) || 1;
    const recovered = extractReferencesFromMarkdown(fullMd, startPage, sectionTitle);
    if (recovered.length < 2) {
      return { blocks, recoveredRefs: 0, upgradedRefs: 0 };
    }

    // Coverage check: compare every extracted md reference against ALL blocks currently in doc
    const docBlob = buildNormBlob(blocks);
    const mdRefNorms = recovered.map((r) => normMatchText(r.text));
    const mdBlob = buildNormBlob(recovered);
    let mdTotalChars = 0;
    let coveredChars = 0;
    let coveredCount = 0;
    for (let i = 0; i < recovered.length; i++) {
      const n = mdRefNorms[i];
      mdTotalChars += n.length;
      const cov = blobCoverage(recovered[i].text, docBlob, 14, 16);
      if (cov >= 0.6) {
        coveredCount++;
        coveredChars += n.length;
      } else {
        coveredChars += Math.round(n.length * cov);
      }
    }
    const charRatio = mdTotalChars ? coveredChars / mdTotalChars : 1;
    const countRatio = coveredCount / recovered.length;
    if (charRatio >= 0.72 && countRatio >= 0.72) {
      return { blocks, recoveredRefs: 0, upgradedRefs: 0 };
    }

    // Determine insertion point & identify any truncated/orphan ref stubs to replace (never drop real prose!)
    let maxNum = blocks.length;
    for (const b of blocks) {
      const m = b && b.id && String(b.id).match(/^b(\d+)$/i);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }

    let insertAt = -1;
    let needSyntheticHeading = false;
    if (refIdx !== -1) {
      insertAt = refIdx + 1;
    } else {
      // Try anchoring right after the block matching full.md line before refs
      if (recovered._anchorBefore) {
        const aNorm = normMatchText(recovered._anchorBefore);
        const needle = aNorm.slice(0, Math.min(28, aNorm.length));
        if (needle.length >= 10) {
          for (let i = blocks.length - 1; i >= 0; i--) {
            if (normMatchText(blocks[i].text).includes(needle)) {
              insertAt = i + 1;
              break;
            }
          }
        }
      }
      // Or right before the block matching full.md line after refs (e.g. Authors' Biographies)
      if (insertAt === -1 && recovered._anchorAfter) {
        const aNorm = normMatchText(recovered._anchorAfter);
        const needle = aNorm.slice(0, Math.min(24, aNorm.length));
        if (needle.length >= 8) {
          for (let i = blocks.length - 1; i >= 0; i--) {
            if (normMatchText(blocks[i].text).includes(needle)) {
              insertAt = i;
              break;
            }
          }
        }
      }
      if (insertAt === -1) insertAt = blocks.length;
      needSyntheticHeading = true;
    }

    // Recompute startPage from actual anchor position when no existing ref heading was found
    // (prevents p.64/p.51 trailing tables from stamping their page onto earlier References, e.g. XVI83NI8 / LDSIJWWS)
    let resolvedStartPage = startPage;
    if (refIdx === -1 && insertAt < blocks.length) {
      const anchorBlk = blocks[Math.max(0, insertAt - 1)];
      if (anchorBlk && anchorBlk.page) {
        resolvedStartPage = anchorBlk.page;
      }
    }

    // Replace only blocks that strictly belong to the truncated/orphan reference set
    const isRefStub = (b, idx) => {
      if (!b || b.type === "figure" || b.type === "table" || b.type === "heading") return false;
      if (idx < Math.max(0, insertAt - 1)) return false;
      const bn = normMatchText(b.text);
      if (!bn) return false;
      if (b.type === "reference") return blobCoverage(b.text, mdBlob, 12, 12) >= 0.5;
      // Short orphan stub like "Isidore, C." strictly contained inside one of the recovered refs
      if (bn.length >= 6 && bn.length <= 40 && mdRefNorms.some((rn) => rn.includes(bn))) {
        return true;
      }
      // Glued or mis-typed footnote/quote/paragraph subset of recovered references (e.g. 836ULNPN b0094, J4JQ93LI b0084..b0088)
      if ((b.type === "footnote" || b.type === "quote" || idx >= insertAt) && bn.length >= 16) {
        const cov = blobCoverage(b.text, mdBlob, 14, 16);
        if (cov >= 0.65) return true;
      }
      return false;
    };

    const nextHeadingAfterInsert = (() => {
      for (let j = insertAt; j < blocks.length; j++) {
        if (blocks[j] && blocks[j].type === "heading" && !isRefSubheading(blocks[j].text)) return j;
      }
      return blocks.length;
    })();

    const before = blocks.slice(0, insertAt);
    const tail = blocks.slice(insertAt);
    const keptTail = [];
    let replacedStubs = 0;
    for (let k = 0; k < tail.length; k++) {
      const globalIdx = insertAt + k;
      if (globalIdx < nextHeadingAfterInsert && isRefStub(tail[k], globalIdx)) {
        replacedStubs++;
        continue;
      }
      keptTail.push(tail[k]);
    }

    // If existing non-stub reference blocks already sit right at insertAt (e.g. p.15 in doc.blocks, p.16 in full.md),
    // append the missing continuation references AFTER them instead of prepending out of order!
    const keptExistingRefs = [];
    const keptOtherTail = [];
    let stillInLeadingRefs = refIdx !== -1 && replacedStubs === 0;
    for (const tb of keptTail) {
      if (stillInLeadingRefs && tb && tb.type === "reference") {
        keptExistingRefs.push(tb);
      } else {
        stillInLeadingRefs = false;
        keptOtherTail.push(tb);
      }
    }

    const built = [];
    if (needSyntheticHeading) {
      maxNum++;
      const hasCjk = /[\u3400-\u9fff]/.test(recovered.slice(0, 5).map((r) => r.text).join(""));
      const hTitle = hasCjk ? "参考文献" : "References";
      built.push({
        id: `b${String(maxNum).padStart(4, "0")}`,
        page: resolvedStartPage,
        type: "heading",
        level: 2,
        section: hTitle,
        text: hTitle,
        md: `## ${hTitle}`,
      });
    }
    for (const r of recovered) {
      maxNum++;
      built.push(Object.assign({ id: `b${String(maxNum).padStart(4, "0")}` }, r, { page: resolvedStartPage }));
    }

    return {
      blocks: before.concat(keptExistingRefs, built, keptOtherTail),
      recoveredRefs: recovered.length,
      upgradedRefs: replacedStubs,
    };
  }

  function splitMarkdownIntoChunks(fullMd) {
    const src = String(fullMd || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = src.split("\n");
    const chunks = [];
    let i = 0;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed || /^<!--[\s\S]*-->$/.test(trimmed)) {
        i++;
        continue;
      }
      if (trimmed.startsWith("```")) {
        const buf = [lines[i++]];
        while (i < lines.length && !lines[i].trim().startsWith("```")) buf.push(lines[i++]);
        if (i < lines.length) buf.push(lines[i++]);
        chunks.push({ type: "code", raw: buf.join("\n") });
        continue;
      }
      if (/^<table[\s>]/i.test(trimmed)) {
        const buf = [lines[i++]];
        while (i < lines.length && !/<\/table>/i.test(lines[i - 1])) buf.push(lines[i++]);
        chunks.push({ type: "table", raw: buf.join("\n") });
        continue;
      }
      if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)) {
        chunks.push({ type: "figure", raw: trimmed });
        i++;
        continue;
      }
      if (/^#{1,6}\s+/.test(trimmed)) {
        chunks.push({ type: "heading", raw: trimmed });
        i++;
        continue;
      }
      const pBuf = [trimmed];
      i++;
      while (i < lines.length) {
        const nx = lines[i].trim();
        if (!nx || nx.startsWith("#") || nx.startsWith("```") || /^<table[\s>]/i.test(nx) || /^!\[[^\]]*\]\(/.test(nx) || /^<!--/.test(nx)) {
          break;
        }
        pBuf.push(nx);
        i++;
      }
      chunks.push({ type: "paragraph", raw: pBuf.join(" ") });
    }
    return chunks;
  }

  // Ultimate zero-drop net: if ANY substantial run of full.md is absent from doc.blocks
  // (e.g. MinerU dropped an unexpected section, appendix, bibliography, or footnote),
  // insert it back at its nearest matching anchor so nothing is ever silently invisible.
  function reconcileMissingMarkdownChunks(blocks, fullMd, droppedFingerprints = []) {
    if (!Array.isArray(blocks) || !blocks.length || !fullMd) {
      return { blocks, recoveredMissing: 0 };
    }
    const chunks = splitMarkdownIntoChunks(fullMd);
    if (!chunks.length) return { blocks, recoveredMissing: 0 };

    const docBlob = buildNormBlob(blocks);
    const droppedSet = new Set((droppedFingerprints || []).map((x) => normMatchText(x)).filter(Boolean));

    const flags = chunks.map((ch) => {
      if (ch.type === "figure" || ch.type === "code") return { missing: false, len: 0, text: "" };
      const cleanTxt = sanitizeMineruText(ch.raw)
        .replace(/^#{1,6}\s+/, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!cleanTxt || isStandalonePageNumber(cleanTxt)) return { missing: false, len: 0, text: "" };
      if (isNoiseFurniture(cleanTxt) || (CNKI_WATERMARK_RE.test(cleanTxt) && cleanTxt.length < 220)) return { missing: false, len: 0, text: "" };
      const norm = normMatchText(cleanTxt);
      if (norm.length < 20) return { missing: false, len: norm.length, text: cleanTxt, tiny: true };
      if (droppedSet.has(norm.slice(0, 64))) return { missing: false, len: 0, text: cleanTxt };
      const cov = blobCoverage(cleanTxt, docBlob, 14, 18);
      return { missing: cov < 0.35, len: norm.length, text: cleanTxt, cov };
    });

    // Collect contiguous missing runs (bridging tiny <= 19-char lines sandwiched between missing chunks)
    const runs = [];
    let idx = 0;
    while (idx < chunks.length) {
      if (!flags[idx].missing) {
        idx++;
        continue;
      }
      const start = idx;
      let end = idx;
      let totalNorm = flags[idx].len;
      let missingCount = 1;
      let j = idx + 1;
      while (j < chunks.length) {
        if (flags[j].missing) {
          end = j;
          totalNorm += flags[j].len;
          missingCount++;
          j++;
        } else if (flags[j].tiny && j + 1 < chunks.length && flags[j + 1].missing) {
          j++;
        } else {
          break;
        }
      }
      // Only restore substantial omissions (never spam tiny stray artifacts or running headers)
      if (totalNorm >= 140 || (missingCount >= 2 && totalNorm >= 100)) {
        runs.push({ start, end });
      }
      idx = end + 1;
    }

    if (!runs.length) return { blocks, recoveredMissing: 0 };

    let maxNum = blocks.length;
    for (const b of blocks) {
      const m = b && b.id && String(b.id).match(/^b(\d+)$/i);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }

    // Map each run to an insertion anchor index inside original blocks array
    const insertions = new Map(); // blockIndex (insert AFTER blockIndex, or -1 for start) -> Array<block>
    let recoveredMissing = 0;
    let inRefRun = false;

    for (const run of runs) {
      let anchorIdx = -2;
      // Search backward for nearest present chunk in original blocks
      for (let k = run.start - 1; k >= 0; k--) {
        if (flags[k].missing || !flags[k].text || flags[k].len < 12) continue;
        const n = normMatchText(flags[k].text);
        const needle = n.slice(0, Math.min(24, n.length));
        if (needle.length < 10) continue;
        for (let bi = blocks.length - 1; bi >= 0; bi--) {
          if (normMatchText(blocks[bi].text).includes(needle)) {
            anchorIdx = bi;
            break;
          }
        }
        if (anchorIdx !== -2) break;
      }
      if (anchorIdx === -2) {
        // Fallback: insert right before nearest following present chunk
        for (let k = run.end + 1; k < chunks.length; k++) {
          if (flags[k].missing || !flags[k].text || flags[k].len < 12) continue;
          const n = normMatchText(flags[k].text);
          const needle = n.slice(0, Math.min(24, n.length));
          if (needle.length < 10) continue;
          for (let bi = 0; bi < blocks.length; bi++) {
            if (normMatchText(blocks[bi].text).includes(needle)) {
              anchorIdx = bi - 1;
              break;
            }
          }
          if (anchorIdx !== -2) break;
        }
      }
      if (anchorIdx === -2) anchorIdx = blocks.length - 1;

      // Never allow trailing-half chunks (refs/index/cover-back) to jump into the first half / index 0
      if (run.start >= chunks.length * 0.5 && anchorIdx < Math.floor(blocks.length * 0.5)) {
        anchorIdx = blocks.length - 1;
      }

      const anchorPage =
        anchorIdx < 0
          ? (blocks[0] && blocks[0].page) || 1
          : (blocks[anchorIdx] && blocks[anchorIdx].page) || (blocks[blocks.length - 1] && blocks[blocks.length - 1].page) || 1;
      const list = insertions.get(anchorIdx) || [];
      inRefRun = false;
      for (let k = run.start; k <= run.end; k++) {
        const ch = chunks[k];
        if (ch.type === "figure" || ch.type === "code") continue;
        const rawClean = sanitizeMineruText(ch.raw).trim();
        if (!rawClean || isNoiseFurniture(rawClean) || (CNKI_WATERMARK_RE.test(rawClean) && rawClean.length < 220)) continue;
        maxNum++;
        if (ch.type === "heading") {
          const hm = rawClean.match(/^(#{1,6})\s+(.*)$/);
          const level = hm ? Math.min(3, hm[1].length) : 2;
          const hText = hm ? hm[2].trim() : rawClean;
          inRefRun = isRefHeading(hText);
          list.push({
            id: `b${String(maxNum).padStart(4, "0")}`,
            page: anchorPage,
            type: "heading",
            level,
            section: hText,
            text: hText,
            md: `${"#".repeat(level)} ${hText}`,
          });
        } else if (ch.type === "table") {
          list.push({
            id: `b${String(maxNum).padStart(4, "0")}`,
            page: anchorPage,
            type: "table",
            text: rawClean.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
            md: rawClean,
          });
        } else {
          if (isRefStopMarker(rawClean)) inRefRun = false;
          const bType = inRefRun || looksLikeCitationLine(rawClean) ? "reference" : "paragraph";
          list.push({
            id: `b${String(maxNum).padStart(4, "0")}`,
            page: anchorPage,
            type: bType,
            text: rawClean,
            md: rawClean,
          });
        }
        recoveredMissing++;
      }
      insertions.set(anchorIdx, list);
    }

    if (!recoveredMissing) return { blocks, recoveredMissing: 0 };

    const out = [];
    if (insertions.has(-1)) {
      for (const nb of insertions.get(-1)) out.push(nb);
    }
    for (let bi = 0; bi < blocks.length; bi++) {
      out.push(blocks[bi]);
      if (insertions.has(bi)) {
        for (const nb of insertions.get(bi)) out.push(nb);
      }
    }
    return { blocks: out, recoveredMissing };
  }

  function extractHtmlTablesFromMarkdown(fullMd) {
    const src = String(fullMd || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!/<table[\s>]/i.test(src)) return [];
    const lines = src.split("\n");
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (/^<table[\s>]/i.test(trimmed)) {
        const start = i;
        const buf = [lines[i++]];
        while (i < lines.length && !/<\/table>/i.test(lines[i - 1])) {
          buf.push(lines[i++]);
        }
        const tableHtml = buf.join("\n").trim();
        let caption = "";
        for (let k = start - 1; k >= Math.max(0, start - 3); k--) {
          const prev = lines[k].trim();
          if (!prev) continue;
          if (prev.length <= 160 && !/^<table/i.test(prev) && !/<\/table>/i.test(prev)) {
            caption = prev;
          }
          break;
        }
        const plain = (caption + " " + tableHtml.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
        out.push({ tableHtml, caption, plain });
        continue;
      }
      i++;
    }
    return out;
  }

  function restoreFlattenedTables(blocks, fullMd, rawDoc) {
    if (!Array.isArray(blocks) || !blocks.length) return { blocks, restoredTables: 0 };
    const rawById = new Map();
    const rawTables = [];
    if (rawDoc && Array.isArray(rawDoc.blocks)) {
      for (const rb of rawDoc.blocks) {
        if (!rb || !rb.id) continue;
        rawById.set(rb.id, rb);
        if (rb.type === "table" && /<table[\s>]/i.test(String(rb.md || ""))) {
          rawTables.push(rb);
        }
      }
    }
    let mdTables = null;
    let restoredTables = 0;
    const out = blocks.map((b) => {
      if (!b || b.type !== "table") return b;
      const bmd = String(b.md || "");
      if (/<table[\s>]/i.test(bmd) || /^\|.+\|\s*\n\|?\s*:?-{2,}/m.test(bmd)) return b;

      // 1. Prefer exact block match in doc.raw.json
      const rb = rawById.get(b.id);
      if (rb && /<table[\s>]/i.test(String(rb.md || ""))) {
        const rbPlain = String(rb.md).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (blobCoverage(b.text || bmd, normMatchText(rbPlain), 10, 14) >= 0.45) {
          restoredTables++;
          return Object.assign({}, b, { md: sanitizeMineruText(rb.md).trim() });
        }
      }

      // 2. Fall back to matching against any raw <table> block by content coverage
      for (const cand of rawTables) {
        const plain = String(cand.md).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (blobCoverage(b.text || bmd, normMatchText(plain), 12, 16) >= 0.6) {
          restoredTables++;
          return Object.assign({}, b, { md: sanitizeMineruText(cand.md).trim() });
        }
      }

      // 3. Fall back to full.md <table>...</table> extraction
      if (mdTables === null) mdTables = extractHtmlTablesFromMarkdown(fullMd);
      let best = null;
      let bestCov = 0;
      for (const mt of mdTables) {
        const cov = blobCoverage(b.text || bmd, normMatchText(mt.plain), 12, 16);
        if (cov > bestCov) {
          bestCov = cov;
          best = mt;
        }
      }
      if (best && bestCov >= 0.55) {
        restoredTables++;
        const firstLine = String(b.text || "").split(/\n+/)[0].trim();
        const rawCap = best.caption || (firstLine && firstLine.length <= 120 && !best.tableHtml.includes(firstLine.slice(0, 16)) ? `**${firstLine}**` : "");
        const nextMd = rawCap ? `${sanitizeMineruText(rawCap).trim()}\n\n${sanitizeMineruText(best.tableHtml).trim()}` : sanitizeMineruText(best.tableHtml).trim();
        return Object.assign({}, b, { md: nextMd });
      }
      return b;
    });
    return { blocks: out, restoredTables };
  }

  function cleanParsedDoc(doc, options = {}) {
    if (!doc || !Array.isArray(doc.blocks)) return doc;
    const pubNorm = normalizeHeaderKey(options.publicationTitle || "");
    const reindex = Boolean(options.reindex);
    const fullMd = options.fullMd || doc.markdown || "";

    // 1. Split glued reference blobs first (e.g. CNKI footnote block containing 30+ \n-separated refs)
    // and strip CNKI copyright watermarks & publisher SGML margin clusters.
    let working = doc.blocks.slice();
    const hasRefHeading = working.some((b) => b && b.type === "heading" && isRefHeading(b.text));
    let splitRefs = 0;
    let removedWatermarks = 0;
    let normalizedText = 0;
    let fixedRefTypes = 0;
    {
      let maxNum = working.length;
      for (const b of working) {
        const m = b && b.id && String(b.id).match(/^b(\d+)$/i);
        if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
      }
      let inRefSec = false;
      let inNotesSec = false;
      let inCircledFnRun = false;
      let lastFnPage = -1;
      let refCountInSec = 0;
      let curRefSecTitle = "";
      let dirtyRefSecPollution = "";
      const expanded = [];
      for (const b of working) {
        if (!b) continue;
        let rawTxt = String(b.text || "").trim();
        let rawMd = String(b.md || rawTxt).trim();
        const origTxtNorm = rawTxt.replace(/\s+/g, " ").trim();
        const origMd = rawMd;
        const hadSupCluster =
          RepairRules &&
          RepairRules.WATERMARK_PATTERNS &&
          RepairRules.WATERMARK_PATTERNS.publisherSupCluster &&
          RepairRules.WATERMARK_PATTERNS.publisherSupCluster.test(origMd);
        if (b.type === "figure") {
          const cleanCap = sanitizeMineruText(rawTxt).replace(/\s+/g, " ").trim();
          if (cleanCap !== rawTxt) {
            rawTxt = cleanCap;
            normalizedText++;
          }
        } else if (b.type !== "code") {
          const cleanT = sanitizeMineruText(rawTxt).replace(/\s+/g, " ").trim();
          const cleanM = sanitizeMineruText(rawMd).trim();
          if (cleanT !== origTxtNorm || cleanM !== origMd) {
            normalizedText++;
            if (hadSupCluster && !RepairRules.WATERMARK_PATTERNS.publisherSupCluster.test(cleanM)) {
              removedWatermarks++;
            }
            rawTxt = cleanT.replace(/^\d{1,3}\s+(Abstract\b)/i, "$1");
            rawMd = cleanM.replace(/^\d{1,3}\s+(Abstract\b)/i, "$1");
          }
        }
        // Reset per-page circled-footnote run when moving far across pages without a Notes section
        if (inCircledFnRun && !inNotesSec && lastFnPage !== -1 && Math.abs((b.page || 0) - lastFnPage) > 1) {
          inCircledFnRun = false;
        }
        if (b.type === "heading") {
          if (isNoiseFurniture(rawTxt)) {
            removedWatermarks++;
            continue;
          }
          if (isRefHeading(rawTxt)) {
            inRefSec = true;
            inNotesSec = false;
            inCircledFnRun = false;
            curRefSecTitle = rawTxt;
            dirtyRefSecPollution = "";
          } else if (inRefSec && (isRefSubheading(rawTxt) || isRefBoilerplateSubheading(rawTxt))) {
            // Keep inRefSec active for subheadings (中文文献/英文文献) and publisher availability banners (2WPKJYGK)
          } else if (isNotesHeading(rawTxt)) {
            inNotesSec = true;
            inRefSec = false;
            refCountInSec = 0;
            dirtyRefSecPollution = "";
          } else {
            inRefSec = false;
            inNotesSec = false;
            refCountInSec = 0;
            inCircledFnRun = false;
            dirtyRefSecPollution = "";
          }
          expanded.push(rawTxt === b.text && rawMd === b.md ? b : Object.assign({}, b, { text: rawTxt, md: rawMd }));
          continue;
        }
        // Standalone Notes heading mis-typed as footnote/paragraph/reference (e.g. HWJS4TXN b0062 "注释:")
        if (b.type !== "table" && b.type !== "figure" && rawTxt.length <= 24 && isNotesHeading(rawTxt)) {
          inNotesSec = true;
          inRefSec = false;
          refCountInSec = 0;
          fixedRefTypes++;
          expanded.push({
            id: b.id,
            page: b.page || 1,
            type: "heading",
            level: 2,
            section: rawTxt,
            text: rawTxt,
            md: `## ${rawTxt}`,
          });
          continue;
        }
        if (b.type === "table" || b.type === "figure") {
          if (inRefSec && refCountInSec >= 3) {
            inRefSec = false;
          }
          expanded.push(rawTxt === b.text && rawMd === b.md ? b : Object.assign({}, b, { text: rawTxt, md: rawMd }));
          continue;
        }
        if (inRefSec && isRefStopMarker(rawTxt)) {
          inRefSec = false;
          if (isNotesHeading(rawTxt)) inNotesSec = true;
        }
        if (!rawTxt && b.type !== "figure") {
          removedWatermarks++;
          continue;
        }
        // Strip leading "> " when checking quote blocks for watermarks or footnotes (UM7FD9GT / RT78U4FL)
        const quoteInner = b.type === "quote" ? rawTxt.replace(/^>\s*/, "").trim() : "";
        if (isNoiseFurniture(b.type === "quote" ? quoteInner : rawTxt) || (CNKI_WATERMARK_RE.test(rawTxt) && rawTxt.length < 180)) {
          removedWatermarks++;
          continue;
        }
        // Promote quote-wrapped footnotes to footnote and strip "> " prefix
        if (b.type === "quote" && isFootnoteQuoteLine(quoteInner)) {
          const cleanMdInner = rawMd.replace(/^>\s*/, "").trim();
          fixedRefTypes++;
          if (isCircledFootnoteLine(quoteInner)) {
            inCircledFnRun = true;
            lastFnPage = b.page || lastFnPage;
          }
          const parts = splitGluedCircledFootnotes(quoteInner);
          if (parts.length >= 2) {
            for (let pi = 0; pi < parts.length; pi++) {
              expanded.push({
                id: pi === 0 ? b.id : `b${String(++maxNum).padStart(4, "0")}`,
                page: b.page || 1,
                type: "footnote",
                section: b.section || "",
                text: parts[pi],
                md: parts[pi],
              });
            }
          } else {
            expanded.push(Object.assign({}, b, { type: "footnote", text: quoteInner, md: cleanMdInner }));
          }
          continue;
        }
        // Reclassify Endnotes / Notes section entries out of reference into footnote (M8CQT45A, E6Z9I8F2, QHAVHL4P, Y7VX9VDR, UXQZE3M4, YBAR894C, ZZRD7AQ9, HWJS4TXN, L8KH2KX3, 7K7E2N8L)
        const blockInNotes = inNotesSec || (b.section && isNotesHeading(b.section));
        if (blockInNotes) {
          if (isBioOrMetaLine(rawTxt) || /^\(作者[\u3400-\u9fff]/.test(rawTxt)) {
            if (b.type === "reference") fixedRefTypes++;
            expanded.push(Object.assign({}, b, { type: "paragraph", text: rawTxt, md: rawMd }));
            continue;
          }
          const isNoteEntry =
            b.type === "reference" ||
            b.type === "footnote" ||
            isCircledFootnoteLine(rawTxt, { inNotesSection: true, inFootnoteRun: true }) ||
            /^(?:\[\d{1,3}\](?:\[\d{1,3}\])*|\d{1,3}[.、．])\s*\S/.test(rawTxt);
          if (isNoteEntry && b.type !== "footnote") {
            fixedRefTypes++;
            inCircledFnRun = true;
            lastFnPage = b.page || lastFnPage;
            const parts = !inRefSec ? splitGluedCircledFootnotes(rawTxt) : [rawTxt];
            if (parts.length >= 2) {
              for (let pi = 0; pi < parts.length; pi++) {
                expanded.push({
                  id: pi === 0 ? b.id : `b${String(++maxNum).padStart(4, "0")}`,
                  page: b.page || 1,
                  type: "footnote",
                  section: b.section || "",
                  text: parts[pi],
                  md: parts[pi],
                });
              }
            } else {
              expanded.push(Object.assign({}, b, { type: "footnote", text: rawTxt, md: rawMd }));
            }
            continue;
          }
        }
        // Strip embedded dirty "## ..." heading inside a reference entry (e.g. ZZRD7AQ9 b0166) and heal polluted section on following refs
        let blockSec = b.section || "";
        if (b.type === "reference") {
          const dirtyHm = rawMd.match(/\s+##+\s+([^\n]{2,80})$/);
          if (dirtyHm) {
            dirtyRefSecPollution = dirtyHm[1].trim();
            rawMd = rawMd.replace(/\s+##+\s+/, " ");
          }
          if (dirtyRefSecPollution && blockSec === dirtyRefSecPollution) {
            blockSec = curRefSecTitle || "参考文献";
          }
        }
        if (b.type === "reference") {
          if (isRefHeading(rawTxt)) {
            removedWatermarks++;
            continue;
          }
          // Author bio / DOI / Data source leaked into reference (2339I7X2, HWJS4TXN b0115, VUSGQG6N b0119)
          if (isBioOrMetaLine(rawTxt) || /^\(作者[\u3400-\u9fff]/.test(rawTxt)) {
            fixedRefTypes++;
            expanded.push(Object.assign({}, b, { type: "paragraph", section: blockSec, text: rawTxt, md: rawMd }));
            continue;
          }
          // Explicit superscript footnote inside REFERENCES (GVSEFSCN b0231/b0232, UVFLB7B3 b0158, Q8IL32JM b0053)
          if (isExplicitSuperscriptFootnoteLine(rawTxt)) {
            fixedRefTypes++;
            expanded.push(Object.assign({}, b, { type: "footnote", section: blockSec, text: rawTxt, md: rawMd }));
            continue;
          }
          // Circled footnotes mis-typed as reference when no explicit ref heading or not in ref section (SFCVIHDU, 8VQH6TVE, 9D6QMKK8)
          if (
            (!inRefSec || !hasRefHeading || inCircledFnRun) &&
            isCircledFootnoteLine(rawTxt, { inNotesSection: inNotesSec, inFootnoteRun: inCircledFnRun })
          ) {
            fixedRefTypes++;
            inCircledFnRun = true;
            lastFnPage = b.page || lastFnPage;
            const parts = splitGluedCircledFootnotes(rawTxt);
            if (parts.length >= 2) {
              for (let pi = 0; pi < parts.length; pi++) {
                expanded.push({
                  id: pi === 0 ? b.id : `b${String(++maxNum).padStart(4, "0")}`,
                  page: b.page || 1,
                  type: "footnote",
                  section: blockSec,
                  text: parts[pi],
                  md: parts[pi],
                });
              }
            } else {
              expanded.push(Object.assign({}, b, { type: "footnote", section: blockSec, text: rawTxt, md: rawMd }));
            }
            continue;
          }
          // Continuation lines inside an active circled-footnote run mis-typed as reference (e.g. 9D6QMKK8 p11-12)
          if (inCircledFnRun && !hasRefHeading && !inRefSec && (b.page || 0) === lastFnPage) {
            fixedRefTypes++;
            expanded.push(Object.assign({}, b, { type: "footnote", section: blockSec, text: rawTxt, md: rawMd }));
            continue;
          }
          if (
            (!inRefSec && refCountInSec >= 3 && !looksLikeCitationLine(rawTxt)) ||
            (rawTxt.length > 650 &&
              !looksLikeCitationLine(rawTxt) &&
              (isRefStopMarker(rawTxt) ||
                /\b(?:standard errors|robust against|estimates of the effects|panel [a-z]|regression|column \(\d\))/i.test(rawTxt)))
          ) {
            inRefSec = false;
            fixedRefTypes++;
            expanded.push(Object.assign({}, b, { type: "paragraph", section: blockSec, text: rawTxt, md: rawMd }));
            continue;
          }
          if (inRefSec) refCountInSec++;
        }
        if (!inRefSec && b.type === "paragraph" && isExplicitSuperscriptFootnoteLine(rawTxt)) {
          fixedRefTypes++;
          expanded.push(Object.assign({}, b, { type: "footnote", section: blockSec, text: rawTxt, md: rawMd }));
          continue;
        }
        // Circled footnote mis-typed as paragraph (SFCVIHDU raw, NF6QIVVI b0021, L8KH2KX3, ZZRD7AQ9, YBAR894C)
        // Skip questionnaire option tail lines (e.g. "⑤ 5001 人及以上" following "① ... ② ... ③ ... ④ ..." or inside 问卷 section)
        const prevExp = expanded[expanded.length - 1];
        const isQuestionnaireOptionTail =
          !inNotesSec &&
          prevExp &&
          prevExp.type === "paragraph" &&
          (/问卷/.test(blockSec) ||
            (!/[。；！？]/.test(String(prevExp.text || "")) &&
              ((String(prevExp.text || "").match(/(?:^|[^①-⑳])[①-⑳]/g) || []).length >= 2))) &&
          /^[①-⑳]\s*[^。；！？\n]{1,20}$/.test(rawTxt);
        if (
          !inRefSec &&
          !isQuestionnaireOptionTail &&
          (b.type === "paragraph" || b.type === "footnote") &&
          isCircledFootnoteLine(rawTxt, { inNotesSection: inNotesSec, inFootnoteRun: inCircledFnRun })
        ) {
          if (b.type === "paragraph") fixedRefTypes++;
          inCircledFnRun = true;
          lastFnPage = b.page || lastFnPage;
          const parts = splitGluedCircledFootnotes(rawTxt);
          if (parts.length >= 2) {
            for (let pi = 0; pi < parts.length; pi++) {
              expanded.push({
                id: pi === 0 ? b.id : `b${String(++maxNum).padStart(4, "0")}`,
                page: b.page || 1,
                type: "footnote",
                section: blockSec,
                text: parts[pi],
                md: parts[pi],
              });
            }
            continue;
          }
          if (b.type === "paragraph") {
            expanded.push(Object.assign({}, b, { type: "footnote", section: blockSec, text: rawTxt, md: rawMd }));
            continue;
          }
        }
        if (inRefSec && b.type !== "figure" && b.type !== "table") {
          const origLinesSrc = String(b.text || "").replace(CNKI_WATERMARK_RE, "").trim();
          const lines = origLinesSrc
            .split(/\r?\n+/)
            .map((l) => sanitizeMineruText(l).replace(CNKI_WATERMARK_RE, "").trim())
            .filter((l) => l.length >= 6 && !isStandalonePageNumber(l) && !isNoiseFurniture(l) && !isRefHeading(l));
          if (lines.length >= 2) {
            for (const line of lines) {
              if (isRefStopMarker(line)) {
                inRefSec = false;
                maxNum++;
                expanded.push({
                  id: `b${String(maxNum).padStart(4, "0")}`,
                  page: b.page || 1,
                  type: "paragraph",
                  section: blockSec,
                  text: line,
                  md: line,
                });
                continue;
              }
              maxNum++;
              expanded.push({
                id: `b${String(maxNum).padStart(4, "0")}`,
                page: b.page || 1,
                type: inRefSec ? "reference" : "paragraph",
                section: blockSec || "参考文献",
                text: line,
                md: line,
              });
              if (inRefSec) refCountInSec++;
            }
            splitRefs += lines.length;
            continue;
          }
          if (b.type === "footnote" || b.type === "quote") {
            expanded.push(Object.assign({}, b, { type: "reference", section: blockSec, text: rawTxt, md: rawTxt }));
            splitRefs++;
            refCountInSec++;
            continue;
          }
        }
        expanded.push(
          rawTxt === b.text && rawMd === b.md && blockSec === (b.section || "")
            ? b
            : Object.assign({}, b, { section: blockSec, text: rawTxt, md: rawMd }),
        );
      }
      working = expanded;
    }

    // 1a. Restore any HTML tables previously flattened into plain text (e.g. by older AI proofreading)
    const tblRec = restoreFlattenedTables(working, fullMd, options.rawDoc || null);
    working = tblRec.blocks;

    // 1b. Recover/upgrade missing or truncated references from full Markdown using coverage comparison
    const rec = reconcileMissingReferences(working, fullMd);
    working = rec.blocks;

    // 1c. Ultimate zero-drop net: restore any remaining substantial section/chunk missing from full.md
    const miss = reconcileMissingMarkdownChunks(working, fullMd, doc.aiDroppedFingerprints || []);
    working = miss.blocks;

    // 2. Count repeated short headers/lines across the paper to detect running headers/footers
    const rawTitleForKey =
      (working.find((b) => b && b.type === "heading" && b.level === 1) || {}).text || doc.titleGuess || "";
    const titleNorm = normalizeHeaderKey(stripTitleFootnoteMarker(rawTitleForKey));
    const headingCounts = new Map();
    const refLineCounts = new Map();
    for (const b of working) {
      if (!b || !b.text) continue;
      const bTxt = String(b.text).trim();
      if (
        b.type === "heading" ||
        (b.type === "paragraph" && bTxt.length < 72) ||
        (b.type === "reference" && bTxt.length < 72 && !hasCitationYear(bTxt))
      ) {
        const key = normalizeHeaderKey(bTxt);
        if (key && key.length >= 4 && key.length <= 72) {
          headingCounts.set(key, (headingCounts.get(key) || 0) + 1);
        }
      }
      if (b.type === "reference" && bTxt.length >= 20 && bTxt.length <= 220) {
        const rk = normalizeHeaderKey(bTxt);
        if (rk) refLineCounts.set(rk, (refLineCounts.get(rk) || 0) + 1);
      }
    }

    const filtered = [];
    let removedHeaders = 0;
    for (let i = 0; i < working.length; i++) {
      const b = working[i];
      if (!b) continue;
      const txt = String(b.text || "").trim();
      if (!txt && b.type !== "figure") continue;
      if (b.type !== "figure" && isStandalonePageNumber(txt)) {
        removedHeaders++;
        continue;
      }
      const key = normalizeHeaderKey(txt);
      const isRepeated =
        b.type !== "reference" &&
        ((b.type === "heading" && (headingCounts.get(key) || 0) >= 2 && i > 0) ||
          (b.type === "paragraph" && txt.length < 72 && (headingCounts.get(key) || 0) >= 3));
      const matchesPubTitle =
        b.type !== "reference" &&
        Boolean(pubNorm) &&
        key === pubNorm &&
        txt.length < 90 &&
        i > 0 &&
        (b.type === "heading" || txt.length < 64);
      const isRefRunningHeader =
        b.type === "reference" &&
        ((txt.length < 85 &&
          !hasCitationYear(txt) &&
          !/^(?:\[\d+\]|\d+[.．、](?!\d))/.test(txt) &&
          (isRefHeading(txt) ||
            /^\d{1,3}\.\d{1,3}\s+/.test(txt) ||
            (Boolean(titleNorm) && titleNorm.length >= 8 && key === titleNorm) ||
            (Boolean(pubNorm) &&
              pubNorm.length >= 6 &&
              (key === pubNorm ||
                (key.startsWith(pubNorm + " ") && /^[\d#\s().,\-–—:]+$/.test(key.slice(pubNorm.length))))) ||
            ((headingCounts.get(key) || 0) >= 2 && !/^[A-Z][A-Za-zÀ-ÿ'`-]+,\s+[A-Z]\./.test(txt)))) ||
          ((refLineCounts.get(key) || 0) >= 2 &&
            /^[A-Z][^:]{4,70}:\s+.+?\b(?:19|20)\d{2},\s*vol\.\s*\d+,\s*no\.\s*\d+,\s*pp\.\s*\d+/i.test(txt)));
      if (isRepeated || matchesPubTitle || isRefRunningHeader) {
        removedHeaders++;
        continue;
      }
      filtered.push(Object.assign({}, b));
    }

    // 3. Merge abnormal mid-sentence paragraph splits & split references (only adjacent/same page)
    const merged = [];
    let mergedSplits = 0;
    for (const b of filtered) {
      const prev = merged[merged.length - 1];
      const prevTxt = prev ? String(prev.text || "").trim() : "";
      const curTxt = String(b.text || "").trim();
      if (
        prev &&
        prev.type === "paragraph" &&
        b.type === "paragraph" &&
        Math.abs((b.page || 0) - (prev.page || 0)) <= 1 &&
        prevTxt.length >= 25 &&
        !SENTENCE_END_RE.test(prevTxt) &&
        (/^[a-z]/.test(curTxt) || (/[a-zA-Z]-$/.test(prevTxt) && /^[a-z]/.test(curTxt)))
      ) {
        prev.text = joinSplitParagraphs(prev.text, b.text);
        prev.md = joinSplitParagraphs(prev.md || prev.text, b.md || b.text);
        mergedSplits++;
        continue;
      }
      // Merge cross-block unclosed parenthetical citations (allowing <=2 intervening footnote/figure/table/quote blocks to stay right after prev)
      if (b.type === "paragraph" && curTxt) {
        let skipped = 0;
        let candIdx = -1;
        for (let k = merged.length - 1; k >= 0 && skipped <= 2; k--) {
          const cand = merged[k];
          if (!cand) continue;
          if (cand.type === "paragraph") {
            candIdx = k;
            break;
          }
          if (SKIPPABLE_INTERVENING_TYPES.has(cand.type)) {
            skipped++;
          } else {
            break;
          }
        }
        if (candIdx >= 0 && skipped <= 2) {
          const cand = merged[candIdx];
          if (Math.abs((b.page || 0) - (cand.page || 0)) <= 1) {
            const openInfo = getUnclosedCitationParen(cand.text);
            if (openInfo && isCitationContinuationHead(curTxt, openInfo)) {
              cand.text = joinSplitParagraphs(cand.text, b.text);
              cand.md = joinSplitParagraphs(cand.md || cand.text, b.md || b.text);
              mergedSplits++;
              continue;
            }
          }
        }
      }
      if (
        prev &&
        prev.type === "reference" &&
        b.type === "reference" &&
        Math.abs((b.page || 0) - (prev.page || 0)) <= 1
      ) {
        const isAuthorStubPlusYear =
          !hasCitationYear(prevTxt) &&
          prevTxt.length <= 80 &&
          /^[A-Z][A-Za-zÀ-ÿ'`-]+,\s+[A-Z]/.test(prevTxt) &&
          /^(?:18|19|20)\d{2}[a-z]?[\s.,:“"‘'(]/.test(curTxt);
        const isShortTrailingFragment =
          curTxt.length <= 45 &&
          !/^(?:\[\d+\]|\d+[.．、]|——|—{2,}|-{2,}|_{2,})/.test(curTxt) &&
          !/^[A-Z][A-Za-zÀ-ÿ'`-]+,\s+[A-Z]/.test(curTxt) &&
          !/^[\u3400-\u9fff]{2,4}[，,、．.]/.test(curTxt) &&
          !/^(?:van|von|vom|de|del|della|la|le|di|du|da|boyd)\b/i.test(curTxt) &&
          ((!hasCitationYear(curTxt) && !/[.。?!？”"’'）)\]]$/.test(prevTxt)) ||
            /^[a-z]/.test(curTxt) ||
            (/^(?:18|19|20)\d{2}\s*,/.test(curTxt) && !/[.。?!？”"’'）)\]]$/.test(prevTxt)) ||
            /^(?:[A-Z][a-z]+(?:\s+[A-Z]{2})?\.?|(?:University\s+)?Press\.?)$/.test(curTxt));
        if (isAuthorStubPlusYear || isShortTrailingFragment || isBareUrlLine(curTxt)) {
          prev.text = joinSplitParagraphs(prev.text, b.text);
          prev.md = joinSplitParagraphs(prev.md || prev.text, b.md || b.text);
          mergedSplits++;
          continue;
        }
      }
      merged.push(b);
    }

    // Reindex only on fresh parse so cached translations.json block IDs remain stable
    const finalBlocks = reindex
      ? merged.map((b, idx) => Object.assign({}, b, { id: `b${String(idx + 1).padStart(4, "0")}` }))
      : merged;

    return Object.assign({}, doc, {
      blocks: finalBlocks,
      hasTables: finalBlocks.some((b) => b.type === "table"),
      titleGuess: computeTitleGuess(finalBlocks, doc.titleGuess || ""),
      cleanStats: {
        removedHeaders,
        mergedSplits,
        recoveredRefs: rec.recoveredRefs,
        upgradedRefs: rec.upgradedRefs || 0,
        recoveredMissing: miss.recoveredMissing || 0,
        restoredTables: tblRec.restoredTables || 0,
        splitRefs,
        removedWatermarks,
        normalizedText,
        fixedRefTypes,
      },
    });
  }

  function contentListToBlocks(contentList, imageUriMap = {}, fallbackMd = "", totalPages = 1, options = {}) {
    if (!Array.isArray(contentList) || !contentList.length) {
      return markdownToBlocks(fallbackMd, totalPages);
    }
    const blocks = [];
    let curSection = "";
    let inReferences = false;
    let inNotes = false;
    let refCountInSec = 0;
    let maxPage = totalPages || 1;
    let hasTables = false;

    const joinMetaField = (v) => {
      if (Array.isArray(v)) return v.map((x) => sanitizeMineruText(x || "").trim()).filter(Boolean).join(" ").trim();
      if (typeof v === "string") return sanitizeMineruText(v).trim();
      return "";
    };

    for (const item of contentList) {
      if (!item || typeof item !== "object") continue;
      const page = typeof item.page_idx === "number" ? item.page_idx + 1 : 1;
      if (page > maxPage) maxPage = page;
      const rawType = String(item.type || "text").toLowerCase();
      const subType = String(item.sub_type || "").toLowerCase();

      // Only skip explicit page furniture when NOT inside References and NOT substantial prose/citations
      if (IGNORED_MINERU_TYPES.has(rawType)) {
        const peekTxt = sanitizeMineruText(
          Array.isArray(item.list_items) ? item.list_items.join("\n") : item.text || "",
        ).trim();
        if (!peekTxt || isStandalonePageNumber(peekTxt) || isNoiseFurniture(peekTxt)) continue;
        if (CNKI_WATERMARK_RE.test(peekTxt) && peekTxt.length < 220) continue;
        const isDittoOrCite =
          looksLikeCitationLine(peekTxt) ||
          /^(?:——|—{1,3}|-{2,}|_{2,})[.,．\s]*(?:18|19|20)\d{2}/.test(peekTxt);
        const isKeepable =
          rawType === "discarded" || rawType === "aside_text"
            ? inReferences
              ? isDittoOrCite || (peekTxt.length >= 45 && hasCitationYear(peekTxt))
              : looksLikeCitationLine(peekTxt) || peekTxt.length >= 45
            : inReferences && isDittoOrCite;
        if (!isKeepable) continue;
        // Fall through to salvage as reference/paragraph instead of silently dropping!
      }

      if (rawType === "text" || rawType === "title") {
        const txt = sanitizeMineruText(item.text || "").trim();
        if (!txt) continue;
        const lvl = rawType === "title" ? Math.max(1, Number(item.text_level) || 2) : Number(item.text_level);
        if (lvl >= 1) {
          const hLevel = Math.min(3, lvl);
          curSection = txt;
          if (isRefHeading(txt)) {
            inReferences = true;
            inNotes = false;
          } else if (inReferences && (isRefSubheading(txt) || isRefBoilerplateSubheading(txt))) {
            // Keep inReferences active across bilingual subheadings and publisher banners (e.g. 2WPKJYGK)
          } else if (isNotesHeading(txt)) {
            inNotes = true;
            inReferences = false;
            refCountInSec = 0;
          } else {
            inReferences = false;
            inNotes = false;
            refCountInSec = 0;
          }
          blocks.push({
            id: `b${String(blocks.length + 1).padStart(4, "0")}`,
            page,
            type: "heading",
            level: hLevel,
            section: curSection,
            text: txt,
            md: `${"#".repeat(hLevel)} ${txt}`,
          });
        } else {
          if (isRefHeading(txt)) {
            curSection = txt;
            inReferences = true;
            inNotes = false;
            refCountInSec = 0;
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "heading",
              level: 2,
              section: curSection,
              text: txt,
              md: `## ${txt}`,
            });
            continue;
          }
          if (txt.length <= 24 && isNotesHeading(txt)) {
            curSection = txt;
            inNotes = true;
            inReferences = false;
            refCountInSec = 0;
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "heading",
              level: 2,
              section: curSection,
              text: txt,
              md: `## ${txt}`,
            });
            continue;
          }
          const inlineStart = !inReferences ? matchInlineRefStart(txt) : null;
          if (inlineStart) {
            inReferences = true;
            inNotes = false;
            curSection = "References";
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "heading",
              level: 2,
              section: curSection,
              text: curSection,
              md: `## ${curSection}`,
            });
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "reference",
              section: curSection,
              text: inlineStart,
              md: inlineStart,
            });
            continue;
          }
          if (inReferences && isRefStopMarker(txt)) {
            inReferences = false;
            refCountInSec = 0;
            if (isNotesHeading(txt)) inNotes = true;
          }
          if (inReferences && !isExplicitSuperscriptFootnoteLine(txt) && !isBioOrMetaLine(txt)) refCountInSec++;
          const blockType =
            isExplicitSuperscriptFootnoteLine(txt)
              ? "footnote"
              : inNotes &&
                  !isBioOrMetaLine(txt) &&
                  (isCircledFootnoteLine(txt, { inNotesSection: true }) ||
                    /^(?:\[\d{1,3}\](?:\[\d{1,3}\])*|\d{1,3}[.、．])\s*\S/.test(txt))
              ? "footnote"
              : inReferences && !isBioOrMetaLine(txt)
              ? "reference"
              : !inReferences && isCircledFootnoteLine(txt, { inNotesSection: inNotes })
              ? "footnote"
              : "paragraph";
          if (blockType === "footnote" && !inReferences) {
            const parts = splitGluedCircledFootnotes(txt);
            if (parts.length >= 2) {
              for (const part of parts) {
                blocks.push({
                  id: `b${String(blocks.length + 1).padStart(4, "0")}`,
                  page,
                  type: "footnote",
                  section: curSection,
                  text: part,
                  md: part,
                });
              }
              continue;
            }
          }
          blocks.push({
            id: `b${String(blocks.length + 1).padStart(4, "0")}`,
            page,
            type: blockType,
            section: curSection,
            text: txt,
            md: txt,
          });
        }
        continue;
      }

      // MinerU stores bulleted/numbered lists AND bibliography references as type: "list" with list_items!
      if (rawType === "list") {
        const rawItems = Array.isArray(item.list_items)
          ? item.list_items
          : item.text
          ? [item.text]
          : [];
        const cleanedItems = rawItems
          .map((x) => sanitizeMineruText(x || "").replace(/\s+/g, " ").trim())
          .filter(Boolean);
        if (!cleanedItems.length) continue;

        if (subType === "ref_text" || inReferences) {
          for (const ref of cleanedItems) {
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "reference",
              section: curSection || "REFERENCES",
              text: ref,
              md: ref,
            });
          }
        } else {
          const mdList = cleanedItems
            .map((it) => (/^(?:[-*+]\s|\d+[.)]\s)/.test(it) ? it : `- ${it}`))
            .join("\n");
          blocks.push({
            id: `b${String(blocks.length + 1).padStart(4, "0")}`,
            page,
            type: "list",
            section: curSection,
            text: cleanedItems.join("\n"),
            md: mdList,
          });
        }
        continue;
      }

      if (rawType === "code") {
        const body = String(item.code_body || item.text || "").trim();
        if (!body) continue;
        const lang = String(item.guess_lang || "").trim();
        const cap = Array.isArray(item.code_caption) ? item.code_caption.join(" ").trim() : "";
        const md = (cap ? `**${cap}**\n\n` : "") + `\`\`\`${lang}\n${body}\n\`\`\``;
        blocks.push({
          id: `b${String(blocks.length + 1).padStart(4, "0")}`,
          page,
          type: "code",
          section: curSection,
          text: body,
          md,
        });
        continue;
      }

      if (rawType === "page_footnote") {
        const txt = sanitizeMineruText(item.text || "").trim();
        if (!txt || isStandalonePageNumber(txt)) continue;
        if (inReferences) {
          const refLines = txt
            .replace(CNKI_WATERMARK_RE, "")
            .split(/\r?\n+/)
            .map((x) => x.trim())
            .filter((x) => x.length >= 6 && !isStandalonePageNumber(x));
          for (const rl of refLines) {
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "reference",
              section: curSection || "参考文献",
              text: rl,
              md: rl,
            });
          }
          continue;
        }
        blocks.push({
          id: `b${String(blocks.length + 1).padStart(4, "0")}`,
          page,
          type: "footnote",
          section: curSection,
          text: txt,
          md: txt,
        });
        continue;
      }

      if (rawType === "equation") {
        const txt = String(item.text || "").trim();
        if (!txt) continue;
        const md = txt.startsWith("$$") ? txt : `$$\n${txt}\n$$`;
        blocks.push({
          id: `b${String(blocks.length + 1).padStart(4, "0")}`,
          page,
          type: "paragraph",
          section: curSection,
          text: txt,
          md,
        });
        continue;
      }

      if (rawType === "table") {
        if (inReferences && refCountInSec >= 3) {
          inReferences = false;
          refCountInSec = 0;
        }
        hasTables = true;
        const cap = joinMetaField(item.table_caption);
        const body = sanitizeMineruText(item.table_body || item.text || "").trim();
        const foot = joinMetaField(item.table_footnote);
        const plain = [cap, body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), foot].filter(Boolean).join("\n");
        if (!plain) continue;
        const mdParts = [];
        if (cap) mdParts.push(`**${cap}**`);
        if (body) mdParts.push(body);
        if (foot) mdParts.push(foot);
        blocks.push({
          id: `b${String(blocks.length + 1).padStart(4, "0")}`,
          page,
          type: "table",
          section: curSection,
          text: plain,
          md: mdParts.join("\n\n"),
        });
        continue;
      }

      if (rawType === "image" || rawType === "chart") {
        if (inReferences && refCountInSec >= 3) {
          inReferences = false;
          refCountInSec = 0;
        }
        const imgPath = String(item.img_path || "").split("/").pop();
        const uri = (imgPath && imageUriMap[imgPath]) || "";
        const cap =
          joinMetaField(rawType === "chart" ? item.chart_caption || item.image_caption : item.image_caption) ||
          joinMetaField(item.caption) ||
          (uri ? `Figure (p.${page})` : "");
        const foot = joinMetaField(rawType === "chart" ? item.chart_footnote || item.image_footnote : item.image_footnote);
        const fullCap = [cap, foot].filter(Boolean).join("\n");
        if (!uri && !fullCap) continue;
        blocks.push({
          id: `b${String(blocks.length + 1).padStart(4, "0")}`,
          page,
          type: "figure",
          section: curSection,
          text: fullCap,
          md: uri ? `![${cap}](${uri})${foot ? `\n\n${foot}` : ""}` : `_${fullCap}_`,
        });
        continue;
      }

      // Universal fallback: NEVER silently drop unknown MinerU item types (e.g. ref_text, reference, interline_equation, index, salvaged discarded/aside_text)
      {
        const rawItems = Array.isArray(item.list_items)
          ? item.list_items
          : item.table_body
          ? [item.table_body]
          : item.text
          ? [item.text]
          : [];
        const vals = rawItems
          .map((x) => sanitizeMineruText(x || "").trim())
          .filter((x) => x && !isStandalonePageNumber(x));
        if (!vals.length) continue;
        const asRef =
          rawType === "ref_text" ||
          rawType === "reference" ||
          subType === "ref_text" ||
          inReferences;
        for (const v of vals) {
          if (asRef && !isRefStopMarker(v)) {
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "reference",
              section: curSection || "参考文献",
              text: v,
              md: v,
            });
          } else {
            if (inReferences && isRefStopMarker(v)) inReferences = false;
            blocks.push({
              id: `b${String(blocks.length + 1).padStart(4, "0")}`,
              page,
              type: "paragraph",
              section: curSection,
              text: v,
              md: v,
            });
          }
        }
      }
    }

    if (!blocks.length) return markdownToBlocks(fallbackMd, maxPage);
    const titleGuess = (blocks.find((b) => b.type === "heading" && b.level === 1) || {}).text || "";
    return cleanParsedDoc(
      {
        engine: "mineru",
        pages: maxPage,
        totalPages: maxPage,
        hasTables,
        titleGuess,
        blocks,
        markdown: fallbackMd || blocks.map((b) => `<!-- p.${b.page} -->\n${b.md}`).join("\n\n"),
      },
      {
        reindex: true,
        fullMd: fallbackMd,
        publicationTitle: options.publicationTitle || "",
      },
    );
  }

  async function testToken(token, baseUrl = MINERU_BASE_DEFAULT) {
    const tok = String(token || "").trim();
    if (!tok) throw new Error("请先输入 MinerU API Key");
    const base = String(baseUrl || MINERU_BASE_DEFAULT).replace(/\/+$/, "");
    const res = await global.Zotero.HTTP.request(
      "GET",
      `${base}/extract-results/batch/az-connectivity-check`,
      {
        headers: { Authorization: `Bearer ${tok}` },
        timeout: 15000,
        successCodes: false,
        errorDelayMax: 0,
      },
    );
    if (res.status === 401 || res.status === 403) {
      throw new Error("MinerU API Key 无效或无权限（HTTP " + res.status + "）");
    }
    let data = null;
    try {
      data = JSON.parse(res.responseText);
    } catch (e) {}
    if (res.status === 200 && data && (data.code === 0 || data.code === -60012)) {
      return { ok: true, status: res.status, message: "MinerU API Key 有效，网络连通正常" };
    }
    throw new Error(`MinerU 校验异常（HTTP ${res.status}${data && data.msg ? "：" + data.msg : ""}）`);
  }

  async function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        const e = new Error("已取消 MinerU 解析");
        e.name = "AbortError";
        return reject(e);
      }
      const t = global.setTimeout(() => {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        global.clearTimeout(t);
        const e = new Error("已取消 MinerU 解析");
        e.name = "AbortError";
        reject(e);
      };
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  async function parseWithMinerU(attachmentItem, pdfPath, itemKey, prefs = {}, options = {}) {
    const token = String(prefs.mineruApiToken || "").trim();
    if (!token) {
      throw new Error("未配置 MinerU API Key");
    }
    if (!pdfPath) {
      throw new Error("未找到本地 PDF 文件");
    }
    const base = String(prefs.mineruApiUrl || MINERU_BASE_DEFAULT).replace(/\/+$/, "");
    const onStatus = options.onStatus || null;
    const signal = options.signal || null;

    const fp = await fingerprint(pdfPath);
    const cacheDir = global.PathUtils.join(Cache.getItemDir(itemKey), "mineru");
    const mdCacheFile = global.PathUtils.join(cacheDir, `${fp}.md`);
    const blocksCacheFile = global.PathUtils.join(cacheDir, `${fp}.doc.json`);

    const modelVersion = prefs.mineruModelVersion === "pipeline" ? "pipeline" : "vlm";
    const rawLang = String(prefs.mineruLanguage || "ch").trim();
    const language = !rawLang || rawLang === "auto" ? "ch" : rawLang;
    let useOcr = options.forceOcr !== undefined
      ? Boolean(options.forceOcr)
      : prefs.mineruIsOcr !== false;

    if (!options.force && !options.forceOcr) {
      if (await global.IOUtils.exists(blocksCacheFile)) {
        try {
          const cachedDoc = JSON.parse(await global.IOUtils.readUTF8(blocksCacheFile));
          if (cachedDoc && Array.isArray(cachedDoc.blocks) && cachedDoc.blocks.length) {
            const needsOcrHeal = cachedDoc.isOcr !== true && isDocTextCorrupted(cachedDoc);
            if (needsOcrHeal) {
              if (onStatus) onStatus("检测到旧缓存文字缺失/乱码，正在自动开启 OCR 重新解析…");
              useOcr = true;
            } else {
              cachedDoc.cached = true;
              return cachedDoc;
            }
          }
        } catch (e) {}
      } else if (await global.IOUtils.exists(mdCacheFile)) {
        const md = await global.IOUtils.readUTF8(mdCacheFile);
        if (md && md.trim()) {
          const doc = markdownToBlocks(md, 1);
          if (isDocTextCorrupted(doc)) {
            if (onStatus) onStatus("检测到旧缓存文字缺失/乱码，正在自动开启 OCR 重新解析…");
            useOcr = true;
          } else {
            doc.cached = true;
            return doc;
          }
        }
      } else {
        // Reuse MinerU markdown cache produced by Zotero-Agent (avoids duplicate OCR billing)
        const zamMd = zamMineruCacheFilePath(attachmentItem?.key, fp);
        if (zamMd && (await global.IOUtils.exists(zamMd))) {
          try {
            const md = await global.IOUtils.readUTF8(zamMd);
            if (md && md.trim()) {
              const doc = markdownToBlocks(md, 1);
              if (!isDocTextCorrupted(doc)) {
                await Cache.ensureDir(cacheDir);
                await global.IOUtils.writeUTF8(mdCacheFile, md);
                doc.parserSchemaVersion = PARSER_SCHEMA_VERSION;
                await global.IOUtils.writeUTF8(blocksCacheFile, JSON.stringify(doc));
                doc.cached = true;
                return doc;
              }
            }
          } catch (e) {}
        }
      }
    }

    const stat = await global.IOUtils.stat(pdfPath);
    if (!stat.size) throw new Error("PDF 文件为空");
    if (stat.size > MINERU_MAX_BYTES) throw new Error("PDF 超过 MinerU 200MB 上限");

    let fileName = String(attachmentItem.attachmentFilename || `${attachmentItem.key}.pdf`);
    if (!/\.pdf$/i.test(fileName)) fileName = `${attachmentItem.key}.pdf`;
    const dataId = `${attachmentItem.key}_${fp}`.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 128);

    if (onStatus) onStatus(useOcr ? "MinerU：正在申请 OCR 上传地址…" : "MinerU：正在申请上传地址…");
    const bytes = await global.IOUtils.read(pdfPath);
    const info = await mineruPost(
      base,
      "/file-urls/batch",
      {
        files: [
          {
            name: fileName,
            data_id: dataId,
            is_ocr: useOcr,
            language,
            enable_table: true,
            enable_formula: true,
          },
        ],
        model_version: modelVersion,
      },
      token,
    );
    const uploadUrl = info.file_urls && info.file_urls[0];
    if (!info.batch_id || !uploadUrl) {
      throw new Error("MinerU 未返回有效的上传地址");
    }

    if (onStatus) onStatus("MinerU：正在上传 PDF 到云端解析…");
    // Delete Content-Type header via Zotero's literal multipart/form-data trick
    const rawBuf =
      bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer
        : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const up = await global.Zotero.HTTP.request("PUT", uploadUrl, {
      headers: { "Content-Type": "multipart/form-data" },
      body: rawBuf,
      timeout: 0,
      successCodes: false,
      errorDelayMax: 0,
    });
    if (up.status !== 200 && up.status !== 201) {
      throw new Error(`上传 PDF 到 MinerU 失败（HTTP ${up.status}）`);
    }

    const deadline = Date.now() + MINERU_DEADLINE_MS;
    while (Date.now() < deadline) {
      await sleep(MINERU_POLL_MS, signal);
      const data = await mineruGet(base, `/extract-results/batch/${encodeURIComponent(info.batch_id)}`, token);
      const list = Array.isArray(data.extract_result) ? data.extract_result : [];
      const rec =
        list.find((x) => x.data_id && x.data_id === dataId) ||
        list.find((x) => x.file_name === fileName) ||
        list[0];
      if (!rec) continue;
      const st = String(rec.state || "");
      if (st === "done") {
        if (!rec.full_zip_url) throw new Error("MinerU 完成但未返回结果下载地址");
        if (onStatus) onStatus("MinerU：解析完成，正在下载并提取 Markdown…");
        const { markdown, contentList, imageUriMap, figureCount } = await downloadZip(
          rec.full_zip_url,
          cacheDir,
        );
        if ((!markdown || !markdown.trim()) && (!contentList || !contentList.length)) {
          throw new Error("MinerU 返回空内容");
        }
        await Cache.ensureDir(cacheDir);
        if (markdown) await global.IOUtils.writeUTF8(mdCacheFile, markdown);
        const totalPages = (rec.extract_progress && rec.extract_progress.total_pages) || 1;
        const doc = contentListToBlocks(contentList, imageUriMap, markdown, totalPages, {
          publicationTitle: options.publicationTitle || "",
        });
        doc.figureCount = figureCount;
        doc.modelVersion = modelVersion;
        doc.isOcr = useOcr;
        doc.parserSchemaVersion = PARSER_SCHEMA_VERSION;
        // If user disabled OCR and output still has broken CNKI font artifacts, auto-retry once with OCR enabled
        if (!useOcr && !options.ocrRetried && isDocTextCorrupted(doc)) {
          if (onStatus) onStatus("检测到原 PDF 字体编码损坏，已自动开启 OCR 重新解析…");
          return await parseWithMinerU(attachmentItem, pdfPath, itemKey, prefs, Object.assign({}, options, {
            force: true,
            forceOcr: true,
            ocrRetried: true,
          }));
        }
        await global.IOUtils.writeUTF8(blocksCacheFile, JSON.stringify(doc));
        return doc;
      }
      if (st === "failed") {
        throw new Error(`MinerU 解析失败：${rec.err_msg || "未知错误"}`);
      }
      if (onStatus) {
        const prog = rec.extract_progress;
        if (prog && prog.total_pages) {
          onStatus(`MinerU 云端解析中：${prog.extracted_pages || 0} / ${prog.total_pages} 页…`);
        } else {
          onStatus(`MinerU 云端排队/解析中（${st || "pending"}）…`);
        }
      }
    }
    throw new Error("MinerU 解析超时（超过 10 分钟）");
  }

  function findSuspiciousBlocks(blocks) {
    const out = [];
    const seen = new Set();
    const counts = new Map();
    for (const b of blocks || []) {
      const k = normalizeHeaderKey(b.text);
      if (k && k.length >= 4 && k.length <= 72) counts.set(k, (counts.get(k) || 0) + 1);
    }
    const pushIdx = (idx) => {
      if (idx < 0 || idx >= blocks.length || seen.has(idx)) return;
      seen.add(idx);
      out.push(blocks[idx]);
    };
    for (let i = 0; i < (blocks || []).length; i++) {
      const b = blocks[i];
      if (!b || b.type === "figure") continue;
      const t = String(b.text || "").trim();
      const key = normalizeHeaderKey(t);
      const dupHeading = b.type === "heading" && (counts.get(key) || 0) >= 2 && i > 0;
      const shortSusp = b.type === "paragraph" && t.length < 40 && !SENTENCE_END_RE.test(t);
      const noEnd =
        b.type === "paragraph" &&
        t.length > 20 &&
        !SENTENCE_END_RE.test(t) &&
        i + 1 < blocks.length &&
        blocks[i + 1].type === "paragraph";
      const gluedRef = b.type === "reference" && (t.match(/\b(?:19|20)\d{2}[a-z]?\./g) || []).length >= 2 && t.length > 220;
      const weirdHeading = b.type === "heading" && t.length > 90;
      const formatArtifact = /(?:[a-zA-Z]\\[`'^"~]|\\[`'^"~][a-zA-Z]|\\[`'^"~]\{[a-zA-Z]\}|\\(?:emph|textbf|textit)\{|<su[bp]>\s*[：:，,。.;；“”‘’"'])/i.test(t);
      if (dupHeading || shortSusp || noEnd || gluedRef || weirdHeading || formatArtifact) {
        pushIdx(i - 1);
        pushIdx(i);
        pushIdx(i + 1);
      }
    }
    return out.slice(0, 60);
  }

  function applyCleanOps(doc, ops) {
    if (!doc || !Array.isArray(doc.blocks) || !Array.isArray(ops) || !ops.length) {
      return { doc, applied: 0 };
    }
    const validTypes = new Set(["heading", "paragraph", "footnote", "reference", "quote", "list"]);
    const hasRefHeading = doc.blocks.some((b) => b && b.type === "heading" && isRefHeading(b.text));
    const headingSectionUpdates = new Map(); // heading id -> new section title
    const byId = new Map(doc.blocks.map((b) => [b.id, Object.assign({}, b)]));
    const dropIds = new Set();
    const droppedFingerprints = Array.isArray(doc.aiDroppedFingerprints)
      ? doc.aiDroppedFingerprints.slice()
      : [];
    const replacements = new Map(); // id -> Array<block>
    let maxNum = doc.blocks.length;
    for (const b of doc.blocks) {
      const m = b && b.id && String(b.id).match(/^b(\d+)$/i);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
    const maxAllowedDrops = Math.max(3, Math.floor(doc.blocks.length * 0.25));
    let dropCount = 0;
    let applied = 0;

    for (const op of ops) {
      if (!op || !op.action || !op.id) continue;
      const target = byId.get(op.id);
      if (!target || dropIds.has(op.id)) continue;

      if (op.action === "drop" && target.type !== "reference") {
        // Hard guardrail: never drop structured HTML tables with >=2 rows
        if (target.type === "table" && (String(target.md || "").match(/<tr[\s>]/gi) || []).length >= 2) continue;
        if (dropCount >= maxAllowedDrops) continue;
        dropIds.add(op.id);
        const fp = normMatchText(target.text).slice(0, 64);
        if (fp) droppedFingerprints.push(fp);
        dropCount++;
        applied++;
      } else if (op.action === "demote_heading" && target.type === "heading") {
        target.type = "paragraph";
        delete target.level;
        target.md = target.text;
        applied++;
      } else if (op.action === "set_type" && validTypes.has(op.type) && op.type !== target.type) {
        if (target.type === "table" && /<table[\s>]/i.test(String(target.md || ""))) continue;
        let nextType = op.type;
        // Guardrail: without explicit References heading (or inside Notes section), circled footnotes must NEVER become reference
        if (
          nextType === "reference" &&
          (!hasRefHeading || isNotesHeading(target.section)) &&
          isCircledFootnoteLine(target.text, { inNotesSection: isNotesHeading(target.section) })
        ) {
          nextType = "footnote";
        }
        if (nextType === target.type) continue;
        target.type = nextType;
        if (nextType === "heading") {
          target.level = Math.max(1, Math.min(3, Number(op.level) || target.level || 2));
          target.md = `${"#".repeat(target.level)} ${target.text}`;
        } else {
          delete target.level;
          target.md = target.text;
        }
        applied++;
      } else if (op.action === "fix_text" && typeof op.text === "string" && op.text.trim()) {
        const nextTxt = op.text.trim();
        const reason = String(op.reason || "");
        const origMd = String(target.md || "");
        // Hard guardrail: never overwrite HTML table / image markdown with plain text
        if (/<table[\s>]/i.test(origMd) && !(/<table[\s>]/i.test(nextTxt) && /<\/table>/i.test(nextTxt))) continue;
        if (target.type === "table" && !(/<table[\s>]/i.test(nextTxt) && /<\/table>/i.test(nextTxt)) && !/^\|.+\|\s*\n\|?\s*:?-{2,}/m.test(nextTxt)) continue;
        if (/!\[[^\]]*\]\([^)]+\)/.test(origMd) && !/!\[[^\]]*\]\([^)]+\)/.test(nextTxt)) continue;
        // Guardrail: reject accidental catastrophic truncation of long body paragraphs unless removing watermark/noise
        if (
          target.text &&
          target.text.length > 320 &&
          nextTxt.length < target.text.length * 0.2 &&
          !/水印|页眉|页脚|噪声|版权|watermark|header|footer/i.test(reason)
        ) {
          continue;
        }
        target.text = nextTxt;
        if (target.type === "heading") {
          target.section = nextTxt;
          target.md = `${"#".repeat(Math.min(3, target.level || 2))} ${nextTxt}`;
          headingSectionUpdates.set(target.id, nextTxt);
        } else {
          target.md = nextTxt;
        }
        applied++;
      } else if (op.action === "split_block" && Array.isArray(op.items) && op.items.length >= 2) {
        const built = [];
        for (const it of op.items) {
          if (!it || typeof it.text !== "string" || !it.text.trim()) continue;
          let bType = validTypes.has(it.type) ? it.type : target.type || "paragraph";
          const bTxt = it.text.trim();
          // Guardrail: without explicit References heading (or inside Notes section), circled footnotes must NEVER become reference
          if (
            bType === "reference" &&
            (!hasRefHeading || isNotesHeading(target.section)) &&
            isCircledFootnoteLine(bTxt, { inNotesSection: isNotesHeading(target.section) })
          ) {
            bType = "footnote";
          }
          const entry = {
            id: built.length === 0 ? target.id : `b${String(++maxNum).padStart(4, "0")}`,
            page: target.page || 1,
            type: bType,
            section: target.section || "",
            text: bTxt,
            md: bType === "heading" ? `${"#".repeat(Math.max(1, Math.min(3, Number(it.level) || 2)))} ${bTxt}` : bTxt,
          };
          if (bType === "heading") entry.level = Math.max(1, Math.min(3, Number(it.level) || 2));
          built.push(entry);
        }
        if (built.length >= 2) {
          replacements.set(op.id, built);
          applied++;
        }
      } else if (op.action === "merge_next" && op.next_id && byId.has(op.next_id) && !dropIds.has(op.next_id)) {
        const nx = byId.get(op.next_id);
        if (
          target.type === "table" ||
          nx.type === "table" ||
          /<table[\s>]/i.test(String(target.md || "")) ||
          /<table[\s>]/i.test(String(nx.md || ""))
        ) {
          continue;
        }
        target.text = joinSplitParagraphs(target.text, nx.text);
        target.md = joinSplitParagraphs(target.md || target.text, nx.md || nx.text);
        dropIds.add(op.next_id);
        applied++;
      }
    }

    const nextBlocks = [];
    let syncedSection = "";
    for (const b of doc.blocks) {
      if (dropIds.has(b.id)) continue;
      const itemsToPush = replacements.has(b.id) ? replacements.get(b.id) : [byId.get(b.id) || b];
      for (const nb of itemsToPush) {
        if (nb.type === "heading") {
          syncedSection = headingSectionUpdates.has(nb.id) ? headingSectionUpdates.get(nb.id) : "";
        } else if (syncedSection) {
          nb.section = syncedSection;
        }
        nextBlocks.push(nb);
      }
    }
    return {
      doc: Object.assign({}, doc, {
        blocks: nextBlocks,
        aiCleanedAt: new Date().toISOString(),
        aiDroppedFingerprints: Array.from(new Set(droppedFingerprints)),
      }),
      applied,
    };
  }

  const exported = {
    PARSER_SCHEMA_VERSION,
    sanitizeMineruText,
    isDocTextCorrupted,
    isRefHeading,
    restoreToken,
    saveToken,
    testToken,
    markdownToBlocks,
    contentListToBlocks,
    cleanParsedDoc,
    restoreFlattenedTables,
    reconcileMissingReferences,
    reconcileMissingMarkdownChunks,
    findSuspiciousBlocks,
    applyCleanOps,
    parseWithMinerU,
  };
  global.AgentZoteroMinerU = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
