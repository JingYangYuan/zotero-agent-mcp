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

  const exported = {
    FULLTEXT_NOTE_TAG,
    safeFilename,
    buildBilingualMarkdown,
    buildBilingualHTML,
    buildBilingualNoteHTML,
    hasFulltextNote,
    getFulltextNoteMeta,
    findExistingFulltextNote,
    parseFulltextNoteHTML,
    restoreCacheFromFulltextNote,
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
