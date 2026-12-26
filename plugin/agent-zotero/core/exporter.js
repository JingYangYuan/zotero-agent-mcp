/* CLI Companion Reader — Export to Zotero Child Note / Bilingual MD / Offline HTML Attachment */

(function (global) {
  "use strict";

  const md =
    global.CLICompanionMarkdown ||
    (typeof require !== "undefined" ? require("./markdown.js") : {});

  function safeFilename(name, ext) {
    const base = String(name || "paper")
      .replace(/[\\/:*?"<>|\r\n]+/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72);
    return `${base || "paper"}.${ext}`;
  }

  function getItemTitle(item) {
    try {
      return item.getField("title") || item.getDisplayTitle() || "Untitled";
    } catch (e) {
      return "Untitled";
    }
  }

  function buildBilingualMarkdown(item, doc, translations = {}, glossary = []) {
    const title = getItemTitle(item);
    const lines = [
      "---",
      `title: "${title.replace(/"/g, '\\"')}"`,
      `zotero_key: "${item.key || ""}"`,
      `engine: "${doc.engine || "pymupdf"}"`,
      `pages: ${doc.totalPages || doc.pages || 1}`,
      `exported_at: "${new Date().toISOString()}"`,
      "---",
      "",
      `# ${title}`,
      "",
    ];

    if (Array.isArray(glossary) && glossary.length > 0) {
      lines.push("## 核心术语表", "", "| 原词 | 中文译法 | 释义 |", "| --- | --- | --- |");
      for (const g of glossary) {
        lines.push(`| ${g.term} | ${g.translation} | ${g.note || ""} |`);
      }
      lines.push("");
    }

    for (const b of doc.blocks || []) {
      const tr = translations[b.id] ? String(translations[b.id]).trim() : "";
      lines.push(`<!-- p.${b.page} id:${b.id} -->`);
      if (b.type === "heading") {
        const prefix = "#".repeat(Math.min(3, b.level || 2));
        lines.push(`${prefix} ${b.text} \`[p.${b.page}]\``);
        if (tr) {
          lines.push("", `> ${tr.replace(/^#+\s+/, "")}`);
        }
        lines.push("");
      } else if (b.type === "figure") {
        lines.push(b.md || `![Figure p.${b.page}]()`, "");
      } else {
        const quoted = String(b.md || b.text)
          .split("\n")
          .map((l) => `> ${l}`)
          .join("\n");
        lines.push(`${quoted} \`[p.${b.page}]\``);
        if (tr) {
          lines.push("", tr);
        }
        lines.push("");
      }
    }
    return lines.join("\n");
  }

  function buildBilingualHTML(item, doc, translations = {}, glossary = []) {
    const title = getItemTitle(item);
    const esc = md.escapeHtml;
    const render = (s) => md.renderMarkdown(s, { citeMode: "none" });

    const glossaryHtml =
      Array.isArray(glossary) && glossary.length > 0
        ? `<section class="glossary"><h2>核心术语表</h2><table><thead><tr><th>原词</th><th>译法</th><th>说明</th></tr></thead><tbody>${glossary
            .map(
              (g) =>
                `<tr><td>${esc(g.term)}</td><td>${esc(g.translation)}</td><td>${esc(g.note || "")}</td></tr>`,
            )
            .join("")}</tbody></table></section>`
        : "";

    const blocksHtml = (doc.blocks || [])
      .map((b) => {
        const tr = translations[b.id] ? String(translations[b.id]).trim() : "";
        const srcOnly = !tr || b.type === "reference" || b.type === "figure" || b.type === "code";
        return `<article class="blk blk-${esc(b.type)}${srcOnly ? " blk-src-only" : ""}" data-page="${b.page}">
          <div class="col col-src"><span class="pbadge">p.${b.page}</span>${render(b.md || b.text)}</div>
          ${tr && !srcOnly ? `<div class="col col-dst">${render(tr)}</div>` : tr ? `<div class="col col-dst">${render(tr)}</div>` : ""}
        </article>`;
      })
      .join("\n");

    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(title)} — 双语对照</title>
<style>
  :root { --bg:#f8fafc; --card:#ffffff; --ink:#0f172a; --muted:#64748b; --border:#e2e8f0; --accent:#2563eb; --tr-bg:#f0f7ff; --tr-bar:#3b82f6; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f172a; --card:#1e293b; --ink:#f1f5f9; --muted:#94a3b8; --border:#334155; --accent:#60a5fa; --tr-bg:#172554; --tr-bar:#60a5fa; }
  }
  * { box-sizing: border-box; }
  body { margin:0; font: 15px/1.75 -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans CJK SC", sans-serif; background:var(--bg); color:var(--ink); }
  header { position:sticky; top:0; z-index:10; background:var(--card); border-bottom:1px solid var(--border); padding:10px 20px; display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  header h1 { font-size:15px; margin:0; flex:1; min-width:200px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .btns button { border:1px solid var(--border); background:var(--card); color:var(--ink); border-radius:6px; padding:4px 10px; cursor:pointer; font-size:12px; }
  .btns button.active { background:var(--accent); color:#fff; border-color:var(--accent); }
  main { max-width:1180px; margin:0 auto; padding:20px; }
  .blk { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px 16px; margin-bottom:12px; display:grid; gap:10px; }
  body.mode-stacked .blk { grid-template-columns: 1fr; }
  body.mode-side .blk { grid-template-columns: 1fr 1fr; align-items:start; }
  body.mode-source .col-dst, body.mode-target .blk:not(.blk-src-only) .col-src { display:none; }
  body.mode-side .blk.blk-src-only { grid-template-columns: 1fr; }
  .col-dst:not(.col-empty) { background:var(--tr-bg); border-left:3px solid var(--tr-bar); padding:8px 12px; border-radius:6px; }
  .pbadge { float:right; font-size:11px; color:var(--muted); background:var(--bg); border:1px solid var(--border); border-radius:4px; padding:1px 6px; margin-left:8px; }
  .col p:first-child, .col h1:first-child, .col h2:first-child, .col h3:first-child { margin-top:0; }
  .col p:last-child, .col h1:last-child, .col h2:last-child, .col h3:last-child { margin-bottom:0; }
  table { border-collapse:collapse; width:100%; font-size:13px; margin:8px 0; }
  th, td { border:1px solid var(--border); padding:6px 8px; text-align:left; }
  .glossary { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px 16px; margin-bottom:16px; }
  .cc-math-inline, .cc-math-block { font-family: "Cambria Math", "STIX Two Math", Georgia, serif; }
  .cc-math-block { background:var(--bg); padding:8px 12px; border-radius:6px; text-align:center; overflow-x:auto; line-height:1.8; }
  .cc-frac { display:inline-flex; flex-direction:column; align-items:center; vertical-align:middle; margin:0 2px; font-size:0.86em; line-height:1.08; }
  .cc-frac .cc-num { border-bottom:1px solid currentColor; padding:0 3px 1px; }
  .cc-frac .cc-den { padding:1px 3px 0; }
  .cc-fold { margin:6px 0; border:1px solid var(--border); border-radius:6px; background:var(--bg); font-size:12px; overflow:hidden; }
  .cc-fold > summary { cursor:pointer; padding:4px 9px; color:var(--muted); user-select:none; }
  .cc-j-key { color:#2563eb; } .cc-j-str { color:#047857; } .cc-j-num { color:#b45309; } .cc-j-bool { color:#9333ea; font-weight:600; }
  .cc-code-block { background:#0f172a; color:#e2e8f0; padding:10px; border-radius:6px; overflow-x:auto; font-size:13px; margin:0; }
  @media (max-width: 820px) { body.mode-side .blk { grid-template-columns: 1fr; } }
</style>
</head>
<body class="mode-stacked">
<header>
  <h1>${esc(title)}</h1>
  <div class="btns">
    <button data-mode="stacked" class="active">上下对照</button>
    <button data-mode="side">左右并排</button>
    <button data-mode="source">仅原文</button>
    <button data-mode="target">仅译文</button>
  </div>
</header>
<main>
  ${glossaryHtml}
  ${blocksHtml}
</main>
<script>
  document.querySelectorAll('[data-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.body.className = 'mode-' + btn.dataset.mode;
      document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });
</script>
</body>
</html>`;
  }

  async function saveChildAttachment(parentItem, filename, content, contentType) {
    const tmpDir = global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache", "_exports");
    await global.IOUtils.makeDirectory(tmpDir, { ignoreExisting: true, createAncestors: true });
    const filePath = global.PathUtils.join(tmpDir, filename);
    await global.IOUtils.writeUTF8(filePath, content);

    const attachment = await global.Zotero.Attachments.importFromFile({
      file: filePath,
      parentItemID: parentItem.id,
      title: filename,
      contentType,
    });
    return attachment;
  }

  async function exportBilingualHTML(parentItem, doc, translations, glossary) {
    const title = getItemTitle(parentItem);
    const filename = safeFilename(`${title} - 双语对照`, "html");
    const html = buildBilingualHTML(parentItem, doc, translations, glossary);
    return await saveChildAttachment(parentItem, filename, html, "text/html");
  }

  async function exportBilingualMarkdown(parentItem, doc, translations, glossary) {
    const title = getItemTitle(parentItem);
    const filename = safeFilename(`${title} - 双语对照`, "md");
    const markdown = buildBilingualMarkdown(parentItem, doc, translations, glossary);
    return await saveChildAttachment(parentItem, filename, markdown, "text/markdown");
  }

  async function findExistingTranslationAttachment(parentItem, filename) {
    try {
      if (!parentItem || typeof parentItem.getAttachments !== "function" || !global.Zotero?.Items?.get) {
        return null;
      }
      const ids = parentItem.getAttachments() || [];
      for (const id of ids) {
        const att = global.Zotero.Items.get(id);
        if (!att || !att.isAttachment || !att.isAttachment()) continue;
        const ct = att.attachmentContentType || "";
        const title = att.getField ? String(att.getField("title") || "") : "";
        const hasTag = typeof att.hasTag === "function" && att.hasTag("Agent-Zotero");
        if (ct === "text/markdown" && (hasTag || title === filename || /双语对照\.md$/i.test(title))) {
          return att;
        }
      }
    } catch (e) {}
    return null;
  }

  async function upsertBilingualMarkdown(parentItem, doc, translations, glossary) {
    const title = getItemTitle(parentItem);
    const filename = safeFilename(`${title} - 双语对照`, "md");
    const markdown = buildBilingualMarkdown(parentItem, doc, translations, glossary);

    const existing = await findExistingTranslationAttachment(parentItem, filename);
    if (existing) {
      try {
        const fp = existing.getFilePathAsync ? await existing.getFilePathAsync() : "";
        if (fp) {
          await global.IOUtils.writeUTF8(fp, markdown);
          if (typeof existing.addTag === "function") {
            existing.addTag("Agent-Zotero");
            existing.addTag("双语译文");
          }
          if (typeof existing.saveTx === "function") {
            await existing.saveTx();
          }
          return existing;
        }
      } catch (e) {}
    }

    const att = await saveChildAttachment(parentItem, filename, markdown, "text/markdown");
    try {
      if (att && typeof att.addTag === "function") {
        att.addTag("Agent-Zotero");
        att.addTag("双语译文");
      }
      if (att && typeof att.saveTx === "function") {
        await att.saveTx();
      }
    } catch (e) {}
    return att;
  }

  const FULLTEXT_NOTE_TAG = "Agent-Zotero-Fulltext";
  const CACHE_JSON_FILENAME = "agent-zotero-cache.json";
  const CACHE_JSON_TAG = "Agent-Zotero-Cache";
  const CACHE_SCHEMA_VERSION = 1;

  function buildBilingualNoteHTML(item, doc, translations = {}, glossary = []) {
    const title = getItemTitle(item);
    const esc = md.escapeHtml;
    const render = (s) => md.renderMarkdown(s, { citeMode: "none" });
    const blocks = (doc && Array.isArray(doc.blocks) && doc.blocks) || [];
    const trMap = translations && typeof translations === "object" ? translations : {};
    const trCount = blocks.filter((b) => b && trMap[b.id] && String(trMap[b.id]).trim()).length;
    const hasTr = trCount > 0;
    const headingLabel = hasTr ? `[Agent-Zotero] 全文对照 · ${title}` : `[Agent-Zotero] 原文精校 · ${title}`;
    const today = new Date().toISOString().slice(0, 10);
    const metaExtras = [];
    if (doc && doc.isOcr === true) metaExtras.push(`<b>ocr:</b> 1`);
    const cleanedVer = Number(doc?.autoCleanedVersion || 0);
    if (cleanedVer > 0) metaExtras.push(`<b>cleaned:</b> ${cleanedVer}`);
    const skipReason = String(doc?.mineruSkipReason || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (skipReason) metaExtras.push(`<b>skip:</b> ${esc(skipReason)}`);
    const metaSuffix = metaExtras.length ? ` · ${metaExtras.join(" · ")}` : "";

    const parts = [
      `<h2>${esc(headingLabel)}</h2>`,
      `<p><b>item_key:</b> ${esc(item?.key || "")} · <b>engine:</b> ${esc(doc?.engine || "mineru")} · <b>pages:</b> ${Number(doc?.totalPages || doc?.pages || 1)} · <b>blocks:</b> ${blocks.length} · <b>translated:</b> ${trCount} · <b>updated:</b> ${today}${metaSuffix}</p>`,
    ];

    // Compact heading TOC right at the top (so zotero_get_item children preview immediately exposes paper structure!)
    const headings = blocks.filter((b) => b && b.type === "heading" && String(b.text || "").trim()).slice(0, 30);
    if (headings.length) {
      parts.push(
        "<h3>结构目录</h3>",
        "<ul>" +
          headings
            .map((h) => {
              const ht = String(h.text || "").replace(/\s+/g, " ").trim().slice(0, 80);
              const htr = trMap[h.id] ? String(trMap[h.id]).replace(/^#+\s+/, "").replace(/\s+/g, " ").trim().slice(0, 60) : "";
              return `<li><b>[${esc(h.id)} · p.${h.page || 1}]</b> ${esc(ht)}${htr ? ` / ${esc(htr)}` : ""}</li>`;
            })
            .join("") +
          "</ul>",
      );
    }

    if (Array.isArray(glossary) && glossary.length > 0) {
      parts.push(
        "<h3>核心术语表</h3>",
        "<table><thead><tr><th>原词</th><th>译法</th><th>说明</th></tr></thead><tbody>" +
          glossary
            .map((g) => `<tr><td>${esc(g.term || "")}</td><td>${esc(g.translation || "")}</td><td>${esc(g.note || "")}</td></tr>`)
            .join("") +
          "</tbody></table>",
      );
    }

    parts.push("<h3>正文与定位索引</h3>");
    for (const b of blocks) {
      if (!b) continue;
      const anchor = `<b>[${esc(b.id || "")} · p.${b.page || 1}]</b>`;
      const rawTxt = String(b.text || "").trim();
      const rawMd = String(b.md || rawTxt).trim();
      const tr = trMap[b.id] ? String(trMap[b.id]).trim() : "";
      if (!rawTxt && b.type !== "figure") continue;

      if (b.type === "heading") {
        const trClean = tr ? ` / ${esc(tr.replace(/^#+\s+/, "").replace(/\s+/g, " ").trim())}` : "";
        parts.push(`<h3>[${esc(b.id)} · p.${b.page || 1}] ${esc(rawTxt.replace(/\s+/g, " "))}${trClean}</h3>`);
      } else if (b.type === "figure") {
        parts.push(`<p>${anchor} [图] ${esc(rawTxt.replace(/\s+/g, " ").slice(0, 240))}</p>`);
      } else if (b.type === "table") {
        parts.push(`<p>${anchor} [表]</p>`, render(rawMd));
        if (tr) parts.push(`<blockquote>${render(tr)}</blockquote>`);
      } else if (b.type === "reference") {
        parts.push(`<p>${anchor} [参] ${esc(rawTxt.replace(/\s+/g, " "))}</p>`);
      } else if (b.type === "footnote") {
        parts.push(`<p>${anchor} [注] ${esc(rawTxt.replace(/\s+/g, " "))}</p>`);
        if (tr) parts.push(`<blockquote>${esc(tr.replace(/\s+/g, " "))}</blockquote>`);
      } else if (b.type === "code") {
        parts.push(`<p>${anchor} [代码]</p>`, `<pre><code>${esc(rawTxt)}</code></pre>`);
      } else {
        const rendered = render(rawMd);
        const withAnchor = rendered.startsWith("<p>")
          ? `<p>${anchor} ${rendered.slice(3)}`
          : `<p>${anchor}</p>${rendered}`;
        parts.push(withAnchor);
        if (tr) parts.push(`<blockquote>${render(tr)}</blockquote>`);
      }
    }
    return parts.join("\n");
  }

  function findExistingFulltextNote(parentItem) {
    try {
      if (!parentItem || typeof parentItem.getNotes !== "function" || !global.Zotero?.Items?.get) {
        return null;
      }
      const ids = parentItem.getNotes() || [];
      for (const id of ids) {
        const n = global.Zotero.Items.get(id);
        if (!n || n.deleted || (typeof n.isNote === "function" && !n.isNote())) continue;
        const hasTag = typeof n.hasTag === "function" && n.hasTag(FULLTEXT_NOTE_TAG);
        if (hasTag) return n;
        const html = typeof n.getNote === "function" ? String(n.getNote() || "") : "";
        if (/^<h2>\[Agent-Zotero\]\s*(?:全文对照|原文精校)/i.test(html.trim())) {
          return n;
        }
      }
    } catch (e) {}
    return null;
  }

  function getFulltextNoteMeta(parentItem) {
    try {
      const note = findExistingFulltextNote(parentItem);
      if (!note || typeof note.getNote !== "function") return null;
      const html = String(note.getNote() || "");
      if (!/\[Agent-Zotero\]\s*(?:全文对照|原文精校)/i.test(html)) return null;
      const head = html.slice(0, 1200);
      const engineMatch = head.match(/<b>engine:<\/b>\s*([^·<\n]+)/i);
      const pagesMatch = head.match(/<b>pages:<\/b>\s*(\d+)/i);
      const blocksMatch = head.match(/<b>blocks:<\/b>\s*(\d+)/i);
      const ocrMatch = head.match(/<b>ocr:<\/b>\s*([^·<\n]+)/i);
      const cleanedMatch = head.match(/<b>cleaned:<\/b>\s*(\d+)/i);
      const skipMatch = head.match(/<b>skip:<\/b>\s*([^·<\n]+)/i);
      const blocksCount = blocksMatch ? parseInt(blocksMatch[1], 10) || 0 : 0;
      const pages = pagesMatch ? Math.max(1, parseInt(pagesMatch[1], 10) || 1) : 1;
      const mineruSkipReason = skipMatch ? decodeHtmlEntities(skipMatch[1]).trim() : "";
      const hasBody = html.includes("<h3>正文与定位索引</h3>");
      if (!hasBody && !blocksCount && !mineruSkipReason) return null;
      return {
        engine: engineMatch ? decodeHtmlEntities(engineMatch[1]).trim() : "mineru",
        pages,
        totalPages: pages,
        blocksCount,
        isOcr: Boolean(ocrMatch && /^(1|true|yes)$/i.test(ocrMatch[1].trim())),
        autoCleanedVersion: cleanedMatch ? parseInt(cleanedMatch[1], 10) || 0 : 1,
        mineruSkipReason,
      };
    } catch (e) {
      return null;
    }
  }

  function hasFulltextNote(parentItem) {
    return Boolean(findExistingFulltextNote(parentItem));
  }

  async function upsertBilingualNote(parentItem, doc, translations = {}, glossary = []) {
    if (!parentItem || !doc || !Array.isArray(doc.blocks) || !doc.blocks.length) return null;
    if (!global.Zotero || typeof global.Zotero.Item !== "function") return null;
    const html = buildBilingualNoteHTML(parentItem, doc, translations, glossary);
    const hasTr = doc.blocks.some((b) => b && translations && translations[b.id] && String(translations[b.id]).trim());

    let note = findExistingFulltextNote(parentItem);
    if (!note) {
      note = new global.Zotero.Item("note");
      note.libraryID = parentItem.libraryID;
      note.parentID = parentItem.id;
    }
    note.setNote(html);
    if (typeof note.addTag === "function") {
      note.addTag("Agent-Zotero");
      note.addTag(FULLTEXT_NOTE_TAG);
      note.addTag(hasTr ? "双语译文" : "原文精校");
    }
    if (typeof note.saveTx === "function") {
      await note.saveTx();
    }
    return note;
  }

  async function saveChildNote(parentItem, title, markdownContent, options = {}) {
    const note = new global.Zotero.Item("note");
    note.libraryID = parentItem.libraryID;
    note.parentID = parentItem.id;
    let bodyHtml = "";
    let refHtml = "";
    if (typeof md.renderMarkdownWithCitations === "function") {
      const res = md.renderMarkdownWithCitations(markdownContent, { citeIndex: options.citeIndex || null });
      bodyHtml = res.html;
      if (res.citations && res.citations.length) {
        refHtml =
          "\n<h3>引用段落与文献</h3>\n<ol>" +
          res.citations
            .map((c) => {
              const label = c.itemKey
                ? `[item:${md.escapeHtml(c.itemKey)}]`
                : c.blockId
                ? `[${md.escapeHtml(c.blockId)}]`
                : `p.${c.page}`;
              const snippet = c.preview ? ` ${md.escapeHtml(c.preview)}…` : "";
              return `<li><strong>${label}</strong>${snippet}</li>`;
            })
            .join("") +
          "</ol>";
      }
    } else {
      bodyHtml = md.renderMarkdown(markdownContent);
    }
    const htmlBody = `<h2>${md.escapeHtml(title || "Agent-Zotero 笔记")}</h2>\n${bodyHtml}${refHtml}`;
    note.setNote(htmlBody);
    note.addTag("Agent-Zotero");
    await note.saveTx();
    return note;
  }

  function decodeHtmlEntities(str) {
    return String(str || "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&amp;/gi, "&");
  }

  function stripHtmlToText(html) {
    return decodeHtmlEntities(
      String(html || "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
        .replace(/<[^>]+>/g, ""),
    )
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function parseFulltextNoteHTML(noteHTML, fallbackItemKey = "") {
    const html = String(noteHTML || "");
    if (!html || !/\[Agent-Zotero\]\s*(?:全文对照|原文精校)/i.test(html)) {
      return null;
    }

    const engineMatch = html.match(/<b>engine:<\/b>\s*([^·<\n]+)/i);
    const pagesMatch = html.match(/<b>pages:<\/b>\s*(\d+)/i);
    const ocrMatch = html.match(/<b>ocr:<\/b>\s*([^·<\n]+)/i);
    const cleanedMatch = html.match(/<b>cleaned:<\/b>\s*(\d+)/i);
    const skipMatch = html.match(/<b>skip:<\/b>\s*([^·<\n]+)/i);
    const engine = engineMatch ? decodeHtmlEntities(engineMatch[1]).trim() : "mineru";
    const totalPages = pagesMatch ? Math.max(1, parseInt(pagesMatch[1], 10) || 1) : 1;
    const isOcr = Boolean(ocrMatch && /^(1|true|yes)$/i.test(ocrMatch[1].trim()));
    const autoCleanedVersion = cleanedMatch ? Math.max(1, parseInt(cleanedMatch[1], 10) || 1) : 1;
    const mineruSkipReason = skipMatch ? decodeHtmlEntities(skipMatch[1]).trim() : "";

    const glossary = [];
    const glSection = html.match(/<h3>核心术语表<\/h3>\s*<table[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
    if (glSection) {
      const rowRe = /<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/gi;
      let rm;
      while ((rm = rowRe.exec(glSection[1])) !== null) {
        const term = stripHtmlToText(rm[1]);
        const translation = stripHtmlToText(rm[2]);
        const note = stripHtmlToText(rm[3]);
        if (term) glossary.push({ term, translation, note });
      }
    }

    const bodyIdx = html.indexOf("<h3>正文与定位索引</h3>");
    if (bodyIdx === -1) return null;
    const body = html.slice(bodyIdx + "<h3>正文与定位索引</h3>".length);

    const blocks = [];
    const translations = {};
    const markerRe = /(<h3>\[([a-zA-Z0-9_-]+)\s*·\s*p\.(\d+)\]\s*([\s\S]*?)<\/h3>)|(<p><b>\[([a-zA-Z0-9_-]+)\s*·\s*p\.(\d+)\]<\/b>\s*([\s\S]*?)<\/p>)/gi;
    const markers = [];
    let m;
    while ((m = markerRe.exec(body)) !== null) {
      if (m[1]) {
        markers.push({
          kind: "heading",
          id: m[2],
          page: Math.max(1, parseInt(m[3], 10) || 1),
          inner: m[4],
          start: m.index,
          end: m.index + m[0].length,
        });
      } else {
        markers.push({
          kind: "p",
          id: m[6],
          page: Math.max(1, parseInt(m[7], 10) || 1),
          inner: m[8],
          start: m.index,
          end: m.index + m[0].length,
        });
      }
    }
    if (!markers.length) return null;

    for (let i = 0; i < markers.length; i++) {
      const cur = markers[i];
      const nextStart = i + 1 < markers.length ? markers[i + 1].start : body.length;
      const tail = body.slice(cur.end, nextStart);
      const bqMatch = tail.match(/<blockquote>([\s\S]*?)<\/blockquote>/i);
      const bqText = bqMatch ? stripHtmlToText(bqMatch[1]) : "";

      if (cur.kind === "heading") {
        const raw = stripHtmlToText(cur.inner);
        const sepIdx = raw.indexOf(" / ");
        const text = sepIdx >= 0 ? raw.slice(0, sepIdx).trim() : raw;
        const tr = sepIdx >= 0 ? raw.slice(sepIdx + 3).trim() : bqText;
        blocks.push({ id: cur.id, page: cur.page, type: "heading", level: 2, text, md: `## ${text}` });
        if (tr) translations[cur.id] = tr;
        continue;
      }

      const inner = String(cur.inner || "").trim();
      if (/^\[图\]/.test(inner)) {
        const cap = stripHtmlToText(inner.replace(/^\[图\]\s*/, ""));
        blocks.push({ id: cur.id, page: cur.page, type: "figure", text: cap, md: cap });
      } else if (/^\[表\]/.test(inner)) {
        const tblMatch = tail.match(/(<table[\s\S]*?<\/table>)/i);
        const tblText = tblMatch ? stripHtmlToText(tblMatch[1]) : stripHtmlToText(inner.replace(/^\[表\]\s*/, ""));
        blocks.push({ id: cur.id, page: cur.page, type: "table", text: tblText, md: tblText });
        if (bqText) translations[cur.id] = bqText;
      } else if (/^\[参\]/.test(inner)) {
        const text = stripHtmlToText(inner.replace(/^\[参\]\s*/, ""));
        blocks.push({ id: cur.id, page: cur.page, type: "reference", text, md: text });
      } else if (/^\[注\]/.test(inner)) {
        const text = stripHtmlToText(inner.replace(/^\[注\]\s*/, ""));
        blocks.push({ id: cur.id, page: cur.page, type: "footnote", text, md: text });
        if (bqText) translations[cur.id] = bqText;
      } else if (/^\[代码\]/.test(inner)) {
        const preMatch = tail.match(/<pre><code>([\s\S]*?)<\/code><\/pre>/i);
        const codeText = preMatch ? decodeHtmlEntities(preMatch[1]) : "";
        blocks.push({ id: cur.id, page: cur.page, type: "code", text: codeText, md: "```\n" + codeText + "\n```" });
      } else {
        const text = stripHtmlToText(inner);
        blocks.push({ id: cur.id, page: cur.page, type: "paragraph", text, md: text });
        if (bqText) translations[cur.id] = bqText;
      }
    }

    if (!blocks.length) return null;
    const maxPage = blocks.reduce((acc, b) => Math.max(acc, b.page || 1), 1);
    const pages = Math.max(totalPages, maxPage);
    return {
      doc: {
        itemKey: fallbackItemKey || "",
        engine,
        pages,
        totalPages: pages,
        blocks,
        restoredFromNote: true,
        isOcr,
        autoCleanedVersion,
        ...(mineruSkipReason ? { mineruSkipReason } : {}),
        restoredAt: Date.now(),
      },
      translations,
      glossary,
    };
  }

  async function restoreCacheFromFulltextNote(parentItem, itemKey, cache, { trFile = "translations.json", glFile = "glossary.json" } = {}) {
    if (!parentItem || !itemKey || !cache || typeof cache.writeJSON !== "function") return null;
    try {
      const note = findExistingFulltextNote(parentItem);
      if (!note || typeof note.getNote !== "function") return null;
      const html = String(note.getNote() || "");
      const parsed = parseFulltextNoteHTML(html, itemKey);
      if (!parsed || !parsed.doc || !Array.isArray(parsed.doc.blocks) || !parsed.doc.blocks.length) {
        return null;
      }
      await cache.writeJSON(itemKey, "doc.json", parsed.doc);
      if (parsed.translations && Object.keys(parsed.translations).length > 0) {
        const existingTr = (await cache.readJSON(itemKey, trFile, null)) || {};
        if (!Object.keys(existingTr).length) {
          await cache.writeJSON(itemKey, trFile, parsed.translations);
        }
      }
      if (parsed.glossary && parsed.glossary.length > 0) {
        const existingGl = (await cache.readJSON(itemKey, glFile, null)) || [];
        if (!existingGl.length) {
          await cache.writeJSON(itemKey, glFile, parsed.glossary);
        }
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function findExistingCacheAttachment(parentItem) {
    try {
      if (!parentItem || typeof parentItem.getAttachments !== "function" || !global.Zotero?.Items?.get) {
        return null;
      }
      const ids = parentItem.getAttachments() || [];
      for (const id of ids) {
        const att = global.Zotero.Items.get(id);
        if (!att || att.deleted || (typeof att.isAttachment === "function" && !att.isAttachment())) continue;
        const hasTag = typeof att.hasTag === "function" && att.hasTag(CACHE_JSON_TAG);
        const title = typeof att.getField === "function" ? String(att.getField("title") || "") : "";
        const fname = String(att.attachmentFilename || "");
        if (hasTag || title === CACHE_JSON_FILENAME || fname === CACHE_JSON_FILENAME) {
          return att;
        }
      }
    } catch (e) {}
    return null;
  }

  function hasCacheJSONAttachment(parentItem) {
    return Boolean(findExistingCacheAttachment(parentItem));
  }

  function sanitizeDocForCloud(doc) {
    if (!doc || typeof doc !== "object") return null;
    const out = Object.assign({}, doc);
    delete out.pdfPath;
    if (Array.isArray(out.blocks) && out.blocks.length > 0) {
      delete out.markdown;
    }
    delete out.restoredFromNote;
    delete out.restoredFromCacheAttachment;
    return out;
  }

  function buildCacheBundle(parentItem, itemKey, doc, { translationsByLang = {}, glossaryByLang = {}, annotationsMap = null } = {}) {
    const cleanDoc = sanitizeDocForCloud(doc);
    if (!cleanDoc || !Array.isArray(cleanDoc.blocks) || !cleanDoc.blocks.length) return null;
    const bundle = {
      schemaVersion: CACHE_SCHEMA_VERSION,
      itemKey: itemKey || cleanDoc.itemKey || (parentItem && parentItem.key) || "",
      updatedAt: Date.now(),
      doc: cleanDoc,
      translationsByLang: translationsByLang && typeof translationsByLang === "object" ? translationsByLang : {},
      glossaryByLang: glossaryByLang && typeof glossaryByLang === "object" ? glossaryByLang : {},
    };
    if (annotationsMap && typeof annotationsMap === "object" && Object.keys(annotationsMap).length > 0) {
      bundle.annotationsMap = annotationsMap;
    }
    return bundle;
  }

  function bundleSignature(bundle) {
    if (!bundle) return "";
    const copy = Object.assign({}, bundle);
    delete copy.updatedAt;
    return JSON.stringify(copy);
  }

  async function collectLocalCacheMaps(itemKey, cache, { translations = null, trFile = "translations.json", glossary = null, glFile = "glossary.json" } = {}) {
    const translationsByLang = {};
    const glossaryByLang = {};
    let annotationsMap = null;
    try {
      if (cache && typeof cache.getItemDir === "function" && global.IOUtils?.getChildren && global.IOUtils?.exists) {
        const dir = cache.getItemDir(itemKey);
        if (await global.IOUtils.exists(dir)) {
          const children = await global.IOUtils.getChildren(dir);
          for (const p of children || []) {
            const name = String(p || "").split(/[\\/]/).pop();
            if (/^translations(?:\.[^.]+)?\.json$/.test(name)) {
              const data = await cache.readJSON(itemKey, name, null);
              if (data && typeof data === "object" && Object.keys(data).length > 0) {
                translationsByLang[name] = data;
              }
            } else if (/^glossary(?:\.[^.]+)?\.json$/.test(name)) {
              const data = await cache.readJSON(itemKey, name, null);
              if (Array.isArray(data) && data.length > 0) {
                glossaryByLang[name] = data;
              }
            } else if (name === "annotations-map.json") {
              const data = await cache.readJSON(itemKey, name, null);
              if (data && typeof data === "object" && Object.keys(data).length > 0) {
                annotationsMap = data;
              }
            }
          }
        }
      }
    } catch (e) {}
    if (translations && typeof translations === "object" && Object.keys(translations).length > 0) {
      translationsByLang[trFile] = translations;
    } else if (!translationsByLang[trFile] && cache && typeof cache.readJSON === "function") {
      const fallbackTr = await cache.readJSON(itemKey, trFile, null);
      if (fallbackTr && typeof fallbackTr === "object" && Object.keys(fallbackTr).length > 0) {
        translationsByLang[trFile] = fallbackTr;
      }
    }
    if (Array.isArray(glossary) && glossary.length > 0) {
      glossaryByLang[glFile] = glossary;
    } else if (!glossaryByLang[glFile] && cache && typeof cache.readJSON === "function") {
      const fallbackGl = await cache.readJSON(itemKey, glFile, null);
      if (Array.isArray(fallbackGl) && fallbackGl.length > 0) {
        glossaryByLang[glFile] = fallbackGl;
      }
    }
    if (!annotationsMap && cache && typeof cache.readJSON === "function") {
      const fallbackMap = await cache.readJSON(itemKey, "annotations-map.json", null);
      if (fallbackMap && typeof fallbackMap === "object" && Object.keys(fallbackMap).length > 0) {
        annotationsMap = fallbackMap;
      }
    }
    return { translationsByLang, glossaryByLang, annotationsMap };
  }

  function docQualityRank(doc) {
    if (!doc || !Array.isArray(doc.blocks) || !doc.blocks.length) return -1;
    if (doc.restoredFromNote) return 0;
    if (String(doc.engine || "").toLowerCase() === "mineru") return 2;
    return 1;
  }

  function docFreshnessTime(doc, bundleUpdatedAt = 0) {
    if (!doc || typeof doc !== "object") return 0;
    return Number(doc.aiCleanedAt || doc.parsedAt || bundleUpdatedAt || 0) || 0;
  }

  function compareCacheDocs(nextDoc, nextUpdatedAt, prevDoc, prevUpdatedAt, { structuralOnly = false } = {}) {
    const nextRank = docQualityRank(nextDoc);
    const prevRank = docQualityRank(prevDoc);
    if (nextRank !== prevRank) return nextRank > prevRank ? 1 : -1;

    const nextVer = Number((nextDoc && nextDoc.autoCleanedVersion) || 0) || 0;
    const prevVer = Number((prevDoc && prevDoc.autoCleanedVersion) || 0) || 0;
    if (nextVer !== prevVer) return nextVer > prevVer ? 1 : -1;

    const nextCount = Array.isArray(nextDoc && nextDoc.blocks) ? nextDoc.blocks.length : 0;
    const prevCount = Array.isArray(prevDoc && prevDoc.blocks) ? prevDoc.blocks.length : 0;
    if (nextCount !== prevCount) return nextCount > prevCount ? 1 : -1;

    if (structuralOnly) return 0;

    const nextTs = docFreshnessTime(nextDoc, nextUpdatedAt);
    const prevTs = docFreshnessTime(prevDoc, prevUpdatedAt);
    if (nextTs !== prevTs) return nextTs > prevTs ? 1 : -1;
    return 0;
  }

  function mergeBundleMapsInto(targetBundle, cloudBundle) {
    if (!targetBundle || !cloudBundle) return;
    const trTarget = targetBundle.translationsByLang && typeof targetBundle.translationsByLang === "object"
      ? Object.assign({}, targetBundle.translationsByLang)
      : {};
    const trCloud = cloudBundle.translationsByLang && typeof cloudBundle.translationsByLang === "object"
      ? cloudBundle.translationsByLang
      : {};
    for (const [name, cloudTr] of Object.entries(trCloud)) {
      if (!/^translations(?:\.[^.]+)?\.json$/.test(name)) continue;
      const { merged } = mergeTranslationMaps(trTarget[name] || {}, cloudTr);
      if (Object.keys(merged).length > 0) trTarget[name] = merged;
    }
    targetBundle.translationsByLang = trTarget;

    const glTarget = targetBundle.glossaryByLang && typeof targetBundle.glossaryByLang === "object"
      ? Object.assign({}, targetBundle.glossaryByLang)
      : {};
    const glCloud = cloudBundle.glossaryByLang && typeof cloudBundle.glossaryByLang === "object"
      ? cloudBundle.glossaryByLang
      : {};
    for (const [name, cloudGl] of Object.entries(glCloud)) {
      if (!/^glossary(?:\.[^.]+)?\.json$/.test(name)) continue;
      const { merged } = mergeGlossaryLists(glTarget[name] || [], cloudGl);
      if (merged.length > 0) glTarget[name] = merged;
    }
    targetBundle.glossaryByLang = glTarget;

    if (cloudBundle.annotationsMap && typeof cloudBundle.annotationsMap === "object" && Object.keys(cloudBundle.annotationsMap).length > 0) {
      const { merged } = mergeTranslationMaps(targetBundle.annotationsMap || {}, cloudBundle.annotationsMap);
      if (Object.keys(merged).length > 0) targetBundle.annotationsMap = merged;
    }
  }

  function markAttachmentForUpload(att) {
    try {
      const syncLocal = global.Zotero?.Sync?.Storage?.Local;
      const toUpload =
        syncLocal && typeof syncLocal.SYNC_STATE_TO_UPLOAD === "number"
          ? syncLocal.SYNC_STATE_TO_UPLOAD
          : 0;
      if (att && "attachmentSyncState" in att) {
        att.attachmentSyncState = toUpload;
      } else if (att && typeof att === "object") {
        att.attachmentSyncState = toUpload;
      }
      if (syncLocal && typeof syncLocal.resetFileSyncState === "function") {
        syncLocal.resetFileSyncState(att);
      }
    } catch (e) {}
  }

  async function upsertCacheJSONAttachment(parentItem, itemKey, doc, cache, opts = {}) {
    if (!parentItem || !itemKey || !doc || !Array.isArray(doc.blocks) || !doc.blocks.length) return null;
    if (!global.Zotero?.Attachments?.importFromFile && !findExistingCacheAttachment(parentItem)) return null;
    try {
      const forceDoc = Boolean(opts && opts.forceDoc);
      const onChanged = opts && typeof opts.onChanged === "function" ? opts.onChanged : null;
      const maps = await collectLocalCacheMaps(itemKey, cache, opts);
      const bundle = buildCacheBundle(parentItem, itemKey, doc, maps);
      if (!bundle) return null;

      const existing = findExistingCacheAttachment(parentItem);
      if (existing) {
        let fp = "";
        try {
          fp = typeof existing.getFilePathAsync === "function" ? await existing.getFilePathAsync() : "";
        } catch (e) {}
        if (fp) {
          let prevBundle = null;
          try {
            if (global.IOUtils?.exists && (await global.IOUtils.exists(fp))) {
              const prevRaw = await global.IOUtils.readUTF8(fp);
              prevBundle = JSON.parse(prevRaw);
            }
          } catch (e) {}
          if (prevBundle && prevBundle.doc && Array.isArray(prevBundle.doc.blocks) && prevBundle.doc.blocks.length) {
            mergeBundleMapsInto(bundle, prevBundle);
            if (!forceDoc) {
              const cmp = compareCacheDocs(bundle.doc, bundle.updatedAt, prevBundle.doc, prevBundle.updatedAt);
              const structuralCmp = compareCacheDocs(bundle.doc, bundle.updatedAt, prevBundle.doc, prevBundle.updatedAt, {
                structuralOnly: true,
              });
              // Keep the existing cloud doc if it is strictly better, or structurally tied and not older.
              if (cmp < 0 || structuralCmp === 0) {
                bundle.doc = sanitizeDocForCloud(prevBundle.doc) || prevBundle.doc;
              }
            }
            if (bundleSignature(prevBundle) === bundleSignature(bundle)) {
              return existing;
            }
          }
          await global.IOUtils.writeUTF8(fp, JSON.stringify(bundle));
          markAttachmentForUpload(existing);
          if (typeof existing.addTag === "function") {
            existing.addTag("Agent-Zotero");
            existing.addTag(CACHE_JSON_TAG);
          }
          if (typeof existing.saveTx === "function") {
            await existing.saveTx();
          }
          if (onChanged) {
            try { onChanged(existing); } catch (e) {}
          }
          return existing;
        }
        // Existing attachment record is synced from another machine but file not downloaded yet — try downloading first, do not overwrite blindly.
        return existing;
      }

      const jsonText = JSON.stringify(bundle);
      const att = await saveChildAttachment(parentItem, CACHE_JSON_FILENAME, jsonText, "application/json");
      if (att) {
        try {
          markAttachmentForUpload(att);
          if (typeof att.addTag === "function") {
            att.addTag("Agent-Zotero");
            att.addTag(CACHE_JSON_TAG);
          }
          if (typeof att.saveTx === "function") {
            await att.saveTx();
          }
        } catch (e) {}
        if (onChanged) {
          try { onChanged(att); } catch (e) {}
        }
      }
      return att;
    } catch (e) {
      return null;
    }
  }

  function mergeTranslationMaps(localTr, cloudTr) {
    const out = Object.assign({}, localTr && typeof localTr === "object" ? localTr : {});
    let changed = false;
    for (const [k, v] of Object.entries(cloudTr && typeof cloudTr === "object" ? cloudTr : {})) {
      const cur = out[k];
      const curEmpty = !cur || (typeof cur === "string" && !cur.trim());
      const nextNonEmpty = v && (typeof v !== "string" || v.trim());
      if (curEmpty && nextNonEmpty) {
        out[k] = v;
        changed = true;
      }
    }
    return { merged: out, changed };
  }

  function mergeGlossaryLists(localGl, cloudGl) {
    const out = Array.isArray(localGl) ? localGl.slice() : [];
    const seen = new Set(out.map((g) => String((g && g.term) || "").toLowerCase().trim()).filter(Boolean));
    let changed = false;
    for (const g of Array.isArray(cloudGl) ? cloudGl : []) {
      const key = String((g && g.term) || "").toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(g);
      changed = true;
    }
    return { merged: out, changed };
  }

  async function restoreCacheFromAttachment(
    parentItem,
    itemKey,
    cache,
    {
      targetTrFile = "translations.json",
      targetGlFile = "glossary.json",
      translationsOnly = false,
      upgradeIfBetter = false,
      localDoc = null,
    } = {},
  ) {
    if (!parentItem || !itemKey || !cache || typeof cache.writeJSON !== "function") return null;
    try {
      const att = findExistingCacheAttachment(parentItem);
      if (!att) return null;
      let fp = typeof att.getFilePathAsync === "function" ? await att.getFilePathAsync() : "";
      if (!fp || (global.IOUtils?.exists && !(await global.IOUtils.exists(fp)))) {
        try {
          if (global.Zotero.Sync?.Runner && typeof global.Zotero.Sync.Runner.downloadFile === "function") {
            await global.Zotero.Sync.Runner.downloadFile(att);
            fp = typeof att.getFilePathAsync === "function" ? await att.getFilePathAsync() : "";
          } else if (global.Zotero.Sync?.Storage?.Local && typeof global.Zotero.Sync.Storage.Local.downloadFile === "function") {
            await global.Zotero.Sync.Storage.Local.downloadFile(att);
            fp = typeof att.getFilePathAsync === "function" ? await att.getFilePathAsync() : "";
          }
        } catch (e) {}
      }
      if (!fp) return null;
      if (global.IOUtils?.exists && !(await global.IOUtils.exists(fp))) return null;
      const raw = await global.IOUtils.readUTF8(fp);
      const bundle = JSON.parse(raw);
      if (!bundle || !bundle.doc || !Array.isArray(bundle.doc.blocks) || !bundle.doc.blocks.length) {
        return null;
      }

      const restoredFiles = [];
      let restoredDoc = null;
      let docUpgraded = false;
      const shouldUpgradeDoc =
        upgradeIfBetter &&
        localDoc &&
        compareCacheDocs(bundle.doc, bundle.updatedAt, localDoc, 0, { structuralOnly: true }) > 0;
      if (!translationsOnly || shouldUpgradeDoc) {
        restoredDoc = Object.assign({}, bundle.doc, {
          itemKey: itemKey || bundle.itemKey || "",
          restoredFromCacheAttachment: true,
          restoredAt: Date.now(),
        });
        delete restoredDoc.restoredFromNote;
        await cache.writeJSON(itemKey, "doc.json", restoredDoc);
        restoredFiles.push("doc.json");
        docUpgraded = Boolean(shouldUpgradeDoc);
      }

      const trMap = bundle.translationsByLang && typeof bundle.translationsByLang === "object" ? bundle.translationsByLang : {};
      for (const [name, cloudTr] of Object.entries(trMap)) {
        if (!/^translations(?:\.[^.]+)?\.json$/.test(name)) continue;
        const localTr = (await cache.readJSON(itemKey, name, null)) || {};
        const { merged, changed } = mergeTranslationMaps(localTr, cloudTr);
        if (changed) {
          await cache.writeJSON(itemKey, name, merged);
          restoredFiles.push(name);
        }
      }

      const glMap = bundle.glossaryByLang && typeof bundle.glossaryByLang === "object" ? bundle.glossaryByLang : {};
      for (const [name, cloudGl] of Object.entries(glMap)) {
        if (!/^glossary(?:\.[^.]+)?\.json$/.test(name)) continue;
        const localGl = (await cache.readJSON(itemKey, name, null)) || [];
        const { merged, changed } = mergeGlossaryLists(localGl, cloudGl);
        if (changed) {
          await cache.writeJSON(itemKey, name, merged);
          restoredFiles.push(name);
        }
      }

      if (bundle.annotationsMap && typeof bundle.annotationsMap === "object" && Object.keys(bundle.annotationsMap).length > 0) {
        const localMap = (await cache.readJSON(itemKey, "annotations-map.json", null)) || {};
        const { merged, changed } = mergeTranslationMaps(localMap, bundle.annotationsMap);
        if (changed) {
          await cache.writeJSON(itemKey, "annotations-map.json", merged);
          restoredFiles.push("annotations-map.json");
        }
      }

      return {
        doc: restoredDoc || bundle.doc,
        docUpgraded,
        translations: trMap[targetTrFile] || {},
        glossary: glMap[targetGlFile] || [],
        updatedAt: bundle.updatedAt || 0,
        restoredFiles,
      };
    } catch (e) {
      return null;
    }
  }

  const exported = {
    FULLTEXT_NOTE_TAG,
    CACHE_JSON_FILENAME,
    CACHE_JSON_TAG,
    CACHE_SCHEMA_VERSION,
    safeFilename,
    buildBilingualMarkdown,
    buildBilingualHTML,
    buildBilingualNoteHTML,
    hasFulltextNote,
    getFulltextNoteMeta,
    findExistingFulltextNote,
    parseFulltextNoteHTML,
    restoreCacheFromFulltextNote,
    findExistingCacheAttachment,
    hasCacheJSONAttachment,
    docQualityRank,
    compareCacheDocs,
    buildCacheBundle,
    upsertCacheJSONAttachment,
    restoreCacheFromAttachment,
    exportBilingualHTML,
    exportBilingualMarkdown,
    upsertBilingualMarkdown,
    upsertBilingualNote,
    saveChildNote,
  };
  global.CLICompanionExporter = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
