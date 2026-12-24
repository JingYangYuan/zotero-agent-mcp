/* Agent-Zotero — Full-Text Bilingual Translation & Glossary Engine
 * Default mode translates the ENTIRE document in a single direct streaming CLI call
 * (translateChunkChars = 0) with live per-block incremental rendering.
 * Only if the provider skips blocks (e.g. extreme length output limit) does it run
 * targeted continuation passes strictly for the remaining untranslated blocks.
 */

(function (global) {
  "use strict";

  const constants =
    global.CLICompanionConstants ||
    (typeof require !== "undefined" ? require("./constants.js") : {});

  const {
    GLOSSARY_PROMPT = "",
    GLOSSARY_ZH_PROMPT = "",
    isTargetChineseLang,
    normalizeTargetLangKey: constNormLangKey,
    getTranslationsFilename: constTrFile,
    getGlossaryFilename: constGlFile,
    buildDefaultPromptsForLang,
  } = constants;

  function isChineseText(blocksOrText) {
    let sample = "";
    if (Array.isArray(blocksOrText)) {
      for (const b of blocksOrText) {
        if (!isTranslatableBlock(b)) continue;
        sample += " " + String(b.text || "");
        if (sample.length > 20000) break;
      }
    } else {
      sample = String(blocksOrText || "");
    }
    const cjk = (sample.match(/[\u3400-\u9fff]/g) || []).length;
    const latin = (sample.match(/[a-zA-Z]/g) || []).length;
    if (cjk < 20) return false;
    return cjk / Math.max(1, cjk + latin) >= 0.45;
  }

  function isTargetChinese(targetLang) {
    if (typeof isTargetChineseLang === "function") return isTargetChineseLang(targetLang);
    const t = String(targetLang || "简体中文").trim().toLowerCase();
    if (!t) return true;
    return /中文|汉语|汉文|zh|chinese|简体|繁體|繁体/.test(t);
  }

  function normalizeTargetLangKey(targetLang) {
    if (typeof constNormLangKey === "function") return constNormLangKey(targetLang);
    if (isTargetChinese(targetLang)) return "zh";
    const s = String(targetLang || "").trim().toLowerCase();
    if (/^(?:en|eng|english|英文|英语)$/.test(s) || /\benglish\b/.test(s)) return "en";
    return s.replace(/[^a-z0-9\u3400-\u9fff]+/g, "_").replace(/^_|_$/g, "") || "other";
  }

  function getTranslationsFilename(targetLang) {
    if (typeof constTrFile === "function") return constTrFile(targetLang);
    const k = normalizeTargetLangKey(targetLang);
    return k === "zh" ? "translations.json" : `translations.${k}.json`;
  }

  function getGlossaryFilename(targetLang) {
    if (typeof constGlFile === "function") return constGlFile(targetLang);
    const k = normalizeTargetLangKey(targetLang);
    return k === "zh" ? "glossary.json" : `glossary.${k}.json`;
  }

  function buildTranslateSystemPrompt(prefs, targetLang) {
    const lang = String(targetLang || (prefs && prefs.targetLang) || "简体中文").trim() || "简体中文";
    let sys = String((prefs && prefs.translateSystemPrompt) || "").trim();
    if (!sys && typeof buildDefaultPromptsForLang === "function") {
      sys = buildDefaultPromptsForLang(lang).translateSystemPrompt;
    }
    sys = sys.replace(/\{\{targetLang\}\}/g, lang);
    if (!isTargetChinese(lang)) {
      sys = sys
        .replace(/将英文或外文学术段落/g, "将输入学术段落（无论原文为中文或其他语言）")
        .replace(/现代学术汉语/g, `现代学术${lang}`);
      if (/[\u3400-\u9fff]/.test(sys) && !/含中文原文|无论原文为中文/.test(sys)) {
        sys += `\n重要：当前目标语言为 ${lang}，请将全部输入原文（含中文原文）完整翻译为自然严谨的学术 ${lang}，不要原样保留中文。`;
      }
    }
    return sys;
  }

  function isTranslatableBlock(block) {
    if (!block || !block.text) return false;
    if (block.type === "figure" || block.type === "reference" || block.type === "code" || block.type === "footnote") return false;
    const t = String(block.text).trim();
    if (!t) return false;
    // Skip pure page numbers or very short punctuation lines
    if (/^[\d\s\-–—./]+$/.test(t)) return false;
    return true;
  }

  function groupBlocksIntoChunks(blocks, maxChars = 0) {
    const translatable = (blocks || []).filter(isTranslatableBlock);
    if (!translatable.length) return [];

    const rawLimit = Number(maxChars);
    // 0 (default) or negative means unlimited: translate everything directly in one call!
    if (!Number.isFinite(rawLimit) || rawLimit <= 0) {
      return [translatable];
    }

    const limit = Math.max(400, rawLimit);
    const chunks = [];
    let cur = [];
    let curLen = 0;

    for (const b of translatable) {
      const len = String(b.md || b.text).length + 28;
      if (cur.length > 0 && curLen + len > limit) {
        chunks.push(cur);
        cur = [];
        curLen = 0;
      }
      cur.push(b);
      curLen += len;
    }
    if (cur.length > 0) chunks.push(cur);
    return chunks;
  }

  function formatChunkPrompt(chunk, glossary = [], targetLang = "简体中文") {
    const lang = String(targetLang || "简体中文").trim() || "简体中文";
    const lines = [];
    if (isTargetChinese(lang)) {
      if (Array.isArray(glossary) && glossary.length > 0) {
        lines.push("【术语表（请严格统一以下译法）】");
        for (const g of glossary) {
          if (g && g.term && g.translation) {
            lines.push(`- ${g.term} → ${g.translation}`);
          }
        }
        lines.push("");
      }
      lines.push(
        `请把下面全部 ${chunk.length} 个带标记的学术块一次性完整翻译为${lang}，不要省略、跳过或节选任何一段。`,
        "严格保留每个块的起始标记 <<<BLOCK:块ID>>> 独占一行，随后是该块的完整译文；不要合并、漏掉或重排块，也不要添加任何额外说明。",
        "",
      );
    } else {
      if (Array.isArray(glossary) && glossary.length > 0) {
        lines.push(`[Glossary — strictly keep consistent translations into ${lang}]`);
        for (const g of glossary) {
          if (g && g.term && g.translation) {
            lines.push(`- ${g.term} -> ${g.translation}`);
          }
        }
        lines.push("");
      }
      lines.push(
        `Translate ALL ${chunk.length} marked academic blocks below (whether the source text is Chinese or another language) completely into academic ${lang}. Do not omit, summarize, or leave source Chinese untranslated.`,
        `Preserve each marker line <<<BLOCK:ID>>> on its own line followed immediately by its ${lang} translation; do not merge, skip, reorder blocks, or add extra commentary.`,
        "",
      );
    }
    for (const b of chunk) {
      lines.push(`<<<BLOCK:${b.id}>>>`);
      lines.push(String(b.md || b.text));
      lines.push("");
    }
    return lines.join("\n");
  }

  function parseChunkResponse(responseText, chunk, { onlyClosed = false } = {}) {
    const out = {};
    const src = String(responseText || "").trim();
    if (!src) return out;

    const re = /<<<\s*BLOCK\s*:\s*([a-zA-Z0-9_-]+)\s*>>>\s*\n?/g;
    const markers = [];
    let match;
    while ((match = re.exec(src)) !== null) {
      markers.push({
        id: match[1].trim(),
        start: match.index,
        bodyStart: match.index + match[0].length,
      });
    }

    if (markers.length > 0) {
      const limit = onlyClosed ? Math.max(0, markers.length - 1) : markers.length;
      for (let i = 0; i < limit; i++) {
        const cur = markers[i];
        const end = i + 1 < markers.length ? markers[i + 1].start : src.length;
        const val = src.slice(cur.bodyStart, end).trim();
        if (cur.id && val) out[cur.id] = val;
      }
      return out;
    }

    // Fallback: if single block and model omitted delimiter, treat entire reply as translation
    if (!onlyClosed && chunk.length === 1) {
      out[chunk[0].id] = src;
    }
    return out;
  }

  function parseGlossaryResponse(responseText) {
    const raw = String(responseText || "").trim();
    if (!raw) return [];
    const stripped = raw
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();

    let jsonText = stripped;
    const arrStart = stripped.indexOf("[");
    const arrEnd = stripped.lastIndexOf("]");
    if (arrStart !== -1 && arrEnd > arrStart) {
      jsonText = stripped.slice(arrStart, arrEnd + 1);
    }

    try {
      const arr = JSON.parse(jsonText);
      if (!Array.isArray(arr)) return [];
      const seen = new Set();
      return arr
        .map((it) => ({
          term: String(it?.term || "").trim(),
          translation: String(it?.translation || "").trim(),
          note: String(it?.note || "").trim(),
        }))
        .filter((it) => {
          if (!it.term || !it.translation) return false;
          const k = it.term.toLowerCase();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
    } catch (e) {
      return [];
    }
  }

  function buildSampleForGlossary(blocks, maxChars = 0) {
    const limit = Number(maxChars);
    const unlimited = !Number.isFinite(limit) || limit <= 0;
    let out = "";
    for (const b of blocks || []) {
      if (!isTranslatableBlock(b)) continue;
      if (!unlimited && out.length + b.text.length > limit) break;
      out += b.text + "\n\n";
    }
    return out.trim();
  }

  async function extractGlossary({ blocks, runner, prefs, signal }) {
    const sample = buildSampleForGlossary(blocks, 0);
    if (!sample) return [];
    const targetLang = (prefs && prefs.targetLang) || "简体中文";
    const isZhTarget = isTargetChinese(targetLang);
    const zhDoc = isChineseText(blocks) && isZhTarget;
    const rawPrompt =
      zhDoc && GLOSSARY_ZH_PROMPT
        ? GLOSSARY_ZH_PROMPT
        : typeof buildDefaultPromptsForLang === "function"
        ? buildDefaultPromptsForLang(targetLang).glossaryPrompt || GLOSSARY_PROMPT
        : GLOSSARY_PROMPT;
    const promptHead = String(rawPrompt).replace(/\{\{targetLang\}\}/g, targetLang);
    const res = await runner.run({
      prompt: `${promptHead}\n\n${isZhTarget ? "[论文全文]" : "[Full Text]"}\n${sample}`,
      systemPrompt: zhDoc
        ? "你是中文学术文献概念抽取与释义工具，只输出合法 JSON 数组。"
        : isZhTarget
        ? "你是学术文献术语抽取工具，只输出合法 JSON 数组。"
        : `You are an academic terminology extraction tool targeting ${targetLang}. Output ONLY a valid JSON array.`,
      prefs,
      signal,
    });
    return parseGlossaryResponse(res.text);
  }

  async function translateBlock({ block, glossary, runner, prefs, signal }) {
    const targetLang = prefs.targetLang || "简体中文";
    const sys = buildTranslateSystemPrompt(prefs, targetLang);
    const prompt = formatChunkPrompt([block], glossary, targetLang);
    const res = await runner.run({
      prompt,
      systemPrompt: sys,
      prefs,
      signal,
    });
    const parsed = parseChunkResponse(res.text, [block]);
    return parsed[block.id] || res.text.trim();
  }

  async function runChunkWithStreaming({
    chunk,
    glossary,
    targetLang,
    sys,
    runner,
    prefs,
    signal,
    translations,
    getDone,
    setDone,
    total,
    progressMeta,
    onProgress,
    onUpdate,
    timeoutSecondsOverride,
  }) {
    const allowedIds = new Set(chunk.map((b) => b.id));
    const streamedIds = new Set();
    let lastFlushTs = 0;

    const flushPartial = async (fullText, onlyClosed) => {
      const parsed = parseChunkResponse(fullText, chunk, { onlyClosed });
      const fresh = {};
      let added = 0;
      for (const [id, val] of Object.entries(parsed)) {
        if (!allowedIds.has(id) || streamedIds.has(id)) continue;
        streamedIds.add(id);
        translations[id] = val;
        fresh[id] = val;
        added++;
      }
      if (added > 0) {
        const nextDone = getDone() + added;
        setDone(nextDone);
        if (onUpdate) await onUpdate(translations, fresh);
        if (onProgress) {
          onProgress(
            Object.assign(
              {
                done: nextDone,
                total,
                phase: "streaming",
              },
              progressMeta,
            ),
          );
        }
      }
      return added;
    };

    const prompt = formatChunkPrompt(chunk, glossary, targetLang);
    const res = await runner.run({
      prompt,
      systemPrompt: sys,
      prefs,
      signal,
      timeoutSecondsOverride,
      onDelta: (_delta, full) => {
        if (!onUpdate) return;
        const now = Date.now();
        if (now - lastFlushTs < 120) return;
        lastFlushTs = now;
        // Fire-and-forget live block rendering as soon as each block closes
        flushPartial(full, true).catch(() => {});
      },
    });

    await flushPartial(res.text, false);
    return streamedIds.size;
  }

  async function translateAll({
    blocks,
    existingTranslations = {},
    glossary = [],
    runner,
    prefs,
    signal,
    force = false,
    onProgress = null,
    onUpdate = null,
  }) {
    const translatable = (blocks || []).filter(isTranslatableBlock);
    const translations = Object.assign({}, existingTranslations);
    const pending = force
      ? translatable.slice()
      : translatable.filter((b) => !translations[b.id] || !String(translations[b.id]).trim());

    if (force) {
      for (const b of translatable) delete translations[b.id];
    }

    const total = translatable.length;
    let done = total - pending.length;
    const getDone = () => done;
    const setDone = (v) => {
      done = v;
    };

    if (onProgress) onProgress({ done, total, phase: pending.length ? "start" : "done" });
    if (pending.length === 0) {
      return { translations, done, total };
    }

    const rawLimit = Number(prefs.translateChunkChars ?? 0);
    const chunks = groupBlocksIntoChunks(pending, rawLimit);
    const targetLang = prefs.targetLang || "简体中文";
    const sys = buildTranslateSystemPrompt(prefs, targetLang);
    const rawTimeout = Number(prefs.timeoutSeconds ?? 900);
    // Allow generous timeout for full-document single-shot translation (0 = no timeout)
    const timeoutSecondsOverride = rawTimeout === 0 ? 0 : Math.max(rawTimeout || 900, 1200);

    for (let ci = 0; ci < chunks.length; ci++) {
      if (signal && signal.aborted) {
        const err = new Error("已暂停全文翻译");
        err.name = "AbortError";
        throw err;
      }
      const chunk = chunks[ci];
      const progressMeta =
        chunks.length === 1
          ? { mode: "full" }
          : { chunkIndex: ci + 1, chunkCount: chunks.length };

      if (onProgress) {
        onProgress(
          Object.assign(
            {
              done,
              total,
              phase: chunks.length === 1 ? "full" : "chunk",
              blockIDs: chunk.map((b) => b.id),
            },
            progressMeta,
          ),
        );
      }

      await runChunkWithStreaming({
        chunk,
        glossary,
        targetLang,
        sys,
        runner,
        prefs,
        signal,
        translations,
        getDone,
        setDone,
        total,
        progressMeta,
        onProgress,
        onUpdate,
        timeoutSecondsOverride,
      });

      if (onProgress) {
        onProgress(
          Object.assign({ done, total, phase: "chunk-done" }, progressMeta),
        );
      }
    }

    // Automatic continuation pass only if any blocks remain untranslated after direct pass
    // (e.g. a very long book hitting a provider output cap), up to 4 rounds with progress check.
    if (!rawLimit || rawLimit <= 0) {
      for (let round = 1; round <= 4; round++) {
        const remaining = translatable.filter(
          (b) => !translations[b.id] || !String(translations[b.id]).trim(),
        );
        if (!remaining.length) break;
        if (signal && signal.aborted) {
          const err = new Error("已暂停全文翻译");
          err.name = "AbortError";
          throw err;
        }
        const progressMeta = { mode: "continue", round };
        if (onProgress) {
          onProgress(Object.assign({ done, total, phase: "continue" }, progressMeta));
        }
        const added = await runChunkWithStreaming({
          chunk: remaining,
          glossary,
          targetLang,
          sys,
          runner,
          prefs,
          signal,
          translations,
          getDone,
          setDone,
          total,
          progressMeta,
          onProgress,
          onUpdate,
          timeoutSecondsOverride,
        });
        if (added === 0) break;
      }
    }

    if (onProgress) onProgress({ done, total, phase: "done" });
    return { translations, done, total };
  }

  const exported = {
    isChineseText,
    isTargetChinese,
    normalizeTargetLangKey,
    getTranslationsFilename,
    getGlossaryFilename,
    buildTranslateSystemPrompt,
    isTranslatableBlock,
    groupBlocksIntoChunks,
    formatChunkPrompt,
    parseChunkResponse,
    parseGlossaryResponse,
    buildSampleForGlossary,
    extractGlossary,
    translateBlock,
    translateAll,
  };
  global.CLICompanionChunker = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
