/* CLI Companion Reader — Persistent Local Cache (IOUtils / PathUtils) */

(function (global) {
  "use strict";

  function getRootDir() {
    return global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache");
  }

  function sanitizeKey(key) {
    return String(key || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_");
  }

  function getItemDir(itemKey) {
    return global.PathUtils.join(getRootDir(), sanitizeKey(itemKey));
  }

  function getFiguresDir(itemKey) {
    return global.PathUtils.join(getItemDir(itemKey), "figures");
  }

  async function ensureDir(path) {
    await global.IOUtils.makeDirectory(path, { ignoreExisting: true, createAncestors: true });
    return path;
  }

  async function readJSON(itemKey, filename, fallback = null) {
    try {
      const path = global.PathUtils.join(getItemDir(itemKey), filename);
      const exists = await global.IOUtils.exists(path);
      if (!exists) return fallback;
      const raw = await global.IOUtils.readUTF8(path);
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  async function writeJSON(itemKey, filename, data) {
    const dir = await ensureDir(getItemDir(itemKey));
    const path = global.PathUtils.join(dir, filename);
    await global.IOUtils.writeUTF8(path, JSON.stringify(data, null, 2));
    return path;
  }

  async function clearItem(itemKey) {
    const dir = getItemDir(itemKey);
    try {
      if (await global.IOUtils.exists(dir)) {
        await global.IOUtils.remove(dir, { recursive: true });
      }
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  async function clearAll() {
    const dir = getRootDir();
    try {
      if (await global.IOUtils.exists(dir)) {
        await global.IOUtils.remove(dir, { recursive: true });
      }
      await ensureDir(dir);
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  async function getStats() {
    const dir = getRootDir();
    try {
      if (!(await global.IOUtils.exists(dir))) {
        return { items: 0, dir };
      }
      const children = await global.IOUtils.getChildren(dir);
      return { items: children.length, dir };
    } catch (e) {
      return { items: 0, dir };
    }
  }

  const TR_TRAIL_FN_RE = /(?:\s*(?:<sup\b[^>]*>[\s\S]*?<\/sup>|\$\^\{[^}]+\}\$|[⁰¹²³⁴⁵⁶⁷⁸⁹①-⑳]+))+\s*$/i;
  const TR_TRAIL_ASCII_FN_RE = /([。！？；：.!?;:…）)」』”"'\])])\s*\d{1,3}\s*$/;
  const TR_TERM_PUNCT_RE = /[。！？；：.!?;:…）)」』”"'\]]$/;
  const TR_EMPTY_PAREN_RE = /[（(]\s*[，,、；;：:]?\s*[）)]/g;
  const TR_DANGLING_PAREN_RE = /[（(][^）)]{0,120}[,;；、]\s*$/;
  const TR_META_NOTE_RE = /（注：本段译文已并入上文|此处保留原块结构/;

  function stripTrailingFootnoteMarker(s) {
    let out = String(s || "").trim();
    out = out.replace(TR_TRAIL_FN_RE, "").trim();
    out = out.replace(TR_TRAIL_ASCII_FN_RE, "$1").trim();
    return out;
  }

  function inspectTranslationHealth(doc, translations) {
    const blocks = doc && Array.isArray(doc.blocks) ? doc.blocks : [];
    const byId = new Map(blocks.map((b) => [b.id, b]));
    const entries =
      translations && typeof translations === "object" && !Array.isArray(translations)
        ? Object.entries(translations)
        : [];
    let orphans = 0;
    let truncated = 0;
    let emptyParens = 0;
    let yearLoss = 0;
    let metaNotes = 0;
    let drift = 0;
    const badIdSet = new Set();
    const orphanIds = [];

    for (const [id, val] of entries) {
      const trText = (
        typeof val === "string"
          ? val
          : String((val && (val.text || val.translation)) || "")
      ).trim();
      const src = byId.get(id);
      if (!src) {
        orphans++;
        orphanIds.push(id);
        continue;
      }
      if (!trText || src.type === "table" || src.type === "figure" || src.type === "code") continue;
      const srcText = String(src.text || src.md || "").trim();
      if (!srcText) continue;

      if (TR_META_NOTE_RE.test(trText)) {
        metaNotes++;
        badIdSet.add(id);
      }

      const srcEmpty = (srcText.match(TR_EMPTY_PAREN_RE) || []).length;
      const trEmpty = (trText.match(TR_EMPTY_PAREN_RE) || []).length;
      if (trEmpty > srcEmpty) {
        emptyParens += trEmpty - srcEmpty;
        badIdSet.add(id);
      }

      const hasSrcMathBlock = /^\$\$[\s\S]+\$\$$/.test(srcText);
      const hasTrMathBlock = /^\$\$[\s\S]+\$\$$/.test(trText);
      if (
        (hasTrMathBlock && !/\$\$/.test(srcText) && srcText.length > 30) ||
        (hasSrcMathBlock && !/\$/.test(trText) && trText.length > 20)
      ) {
        drift++;
        badIdSet.add(id);
        continue;
      }

      const srcStrip = stripTrailingFootnoteMarker(srcText);
      const trStrip = stripTrailingFootnoteMarker(trText);
      const srcCleanEnds = TR_TERM_PUNCT_RE.test(srcStrip);
      const trCleanEnds = TR_TERM_PUNCT_RE.test(trStrip);
      const isShort =
        srcText.length >= 250 &&
        !hasSrcMathBlock &&
        (trText.length < srcText.length * 0.14 ||
          (srcCleanEnds && !trCleanEnds && trText.length < srcText.length * 0.35));
      const isDangling = srcText.length >= 120 && TR_DANGLING_PAREN_RE.test(trStrip);
      if (isShort || isDangling) {
        truncated++;
        badIdSet.add(id);
      }

      const srcYears = [...new Set(srcText.match(/(?<!\d)(?:18|19|20)\d{2}(?!\d|s\b)/g) || [])];
      if (srcYears.length >= 2) {
        const missing = srcYears.filter((y) => !trText.includes(y));
        if (missing.length >= 2) {
          yearLoss++;
          badIdSet.add(id);
        }
      }
    }

    const severeDrift = drift >= 3 || orphans >= 15;
    const corrupted =
      emptyParens >= 2 ||
      truncated >= 1 ||
      yearLoss >= 2 ||
      metaNotes >= 1 ||
      drift >= 1 ||
      orphans >= 15;

    return {
      corrupted,
      severeDrift,
      orphans,
      truncated,
      emptyParens,
      yearLoss,
      metaNotes,
      drift,
      badIds: [...badIdSet],
      orphanIds,
    };
  }

  async function scanTranslationHealth() {
    const root = getRootDir();
    const result = { scanned: 0, corrupted: 0, scannedAt: Date.now() };
    try {
      if (!(await global.IOUtils.exists(root))) return result;
      const children = await global.IOUtils.getChildren(root);
      for (const dir of children) {
        const base = String(dir || "").split(/[\\/]/).pop();
        if (!base || base.startsWith("_")) continue;
        const docPath = global.PathUtils.join(dir, "doc.json");
        if (!(await global.IOUtils.exists(docPath))) continue;
        let files = [];
        try {
          files = await global.IOUtils.getChildren(dir);
        } catch (e) {
          continue;
        }
        const trPaths = files.filter((p) => {
          const name = String(p || "").split(/[\\/]/).pop();
          return /^translations(?:\.[^.]+)?\.json$/.test(name);
        });
        if (!trPaths.length) continue;
        let doc = null;
        try {
          doc = JSON.parse(await global.IOUtils.readUTF8(docPath));
        } catch (e) {
          continue;
        }
        let itemCorrupted = false;
        let itemScanned = false;
        for (const trPath of trPaths) {
          try {
            const tr = JSON.parse(await global.IOUtils.readUTF8(trPath));
            itemScanned = true;
            if (inspectTranslationHealth(doc, tr).corrupted) {
              itemCorrupted = true;
              break;
            }
          } catch (e) {
            itemScanned = true;
            itemCorrupted = true;
            break;
          }
        }
        if (itemScanned) {
          result.scanned++;
          if (itemCorrupted) result.corrupted++;
        }
      }
    } catch (e) {
      global.Zotero.logError(e);
    }
    return result;
  }

  const exported = {
    getRootDir,
    getItemDir,
    getFiguresDir,
    ensureDir,
    readJSON,
    writeJSON,
    clearItem,
    clearAll,
    getStats,
    inspectTranslationHealth,
    scanTranslationHealth,
  };
  global.CLICompanionCache = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
