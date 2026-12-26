/* CLI Companion Reader — Multi-tier PDF -> Structured Markdown Parser
 * Tier 1: Local Python3 + PyMuPDF (two-column aware, headings, tables, figures)
 * Tier 2: Local pdftotext -layout fallback
 * Tier 3: Zotero built-in fulltext index fallback
 * Optional: MinerU API (configured in preferences)
 */

(function (global) {
  "use strict";

  const Runner =
    global.CLICompanionRunner ||
    (typeof require !== "undefined" ? require("./cli-runner.js") : null);
  const Cache =
    global.CLICompanionCache ||
    (typeof require !== "undefined" ? require("./cache.js") : null);

  function splitPlainTextIntoBlocks(rawText, engineName = "plaintext") {
    const src = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const pages = src.split("\f");
    const blocks = [];
    let idx = 0;

    for (let pi = 0; pi < pages.length; pi++) {
      const pnum = pi + 1;
      const chunks = pages[pi]
        .split(/\n{2,}/)
        .map((c) => c.replace(/-\n(?=[a-z])/g, "").replace(/\n+/g, " ").replace(/[ \t]{2,}/g, " ").trim())
        .filter((c) => c.length > 0);

      for (const ch of chunks) {
        idx++;
        const isHeading =
          ch.length <= 90 &&
          !/[。！？.!?]$/.test(ch) &&
          /^(?:\d+(?:\.\d+){0,2}\.?\s|[IVX]+\.\s|[一二三四五六七八九十]+、|Abstract|Introduction|Conclusion|References|Discussion|Method|Results)/i.test(ch);
        blocks.push({
          id: `b${String(idx).padStart(4, "0")}`,
          page: pnum,
          type: isHeading ? "heading" : "paragraph",
          level: isHeading ? 2 : undefined,
          text: ch,
          md: isHeading ? `## ${ch}` : ch,
        });
      }
    }

    return {
      engine: engineName,
      pages: Math.max(1, pages.filter((p) => p.trim()).length),
      totalPages: Math.max(1, pages.filter((p) => p.trim()).length),
      hasTables: false,
      figureCount: 0,
      titleGuess: "",
      blocks,
      markdown: blocks.map((b) => `<!-- p.${b.page} -->\n${b.md}`).join("\n\n"),
    };
  }

  async function ensurePythonExtractorScript() {
    const scriptSrc = global.PYTHON_EXTRACTOR_SRC || "";
    if (!scriptSrc) {
      throw new Error("未打包 extract_pdf.py 源码。");
    }
    const binDir = global.PathUtils.join(Cache.getRootDir(), "_bin");
    await Cache.ensureDir(binDir);
    const scriptPath = global.PathUtils.join(binDir, "extract_pdf.py");
    await global.IOUtils.writeUTF8(scriptPath, scriptSrc);
    return scriptPath;
  }

  async function parseWithPyMuPDF(pdfPath, itemKey, prefs) {
    const py = await Runner.resolveExecutable(prefs.pythonPath || "python3");
    if (!py) throw new Error("未找到 python3");
    const scriptPath = await ensurePythonExtractorScript();
    const outJson = global.PathUtils.join(Cache.getItemDir(itemKey), "_parsed.tmp.json");
    await Cache.ensureDir(Cache.getItemDir(itemKey));

    const args = [scriptPath, "--pdf", pdfPath, "--out", outJson];
    if (Number(prefs.maxPages) > 0) {
      args.push("--max-pages", String(Math.floor(Number(prefs.maxPages))));
    }
    if (prefs.extractImages) {
      const figDir = Cache.getFiguresDir(itemKey);
      await Cache.ensureDir(figDir);
      args.push("--extract-images", "--image-dir", figDir);
    }

    const res = await Runner.runRawProcess({
      command: py,
      args,
      timeoutMs: 120000,
    });
    if (res.exitCode !== 0) {
      throw new Error(`PyMuPDF 解析失败: ${res.stderr.slice(0, 400)}`);
    }
    const text = await global.IOUtils.readUTF8(outJson);
    try {
      await global.IOUtils.remove(outJson);
    } catch (e) {}
    return JSON.parse(text);
  }

  async function parseWithPdftotext(pdfPath, prefs) {
    const bin = await Runner.resolveExecutable("pdftotext");
    if (!bin) throw new Error("未找到 pdftotext");
    const args = ["-enc", "UTF-8"];
    if (Number(prefs.maxPages) > 0) {
      args.push("-l", String(Math.floor(Number(prefs.maxPages))));
    }
    args.push(pdfPath, "-");
    const res = await Runner.runRawProcess({ command: bin, args, timeoutMs: 60000 });
    if (res.exitCode !== 0) {
      throw new Error(`pdftotext 解析失败: ${res.stderr.slice(0, 300)}`);
    }
    return splitPlainTextIntoBlocks(res.stdout, "pdftotext");
  }

  async function parseWithZoteroFulltext(attachmentItem) {
    if (!attachmentItem || !global.Zotero.Fulltext) {
      throw new Error("Zotero Fulltext 不可用");
    }
    const content = await global.Zotero.Fulltext.getItemContent(attachmentItem.id);
    const txt = content && content.content ? content.content : "";
    if (!txt.trim()) {
      throw new Error("Zotero 全文索引为空（请先在 Zotero 中建立索引或使用 PyMuPDF）。");
    }
    return splitPlainTextIntoBlocks(txt, "zotero-fulltext");
  }

  const PAGE_LIMIT_ERR_MSG = "超过 200 页，无法扫描为 Markdown（请拆分 PDF 后再试）";

  function isPageLimitMessage(msg) {
    return /number of pages exceeds limit|exceeds.*200\s*pages|too many pages|超过\s*200\s*页/i.test(
      String(msg || ""),
    );
  }

  function createPageLimitError(rawReason = "") {
    const err = new Error(PAGE_LIMIT_ERR_MSG);
    err.code = "MINERU_PAGE_LIMIT";
    if (rawReason) err.mineruSkipReason = rawReason;
    return err;
  }

  function isPermanentMineruSkip(cached) {
    if (!cached) return false;
    if (cached.mineruSkipReason) return true;
    const pages = Number(cached.totalPages || cached.pages || 0);
    if (pages > 200) return true;
    const warnings = Array.isArray(cached.warnings) ? cached.warnings : [];
    return warnings.some((w) =>
      /number of pages exceeds limit|exceeds.*200\s*pages|file size exceeds|exceeds.*200\s*mb|too many pages/i.test(
        String(w || ""),
      ),
    );
  }

  function isCacheCompatible(cached, mode, hasMineruKey) {
    if (!cached || !Array.isArray(cached.blocks) || !cached.blocks.length) return false;
    if (cached.restoredFromCacheAttachment) return true;
    if (cached.restoredFromNote) return true;
    const eng = String(cached.engine || "");
    if (mode === "mineru" && hasMineruKey) {
      if (eng !== "mineru") {
        // Respect cached local fallback when cloud MinerU permanently rejected the PDF (e.g. >200 pages / >200MB)
        return isPermanentMineruSkip(cached);
      }
      const MinerU = global.AgentZoteroMinerU;
      if (
        MinerU &&
        typeof MinerU.isDocTextCorrupted === "function" &&
        cached.isOcr !== true &&
        MinerU.isDocTextCorrupted(cached)
      ) {
        return false;
      }
      return true;
    }
    if (mode === "pymupdf") return eng === "pymupdf";
    if (mode === "pdftotext") return eng === "pdftotext";
    if (mode === "zotero") return eng === "zotero-fulltext";
    return true;
  }

  async function parseAttachment(attachmentItem, parentKey, prefs = {}, options = {}) {
    const force = Boolean(options.force);
    const cacheKey = parentKey || attachmentItem.key;
    const mode = prefs.pdfParser || "mineru";
    const hasMineruKey = Boolean(String(prefs.mineruApiToken || "").trim());

    if (!force) {
      const cached = await Cache.readJSON(cacheKey, "doc.json", null);
      if (isCacheCompatible(cached, mode, hasMineruKey)) {
        return cached;
      }
    }

    if (force && mode === "mineru" && hasMineruKey) {
      const cached = await Cache.readJSON(cacheKey, "doc.json", null);
      if (cached && Number(cached.totalPages || cached.pages || 0) > 200) {
        throw createPageLimitError(`PDF 共 ${Number(cached.totalPages || cached.pages)} 页，超过 200 页上限`);
      }
    }

    const pdfPath = attachmentItem ? await attachmentItem.getFilePathAsync() : "";
    const onStatus = options.onStatus || null;
    let doc = null;
    let mineruSkipReason = "";
    const errors = [];

    if (mode === "mineru" && pdfPath) {
      const MinerU = global.AgentZoteroMinerU;
      if (MinerU && String(prefs.mineruApiToken || "").trim()) {
        try {
          doc = await MinerU.parseWithMinerU(attachmentItem, pdfPath, cacheKey, prefs, {
            force,
            onStatus,
            signal: options.signal || null,
            publicationTitle: options.publicationTitle || "",
          });
        } catch (e) {
          if (e && e.name === "AbortError") throw e;
          const msg = e.message || String(e);
          if (isPageLimitMessage(msg)) {
            throw createPageLimitError(msg);
          }
          if (/file size exceeds|exceeds.*200\s*mb/i.test(msg)) {
            mineruSkipReason = msg;
          }
          errors.push(`MinerU 失败已自动回退本地解析：${msg}`);
        }
      } else {
        errors.push("未填写 MinerU API Key，已自动回退本地 PyMuPDF 解析（可在 设置 → Agent-Zotero 填写）。");
      }
    }

    if (!doc && (mode === "auto" || mode === "pymupdf" || mode === "mineru") && pdfPath) {
      try {
        if (onStatus) onStatus("正在使用本地 PyMuPDF 解析 PDF…");
        doc = await parseWithPyMuPDF(pdfPath, cacheKey, prefs);
      } catch (e) {
        errors.push(e.message || String(e));
      }
    }

    if (!doc && (mode === "auto" || mode === "pdftotext" || mode === "mineru") && pdfPath) {
      try {
        doc = await parseWithPdftotext(pdfPath, prefs);
      } catch (e) {
        errors.push(e.message || String(e));
      }
    }

    if (!doc && (mode === "auto" || mode === "zotero" || mode === "mineru" || !pdfPath)) {
      try {
        doc = await parseWithZoteroFulltext(attachmentItem);
      } catch (e) {
        errors.push(e.message || String(e));
      }
    }

    if (!doc || !doc.blocks || !doc.blocks.length) {
      throw new Error(`无法解析该文献正文：${errors.join(" | ") || "未知错误"}`);
    }

    doc.attachmentKey = attachmentItem.key;
    doc.pdfPath = pdfPath;
    doc.parsedAt = new Date().toISOString();
    doc.warnings = errors;
    if (mineruSkipReason) {
      doc.mineruSkipReason = mineruSkipReason;
    }
    await Cache.writeJSON(cacheKey, "doc.json", doc);
    return doc;
  }

  const exported = {
    splitPlainTextIntoBlocks,
    isPageLimitMessage,
    isPermanentMineruSkip,
    isCacheCompatible,
    parseAttachment,
  };
  global.CLICompanionPdfParser = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
