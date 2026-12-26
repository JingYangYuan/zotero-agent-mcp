/* CLI Companion Reader — Main Zotero 7–11 Controller
 * Integrates:
 *   1. ItemPaneManager right-sidebar companion reading & streaming CLI chat
 *   2. Reader text-selection popup (Explain / Translate), toolbar button (MD View), context menu
 *   3. Library item context menu submenu
 *   4. Custom bilingual Markdown reader tab (stacked / side-by-side / source / target)
 *   5. Preference pane registration
 */

(function (global) {
  "use strict";

  const Constants = global.CLICompanionConstants;
  const Prefs = global.CLICompanionPrefs;
  const MD = global.CLICompanionMarkdown;
  const Cache = global.CLICompanionCache;
  const Runner = global.CLICompanionRunner;
  const PdfParser = global.CLICompanionPdfParser;
  const Chunker = global.CLICompanionChunker;
  const Exporter = global.CLICompanionExporter;

  const PANE_ID = "agent-zotero-pane";
  const PREFS_PANE_ID = "agent-zotero-prefs";
  const MENU_ROOT_ID = "agent-zotero-itemmenu";

  const state = {
    id: "zotero-agent-mcp@yjy.dev",
    version: "0.99.0",
    rootURI: "",
    chromeReady: false,
    registeredPaneID: null,
    tabNotifierID: null,
    annNotifierID: null,
    annSyncTimer: null,
    syncNotifierID: null,
    syncPullTimer: null,
    cloudSyncTimer: null,
    cloudSyncPendingLibs: new Set(),
    activeAgentItem: null,
    activeAgentWin: null,
    agentPanels: new Map(), // window -> { win, activeItem, iframe, bridge, listener, animTimer, animSeq, pendingQuote, pendingBatchParsePrompt }
    loadedWindows: new Set(),
    libraryViewCleanup: new Map(), // libraryView -> cleanup fns[]
    windowLibraryViews: new Map(), // window -> Set<libraryView>
    boundCollectionTargets: new WeakSet(),
    boundCollectionViews: new WeakSet(),
    agentPanelReady: false,
    agentPanelIframe: null,
    agentPanelBridge: null,
    agentPanelListener: null,
    agentPanelAnimTimer: null,
    agentPanelAnimSeq: 0,
    detectedCLIsCache: null,
    pendingAgentQuote: null,
    readerListeners: [],
    injectedToolbarGroups: new Set(),
    windowCleanup: new Map(), // window -> cleanup fns
    openTabs: new Map(), // itemKey -> { tabID, iframe, bridge, parent, autoTranslate, pendingFocus }
    tabToItemKey: new Map(),
    tabListeners: new Map(), // itemKey -> emit fn
    sidebarInstances: new Map(), // itemKey -> { doc, body, item, ... }
    activeRuns: new Map(), // key -> AbortController
    chatMemory: new Map(), // itemKey -> messages[] (legacy alias)
    sessionsMemory: new Map(), // itemKey -> { activeId, sessions: [{ id, title, messages, createdAt, updatedAt }] }
    docMemory: new Map(), // itemKey -> doc
    citeIndexMemory: new Map(), // itemKey -> citeIndex
    itemTitleCache: new Map(), // ITEMKEY -> title
    parseJobs: new Map(), // itemKey -> Promise<doc>
    cleanJobs: new Map(), // itemKey -> Promise<doc>
    translateJobs: new Map(), // itemKey -> Promise<{ translations, done, total }>
    translateProgress: new Map(), // itemKey -> progress obj
    pausedTranslateKeys: new Set(), // itemKey paused explicitly by user
    batchParseJob: null,
    batchParseClearTimer: null,
    pendingBatchParsePrompt: null,
    themePrefObservers: [],
  };

  function getPanelState(win, create = true) {
    const w =
      win ||
      state.activeAgentWin ||
      (global.Zotero && typeof global.Zotero.getMainWindow === "function" ? global.Zotero.getMainWindow() : null);
    if (!w) return null;
    let ps = state.agentPanels.get(w);
    if (!ps && create) {
      ps = {
        win: w,
        activeItem: null,
        iframe: null,
        bridge: null,
        listener: null,
        animTimer: null,
        animSeq: 0,
        pendingQuote: null,
        pendingBatchParsePrompt: null,
      };
      state.agentPanels.set(w, ps);
    }
    return ps || null;
  }

  function setWindowActiveItem(win, item) {
    const ps = getPanelState(win, true);
    if (ps) ps.activeItem = item || null;
    if (win) state.activeAgentWin = win;
    state.activeAgentItem = item || null;
  }

  function getAllManagedWindows() {
    const out = new Set();
    try {
      if (global.Zotero && typeof global.Zotero.getMainWindows === "function") {
        for (const w of global.Zotero.getMainWindows() || []) {
          if (w) out.add(w);
        }
      }
    } catch (e) {}
    for (const w of state.agentPanels.keys()) if (w) out.add(w);
    for (const w of state.windowCleanup.keys()) if (w) out.add(w);
    for (const w of state.loadedWindows) if (w) out.add(w);
    if (!out.size) {
      try {
        const mw = global.Zotero && typeof global.Zotero.getMainWindow === "function" ? global.Zotero.getMainWindow() : null;
        if (mw) out.add(mw);
      } catch (e) {}
    }
    return Array.from(out);
  }

  function findMainWindowByID(winID) {
    if (winID === undefined || winID === null || winID === "") return null;
    for (const w of getAllManagedWindows()) {
      try {
        if (w && w.Zotero_Tabs && w.Zotero_Tabs.windowID === winID) return w;
      } catch (e) {}
    }
    return null;
  }

  function resolveAgentPanelWindow(callerRef) {
    if (callerRef) {
      if (state.agentPanels.has(callerRef)) return callerRef;
      for (const [w, ps] of state.agentPanels.entries()) {
        try {
          if (
            ps.iframe &&
            (ps.iframe.contentWindow === callerRef ||
              (ps.iframe.contentWindow && ps.iframe.contentWindow.wrappedJSObject === callerRef))
          ) {
            return w;
          }
          if (callerRef.parent && (w === callerRef.parent || w.wrappedJSObject === callerRef.parent)) {
            return w;
          }
        } catch (e) {}
      }
      try {
        if (callerRef.parent) {
          for (const w of getAllManagedWindows()) {
            if (w === callerRef.parent || w.wrappedJSObject === callerRef.parent) return w;
          }
        }
      } catch (e) {}
      try {
        if (callerRef.document && callerRef.document.getElementById && callerRef.document.getElementById("az-agent-panel")) {
          return callerRef;
        }
      } catch (e) {}
    }
    return (
      state.activeAgentWin ||
      (global.Zotero && typeof global.Zotero.getMainWindow === "function" ? global.Zotero.getMainWindow() : null)
    );
  }

  function isAgentPanelOpen(win) {
    try {
      const panel = win && win.document && win.document.getElementById("az-agent-panel");
      return Boolean(
        panel &&
          !panel.collapsed &&
          panel.getAttribute("collapsed") !== "true" &&
          !(panel.dataset && panel.dataset.azClosing === "1"),
      );
    } catch (e) {
      return false;
    }
  }

  function isLibraryTabActive(win) {
    try {
      const zt = win && win.Zotero_Tabs;
      if (!zt) return true;
      if (typeof zt.selectedIsLibrary === "boolean") return zt.selectedIsLibrary;
      const t = zt.selectedType;
      return !t || t === "library" || String(t).startsWith("library");
    } catch (e) {
      return false;
    }
  }

  function getActiveLibraryView(win) {
    try {
      const pane = win && win.ZoteroPane;
      if (!pane) return null;
      const selID = win.Zotero_Tabs && win.Zotero_Tabs.selectedID;
      if (selID && typeof pane.getLibraryView === "function") {
        const lv = pane.getLibraryView(selID);
        if (lv) return lv;
      }
      return pane.libraryView || null;
    } catch (e) {
      return null;
    }
  }

  const UI_DEFAULT_TARGET_LANGS = new Set(["简体中文", "繁体中文", "繁體中文", "English", "日本語"]);

  function getEffectivePromptLang(langOverride) {
    if (langOverride !== undefined && String(langOverride || "").trim()) {
      const s = String(langOverride).trim();
      return (typeof Constants.uiLangToTargetLang === "function" && Constants.uiLangToTargetLang(s)) || s;
    }
    const target = String(Prefs.get("targetLang") || "").trim();
    if (target) return target;
    const ui = String(Prefs.get("uiLang") || "").trim();
    const mapped = typeof Constants.uiLangToTargetLang === "function" ? Constants.uiLangToTargetLang(ui) : "";
    return mapped || "简体中文";
  }

  function getCitationContract(langOverride, opts = {}) {
    const lang = getEffectivePromptLang(langOverride);
    if (typeof Constants.buildCitationContractForLang === "function") {
      return Constants.buildCitationContractForLang(lang, opts);
    }
    return "";
  }

  function getPromptLabels(langOverride) {
    const lang = getEffectivePromptLang(langOverride);
    if (typeof Constants.buildPromptLabelsForLang === "function") {
      return Constants.buildPromptLabelsForLang(lang);
    }
    return {
      metaHeader: "【论文元信息】",
      title: "标题",
      authors: "作者",
      year: "年份",
      publication: "期刊/来源",
      abstract: "摘要",
      focusHeader: "【当前关注段落/选中内容",
      fulltextHeader: "【论文正文全文（含段落编号锚点）】",
      excerptHeader: "【论文正文节选（含段落编号锚点）】",
      historyHeader: "【近期对话】",
      userRole: "用户",
      assistantRole: "助手",
      currentQuestionHeader: "【当前问题】",
      currentTaskHeader: "【当前任务】",
      sourcePassage: "当前原文：",
      translationPassage: "当前译文：",
      selectedText: "选中片段：",
      testPrompt: "请只回复：CLI 连接成功",
      testSystemPrompt: "用一句简短中文回复。",
    };
  }

  function getEffectiveExplainSystemPrompt(prefs) {
    const raw = String((prefs && prefs.explainSystemPrompt) || Prefs.get("explainSystemPrompt") || "").trim();
    return raw || getLangDefaultPrompts().explainSystemPrompt;
  }

  function getBackendMap(prefKey) {
    try {
      const raw = Prefs.get(prefKey) || "{}";
      const parsed = JSON.parse(String(raw));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function setBackendMapValue(prefKey, backend, value) {
    const map = getBackendMap(prefKey);
    const clean = String(value || "").trim();
    if (clean) map[backend] = clean;
    else delete map[backend];
    Prefs.set(prefKey, JSON.stringify(map));
    return clean;
  }

  function shouldSkipTranslationForDoc(doc, targetLang) {
    const lang = targetLang !== undefined ? targetLang : Prefs.get("targetLang");
    return Boolean(
      doc &&
        Array.isArray(doc.blocks) &&
        typeof Chunker.isChineseText === "function" &&
        typeof Chunker.isTargetChinese === "function" &&
        Chunker.isChineseText(doc.blocks) &&
        Chunker.isTargetChinese(lang),
    );
  }

  function getLangCacheFiles(targetLang) {
    const lang = targetLang !== undefined ? targetLang : Prefs.get("targetLang");
    const trFile =
      typeof Chunker.getTranslationsFilename === "function"
        ? Chunker.getTranslationsFilename(lang)
        : "translations.json";
    const glFile =
      typeof Chunker.getGlossaryFilename === "function"
        ? Chunker.getGlossaryFilename(lang)
        : "glossary.json";
    return { trFile, glFile, lang };
  }

  function getLangDefaultPrompts(langOverride) {
    const lang = langOverride !== undefined ? langOverride : Prefs.get("targetLang");
    if (typeof Constants.buildDefaultPromptsForLang === "function") {
      return Constants.buildDefaultPromptsForLang(lang);
    }
    return {
      targetLang: String(lang || "简体中文"),
      translateSystemPrompt: Constants.DEFAULT_PREFS.translateSystemPrompt,
      explainSystemPrompt: Constants.DEFAULT_PREFS.explainSystemPrompt,
      summaryPrompt: Constants.SUMMARY_PROMPT,
      quickPrompts: Constants.QUICK_PROMPTS.map((q) => Object.assign({}, q)),
      glossaryPrompt: Constants.GLOSSARY_PROMPT,
    };
  }

  function getEffectiveSummaryPrompt() {
    const raw = String(Prefs.get("summaryPrompt") || "").trim();
    return raw || getLangDefaultPrompts().summaryPrompt;
  }

  function getEffectiveQuickPrompts() {
    const defList = getLangDefaultPrompts().quickPrompts || Constants.QUICK_PROMPTS;
    const defById = new Map((defList || []).map((q) => [q.id, q]));
    const raw = Prefs.get("quickPromptsJson");
    if (raw) {
      try {
        const parsed = JSON.parse(String(raw));
        if (Array.isArray(parsed)) {
          const valid = parsed
            .filter((x) => x && x.id && x.label && String(x.prompt || "").trim())
            .map((x) => {
              const def = defById.get(x.id);
              return def ? Object.assign({}, x, { label: def.label }) : x;
            });
          if (valid.length) return valid;
        }
      } catch (e) {}
    }
    return defList;
  }

  function getEffectiveQuickPromptById(id, fallbackLabel = "") {
    const defList = getLangDefaultPrompts().quickPrompts || Constants.QUICK_PROMPTS;
    const list = getEffectiveQuickPrompts();
    const found = list.find((x) => x && x.id === id) || defList.find((x) => x && x.id === id);
    if (found) return { label: found.label || fallbackLabel, prompt: found.prompt };
    return { label: fallbackLabel || id, prompt: "" };
  }

  function getEffectiveFullPaperPrompts(langOverride) {
    const lang = getEffectivePromptLang(langOverride);
    const base =
      typeof Constants.buildFullPaperPromptsForLang === "function"
        ? Constants.buildFullPaperPromptsForLang(lang)
        : [{ id: "summary", label: "导读", prompt: getEffectiveSummaryPrompt() }];
    return base.map((item) => {
      if (item.id === "summary") {
        return Object.assign({}, item, { prompt: getEffectiveSummaryPrompt() });
      }
      if (item.id === "method") {
        const custom = getEffectiveQuickPromptById("method", item.label);
        if (custom && custom.prompt) {
          return Object.assign({}, item, { prompt: custom.prompt });
        }
      }
      return item;
    });
  }

  function syncPromptsForLang(nextLang, prevLangs = [], { includeTranslate = true } = {}) {
    const next = String(nextLang || "简体中文").trim() || "简体中文";
    const nextPack = getLangDefaultPrompts(next);
    const isDefaultFn =
      typeof Constants.isBuiltinDefaultPrompt === "function" ? Constants.isBuiltinDefaultPrompt : () => false;
    const isLabelFn =
      typeof Constants.isBuiltinQuickLabel === "function" ? Constants.isBuiltinQuickLabel : () => false;
    const extraLangs = (prevLangs || []).filter(Boolean).concat([next]);
    let changed = false;

    const keys = includeTranslate
      ? ["translateSystemPrompt", "explainSystemPrompt", "summaryPrompt"]
      : ["explainSystemPrompt", "summaryPrompt"];
    for (const key of keys) {
      const cur = Prefs.get(key);
      if (isDefaultFn(key, cur, extraLangs) && cur !== nextPack[key]) {
        Prefs.set(key, nextPack[key]);
        changed = true;
      }
    }

    const rawQp = Prefs.get("quickPromptsJson");
    if (!rawQp) {
      Prefs.set("quickPromptsJson", JSON.stringify(nextPack.quickPrompts || []));
      changed = true;
    } else {
      try {
        const parsed = JSON.parse(String(rawQp));
        if (Array.isArray(parsed) && parsed.length) {
          let qpChanged = false;
          const updated = parsed.map((it) => {
            if (!it || !it.id) return it;
            const match = (nextPack.quickPrompts || []).find((q) => q.id === it.id);
            if (!match) return it;
            let nextItem = it;
            if (isDefaultFn("quickPrompt", it.prompt, extraLangs, it.id) && it.prompt !== match.prompt) {
              nextItem = Object.assign({}, nextItem, { prompt: match.prompt });
              qpChanged = true;
            }
            if (isLabelFn(it.id, it.label) && it.label !== match.label) {
              nextItem = Object.assign({}, nextItem, { label: match.label });
              qpChanged = true;
            }
            return nextItem;
          });
          if (qpChanged) {
            Prefs.set("quickPromptsJson", JSON.stringify(updated));
            changed = true;
          }
        }
      } catch (e) {}
    }
    return changed;
  }

  function handleTargetLangChange(prevLang, nextLang) {
    const next = String(nextLang || "简体中文").trim() || "简体中文";
    const prev = String(prevLang || "简体中文").trim() || "简体中文";
    syncPromptsForLang(next, [prev], { includeTranslate: true });

    const qps = getEffectiveQuickPrompts();
    const pps = getEffectiveFullPaperPrompts();
    pushAgentPanelUpdate(state.activeAgentItem, null, { quickPrompts: qps, paperPrompts: pps });
    for (const [k, entry] of state.openTabs.entries()) {
      abortRun(`tr:${k}`);
      if (entry && typeof entry.reloadForTargetLang === "function") {
        entry.reloadForTargetLang(next).catch(() => {});
      } else {
        emitToTab(k, "prompts-updated", { quickPrompts: qps });
      }
    }
  }

  function handleUiLangChange(prevUiLang, nextUiLang) {
    const nextMapped =
      typeof Constants.uiLangToTargetLang === "function" ? Constants.uiLangToTargetLang(nextUiLang) : "";
    if (!nextMapped) return;
    const prevMapped =
      typeof Constants.uiLangToTargetLang === "function" ? Constants.uiLangToTargetLang(prevUiLang) : "";
    const curTarget = String(Prefs.get("targetLang") || "简体中文").trim();
    if (!curTarget || UI_DEFAULT_TARGET_LANGS.has(curTarget)) {
      if (curTarget !== nextMapped) Prefs.set("targetLang", nextMapped);
      handleTargetLangChange(curTarget || prevMapped || "简体中文", nextMapped);
      return;
    }
    syncPromptsForLang(nextMapped, [prevMapped, curTarget], { includeTranslate: false });
    const qps = getEffectiveQuickPrompts();
    const pps = getEffectiveFullPaperPrompts();
    pushAgentPanelUpdate(state.activeAgentItem, null, { quickPrompts: qps, paperPrompts: pps });
    for (const k of state.openTabs.keys()) {
      emitToTab(k, "prompts-updated", { quickPrompts: qps });
    }
  }

  function reconcilePromptsWithLanguage() {
    let savedUiLang = String(Prefs.get("uiLang") || "").trim();
    if (!savedUiLang) {
      try {
        savedUiLang = String(global.Zotero.Prefs.get("zotero-agent-mcp.uiLang") || "").trim();
      } catch (e) {}
    }
    const curTarget = String(Prefs.get("targetLang") || "简体中文").trim() || "简体中文";
    const uiTarget =
      typeof Constants.uiLangToTargetLang === "function" ? Constants.uiLangToTargetLang(savedUiLang) : "";
    const isDefaultFn =
      typeof Constants.isBuiltinDefaultPrompt === "function" ? Constants.isBuiltinDefaultPrompt : () => false;

    if (uiTarget && uiTarget !== "简体中文" && curTarget === "简体中文") {
      const curEx = String(Prefs.get("explainSystemPrompt") || "").trim();
      if (isDefaultFn("explainSystemPrompt", curEx, ["简体中文"]) && /[\u3400-\u9fff]/.test(curEx)) {
        Prefs.set("targetLang", uiTarget);
        syncPromptsForLang(uiTarget, ["简体中文"], { includeTranslate: true });
        return;
      }
    }
    if (curTarget !== "简体中文") {
      syncPromptsForLang(curTarget, ["简体中文"], { includeTranslate: true });
      return;
    }
    // Same-language upgrade for unmodified built-in zh-CN prompts lacking anti-pronoun or selection-focus rules
    const curEx = String(Prefs.get("explainSystemPrompt") || "").trim();
    if (
      curEx &&
      (!curEx.includes("严禁把 [bXXXX]") || !curEx.includes("紧扣用户选中的")) &&
      (curEx.startsWith("你是耐心的学术伴读助手，擅长用清晰、准确、结构化的中文讲解") ||
        (curEx.startsWith("你是遵循中文社会科学顶刊审读与写作标准的学术伴读助手") &&
          curEx.endsWith("不强套回归/变量话术。")))
    ) {
      Prefs.set("explainSystemPrompt", Constants.DEFAULT_PREFS.explainSystemPrompt);
    }
    const curSum = String(Prefs.get("summaryPrompt") || "").trim();
    if (
      curSum &&
      !curSum.includes("严禁将 [bXXXX]") &&
      curSum.startsWith("请基于所附论文元信息与正文（不要输出页码；凡引用具体段落，直接在句末附原文段落编号如 [b0003]") &&
      curSum.endsWith("提出对比问题）。")
    ) {
      Prefs.set("summaryPrompt", Constants.SUMMARY_PROMPT);
    }
    const rawQp = Prefs.get("quickPromptsJson");
    if (rawQp) {
      try {
        const parsed = JSON.parse(String(rawQp));
        const legacyPrefs = (Constants.LEGACY_DEFAULT_PREFIXES && Constants.LEGACY_DEFAULT_PREFIXES.quickPrompt) || [];
        const defById = new Map((Constants.QUICK_PROMPTS || []).map((q) => [q.id, q]));
        if (Array.isArray(parsed) && defById.size && legacyPrefs.length) {
          let changed = false;
          const updated = parsed.map((it) => {
            if (!it || !it.id) return it;
            const defItem = defById.get(it.id);
            const curPrompt = String(it.prompt || "").trim();
            if (defItem && legacyPrefs.some((p) => curPrompt.startsWith(p)) && curPrompt !== defItem.prompt) {
              changed = true;
              return Object.assign({}, it, { prompt: defItem.prompt });
            }
            return it;
          });
          if (changed) Prefs.set("quickPromptsJson", JSON.stringify(updated));
        }
      } catch (e) {}
    }
  }

  function getEffectiveModel(prefs, backend) {
    const b = backend || prefs.cliBackend || "claude";
    const map = getBackendMap("backendModelsJson");
    if (Object.prototype.hasOwnProperty.call(map, b)) return String(map[b] || "").trim();
    if (Object.keys(map).length === 0 && b === prefs.cliBackend) return String(prefs.cliModel || "").trim();
    return "";
  }

  function getEffectiveThinking(prefs, backend) {
    const b = backend || prefs.cliBackend || "claude";
    const map = getBackendMap("backendThinkingJson");
    if (Object.prototype.hasOwnProperty.call(map, b)) return String(map[b] || "").trim();
    if (Object.keys(map).length === 0 && b === prefs.cliBackend) return String(prefs.cliThinking || "").trim();
    return "";
  }

  function syncActiveBackendModelPrefs(backend) {
    const b = String(backend || Prefs.get("cliBackend") || "claude").trim() || "claude";
    const mMap = getBackendMap("backendModelsJson");
    const tMap = getBackendMap("backendThinkingJson");
    const nextModel = Object.prototype.hasOwnProperty.call(mMap, b) ? String(mMap[b] || "").trim() : "";
    const nextThinking = Object.prototype.hasOwnProperty.call(tMap, b) ? String(tMap[b] || "").trim() : "";
    Prefs.set("cliModel", nextModel);
    Prefs.set("cliThinking", nextThinking);
    return { model: nextModel, thinking: nextThinking };
  }

  function reconcileBackendModelPrefs() {
    let curBackend = String(Prefs.get("cliBackend") || "claude").trim() || "claude";
    if (curBackend === "gemini" || curBackend === "gemini-cli") {
      curBackend = "claude";
      Prefs.set("cliBackend", curBackend);
    }
    const mMap = getBackendMap("backendModelsJson");
    if (Object.keys(mMap).length > 0) {
      const expected = Object.prototype.hasOwnProperty.call(mMap, curBackend) ? String(mMap[curBackend] || "").trim() : "";
      if (String(Prefs.get("cliModel") || "").trim() !== expected) {
        Prefs.set("cliModel", expected);
      }
    }
    const tMap = getBackendMap("backendThinkingJson");
    if (Object.keys(tMap).length > 0) {
      const expectedT = Object.prototype.hasOwnProperty.call(tMap, curBackend) ? String(tMap[curBackend] || "").trim() : "";
      if (String(Prefs.get("cliThinking") || "").trim() !== expectedT) {
        Prefs.set("cliThinking", expectedT);
      }
    }
  }

  function getPublicationTitle(item) {
    try {
      return String((item && item.getField && item.getField("publicationTitle")) || "").trim();
    } catch (e) {
      return "";
    }
  }

  async function findCachedMineruMarkdown(itemKey) {
    try {
      if (!global.IOUtils?.getChildren || !global.IOUtils?.readUTF8) return "";
      const mineruDir = global.PathUtils.join(Cache.getItemDir(itemKey), "mineru");
      if (!(await global.IOUtils.exists(mineruDir))) return "";
      const children = await global.IOUtils.getChildren(mineruDir);
      const mdFile = (children || []).find((p) => /\.md$/i.test(String(p)));
      if (!mdFile) return "";
      return await global.IOUtils.readUTF8(mdFile);
    } catch (e) {
      return "";
    }
  }

  const AUTO_CLEAN_VERSION = 2;

  async function appendRepairHistory(itemKey, backend, ops) {
    if (!Array.isArray(ops) || !ops.length || !global.IOUtils || !global.PathUtils) return;
    try {
      const root = Cache.getRootDir();
      await Cache.ensureDir(root);
      const logPath = global.PathUtils.join(root, "_repair-history.jsonl");
      let existing = "";
      try {
        if (await global.IOUtils.exists(logPath)) {
          existing = await global.IOUtils.readUTF8(logPath);
        }
      } catch (e) {}
      const lines = ops.map((op) =>
        JSON.stringify({
          ts: new Date().toISOString(),
          version: state.version,
          itemKey,
          backend,
          action: op.action || "",
          id: op.id || "",
          type: op.type || "",
          reason: String(op.reason || "").slice(0, 160),
        }),
      );
      const next = (existing ? existing.replace(/\n?$/, "\n") : "") + lines.join("\n") + "\n";
      await global.IOUtils.writeUTF8(logPath, next);
    } catch (e) {}
  }

  function batchBlocksForAiClean(blocks, maxChars = 32000) {
    const batches = [];
    let cur = [];
    let curLen = 0;
    for (const b of blocks || []) {
      if (!b || b.type === "figure" || b.type === "code" || b.type === "table") continue;
      // Never send structured HTML tables / display images to plain-text AI fix_text
      const mdStr = String(b.md || "");
      if (/<table[\s>]/i.test(mdStr) || /^!\[[^\]]*\]\(/m.test(mdStr)) continue;
      // Preserve full text up to 4000 chars per block so glued references / margin strips are never truncated away
      const body = String(b.text || "").slice(0, 4000);
      const line = `[${b.id}] (p.${b.page || 1}, ${b.type || "paragraph"}) ${body}`;
      if (cur.length && curLen + line.length > maxChars) {
        batches.push(cur);
        cur = [];
        curLen = 0;
      }
      cur.push(line);
      curLen += line.length + 2;
    }
    if (cur.length) batches.push(cur);
    return batches;
  }

  async function runAiCleanInBackground(parent, itemKey, doc) {
    if (!isServiceEnabled() || Prefs.get("autoCleanMarkdown") === false) return doc;
    const MinerU = global.AgentZoteroMinerU;
    if (!MinerU || typeof MinerU.applyCleanOps !== "function" || !doc || !Array.isArray(doc.blocks)) {
      return doc;
    }
    if ((doc.autoCleanedVersion || 0) >= AUTO_CLEAN_VERSION) return doc;
    if (state.cleanJobs.has(itemKey)) return state.cleanJobs.get(itemKey);

    const batches = batchBlocksForAiClean(doc.blocks, 32000);
    if (!batches.length) {
      const marked = Object.assign({}, doc, { autoCleanedVersion: AUTO_CLEAN_VERSION });
      await Cache.writeJSON(itemKey, "doc.json", marked);
      cacheDocAndIndex(itemKey, marked);
      return marked;
    }

    const job = (async () => {
      try {
        if (!(await Cache.readJSON(itemKey, "doc.raw.json", null))) {
          await Cache.writeJSON(itemKey, "doc.raw.json", doc);
        }
        const prefs = Prefs.getAll();
        const activeBackend = prefs.cliBackend || "claude";
        let workingDoc = doc;
        let totalApplied = 0;
        const mergedInto = new Map(); // mergedId -> targetId (from confirmed merge_next ops)

        for (let bi = 0; bi < batches.length; bi++) {
          emitToTab(itemKey, "status", {
            text: batches.length > 1
              ? `正在后台 AI 全篇精校（第 ${bi + 1}/${batches.length} 批）…`
              : "正在后台 AI 全篇精校…",
          });
          pushBgStatusToPanel(parent, "后台 AI 精校原文…");
          const payload = batches[bi].join("\n\n");
          const res = await Runner.run({
            prompt: `${Constants.CLEAN_DOC_PROMPT}\n\n【待检文档块】\n${payload}`,
            systemPrompt: "你是严谨的学术 Markdown 全篇结构与格式精校器，只输出合法 JSON 数组。",
            prefs,
            modelOverride: getEffectiveModel(prefs, activeBackend),
            thinkingOverride: getEffectiveThinking(prefs, activeBackend),
          });
          const raw = String(res.text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
          const sIdx = raw.indexOf("[");
          const eIdx = raw.lastIndexOf("]");
          if (sIdx !== -1 && eIdx > sIdx) {
            try {
              const ops = JSON.parse(raw.slice(sIdx, eIdx + 1));
              const prevIds = new Set((workingDoc.blocks || []).map((b) => b.id));
              const patched = MinerU.applyCleanOps(workingDoc, ops);
              if (patched.applied > 0) {
                const nextIds = new Set((patched.doc.blocks || []).map((b) => b.id));
                const droppedInBatch = new Set();
                for (const op of Array.isArray(ops) ? ops : []) {
                  if (!op || !op.action || !op.id) continue;
                  if (op.action === "drop") {
                    droppedInBatch.add(op.id);
                  } else if (
                    op.action === "merge_next" &&
                    op.next_id &&
                    !droppedInBatch.has(op.next_id) &&
                    prevIds.has(op.next_id) &&
                    !nextIds.has(op.next_id)
                  ) {
                    mergedInto.set(op.next_id, op.id);
                  }
                }
                workingDoc = patched.doc;
                totalApplied += patched.applied;
                await appendRepairHistory(itemKey, activeBackend, ops);
              }
            } catch (e) {}
          }
        }

        const nextDoc = Object.assign({}, workingDoc, { autoCleanedVersion: AUTO_CLEAN_VERSION });
        await Cache.writeJSON(itemKey, "doc.json", nextDoc);
        const citeIndex = cacheDocAndIndex(itemKey, nextDoc);
        if (totalApplied > 0) {
          let syncedTr = null;
          // Sync existing translations.json only when no translate job is actively running.
          // If a translate job IS running, its completion reconciliation owns pruning and exact done/total.
          if (Array.isArray(nextDoc.blocks) && nextDoc.blocks.length > 0 && !state.translateJobs.has(itemKey)) {
            try {
              const { trFile } = getLangCacheFiles();
              const existingTr = await Cache.readJSON(itemKey, trFile, null);
              if (existingTr && typeof existingTr === "object" && !Array.isArray(existingTr)) {
                const validIds = new Set(nextDoc.blocks.map((b) => b.id));
                const nextTr = Object.assign({}, existingTr);
                let trChanged = false;
                const origOrder = new Map(doc.blocks.map((b, i) => [b.id, i]));
                const sortedMergedIds = Array.from(mergedInto.keys()).sort(
                  (a, b) => (origOrder.get(a) ?? 999999) - (origOrder.get(b) ?? 999999),
                );
                const resolveTarget = (id) => {
                  const seen = new Set([id]);
                  let cur = mergedInto.get(id);
                  while (cur && !seen.has(cur)) {
                    if (validIds.has(cur)) return cur;
                    seen.add(cur);
                    cur = mergedInto.get(cur);
                  }
                  return null;
                };
                for (const mergedId of sortedMergedIds) {
                  if (!Object.prototype.hasOwnProperty.call(nextTr, mergedId) || validIds.has(mergedId)) continue;
                  const mergedVal = String(nextTr[mergedId] || "").trim();
                  const finalTarget = resolveTarget(mergedId);
                  if (mergedVal && finalTarget) {
                    const curTargetVal = String(nextTr[finalTarget] || "").trim();
                    if (!curTargetVal) {
                      nextTr[finalTarget] = mergedVal;
                    } else if (!curTargetVal.includes(mergedVal)) {
                      const sep =
                        /[\u3000-\u9fff\uff00-\uffef]$/.test(curTargetVal) ||
                        /^[\u3000-\u9fff\uff00-\uffef]/.test(mergedVal)
                          ? ""
                          : " ";
                      nextTr[finalTarget] = `${curTargetVal}${sep}${mergedVal}`;
                    }
                  }
                  delete nextTr[mergedId];
                  trChanged = true;
                }
                for (const k of Object.keys(nextTr)) {
                  if (!validIds.has(k)) {
                    delete nextTr[k];
                    trChanged = true;
                  }
                }
                if (trChanged) {
                  await Cache.writeJSON(itemKey, trFile, nextTr);
                  syncedTr = nextTr;
                }
              }
            } catch (e) {}
          }
          emitToTab(itemKey, "doc-ready", nextDoc);
          if (syncedTr) {
            const translatableNext = nextDoc.blocks.filter((b) => Chunker.isTranslatableBlock(b));
            emitToTab(itemKey, "translate-done", {
              translations: syncedTr,
              done: translatableNext.filter((b) => syncedTr[b.id] && String(syncedTr[b.id]).trim()).length,
              total: translatableNext.length,
            });
          }
          emitToTab(itemKey, "status", { text: `AI 精校完成（修复 ${totalApplied} 处）` });
          broadcastAnnotationsForItem(parent, resolveRegularAndAttachment(parent).attachment).catch(() => {});
          if (state.activeAgentItem && state.activeAgentItem.key === itemKey) {
            pushAgentPanelUpdate(parent, null, { citeIndex });
          }
          syncFulltextNoteIfEnabled(parent, itemKey, nextDoc, syncedTr, null, { forceDoc: true }).catch(() => {});
        } else {
          emitToTab(itemKey, "status", { text: "" });
        }
        pushBgStatusToPanel(parent, "已就绪");
        return nextDoc;
      } catch (e) {
        try { global.Zotero.logError(e); } catch (_) {}
        emitToTab(itemKey, "status", { text: "" });
        return doc;
      } finally {
        if (state.cleanJobs.get(itemKey) === job) state.cleanJobs.delete(itemKey);
      }
    })();

    state.cleanJobs.set(itemKey, job);
    return job;
  }

  function scheduleBackgroundCloudSync(libraryID) {
    try {
      const libId = libraryID || global.Zotero?.Libraries?.userLibraryID;
      const syncLocal = global.Zotero?.Sync?.Storage?.Local;
      const runner = global.Zotero?.Sync?.Runner;
      if (!libId || !runner || typeof runner.sync !== "function") return;
      if (syncLocal && typeof syncLocal.getEnabledForLibrary === "function" && !syncLocal.getEnabledForLibrary(libId)) {
        return;
      }
      if (state.cloudSyncPendingLibs) {
        state.cloudSyncPendingLibs.add(libId);
      }
      if (state.cloudSyncTimer) global.clearTimeout(state.cloudSyncTimer);
      state.cloudSyncTimer = global.setTimeout(() => {
        state.cloudSyncTimer = null;
        const libs = state.cloudSyncPendingLibs ? Array.from(state.cloudSyncPendingLibs) : [libId];
        if (state.cloudSyncPendingLibs) state.cloudSyncPendingLibs.clear();
        try {
          if (global.Zotero?.HTTP?.browserIsOffline?.()) return;
          runner.sync({ background: true, libraries: libs }).catch(() => {});
        } catch (e) {}
      }, 4000);
    } catch (e) {}
  }

  async function syncFulltextNoteIfEnabled(parent, itemKey, doc, translations = null, glossary = null, opts = {}) {
    if (!parent || !itemKey || !doc || !Array.isArray(doc.blocks) || !doc.blocks.length) return null;
    if (Prefs.get("autoSaveTranslationToItem") === false) return null;
    if (!Exporter) return null;
    try {
      const { trFile, glFile, lang } = getLangCacheFiles();
      const skip = shouldSkipTranslationForDoc(doc, lang);
      const tr = skip ? {} : translations !== null ? translations : await Cache.readJSON(itemKey, trFile, {});
      const gl = glossary !== null ? glossary : await Cache.readJSON(itemKey, glFile, []);
      let cacheAtt = null;
      if (typeof Exporter.upsertCacheJSONAttachment === "function") {
        cacheAtt = await Exporter.upsertCacheJSONAttachment(parent, itemKey, doc, Cache, {
          translations: skip ? null : tr,
          trFile,
          glossary: gl,
          glFile,
          forceDoc: Boolean(opts && opts.forceDoc),
          onChanged: () => {
            if (!opts || opts.autoSync !== false) {
              scheduleBackgroundCloudSync(parent.libraryID);
            }
          },
        }).catch(() => null);
      }
      // xplat7: All automatic cloud sync uses agent-zotero-cache.json attachments exclusively.
      // HTML child notes hit Zotero's 250KB sync limit and trigger blocking merge.xhtml conflict modals.
      return cacheAtt;
    } catch (e) {
      try { global.Zotero.logError(e); } catch (_) {}
      return null;
    }
  }

  async function ensureCacheRestoredFromCloud(parent, itemKey, prefs) {
    if (!parent || !itemKey || !Exporter) return null;
    const { trFile, glFile } = getLangCacheFiles((prefs && prefs.targetLang) || Prefs.get("targetLang"));
    let local = state.docMemory.get(itemKey) || (await Cache.readJSON(itemKey, "doc.json", null));
    const hasCloudJson =
      typeof Exporter.hasCacheJSONAttachment === "function" && Exporter.hasCacheJSONAttachment(parent);

    // 1. Missing local cache, OR local cache was lossily restored from HTML note while lossless JSON attachment exists
    if (
      hasCloudJson &&
      typeof Exporter.restoreCacheFromAttachment === "function" &&
      (!local || local.restoredFromNote)
    ) {
      const restored = await Exporter.restoreCacheFromAttachment(parent, itemKey, Cache, {
        targetTrFile: trFile,
        targetGlFile: glFile,
      });
      if (restored && restored.doc && Array.isArray(restored.doc.blocks) && restored.doc.blocks.length) {
        cacheDocAndIndex(itemKey, restored.doc);
        return { doc: restored.doc, source: "cache-attachment", restoredFiles: restored.restoredFiles || [] };
      }
    }

    // 2. Local cache exists and is NOT lossy: pull any missing translations/glossary from cloud JSON (and upgrade doc if cloud is structurally better), AND merge back any local-only translations/glossary into cloud JSON
    if (local && Array.isArray(local.blocks) && local.blocks.length) {
      if (hasCloudJson && typeof Exporter.restoreCacheFromAttachment === "function") {
        const synced = await Exporter.restoreCacheFromAttachment(parent, itemKey, Cache, {
          targetTrFile: trFile,
          targetGlFile: glFile,
          translationsOnly: true,
          upgradeIfBetter: true,
          localDoc: local,
        });
        const effectiveDoc =
          synced && synced.docUpgraded && synced.doc && Array.isArray(synced.doc.blocks) && synced.doc.blocks.length
            ? synced.doc
            : local;
        if (effectiveDoc !== local) {
          cacheDocAndIndex(itemKey, effectiveDoc);
        }
        // Push back any local-only translations/glossary/annotationsMap (no-op if signature already matches)
        if (!local.restoredFromNote && typeof Exporter.upsertCacheJSONAttachment === "function") {
          syncFulltextNoteIfEnabled(parent, itemKey, effectiveDoc, null, null, { cacheOnly: true }).catch(() => {});
        }
        if (effectiveDoc !== local) {
          return { doc: effectiveDoc, source: "cache-attachment", restoredFiles: synced.restoredFiles || ["doc.json"] };
        }
        if (synced && Array.isArray(synced.restoredFiles) && synced.restoredFiles.length > 0) {
          return { doc: local, source: "cache-attachment-tr", restoredFiles: synced.restoredFiles };
        }
      } else if (!hasCloudJson && !local.restoredFromNote && typeof Exporter.upsertCacheJSONAttachment === "function") {
        // Lazily upgrade pre-xplat4 local caches into lossless WebDAV-synced JSON attachments
        syncFulltextNoteIfEnabled(parent, itemKey, local).catch(() => {});
      }
      return { doc: local, source: "local", restoredFiles: [] };
    }

    // 3. Fallback: restore from legacy synced [Agent-Zotero] HTML child note
    if (!local && typeof Exporter.restoreCacheFromFulltextNote === "function") {
      const restored = await Exporter.restoreCacheFromFulltextNote(parent, itemKey, Cache, { trFile, glFile });
      if (restored && restored.doc && Array.isArray(restored.doc.blocks) && restored.doc.blocks.length) {
        cacheDocAndIndex(itemKey, restored.doc);
        return { doc: restored.doc, source: "note", restoredFiles: ["doc.json"] };
      }
    }
    return null;
  }

  async function maybeRepairCachedDoc(parent, itemKey, doc) {
    if (Prefs.get("autoCleanMarkdown") === false) return doc;
    const MinerU = global.AgentZoteroMinerU;
    if (!MinerU || typeof MinerU.cleanParsedDoc !== "function" || !doc || !Array.isArray(doc.blocks)) {
      return doc;
    }
    const fullMd = doc.markdown || (await findCachedMineruMarkdown(itemKey));
    const rawDoc = await Cache.readJSON(itemKey, "doc.raw.json", null);
    const pubTitle = getPublicationTitle(parent);
    const cleaned = MinerU.cleanParsedDoc(doc, {
      publicationTitle: pubTitle,
      fullMd,
      rawDoc,
      reindex: false,
    });
    const st = cleaned && cleaned.cleanStats;
    const changed = Boolean(
      st &&
        (st.removedHeaders > 0 ||
          st.mergedSplits > 0 ||
          st.recoveredRefs > 0 ||
          st.upgradedRefs > 0 ||
          st.recoveredMissing > 0 ||
          st.restoredTables > 0 ||
          st.splitRefs > 0 ||
          st.removedWatermarks > 0 ||
          st.fixedRefTypes > 0),
    );
    if (changed) {
      if (!(await Cache.readJSON(itemKey, "doc.raw.json", null))) {
        await Cache.writeJSON(itemKey, "doc.raw.json", doc);
      }
      await Cache.writeJSON(itemKey, "doc.json", cleaned);
      cacheDocAndIndex(itemKey, cleaned);
    }
    return changed ? cleaned : doc;
  }

  function cacheDocAndIndex(itemKey, doc) {
    if (!itemKey || !doc || !Array.isArray(doc.blocks)) return null;
    state.docMemory.set(itemKey, doc);
    const idx = MD.buildCiteIndex(doc);
    state.citeIndexMemory.set(itemKey, idx);
    return idx;
  }

  async function getCiteIndex(itemKey) {
    if (!itemKey) return null;
    if (state.citeIndexMemory.has(itemKey)) return state.citeIndexMemory.get(itemKey);
    const doc = state.docMemory.get(itemKey) || (await Cache.readJSON(itemKey, "doc.json", null));
    if (doc && Array.isArray(doc.blocks)) return cacheDocAndIndex(itemKey, doc);
    return null;
  }

  function emitToTab(itemKey, type, payload) {
    try {
      const fn = state.tabListeners.get(itemKey);
      if (typeof fn === "function") {
        fn(type, payload);
        return;
      }
      const entry = state.openTabs.get(itemKey);
      const cw = entry && entry.iframe && entry.iframe.contentWindow
        ? entry.iframe.contentWindow.wrappedJSObject || entry.iframe.contentWindow
        : null;
      if (cw && typeof cw.onCLICompanionEvent === "function") {
        cw.onCLICompanionEvent(type, payload);
      }
    } catch (e) {}
  }

  function isAnySessionRunning(itemKey) {
    const prefix = `sb:${itemKey}:`;
    for (const k of state.activeRuns.keys()) {
      if (k === `sb:${itemKey}` || k.startsWith(prefix)) return true;
    }
    return false;
  }

  function pushBgStatusToPanel(parentItem, statusText) {
    if (!parentItem || !state.activeAgentItem || state.activeAgentItem.key !== parentItem.key) return;
    if (isAnySessionRunning(parentItem.key)) return;
    pushAgentPanelUpdate(parentItem, null, { statusText });
  }

  async function ensureParseJob(parent, attachment, { force = false, extractImages = undefined, signal = null } = {}) {
    if (!parent || !attachment) return null;
    const itemKey = parent.key;
    if (!force && state.parseJobs.has(itemKey)) {
      return state.parseJobs.get(itemKey);
    }
    const prefs = Object.assign({}, Prefs.getAll());
    if (extractImages !== undefined) prefs.extractImages = Boolean(extractImages);
    const mode = prefs.pdfParser || "mineru";
    const hasMineruKey = Boolean(String(prefs.mineruApiToken || "").trim());

    if (!force) {
      let cached = state.docMemory.get(itemKey) || (await Cache.readJSON(itemKey, "doc.json", null));
      const cloudRes = await ensureCacheRestoredFromCloud(parent, itemKey, prefs);
      if (cloudRes && cloudRes.doc) {
        cached = cloudRes.doc;
        if (cloudRes.source === "cache-attachment") {
          emitToTab(itemKey, "status", { text: "已从云同步 JSON 缓存无损恢复全文与译文" });
          pushBgStatusToPanel(parent, "已从云同步 JSON 恢复缓存");
        } else if (cloudRes.source === "cache-attachment-tr") {
          emitToTab(itemKey, "status", { text: "已从云同步 JSON 补全译文与术语缓存" });
          pushBgStatusToPanel(parent, "已从云同步 JSON 补全译文");
        } else if (cloudRes.source === "note") {
          emitToTab(itemKey, "status", { text: "已从同步笔记恢复全文与译文缓存" });
          pushBgStatusToPanel(parent, "已从同步笔记恢复缓存");
        }
      }
      if (cached && PdfParser.isCacheCompatible(cached, mode, hasMineruKey)) {
        const repaired = await maybeRepairCachedDoc(parent, itemKey, cached);
        cacheDocAndIndex(itemKey, repaired);
        if (
          repaired !== cached ||
          (Exporter && typeof Exporter.hasCacheJSONAttachment === "function" && !Exporter.hasCacheJSONAttachment(parent))
        ) {
          syncFulltextNoteIfEnabled(parent, itemKey, repaired).catch(() => {});
        }
        if (Prefs.get("autoCleanMarkdown") !== false && !((repaired.autoCleanedVersion || 0) >= AUTO_CLEAN_VERSION)) {
          runAiCleanInBackground(parent, itemKey, repaired).catch(() => {});
        }
        return repaired;
      }
      if (cached && mode === "mineru" && hasMineruKey) {
        state.docMemory.delete(itemKey);
      }
    }

    if (typeof attachment.getFilePathAsync !== "function") {
      return null;
    }

    const job = (async () => {
      emitToTab(itemKey, "status", { text: "正在后台解析 PDF 为 Markdown…" });
      pushBgStatusToPanel(parent, "后台解析 PDF…");
      try {
        const parsed = await PdfParser.parseAttachment(attachment, itemKey, prefs, {
          force,
          signal,
          publicationTitle: getPublicationTitle(parent),
          onStatus: (text) => {
            emitToTab(itemKey, "status", { text });
            pushBgStatusToPanel(parent, text);
          },
        });
        if (parsed && Array.isArray(parsed.blocks)) {
          const finalDoc = await maybeRepairCachedDoc(parent, itemKey, parsed);
          const citeIndex = cacheDocAndIndex(itemKey, finalDoc);
          emitToTab(itemKey, "doc-ready", finalDoc);
          broadcastAnnotationsForItem(parent, attachment).catch(() => {});
          syncFulltextNoteIfEnabled(parent, itemKey, finalDoc, null, null, { forceDoc: Boolean(force) }).catch(() => {});
          if (state.activeAgentItem && state.activeAgentItem.key === itemKey) {
            const patch = { citeIndex };
            if (!isAnySessionRunning(itemKey)) {
              patch.statusText = "已就绪";
            }
            pushAgentPanelUpdate(parent, null, patch);
          }
          if (Prefs.get("autoCleanMarkdown") !== false && !((finalDoc.autoCleanedVersion || 0) >= AUTO_CLEAN_VERSION)) {
            runAiCleanInBackground(parent, itemKey, finalDoc).catch(() => {});
          }
          return finalDoc;
        }
        return parsed;
      } catch (e) {
        const msg = e && e.message ? e.message : String(e);
        if (e && e.code === "MINERU_PAGE_LIMIT") {
          emitToTab(itemKey, "status", { text: msg });
          pushBgStatusToPanel(parent, msg);
          try {
            notify("Agent-Zotero", msg);
          } catch (_) {}
        } else {
          pushBgStatusToPanel(parent, `解析失败：${msg}`);
        }
        throw e;
      } finally {
        if (state.parseJobs.get(itemKey) === job) {
          state.parseJobs.delete(itemKey);
        }
      }
    })();

    state.parseJobs.set(itemKey, job);
    return job;
  }

  function ensureTranslateJob(parent, doc, { force = false, background = false } = {}) {
    if (!parent || !doc || !Array.isArray(doc.blocks)) return Promise.resolve(null);
    const itemKey = parent.key;
    if (!force && state.translateJobs.has(itemKey)) {
      return state.translateJobs.get(itemKey);
    }
    if (background && state.pausedTranslateKeys.has(itemKey)) {
      return Promise.resolve(null);
    }
    if (force) {
      state.pausedTranslateKeys.delete(itemKey);
    } else if (state.pausedTranslateKeys.has(itemKey) && !background) {
      state.pausedTranslateKeys.delete(itemKey);
    }

    const runKey = `tr:${itemKey}`;
    if (force) {
      abortRun(runKey);
    }
    const ctrl = new global.AbortController();
    state.activeRuns.set(runKey, ctrl);

    const job = (async () => {
      try {
        let activeDoc = doc;
        // Wait for any in-flight AI clean job before translating so we operate on the latest cleaned blocks
        if (state.cleanJobs && state.cleanJobs.has(itemKey)) {
          await state.cleanJobs.get(itemKey).catch(() => {});
          if (ctrl.signal.aborted) {
            const err = new Error("已暂停全文翻译");
            err.name = "AbortError";
            throw err;
          }
          const latestDocBefore = await Cache.readJSON(itemKey, "doc.json", null);
          if (latestDocBefore && Array.isArray(latestDocBefore.blocks) && latestDocBefore.blocks.length) {
            activeDoc = latestDocBefore;
          }
        } else if (state.docMemory && state.docMemory.has(itemKey)) {
          const memDoc = state.docMemory.get(itemKey);
          if (
            memDoc &&
            Array.isArray(memDoc.blocks) &&
            memDoc.blocks.length &&
            (memDoc.autoCleanedVersion || 0) > (activeDoc.autoCleanedVersion || 0)
          ) {
            activeDoc = memDoc;
          }
        }
        const prefs = Prefs.getAll();
        const { trFile, glFile } = getLangCacheFiles(prefs.targetLang);
        if (shouldSkipTranslationForDoc(activeDoc, prefs.targetLang)) {
          pushBgStatusToPanel(parent, "已就绪");
          return { translations: {}, done: 0, total: 0, skippedChinese: true };
        }
        const existing = (await Cache.readJSON(itemKey, trFile, {})) || {};
        const translatable = activeDoc.blocks.filter((b) => Chunker.isTranslatableBlock(b));
        const missing = force
          ? translatable.length
          : translatable.filter((b) => !existing[b.id] || !String(existing[b.id]).trim()).length;

        if (!force && missing === 0) {
          const validIdsNow = new Set(activeDoc.blocks.map((b) => b.id));
          let cleanedExisting = existing;
          let prunedNow = false;
          for (const k of Object.keys(existing)) {
            if (!validIdsNow.has(k)) {
              if (!prunedNow) cleanedExisting = Object.assign({}, existing);
              delete cleanedExisting[k];
              prunedNow = true;
            }
          }
          if (prunedNow) {
            await Cache.writeJSON(itemKey, trFile, cleanedExisting);
          }
          return { translations: cleanedExisting, done: translatable.length, total: translatable.length };
        }

        let cachedTranslations = Object.assign({}, existing);
        let cachedGlossary = (await Cache.readJSON(itemKey, glFile, [])) || [];
        if (prefs.translateGlossaryFirst && (!cachedGlossary || !cachedGlossary.length)) {
          emitToTab(itemKey, "status", { text: "正在提取专业术语表以确保全篇译法统一…" });
          pushBgStatusToPanel(parent, "后台提取术语表…");
          try {
            const g = await Chunker.extractGlossary({
              blocks: activeDoc.blocks,
              runner: Runner,
              prefs,
              signal: ctrl.signal,
            });
            if (g.length) {
              cachedGlossary = g;
              await Cache.writeJSON(itemKey, glFile, g);
              emitToTab(itemKey, "glossary", g);
              syncFulltextNoteIfEnabled(parent, itemKey, activeDoc, cachedTranslations, cachedGlossary, { cacheOnly: true }).catch(() => {});
            }
          } catch (e) {
            if (e && e.name === "AbortError") throw e;
          }
        }

        const res = await Chunker.translateAll({
          blocks: activeDoc.blocks,
          existingTranslations: cachedTranslations,
          glossary: cachedGlossary,
          runner: Runner,
          prefs,
          signal: ctrl.signal,
          force,
          onProgress: (info) => {
            state.translateProgress.set(itemKey, info);
            emitToTab(itemKey, "translate-progress", info);
            if (info && info.total > 0) {
              if (info.phase === "done") {
                pushBgStatusToPanel(parent, "已就绪");
              } else {
                pushBgStatusToPanel(parent, `后台翻译 ${info.done}/${info.total} 段…`);
              }
            }
          },
          onUpdate: async (allTranslations, chunkDelta) => {
            cachedTranslations = Object.assign({}, allTranslations);
            await Cache.writeJSON(itemKey, trFile, cachedTranslations);
            emitToTab(itemKey, "translate-update", chunkDelta);
          },
        });
        cachedTranslations = Object.assign({}, res.translations);
        // Reconcile against latest doc.json before finalizing so concurrent AI clean cannot leave orphan keys or stale done/total
        let finalDoc = activeDoc;
        let finalDone = res.done;
        let finalTotal = res.total;
        const latestDocAfter = await Cache.readJSON(itemKey, "doc.json", null);
        if (latestDocAfter && Array.isArray(latestDocAfter.blocks) && latestDocAfter.blocks.length) {
          finalDoc = latestDocAfter;
          const validIdsAfter = new Set(finalDoc.blocks.map((b) => b.id));
          let trPruned = false;
          for (const k of Object.keys(cachedTranslations)) {
            if (!validIdsAfter.has(k)) {
              delete cachedTranslations[k];
              trPruned = true;
            }
          }
          const latestTranslatable = finalDoc.blocks.filter((b) => Chunker.isTranslatableBlock(b));
          finalTotal = latestTranslatable.length;
          finalDone = latestTranslatable.filter(
            (b) => cachedTranslations[b.id] && String(cachedTranslations[b.id]).trim(),
          ).length;
          if (trPruned) {
            await Cache.writeJSON(itemKey, trFile, cachedTranslations);
          }
        }
        const finalRes = Object.assign({}, res, {
          translations: cachedTranslations,
          done: finalDone,
          total: finalTotal,
        });
        if (prefs.autoSaveTranslationToItem !== false && finalRes.done > 0) {
          try {
            const savedAtt = await Exporter.upsertBilingualMarkdown(
              parent,
              finalDoc,
              cachedTranslations,
              cachedGlossary,
            );
            await syncFulltextNoteIfEnabled(parent, itemKey, finalDoc, cachedTranslations, cachedGlossary);
            if (savedAtt) {
              if (!background) notify("Agent-Zotero", "译文已存至条目下，Zotero-Agent 可直接读取");
            }
          } catch (e) {
            global.Zotero.logError(e);
          }
        }
        emitToTab(itemKey, "translate-done", finalRes);
        pushBgStatusToPanel(parent, "已就绪");
        return finalRes;
      } catch (e) {
        if (e && e.name === "AbortError") {
          if (state.translateJobs.get(itemKey) === job) {
            emitToTab(itemKey, "translate-aborted", {});
            pushBgStatusToPanel(parent, "已暂停翻译");
          }
          if (background) return null;
          throw e;
        }
        if (state.translateJobs.get(itemKey) === job) {
          emitToTab(itemKey, "translate-error", { message: e && e.message ? e.message : String(e) });
          pushBgStatusToPanel(parent, "后台翻译失败");
        }
        try { global.Zotero.logError(e); } catch (_) {}
        if (background) return null;
        throw e;
      } finally {
        if (state.activeRuns.get(runKey) === ctrl) {
          state.activeRuns.delete(runKey);
        }
        if (state.translateJobs.get(itemKey) === job) {
          state.translateJobs.delete(itemKey);
        }
      }
    })();

    state.translateJobs.set(itemKey, job);
    return job;
  }

  function ensurePreparedInBackground(parent, attachment) {
    if (!isServiceEnabled() || !parent || !attachment) return;
    if (typeof attachment.getFilePathAsync !== "function") return;
    (async () => {
      try {
        const doc = await ensureParseJob(parent, attachment, { force: false });
        if (doc && Array.isArray(doc.blocks) && doc.blocks.length && Prefs.get("autoTranslateOnOpen") !== false) {
          await ensureTranslateJob(parent, doc, { force: false, background: true });
        }
      } catch (e) {
        try { global.Zotero.logError(e); } catch (_) {}
      }
    })();
  }

  function isPdfFileAttachment(att) {
    return Boolean(
      att &&
        !att.deleted &&
        typeof att.getFilePathAsync === "function" &&
        (att.attachmentContentType === "application/pdf" || /\.pdf$/i.test(att.attachmentFilename || "")),
    );
  }

  async function isItemParseCached(parent, prefs) {
    if (!parent || !parent.key) return false;
    const p = prefs || Prefs.getAll();
    const mode = p.pdfParser || "mineru";
    const hasMineruKey = Boolean(String(p.mineruApiToken || "").trim());
    const cached = state.docMemory.get(parent.key) || (await Cache.readJSON(parent.key, "doc.json", null));
    if (cached && PdfParser.isCacheCompatible(cached, mode, hasMineruKey)) {
      return true;
    }
    // Cross-machine Zotero cloud sync: prefer lossless agent-zotero-cache.json attachment, fallback to synced child note.
    if (Exporter) {
      if (typeof Exporter.hasCacheJSONAttachment === "function" && Exporter.hasCacheJSONAttachment(parent)) {
        return true;
      }
      if (typeof Exporter.getFulltextNoteMeta === "function") {
        const meta = Exporter.getFulltextNoteMeta(parent);
        if (meta) {
          if (meta.mineruSkipReason) return true;
          if (meta.blocksCount > 0 || meta.totalPages > 0) return true;
        }
      } else if (typeof Exporter.hasFulltextNote === "function" && Exporter.hasFulltextNote(parent)) {
        return true;
      }
    }
    return false;
  }

  function collectCollectionRegularItems(col) {
    const out = [];
    const seenItems = new Set();
    const seenCols = new Set();
    let recursive = false;
    try {
      recursive = Boolean(global.Zotero.Prefs && global.Zotero.Prefs.get("recursiveCollections"));
    } catch (e) {}

    const visit = (c, allowRecurse) => {
      if (!c || (c.id !== undefined && seenCols.has(c.id))) return;
      if (c.id !== undefined) seenCols.add(c.id);
      let direct = [];
      try {
        direct = typeof c.getChildItems === "function" ? c.getChildItems(false, false) || [] : [];
      } catch (e) {
        try {
          direct = typeof c.getChildItems === "function" ? c.getChildItems() || [] : [];
        } catch (_) {}
      }
      let addedDirect = 0;
      for (const it of direct) {
        if (!it || it.deleted || !(it.isRegularItem && it.isRegularItem())) continue;
        const k = it.key || String(it.id || "");
        if (!k || seenItems.has(k)) continue;
        seenItems.add(k);
        out.push(it);
        addedDirect++;
      }
      let subCols = [];
      try {
        subCols = typeof c.getChildCollections === "function" ? c.getChildCollections() || [] : [];
      } catch (e) {}
      if ((allowRecurse || addedDirect === 0) && subCols.length > 0) {
        for (const sub of subCols) {
          visit(sub, true);
        }
      }
    };

    visit(col, recursive);
    return out;
  }

  async function collectPdfTargetsForScope({ scope = "collection", collectionID = null, libraryID = 1 } = {}) {
    let items = [];
    if (scope === "collection" && collectionID && global.Zotero.Collections && global.Zotero.Collections.get) {
      const col = global.Zotero.Collections.get(collectionID);
      if (col) items = collectCollectionRegularItems(col);
    } else if (global.Zotero.Items && typeof global.Zotero.Items.getAll === "function") {
      const all = await global.Zotero.Items.getAll(libraryID || 1, false, false);
      items = (all || []).filter((it) => it && !it.deleted && it.isRegularItem && it.isRegularItem());
    }
    const seen = new Set();
    const targets = [];
    for (const it of items) {
      const { parent, attachment } = resolveRegularAndAttachment(it);
      if (!parent || !parent.key || seen.has(parent.key)) continue;
      if (!isPdfFileAttachment(attachment)) continue;
      seen.add(parent.key);
      targets.push({ parent, attachment });
    }
    return targets;
  }

  async function scanUnparsedPdfTargets(win, targetCtx) {
    const pane =
      (win && win.ZoteroPane) ||
      (global.Zotero.getActiveZoteroPane && global.Zotero.getActiveZoteroPane());
    let col = null;
    let libraryID = 1;
    if (targetCtx && targetCtx.isVirtualScope) {
      if (targetCtx.scopeKind === "collection" && targetCtx.collectionID) {
        try {
          col =
            (global.Zotero.Collections &&
              typeof global.Zotero.Collections.get === "function" &&
              global.Zotero.Collections.get(targetCtx.collectionID)) ||
            null;
        } catch (e) {}
        libraryID = (col && col.libraryID) || targetCtx.libraryID || 1;
      } else {
        col = null;
        libraryID = targetCtx.libraryID || 1;
      }
    } else {
      col = pane && typeof pane.getSelectedCollection === "function" ? pane.getSelectedCollection() : null;
      libraryID =
        (col && col.libraryID) ||
        (pane && typeof pane.getSelectedLibraryID === "function" ? pane.getSelectedLibraryID() : 1) ||
        1;
    }
    let libraryName = "我的文库";
    try {
      const lib = global.Zotero.Libraries && global.Zotero.Libraries.get && global.Zotero.Libraries.get(libraryID);
      if (lib && lib.name) libraryName = lib.name;
    } catch (e) {}

    const prefs = Prefs.getAll();
    const mode = prefs.pdfParser || "mineru";
    const isCloudMinerU = mode === "mineru" && Boolean(String(prefs.mineruApiToken || "").trim());
    const cachedMap = new Map();
    const checkCached = async (parent) => {
      if (cachedMap.has(parent.key)) return cachedMap.get(parent.key);
      const ok = await isItemParseCached(parent, prefs);
      cachedMap.set(parent.key, ok);
      return ok;
    };

    let collectionPending = 0;
    let collectionTotal = 0;
    if (col) {
      const colTargets = await collectPdfTargetsForScope({ scope: "collection", collectionID: col.id, libraryID });
      collectionTotal = colTargets.length;
      for (const t of colTargets) {
        if (!(await checkCached(t.parent))) collectionPending++;
      }
    }

    const libTargets = await collectPdfTargetsForScope({ scope: "library", libraryID });
    const libraryTotal = libTargets.length;
    let libraryPending = 0;
    for (const t of libTargets) {
      if (!(await checkCached(t.parent))) libraryPending++;
    }

    return {
      collectionID: col ? col.id : null,
      collectionKey: col ? col.key || "" : "",
      collectionName: col ? String(col.name || "").trim() : "",
      collectionPending,
      collectionTotal,
      libraryID,
      libraryName,
      libraryPending,
      libraryTotal,
      isCloudMinerU,
    };
  }

  function getBatchParseSnapshot() {
    const job = state.batchParseJob;
    if (!job) return null;
    return {
      running: Boolean(job.running),
      aborted: Boolean(job.aborted),
      finished: Boolean(job.finished),
      scope: job.scope,
      scopeLabel: job.scopeLabel,
      total: job.total,
      done: job.done,
      succeeded: job.succeeded,
      failed: job.failed,
      currentTitle: job.currentTitle || "",
      isCloudMinerU: Boolean(job.isCloudMinerU),
    };
  }

  function clearBatchParseAutoHideTimer() {
    if (state.batchParseClearTimer) {
      try {
        if (typeof global.clearTimeout === "function") {
          global.clearTimeout(state.batchParseClearTimer);
        }
      } catch (e) {}
      state.batchParseClearTimer = null;
    }
  }

  function pushBatchParseState() {
    pushAgentPanelUpdate(null, null, { batchParse: getBatchParseSnapshot() });
  }

  function stopBatchParse() {
    clearBatchParseAutoHideTimer();
    const job = state.batchParseJob;
    if (!job) return false;
    if (job.running) {
      job.aborted = true;
      job.running = false;
      job.finished = true;
      job.currentTitle = "";
      try {
        if (job.controller && typeof job.controller.abort === "function") job.controller.abort();
      } catch (e) {}
      pushBatchParseState();
      return true;
    }
    state.batchParseJob = null;
    pushAgentPanelUpdate(null, null, { batchParse: null });
    return true;
  }

  async function startBatchParse({ scope = "collection", collectionID = null, libraryID = 1, scopeLabel = "" } = {}) {
    clearBatchParseAutoHideTimer();
    state.pendingBatchParsePrompt = null;
    if (state.agentPanels) {
      for (const ps of state.agentPanels.values()) ps.pendingBatchParsePrompt = null;
    }
    pushAgentPanelUpdate(null, null, { batchParsePrompt: null });

    if (state.batchParseJob && state.batchParseJob.running) {
      stopBatchParse();
    }

    const prefs = Prefs.getAll();
    const mode = prefs.pdfParser || "mineru";
    const isCloudMinerU = mode === "mineru" && Boolean(String(prefs.mineruApiToken || "").trim());

    const targets = await collectPdfTargetsForScope({ scope, collectionID, libraryID });
    const queue = [];
    for (const t of targets) {
      if (!(await isItemParseCached(t.parent, prefs))) {
        queue.push(t);
      }
    }

    if (queue.length === 0) {
      notify("Agent-Zotero", "所选范围均已解析缓存，无需重复解析");
      return { total: 0, done: 0, succeeded: 0, failed: 0 };
    }

    const controller =
      typeof global.AbortController === "function"
        ? new global.AbortController()
        : { signal: null, abort() {} };

    const job = {
      running: true,
      aborted: false,
      finished: false,
      scope,
      scopeLabel: scopeLabel || (scope === "collection" ? "本分类" : "全库"),
      total: queue.length,
      done: 0,
      succeeded: 0,
      failed: 0,
      currentTitle: "",
      isCloudMinerU,
      controller,
    };
    state.batchParseJob = job;
    pushBatchParseState();

    const CONCURRENCY = 2;
    let cursor = 0;

    const worker = async () => {
      while (!job.aborted) {
        const idx = cursor++;
        if (idx >= queue.length) break;
        const target = queue[idx];
        job.currentTitle = getItemTitle(target.parent);
        pushBatchParseState();

        if (await isItemParseCached(target.parent, prefs)) {
          job.succeeded++;
          job.done++;
          pushBatchParseState();
          continue;
        }

        try {
          await ensureParseJob(target.parent, target.attachment, {
            force: false,
            signal: controller.signal,
          });
          if (job.aborted) break;
          job.succeeded++;
        } catch (e) {
          if (job.aborted || (e && e.name === "AbortError")) break;
          job.failed++;
          try { global.Zotero.logError(e); } catch (_) {}
        }
        job.done++;
        pushBatchParseState();
      }
    };

    const workers = [];
    const count = Math.min(CONCURRENCY, queue.length);
    for (let i = 0; i < count; i++) workers.push(worker());
    await Promise.all(workers);

    if (state.batchParseJob === job) {
      job.running = false;
      job.finished = true;
      job.currentTitle = "";
      pushBatchParseState();
      if (!job.aborted && typeof global.setTimeout === "function") {
        clearBatchParseAutoHideTimer();
        state.batchParseClearTimer = global.setTimeout(() => {
          state.batchParseClearTimer = null;
          if (state.batchParseJob === job && !job.running) {
            state.batchParseJob = null;
            pushAgentPanelUpdate(null, null, { batchParse: null });
          }
        }, 5000);
      }
    }

    if (!job.aborted) {
      notify(
        "Agent-Zotero",
        job.failed
          ? `批量解析完成：成功 ${job.succeeded}/${job.total}，失败 ${job.failed}`
          : `批量解析完成：共 ${job.succeeded} 篇`,
      );
    }
    return getBatchParseSnapshot();
  }

  async function maybePromptBatchParseOnLibraryOpen(win, targetCtx) {
    const ps = getPanelState(win, false);
    if (state.batchParseJob && state.batchParseJob.running) {
      pushBatchParseState();
      return;
    }
    const summary = await scanUnparsedPdfTargets(win, targetCtx);
    const activeTarget = (ps && ps.activeItem) || targetCtx || null;
    if (summary && (summary.collectionPending > 0 || summary.libraryPending > 0)) {
      if (ps) ps.pendingBatchParsePrompt = summary;
      state.pendingBatchParsePrompt = summary;
      pushAgentPanelUpdate(
        activeTarget,
        null,
        {
          batchParsePrompt: summary,
          batchParse: getBatchParseSnapshot(),
        },
        win,
      );
    } else {
      if (ps) ps.pendingBatchParsePrompt = null;
      state.pendingBatchParsePrompt = null;
      pushAgentPanelUpdate(
        activeTarget,
        null,
        {
          batchParsePrompt: null,
          batchParse: getBatchParseSnapshot(),
        },
        win,
      );
    }
  }

  function getZoteroDarkThemePref() {
    try {
      return String(global.Zotero.Prefs.get("extensions.zotero.reader.darkTheme", true) || "");
    } catch (e) {
      return "";
    }
  }

  function isZoteroDarkMode(win) {
    try {
      const cs = String(global.Zotero.Prefs.get("extensions.zotero.colorScheme", true) || "")
        .trim()
        .toLowerCase();
      if (cs === "light") return false;
      if (cs === "dark") return true;
    } catch (e) {}
    try {
      const w =
        win ||
        state.activeAgentWin ||
        (global.Zotero.getMainWindow && global.Zotero.getMainWindow());
      if (w && typeof w.matchMedia === "function") {
        return Boolean(w.matchMedia("(prefers-color-scheme: dark)").matches);
      }
      if (w && w.document && typeof w.getComputedStyle === "function") {
        const probe = w.document.body || w.document.documentElement;
        if (probe) {
          const bg = w.getComputedStyle(probe).backgroundColor || "";
          const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
          if (m && (m[4] === undefined || Number(m[4]) > 0.2)) {
            const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
            return lum < 128;
          }
        }
      }
    } catch (e) {}
    return false;
  }

  function resolveReadingTheme(win) {
    return isZoteroDarkMode(win) ? "black" : "light";
  }

  function broadcastThemeChange(win) {
    try {
      const theme = resolveReadingTheme(win);
      const wins = getAllManagedWindows();
      for (const w of wins) {
        const panel = w && w.document && w.document.getElementById("az-agent-panel");
        if (panel && panel.style) panel.style.background = getThemeSurfaceBg(resolveReadingTheme(w));
        pushAgentPanelUpdate(null, null, { theme: resolveReadingTheme(w) }, w);
      }
      if (!wins.length) {
        pushAgentPanelUpdate(state.activeAgentItem, null, { theme });
      }
      for (const k of state.openTabs.keys()) {
        emitToTab(k, "theme-changed", { theme });
      }
      insertToolbarButtonsIntoExistingReaders();
    } catch (e) {}
  }

  function getURI(kind, relPath) {
    // Prefer direct rootURI (same pattern as Zotero-Agent); works even if chrome:// registration fails
    if (state.rootURI) {
      return `${state.rootURI}${kind}/${relPath}`;
    }
    if (kind === "content") return `chrome://agent-zotero/content/${relPath}`;
    if (kind === "prefs") return `chrome://agent-zotero-prefs/content/${relPath}`;
    if (kind === "icons") return `chrome://agent-zotero-icons/content/${relPath}`;
    return `${kind}/${relPath}`;
  }

  function makeVirtualScopeContext({ kind = "library", collection = null, libraryID = 1, name = "" } = {}) {
    if (kind === "collection" && collection) {
      const colName = String(collection.name || name || "当前分类").trim() || "当前分类";
      return {
        isVirtualScope: true,
        scopeKind: "collection",
        key: `col_${collection.key || collection.id || "col"}`,
        collectionKey: collection.key || "",
        collectionID: collection.id,
        collectionName: colName,
        libraryID: collection.libraryID ?? libraryID ?? 1,
        title: `分类：${colName}`,
      };
    }
    const libID = libraryID ?? 1;
    const libName = String(name || "我的文库").trim() || "我的文库";
    return {
      isVirtualScope: true,
      scopeKind: "library",
      key: `lib_${libID}`,
      libraryID: libID,
      title: `文库：${libName}`,
    };
  }

  function getSelectedCollectionOrLibraryContext(win, libraryView = null) {
    try {
      const pane =
        (win && win.ZoteroPane) ||
        (global.Zotero.getActiveZoteroPane && global.Zotero.getActiveZoteroPane());
      const lv = libraryView || (pane && pane.libraryView) || null;
      const cv = (lv && lv.collectionsView) || (pane && pane.collectionsView) || null;
      if (cv) {
        if (typeof cv.getSelectedCollections === "function") {
          const cols = cv.getSelectedCollections();
          if (Array.isArray(cols) && cols.length === 1 && cols[0]) {
            return makeVirtualScopeContext({ kind: "collection", collection: cols[0] });
          }
          if (Array.isArray(cols) && cols.length > 1) {
            const focused = cv.selectedTreeRow;
            if (focused && typeof focused.isCollection === "function" && focused.isCollection() && focused.ref) {
              return makeVirtualScopeContext({ kind: "collection", collection: focused.ref });
            }
            if (cols[0]) {
              return makeVirtualScopeContext({ kind: "collection", collection: cols[0] });
            }
          }
        }
        if (typeof cv.getSelectedLibraryIDs === "function") {
          const libIDs = cv.getSelectedLibraryIDs();
          if (Array.isArray(libIDs) && libIDs.length > 0 && libIDs[0]) {
            const libID = libIDs[0];
            let libName = "我的文库";
            try {
              const lib = global.Zotero.Libraries && global.Zotero.Libraries.get && global.Zotero.Libraries.get(libID);
              if (lib && lib.name) libName = lib.name;
            } catch (e) {}
            return makeVirtualScopeContext({ kind: "library", libraryID: libID, name: libName });
          }
        }
      }
      if (pane && typeof pane.getSelectedCollection === "function") {
        try {
          const col = pane.getSelectedCollection();
          if (col) return makeVirtualScopeContext({ kind: "collection", collection: col });
        } catch (e) {}
      }
      let libID = 1;
      if (pane && typeof pane.getSelectedLibraryID === "function") {
        try {
          libID = pane.getSelectedLibraryID() || 1;
        } catch (e) {}
      }
      let libName = "我的文库";
      try {
        const lib = global.Zotero.Libraries && global.Zotero.Libraries.get && global.Zotero.Libraries.get(libID);
        if (lib && lib.name) libName = lib.name;
      } catch (e) {}
      return makeVirtualScopeContext({ kind: "library", libraryID: libID, name: libName });
    } catch (e) {
      return makeVirtualScopeContext({ kind: "library", libraryID: 1, name: "我的文库" });
    }
  }

  function resolveRegularAndAttachment(item) {
    if (!item) return { parent: null, attachment: null };
    if (item.isVirtualScope) return { parent: item, attachment: null };
    if (item.isAttachment && item.isAttachment()) {
      let parent = null;
      if (item.parentItemID) {
        try {
          parent = global.Zotero.Items.get(item.parentItemID);
        } catch (e) {}
      }
      return { parent: parent || item, attachment: item };
    }
    if (item.isRegularItem && item.isRegularItem()) {
      let best = null;
      try {
        const attIDs = item.getAttachments ? item.getAttachments() : [];
        for (const id of attIDs) {
          const att = global.Zotero.Items.get(id);
          if (!att || !att.isAttachment()) continue;
          const ct = att.attachmentContentType || "";
          if (ct === "application/pdf" || /\.pdf$/i.test(att.attachmentFilename || "")) {
            best = att;
            break;
          }
          if (!best && att.isFileAttachment && att.isFileAttachment()) {
            best = att;
          }
        }
      } catch (e) {}
      return { parent: item, attachment: best };
    }
    return { parent: item, attachment: null };
  }

  function getItemTitle(item) {
    if (!item) return "未命名文献";
    if (item.isVirtualScope) return item.title || item.collectionName || "我的文库";
    try {
      return item.getField("title") || item.getDisplayTitle() || "未命名文献";
    } catch (e) {
      return "未命名文献";
    }
  }

  function getItemMetaSummary(item, lang) {
    if (!item || item.isVirtualScope) return "";
    const labels = getPromptLabels(lang);
    const parts = [];
    try {
      const title = getItemTitle(item);
      parts.push(`${labels.title}: ${title}`);
      const creators = item.getCreators ? item.getCreators() : [];
      if (creators.length) {
        const names = creators
          .slice(0, 6)
          .map((c) => [c.lastName, c.firstName].filter(Boolean).join(", ") || c.name || "")
          .filter(Boolean);
        if (names.length) parts.push(`${labels.authors}: ${names.join("; ")}`);
      }
      const date = item.getField ? item.getField("date") : "";
      if (date) parts.push(`${labels.year}: ${date}`);
      const pub = item.getField ? item.getField("publicationTitle") : "";
      if (pub) parts.push(`${labels.publication}: ${pub}`);
      const abs = item.getField ? item.getField("abstractNote") : "";
      if (abs) parts.push(`${labels.abstract}: ${abs.slice(0, 1200)}`);
    } catch (e) {}
    return parts.join("\n");
  }

  function buildPaperContext(item, doc, prefs, focusText = "", focusPage = null, focusBlockId = "") {
    if (!item || item.isVirtualScope) return "";
    const lang = getEffectivePromptLang(prefs && prefs.targetLang);
    const labels = getPromptLabels(lang);
    const sections = [];
    const meta = getItemMetaSummary(item, lang);
    if (meta) sections.push(`${labels.metaHeader}\n${meta}`);

    if (focusText) {
      const loc = focusBlockId ? ` [${focusBlockId}]` : "";
      const closeBracket = labels.focusHeader.startsWith("[") ? "]" : "】";
      sections.push(`${labels.focusHeader}${loc}${closeBracket}\n${focusText.trim()}`);
    }

    if (prefs.includeFulltextContext !== false && doc && Array.isArray(doc.blocks) && doc.blocks.length) {
      const rawMax = Number(prefs.maxContextChars);
      // 0 (default) = unlimited full-text context
      const unlimited = !Number.isFinite(rawMax) || rawMax <= 0;
      let buf = "";
      for (const b of doc.blocks) {
        if (b.type === "figure") continue;
        const line = `[${b.id}] ${b.text}\n`;
        if (!unlimited && buf.length + line.length > rawMax) break;
        buf += line;
      }
      if (buf.trim()) {
        sections.push(`${unlimited ? labels.fulltextHeader : labels.excerptHeader}\n${buf.trim()}`);
      }
    }
    return sections.join("\n\n");
  }

  function extractQueryKeywords(text) {
    const src = String(text || "").toLowerCase();
    const tokens = new Set();
    for (const m of src.matchAll(/[a-z][a-z0-9_-]{2,}/g)) {
      if (!["the", "and", "for", "with", "that", "this", "from", "are", "was", "have", "what", "how", "why"].includes(m[0])) {
        tokens.add(m[0]);
      }
    }
    for (const m of src.matchAll(/[\u4e00-\u9fff]{2,}/g)) {
      const seg = m[0];
      if (seg.length <= 4) tokens.add(seg);
      else {
        for (let i = 0; i <= seg.length - 2; i += 2) {
          tokens.add(seg.slice(i, i + 2));
        }
      }
    }
    return Array.from(tokens);
  }

  function getItemTagsSafe(item) {
    try {
      return (item.getTags ? item.getTags() : []).map((t) => t.tag || t).filter(Boolean);
    } catch (e) {
      return [];
    }
  }

  function formatCompactItemLine(it) {
    const title = getItemTitle(it);
    let authors = "";
    let year = "";
    try {
      const creators = it.getCreators ? it.getCreators() : [];
      authors = creators
        .slice(0, 2)
        .map((c) => c.lastName || c.name || "")
        .filter(Boolean)
        .join(", ");
      year = String(it.getField ? it.getField("date") : "").slice(0, 4);
    } catch (e) {}
    const tags = getItemTagsSafe(it).slice(0, 5).join(", ");
    return `- ${title}${authors || year ? ` (${[authors, year].filter(Boolean).join(", ")})` : ""} [key:${it.key || ""}]${tags ? ` · 标签:${tags}` : ""}`;
  }

  async function resolveZoteroAgentMcpInfo() {
    const status = getZoteroAgentStatus();
    if (!status.installed || !status.enabled) return null;
    try {
      const mcp = global.Zotero.AgentMCP;
      const baseUrl =
        mcp && typeof mcp.baseUrl === "function"
          ? mcp.baseUrl()
          : "http://127.0.0.1:23119/zotero-agent-mcp";
      let bridgePath = mcp && typeof mcp.bridgePath === "function" ? mcp.bridgePath() : "";
      if (!bridgePath && global.Zotero.DataDirectory?.dir && global.PathUtils?.join) {
        bridgePath = global.PathUtils.join(
          global.Zotero.DataDirectory.dir,
          "zotero-agent-mcp",
          "zotero-agent-mcp.mjs",
        );
      }
      if (!bridgePath || !global.IOUtils?.exists || !(await global.IOUtils.exists(bridgePath))) {
        return null;
      }
      let nodePath = "";
      if (mcp && typeof mcp.nodePath === "function") {
        try { nodePath = await mcp.nodePath(); } catch (e) {}
      }
      if (!nodePath) {
        nodePath = (await Runner.resolveExecutable("node")) || "node";
      }
      return { baseUrl, bridgePath, nodePath, version: status.version };
    } catch (e) {
      return null;
    }
  }

  function normalizeMcpAccessMode(val) {
    const s = String(val || "").trim().toLowerCase();
    if (s === "core" || s === "full") return s;
    return "readonly";
  }

  async function ensureMcpConfig(accessMode = "readonly") {
    const mode = normalizeMcpAccessMode(accessMode);
    const info = await resolveZoteroAgentMcpInfo();
    if (!info) return "";
    try {
      const tmpDir = global.PathUtils.join(Cache.getRootDir(), "_tmp");
      await Cache.ensureDir(tmpDir);
      const cfgPath = global.PathUtils.join(tmpDir, `zotero-agent-${mode}.mcp.json`);
      const cfg = {
        mcpServers: {
          "zotero-agent": {
            type: "stdio",
            command: info.nodePath,
            args: [info.bridgePath, `--tools=${mode}`],
            env: { ZOTERO_AGENT_URL: info.baseUrl },
          },
        },
      };
      await global.IOUtils.writeUTF8(cfgPath, JSON.stringify(cfg, null, 2));
      return cfgPath;
    } catch (e) {
      return "";
    }
  }

  function ensureReadonlyMcpConfig() {
    return ensureMcpConfig("readonly");
  }

  function buildMcpLibraryDirective(parentItem, scope = "collection", langOverride, accessMode = "readonly") {
    const mode = normalizeMcpAccessMode(accessMode);
    const isWritable = mode === "core" || mode === "full";
    const isFull = mode === "full";
    const isVirtual = Boolean(parentItem && parentItem.isVirtualScope);
    const title = getItemTitle(parentItem);
    const libID = parentItem.libraryID ?? 1;
    const itemKey = isVirtual ? "" : parentItem.key || "";
    const lang = getEffectivePromptLang(langOverride);
    const langKey =
      typeof Constants.normalizeTargetLangKey === "function" ? Constants.normalizeTargetLangKey(lang) : "zh";
    const isTrad =
      langKey === "zh" &&
      typeof Constants.isTargetTraditionalChinese === "function" &&
      Constants.isTargetTraditionalChinese(lang);

    const colLines = [];
    if (scope === "collection") {
      if (isVirtual && parentItem.collectionKey) {
        let count = "";
        try {
          const col =
            parentItem.collectionID != null && global.Zotero.Collections?.get
              ? global.Zotero.Collections.get(parentItem.collectionID)
              : null;
          if (col && col.getChildItems) {
            const n = col.getChildItems().filter((it) => it && it.isRegularItem && it.isRegularItem()).length;
            count = langKey === "zh" ? `，约 ${n} 篇` : langKey === "ja" ? `（約 ${n} 件）` : `, ~${n} items`;
          }
        } catch (e) {}
        colLines.push(`- "${parentItem.collectionName || ""}" (collection: "${parentItem.collectionKey}"${count})`);
      } else {
        const colIDs = parentItem.getCollections ? parentItem.getCollections() : [];
        for (const cid of colIDs) {
          const col = global.Zotero.Collections?.get ? global.Zotero.Collections.get(cid) : null;
          if (!col) continue;
          let count = "";
          try {
            const ch = col.getChildItems ? col.getChildItems() : [];
            const n = ch.filter((it) => it && it.isRegularItem && it.isRegularItem()).length;
            count = langKey === "zh" ? `，约 ${n} 篇` : langKey === "ja" ? `（約 ${n} 件）` : `, ~${n} items`;
          } catch (e) {}
          colLines.push(`- "${col.name || ""}" (collection: "${col.key || cid}"${count})`);
        }
      }
    }
    const ctxLineZh = isVirtual ? `当前上下文：${title}（libraryID: ${libID}）` : `当前论文：《${title}》（itemKey: ${itemKey}，libraryID: ${libID}）`;
    const ctxLineTw = isVirtual ? `當前上下文：${title}（libraryID: ${libID}）` : `當前論文：《${title}》（itemKey: ${itemKey}，libraryID: ${libID}）`;
    const ctxLineJa = isVirtual ? `現在のコンテキスト：${title}（libraryID: ${libID}）` : `現在の論文：「${title}」（itemKey: ${itemKey}, libraryID: ${libID}）`;
    const ctxLineEn = isVirtual ? `Current context: "${title}" (libraryID: ${libID})` : `Current paper: "${title}" (itemKey: ${itemKey}, libraryID: ${libID})`;

    if (langKey === "ja") {
      const modeLabel = isFull ? "完全読み書き" : isWritable ? "書き込み可（削除不可）" : "読み取り専用";
      const header =
        scope === "item"
          ? `【Zotero MCP モード：${modeLabel}】`
          : scope === "collection"
          ? `【横断検索範囲：このコレクション（zotero-agent MCP ${modeLabel}）】`
          : `【横断検索範囲：ライブラリ全体（zotero-agent MCP ${modeLabel}）】`;
      const writeRule = isFull
        ? "書き込み権限：全 11 ツール利用可（zotero_add_item / zotero_update_item / zotero_manage_collection / zotero_saved_search / zotero_delete）。削除は既定でゴミ箱（permanent=false）を使い、書き込み後は skippedFields を確認してください。"
        : isWritable
        ? "書き込み権限：zotero_add_item / zotero_update_item でアイテム追加・メタデータ/タグ/ノート/コレクション更新が可能です（削除不可）。書き込み後は skippedFields を確認してください。"
        : "書き込み・変更・削除ツールは呼び出さないでください。";
      return [
        header,
        ctxLineJa,
        scope === "collection"
          ? (colLines.length ? `所属コレクション：\n${colLines.join("\n")}` : "所属コレクション：未分類（zotero_collections で確認可能）。")
          : "",
        scope === "item" ? "" : "他の文献の内容は既知と仮定せず、必要に応じて zotero-agent MCP ツールを呼び出してください：",
        scope === "collection"
          ? "1. 検索：zotero_search（scope=\"collection\", collection=\"<key>\", compact=true）"
          : scope === "library"
          ? "1. 検索：zotero_search（scope=\"search\", query=\"<キーワード>\", compact=true；必要に応じて zotero_collections）"
          : "",
        scope === "item" ? "" : "2. 詳細：zotero_get_item（key と include=[\"children\",\"annotations\"]）",
        scope === "item" ? "" : "3. 全文：最も関連性の高い 2〜5 本のみ zotero_get_fulltext（max_chars=12000 程度）",
        "4. 引用書式：現在の論文は [bXXXX]、他文献は [item:8桁KEY] を文末に付記してください。著者名や文献名を明記してから付記し、[bXXXX] / [item:KEY] を主語・目的語・代名詞に使わないでください。",
        scope === "item"
          ? ""
          : "5. 呼び出し条件：比較・統合・文献レビュー・横断検索を求められた場合のみ MCP ツールを呼び出してください。選択された一文の解説や翻訳などには他文献の検索や対話セクションを追加しないでください。",
        writeRule,
      ].filter(Boolean).join("\n");
    }

    if (langKey !== "zh") {
      const modeLabel = isFull
        ? "full read/write"
        : isWritable
        ? "writable (add/update, no delete)"
        : "read-only";
      const scopeLabel =
        scope === "item" ? "Current Paper" : scope === "collection" ? "Current Collection" : "Entire Library";
      const writeRule = isFull
        ? "Write access: all 11 zotero-agent MCP tools enabled (including zotero_add_item, zotero_update_item, zotero_manage_collection, zotero_saved_search, zotero_delete). Default deletes to trash (permanent=false) and always inspect skippedFields after writes."
        : isWritable
        ? "Write access: zotero_add_item and zotero_update_item are enabled to add items or update metadata/tags/notes/collections (no delete tools). Always inspect skippedFields after writes."
        : "Never invoke write/modify/delete tools.";
      return [
        `[Cross-Paper Scope: ${scopeLabel} (${modeLabel} zotero-agent MCP)]`,
        ctxLineEn,
        scope === "collection"
          ? (colLines.length ? `Collections:\n${colLines.join("\n")}` : "Collections: not assigned yet; check with zotero_collections if needed.")
          : "",
        scope === "item" ? "" : "Do not assume you have seen other papers; query on demand with zotero-agent MCP tools:",
        scope === "collection"
          ? "1. Search: zotero_search (scope=\"collection\", collection=\"<key>\", compact=true)"
          : scope === "library"
          ? "1. Search: zotero_search (scope=\"search\", query=\"<keywords>\", compact=true; optionally zotero_collections)"
          : "",
        scope === "item" ? "" : "2. Details: zotero_get_item (key, include=[\"children\",\"annotations\"])",
        scope === "item" ? "" : "3. Full text: zotero_get_fulltext for only the 2–5 most relevant papers (e.g. max_chars=12000)",
        "4. Citations: attach [bXXXX] for passages in the current paper and [item:8-char-KEY] for other papers strictly at sentence end. Always write the author/year or paper title first—NEVER use [bXXXX] or [item:KEY] as a subject, object, or pronoun.",
        scope === "item"
          ? ""
          : "5. Restraint: ONLY query other papers or add a cross-paper dialogue section when the user's question asks for comparison, synthesis, literature review, or library lookup. For explaining, paraphrasing, or translating a selected sentence/passage, answer directly from the current paper.",
        `${writeRule}${langKey !== "en" ? ` Respond strictly in ${lang}.` : ""}`,
      ].filter(Boolean).join("\n");
    }

    if (isTrad) {
      const modeLabel = isFull ? "完全讀寫" : isWritable ? "可寫（不含刪除）" : "唯讀";
      const writeRule = isFull
        ? "寫入權限：已開啟全部 11 個 zotero-agent MCP 工具（含 zotero_add_item、zotero_update_item、zotero_manage_collection、zotero_saved_search、zotero_delete）。刪除預設進回收桶（permanent=false），寫入後請檢查 skippedFields。"
        : isWritable
        ? "寫入權限：已開啟可寫模式（zotero_add_item、zotero_update_item，可新增條目並更新欄位/標籤/筆記/分類，不含刪除工具）。寫入後請檢查 skippedFields。"
        : "禁止呼叫任何寫入、修改或刪除工具。";
      if (scope === "item") {
        return [`【當前模式：zotero-agent MCP ${modeLabel}】`, ctxLineTw, writeRule].join("\n");
      }
      if (scope === "collection") {
        return [
          `【跨文獻檢索範圍：本分類（透過 zotero-agent MCP ${modeLabel}按需回呼）】`,
          ctxLineTw,
          colLines.length
            ? `所屬分類：\n${colLines.join("\n")}`
            : "所屬分類：當前條目暫未歸入具體分類，可先用 zotero_collections 確認。",
          "請直接呼叫 zotero-agent MCP 工具按需查詢：",
          "1. 列表/檢索：zotero_search（優先傳 scope=\"collection\", collection=\"<分類key>\", compact=true）",
          "2. 讀詳情/批註：zotero_get_item（傳 key 與 include=[\"children\",\"annotations\"]）",
          "3. 讀全文：僅對最相關的 2–5 篇呼叫 zotero_get_fulltext（max_chars 如 12000）",
          "4. 引用方式：先完整寫出作者/文獻名或段落指稱，再在句末附 [bXXXX] 或 [item:8位KEY]（例如 [item:ABCD1234]）；嚴禁用 [bXXXX]/[item:KEY] 充當主語、賓語或代詞。",
          "5. 觸發邊界：僅在使用者明確要求跨文獻比較、綜述或檢索庫內其他文獻時才呼叫 MCP；若只是解釋、轉述或翻譯某段選中原話，請直接基於當前論文回答，不要硬塞跨文獻對話。",
          writeRule,
        ].join("\n");
      }
      return [
        `【跨文獻檢索範圍：全庫（透過 zotero-agent MCP ${modeLabel}按需回呼）】`,
        ctxLineTw,
        "請直接呼叫 zotero-agent MCP 工具按需查詢：",
        "1. 檢索：zotero_search（傳 scope=\"search\", query=\"<關鍵詞>\", compact=true；可輔以 zotero_collections）",
        "2. 讀詳情/批註：zotero_get_item（傳 key 與 include=[\"children\",\"annotations\"]）",
        "3. 讀全文：僅對最相關的 2–5 篇呼叫 zotero_get_fulltext（max_chars 如 12000）",
        "4. 引用方式：先完整寫出作者/文獻名或段落指稱，再在句末附 [bXXXX] 或 [item:8位KEY]（例如 [item:ABCD1234]）；嚴禁用 [bXXXX]/[item:KEY] 充當主語、賓語或代詞。",
        "5. 觸發邊界：僅在使用者明確要求跨文獻比較、綜述或檢索庫內其他文獻時才呼叫 MCP；若只是解釋、轉述或翻譯某段選中原話，請直接基於當前論文回答，不要硬塞跨文獻對話。",
        writeRule,
      ].join("\n");
    }

    const modeLabel = isFull ? "完全读写" : isWritable ? "可写（不含删除）" : "只读";
    const writeRule = isFull
      ? "写入权限：已开启完全模式（全部 11 个 zotero-agent MCP 工具，含 zotero_add_item、zotero_update_item、zotero_manage_collection、zotero_saved_search、zotero_delete）。仅在用户明确要求时写入或修改；删除默认进回收站（permanent=false），写入后请检查 skippedFields。"
      : isWritable
      ? "写入权限：已开启可写模式（zotero_add_item、zotero_update_item，可新增条目并补全/更新标题、作者、条目类型、期刊、年份、卷期、页码、标签、笔记与分类归属，不含删除工具）。仅在用户要求时执行修改，写入后请检查 skippedFields。"
      : "禁止调用任何写入、修改或删除工具。";
    if (scope === "item") {
      return [`【当前模式：zotero-agent MCP ${modeLabel}】`, ctxLineZh, writeRule].join("\n");
    }
    if (scope === "collection") {
      return [
        `【跨文献检索范围：本分类（通过 zotero-agent MCP ${modeLabel}按需回调）】`,
        ctxLineZh,
        colLines.length
          ? `所属分类：\n${colLines.join("\n")}`
          : "所属分类：当前条目暂未归入具体分类，可先用 zotero_collections 确认。",
        "不要假设你已看到本分类其他文献的内容；请直接调用 zotero-agent MCP 工具按需查询：",
        "1. 列表/检索：zotero_search（优先传 scope=\"collection\", collection=\"<分类key>\", compact=true；也可按关键词 query 检索）；",
        "2. 读详情/批注：zotero_get_item（传 key 和 include=[\"children\",\"annotations\"]）；",
        "3. 读全文：仅对最相关的 2–5 篇调用 zotero_get_fulltext（传 key 与合理 max_chars，如 12000）。",
        "4. 引用方式：先完整写出作者/文献名或具体指称，再在句末直接附 [bXXXX]（本文段落）或 [item:8位KEY]（其他文献，例如 [item:ABCD1234]）；严禁用 [bXXXX]/[item:KEY] 充当主语、宾语或代词。",
        "5. 触发边界：仅在用户明确要求跨文献比较、综述或检索库内其他文献时才调用 MCP；若只是解释、转述或翻译某段选中原话，请直接基于当前论文回答，不要检索其他文献或硬塞“与库内文献的对话”小节。",
        `回答时排除当前论文自身，按共同论断/分歧/张力/方法互补综合对话；${writeRule}`,
      ].join("\n");
    }

    return [
      `【跨文献检索范围：全库（通过 zotero-agent MCP ${modeLabel}按需回调）】`,
      ctxLineZh,
      "不要假设你已看到全库其他文献的内容；请直接调用 zotero-agent MCP 工具按需查询：",
      "1. 检索：zotero_search（传 scope=\"search\", query=\"<关键词>\", compact=true；可辅以 zotero_collections 浏览分类树）；",
      "2. 读详情/批注：zotero_get_item（传 key 和 include=[\"children\",\"annotations\"]）；",
      "3. 读全文：仅对最相关的 2–5 篇调用 zotero_get_fulltext（传 key 与合理 max_chars，如 12000）。",
      "4. 引用方式：先完整写出作者/文献名或具体指称，再在句末直接附 [bXXXX]（本文段落）或 [item:8位KEY]（其他文献，例如 [item:ABCD1234]）；严禁用 [bXXXX]/[item:KEY] 充当主语、宾语或代词。",
      "5. 触发边界：仅在用户明确要求跨文献比较、综述或检索库内其他文献时才调用 MCP；若只是解释、转述或翻译某段选中原话，请直接基于当前论文回答，不要检索其他文献或硬塞“与库内文献的对话”小节。",
      `回答时排除当前论文自身，按共同论断/分歧/张力/方法互补综合对话；${writeRule}`,
    ].join("\n");
  }

  async function buildLibraryContext(parentItem, question = "", scope = "item", langOverride, accessMode = "readonly") {
    if (!parentItem) return "";
    const mode = normalizeMcpAccessMode(accessMode);
    if (scope !== "collection" && scope !== "library") {
      if (mode === "readonly") return "";
      const zamStatus = getZoteroAgentStatus();
      if (zamStatus.installed && zamStatus.enabled) {
        return buildMcpLibraryDirective(parentItem, "item", langOverride, mode);
      }
      return "";
    }
    if (!global.Zotero?.Items) return "";

    // Primary path: lightweight zotero-agent MCP callback directive (never blows up prompt length!)
    const zamStatus = getZoteroAgentStatus();
    if (zamStatus.installed && zamStatus.enabled) {
      return buildMcpLibraryDirective(parentItem, scope, langOverride, mode);
    }

    // Fallback when Zotero-Agent MCP is not installed/enabled: strictly bounded metadata-only index
    const MAX_FALLBACK_CHARS = 10000;
    try {
      const libID = parentItem.libraryID;
      let candidates = [];
      let scopeLabel = "";

      if (scope === "collection") {
        const colIDs = parentItem.getCollections ? parentItem.getCollections() : [];
        if (!colIDs.length) return "";
        const colNames = [];
        const seen = new Set([parentItem.id]);
        for (const cid of colIDs) {
          const col = global.Zotero.Collections?.get ? global.Zotero.Collections.get(cid) : null;
          if (!col) continue;
          if (col.name) colNames.push(col.name);
          const children = col.getChildItems ? col.getChildItems() : [];
          for (const it of children) {
            if (!it || seen.has(it.id) || (it.isRegularItem && !it.isRegularItem())) continue;
            seen.add(it.id);
            candidates.push(it);
          }
        }
        scopeLabel = `同分类精简元数据（${colNames.join(" / ") || "当前分类"}，共 ${candidates.length} 篇）`;
      } else {
        const allItems = global.Zotero.Items.getAll
          ? await global.Zotero.Items.getAll(libID, false, false)
          : [];
        candidates = (allItems || []).filter(
          (it) => it && it.id !== parentItem.id && it.isRegularItem && it.isRegularItem() && !it.deleted,
        );
        scopeLabel = `全库相关精简元数据（库内共 ${candidates.length + 1} 篇）`;
      }

      if (!candidates.length) return "";

      const keywords = extractQueryKeywords(`${question} ${getItemTitle(parentItem)} ${getItemTagsSafe(parentItem).join(" ")}`);
      const myCols = new Set(parentItem.getCollections ? parentItem.getCollections() : []);

      const scored = candidates.map((it) => {
        let score = 0;
        let hay = "";
        try {
          const creators = (it.getCreators ? it.getCreators() : [])
            .map((c) => `${c.lastName || ""} ${c.firstName || ""} ${c.name || ""}`)
            .join(" ");
          hay = `${getItemTitle(it)} ${creators} ${it.getField("abstractNote") || ""} ${getItemTagsSafe(it).join(" ")}`.toLowerCase();
        } catch (e) {}
        for (const kw of keywords) {
          if (hay.includes(kw)) score += kw.length >= 4 ? 3 : 1;
        }
        if (it.getCollections && myCols.size) {
          for (const cid of it.getCollections()) {
            if (myCols.has(cid)) {
              score += 2;
              break;
            }
          }
        }
        return { it, score };
      });
      scored.sort((a, b) => b.score - a.score);

      const lang = getEffectivePromptLang(langOverride);
      const langKey =
        typeof Constants.normalizeTargetLangKey === "function" ? Constants.normalizeTargetLangKey(lang) : "zh";
      const header =
        langKey === "zh"
          ? `【${scopeLabel} · zotero-agent MCP 未启用，仅附带受限题录（不含全文/长笔记）；仅在用户要求跨文献比较时引用】`
          : `[Library Metadata Index (MCP disabled; metadata only, no full text — only cite when the user asks for cross-paper comparison)]`;
      const lines = [header];
      let used = header.length;
      let included = 0;
      for (const { it } of scored) {
        const line = formatCompactItemLine(it);
        if (used + line.length + 1 > MAX_FALLBACK_CHARS) break;
        lines.push(line);
        used += line.length + 1;
        included++;
      }
      if (included < scored.length) {
        lines.push(`…（已截断，其余 ${scored.length - included} 篇未列出；建议启用 Zotero-Agent 插件以通过 MCP 按需检索）`);
      }
      return lines.join("\n");
    } catch (e) {
      return "";
    }
  }

  function getZoteroAgentStatus() {
    try {
      const mcp = global.Zotero && global.Zotero.AgentMCP;
      if (!mcp) return { installed: false, enabled: false, version: "" };
      const en = global.Zotero.Prefs.get("zotero-agent-mcp.enabled", true);
      return {
        installed: true,
        enabled: en !== false,
        version: String(mcp.version || ""),
      };
    } catch (e) {
      return { installed: false, enabled: false, version: "" };
    }
  }

  function isServiceEnabled() {
    return Prefs.get("enabled") !== false;
  }

  function setServiceEnabled(flag) {
    const enabled = Boolean(flag);
    Prefs.set("enabled", enabled);
    if (!enabled) {
      for (const key of Array.from(state.activeRuns.keys())) abortRun(key);
      for (const grp of state.injectedToolbarGroups) {
        try { grp.remove(); } catch (e) {}
      }
      state.injectedToolbarGroups.clear();
      try {
        for (const w of getAllManagedWindows()) {
          if (w && w.document) {
            if (typeof w.document.querySelectorAll === "function") {
              w.document.querySelectorAll(".az-lib-companion-btn").forEach((el) => {
                try { el.remove(); } catch (e) {}
              });
            }
            removeElementById(w.document, "az-library-companion-btn");
          }
          try { closeAgentPanel(w); } catch (e) {}
        }
      } catch (e) {}
    } else {
      insertToolbarButtonsIntoExistingReaders();
      try {
        for (const w of getAllManagedWindows()) {
          const lvs = w && w.ZoteroPane && Array.isArray(w.ZoteroPane.libraryViews) ? w.ZoteroPane.libraryViews : null;
          if (lvs && lvs.length) {
            for (const lv of lvs) attachLibraryToolbarButton(w, lv);
          } else {
            attachLibraryToolbarButton(w);
          }
        }
      } catch (e) {}
    }
    return enabled;
  }

  function abortRun(key) {
    const ctrl = state.activeRuns.get(key);
    if (ctrl) {
      try {
        ctrl.abort();
      } catch (e) {}
      state.activeRuns.delete(key);
    }
  }

  function makeSessionId() {
    return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function nextSessionTitle(sessions = []) {
    const used = new Set();
    for (const s of sessions || []) {
      const m = /^对话\s+(\d+)$/.exec(String((s && s.title) || "").trim());
      if (m) used.add(parseInt(m[1], 10));
    }
    let n = 1;
    while (used.has(n)) n++;
    return `对话 ${n}`;
  }

  function sanitizeSessionTitle(raw, fallback = "对话 1") {
    const firstLine = String(raw || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean) || "";
    let s = firstLine
      .replace(/^#+\s*/, "")
      .replace(/^\d+\s*[.、:：\-\)]\s*/, "")
      .replace(/[*_`~]/g, "")
      .replace(/[。.!！?？:：;；,，]+$/g, "")
      .replace(/^["'“”‘’「」『』《》【】\[\(（]+|["'“”‘’「」『』《》【】\]\)）]+$/g, "")
      .replace(/[。.!！?？:：;；,，]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!s) return fallback;
    return s.length > 28 ? s.slice(0, 28) : s;
  }

  function deriveSessionTitle(text, fallback = "对话 1") {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return fallback;
    return clean.length > 12 ? clean.slice(0, 12) + "…" : clean;
  }

  async function loadSessions(itemKey) {
    if (state.sessionsMemory.has(itemKey)) return state.sessionsMemory.get(itemKey);
    const saved = await Cache.readJSON(itemKey, "chat-sessions.json", null);
    if (saved && Array.isArray(saved.sessions) && saved.sessions.length) {
      if (!saved.activeId || !saved.sessions.some((s) => s.id === saved.activeId)) {
        saved.activeId = saved.sessions[0].id;
      }
      state.sessionsMemory.set(itemKey, saved);
      return saved;
    }
    const legacy = await Cache.readJSON(itemKey, "chat.json", []);
    const legacyMsgs = Array.isArray(legacy) ? legacy : [];
    const firstUser = legacyMsgs.find((m) => m && m.role === "user" && m.text);
    const firstSession = {
      id: "s1",
      title: firstUser ? deriveSessionTitle(firstUser.text) : "对话 1",
      messages: legacyMsgs,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const data = { activeId: firstSession.id, sessions: [firstSession] };
    state.sessionsMemory.set(itemKey, data);
    return data;
  }

  async function saveSessions(itemKey, data) {
    const trimmed = {
      activeId: data.activeId,
      sessions: (data.sessions || []).slice(0, 12).map((s) => ({
        id: s.id,
        title: s.title || "对话 1",
        customTitle: Boolean(s.customTitle),
        messages: (s.messages || []).slice(-60),
        createdAt: s.createdAt || Date.now(),
        updatedAt: s.updatedAt || Date.now(),
      })),
    };
    state.sessionsMemory.set(itemKey, data);
    try {
      await Cache.writeJSON(itemKey, "chat-sessions.json", trimmed);
    } catch (e) {}
  }

  function buildSessionSummaries(itemKey, data) {
    return (data.sessions || []).map((s) => ({
      id: s.id,
      title: s.title || "对话 1",
      customTitle: Boolean(s.customTitle),
      streaming: state.activeRuns.has(`sb:${itemKey}:${s.id}`),
      msgCount: Array.isArray(s.messages) ? s.messages.length : 0,
    }));
  }

  async function getActiveSessionObj(itemKey) {
    const data = await loadSessions(itemKey);
    let sess = data.sessions.find((s) => s.id === data.activeId);
    if (!sess) {
      sess = {
        id: makeSessionId(),
        title: nextSessionTitle(data.sessions),
        customTitle: false,
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      data.sessions.push(sess);
      data.activeId = sess.id;
    }
    return { data, session: sess };
  }

  async function loadChat(itemKey) {
    const { session } = await getActiveSessionObj(itemKey);
    return session.messages;
  }

  async function saveChat(itemKey, messages, sessionId = "") {
    const data = await loadSessions(itemKey);
    const target = sessionId
      ? data.sessions.find((s) => s.id === sessionId)
      : data.sessions.find((s) => s.id === data.activeId);
    if (target) {
      target.messages = messages;
      target.updatedAt = Date.now();
    }
    await saveSessions(itemKey, data);
  }

  function extractCitedItemKeysFromMessages(messages) {
    const out = [];
    const seen = new Set();
    const re = /(?:item|key|zotero)\s*[:：]\s*([A-Za-z0-9]{8})/gi;
    for (const m of messages || []) {
      const txt = m && typeof m.text === "string" ? m.text : "";
      if (!txt) continue;
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(txt)) !== null) {
        const key = match[1].toUpperCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(key);
        }
      }
    }
    return out;
  }

  async function resolveItemTitles(keys, preferredLibID = null) {
    const out = {};
    if (!Array.isArray(keys) || !keys.length) return out;
    const baseLib =
      preferredLibID ||
      (state.activeAgentItem && state.activeAgentItem.libraryID) ||
      (global.Zotero?.Libraries && global.Zotero.Libraries.userLibraryID) ||
      null;
    for (const rawKey of keys) {
      const key = String(rawKey || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{8}$/.test(key)) continue;
      if (state.itemTitleCache.has(key)) {
        out[key] = state.itemTitleCache.get(key);
        continue;
      }
      if (!global.Zotero?.Items) continue;
      let target = null;
      try {
        if (baseLib && typeof global.Zotero.Items.getByLibraryAndKey === "function") {
          target = global.Zotero.Items.getByLibraryAndKey(baseLib, key);
        }
        if (!target && global.Zotero.Libraries?.getAll && typeof global.Zotero.Items.getByLibraryAndKey === "function") {
          for (const lib of global.Zotero.Libraries.getAll()) {
            target = global.Zotero.Items.getByLibraryAndKey(lib.libraryID, key);
            if (target) break;
          }
        }
        if (!target && baseLib && typeof global.Zotero.Items.getByLibraryAndKeyAsync === "function") {
          target = await global.Zotero.Items.getByLibraryAndKeyAsync(baseLib, key);
        }
      } catch (e) {}
      if (!target || target.deleted) continue;
      const parent = resolveRegularAndAttachment(target).parent || target;
      const title = String(getItemTitle(parent) || "").trim();
      if (title) {
        state.itemTitleCache.set(key, title);
        out[key] = title;
      }
    }
    return out;
  }

  async function attachCitedItemTitles(citeIndex, messages, preferredLibID = null) {
    const keys = extractCitedItemKeysFromMessages(messages);
    if (!keys.length) return citeIndex;
    const resolved = await resolveItemTitles(keys, preferredLibID);
    const items = Object.assign({}, (citeIndex && citeIndex.items) || {});
    let added = false;
    for (const [k, title] of Object.entries(resolved)) {
      if (title) {
        items[k] = { title };
        added = true;
      }
    }
    if (!added && !citeIndex) return null;
    if (!citeIndex) {
      return { blocks: {}, pageToBlock: {}, order: [], totalPages: 0, items };
    }
    return Object.assign({}, citeIndex, { items });
  }

  async function openItemPDF(itemKey, ownerWin = null) {
    const key = String(itemKey || "").trim().toUpperCase();
    if (!key || !global.Zotero?.Items) return false;
    try {
      let target = null;
      const win = ownerWin || state.activeAgentWin || (global.Zotero.getMainWindow && global.Zotero.getMainWindow());
      const ps = getPanelState(win, false);
      const curLib = (ps && ps.activeItem && ps.activeItem.libraryID) || (state.activeAgentItem && state.activeAgentItem.libraryID);
      if (curLib && typeof global.Zotero.Items.getByLibraryAndKey === "function") {
        target = global.Zotero.Items.getByLibraryAndKey(curLib, key);
      }
      if (!target && global.Zotero.Libraries?.getAll && typeof global.Zotero.Items.getByLibraryAndKey === "function") {
        for (const lib of global.Zotero.Libraries.getAll()) {
          target = global.Zotero.Items.getByLibraryAndKey(lib.libraryID, key);
          if (target) break;
        }
      }
      if (!target && typeof global.Zotero.Items.getByLibraryAndKeyAsync === "function" && curLib) {
        target = await global.Zotero.Items.getByLibraryAndKeyAsync(curLib, key);
      }
      if (!target) {
        notify("Agent-Zotero", `未在库中找到文献 ${key}`, true);
        return false;
      }
      const { parent, attachment } = resolveRegularAndAttachment(target);
      if (attachment && global.Zotero.Reader?.open) {
        await global.Zotero.Reader.open(attachment.id);
        return true;
      }
      const pane = (win && win.ZoteroPane) || (global.Zotero.getActiveZoteroPane && global.Zotero.getActiveZoteroPane());
      if (pane && typeof pane.selectItem === "function" && parent) {
        pane.selectItem(parent.id);
      }
      notify("Agent-Zotero", `「${getItemTitle(parent || target)}」暂无 PDF 附件，已在主界面定位条目。`);
      return false;
    } catch (e) {
      notify("Agent-Zotero", `无法打开文献 ${key}：${e.message || e}`, true);
      return false;
    }
  }

  function injectStylesheet(doc, id, href) {
    if (!doc || !doc.documentElement) return;
    if (doc.getElementById(id)) return;
    const link = doc.createElementNS("http://www.w3.org/1999/xhtml", "link");
    link.id = id;
    link.rel = "stylesheet";
    link.type = "text/css";
    link.href = href;
    const head = doc.head || doc.querySelector("head") || doc.documentElement;
    head.appendChild(link);
  }

  function injectPopupStyles(doc) {
    if (!doc || !doc.documentElement) return;
    const id = "agent-zotero-popup-css";
    const css = global.POPUP_CSS_SRC || "";
    const existing = doc.getElementById(id);
    if (css) {
      if (existing && String(existing.tagName || "").toLowerCase() === "style") {
        // Always refresh inline CSS on hot-reload so old plugin styles never stick around
        existing.textContent = css;
        return;
      }
      if (existing) existing.remove();
      const style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style");
      style.id = id;
      style.textContent = css;
      const head = doc.head || doc.querySelector("head") || doc.documentElement;
      head.appendChild(style);
      return;
    }
    if (existing) return;
    const href = state.chromeReady
      ? "chrome://agent-zotero/content/pdf-selection-popup.css"
      : getURI("content", "pdf-selection-popup.css");
    injectStylesheet(doc, id, href);
  }

  function isReaderDocDark(doc) {
    try {
      const root = doc && doc.documentElement;
      const scheme = root ? root.getAttribute("data-color-scheme") : "";
      if (scheme === "dark") return true;
      if (scheme === "light") return false;
      const win = doc && doc.defaultView;
      // Measure actual toolbar / root computed background luminance first so OS dark mode
      // never flips a white Zotero reader toolbar into white-on-white text.
      if (win && typeof win.getComputedStyle === "function") {
        const probe = doc.querySelector(".toolbar") || doc.body || root;
        let node = probe;
        while (node && node.nodeType === 1) {
          const bg = win.getComputedStyle(node).backgroundColor || "";
          const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
          if (m && (m[4] === undefined || Number(m[4]) > 0.2)) {
            const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
            return lum < 128;
          }
          node = node.parentElement;
        }
      }
      if (win && typeof win.matchMedia === "function" && win.matchMedia("(prefers-color-scheme: dark)").matches) {
        return true;
      }
      if (isZoteroDarkMode(win)) return true;
    } catch (e) {}
    return false;
  }

  function syncDarkAttr(doc, el) {
    if (!doc || !el) return;
    const apply = () => {
      try {
        el.setAttribute("data-az-dark", isReaderDocDark(doc) ? "1" : "0");
      } catch (e) {}
    };
    apply();
    try {
      const root = doc.documentElement;
      if (!root || el.dataset.azObs) return;
      const win = doc.defaultView;
      const MO = (win && win.MutationObserver) || global.MutationObserver;
      if (!MO) return;
      el.dataset.azObs = "1";
      const obs = new MO(apply);
      obs.observe(root, { attributes: true, attributeFilter: ["data-color-scheme", "class", "data-theme"] });
    } catch (e) {}
  }

  function removeElementById(doc, id) {
    try {
      const el = doc && doc.getElementById(id);
      if (el) el.remove();
    } catch (e) {}
  }

  function notify(title, message, isError = false) {
    try {
      const win = global.Zotero.getMainWindow();
      if (global.Zotero.ProgressWindow) {
        const pw = new global.Zotero.ProgressWindow({ window: win });
        pw.changeHeadline(title);
        const icon = isError
          ? "chrome://zotero/skin/cross.png"
          : getURI("icons", "icon-16.svg");
        pw.addDescription(message);
        pw.show();
        pw.startCloseTimer(isError ? 5000 : 2800);
        return;
      }
    } catch (e) {}
  }

  /* ================= Sidebar (ItemPaneManager Section) ================= */

  function createEl(doc, tag, className, text) {
    const el = doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function bindPageRefClicks(container, attachmentItem) {
    if (!container || !attachmentItem) return;
    container.querySelectorAll(".cc-page-ref").forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const page = parseInt(btn.dataset.page, 10);
        if (page > 0) jumpToPDF(attachmentItem, page);
      });
    });
  }

  async function jumpToPDF(attachmentItem, pageNum) {
    if (!attachmentItem) return;
    try {
      await global.Zotero.Reader.open(attachmentItem.id, {
        pageIndex: Math.max(0, Number(pageNum) - 1),
      });
    } catch (e) {
      global.Zotero.logError(e);
      notify("CLI 伴读", `无法跳转到第 ${pageNum} 页：${e.message || e}`, true);
    }
  }

  function renderSidebarMessages(ui) {
    const { doc, msgList, messages, attachment } = ui;
    msgList.textContent = "";
    if (!messages || !messages.length) {
      const empty = createEl(
        doc,
        "div",
        "cc-sb-empty",
        "选中 PDF 文字点「AZ 解释 / 翻译」，或在下方直接提问。也可以一键打开「全文」进入上下 / 左右双语对照阅读。",
      );
      msgList.appendChild(empty);
      return;
    }

    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      const card = createEl(doc, "div", `cc-sb-msg cc-sb-msg-${m.role}`);
      const meta = createEl(doc, "div", "cc-sb-msg-meta");
      const roleLabel =
        m.role === "user"
          ? "你"
          : `CLI (${m.backend || Prefs.get("cliBackend")})`;
      meta.appendChild(createEl(doc, "span", "cc-sb-role", roleLabel));
      if (m.page) {
        const pb = createEl(doc, "button", "cc-page-ref", `p.${m.page}`);
        pb.type = "button";
        pb.dataset.page = String(m.page);
        meta.appendChild(pb);
      }
      if (m.role === "assistant" && m.text && !m.streaming) {
        const saveBtn = createEl(doc, "button", "cc-sb-mini-btn", "存为笔记");
        saveBtn.type = "button";
        saveBtn.addEventListener("click", async () => {
          try {
            const title = `CLI 伴读 — ${m.page ? `p.${m.page} ` : ""}${m.titleHint || getItemTitle(ui.parent).slice(0, 24)}`;
            const body = m.quote ? `> ${m.quote.replace(/\n/g, "\n> ")}\n\n${m.text}` : m.text;
            await Exporter.saveChildNote(ui.parent, title, body);
            saveBtn.textContent = "已保存";
            saveBtn.disabled = true;
            notify("CLI 伴读", "已保存为 Zotero 子笔记");
          } catch (e) {
            notify("CLI 伴读", `保存失败：${e.message || e}`, true);
          }
        });
        meta.appendChild(saveBtn);
      }
      card.appendChild(meta);

      if (m.quote) {
        const q = createEl(doc, "div", "cc-sb-quote", m.quote.slice(0, 220) + (m.quote.length > 220 ? "…" : ""));
        card.appendChild(q);
      }

      const content = createEl(doc, "div", "cc-sb-content");
      if (m.role === "assistant") {
        // Safe HTML produced by our escaping Markdown renderer
        content.innerHTML = m.text
          ? MD.renderMarkdown(m.text)
          : `<span class="cc-sb-thinking">${MD.escapeHtml(m.statusText || "正在调用 CLI 思考中…")}</span>`;
      } else if (m.displayLabel && m.isBuiltinPrompt) {
        content.textContent = m.displayLabel;
      } else {
        content.textContent = m.text;
      }
      if (m.error) {
        content.appendChild(createEl(doc, "div", "cc-sb-error", m.error));
      }
      card.appendChild(content);
      msgList.appendChild(card);
    }

    bindPageRefClicks(msgList, attachment);
    msgList.scrollTop = msgList.scrollHeight;
  }

  function findTargetBlockForFineTranslate(doc, blockId = "", quote = "", page = null) {
    const blocks = (doc && Array.isArray(doc.blocks) && doc.blocks) || [];
    if (!blocks.length) return { block: null, index: -1 };
    if (blockId) {
      const idx = blocks.findIndex((b) => b && b.id === blockId);
      if (idx !== -1) return { block: blocks[idx], index: idx };
    }
    const rawQuote = String(quote || "").trim();
    if (!rawQuote) return { block: null, index: -1 };
    const needle = normalizeAnnMatch(rawQuote);
    if (needle.length < 4) return { block: null, index: -1 };
    const pageNum = Number(page) || 0;
    const samePage = pageNum ? blocks.filter((b) => b && b.page === pageNum && b.type !== "figure" && b.type !== "reference") : [];
    const proseBlocks = blocks.filter((b) => b && b.type !== "figure" && b.type !== "reference");
    const pool = samePage.length ? samePage : proseBlocks.length ? proseBlocks : blocks;
    const gramN = isChineseHeavy(rawQuote) ? 4 : 6;
    const needleGrams = makeNgrams(needle.slice(0, 260), gramN);
    const shortProbe = needle.slice(0, Math.min(28, needle.length));
    let bestBlock = null;
    let bestScore = 0;
    for (const b of pool) {
      if (!b || !b.text) continue;
      const bn = normalizeAnnMatch(b.text);
      if (!bn) continue;
      let score = 0;
      if (bn.includes(shortProbe)) score += 100;
      if (needle.length >= 12 && bn.includes(needle.slice(-Math.min(24, needle.length)))) score += 40;
      let hits = 0;
      for (const g of needleGrams) {
        if (bn.includes(g)) hits++;
      }
      score += (hits / Math.max(1, needleGrams.size)) * 80;
      if (pageNum && b.page === pageNum) score += 8;
      if (score > bestScore) {
        bestScore = score;
        bestBlock = b;
      }
    }
    if (bestBlock && bestScore >= 18) {
      return { block: bestBlock, index: blocks.indexOf(bestBlock) };
    }
    return { block: null, index: -1 };
  }

  function buildFineTranslateSystemPrompt(targetLang) {
    const lang = getEffectivePromptLang(targetLang);
    const langKey =
      typeof Constants.normalizeTargetLangKey === "function" ? Constants.normalizeTargetLangKey(lang) : "zh";
    const isTrad =
      langKey === "zh" &&
      typeof Constants.isTargetTraditionalChinese === "function" &&
      Constants.isTargetTraditionalChinese(lang);

    if (langKey === "zh") {
      if (isTrad) {
        return (
          `你是資深社科與跨學科學術翻譯審校專家。請將待精翻原文打磨為出版水準的${lang}定稿。\n` +
          "翻譯原則：\n" +
          "1. 內部兩步精譯：先徹底拆解長難句主幹、邏輯連接詞、指代對象與限定語氣強度（hedging），再重組為符合學術漢語習慣的克制、準確表達，去除歐化語序與翻譯腔。\n" +
          "2. 忠實與術語統一：嚴格遵守所附術語表，不得增刪論斷或誇大語氣強度；保留作者-年份引註與 LaTeX 公式。\n" +
          "3. 若附有初譯草稿，請審查其誤譯、漏譯與生硬之處並顯著提升。\n" +
          "4. 嚴禁輸出 [bXXXX] 段落編號、頁碼或庫內文獻檢索內容。\n" +
          "輸出格式（嚴格遵守標題）：\n" +
          "### 精譯定稿\n（此處只放打磨後的純定稿譯文，不夾雜說明）\n\n" +
          "### 譯法要點\n（用 2–4 條極簡要點說明關鍵術語取捨、限定語氣或句法重組；若語句簡單可省略本節）"
        );
      }
      return (
        `你是资深社科与跨学科学术翻译审校专家。请将待精翻原文打磨为出版水准的${lang}定稿。\n` +
        "翻译原则：\n" +
        "1. 内部两步精译：先彻底拆解长难句主干、逻辑连接词、指代对象与限定语气强度（hedging），再重组为符合学术汉语习惯的克制、准确表达，去除欧化语序与翻译腔。\n" +
        "2. 忠实与术语统一：严格遵守所附术语表，不得增删论断或夸大语气强度；保留作者-年份引注与 LaTeX 公式。\n" +
        "3. 若附有初译草稿，请审查其误译、漏译与生硬之处并显著提升。\n" +
        "4. 严禁输出 [bXXXX] 段落编号、页码或库内文献检索内容。\n" +
        "输出格式（严格遵守标题）：\n" +
        "### 精译定稿\n（此处只放打磨后的纯定稿译文，不夹杂说明）\n\n" +
        "### 译法要点\n（用 2–4 条极简要点说明关键术语取舍、限定语气或句法重组；若语句简单可省略本节）"
      );
    }
    if (langKey === "ja") {
      return (
        `あなたは社会科学・学際研究の学術翻訳校閲の専門家です。対象の原文を出版水準の${lang}に仕上げてください。\n` +
        "1. 内部で構文・論理関係・指示対象・限定表現（hedging）を精査し、翻訳調を除いた自然な学術文に再構成する。\n" +
        "2. 用語集に厳密に従い、著者-年引用と LaTeX を保持し、[bXXXX] やページ番号は絶対に出力しない。\n" +
        "3. 初訳ドラフトがある場合は誤訳・不自然さを正して品質を高める。\n" +
        "出力形式：\n### 精訳定稿\n（定稿訳文のみ）\n\n### 訳出のポイント\n（2〜4点の簡潔な訳注。不要なら省略）"
      );
    }
    return (
      `You are a senior academic translation editor. Elevate the target passage into publication-grade ${lang}.\n` +
      "1. Internally unpack clause structure, logical connectors, referents, and epistemic hedging, then rewrite into idiomatic, restrained scholarly prose without translationese.\n" +
      "2. Follow the attached glossary verbatim. Preserve author-year citations and LaTeX. NEVER output [bXXXX] paragraph IDs or page numbers.\n" +
      "3. If a draft translation is provided, audit it for mistranslations, omissions, or stiffness and elevate it.\n" +
      "Output format (keep headings exact):\n### Refined Translation\n(Only the final polished translation)\n\n### Translation Notes\n(2–4 concise bullets on critical term choices, hedging, or syntax restructuring; omit if trivial)"
    );
  }

  function buildFineTranslatePrompt({ parent, doc, block, blockIdx, quote, draftTranslation, glossary, userInstruction, targetLang }) {
    const lang = getEffectivePromptLang(targetLang);
    const langKey =
      typeof Constants.normalizeTargetLangKey === "function" ? Constants.normalizeTargetLangKey(lang) : "zh";
    const isTrad =
      langKey === "zh" &&
      typeof Constants.isTargetTraditionalChinese === "function" &&
      Constants.isTargetTraditionalChinese(lang);
    const blocks = (doc && Array.isArray(doc.blocks) && doc.blocks) || [];
    const targetText =
      String(quote || "").trim() ||
      (block && String(block.text || "").trim()) ||
      "";
    const fallbackText =
      !targetText && doc
        ? (() => {
            const first = blocks.find((b) => b && b.type === "paragraph" && String(b.text || "").trim());
            return first ? String(first.text).trim() : "";
          })()
        : "";
    const effectiveTarget = targetText || fallbackText || getItemTitle(parent);

    const parts = [];
    const title = getItemTitle(parent);
    const metaLines = [`${langKey === "zh" ? (isTrad ? "標題" : "标题") : "Title"}: ${title}`];
    try {
      const pub = getPublicationTitle(parent);
      if (pub) metaLines.push(`${langKey === "zh" ? "来源" : "Source"}: ${pub}`);
    } catch (e) {}
    parts.push((langKey === "zh" ? (isTrad ? "【論文元資訊】\n" : "【论文元信息】\n") : "[Paper Metadata]\n") + metaLines.join("\n"));

    if (Array.isArray(glossary) && glossary.length) {
      const haystack = `${effectiveTarget}\n${(block && block.text) || ""}`.toLowerCase();
      const hit = [];
      const rest = [];
      for (const g of glossary) {
        if (!g || !g.term || !g.translation) continue;
        if (haystack.includes(String(g.term).toLowerCase())) hit.push(g);
        else rest.push(g);
      }
      const picked = hit.concat(rest).slice(0, 35);
      if (picked.length) {
        const gLines = picked.map((g) => `- ${g.term} → ${g.translation}${g.note ? `（${g.note}）` : ""}`);
        parts.push((langKey === "zh" ? (isTrad ? "【本文術語表（請嚴格統一）】\n" : "【本文术语表（请严格统一）】\n") : "[Paper Glossary (follow strictly)]\n") + gLines.join("\n"));
      }
    }

    if (block && blockIdx >= 0 && blocks.length) {
      const ctxLines = [];
      const prevB = blockIdx > 0 ? blocks[blockIdx - 1] : null;
      const nextB = blockIdx + 1 < blocks.length ? blocks[blockIdx + 1] : null;
      if (prevB && prevB.text && prevB.type !== "figure") {
        ctxLines.push(`[前文] ${String(prevB.text).trim().slice(0, 600)}`);
      }
      ctxLines.push(`[所在完整段落] ${String(block.text || "").trim().slice(0, 2200)}`);
      if (nextB && nextB.text && nextB.type !== "figure") {
        ctxLines.push(`[后文] ${String(nextB.text).trim().slice(0, 600)}`);
      }
      parts.push((langKey === "zh" ? (isTrad ? "【局部上下文（僅供理解指代與銜接，勿翻譯）】\n" : "【局部上下文（仅供理解指代与衔接，勿翻译）】\n") : "[Local Context (reference only, do NOT translate)]\n") + ctxLines.join("\n\n"));
    }

    if (draftTranslation && String(draftTranslation).trim()) {
      parts.push(
        (langKey === "zh" ? (isTrad ? "【現有初譯草稿（請審校提升，去除翻譯腔）】\n" : "【现有初译草稿（请审校提升，去除翻译腔）】\n") : "[Existing Draft Translation (audit and elevate)]\n") +
          String(draftTranslation).trim().slice(0, 2400),
      );
    }

    parts.push(
      (langKey === "zh" ? (isTrad ? "【待精翻原文（只精譯此處）】\n" : "【待精翻原文（只精译此处）】\n") : "[Target Passage to Refine (translate ONLY this)]\n") +
        effectiveTarget,
    );
    if (userInstruction && String(userInstruction).trim()) {
      parts.push(
        (langKey === "zh" ? (isTrad ? "【精譯要求】\n" : "【精译要求】\n") : "[Refinement Request]\n") +
          String(userInstruction).trim(),
      );
    }
    return parts.join("\n\n");
  }

  function extractRefinedTranslation(rawText) {
    let s = String(rawText || "").replace(/\r\n/g, "\n").trim();
    if (!s) return "";
    // 1. Prefer explicit heading section (### 精译定稿 / ### Refined Translation / etc.)
    const mHeading = s.match(
      /(?:^|\n)#{2,4}\s*(?:\*{0,2})(?:精译定稿|精譯定稿|精訳定稿|Refined Translation|Final Translation|定稿译文|定稿譯文)(?:\*{0,2})[^\n]*\n+([\s\S]*?)(?=\n+(?:#{2,4}\s+|---+|\*{3,}|(?:\*\*)?(?:译法要点|譯法要點|訳出のポイント|Translation Notes|关键术语|關鍵術語|核心术语|核心術語))|$)/i,
    );
    if (mHeading && mHeading[1] && mHeading[1].trim()) {
      s = mHeading[1].trim();
    } else {
      // 2. Fallback: strip trailing notes heading / separator / markdown table
      const cutMarkers = [
        /\n+#{2,4}\s*(?:译法要点|譯法要點|訳出のポイント|Translation Notes|术语|術語|译注|譯注|说明|說明)/i,
        /\n+---+\s*\n/,
        /\n+\|[^\n]+\|\s*\n+\|\s*:?-{2,}/,
      ];
      for (const re of cutMarkers) {
        const idx = s.search(re);
        if (idx > 0) s = s.slice(0, idx).trim();
      }
    }
    // Strip wrapping markdown blockquote if every non-empty line starts with '> '
    const lines = s.split("\n");
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    if (nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*>\s?/.test(l))) {
      s = lines.map((l) => l.replace(/^\s*>\s?/, "")).join("\n").trim();
    }
    return s.trim();
  }

  async function askInSidebar(item, { question, quote = "", page = null, blockId = "", titleHint = "", displayLabel = "", isBuiltinPrompt = false, isSummary = false, quickId = "", isFineTranslate = false, sessionId = "", ownerWin = null }) {
    if (!isServiceEnabled()) {
      notify("Agent-Zotero", "服务已停用，请在设置中启用。", true);
      return;
    }
    const { parent, attachment } = resolveRegularAndAttachment(item);
    if (!parent) return;

    const itemKey = parent.key;
    const getUI = () => state.sidebarInstances.get(itemKey);

    const { data: sessionData, session } = await (async () => {
      const d = await loadSessions(itemKey);
      let s = sessionId ? d.sessions.find((x) => x.id === sessionId) : d.sessions.find((x) => x.id === d.activeId);
      if (!s) {
        return await getActiveSessionObj(itemKey);
      }
      return { data: d, session: s };
    })();

    const messages = session.messages;
    const runKey = `sb:${itemKey}:${session.id}`;

    // Ignore accidental rapid double-clicks on the exact same selection + prompt while already streaming
    const prev = messages[messages.length - 1];
    if (
      state.activeRuns.has(runKey) &&
      prev &&
      prev.streaming &&
      prev.quote === quote &&
      Date.now() - (prev.ts || 0) < 1200 &&
      messages[messages.length - 2]?.text === question
    ) {
      return;
    }

    abortRun(runKey);

    if (
      !session.customTitle &&
      !isBuiltinPrompt &&
      !isSummary &&
      (!messages.length || session.title === "新对话" || /^对话 \d+$/.test(session.title))
    ) {
      session.title = deriveSessionTitle(question, session.title || "对话 1");
    }
    session.updatedAt = Date.now();

    const prefs = Prefs.getAll();
    const activeBackend = prefs.cliBackend || "claude";
    const activeModel = getEffectiveModel(prefs, activeBackend);
    const activeThinking = getEffectiveThinking(prefs, activeBackend);
    const fineTranslateMode = !parent.isVirtualScope && (Boolean(isFineTranslate) || quickId === "translate");
    const userMsg = {
      role: "user",
      text: question,
      displayLabel: displayLabel || (isSummary ? "导读" : fineTranslateMode ? "精翻" : ""),
      isBuiltinPrompt: Boolean(isBuiltinPrompt || isSummary || fineTranslateMode),
      isFineTranslate: fineTranslateMode,
      quote,
      page,
      blockId: blockId || "",
      ts: Date.now(),
    };
    const asstMsg = {
      role: "assistant",
      text: "",
      quote,
      page,
      blockId: blockId || "",
      titleHint: titleHint || (isSummary ? "导读" : fineTranslateMode ? "精翻" : ""),
      isFineTranslate: fineTranslateMode,
      backend: activeBackend,
      model: activeModel,
      streaming: true,
      statusText: fineTranslateMode ? "正在精翻…" : `正在连接 ${activeBackend}…`,
      error: "",
      ts: Date.now(),
    };
    messages.push(userMsg, asstMsg);
    if (ownerWin) {
      setWindowActiveItem(ownerWin, parent);
    } else {
      state.activeAgentItem = parent;
    }
    const isActiveTab = () => sessionData.activeId === session.id;
    const initialUI = getUI();
    if (initialUI && isActiveTab()) {
      initialUI.messages = messages;
      initialUI.setStreaming(true);
      initialUI.setStatus(asstMsg.statusText);
      renderSidebarMessages(initialUI);
    }
    const initialCiteIndex = await getCiteIndex(itemKey);

    const ctrl = new global.AbortController();
    state.activeRuns.set(runKey, ctrl);
    pushAgentPanelUpdate(parent, isActiveTab() ? messages : null, {
      streaming: isActiveTab() ? true : undefined,
      statusText: isActiveTab() ? asstMsg.statusText : undefined,
      citeIndex: initialCiteIndex,
      sessions: buildSessionSummaries(itemKey, sessionData),
      activeSessionId: sessionData.activeId,
    });

    try {
      const isVirtual = Boolean(parent.isVirtualScope);
      let parsedDoc = isVirtual
        ? null
        : state.docMemory.get(itemKey) || (await Cache.readJSON(itemKey, "doc.json", null));
      if (!isVirtual && parsedDoc && Array.isArray(parsedDoc.blocks)) {
        parsedDoc = await maybeRepairCachedDoc(parent, itemKey, parsedDoc);
        cacheDocAndIndex(itemKey, parsedDoc);
      }
      if (!isVirtual && !parsedDoc && attachment && (isSummary || prefs.includeFulltextContext !== false)) {
        try {
          parsedDoc = await ensureParseJob(parent, attachment, { force: false });
        } catch (e) {
          parsedDoc = null;
        }
      }
      // Ensure background translation runs automatically alongside companion reading when enabled
      if (!isVirtual && parsedDoc && attachment && Prefs.get("autoTranslateOnOpen") !== false) {
        ensureTranslateJob(parent, parsedDoc, { force: false, background: true }).catch(() => {});
      }
      const citeIndex = isVirtual
        ? { isVirtualScope: true, blocks: {}, pageToBlock: {}, order: [], totalPages: 0 }
        : parsedDoc
        ? cacheDocAndIndex(itemKey, parsedDoc)
        : initialCiteIndex;

      const promptLang = getEffectivePromptLang(prefs && prefs.targetLang);
      const promptLabels = getPromptLabels(promptLang);
      let enableMcp = false;
      let mcpConfigPath = "";
      const accessMode = normalizeMcpAccessMode(prefs.mcpAccessMode);
      let fullPrompt = "";
      let systemPrompt = getEffectiveExplainSystemPrompt(prefs);

      if (fineTranslateMode) {
        const { trFile, glFile } = getLangCacheFiles(prefs.targetLang);
        const targetHit = findTargetBlockForFineTranslate(parsedDoc, blockId, quote, page);
        if (targetHit.block && !asstMsg.blockId) {
          asstMsg.blockId = targetHit.block.id;
          userMsg.blockId = targetHit.block.id;
          if (!asstMsg.page && targetHit.block.page) asstMsg.page = targetHit.block.page;
        }
        const glossary = (await Cache.readJSON(itemKey, glFile, [])) || [];
        const cachedTrs = (await Cache.readJSON(itemKey, trFile, {})) || {};
        const draftTranslation =
          targetHit.block && cachedTrs[targetHit.block.id] ? String(cachedTrs[targetHit.block.id]) : "";
        fullPrompt = buildFineTranslatePrompt({
          parent,
          doc: parsedDoc,
          block: targetHit.block,
          blockIdx: targetHit.index,
          quote,
          draftTranslation,
          glossary,
          userInstruction: question,
          targetLang: promptLang,
        });
        systemPrompt = buildFineTranslateSystemPrompt(promptLang);
      } else {
        let context = isVirtual ? "" : buildPaperContext(parent, parsedDoc, prefs, quote, page, blockId);
        const libScope = isVirtual
          ? prefs.libraryScope === "library"
            ? "library"
            : parent.scopeKind === "collection"
            ? "collection"
            : "library"
          : prefs.libraryScope || "item";
        if (isVirtual || libScope === "collection" || libScope === "library" || accessMode !== "readonly") {
          mcpConfigPath = await ensureMcpConfig(accessMode);
          enableMcp = Boolean(mcpConfigPath);
          const libCtx = await buildLibraryContext(parent, question, libScope, promptLang, accessMode);
          if (libCtx) context = context ? `${context}\n\n${libCtx}` : libCtx;
        }
        const historyLines = messages
          .slice(0, -2)
          .slice(-6)
          .filter((m) => m.text && !m.error)
          .map((m) => `${m.role === "user" ? promptLabels.userRole : promptLabels.assistantRole}: ${m.text.slice(0, 800)}`);
        const historyText = historyLines.length ? `${promptLabels.historyHeader}\n${historyLines.join("\n")}\n\n` : "";
        let focusAnchorBlock = "";
        if (quote && String(quote).trim()) {
          const closeBracket = promptLabels.selectedAnchorHeader.startsWith("[") ? "]" : "】";
          const loc = blockId ? ` [${blockId}]` : "";
          focusAnchorBlock = `${promptLabels.selectedAnchorHeader}${loc}${closeBracket}\n${promptLabels.selectedAnchorRule}\n> ${String(quote).trim().replace(/\n+/g, "\n> ")}\n\n`;
        }
        const ctxPrefix = context ? `${context}\n\n` : "";
        if (isVirtual) {
          systemPrompt +=
            promptLang && /zh|中文|汉语|汉文/i.test(promptLang)
              ? "\n\n【跨文献模式硬约束】当前是分类/文库范围对话，严禁输出任何单篇段落编号 [bXXXX] 或页码，只允许在句末引用 [item:8位KEY]。"
              : "\n\n[Collection/Library Mode] NEVER output single-paper paragraph tags [bXXXX] or page numbers. Only use [item:8-char-KEY] citations.";
        }
        fullPrompt = `${ctxPrefix}${historyText}${getCitationContract(promptLang, { virtualScope: isVirtual })}\n\n${focusAnchorBlock}${promptLabels.currentQuestionHeader}\n${question}`;
      }

      let lastPushTs = 0;
      let pushTimer = null;
      let hadFirstText = false;
      const clearPushTimer = () => {
        if (pushTimer) {
          global.clearTimeout(pushTimer);
          pushTimer = null;
        }
      };
      const schedulePanelPush = (statusText, immediate = false) => {
        if (!isActiveTab()) return;
        const now = Date.now();
        if (immediate || now - lastPushTs >= 48) {
          clearPushTimer();
          lastPushTs = now;
          pushAgentPanelUpdate(parent, messages, {
            streaming: true,
            statusText,
            citeIndex,
            sessions: buildSessionSummaries(itemKey, sessionData),
          });
          return;
        }
        if (!pushTimer) {
          pushTimer = global.setTimeout(() => {
            pushTimer = null;
            if (!isActiveTab()) return;
            lastPushTs = Date.now();
            pushAgentPanelUpdate(parent, messages, {
              streaming: true,
              statusText,
              citeIndex,
              sessions: buildSessionSummaries(itemKey, sessionData),
            });
          }, 48 - (now - lastPushTs));
        }
      };

      const res = await Runner.run({
        prompt: fullPrompt,
        systemPrompt,
        prefs,
        modelOverride: activeModel,
        thinkingOverride: activeThinking,
        signal: ctrl.signal,
        enableMcp,
        mcpConfigPath,
        mcpAccessMode: accessMode,
        onStatus: (status) => {
          asstMsg.statusText = status;
          const curUI = getUI();
          if (curUI && isActiveTab()) {
            curUI.setStatus(status);
            if (!asstMsg.text) renderSidebarMessages(curUI);
          }
          schedulePanelPush(status, true);
        },
        onDelta: (_delta, full) => {
          asstMsg.text = full;
          const curUI = getUI();
          if (curUI && isActiveTab()) {
            curUI.setStatus("CLI 流式输出中…");
            renderSidebarMessages(curUI);
          }
          const isFirst = !hadFirstText && Boolean(full);
          if (isFirst) hadFirstText = true;
          schedulePanelPush("输出中…", isFirst);
        },
      });
      clearPushTimer();
      asstMsg.text = res.text;
      asstMsg.streaming = false;
      asstMsg.statusText = "";
      await saveChat(itemKey, messages, session.id);
    } catch (err) {
      asstMsg.streaming = false;
      asstMsg.statusText = "";
      if (err && err.name === "AbortError") {
        asstMsg.error = "已停止生成。";
      } else {
        asstMsg.error = err && err.message ? err.message : String(err);
      }
      await saveChat(itemKey, messages, session.id);
    } finally {
      if (state.activeRuns.get(runKey) === ctrl) {
        state.activeRuns.delete(runKey);
      }
      const curUI = getUI();
      const stillRunning = state.activeRuns.has(runKey);
      if (curUI && isActiveTab()) {
        curUI.setStreaming(stillRunning);
        renderSidebarMessages(curUI);
      }
      pushAgentPanelUpdate(parent, isActiveTab() ? messages : null, {
        streaming: isActiveTab() ? stillRunning : undefined,
        statusText: isActiveTab() ? (stillRunning ? "输出中…" : "已就绪") : undefined,
        sessions: buildSessionSummaries(itemKey, sessionData),
        activeSessionId: sessionData.activeId,
      });
    }
  }

  const AZ_ICON_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="15" height="15" class="az-inline-icon" aria-hidden="true">' +
    '<rect x="4" y="4" width="88" height="88" rx="19" fill="none" stroke="currentColor" stroke-width="8"/>' +
    '<g fill="currentColor">' +
    '<polygon points="22.5,70 43.2,23 52.8,23 33.8,70"/>' +
    '<polygon points="43.2,23 52.8,23 73.5,70 62.2,70"/>' +
    '<polygon points="32,49.5 64,49.5 66.5,58.5 29.5,58.5"/>' +
    '</g></svg>';

  const AZ_CHAT_ICON_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14" class="az-inline-icon" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M2.5 4a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 13.5 4v5.5A1.5 1.5 0 0 1 12 11H6.5L3.5 13.5V11H4A1.5 1.5 0 0 1 2.5 9.5Z"/>' +
    '<path d="M5.5 6.2h5M5.5 8.5h3"/>' +
    '</svg>';

  function createIconSpan(doc, className = "az-btn-icon", svg = AZ_ICON_SVG) {
    const span = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
    span.className = className;
    span.innerHTML = svg;
    return span;
  }

  /* ================= Independent Full-Height Agent Sidebar ================= */

  function getLiteratureReviewSpec(item, langOverride) {
    const promptLang = getEffectivePromptLang(langOverride);
    const langKey =
      typeof Constants.normalizeTargetLangKey === "function" ? Constants.normalizeTargetLangKey(promptLang) : "zh";
    const isTrad =
      langKey === "zh" &&
      typeof Constants.isTargetTraditionalChinese === "function" &&
      Constants.isTargetTraditionalChinese(promptLang);
    const isCollection = Boolean(item && item.scopeKind === "collection");
    const scopeName = isCollection
      ? item.collectionName || item.title || "当前分类"
      : (item && item.title) || "当前文库";

    if (langKey === "zh") {
      if (isTrad) {
        const label = "綜述";
        const target = isCollection ? `分類「${scopeName}」內全部文獻` : `當前文庫「${scopeName}」內文獻`;
        return {
          label,
          prompt: `請基於${target}，撰寫一篇結構清晰的學術文獻綜述。要求：1）凝練核心研究問題與演進脈絡；2）梳理主要理論視角、爭論焦點與分析層次；3）比較研究方法、材料數據與關鍵發現；4）總結共識、分歧與研究缺口，並提出未來研究方向；5）凡涉及具體文獻的論斷，僅在句末附上可點擊的 [item:ITEMKEY] 引用（嚴禁輸出任何 [bXXXX] 段落編號或頁碼，切勿將引用作為句子成分或代詞）。`,
        };
      }
      const label = "综述";
      const target = isCollection ? `分类「${scopeName}」内全部文献` : `当前文库「${scopeName}」内文献`;
      return {
        label,
        prompt: `请基于${target}，撰写一篇结构清晰的学术文献综述。要求：1）凝练核心研究问题与演进脉络；2）梳理主要理论视角、争论焦点与分析层次；3）比较研究方法、材料数据与关键发现；4）总结共识、分歧与研究缺口，并提出未来研究方向；5）凡涉及具体文献的论断，仅在句末附上可点击的 [item:ITEMKEY] 引用（严禁输出任何 [bXXXX] 段落编号或页码，切勿将引用作为句子成分或代词）。`,
      };
    }
    if (langKey === "ja") {
      const label = "文献レビュー";
      const target = isCollection ? `コレクション「${scopeName}」内の文献` : `現在のライブラリ「${scopeName}」内の文献`;
      return {
        label,
        prompt: `${target}に基づき、構造化された学術的文献レビューを作成してください。1）中心的な研究課題と展開の流れ、2）主要な理論的視点・論争・分析水準、3）研究手法・データ・主要知見の比較、4）合意点・相違点・研究ギャップおよび今後の課題、5）各文献への言及には文末にクリック可能な [item:ITEMKEY] 引用のみを付けてください（[bXXXX] 段落IDやページ番号は出力しないこと）。`,
      };
    }
    const label = "Literature Review";
    const target = isCollection ? `the collection "${scopeName}"` : `the library "${scopeName}"`;
    return {
      label,
      prompt: `Write a structured academic literature review synthesizing the works in ${target}. Cover: (1) core research questions and intellectual trajectory; (2) major theoretical perspectives, debates, and levels of analysis; (3) comparison of research designs, data, and key findings; (4) consensus, tensions, gaps, and future directions. Attach ONLY clickable [item:ITEMKEY] citations at the end of claims referencing specific papers (never output [bXXXX] paragraph IDs or page numbers, and never use citations as grammatical subjects, objects, or pronouns).`,
    };
  }

  function buildAgentPanelPayload(resolvedParent, messages, extra = {}) {
    const payload = Object.assign(
      {
        theme: resolveReadingTheme(),
        backend: Prefs.get("cliBackend") || "claude",
        customTemplate: Prefs.get("customTemplate") || "",
        libraryScope: Prefs.get("libraryScope") || "item",
        mcpAccessMode: normalizeMcpAccessMode(Prefs.get("mcpAccessMode")),
        fontSize: Number(Prefs.get("defaultFontSize")) || 24,
        lineHeight: Number(Prefs.get("readerLineHeight")) || 1.8,
        font: Prefs.get("readerFont") || "serif",
      },
      extra,
    );
    if (resolvedParent) {
      payload.itemKey = resolvedParent.key;
      payload.title = getItemTitle(resolvedParent);
      payload.isVirtualScope = Boolean(resolvedParent.isVirtualScope);
      payload.scopeKind = resolvedParent.scopeKind || "item";
      payload.literatureReviewLabel = getLiteratureReviewSpec(resolvedParent).label;
      if (resolvedParent.isVirtualScope && payload.libraryScope === "item") {
        payload.libraryScope = resolvedParent.scopeKind || "library";
      }
    }
    if (Array.isArray(messages)) {
      payload.messages = messages;
    }
    return payload;
  }

  function deliverPayloadToTarget(payload, listener, iframe) {
    if (typeof listener === "function") {
      listener(payload);
      return true;
    }
    if (iframe && iframe.contentWindow) {
      const cw = iframe.contentWindow.wrappedJSObject || iframe.contentWindow;
      if (typeof cw.onAgentZoteroPanelUpdate === "function") {
        cw.onAgentZoteroPanelUpdate(payload);
        return true;
      }
    }
    return false;
  }

  function pushAgentPanelUpdateToWindow(win, resolvedParent, messages, extra = {}) {
    const ps = getPanelState(win, false);
    if (!ps) return false;
    if (ps.activeItem && resolvedParent && ps.activeItem.key !== resolvedParent.key) return false;
    if (extra && extra.pendingQuote !== undefined) {
      const targetKey = (resolvedParent && resolvedParent.key) || (ps.activeItem && ps.activeItem.key) || "";
      const pq =
        extra.pendingQuote && extra.pendingQuote.text
          ? { itemKey: targetKey, quote: extra.pendingQuote }
          : null;
      ps.pendingQuote = pq;
      if (win === state.activeAgentWin || !state.activeAgentWin) state.pendingAgentQuote = pq;
    }
    const payload = buildAgentPanelPayload(
      resolvedParent,
      messages,
      Object.assign({ theme: resolveReadingTheme(win) }, extra),
    );
    const delivered = deliverPayloadToTarget(payload, ps.listener, ps.iframe);
    if (delivered && payload.pendingQuote !== undefined) {
      ps.pendingQuote = null;
      if (win === state.activeAgentWin || !state.activeAgentWin) state.pendingAgentQuote = null;
    }
    return delivered;
  }

  function pushAgentPanelUpdate(parentItem, messages, extra = {}, targetWin = null) {
    try {
      let resolvedParent = parentItem;
      if (resolvedParent && typeof resolvedParent.isAttachment === "function" && resolvedParent.isAttachment()) {
        resolvedParent = resolveRegularAndAttachment(resolvedParent).parent || resolvedParent;
      }
      if (targetWin) {
        pushAgentPanelUpdateToWindow(targetWin, resolvedParent, messages, extra);
        return;
      }
      if (state.agentPanels && state.agentPanels.size > 0) {
        let deliveredAny = false;
        for (const w of state.agentPanels.keys()) {
          if (pushAgentPanelUpdateToWindow(w, resolvedParent, messages, extra)) {
            deliveredAny = true;
          }
        }
        if (deliveredAny) return;
      }
      // Fallback path for single-window legacy/test setups where agentPanels is empty
      if (state.activeAgentItem && resolvedParent && state.activeAgentItem.key !== resolvedParent.key) return;
      if (extra && extra.pendingQuote !== undefined) {
        const targetKey =
          (resolvedParent && resolvedParent.key) || (state.activeAgentItem && state.activeAgentItem.key) || "";
        state.pendingAgentQuote =
          extra.pendingQuote && extra.pendingQuote.text
            ? { itemKey: targetKey, quote: extra.pendingQuote }
            : null;
      }
      const payload = buildAgentPanelPayload(resolvedParent, messages, extra);
      const delivered = deliverPayloadToTarget(payload, state.agentPanelListener, state.agentPanelIframe);
      if (delivered && payload.pendingQuote !== undefined) {
        state.pendingAgentQuote = null;
      }
    } catch (e) {}
  }

  function createAgentPanelBridge(win) {
    const getWinItem = () => {
      const ps = getPanelState(win, false);
      return (ps && ps.activeItem) || (win === state.activeAgentWin ? state.activeAgentItem : null);
    };
    return {
      setEventListener(fn) {
        const cb = typeof fn === "function" ? fn : null;
        const ps = getPanelState(win, true);
        if (ps) ps.listener = cb;
        if (!state.activeAgentWin || win === state.activeAgentWin) {
          state.agentPanelListener = cb;
        }
      },
      async ask(question, opts = {}) {
        const item =
          getWinItem() ||
          getActiveOpenReaderItem(win) ||
          getSelectedCollectionOrLibraryContext(win);
        if (!item) {
          notify("Agent-Zotero", "请先打开或选中一篇文献。", true);
          return;
        }
        setWindowActiveItem(win, item);
        await askInSidebar(item, {
          question,
          quote: opts.quote || "",
          page: opts.page || null,
          blockId: opts.blockId || "",
          titleHint: opts.titleHint || "",
          displayLabel: opts.displayLabel || "",
          isBuiltinPrompt: Boolean(opts.isBuiltinPrompt),
          quickId: opts.quickId || "",
          isFineTranslate: Boolean(opts.isFineTranslate),
          ownerWin: win,
        });
      },
      async summarize() {
        const item =
          getWinItem() ||
          getActiveOpenReaderItem(win) ||
          getSelectedCollectionOrLibraryContext(win);
        if (!item) return;
        setWindowActiveItem(win, item);
        await askInSidebar(item, {
          question: getEffectiveSummaryPrompt(),
          isSummary: true,
          titleHint: "导读",
          displayLabel: "导读",
          isBuiltinPrompt: true,
          ownerWin: win,
        });
      },
      async literatureReview() {
        const item = getWinItem() || getSelectedCollectionOrLibraryContext(win);
        if (!item) return;
        setWindowActiveItem(win, item);
        const { label, prompt } = getLiteratureReviewSpec(item);
        await askInSidebar(item, {
          question: prompt,
          isSummary: false,
          titleHint: label,
          displayLabel: label,
          isBuiltinPrompt: true,
          ownerWin: win,
        });
      },
      async stop() {
        const item = getWinItem();
        if (!item) return;
        const k = item.key;
        const { session } = await getActiveSessionObj(k);
        abortRun(`sb:${k}:${session.id}`);
      },
      async clearChat() {
        const item = getWinItem();
        if (!item) return;
        const k = item.key;
        const { data, session } = await getActiveSessionObj(k);
        abortRun(`sb:${k}:${session.id}`);
        session.messages = [];
        session.title = "对话 1";
        session.customTitle = false;
        session.updatedAt = Date.now();
        await saveSessions(k, data);
        pushAgentPanelUpdate(item, [], {
          streaming: false,
          statusText: "已清空",
          sessions: buildSessionSummaries(k, data),
          activeSessionId: data.activeId,
        });
      },
      async createSession() {
        const item = getWinItem() || getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win);
        if (!item) return;
        const k = item.key;
        const data = await loadSessions(k);
        const sess = {
          id: makeSessionId(),
          title: nextSessionTitle(data.sessions),
          customTitle: false,
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        data.sessions.push(sess);
        data.activeId = sess.id;
        await saveSessions(k, data);
        pushAgentPanelUpdate(item, [], {
          streaming: false,
          statusText: "已就绪",
          sessions: buildSessionSummaries(k, data),
          activeSessionId: data.activeId,
        });
      },
      async switchSession(sessionId) {
        const item = getWinItem() || getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win);
        if (!item) return;
        const k = item.key;
        const data = await loadSessions(k);
        const target = data.sessions.find((s) => s.id === sessionId);
        if (!target) return;
        data.activeId = target.id;
        await saveSessions(k, data);
        const running = state.activeRuns.has(`sb:${k}:${target.id}`);
        pushAgentPanelUpdate(item, target.messages || [], {
          streaming: running,
          statusText: running ? "输出中…" : "已就绪",
          sessions: buildSessionSummaries(k, data),
          activeSessionId: data.activeId,
        });
      },
      async closeSession(sessionId) {
        const item = getWinItem() || getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win);
        if (!item) return;
        const k = item.key;
        const data = await loadSessions(k);
        abortRun(`sb:${k}:${sessionId}`);
        if (data.sessions.length <= 1) {
          data.sessions[0].messages = [];
          data.sessions[0].title = "对话 1";
          data.sessions[0].customTitle = false;
          data.activeId = data.sessions[0].id;
        } else {
          const idx = data.sessions.findIndex((s) => s.id === sessionId);
          if (idx !== -1) data.sessions.splice(idx, 1);
          if (!data.sessions.some((s) => s.id === data.activeId)) {
            data.activeId = data.sessions[Math.max(0, idx - 1)].id;
          }
        }
        await saveSessions(k, data);
        const active = data.sessions.find((s) => s.id === data.activeId);
        const running = active ? state.activeRuns.has(`sb:${k}:${active.id}`) : false;
        pushAgentPanelUpdate(item, active ? active.messages || [] : [], {
          streaming: running,
          statusText: running ? "输出中…" : "已就绪",
          sessions: buildSessionSummaries(k, data),
          activeSessionId: data.activeId,
        });
      },
      async renameSession(sessionId, newTitle) {
        const item = getWinItem() || getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win);
        if (!item) return { ok: false };
        const clean = String(newTitle || "").replace(/\s+/g, " ").trim().slice(0, 40);
        if (!clean) return { ok: false };
        const k = item.key;
        const data = await loadSessions(k);
        const target = data.sessions.find((s) => s.id === (sessionId || data.activeId));
        if (!target) return { ok: false };
        target.title = clean;
        target.customTitle = true;
        target.updatedAt = Date.now();
        await saveSessions(k, data);
        pushAgentPanelUpdate(item, null, {
          sessions: buildSessionSummaries(k, data),
          activeSessionId: data.activeId,
        });
        return { ok: true, title: clean };
      },
      async autoNameSession(sessionId) {
        const item = getWinItem() || getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win);
        if (!item) throw new Error("未选中任何文献");
        const k = item.key;
        const data = await loadSessions(k);
        const target = data.sessions.find((s) => s.id === (sessionId || data.activeId));
        if (!target) throw new Error("找不到对应对话页");
        const msgs = (target.messages || []).filter((m) => m && !m.error && (String(m.text || "").trim() || String(m.quote || "").trim()));
        if (!msgs.length) throw new Error("当前对话暂无内容，请先提问后再由 Agent 命名");
        const picked = msgs.length <= 6 ? msgs : msgs.slice(0, 2).concat(msgs.slice(-4));
        const transcript = picked
          .map((m) => {
            const role = m.role === "user" ? "User" : "Assistant";
            const q = m.quote ? ` [Quote: ${String(m.quote).replace(/\s+/g, " ").trim().slice(0, 160)}]` : "";
            const txt = String(m.displayLabel || m.text || "").replace(/\s+/g, " ").trim().slice(0, 320);
            return `${role}${q}: ${txt}`;
          })
          .join("\n");
        const prefs = Prefs.getAll();
        const promptLang = getEffectivePromptLang(prefs && prefs.targetLang);
        const langKey =
          typeof Constants.normalizeTargetLangKey === "function" ? Constants.normalizeTargetLangKey(promptLang) : "zh";
        const isTrad =
          langKey === "zh" &&
          typeof Constants.isTargetTraditionalChinese === "function" &&
          Constants.isTargetTraditionalChinese(promptLang);
        const sys =
          langKey === "zh"
            ? isTrad
              ? "你是對話標題擬定助手。只輸出一個簡短繁體中文標題，不要引號、書名號、序號、句末標點或任何解釋。"
              : "你是对话标题拟定助手。只输出一个简短中文标题，不要引号、书名号、序号、句末标点或任何解释。"
            : langKey === "ja"
            ? "あなたは会話タイトル作成アシスタントです。簡潔な日本語タイトルのみを出力し、引用符・番号・句点・説明は一切含めないでください。"
            : `You generate short chat tab titles. Output ONLY a concise 2-6 word title in ${promptLang} with no quotes, numbering, trailing punctuation, or explanation.`;
        const prompt = `Paper: ${getItemTitle(item)}\n\nConversation:\n${transcript}\n\n${
          langKey === "zh"
            ? isTrad
              ? "請為這段對話擬定一個 4–12 字的簡短標題，只輸出標題本身。"
              : "请为这段对话拟定一个 4–12 字的简短标题，只输出标题本身。"
            : langKey === "ja"
            ? "この会話に 4〜14 文字の簡潔なタイトルを付けてください。タイトルのみ出力してください。"
            : `Generate a concise 2-6 word title in ${promptLang} for this conversation. Output ONLY the title.`
        }`;
        const activeBackend = prefs.cliBackend || "claude";
        const res = await Runner.run({
          prompt,
          systemPrompt: sys,
          prefs,
          modelOverride: getEffectiveModel(prefs, activeBackend),
          thinkingOverride: "",
          enableMcp: false,
        });
        const cleanTitle = sanitizeSessionTitle(res && res.text, target.title || "对话 1");
        target.title = cleanTitle;
        target.customTitle = true;
        target.updatedAt = Date.now();
        await saveSessions(k, data);
        pushAgentPanelUpdate(item, null, {
          sessions: buildSessionSummaries(k, data),
          activeSessionId: data.activeId,
        });
        return { ok: true, title: cleanTitle };
      },
      async listModels(backend, opts = {}) {
        const prefs = Prefs.getAll();
        const b = backend || prefs.cliBackend || "claude";
        const info = typeof Runner.scanBackendBinding === "function"
          ? await Runner.scanBackendBinding(b, prefs, opts)
          : { models: await Runner.listModels(b, prefs, opts), boundModel: "", boundThinking: "", modelEfforts: {}, source: "", thinkingOptions: Runner.getThinkingOptions(b) };
        const selectedModel = getEffectiveModel(prefs, b);
        const selectedThinking = getEffectiveThinking(prefs, b);
        const effModelForOptions = selectedModel || info.boundModel || "";
        return {
          models: info.models,
          thinkingOptions: Runner.getThinkingOptions(b, effModelForOptions, info.modelEfforts),
          selectedModel,
          selectedThinking,
          boundModel: info.boundModel || "",
          boundThinking: info.boundThinking || "",
          modelEfforts: info.modelEfforts || {},
          source: info.source || "",
        };
      },
      setModelForBackend(backend, model) {
        const b = backend || Prefs.get("cliBackend") || "claude";
        setBackendMapValue("backendModelsJson", b, model);
        if (b === Prefs.get("cliBackend")) Prefs.set("cliModel", String(model || "").trim());
      },
      setThinkingForBackend(backend, thinking) {
        const b = backend || Prefs.get("cliBackend") || "claude";
        setBackendMapValue("backendThinkingJson", b, thinking);
        if (b === Prefs.get("cliBackend")) Prefs.set("cliThinking", String(thinking || "").trim());
      },
      setBackend(val) {
        Prefs.set("cliBackend", val);
        syncActiveBackendModelPrefs(val);
        for (const k of state.openTabs.keys()) {
          emitToTab(k, "backend-changed", { backend: val });
        }
      },
      setLibraryScope(val) {
        const valid = ["item", "collection", "library"].includes(val) ? val : "item";
        Prefs.set("libraryScope", valid);
      },
      setMcpAccessMode(val) {
        const mode = normalizeMcpAccessMode(val);
        Prefs.set("mcpAccessMode", mode);
        pushAgentPanelUpdate(getWinItem(), null, { mcpAccessMode: mode });
      },
      openMarkdownReader() {
        const item = getWinItem() || getActiveOpenReaderItem(win);
        if (!item || item.isVirtualScope) {
          notify("Agent-Zotero", "当前为分类/全库对话，请先选中具体文献。", true);
          return;
        }
        openMarkdownReader(item, { ownerWin: win });
      },
      async jumpToPDF(pageNum) {
        const item = getWinItem() || getActiveOpenReaderItem(win);
        if (!item || item.isVirtualScope) return;
        const { attachment } = resolveRegularAndAttachment(item);
        if (attachment) await jumpToPDF(attachment, pageNum);
      },
      async jumpToBlock(blockId, pageNum = null, quote = "") {
        const item = getWinItem() || getActiveOpenReaderItem(win);
        if (!item || item.isVirtualScope) return;
        await openMarkdownReader(item, {
          ownerWin: win,
          focusBlockId: blockId || "",
          page: pageNum || null,
          focusQuote: String(quote || "").trim(),
        });
      },
      async jumpToItem(targetItemKey) {
        await openItemPDF(targetItemKey, win);
      },
      async resolveItemTitles(keys) {
        const item = getWinItem();
        const libID = item && item.libraryID;
        return await resolveItemTitles(Array.isArray(keys) ? keys : [], libID);
      },
      async replaceBlockTranslation(msg) {
        const item = getWinItem();
        if (!item || item.isVirtualScope || !msg || !msg.text) {
          throw new Error("当前不是单篇文献对话，无法替换译文");
        }
        const { parent } = resolveRegularAndAttachment(item);
        if (!parent || parent.isVirtualScope) {
          throw new Error("未找到对应文献");
        }
        const refined = extractRefinedTranslation(msg.text);
        if (!refined) {
          throw new Error("未提取到可用译文定稿");
        }
        const doc = state.docMemory.get(parent.key) || (await Cache.readJSON(parent.key, "doc.json", null));
        const targetHit = findTargetBlockForFineTranslate(doc, msg.blockId || "", msg.quote || "", msg.page || null);
        if (!targetHit.block) {
          throw new Error("未定位到对应的正文段落，请先打开或解析该文献");
        }
        const block = targetHit.block;
        const prefs = Prefs.getAll();
        const { trFile, glFile } = getLangCacheFiles(prefs.targetLang);
        const translations = (await Cache.readJSON(parent.key, trFile, {})) || {};
        const existingTr = String(translations[block.id] || "").trim();
        const quoteStr = String(msg.quote || "").trim();
        const quoteNorm = normalizeAnnMatch(quoteStr);
        const srcNorm = normalizeAnnMatch(block.text || "");
        let nextTr = refined;
        let mode = "block";
        if (quoteStr && existingTr && quoteNorm.length > 0 && srcNorm.length > 0 && quoteNorm.length < srcNorm.length * 0.82) {
          const aligned = alignParallelSelection(block.text || "", existingTr, quoteStr);
          const range = locateSelectionRange(existingTr, aligned);
          if (range && range.end > range.start) {
            nextTr = existingTr.slice(0, range.start) + refined + existingTr.slice(range.end);
            mode = "span";
          }
        }
        translations[block.id] = nextTr;
        await Cache.writeJSON(parent.key, trFile, translations);
        const tabEntry = state.openTabs.get(parent.key);
        if (tabEntry && typeof tabEntry.setCachedTranslation === "function") {
          tabEntry.setCachedTranslation(block.id, nextTr);
        }
        if (state.openTabs.has(parent.key)) {
          emitToTab(parent.key, "translate-update", { [block.id]: nextTr });
          emitToTab(parent.key, "focus-block", { blockId: block.id, page: block.page || null });
        }
        if (prefs.autoSaveTranslationToItem !== false && doc) {
          (async () => {
            try {
              const glossary = (await Cache.readJSON(parent.key, glFile, [])) || [];
              await Exporter.upsertBilingualMarkdown(parent, doc, translations, glossary);
              await syncFulltextNoteIfEnabled(parent, parent.key, doc, translations, glossary);
            } catch (e) {}
          })();
        }
        notify("Agent-Zotero", mode === "span" ? "已替换对应句译文" : "已替换该段译文");
        return { ok: true, blockId: block.id, page: block.page || 1, mode };
      },
      async saveNote(msg) {
        const item = getWinItem();
        if (!item || !msg || !msg.text) return;
        const { parent } = resolveRegularAndAttachment(item);
        if (!parent) return;
        const citeIndex = await getCiteIndex(parent.key);
        const title = `Agent-Zotero — ${msg.titleHint || getItemTitle(parent).slice(0, 24)}`;
        const body = msg.quote ? `> ${msg.quote.replace(/\n/g, "\n> ")}\n\n${msg.text}` : msg.text;
        await Exporter.saveChildNote(parent, title, body, { citeIndex });
        notify("Agent-Zotero", "已保存为 Zotero 子笔记");
      },
      async attachToPDF(msg, color = "#ffd400") {
        const item = getWinItem();
        if (!item || !msg || !msg.text) return null;
        const { parent, attachment } = resolveRegularAndAttachment(item);
        if (!parent) return null;
        const doc = state.docMemory.get(parent.key) || (await Cache.readJSON(parent.key, "doc.json", null));
        const citeIndex = await getCiteIndex(parent.key);
        const cleanComment =
          MD && typeof MD.formatCitationsAsText === "function"
            ? MD.formatCitationsAsText(msg.text, citeIndex).text
            : String(msg.text || "");
        const res = await attachNoteToPDF({
          parent,
          attachment,
          doc,
          quote: String(msg.quote || ""),
          isTranslation: Boolean(msg.isTranslation),
          comment: cleanComment,
          page: Number(msg.page) || 0,
          blockId: String(msg.blockId || ""),
          color,
        });
        if (state.openTabs.has(parent.key) && res.blockId) {
          emitToTab(parent.key, "focus-block", { blockId: res.blockId, page: res.page });
        }
        notify("Agent-Zotero", `已存至阅读页并挂回 PDF 第 ${res.page} 页`);
        return res;
      },
      closePanel() {
        closeAgentPanel(win);
      },
      startBatchParse(opts) {
        return startBatchParse(opts || {});
      },
      stopBatchParse() {
        return stopBatchParse();
      },
      dismissBatchParsePrompt() {
        const ps = getPanelState(win, false);
        if (ps) ps.pendingBatchParsePrompt = null;
        if (!state.activeAgentWin || win === state.activeAgentWin) state.pendingBatchParsePrompt = null;
        pushAgentPanelUpdate(getWinItem(), null, { batchParsePrompt: null }, win);
      },
    };
  }

  function isChineseHeavy(str) {
    const s = String(str || "");
    const cjk = (s.match(/[\u3400-\u9fff]/g) || []).length;
    const lat = (s.match(/[a-zA-Z]/g) || []).length;
    return cjk >= 4 && cjk / Math.max(1, cjk + lat) >= 0.45;
  }

  function normalizeAnnMatch(str) {
    return String(str || "")
      .replace(/^>\s*/gm, "")
      .toLowerCase()
      .replace(/[^a-z0-9\u3400-\u9fff]+/g, "");
  }

  function stripQuotePrefix(comment) {
    const m = String(comment || "").match(/^>\s*([^\n]+)/);
    return m ? m[1].trim() : "";
  }

  function makeNgrams(s, n) {
    const out = new Set();
    if (!s || s.length < n) {
      if (s) out.add(s);
      return out;
    }
    for (let i = 0; i <= s.length - n; i++) out.add(s.slice(i, i + n));
    return out;
  }

  function matchAnnotationToBlock(ann, doc, mapEntry) {
    const blocks = (doc && Array.isArray(doc.blocks) && doc.blocks) || [];
    if (!blocks.length) return { blockId: "", translatedQuote: (mapEntry && mapEntry.translatedQuote) || "" };
    if (mapEntry && mapEntry.blockId && blocks.some((b) => b && b.id === mapEntry.blockId)) {
      return { blockId: mapEntry.blockId, translatedQuote: mapEntry.translatedQuote || "" };
    }
    const annPage =
      ann.pageIndex !== null && ann.pageIndex !== undefined
        ? Number(ann.pageIndex) + 1
        : parseInt(ann.pageLabel, 10) || 1;
    const rawNeedle = String(ann.text || stripQuotePrefix(ann.comment) || "").trim();
    const needle = normalizeAnnMatch(rawNeedle);

    const samePage = blocks.filter((b) => b && b.page === annPage && b.type !== "figure" && b.type !== "reference");
    const nearPage = blocks.filter(
      (b) => b && Math.abs((b.page || 0) - annPage) <= 1 && b.type !== "figure" && b.type !== "reference",
    );
    const pool = samePage.length ? samePage : nearPage.length ? nearPage : blocks.filter((b) => b && b.page === annPage);

    if (needle.length >= 4 && pool.length) {
      const gramN = isChineseHeavy(rawNeedle) ? 4 : 6;
      const needleGrams = makeNgrams(needle.slice(0, 260), gramN);
      const shortProbe = needle.slice(0, Math.min(28, needle.length));
      let bestId = "";
      let bestScore = 0;
      for (const b of pool) {
        const bn = normalizeAnnMatch(b.text);
        if (!bn) continue;
        let score = 0;
        if (bn.includes(shortProbe)) score += 100;
        if (needle.length >= 12 && bn.includes(needle.slice(-Math.min(24, needle.length)))) score += 40;
        let hits = 0;
        for (const g of needleGrams) {
          if (bn.includes(g)) hits++;
        }
        score += (hits / Math.max(1, needleGrams.size)) * 80;
        if (b.page === annPage) score += 8;
        if (score > bestScore) {
          bestScore = score;
          bestId = b.id;
        }
      }
      if (bestId && bestScore >= 18) {
        return { blockId: bestId, translatedQuote: (mapEntry && mapEntry.translatedQuote) || "" };
      }
    }

    const fallbackPool = samePage.length ? samePage : nearPage;
    if (fallbackPool.length) {
      return { blockId: fallbackPool[0].id, translatedQuote: (mapEntry && mapEntry.translatedQuote) || "" };
    }
    const exactPageAny = blocks.filter((b) => b && b.page === annPage);
    if (exactPageAny.length) {
      return { blockId: exactPageAny[0].id, translatedQuote: (mapEntry && mapEntry.translatedQuote) || "" };
    }
    let closest = blocks[0];
    let bestDiff = Math.abs(((closest && closest.page) || 1) - annPage);
    for (let i = 1; i < blocks.length; i++) {
      const b = blocks[i];
      if (!b) continue;
      const diff = Math.abs((b.page || 1) - annPage);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = b;
      }
    }
    return { blockId: (closest && closest.id) || "", translatedQuote: (mapEntry && mapEntry.translatedQuote) || "" };
  }

  const SENT_ABBR_RE =
    /(?:^|[\s(（])(?:et\s+al|e\.g|i\.e|cf|vs|fig|tab|no|vol|pp|p|dr|mr|mrs|ms|prof|st|u\.s|u\.k|ch|sec|eq|ref|ed|eds|inc|ltd|co|jr|sr|[A-Z])\.$/i;

  function splitAcademicSentences(text) {
    const raw = String(text || "");
    if (!raw.trim()) return [];
    const out = [];
    let start = 0;
    let depth = 0;
    const len = raw.length;

    const pushSent = (endIdx) => {
      let s = start;
      let e = endIdx;
      while (s < e && /\s/.test(raw[s])) s++;
      while (e > s && /\s/.test(raw[e - 1])) e--;
      if (e > s) out.push({ text: raw.slice(s, e), start: s, end: e });
      start = endIdx;
    };

    for (let i = 0; i < len; i++) {
      const ch = raw[i];
      if (ch === "(" || ch === "（" || ch === "[" || ch === "【") {
        depth++;
        continue;
      }
      if (ch === ")" || ch === "）" || ch === "]" || ch === "】") {
        if (depth > 0) depth--;
        continue;
      }
      if (depth > 0) continue;

      if (ch === "。" || ch === "！" || ch === "？") {
        let end = i + 1;
        while (end < len && /[”』’）"'\s]/.test(raw[end])) {
          if (/\s/.test(raw[end])) break;
          end++;
        }
        pushSent(end);
        i = end - 1;
        continue;
      }

      if (ch === "." || ch === "!" || ch === "?") {
        const next = raw[i + 1] || "";
        const prev = i > 0 ? raw[i - 1] : "";
        // Protect decimal numbers like 0.05
        if (ch === "." && /\d/.test(prev) && /\d/.test(next)) continue;
        // Require trailing whitespace or end of string (or closing quote/paren followed by space/end)
        let end = i + 1;
        while (end < len && /["'”’)\]]/.test(raw[end])) end++;
        if (end < len && !/\s/.test(raw[end])) continue;
        if (ch === ".") {
          const before = raw.slice(Math.max(start, i - 16), i + 1);
          if (SENT_ABBR_RE.test(before)) continue;
        }
        pushSent(end);
        i = end - 1;
      }
    }
    if (start < len) pushSent(len);
    return out;
  }

  function splitMajorClauses(text) {
    const raw = String(text || "");
    if (!raw.trim()) return [];
    const out = [];
    let start = 0;
    let depth = 0;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === "(" || ch === "（" || ch === "[" || ch === "【") depth++;
      else if ((ch === ")" || ch === "）" || ch === "]" || ch === "】") && depth > 0) depth--;
      else if (depth === 0 && (ch === ";" || ch === "；" || ch === ":" || ch === "：" || ch === "—" || ch === "–")) {
        let end = i + 1;
        while (end < raw.length && (raw[end] === "—" || raw[end] === "–")) end++;
        let s = start;
        let e = end;
        while (s < e && /\s/.test(raw[s])) s++;
        while (e > s && /\s/.test(raw[e - 1])) e--;
        if (e > s) out.push({ text: raw.slice(s, e), start: s, end: e });
        start = end;
        i = end - 1;
      }
    }
    if (start < raw.length) {
      let s = start;
      let e = raw.length;
      while (s < e && /\s/.test(raw[s])) s++;
      while (e > s && /\s/.test(raw[e - 1])) e--;
      if (e > s) out.push({ text: raw.slice(s, e), start: s, end: e });
    }
    return out;
  }

  function extractInvariantAnchors(text) {
    const anchors = new Set();
    const s = String(text || "");
    const years = s.match(/\b(?:18|19|20)\d{2}\b/g) || [];
    for (const y of years) anchors.add(y);
    const nums = s.match(/\b\d+(?:\.\d+)?%?/g) || [];
    for (const n of nums) if (n.length >= 2 || n.includes("%")) anchors.add(n);
    const words = s.match(/[A-Za-z][A-Za-z'-]{2,}/g) || [];
    for (const w of words) {
      const lw = w.toLowerCase();
      if (!/^(?:the|and|for|that|this|with|from|are|was|were|have|has|had|not|but|can|will|may|also|such|into|their|they|been|more|than|when|who|which)$/.test(lw)) {
        anchors.add(lw);
      }
    }
    return anchors;
  }

  function locateSelectionRange(paragraph, selection) {
    const p = String(paragraph || "");
    const sel = String(selection || "").replace(/\s+/g, " ").trim();
    if (!p || !sel) return null;

    // 1. Direct exact match
    let idx = p.indexOf(sel);
    if (idx !== -1) return { start: idx, end: idx + sel.length };

    // 2. Normalized (strip whitespace and inline markdown markers) match with index map
    const normMap = [];
    let normP = "";
    for (let i = 0; i < p.length; i++) {
      const ch = p[i];
      if (/[\s*_`~]/.test(ch)) continue;
      normP += ch.toLowerCase();
      normMap.push(i);
    }
    const normSel = sel.replace(/[\s*_`~]+/g, "").toLowerCase();
    if (normSel.length < 2) return null;

    let pos = normP.indexOf(normSel);
    if (pos !== -1) {
      return {
        start: normMap[pos],
        end: normMap[pos + normSel.length - 1] + 1,
      };
    }

    // 3. Head/tail probe fallback (handles minor punctuation/marker drift)
    for (const k of [16, 10, 6]) {
      if (normSel.length < k) continue;
      const head = normSel.slice(0, k);
      const tail = normSel.slice(-k);
      const sp = normP.indexOf(head);
      if (sp !== -1) {
        const lim = Math.min(normP.length, sp + Math.round(normSel.length * 1.35) + 32);
        const ep = normP.indexOf(tail, sp + Math.floor(k / 2));
        if (ep !== -1 && ep <= lim) {
          return {
            start: normMap[sp],
            end: normMap[ep + k - 1] + 1,
          };
        }
        return {
          start: normMap[sp],
          end: normMap[Math.min(normP.length - 1, sp + normSel.length - 1)] + 1,
        };
      }
    }
    return null;
  }

  function scoreSpanAlignment(toSegs, toText, relStart, relEnd, sharedAnchors, maxSpanCount) {
    const toLen = Math.max(1, toText.length);
    const midFrom = (relStart + relEnd) / 2;
    let bestI = 0;
    let bestJ = toSegs.length - 1;
    let bestScore = -Infinity;

    for (let i = 0; i < toSegs.length; i++) {
      const upper = Math.min(toSegs.length - 1, i + maxSpanCount - 1);
      for (let j = i; j <= upper; j++) {
        const s0 = toSegs[i].start / toLen;
        const e0 = toSegs[j].end / toLen;
        const inter = Math.max(0, Math.min(relEnd, e0) - Math.max(relStart, s0));
        const uni = Math.max(1e-6, Math.max(relEnd, e0) - Math.min(relStart, s0));
        const iou = inter / uni;
        const midTo = (s0 + e0) / 2;
        let score = iou * 100 + (1 - Math.abs(midFrom - midTo)) * 20;
        if (relStart <= 0.05 && i === 0) score += 12;
        if (relEnd >= 0.95 && j === toSegs.length - 1) score += 12;
        if (sharedAnchors.length > 0) {
          const spanText = toText.slice(toSegs[i].start, toSegs[j].end).toLowerCase();
          for (const a of sharedAnchors) {
            if (spanText.includes(a)) score += 35;
            else score -= 15;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestI = i;
          bestJ = j;
        }
      }
    }
    return toText.slice(toSegs[bestI].start, toSegs[bestJ].end).trim();
  }

  function alignParallelSelection(fromParagraph, toParagraph, selectedText) {
    const fromP = String(fromParagraph || "").trim();
    const toP = String(toParagraph || "").trim();
    const sel = String(selectedText || "").trim();
    if (!toP) return sel;
    if (!fromP || !sel) return toP;

    const range = locateSelectionRange(fromP, sel);
    if (!range) return toP;

    const fromLen = Math.max(1, fromP.length);
    const relStart = range.start / fromLen;
    const relEnd = range.end / fromLen;
    if (relStart <= 0.04 && relEnd >= 0.96) return toP;

    const fromSents = splitAcademicSentences(fromP);
    const toSents = splitAcademicSentences(toP);
    if (fromSents.length < 2 && toSents.length < 2) {
      if (relEnd - relStart < 0.65) {
        const fromCl = splitMajorClauses(fromP);
        const toCl = splitMajorClauses(toP);
        if (fromCl.length >= 2 && toCl.length >= 2) {
          const selAnchors = extractInvariantAnchors(sel);
          const toLower = toP.toLowerCase();
          const shared = [];
          for (const a of selAnchors) if (toLower.includes(a)) shared.push(a);
          return scoreSpanAlignment(toCl, toP, relStart, relEnd, shared, Math.min(toCl.length, 3));
        }
      }
      return toP;
    }

    // Find covered sentence indices in fromSents
    const selLen = Math.max(1, range.end - range.start);
    let fromFirst = -1;
    let fromLast = -1;
    let bestOverlapIdx = 0;
    let bestOverlap = -1;
    for (let i = 0; i < fromSents.length; i++) {
      const s = fromSents[i];
      const ov = Math.max(0, Math.min(range.end, s.end) - Math.max(range.start, s.start));
      if (ov > bestOverlap) {
        bestOverlap = ov;
        bestOverlapIdx = i;
      }
      const sLen = Math.max(1, s.end - s.start);
      if (ov > 0 && (ov / sLen >= 0.22 || ov / selLen >= 0.22)) {
        if (fromFirst === -1) fromFirst = i;
        fromLast = i;
      }
    }
    if (fromFirst === -1) {
      fromFirst = bestOverlapIdx;
      fromLast = bestOverlapIdx;
    }

    const selAnchors = extractInvariantAnchors(sel);
    const toLower = toP.toLowerCase();
    const sharedAnchors = [];
    for (const a of selAnchors) if (toLower.includes(a)) sharedAnchors.push(a);

    // Case 1: 1-to-1 sentence count match (most common in academic translations)
    if (fromSents.length === toSents.length && fromSents.length >= 2) {
      const candidate = toP.slice(toSents[fromFirst].start, toSents[fromLast].end).trim();
      const candLower = candidate.toLowerCase();
      const contradicted = sharedAnchors.some((a) => !candLower.includes(a));
      if (!contradicted) return candidate;
    }

    // Case 2: Proportional + invariant-anchor span scoring (handles merged/split sentences)
    if (toSents.length >= 2) {
      const maxSpan = Math.max(1, Math.min(toSents.length, fromLast - fromFirst + 2));
      return scoreSpanAlignment(toSents, toP, relStart, relEnd, sharedAnchors, maxSpan);
    }

    return toP;
  }

  function readAnnProp(ann, prop) {
    if (!ann) return null;
    try {
      if (ann[prop] !== undefined && ann[prop] !== null) return ann[prop];
    } catch (e) {}
    if (typeof ann.getField === "function") {
      try {
        const v = ann.getField(prop);
        if (v !== undefined && v !== null && v !== "") return v;
      } catch (e) {}
    }
    return null;
  }

  async function loadMappedAnnotations(parent, attachment, doc) {
    if (!parent) return [];
    let raw = [];
    let fetched = false;
    const mcp = global.Zotero && global.Zotero.AgentMCP;
    if (mcp && typeof mcp.getPDFAnnotations === "function") {
      try {
        const res = await mcp.getPDFAnnotations({
          itemKey: parent.key,
          attachmentKey: attachment ? attachment.key : "",
          libraryID: parent.libraryID,
        });
        if (Array.isArray(res)) {
          raw = res;
          fetched = true;
        }
      } catch (e) {
        try {
          global.Zotero.logError(e);
        } catch (_) {}
      }
    }
    if (!fetched) {
      try {
        let targetAtts = [];
        if (attachment && !attachment.deleted) {
          targetAtts = [attachment];
        } else if (typeof parent.getAttachments === "function") {
          const attIDs = parent.getAttachments() || [];
          if (attIDs.length) {
            const attItems = await global.Zotero.Items.getAsync(attIDs);
            targetAtts = (attItems || []).filter(
              (a) => a && !a.deleted && (typeof a.isFileAttachment !== "function" || a.isFileAttachment()),
            );
          }
        }
        const seen = new Set();
        for (const att of targetAtts) {
          if (typeof att.loadAllData === "function") {
            try {
              await att.loadAllData();
            } catch (_) {}
          }
          const rawList = (typeof att.getAnnotations === "function" ? att.getAnnotations() : []) || [];
          const items = [];
          const needIDs = [];
          for (const x of rawList) {
            if (x && typeof x === "object" && (x.key || x.id !== undefined)) {
              items.push(x);
            } else if (typeof x === "number" || (typeof x === "string" && /^\d+$/.test(x))) {
              needIDs.push(Number(x));
            }
          }
          if (needIDs.length) {
            const loaded = await global.Zotero.Items.getAsync(needIDs);
            if (Array.isArray(loaded)) items.push(...loaded);
          }
          for (const a of items) {
            if (!a || a.deleted || seen.has(a.key)) continue;
            seen.add(a.key);
            if (typeof a.loadAllData === "function" && a.annotationType == null) {
              try {
                await a.loadAllData();
              } catch (_) {}
            }
            let pos = null;
            try {
              const pr = readAnnProp(a, "annotationPosition");
              pos = typeof pr === "string" ? JSON.parse(pr) : pr && typeof pr === "object" ? pr : null;
            } catch (e) {}
            raw.push({
              key: a.key,
              attachmentKey: att.key,
              type: readAnnProp(a, "annotationType") || "note",
              text: readAnnProp(a, "annotationText") || "",
              comment: readAnnProp(a, "annotationComment") || "",
              color: readAnnProp(a, "annotationColor") || "#ffd400",
              pageLabel: readAnnProp(a, "annotationPageLabel") || "",
              pageIndex: pos && pos.pageIndex !== undefined ? pos.pageIndex : null,
              sortIndex: readAnnProp(a, "annotationSortIndex") || "",
              dateModified: a.dateModified,
            });
          }
        }
        raw.sort((a, b) => String(a.sortIndex || "").localeCompare(String(b.sortIndex || "")));
      } catch (e) {
        try {
          global.Zotero.logError(e);
        } catch (_) {}
      }
    }
    const map = (await Cache.readJSON(parent.key, "annotations-map.json", {})) || {};
    const { trFile } = getLangCacheFiles();
    const translations = (await Cache.readJSON(parent.key, trFile, {})) || {};
    const blockById = new Map();
    for (const b of (doc && Array.isArray(doc.blocks) && doc.blocks) || []) {
      if (b && b.id) blockById.set(b.id, b);
    }
    return (raw || []).map((ann) => {
      const m = map[ann.key] || null;
      const mapped = matchAnnotationToBlock(ann, doc, m);
      const page =
        ann.pageIndex !== null && ann.pageIndex !== undefined
          ? Number(ann.pageIndex) + 1
          : parseInt(ann.pageLabel, 10) || (m && Number(m.page)) || 1;
      const blk = mapped.blockId ? blockById.get(mapped.blockId) : null;
      const srcText = blk ? String(blk.text || "").trim() : "";
      const trText = blk && translations[blk.id] ? String(translations[blk.id]).trim() : "";
      let effTrQuote = mapped.translatedQuote || "";
      let effSrcQuote = (m && m.alignedSourceQuote) || ann.text || "";
      // Reverse alignment: native PDF highlight -> matching sentence in translation column
      if (!effTrQuote && effSrcQuote && srcText && trText) {
        effTrQuote = alignParallelSelection(srcText, trText, effSrcQuote);
      }
      // Legacy auto-repair: annotation saved the whole source paragraph while user selected one translated sentence
      if (
        effTrQuote &&
        srcText &&
        trText &&
        effSrcQuote &&
        effSrcQuote.length >= srcText.length * 0.88 &&
        effTrQuote.length <= trText.length * 0.82
      ) {
        effSrcQuote = alignParallelSelection(trText, srcText, effTrQuote);
      }
      return {
        key: ann.key,
        attachmentKey: ann.attachmentKey || (attachment ? attachment.key : ""),
        type: ann.type || "note",
        text: ann.text || "",
        highlightText: effSrcQuote,
        comment: ann.comment || "",
        color: ann.color || "#ffd400",
        page,
        blockId: mapped.blockId,
        translatedQuote: effTrQuote,
        dateModified: ann.dateModified || "",
      };
    });
  }

  async function broadcastAnnotationsForItem(parent, attachment) {
    if (!parent || !parent.key) return [];
    const entry = state.openTabs.get(parent.key);
    if (!entry) return [];
    const doc = state.docMemory.get(parent.key) || (await Cache.readJSON(parent.key, "doc.json", null));
    const list = await loadMappedAnnotations(parent, attachment, doc);
    emitToTab(parent.key, "annotations-updated", list);
    return list;
  }

  async function findPdfHighlightRects(pdfPath, pageNum, quote, sourceText, prefs) {
    if (!pdfPath) return null;
    try {
      const py = await Runner.resolveExecutable((prefs && prefs.pythonPath) || "python3");
      if (!py) return null;
      const pageIndex = Math.max(0, (parseInt(pageNum, 10) || 1) - 1);
      const pyCode = [
        "import json, re, sys",
        "import fitz",
        "pdf_path, idx_s, quote, src = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]",
        "doc = fitz.open(pdf_path)",
        "idx = int(idx_s)",
        "if idx < 0 or idx >= len(doc):",
        "    print('')",
        "    raise SystemExit(0)",
        "page = doc[idx]",
        "h = float(page.rect.height)",
        "NORM_RE = re.compile(r'[a-z0-9\\u3400-\\u9fff]')",
        "def norm_str(s):",
        "    return ''.join(NORM_RE.findall((s or '').lower()))",
        "rd = page.get_text('rawdict')",
        "chars = []",
        "boxes = []",
        "for blk in rd.get('blocks', []):",
        "    if blk.get('type') != 0: continue",
        "    for line in blk.get('lines', []):",
        "        for span in line.get('spans', []):",
        "            for ch in span.get('chars', []):",
        "                c = (ch.get('c') or '').lower()",
        "                bb = ch.get('bbox')",
        "                if not bb or not NORM_RE.match(c): continue",
        "                chars.append(c)",
        "                boxes.append(bb)",
        "full = ''.join(chars)",
        "def match_span(target):",
        "    nt = norm_str(target)",
        "    if len(nt) < 4 or not full: return None",
        "    pos = full.find(nt)",
        "    if pos != -1: return (pos, pos + len(nt))",
        "    for k in (20, 14, 10, 7):",
        "        if len(nt) < k: continue",
        "        head = nt[:k]",
        "        tail = nt[-k:]",
        "        sp = full.find(head)",
        "        if sp != -1:",
        "            lim = min(len(full), sp + int(len(nt) * 1.45) + 45)",
        "            ep = full.find(tail, sp + k // 2, lim)",
        "            if ep != -1: return (sp, ep + k)",
        "            return (sp, min(len(full), sp + len(nt)))",
        "    step = 8",
        "    for i in range(0, max(1, len(nt) - 10), step):",
        "        seg = nt[i:i+12]",
        "        if len(seg) < 6: continue",
        "        sp = full.find(seg)",
        "        if sp != -1: return (sp, min(len(full), sp + max(len(seg), min(len(nt), 80))))",
        "    return None",
        "def boxes_to_lines(sub_boxes):",
        "    lines = []",
        "    for bb in sub_boxes:",
        "        x0, y0, x1, y1 = map(float, bb)",
        "        cy = (y0 + y1) / 2.0",
        "        if lines and abs(cy - lines[-1][4]) <= 6.5 and x0 >= lines[-1][0] - 25:",
        "            l = lines[-1]",
        "            l[0] = min(l[0], x0); l[1] = min(l[1], y0); l[2] = max(l[2], x1); l[3] = max(l[3], y1)",
        "            l[4] = (l[1] + l[3]) / 2.0",
        "        else:",
        "            lines.append([x0, y0, x1, y1, cy])",
        "    return lines",
        "lines = []",
        "span = match_span(quote) or (match_span(src) if src else None)",
        "if span:",
        "    lines = boxes_to_lines(boxes[span[0]:span[1]])",
        "if not lines:",
        "    hits = []",
        "    for cand in (quote, src):",
        "        if not cand: continue",
        "        for cl in re.split(r'[，。；！？,.;\\n]+', cand):",
        "            cl = cl.strip()",
        "            if len(cl) >= 6:",
        "                hits.extend(page.search_for(cl[:32]))",
        "            if len(hits) >= 14: break",
        "        if hits: break",
        "    seen = set()",
        "    for r in hits[:20]:",
        "        key = (round(r.x0, 1), round(r.y0, 1), round(r.x1, 1), round(r.y1, 1))",
        "        if key in seen: continue",
        "        seen.add(key)",
        "        lines.append([float(r.x0), float(r.y0), float(r.x1), float(r.y1), (float(r.y0)+float(r.y1))/2.0])",
        "if not lines:",
        "    print('')",
        "    raise SystemExit(0)",
        "pdf_rects = [[round(l[0], 2), round(h - l[3], 2), round(l[2], 2), round(h - l[1], 2)] for l in lines[:32]]",
        "top_y = int(min(l[1] for l in lines))",
        "print(json.dumps({'rects': pdf_rects, 'topOffset': top_y}))",
      ].join("\n");
      const res = await Runner.runRawProcess({
        command: py,
        args: ["-c", pyCode, pdfPath, String(pageIndex), String(quote || "").slice(0, 1200), String(sourceText || "").slice(0, 1800)],
        timeoutMs: 5500,
      });
      if (res.exitCode !== 0) return null;
      const raw = String(res.stdout || "").trim();
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.rects) && parsed.rects.length ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  async function attachNoteToPDF({
    parent,
    attachment,
    doc,
    quote = "",
    translatedQuote = "",
    isTranslation = false,
    comment = "",
    page = 0,
    blockId = "",
    color = "#ffd400",
  }) {
    if (!parent) throw new Error("未找到对应文献条目");
    const block = doc && Array.isArray(doc.blocks) && blockId ? doc.blocks.find((b) => b && b.id === blockId) : null;
    const effPage = Number(page) || (block && Number(block.page)) || 1;
    const sourceText = block ? String(block.text || "").trim() : "";
    const treatAsTranslation =
      Boolean(isTranslation) || (Boolean(sourceText) && Boolean(quote) && !isChineseHeavy(sourceText) && isChineseHeavy(quote));

    // Translated selections map to the aligned corresponding sentence(s) in the original paragraph
    let targetForPdf = quote || sourceText;
    if (treatAsTranslation && sourceText) {
      let trBlockText = "";
      if (block && block.id) {
        try {
          const { trFile } = getLangCacheFiles();
          const trMap = (await Cache.readJSON(parent.key, trFile, {})) || {};
          trBlockText = String(trMap[block.id] || "").trim();
        } catch (e) {}
      }
      targetForPdf = trBlockText && quote ? alignParallelSelection(trBlockText, sourceText, quote) || sourceText : sourceText;
    }
    const effTranslatedQuote = translatedQuote || (treatAsTranslation ? quote : "");

    let pdfPath = (doc && doc.pdfPath) || "";
    if (!pdfPath && attachment && typeof attachment.getFilePathAsync === "function") {
      try {
        pdfPath = await attachment.getFilePathAsync();
      } catch (e) {}
    }
    const loc = await findPdfHighlightRects(pdfPath, effPage, targetForPdf, sourceText, Prefs.getAll());
    const textForAnn = String(targetForPdf || sourceText.slice(0, 300) || "").trim();
    const mcp = global.Zotero && global.Zotero.AgentMCP;
    let res = null;
    if (mcp && typeof mcp.createPDFAnnotation === "function") {
      res = await mcp.createPDFAnnotation({
        itemKey: parent.key,
        attachmentKey: attachment ? attachment.key : "",
        libraryID: parent.libraryID,
        page: effPage,
        text: textForAnn,
        comment: String(comment || "").trim(),
        color,
        rects: loc ? loc.rects : null,
        topOffset: loc ? loc.topOffset : 0,
      });
    } else {
      if (!attachment) throw new Error("未找到 PDF 附件");
      const pageIndex = Math.max(0, effPage - 1);
      const hasRects = Boolean(loc && Array.isArray(loc.rects) && loc.rects.length);
      const safeColor = /^#[0-9a-fA-F]{6}$/.test(String(color || "")) ? String(color).toLowerCase() : "#ffd400";
      const ann = new global.Zotero.Item("annotation");
      ann.libraryID = attachment.libraryID;
      ann.parentItemID = attachment.id;
      ann.annotationType = hasRects ? "highlight" : "note";
      ann.annotationColor = safeColor;
      const rawText = textForAnn.slice(0, 4000);
      const rawComment = String(comment || "").trim();
      if (hasRects) {
        ann.annotationText = rawText;
        ann.annotationComment = rawComment;
      } else {
        ann.annotationComment = rawText && rawComment ? `> ${rawText}\n\n${rawComment}` : rawComment || rawText;
      }
      ann.annotationPageLabel = String(pageIndex + 1);
      ann.annotationPosition = JSON.stringify({ pageIndex, rects: hasRects ? loc.rects : [[48, 720, 72, 744]] });
      ann.annotationSortIndex = `${String(pageIndex).padStart(5, "0")}|${String(Math.max(0, Math.round(Number(loc && loc.topOffset) || 0))).padStart(6, "0")}|00000`;
      await ann.saveTx();
      res = {
        key: ann.key,
        attachmentKey: attachment.key,
        type: ann.annotationType,
        page: pageIndex + 1,
        color: safeColor,
        text: hasRects ? rawText : "",
        comment: ann.annotationComment,
      };
    }

    const effBlockId = (block && block.id) || blockId || "";
    try {
      const map = (await Cache.readJSON(parent.key, "annotations-map.json", {})) || {};
      map[res.key] = {
        blockId: effBlockId,
        translatedQuote: effTranslatedQuote,
        alignedSourceQuote: treatAsTranslation ? targetForPdf : "",
        page: res.page,
      };
      await Cache.writeJSON(parent.key, "annotations-map.json", map);
    } catch (e) {}

    const list = await broadcastAnnotationsForItem(parent, attachment);
    return Object.assign({}, res, { blockId: effBlockId, annotations: list });
  }

  function getActiveOpenReaderItem(win) {
    try {
      const Zotero_Tabs = win && win.Zotero_Tabs;
      if (Zotero_Tabs && Zotero_Tabs.selectedID && global.Zotero.Reader) {
        const reader = global.Zotero.Reader.getByTabID(Zotero_Tabs.selectedID);
        if (reader && reader.itemID) {
          const it = global.Zotero.Items.get(reader.itemID);
          if (it) return resolveRegularAndAttachment(it).parent;
        }
        const mappedKey = state.tabToItemKey.get(Zotero_Tabs.selectedID);
        if (mappedKey) {
          const entry = state.openTabs.get(mappedKey);
          if (entry && entry.parent) return entry.parent;
          if (state.activeAgentItem && state.activeAgentItem.key === mappedKey) {
            return state.activeAgentItem;
          }
        }
      }
    } catch (e) {}
    return null;
  }

  function getActiveReaderOrSelectedItem(win) {
    const openItem = getActiveOpenReaderItem(win);
    if (openItem) return openItem;
    try {
      const pane = global.Zotero.getActiveZoteroPane && global.Zotero.getActiveZoteroPane();
      const items = pane && pane.getSelectedItems ? pane.getSelectedItems() : [];
      if (items && items[0]) return resolveRegularAndAttachment(items[0]).parent;
    } catch (e) {}
    return null;
  }

  function isWindowsHost() {
    try {
      if (global.Zotero && typeof global.Zotero.isWin === "boolean") return global.Zotero.isWin;
    } catch (e) {}
    try {
      if (typeof process !== "undefined" && process && process.platform) {
        return process.platform === "win32";
      }
    } catch (e) {}
    try {
      const Cc = global.Components && global.Components.classes;
      const Ci = global.Components && global.Components.interfaces;
      if (Cc && Ci && Cc["@mozilla.org/xre/app-info;1"]) {
        const os = Cc["@mozilla.org/xre/app-info;1"].getService(Ci.nsIXULRuntime).OS;
        if (os) return /^win/i.test(os);
      }
    } catch (e) {}
    try {
      const plat = global.navigator && global.navigator.platform;
      if (plat) return /^win/i.test(plat);
    } catch (e) {}
    return false;
  }

  function clampAgentPanelWidth(win, rawWidth) {
    let winW = 1280;
    try {
      const iw = win && Number(win.innerWidth);
      if (Number.isFinite(iw) && iw >= 400) winW = iw;
    } catch (e) {}
    const parsed = Number(rawWidth);
    if (!isWindowsHost()) {
      // macOS / non-Windows: allow up to half the window width (50%).
      const maxAllowed = Math.max(280, Math.floor(winW * 0.5));
      const base = Number.isFinite(parsed) && parsed > 0 ? parsed : 380;
      return Math.round(Math.max(280, Math.min(maxAllowed, base)));
    }
    // Windows: cap panel width tighter to avoid overlapping Zotero's minimum-width panes.
    const maxAllowed = Math.max(260, Math.min(520, Math.floor(winW * 0.36)));
    const base = Number.isFinite(parsed) && parsed > 0 ? parsed : 360;
    return Math.round(Math.max(260, Math.min(maxAllowed, base)));
  }

  function applyHostFlexShrink(doc, active) {
    if (!doc) return;
    const STYLE_ID = "az-host-layout-style";
    try {
      const existing = doc.getElementById(STYLE_ID);
      if (!isWindowsHost() || !active) {
        if (existing && typeof existing.remove === "function") existing.remove();
        return;
      }
      if (existing) return;
      const style = doc.createElementNS
        ? doc.createElementNS("http://www.w3.org/1999/xhtml", "style")
        : doc.createElement("style");
      style.id = STYLE_ID;
      style.textContent = [
        "#zotero-pane-stack > hbox { min-width: 0 !important; overflow: hidden !important; }",
        "#tabs-deck { min-width: 0 !important; flex: 1 1 0px !important; overflow: hidden !important; }",
        ":is(#zotero-collections-pane, .zotero-collections-pane) { min-width: 140px !important; }",
        ":is(#zotero-items-pane-container, .zotero-items-pane-container, #zotero-items-pane, .zotero-items-pane) { min-width: 240px !important; }",
        ":is(#zotero-items-toolbar, .zotero-items-toolbar) { min-width: 0 !important; overflow: hidden !important; }",
        ":is(#zotero-tb-search, .zotero-tb-search) { min-width: 100px !important; flex: 1 1 100px !important; }",
        "#zotero-context-pane { min-width: 0 !important; }",
      ].join("\n");
      const target = doc.head || doc.documentElement;
      if (target && typeof target.appendChild === "function") {
        target.appendChild(style);
      }
    } catch (e) {}
  }

  function revealAgentIframe(iframe) {
    try {
      if (!iframe || !iframe.style) return;
      iframe.style.opacity = "1";
      global.setTimeout(() => {
        try {
          if (iframe && iframe.style) {
            iframe.style.transition = "";
            iframe.style.opacity = "";
          }
        } catch (e) {}
      }, 220);
    } catch (e) {}
  }

  function ensureAgentPanel(win) {
    const doc = win && win.document;
    if (!doc) return null;
    let panel = doc.getElementById("az-agent-panel");
    if (panel) return panel;

    const ctxBox = doc.getElementById("zotero-context-pane");
    const hostParent = ctxBox && ctxBox.parentNode;
    if (!hostParent) return null;

    const isWin = isWindowsHost();
    const splitter = doc.createXULElement("splitter");
    splitter.id = "az-agent-splitter";
    splitter.setAttribute("orient", "horizontal");
    splitter.setAttribute("collapse", "none");
    splitter.setAttribute("collapsed", "true");
    splitter.style.cssText = "width:6px;min-width:6px;flex:0 0 6px;position:relative;z-index:26;background:transparent;cursor:col-resize;border:0;border-left:1px solid rgba(127,127,127,0.16);margin:0;padding:0;box-sizing:border-box;";

    panel = doc.createXULElement("vbox");
    panel.id = "az-agent-panel";
    panel.setAttribute("collapsed", "true");
    const width = clampAgentPanelWidth(win, Prefs.get("agentPanelWidth"));
    panel.setAttribute("width", String(width));
    panel.style.cssText = isWin
      ? `min-width:260px;max-width:36vw;width:${width}px;flex:0 0 ${width}px;position:relative;z-index:25;isolation:isolate;margin:0;overflow:hidden;box-sizing:border-box;`
      : `min-width:280px;max-width:50vw;width:${width}px;flex:0 0 ${width}px;overflow:hidden;box-sizing:border-box;`;

    splitter.addEventListener("mouseenter", () => {
      splitter.style.background = "rgba(127, 127, 127, 0.22)";
    });
    splitter.addEventListener("mouseleave", () => {
      if (!splitter.dataset.azDragging) splitter.style.background = "transparent";
    });
    splitter.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      const startX = ev.screenX;
      const rect = panel.getBoundingClientRect();
      const startW = clampAgentPanelWidth(win, (rect && rect.width) || Prefs.get("agentPanelWidth"));
      let latestW = startW;
      splitter.dataset.azDragging = "1";
      splitter.style.background = "rgba(127, 127, 127, 0.35)";
      const prevPE = iframe.style.pointerEvents;
      iframe.style.pointerEvents = "none";

      const onMove = (moveEv) => {
        moveEv.preventDefault();
        const delta = startX - moveEv.screenX;
        latestW = clampAgentPanelWidth(win, startW + delta);
        panel.style.width = `${latestW}px`;
        panel.style.flexBasis = `${latestW}px`;
        panel.setAttribute("width", String(latestW));
      };
      const onUp = () => {
        delete splitter.dataset.azDragging;
        splitter.style.background = "transparent";
        iframe.style.pointerEvents = prevPE || "";
        win.removeEventListener("mousemove", onMove, true);
        win.removeEventListener("mouseup", onUp, true);
        const minPersistW = isWindowsHost() ? 260 : 280;
        if (latestW >= minPersistW) Prefs.set("agentPanelWidth", latestW);
      };
      win.addEventListener("mousemove", onMove, true);
      win.addEventListener("mouseup", onUp, true);
    });

    const initTheme = resolveReadingTheme(win);
    const initBg = getThemeSurfaceBg(initTheme);
    const iframe = doc.createElementNS("http://www.w3.org/1999/xhtml", "iframe");
    iframe.id = "az-agent-iframe";
    iframe.setAttribute("flex", "1");
    iframe.style.cssText = `width:100%;height:100%;border:0;display:block;flex:1;min-height:0;background:${initBg};opacity:0;transition:opacity 160ms ease;`;
    iframe.addEventListener("load", () => revealAgentIframe(iframe), true);

    const ps = getPanelState(win, true);
    const bridge = createAgentPanelBridge(win);
    if (ps) {
      ps.bridge = bridge;
      ps.iframe = iframe;
    }
    state.agentPanelBridge = bridge;
    state.agentPanelIframe = iframe;
    state.activeAgentWin = win;

    const panelURL =
      (state.chromeReady
        ? "chrome://agent-zotero/content/agent.html"
        : state.rootURI + "content/agent.html") +
      `?v=${encodeURIComponent(state.version)}-xplat8&theme=${encodeURIComponent(initTheme)}`;
    iframe.dataset.azPendingSrc = panelURL;
    panel.style.background = initBg;
    panel.appendChild(iframe);

    hostParent.appendChild(splitter);
    hostParent.appendChild(panel);
    return panel;
  }

  function getThemeSurfaceBg(theme) {
    if (theme === "black") return "#0c0c0c";
    if (theme === "dark") return "#191919";
    if (theme === "sepia") return "#f7f1e3";
    return "#ffffff";
  }

  async function getDetectedCLIsCached(prefs, force = false) {
    const now = Date.now();
    if (!force && state.detectedCLIsCache && now - state.detectedCLIsCache.ts < 60000) {
      return state.detectedCLIsCache.data;
    }
    const data = await Runner.detectCLIs(prefs);
    state.detectedCLIsCache = { ts: now, data };
    return data;
  }

  function cancelAgentPanelAnim(win = null) {
    if (win) {
      const ps = getPanelState(win, false);
      if (ps && ps.animTimer) {
        try {
          global.clearTimeout(ps.animTimer);
        } catch (e) {}
        ps.animTimer = null;
      }
      return;
    }
    if (state.agentPanels) {
      for (const ps of state.agentPanels.values()) {
        if (ps && ps.animTimer) {
          try {
            global.clearTimeout(ps.animTimer);
          } catch (e) {}
          ps.animTimer = null;
        }
      }
    }
    if (state.agentPanelAnimTimer) {
      try {
        global.clearTimeout(state.agentPanelAnimTimer);
      } catch (e) {}
      state.agentPanelAnimTimer = null;
    }
  }

  async function hydrateAgentPanel(resolved, item, iframe, opts = {}) {
    const ownerWin = (opts && opts.ownerWin) || state.activeAgentWin || global.Zotero.getMainWindow();
    const ps = getPanelState(ownerWin, true);
    const fromLibraryPage = Boolean(opts && opts.fromLibraryPage);
    if (!fromLibraryPage) {
      if (ps) ps.pendingBatchParsePrompt = null;
      if (!state.activeAgentWin || ownerWin === state.activeAgentWin) {
        state.pendingBatchParsePrompt = null;
      }
    }
    // First open: mount iframe.src only AFTER the slide animation finishes so nothing stutters
    if (iframe && !iframe.getAttribute("src") && iframe.dataset && iframe.dataset.azPendingSrc) {
      const pendingUrl = iframe.dataset.azPendingSrc;
      delete iframe.dataset.azPendingSrc;
      iframe.setAttribute("src", pendingUrl);
      global.setTimeout(() => revealAgentIframe(iframe), 220);
      if (fromLibraryPage) {
        maybePromptBatchParseOnLibraryOpen(ownerWin, resolved).catch((e) => {
          try { global.Zotero.logError(e); } catch (_) {}
        });
      } else if (resolved && !resolved.isVirtualScope) {
        const { attachment } = resolveRegularAndAttachment(item || resolved);
        if (attachment) {
          global.setTimeout(() => {
            ensurePreparedInBackground(resolved, attachment);
          }, 120);
        }
      }
      return;
    }
    if (resolved) {
      const isVirtual = Boolean(resolved.isVirtualScope);
      const { attachment } = isVirtual ? { attachment: null } : resolveRegularAndAttachment(item || resolved);
      const { data: sessionData, session } = await getActiveSessionObj(resolved.key);
      // Guard against stale async hydration when user rapidly clicks across collections
      if (ps && ps.activeItem && ps.activeItem.key !== resolved.key) return;
      const running = state.activeRuns.has(`sb:${resolved.key}:${session.id}`);
      const baseCiteIndex = isVirtual
        ? { isVirtualScope: true, blocks: {}, pageToBlock: {}, order: [], totalPages: 0 }
        : await getCiteIndex(resolved.key);
      const citeIndex = await attachCitedItemTitles(baseCiteIndex, session.messages || [], resolved.libraryID);
      if (ps && ps.activeItem && ps.activeItem.key !== resolved.key) return;
      const extra = {
        citeIndex,
        sessions: buildSessionSummaries(resolved.key, sessionData),
        activeSessionId: sessionData.activeId,
        streaming: running,
        statusText: running ? "思考中…" : "已就绪",
        libraryScope: isVirtual ? resolved.scopeKind : Prefs.get("libraryScope") || "item",
        batchParse: getBatchParseSnapshot(),
      };
      if (!fromLibraryPage) {
        extra.batchParsePrompt = null;
      }
      const pq = (ps && ps.pendingQuote) || (!ps && state.pendingAgentQuote);
      if (pq && pq.quote && (!pq.itemKey || pq.itemKey === resolved.key)) {
        extra.pendingQuote = pq.quote;
      }
      pushAgentPanelUpdate(resolved, session.messages || [], extra, ownerWin);
      if (fromLibraryPage) {
        maybePromptBatchParseOnLibraryOpen(ownerWin, resolved).catch((e) => {
          try { global.Zotero.logError(e); } catch (_) {}
        });
      } else if (attachment) {
        ensurePreparedInBackground(resolved, attachment);
      }
    } else {
      const extra = {
        sessions: [],
        activeSessionId: "",
        streaming: false,
        statusText: "已就绪",
        batchParse: getBatchParseSnapshot(),
      };
      if (!fromLibraryPage) extra.batchParsePrompt = null;
      pushAgentPanelUpdate(null, [], extra, ownerWin);
      if (fromLibraryPage) {
        maybePromptBatchParseOnLibraryOpen(ownerWin).catch((e) => {
          try { global.Zotero.logError(e); } catch (_) {}
        });
      }
    }
  }

  function getActiveReaderTabKey(win) {
    try {
      const selID = win && win.Zotero_Tabs && win.Zotero_Tabs.selectedID;
      if (!selID) return "";
      const k = state.tabToItemKey.get(selID);
      return k && state.openTabs.has(k) ? k : "";
    } catch (e) {
      return "";
    }
  }

  function resetAgentPanelInlineStyles(panel) {
    if (!panel || !panel.style) return;
    const isWin = isWindowsHost();
    panel.style.transition = "";
    panel.style.transform = "";
    panel.style.opacity = "";
    panel.style.willChange = "";
    panel.style.position = isWin ? "relative" : "";
    panel.style.top = "";
    panel.style.right = "";
    panel.style.bottom = "";
    panel.style.left = "";
    panel.style.height = "";
    panel.style.zIndex = isWin ? "25" : "";
    panel.style.pointerEvents = "";
    panel.style.margin = isWin ? "0" : "";
    panel.style.minWidth = isWin ? "260px" : "280px";
    panel.style.maxWidth = isWin ? "36vw" : "50vw";
    panel.style.flexGrow = "0";
    panel.style.flexShrink = "0";
    panel.style.isolation = isWin ? "isolate" : "";
  }

  function syncLibraryToolbarBtnState(win, isOpen) {
    try {
      const doc = win && win.document;
      if (!doc) return;
      const btns = [];
      if (typeof doc.querySelectorAll === "function") {
        doc.querySelectorAll(".az-lib-companion-btn").forEach((el) => btns.push(el));
      }
      const fallbackBtn = doc.getElementById("az-library-companion-btn");
      if (fallbackBtn && !btns.includes(fallbackBtn)) btns.push(fallbackBtn);
      for (const btn of btns) {
        if (isOpen) btn.setAttribute("checked", "true");
        else btn.removeAttribute("checked");
        if (btn.style) {
          btn.style.background = isOpen ? "rgba(204, 41, 54, 0.14)" : "";
          btn.style.color = isOpen ? "#cc2936" : "";
        }
      }
    } catch (e) {}
  }

  async function openAgentPanel(item, ownerWin, opts = {}) {
    const win = ownerWin || global.Zotero.getMainWindow();
    if (!win) return;
    const panel = ensureAgentPanel(win);
    if (!panel) return;
    const ps = getPanelState(win, true);
    const splitter = win.document.getElementById("az-agent-splitter");
    const iframe = win.document.getElementById("az-agent-iframe") || (ps && ps.iframe);
    const resolved = item
      ? resolveRegularAndAttachment(item).parent
      : getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win, getActiveLibraryView(win));
    if (resolved) {
      setWindowActiveItem(win, resolved);
      if (resolved.isVirtualScope && opts && opts.forceScope && resolved.scopeKind) {
        Prefs.set("libraryScope", resolved.scopeKind);
      }
      if (opts && opts.pendingQuote && opts.pendingQuote.text) {
        const pq = { itemKey: resolved.key, quote: opts.pendingQuote };
        if (ps) ps.pendingQuote = pq;
        state.pendingAgentQuote = pq;
      }
    }
    syncLibraryToolbarBtnState(win, true);
    applyHostFlexShrink(win.document, true);
    const wasCollapsed =
      Boolean(panel.collapsed) ||
      panel.getAttribute("collapsed") === "true" ||
      (panel.dataset && panel.dataset.azClosing === "1");
    cancelAgentPanelAnim(win);
    if (panel.dataset) delete panel.dataset.azClosing;
    const hydrateOpts = Object.assign({}, opts, { ownerWin: win });

    if (wasCollapsed) {
      const mySeq = ps ? ++ps.animSeq : ++state.agentPanelAnimSeq;
      const activeReaderKey = getActiveReaderTabKey(win);
      if (activeReaderKey) emitToTab(activeReaderKey, "panel-resize-begin", {});
      const isWin = isWindowsHost();
      const targetW = clampAgentPanelWidth(win, Prefs.get("agentPanelWidth"));
      resetAgentPanelInlineStyles(panel);
      panel.style.background = getThemeSurfaceBg(resolveReadingTheme(win));
      panel.style.transition = "none";
      panel.style.minWidth = isWin ? "260px" : "280px";
      panel.style.maxWidth = isWin ? "36vw" : "50vw";
      panel.style.width = `${targetW}px`;
      panel.style.flex = `0 0 ${targetW}px`;
      panel.setAttribute("width", String(targetW));
      panel.style.opacity = "0";
      panel.style.transform = "translate3d(100%, 0, 0)";
      panel.style.willChange = "transform, opacity";
      panel.collapsed = false;
      panel.removeAttribute("collapsed");
      if (splitter) {
        splitter.collapsed = false;
        splitter.removeAttribute("collapsed");
      }
      try {
        void panel.offsetWidth;
      } catch (e) {}
      await new Promise((resolveAnim) => {
        const runOpen = () => {
          if (activeReaderKey) emitToTab(activeReaderKey, "panel-resize-commit", { duration: 320 });
          panel.style.transition =
            "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)";
          panel.style.transform = "translate3d(0, 0, 0)";
          panel.style.opacity = "1";
          const timer = global.setTimeout(() => {
            if (ps) ps.animTimer = null;
            else state.agentPanelAnimTimer = null;
            if (mySeq === (ps ? ps.animSeq : state.agentPanelAnimSeq)) {
              resetAgentPanelInlineStyles(panel);
            }
            resolveAnim();
          }, 330);
          if (ps) ps.animTimer = timer;
          else state.agentPanelAnimTimer = timer;
        };
        if (typeof win.requestAnimationFrame === "function") win.requestAnimationFrame(runOpen);
        else runOpen();
      });
      if (mySeq !== (ps ? ps.animSeq : state.agentPanelAnimSeq)) return;
      await hydrateAgentPanel(resolved, item, iframe, hydrateOpts);
    } else {
      resetAgentPanelInlineStyles(panel);
      panel.collapsed = false;
      panel.removeAttribute("collapsed");
      if (splitter) {
        splitter.collapsed = false;
        splitter.removeAttribute("collapsed");
      }
      await hydrateAgentPanel(resolved, item, iframe, hydrateOpts);
    }
  }

  function setAgentPanelWidth(px, ownerWin) {
    const win = ownerWin || state.activeAgentWin || global.Zotero.getMainWindow();
    const next = clampAgentPanelWidth(win, px);
    Prefs.set("agentPanelWidth", next);
    try {
      const panel = win && win.document && win.document.getElementById("az-agent-panel");
      if (panel) {
        panel.setAttribute("width", String(next));
        panel.style.width = `${next}px`;
        panel.style.flexBasis = `${next}px`;
      }
    } catch (e) {}
    return next;
  }

  function closeAgentPanel(ownerWin) {
    const win = ownerWin || state.activeAgentWin || global.Zotero.getMainWindow();
    if (!win || !win.document) return;
    const panel = win.document.getElementById("az-agent-panel");
    const splitter = win.document.getElementById("az-agent-splitter");
    if (!panel) return;
    if (panel.collapsed || panel.getAttribute("collapsed") === "true") {
      if (splitter) splitter.collapsed = true;
      syncLibraryToolbarBtnState(win, false);
    applyHostFlexShrink(win.document, false);
      return;
    }
    if (panel.dataset && panel.dataset.azClosing === "1") return;
    syncLibraryToolbarBtnState(win, false);
    applyHostFlexShrink(win.document, false);
    const ps = getPanelState(win, true);
    const mySeq = ps ? ++ps.animSeq : ++state.agentPanelAnimSeq;
    cancelAgentPanelAnim(win);
    if (panel.dataset) panel.dataset.azClosing = "1";

    let rect = null;
    try {
      rect = panel.getBoundingClientRect();
    } catch (e) {}
    const curW = clampAgentPanelWidth(win, (rect && rect.width) || Prefs.get("agentPanelWidth"));
    const topPx = rect && rect.top >= 0 ? Math.round(rect.top) : 0;
    const heightPx = rect && rect.height > 0 ? Math.round(rect.height) : 0;

    // Snapshot reader col rects BEFORE removing sidebar from flex flow
    const activeReaderKey = getActiveReaderTabKey(win);
    if (activeReaderKey) emitToTab(activeReaderKey, "panel-resize-begin", {});

    // Take panel out of flow immediately so reader expands underneath in ONE single layout pass (zero gap!)
    panel.style.transition = "none";
    panel.style.position = "fixed";
    panel.style.top = `${topPx}px`;
    panel.style.right = "0px";
    panel.style.width = `${curW}px`;
    if (heightPx > 0) panel.style.height = `${heightPx}px`;
    else panel.style.bottom = "0px";
    panel.style.margin = "0";
    panel.style.zIndex = "99";
    panel.style.pointerEvents = "none";
    panel.style.opacity = "1";
    panel.style.transform = "translate3d(0, 0, 0)";
    panel.style.willChange = "transform, opacity";
    if (splitter) {
      splitter.collapsed = true;
      splitter.setAttribute("collapsed", "true");
    }
    try {
      void panel.offsetWidth;
    } catch (e) {}
    const runClose = () => {
      if (activeReaderKey) emitToTab(activeReaderKey, "panel-resize-commit", { duration: 300 });
      panel.style.transition =
        "transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      panel.style.transform = "translate3d(100%, 0, 0)";
      panel.style.opacity = "0";
      const timer = global.setTimeout(() => {
        if (ps) ps.animTimer = null;
        else state.agentPanelAnimTimer = null;
        if (mySeq !== (ps ? ps.animSeq : state.agentPanelAnimSeq)) return;
        if (panel.dataset) delete panel.dataset.azClosing;
        panel.collapsed = true;
        panel.setAttribute("collapsed", "true");
        resetAgentPanelInlineStyles(panel);
        panel.style.width = `${curW}px`;
        panel.style.minWidth = isWindowsHost() ? "260px" : "280px";
      }, 310);
      if (ps) ps.animTimer = timer;
      else state.agentPanelAnimTimer = timer;
    };
    if (typeof win.requestAnimationFrame === "function") win.requestAnimationFrame(runClose);
    else runClose();
  }

  function renderSidebarSection({ doc, body, item }) {
    injectStylesheet(doc, "agent-zotero-sidebar-css", getURI("content", "sidebar.css"));
    const { parent, attachment } = resolveRegularAndAttachment(item);
    body.textContent = "";
    if (!parent) return;

    const root = createEl(doc, "div", "az-launcher");
    const desc = createEl(
      doc,
      "div",
      "az-launcher-sub",
      "使用独立全高伴读侧栏或沉浸式双语对照阅读页。",
    );
    root.appendChild(desc);

    const row = createEl(doc, "div", "az-launcher-btns");
    const openAgentBtn = createEl(doc, "button", "az-lbtn az-lbtn-primary");
    openAgentBtn.type = "button";
    openAgentBtn.appendChild(createIconSpan(doc, "az-btn-icon"));
    openAgentBtn.appendChild(doc.createTextNode("独立伴读侧栏"));
    openAgentBtn.addEventListener("click", () => openAgentPanel(parent));
    row.appendChild(openAgentBtn);

    const openMdBtn = createEl(doc, "button", "az-lbtn az-lbtn-alt", "全文");
    openMdBtn.type = "button";
    openMdBtn.disabled = !attachment;
    openMdBtn.addEventListener("click", () => openMarkdownReader(parent));
    row.appendChild(openMdBtn);

    root.appendChild(row);
    body.appendChild(root);
  }

  function registerItemPaneSection() {
    if (!global.Zotero.ItemPaneManager || typeof global.Zotero.ItemPaneManager.registerSection !== "function") {
      return;
    }
    try {
      state.registeredPaneID = global.Zotero.ItemPaneManager.registerSection({
        paneID: PANE_ID,
        pluginID: state.id,
        header: {
          l10nID: "agent-zotero-pane-header",
          icon: getURI("icons", "icon-16.svg"),
        },
        sidenav: {
          l10nID: "agent-zotero-pane-sidenav",
          icon: getURI("icons", "icon-20.svg"),
        },
        onItemChange: ({ item, setEnabled }) => {
          setEnabled(Boolean(item && (item.isRegularItem() || item.isAttachment())));
        },
        onRender: (args) => renderSidebarSection(args),
        onDestroy: ({ item }) => {
          const { parent } = resolveRegularAndAttachment(item);
          if (parent) state.sidebarInstances.delete(parent.key);
        },
      });
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  /* ================= Reader Hooks (Popup, Toolbar, ContextMenu) ================= */

  function getReaderItem(reader) {
    try {
      if (reader && reader.itemID) return global.Zotero.Items.get(reader.itemID);
    } catch (e) {}
    return null;
  }

  async function openRightCompanionPane(reader, opts = {}) {
    const win = (reader && reader._window) || global.Zotero.getMainWindow();
    const item = reader ? getReaderItem(reader) : null;
    if (opts && opts.toggle && !opts.pendingQuote && isAgentPanelOpen(win)) {
      closeAgentPanel(win);
      return false;
    }
    await openAgentPanel(item, win, opts);
    return true;
  }

  function bindInstantButtonAction(btn, action, { secondaryEvent = "click" } = {}) {
    let suppressNext = false;
    let resetTimer = null;
    const clearSuppress = () => {
      suppressNext = false;
      if (resetTimer) {
        try { global.clearTimeout(resetTimer); } catch (e) {}
        resetTimer = null;
      }
    };
    btn.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      try { btn.classList && btn.classList.remove("active-pseudo-class-"); } catch (e) {}
      suppressNext = true;
      if (resetTimer) {
        try { global.clearTimeout(resetTimer); } catch (e) {}
      }
      resetTimer = global.setTimeout(clearSuppress, 350);
      action();
    });
    btn.addEventListener(secondaryEvent, (ev) => {
      if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
      if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
      try { btn.classList && btn.classList.remove("active-pseudo-class-"); } catch (e) {}
      if (suppressNext) {
        clearSuppress();
        return;
      }
      action();
    });
  }

  function createToolbarGroup(doc, reader, item) {
    const ownerWin = (reader && reader._window) || null;
    const group = doc.createElement("div");
    group.className = "az-toolbar-group";
    group.dataset.agentZotero = "1";
    group.style.cssText =
      "display:inline-flex;flex-direction:row;flex-wrap:nowrap;align-items:center;gap:5px;white-space:nowrap;flex-shrink:0;-moz-window-dragging:no-drag;app-region:no-drag;";
    syncDarkAttr(doc, group);

    const mdBtn = doc.createElement("button");
    mdBtn.type = "button";
    mdBtn.className = "cc-toolbar-btn";
    mdBtn.appendChild(createIconSpan(doc, "az-btn-icon", AZ_ICON_SVG));
    const mdLbl = doc.createElement("span");
    mdLbl.textContent = "全文";
    mdBtn.appendChild(mdLbl);
    bindInstantButtonAction(mdBtn, () => openMarkdownReader(item, { ownerWin }));
    group.appendChild(mdBtn);

    const chatBtn = doc.createElement("button");
    chatBtn.type = "button";
    chatBtn.className = "cc-toolbar-btn cc-toolbar-chat-btn";
    chatBtn.appendChild(createIconSpan(doc, "az-btn-icon", AZ_CHAT_ICON_SVG));
    const chatLbl = doc.createElement("span");
    chatLbl.textContent = "伴读";
    chatBtn.appendChild(chatLbl);
    bindInstantButtonAction(chatBtn, () => openRightCompanionPane(reader, { toggle: true }));
    group.appendChild(chatBtn);

    return group;
  }

  function insertToolbarButtonsIntoExistingReaders() {
    if (!isServiceEnabled()) return;
    try {
      const readers = global.Zotero.Reader && global.Zotero.Reader._readers;
      if (!Array.isArray(readers)) return;
      for (const reader of readers) {
        const doc = reader && reader._iframeWindow && reader._iframeWindow.document;
        if (!doc) continue;
        injectPopupStyles(doc);
        const existing = doc.querySelector(".az-toolbar-group");
        if (existing) {
          existing.querySelectorAll("button[title]").forEach((b) => b.removeAttribute("title"));
          syncDarkAttr(doc, existing);
          continue;
        }
        const toolbar = doc.querySelector(".toolbar .custom-sections, #toolbarViewerRight, .toolbar .end, .toolbar");
        if (!toolbar) continue;
        const item = getReaderItem(reader);
        if (!item) continue;
        const group = createToolbarGroup(doc, reader, item);
        if (toolbar.matches && toolbar.matches(".toolbar .end")) {
          toolbar.insertBefore(group, toolbar.firstChild);
        } else {
          toolbar.appendChild(group);
        }
        state.injectedToolbarGroups.add(group);
      }
    } catch (e) {}
  }

  function extractSelectionText(params) {
    if (!params) return { text: "", page: null };
    const ann = params.annotation || {};
    const text = String(ann.text || params.text || "").trim();
    let page = null;
    if (typeof ann.pageLabel === "string" && /^\d+$/.test(ann.pageLabel)) {
      page = parseInt(ann.pageLabel, 10);
    } else if (ann.position && typeof ann.position.pageIndex === "number") {
      page = ann.position.pageIndex + 1;
    } else if (typeof params.pageIndex === "number") {
      page = params.pageIndex + 1;
    }
    return { text, page };
  }

  function registerReaderListeners() {
    if (!global.Zotero.Reader || typeof global.Zotero.Reader.registerEventListener !== "function") {
      return;
    }

    const onSelectionPopup = (event) => {
      if (!isServiceEnabled()) return;
      const { reader, doc, params, append } = event;
      injectPopupStyles(doc);
      const { text, page } = extractSelectionText(params);
      if (!text) return;

      const item = getReaderItem(reader);
      if (!item) return;

      const wrap = doc.createElement("div");
      wrap.className = "cc-popup-row";
      syncDarkAttr(doc, wrap);

      const makeBtn = (label, promptFn, quickId = "", withIcon = false) => {
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "cc-popup-btn";
        if (withIcon) btn.appendChild(createIconSpan(doc, "az-btn-icon"));
        btn.appendChild(doc.createTextNode(label));
        btn.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          openRightCompanionPane(reader);
          askInSidebar(item, {
            question: promptFn(),
            quote: text,
            page,
            titleHint: label,
            displayLabel: label,
            isBuiltinPrompt: true,
            quickId,
            ownerWin: (reader && reader._window) || null,
          });
        });
        return btn;
      };

      wrap.appendChild(
        makeBtn("解释", () => getEffectiveQuickPromptById("explain", "解释").prompt, "explain", true),
      );
      wrap.appendChild(
        makeBtn("通俗", () => getEffectiveQuickPromptById("plain", "通俗").prompt, "plain"),
      );
      wrap.appendChild(
        makeBtn("精翻", () => getEffectiveQuickPromptById("translate", "精翻").prompt, "translate"),
      );
      wrap.appendChild(
        makeBtn("追问", () => getEffectiveQuickPromptById("critique", "追问").prompt, "critique"),
      );
      const quoteBtn = doc.createElement("button");
      quoteBtn.type = "button";
      quoteBtn.className = "cc-popup-btn";
      quoteBtn.appendChild(doc.createTextNode("引用"));
      quoteBtn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        await openRightCompanionPane(reader, {
          pendingQuote: { text, page: page || null, blockId: "" },
        });
      });
      wrap.appendChild(quoteBtn);
      const mdBtn = doc.createElement("button");
      mdBtn.type = "button";
      mdBtn.className = "cc-popup-btn cc-popup-btn-alt";
      mdBtn.textContent = "全文";
      mdBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openMarkdownReader(item, { ownerWin: (reader && reader._window) || null });
      });
      wrap.appendChild(mdBtn);
      append(wrap);
    };

    const onToolbar = (event) => {
      if (!isServiceEnabled()) return;
      const { reader, doc, append } = event;
      injectPopupStyles(doc);
      const item = getReaderItem(reader);
      if (!item) return;
      if (doc.querySelector(".az-toolbar-group")) return;
      const grp = createToolbarGroup(doc, reader, item);
      state.injectedToolbarGroups.add(grp);
      append(grp);
    };

    const onViewContextMenu = (event) => {
      const { reader, append } = event;
      const item = getReaderItem(reader);
      if (!item) return;
      const ownerWin = (reader && reader._window) || null;
      append({
        label: "Agent-Zotero：打开 MD 双语对照",
        onCommand: () => openMarkdownReader(item, { ownerWin }),
      });
      append({
        label: "Agent-Zotero：生成全文导读卡片",
        onCommand: () => {
          openRightCompanionPane(reader);
          askInSidebar(item, {
            question: getEffectiveSummaryPrompt(),
            isSummary: true,
            titleHint: "导读",
            displayLabel: "导读",
            isBuiltinPrompt: true,
            ownerWin,
          });
        },
      });
    };

    const bindings = [
      ["renderTextSelectionPopup", onSelectionPopup],
      ["renderToolbar", onToolbar],
      ["createViewContextMenu", onViewContextMenu],
    ];
    for (const [type, handler] of bindings) {
      global.Zotero.Reader.registerEventListener(type, handler, state.id);
      state.readerListeners.push([type, handler]);
    }
  }

  /* ================= Library Item Context Menu ================= */

  function attachItemContextMenu(win) {
    const doc = win.document;
    const itemMenu = doc.getElementById("zotero-itemmenu");
    if (!itemMenu || doc.getElementById(MENU_ROOT_ID)) return;

    const menu = doc.createXULElement("menu");
    menu.id = MENU_ROOT_ID;
    menu.setAttribute("label", "Agent-Zotero");
    menu.classList.add("menu-iconic");
    menu.setAttribute("image", getURI("icons", "icon-16.svg"));

    const popup = doc.createXULElement("menupopup");
    const addItem = (id, label, onCmd) => {
      const mi = doc.createXULElement("menuitem");
      mi.id = id;
      mi.setAttribute("label", label);
      mi.addEventListener("command", () => {
        const pane = (win && win.ZoteroPane) || (global.Zotero.getActiveZoteroPane && global.Zotero.getActiveZoteroPane());
        const items = pane && pane.getSelectedItems ? pane.getSelectedItems() : [];
        if (items && items[0]) onCmd(items[0]);
      });
      popup.appendChild(mi);
    };

    addItem("agent-zotero-mi-open", "双语阅读", (it) => openMarkdownReader(it, { ownerWin: win }));
    addItem("agent-zotero-mi-translate", "翻译全文", (it) =>
      openMarkdownReader(it, { autoTranslate: true, ownerWin: win }),
    );
    addItem("agent-zotero-mi-summary", "生成导读", async (it) => {
      const { parent, attachment } = resolveRegularAndAttachment(it);
      if (!parent) return;
      notify("Agent-Zotero", "正在后台调用 CLI 生成导读…");
      try {
        const prefs = Prefs.getAll();
        const docParsed = attachment ? await PdfParser.parseAttachment(attachment, parent.key, prefs) : null;
        const ctx = buildPaperContext(parent, docParsed, prefs);
        const promptLang = getEffectivePromptLang(prefs && prefs.targetLang);
        const res = await Runner.run({
          prompt: `${ctx}\n\n${getCitationContract(promptLang)}\n\n${getEffectiveSummaryPrompt()}`,
          systemPrompt: getEffectiveExplainSystemPrompt(prefs),
          prefs,
        });
        await Exporter.saveChildNote(parent, `全文导读：${getItemTitle(parent)}`, res.text);
        notify("Agent-Zotero", "导读卡片已保存为子笔记");
      } catch (e) {
        notify("Agent-Zotero", `导读生成失败：${e.message || e}`, true);
      }
    });
    addItem("agent-zotero-mi-prefs", "插件设置", () => openPreferences());

    menu.appendChild(popup);
    itemMenu.appendChild(menu);

    const prev = state.windowCleanup.get(win) || [];
    prev.push(() => removeElementById(doc, MENU_ROOT_ID));
    state.windowCleanup.set(win, prev);
  }

  function openPreferences() {
    try {
      const win = global.Zotero.getMainWindow();
      if (win && win.ZoteroPane && typeof win.ZoteroPane.openPreferences === "function") {
        win.ZoteroPane.openPreferences(PREFS_PANE_ID);
      } else if (global.Zotero.openPreferences) {
        global.Zotero.openPreferences(PREFS_PANE_ID);
      }
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  /* ================= Custom Bilingual Markdown Reader Tab ================= */

  function cleanupZombieTabs(win) {
    try {
      const Zotero_Tabs = win && win.Zotero_Tabs;
      if (!Zotero_Tabs || !Array.isArray(Zotero_Tabs._tabs)) return;
      for (let i = Zotero_Tabs._tabs.length - 1; i >= 0; i--) {
        const t = Zotero_Tabs._tabs[i];
        const isOurs = t && t.type === "agent-zotero-reader";
        if (!isOurs) continue;
        if (!t.data || typeof t.data !== "object") {
          if (t.id && win.document) {
            const el = win.document.getElementById(t.id);
            if (el && typeof el.remove === "function") el.remove();
          }
          Zotero_Tabs._tabs.splice(i, 1);
        }
      }
    } catch (e) {}
  }

  async function openMarkdownReader(item, options = {}) {
    try {
      const { parent, attachment } = resolveRegularAndAttachment(item);
      if (!parent) return;
      if (!attachment) {
        notify("Agent-Zotero", "该文献条目下没有可解析的 PDF 附件。", true);
        return;
      }

      const itemKey = parent.key;
      const win = (options && options.ownerWin) || state.activeAgentWin || global.Zotero.getMainWindow();
      const Zotero_Tabs = win.Zotero_Tabs;
      cleanupZombieTabs(win);

      // Reuse already open tab for same item
      if (state.openTabs.has(itemKey)) {
        const existing = state.openTabs.get(itemKey);
        try {
          const tabWin = existing.win || win;
          const tabMgr = tabWin && tabWin.Zotero_Tabs ? tabWin.Zotero_Tabs : Zotero_Tabs;
          tabMgr.select(existing.tabID);
          if (options.focusBlockId || options.page || options.focusQuote) {
            emitToTab(itemKey, "focus-block", {
              blockId: options.focusBlockId || "",
              page: options.page || null,
              quote: options.focusQuote || "",
            });
          }
          if (options.autoTranslate && existing.iframe && existing.iframe.contentWindow) {
            existing.iframe.contentWindow.postMessage({ type: "cc-auto-translate" }, "*");
          }
          ensurePreparedInBackground(parent, attachment);
          return;
        } catch (e) {
          state.openTabs.delete(itemKey);
        }
      }

      const title = getItemTitle(parent);
      const shortTitle = title.length > 26 ? title.slice(0, 26) + "…" : title;
      const pendingFocus =
        options.focusBlockId || options.page || options.focusQuote
          ? {
              blockId: options.focusBlockId || "",
              page: options.page || null,
              quote: options.focusQuote || "",
            }
          : null;

      // Zotero 11 tabs.js _update() dereferences tab.data.icon — `data` MUST be an object!
      const { id: tabID, container } = Zotero_Tabs.add({
        type: "agent-zotero-reader",
        title: `${shortTitle}`,
        data: { itemID: parent.id },
        select: true,
        onClose: () => {
          abortRun(`tab:${itemKey}`);
          state.openTabs.delete(itemKey);
          state.tabToItemKey.delete(tabID);
          state.tabListeners.delete(itemKey);
        },
      });

      const iframe = win.document.createElementNS("http://www.w3.org/1999/xhtml", "iframe");
      iframe.setAttribute("flex", "1");
      iframe.style.cssText = "width:100%;height:100%;border:0;display:block;flex:1;";

      const bridge = createTabBridge({ parent, attachment, itemKey, iframe, ownerWin: win });
      state.openTabs.set(itemKey, {
        tabID,
        iframe,
        bridge,
        parent,
        win,
        autoTranslate: Boolean(options.autoTranslate),
        pendingFocus,
      });
      state.tabToItemKey.set(tabID, itemKey);

      const baseReaderURL = state.chromeReady
        ? "chrome://agent-zotero/content/reader.html"
        : getURI("content", "reader.html");
      const readerURL = `${baseReaderURL}?itemKey=${encodeURIComponent(itemKey)}`;
      iframe.setAttribute("src", readerURL);
      container.setAttribute("flex", "1");
      container.style.cssText =
        "display:flex;flex-direction:column;width:100%;height:100%;min-width:0;min-height:0;flex:1;";
      container.appendChild(iframe);

      // Start background PDF -> MD conversion and translation immediately on opening 全文
      ensurePreparedInBackground(parent, attachment);
    } catch (e) {
      global.Zotero.logError(e);
      notify("Agent-Zotero", `无法打开双语对照页：${e.message || e}`, true);
    }
  }

  function createTabBridge({ parent, attachment, itemKey, iframe, ownerWin = null }) {
    let cachedDoc = null;
    let cachedTranslations = {};
    let cachedGlossary = [];
    let eventListener = null;

    const emit = (type, payload) => {
      try {
        if (typeof eventListener === "function") {
          eventListener(type, payload);
          return;
        }
        const cw = iframe && iframe.contentWindow ? (iframe.contentWindow.wrappedJSObject || iframe.contentWindow) : null;
        if (cw && typeof cw.onCLICompanionEvent === "function") {
          cw.onCLICompanionEvent(type, payload);
        }
      } catch (e) {}
    };

    return {
      setEventListener(fn) {
        eventListener = typeof fn === "function" ? fn : null;
        if (eventListener) state.tabListeners.set(itemKey, eventListener);
        else state.tabListeners.delete(itemKey);
      },
      async getInitialState() {
        const prefs = Prefs.getAll();
        const cloudRes = await ensureCacheRestoredFromCloud(parent, itemKey, prefs);
        cachedDoc =
          (cloudRes && cloudRes.doc) ||
          state.docMemory.get(itemKey) ||
          (await Cache.readJSON(itemKey, "doc.json", null));
        if (cachedDoc && Array.isArray(cachedDoc.blocks)) {
          cachedDoc = await maybeRepairCachedDoc(parent, itemKey, cachedDoc);
          cacheDocAndIndex(itemKey, cachedDoc);
        }
        const { trFile, glFile } = getLangCacheFiles(prefs.targetLang);
        cachedTranslations = shouldSkipTranslationForDoc(cachedDoc, prefs.targetLang)
          ? {}
          : (await Cache.readJSON(itemKey, trFile, {})) || {};
        cachedGlossary = (await Cache.readJSON(itemKey, glFile, [])) || [];
        const tabEntry = state.openTabs.get(itemKey);
        if (tabEntry) {
          tabEntry.setCachedTranslation = (bid, val) => {
            if (bid) cachedTranslations[bid] = val;
          };
          tabEntry.reloadFromCloud = async (res) => {
            try {
              const files = getLangCacheFiles(Prefs.get("targetLang"));
              if (res && res.doc && Array.isArray(res.doc.blocks) && res.doc.blocks.length) {
                if (Array.isArray(res.restoredFiles) && res.restoredFiles.includes("doc.json")) {
                  cachedDoc = res.doc;
                  cacheDocAndIndex(itemKey, cachedDoc);
                  emit("doc-ready", cachedDoc);
                }
              }
              const rf = (res && Array.isArray(res.restoredFiles)) ? res.restoredFiles : [];
              if (rf.some((n) => /^glossary(?:\.[^.]+)?\.json$/.test(n))) {
                cachedGlossary = (await Cache.readJSON(itemKey, files.glFile, [])) || [];
                emit("glossary", cachedGlossary);
              }
              if (rf.some((n) => /^translations(?:\.[^.]+)?\.json$/.test(n))) {
                const docForCheck = cachedDoc || state.docMemory.get(itemKey);
                cachedTranslations = shouldSkipTranslationForDoc(docForCheck, Prefs.get("targetLang"))
                  ? {}
                  : (await Cache.readJSON(itemKey, files.trFile, {})) || {};
                const translatable = (docForCheck && Array.isArray(docForCheck.blocks))
                  ? docForCheck.blocks.filter((b) => Chunker.isTranslatableBlock(b))
                  : [];
                emit("translate-done", {
                  translations: cachedTranslations,
                  done: translatable.filter((b) => cachedTranslations[b.id] && String(cachedTranslations[b.id]).trim()).length,
                  total: translatable.length,
                });
              }
            } catch (e) {}
          };
          tabEntry.reloadForTargetLang = async (nextLang) => {
            const files = getLangCacheFiles(nextLang);
            const docForCheck = cachedDoc || state.docMemory.get(itemKey);
            cachedTranslations = shouldSkipTranslationForDoc(docForCheck, nextLang)
              ? {}
              : (await Cache.readJSON(itemKey, files.trFile, {})) || {};
            cachedGlossary = (await Cache.readJSON(itemKey, files.glFile, [])) || [];
            emit("target-lang-changed", {
              targetLang: nextLang,
              translations: cachedTranslations,
              glossary: cachedGlossary,
              quickPrompts: getEffectiveQuickPrompts(),
            });
          };
        }
        const detected = await Runner.detectCLIs(prefs);
        const pendingFocus = tabEntry ? tabEntry.pendingFocus : null;
        if (tabEntry) tabEntry.pendingFocus = null;

        return {
          itemKey,
          title: getItemTitle(parent),
          logoURI: getURI("icons", "prefs-64.png"),
          zoteroDarkTheme: getZoteroDarkThemePref(),
          meta: getItemMetaSummary(parent),
          doc: cachedDoc,
          translations: cachedTranslations,
          glossary: cachedGlossary,
          annotations: await loadMappedAnnotations(parent, attachment, cachedDoc),
          prefs,
          presets: Constants.CLI_PRESETS,
          quickPrompts: getEffectiveQuickPrompts(),
          detected,
          parsing: state.parseJobs.has(itemKey),
          translating: state.translateJobs.has(itemKey),
          translatePaused: state.pausedTranslateKeys.has(itemKey),
          translateProgress: state.translateProgress.get(itemKey) || null,
          pendingFocus,
        };
      },

      async parsePDF({ force = false, extractImages = undefined } = {}) {
        cachedDoc = await ensureParseJob(parent, attachment, { force, extractImages });
        return cachedDoc;
      },

      async cleanDocLocal() {
        const MinerU = global.AgentZoteroMinerU;
        if (!MinerU || typeof MinerU.cleanParsedDoc !== "function") {
          throw new Error("净化模块未加载");
        }
        if (!cachedDoc) cachedDoc = await this.parsePDF();
        if (!cachedDoc) throw new Error("暂无已解析文档");
        if (!(await Cache.readJSON(itemKey, "doc.raw.json", null))) {
          await Cache.writeJSON(itemKey, "doc.raw.json", cachedDoc);
        }
        const fullMd = cachedDoc.markdown || (await findCachedMineruMarkdown(itemKey));
        const rawDoc = await Cache.readJSON(itemKey, "doc.raw.json", null);
        const cleaned = MinerU.cleanParsedDoc(cachedDoc, {
          publicationTitle: getPublicationTitle(parent),
          fullMd,
          rawDoc,
          reindex: false,
        });
        cachedDoc = cleaned;
        await Cache.writeJSON(itemKey, "doc.json", cleaned);
        cacheDocAndIndex(itemKey, cleaned);
        emitToTab(itemKey, "doc-ready", cleaned);
        broadcastAnnotationsForItem(parent, attachment).catch(() => {});
        syncFulltextNoteIfEnabled(parent, itemKey, cleaned, cachedTranslations, cachedGlossary, { forceDoc: true }).catch(() => {});
        return { doc: cleaned, stats: cleaned.cleanStats || {} };
      },

      async cleanDocWithAgent() {
        const MinerU = global.AgentZoteroMinerU;
        if (!MinerU || typeof MinerU.findSuspiciousBlocks !== "function") {
          throw new Error("精校模块未加载");
        }
        if (!cachedDoc) cachedDoc = await this.parsePDF();
        if (!cachedDoc) throw new Error("暂无已解析文档");
        if (!(await Cache.readJSON(itemKey, "doc.raw.json", null))) {
          await Cache.writeJSON(itemKey, "doc.raw.json", cachedDoc);
        }
        const suspects = MinerU.findSuspiciousBlocks(cachedDoc.blocks || []);
        if (!suspects.length) {
          return { doc: cachedDoc, applied: 0 };
        }
        const prefs = Prefs.getAll();
        const activeBackend = prefs.cliBackend || "claude";
        const payload = suspects
          .map((b) => `[${b.id}] (p.${b.page}, ${b.type}) ${String(b.text || "").slice(0, 600)}`)
          .join("\n\n");
        const res = await Runner.run({
          prompt: `${Constants.CLEAN_DOC_PROMPT}\n\n【疑似异常块】\n${payload}`,
          systemPrompt: "你是严谨的学术 Markdown 结构校对工具，只输出合法 JSON 数组。",
          prefs,
          modelOverride: getEffectiveModel(prefs, activeBackend),
          thinkingOverride: getEffectiveThinking(prefs, activeBackend),
        });
        const raw = String(res.text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
        const sIdx = raw.indexOf("[");
        const eIdx = raw.lastIndexOf("]");
        if (sIdx === -1 || eIdx <= sIdx) return { doc: cachedDoc, applied: 0 };
        let ops = [];
        try {
          ops = JSON.parse(raw.slice(sIdx, eIdx + 1));
        } catch (e) {
          return { doc: cachedDoc, applied: 0 };
        }
        const { doc: updated, applied } = MinerU.applyCleanOps(cachedDoc, ops);
        if (applied > 0) {
          cachedDoc = updated;
          await Cache.writeJSON(itemKey, "doc.json", updated);
          cacheDocAndIndex(itemKey, updated);
          emitToTab(itemKey, "doc-ready", updated);
          broadcastAnnotationsForItem(parent, attachment).catch(() => {});
        }
        return { doc: cachedDoc, applied };
      },

      async extractGlossary() {
        if (!cachedDoc) cachedDoc = await this.parsePDF();
        const runKey = `tr:${itemKey}`;
        abortRun(runKey);
        const ctrl = new global.AbortController();
        state.activeRuns.set(runKey, ctrl);
        try {
          const curPrefs = Prefs.getAll();
          const { glFile } = getLangCacheFiles(curPrefs.targetLang);
          const glossary = await Chunker.extractGlossary({
            blocks: cachedDoc.blocks,
            runner: Runner,
            prefs: curPrefs,
            signal: ctrl.signal,
          });
          cachedGlossary = glossary;
          await Cache.writeJSON(itemKey, glFile, glossary);
          syncFulltextNoteIfEnabled(parent, itemKey, cachedDoc, cachedTranslations, cachedGlossary, { cacheOnly: true }).catch(() => {});
          return glossary;
        } finally {
          state.activeRuns.delete(runKey);
        }
      },

      async saveGlossary(glossary) {
        cachedGlossary = Array.isArray(glossary) ? glossary : [];
        const { glFile } = getLangCacheFiles();
        await Cache.writeJSON(itemKey, glFile, cachedGlossary);
        if (cachedDoc) {
          syncFulltextNoteIfEnabled(parent, itemKey, cachedDoc, cachedTranslations, cachedGlossary, { cacheOnly: true }).catch(() => {});
        }
        return cachedGlossary;
      },

      async translateAll({ force = false } = {}) {
        if (!cachedDoc) cachedDoc = await this.parsePDF();
        const res = await ensureTranslateJob(parent, cachedDoc, { force, background: false });
        if (res && res.translations) cachedTranslations = res.translations;
        return res;
      },

      async retranslateBlock(blockId) {
        if (!cachedDoc) return "";
        const curPrefs = Prefs.getAll();
        if (shouldSkipTranslationForDoc(cachedDoc, curPrefs.targetLang)) return "";
        const block = (cachedDoc.blocks || []).find((b) => b.id === blockId);
        if (!block) throw new Error("找不到对应段落");
        const { trFile } = getLangCacheFiles(curPrefs.targetLang);
        const tr = await Chunker.translateBlock({
          block,
          glossary: cachedGlossary,
          runner: Runner,
          prefs: curPrefs,
        });
        cachedTranslations[blockId] = tr;
        await Cache.writeJSON(itemKey, trFile, cachedTranslations);
        syncFulltextNoteIfEnabled(parent, itemKey, cachedDoc, cachedTranslations, cachedGlossary, { cacheOnly: true }).catch(() => {});
        return tr;
      },

      async askCLI({ question, block = null, selection = "", mode = "explain" }) {
        const runKey = `tab:${itemKey}`;
        abortRun(runKey);
        const ctrl = new global.AbortController();
        state.activeRuns.set(runKey, ctrl);
        const prefs = Prefs.getAll();

        try {
          const promptLang = getEffectivePromptLang(prefs && prefs.targetLang);
          const promptLabels = getPromptLabels(promptLang);
          const focusParts = [];
          if (block) {
            focusParts.push(`${promptLabels.sourcePassage}\n${block.text}`);
            if (cachedTranslations[block.id]) {
              focusParts.push(`${promptLabels.translationPassage}\n${cachedTranslations[block.id]}`);
            }
          }
          if (selection) focusParts.push(`${promptLabels.selectedText}\n${selection}`);
          const focusText = focusParts.join("\n\n");

          const ctx = buildPaperContext(
            parent,
            mode === "summary" || prefs.includeFulltextContext ? cachedDoc : null,
            prefs,
            focusText,
            block ? block.page : null,
            block ? block.id : "",
          );
          let focusAnchorBlock = "";
          if (selection && String(selection).trim()) {
            const closeBracket = promptLabels.selectedAnchorHeader.startsWith("[") ? "]" : "】";
            const loc = block && block.id ? ` [${block.id}]` : "";
            focusAnchorBlock = `${promptLabels.selectedAnchorHeader}${loc}${closeBracket}\n${promptLabels.selectedAnchorRule}\n> ${String(selection).trim().replace(/\n+/g, "\n> ")}\n\n`;
          }
          const q = mode === "summary" ? getEffectiveSummaryPrompt() : question;
          const res = await Runner.run({
            prompt: `${ctx}\n\n${getCitationContract(promptLang)}\n\n${focusAnchorBlock}${promptLabels.currentTaskHeader}\n${q}`,
            systemPrompt: getEffectiveExplainSystemPrompt(prefs),
            prefs,
            signal: ctrl.signal,
            onDelta: (_delta, full) => emit("cli-delta", { full }),
          });
          return res;
        } finally {
          state.activeRuns.delete(runKey);
        }
      },

      cancelTask(kind = "all") {
        if (kind === "translate" || kind === "all") {
          state.pausedTranslateKeys.add(itemKey);
          abortRun(`tr:${itemKey}`);
        }
        if (kind === "cli" || kind === "all") abortRun(`tab:${itemKey}`);
      },

      async jumpToPDF(pageNum) {
        await jumpToPDF(attachment, pageNum);
      },

      async exportHTML() {
        if (!cachedDoc) cachedDoc = await this.parsePDF();
        const trOut = shouldSkipTranslationForDoc(cachedDoc) ? {} : cachedTranslations;
        const att = await Exporter.exportBilingualHTML(parent, cachedDoc, trOut, cachedGlossary);
        notify("CLI 伴读", `已挂入双语 HTML 附件：${att.getField("title")}`);
        return { id: att.id, title: att.getField("title") };
      },

      async exportMD() {
        if (!cachedDoc) cachedDoc = await this.parsePDF();
        const trOut = shouldSkipTranslationForDoc(cachedDoc) ? {} : cachedTranslations;
        const att = await Exporter.exportBilingualMarkdown(parent, cachedDoc, trOut, cachedGlossary);
        notify("CLI 伴读", `已挂入双语 Markdown 附件：${att.getField("title")}`);
        return { id: att.id, title: att.getField("title") };
      },

      async saveNote({ title, markdown }) {
        const note = await Exporter.saveChildNote(parent, title, markdown);
        notify("CLI 伴读", "已保存为 Zotero 子笔记");
        return { id: note.id };
      },

      async addPDFAnnotation({ quote = "", isTranslation = false, comment = "", page = 1, blockId = "", color = "#ffd400" } = {}) {
        if (!cachedDoc) cachedDoc = state.docMemory.get(itemKey) || (await Cache.readJSON(itemKey, "doc.json", null));
        const res = await attachNoteToPDF({
          parent,
          attachment,
          doc: cachedDoc,
          quote,
          isTranslation,
          comment,
          page,
          blockId,
          color,
        });
        notify("Agent-Zotero", `已通过 Zotero-Agent 挂回 PDF 第 ${res.page} 页`);
        return res;
      },

      async updatePDFAnnotation({ key, comment, color } = {}) {
        const mcp = global.Zotero && global.Zotero.AgentMCP;
        if (mcp && typeof mcp.updatePDFAnnotation === "function") {
          await mcp.updatePDFAnnotation({ key, libraryID: parent.libraryID, comment, color });
        } else {
          const ann = await global.Zotero.Items.getByLibraryAndKeyAsync(parent.libraryID, String(key || ""));
          if (ann && !ann.deleted) {
            if (comment !== undefined) ann.annotationComment = String(comment || "").trim();
            if (color && /^#[0-9a-fA-F]{6}$/.test(String(color))) ann.annotationColor = String(color).toLowerCase();
            await ann.saveTx();
          }
        }
        return { annotations: await broadcastAnnotationsForItem(parent, attachment) };
      },

      async deletePDFAnnotation({ key } = {}) {
        const mcp = global.Zotero && global.Zotero.AgentMCP;
        if (mcp && typeof mcp.deletePDFAnnotation === "function") {
          await mcp.deletePDFAnnotation({ key, libraryID: parent.libraryID });
        } else {
          const ann = await global.Zotero.Items.getByLibraryAndKeyAsync(parent.libraryID, String(key || ""));
          if (ann && !ann.deleted) {
            if (typeof ann.eraseTx === "function") await ann.eraseTx();
            else {
              ann.deleted = true;
              await ann.saveTx();
            }
          }
        }
        try {
          const map = (await Cache.readJSON(itemKey, "annotations-map.json", {})) || {};
          if (key && Object.prototype.hasOwnProperty.call(map, key)) {
            delete map[key];
            await Cache.writeJSON(itemKey, "annotations-map.json", map);
          }
        } catch (e) {}
        return { annotations: await broadcastAnnotationsForItem(parent, attachment) };
      },

      async refreshAnnotations() {
        if (!cachedDoc) cachedDoc = state.docMemory.get(itemKey) || (await Cache.readJSON(itemKey, "doc.json", null));
        return await loadMappedAnnotations(parent, attachment, cachedDoc);
      },

      async getLastAgentReply() {
        try {
          const store = await Cache.readJSON(itemKey, "chat-sessions.json", null);
          const sessions = store && Array.isArray(store.sessions) ? store.sessions : [];
          const active = sessions.find((s) => s && s.id === store.activeId) || sessions[0];
          const msgs = active && Array.isArray(active.messages) ? active.messages : [];
          for (let i = msgs.length - 1; i >= 0; i--) {
            const m = msgs[i];
            if (m && m.role === "assistant" && String(m.text || "").trim()) {
              const citeIndex = await getCiteIndex(itemKey);
              return MD && typeof MD.formatCitationsAsText === "function"
                ? MD.formatCitationsAsText(m.text, citeIndex).text
                : String(m.text).trim();
            }
          }
        } catch (e) {}
        return "";
      },

      setPref(key, value) {
        const prevLang = key === "targetLang" ? Prefs.get("targetLang") : null;
        const prevUiLang = key === "uiLang" ? Prefs.get("uiLang") : null;
        Prefs.set(key, value);
        if (key === "targetLang" && String(prevLang || "").trim() !== String(value || "").trim()) {
          handleTargetLangChange(prevLang, value);
        } else if (key === "uiLang" && String(prevUiLang || "").trim() !== String(value || "").trim()) {
          handleUiLangChange(prevUiLang, value);
        }
        let syncedBackendModel = null;
        if (key === "cliBackend") {
          syncedBackendModel = syncActiveBackendModelPrefs(value);
          for (const k of state.openTabs.keys()) {
            emitToTab(k, "backend-changed", { backend: value });
          }
        }
        if (
          key === "readerTheme" ||
          key === "readerFont" ||
          key === "cliBackend" ||
          key === "defaultFontSize" ||
          key === "readerLineHeight" ||
          key === "libraryScope"
        ) {
          pushAgentPanelUpdate(
            state.activeAgentItem,
            null,
            key === "cliBackend"
              ? { backend: value, model: syncedBackendModel.model, thinking: syncedBackendModel.thinking }
              : {},
          );
        }
      },

      openPrefs() {
        openPreferences();
      },

      async openAgentPanel({ toggle = false, quote = "", page = null, blockId = "" } = {}) {
        const win = ownerWin || state.activeAgentWin || global.Zotero.getMainWindow();
        if (toggle && !quote && isAgentPanelOpen(win)) {
          closeAgentPanel(win);
          return false;
        }
        await openAgentPanel(
          parent,
          win,
          quote ? { pendingQuote: { text: String(quote), page: page || null, blockId: blockId || "" } } : {},
        );
        return true;
      },

      async askInAgent({ question, quote = "", page = null, blockId = "", titleHint = "", displayLabel = "", isBuiltinPrompt = false, quickId = "", isFineTranslate = false } = {}) {
        const win = ownerWin || state.activeAgentWin || global.Zotero.getMainWindow();
        await openAgentPanel(parent, win);
        if (question) {
          await askInSidebar(parent, { question, quote, page, blockId, titleHint, displayLabel, isBuiltinPrompt, quickId, isFineTranslate, ownerWin: win });
        }
      },

      setAgentPanelWidth(px) {
        return setAgentPanelWidth(px, ownerWin);
      },
    };
  }

  /* ================= Preferences Pane ================= */

  async function registerPrefsPane() {
    if (!global.Zotero.PreferencePanes || typeof global.Zotero.PreferencePanes.register !== "function") {
      return;
    }
    try {
      await global.Zotero.PreferencePanes.register({
        pluginID: state.id,
        id: PREFS_PANE_ID,
        label: "Agent-Zotero",
        src: state.rootURI + "prefs/preferences.xhtml",
        image: state.rootURI + "icons/prefs-64.png",
        scripts: [state.rootURI + "prefs/preferences.js"],
      });
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  /* ================= Lifecycle ================= */

  function attachLibraryToolbarButton(win, libraryView = null) {
    const doc = win && win.document;
    if (!doc || !isServiceEnabled()) return;
    const LIB_BTN_ID = "az-library-companion-btn";
    const useViewScope = Boolean(libraryView && typeof libraryView.getElement === "function");
    const tryMount = () => {
      if (!isServiceEnabled()) return true;
      const toolbar = useViewScope
        ? libraryView.getElement("zotero-items-toolbar")
        : doc.getElementById("zotero-items-toolbar") ||
          (typeof doc.querySelector === "function" ? doc.querySelector(".zotero-items-toolbar") : null);
      if (!toolbar) return false;
      if (useViewScope) {
        if (typeof toolbar.querySelector === "function" && toolbar.querySelector(".az-lib-companion-btn")) {
          return true;
        }
      } else if (doc.getElementById(LIB_BTN_ID)) {
        return true;
      }
      const anchor = useViewScope
        ? libraryView.getElement("zotero-tb-search-spinner") ||
          libraryView.getElement("zotero-tb-search") ||
          (typeof toolbar.querySelector === "function" ? toolbar.querySelector("quick-search-textbox") : null)
        : doc.getElementById("zotero-tb-search-spinner") ||
          doc.getElementById("zotero-tb-search") ||
          (typeof toolbar.querySelector === "function" ? toolbar.querySelector("quick-search-textbox") : null);
      const createXul = typeof doc.createXULElement === "function" ? (t) => doc.createXULElement(t) : null;
      if (!createXul) return false;
      const btn = createXul("toolbarbutton");
      if (!doc.getElementById(LIB_BTN_ID)) btn.id = LIB_BTN_ID;
      btn.className = "zotero-tb-button az-lib-companion-btn";
      btn.setAttribute("data-az-lib-btn", "1");
      btn.setAttribute("label", "伴读");
      btn.setAttribute("tooltiptext", "打开 / 收起 Agent-Zotero 伴读侧栏");
      btn.setAttribute("tabindex", "-1");
      btn.setAttribute("image", getURI("icons", "icon-16.svg"));
      btn.style.cssText =
        "display:inline-flex;align-items:center;justify-content:center;gap:3px;height:24px;min-width:24px;margin-left:4px;margin-right:0;padding:0 4px;border-radius:5px;font-size:12px;flex-shrink:0;vertical-align:middle;-moz-window-dragging:no-drag;app-region:no-drag;";
      bindInstantButtonAction(
        btn,
        () => {
          if (isAgentPanelOpen(win)) {
            closeAgentPanel(win);
          } else {
            const target = getSelectedCollectionOrLibraryContext(win, libraryView);
            openAgentPanel(target, win, { forceScope: true, fromLibraryPage: true });
          }
        },
        { secondaryEvent: "command" },
      );
      // Append to the trailing end of the items toolbar (after the quick-search box)
      // so the button never gets stranded in the middle gap next to collection icons.
      toolbar.appendChild(btn);
      const removeBtn = () => {
        try {
          if (typeof btn.remove === "function") btn.remove();
          else removeElementById(doc, LIB_BTN_ID);
        } catch (e) {}
      };
      if (useViewScope && state.libraryViewCleanup) {
        const lvPrev = state.libraryViewCleanup.get(libraryView) || [];
        lvPrev.push(removeBtn);
        state.libraryViewCleanup.set(libraryView, lvPrev);
        if (state.windowLibraryViews) {
          if (!state.windowLibraryViews.has(win)) state.windowLibraryViews.set(win, new Set());
          state.windowLibraryViews.get(win).add(libraryView);
        }
      } else {
        const prev = state.windowCleanup.get(win) || [];
        prev.push(removeBtn);
        state.windowCleanup.set(win, prev);
      }
      return true;
    };
    if (!tryMount()) {
      global.setTimeout(tryMount, 300);
      global.setTimeout(tryMount, 1200);
    }
  }

  function resolveCollectionContextFromPopup(win) {
    try {
      const pane =
        (win && win.ZoteroPane) ||
        (global.Zotero.getActiveZoteroPane && global.Zotero.getActiveZoteroPane());
      const cv = pane && pane.collectionsView;
      const targetIdx =
        cv && cv.tree && typeof cv.tree._targetIndex === "number" && cv.tree._targetIndex >= 0
          ? cv.tree._targetIndex
          : null;
      if (targetIdx !== null && typeof cv.getRow === "function") {
        const row = cv.getRow(targetIdx);
        if (row) {
          const isCol =
            typeof row.isCollection === "function" ? row.isCollection() : row.type === "collection";
          if (isCol) {
            const col =
              row.ref ||
              (row.id &&
                global.Zotero.Collections &&
                typeof global.Zotero.Collections.get === "function" &&
                global.Zotero.Collections.get(row.id));
            if (col) return makeVirtualScopeContext({ kind: "collection", collection: col });
          }
          const isLib =
            typeof row.isLibrary === "function" ? row.isLibrary() : row.type === "library";
          if (isLib) {
            const libID = (row.ref && row.ref.libraryID) || row.libraryID || 1;
            let libName =
              (row.ref && row.ref.name) ||
              (typeof row.getName === "function" && row.getName()) ||
              "我的文库";
            try {
              const lib =
                global.Zotero.Libraries && global.Zotero.Libraries.get && global.Zotero.Libraries.get(libID);
              if (lib && lib.name) libName = lib.name;
            } catch (e) {}
            return makeVirtualScopeContext({ kind: "library", libraryID: libID, name: libName });
          }
        }
      }
    } catch (e) {}
    return getSelectedCollectionOrLibraryContext(win);
  }

  function attachCollectionContextMenu(win) {
    const doc = win && win.document;
    if (!doc) return;
    const COL_MENU_ID = "agent-zotero-col-companion";
    const menu = doc.getElementById("zotero-collectionmenu");
    if (!menu || doc.getElementById(COL_MENU_ID)) return;
    const createXul = typeof doc.createXULElement === "function" ? (t) => doc.createXULElement(t) : null;
    if (!createXul) return;
    let popupTargetCtx = null;
    const onPopupShowing = () => {
      popupTargetCtx = resolveCollectionContextFromPopup(win);
    };
    menu.addEventListener("popupshowing", onPopupShowing);
    const mi = createXul("menuitem");
    mi.id = COL_MENU_ID;
    mi.setAttribute("label", "在Agent中打开本分类");
    mi.setAttribute("class", "menuitem-iconic");
    mi.setAttribute("image", getURI("icons", "icon-16.svg"));
    mi.addEventListener("command", () => {
      const ctx = popupTargetCtx || resolveCollectionContextFromPopup(win);
      popupTargetCtx = null;
      if (ctx) openAgentPanel(ctx, win, { forceScope: true, fromLibraryPage: true });
    });
    menu.appendChild(mi);
    const prev = state.windowCleanup.get(win) || [];
    prev.push(() => {
      try {
        menu.removeEventListener("popupshowing", onPopupShowing);
      } catch (e) {}
      removeElementById(doc, COL_MENU_ID);
    });
    state.windowCleanup.set(win, prev);
  }

  function attachCollectionSelectListener(win, libraryView = null) {
    if (!win) return;
    const keyObj = libraryView || win;
    if (state.boundCollectionTargets.has(keyObj)) return;

    let attempts = 0;
    let timer = null;
    let detached = false;
    let boundCV = null;

    const getTargetCV = () => {
      if (libraryView && libraryView.collectionsView) return libraryView.collectionsView;
      const pane = win.ZoteroPane;
      if (!libraryView && pane && pane.collectionsView) return pane.collectionsView;
      return null;
    };

    const onSelect = () => {
      try {
        if (detached || !isServiceEnabled()) return;
        if (!isAgentPanelOpen(win)) return;
        if (!isLibraryTabActive(win)) return;
        if (libraryView && libraryView.isVisible === false) return;
        const nextCtx = getSelectedCollectionOrLibraryContext(win, libraryView);
        if (!nextCtx) return;
        const ps = getPanelState(win, false);
        if (ps && ps.activeItem && ps.activeItem.key === nextCtx.key) return;
        openAgentPanel(nextCtx, win, { forceScope: true, fromLibraryPage: false });
      } catch (e) {
        try {
          global.Zotero.logError(e);
        } catch (_) {}
      }
    };

    const cleanup = () => {
      detached = true;
      if (timer) {
        try {
          global.clearTimeout(timer);
        } catch (e) {}
        timer = null;
      }
      if (boundCV && boundCV.onSelect && typeof boundCV.onSelect.removeListener === "function") {
        try {
          boundCV.onSelect.removeListener(onSelect);
        } catch (e) {}
      }
      if (boundCV) state.boundCollectionViews.delete(boundCV);
      state.boundCollectionTargets.delete(keyObj);
    };

    const tryBind = () => {
      if (detached) return true;
      const cv = getTargetCV();
      if (cv && cv.onSelect && typeof cv.onSelect.addListener === "function") {
        if (state.boundCollectionViews.has(cv)) return true;
        boundCV = cv;
        state.boundCollectionViews.add(cv);
        cv.onSelect.addListener(onSelect);
        return true;
      }
      if (attempts < 15 && typeof global.setTimeout === "function") {
        attempts++;
        timer = global.setTimeout(tryBind, attempts <= 5 ? 250 : 800);
      }
      return false;
    };

    state.boundCollectionTargets.add(keyObj);
    if (libraryView) {
      const prev = state.libraryViewCleanup.get(libraryView) || [];
      prev.push(cleanup);
      state.libraryViewCleanup.set(libraryView, prev);
      if (!state.windowLibraryViews.has(win)) state.windowLibraryViews.set(win, new Set());
      state.windowLibraryViews.get(win).add(libraryView);
    } else {
      const prev = state.windowCleanup.get(win) || [];
      prev.push(cleanup);
      state.windowCleanup.set(win, prev);
    }
    tryBind();
  }

  function onLibraryViewLoad(win, libraryView) {
    if (!libraryView) return;
    const ownerWin = win || (libraryView.ownerDocument && libraryView.ownerDocument.defaultView) || null;
    if (!ownerWin) return;
    try {
      onMainWindowLoad(ownerWin);
    } catch (e) {
      global.Zotero.logError(e);
    }
    try {
      attachLibraryToolbarButton(ownerWin, libraryView);
    } catch (e) {
      global.Zotero.logError(e);
    }
    try {
      attachCollectionSelectListener(ownerWin, libraryView);
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  function onLibraryViewUnload(win, libraryView) {
    if (!libraryView) return;
    const fns = state.libraryViewCleanup.get(libraryView) || [];
    for (const fn of fns) {
      try {
        fn();
      } catch (e) {}
    }
    state.libraryViewCleanup.delete(libraryView);
    const ownerWin = win || (libraryView.ownerDocument && libraryView.ownerDocument.defaultView) || null;
    if (ownerWin && state.windowLibraryViews.has(ownerWin)) {
      state.windowLibraryViews.get(ownerWin).delete(libraryView);
    }
  }

  function onMainWindowLoad(win) {
    if (!win || !win.document) return;
    const alreadyLoaded = state.loadedWindows.has(win);
    if (!alreadyLoaded) {
      state.loadedWindows.add(win);
      try {
        if (win.MozXULElement && typeof win.MozXULElement.insertFTLIfNeeded === "function") {
          win.MozXULElement.insertFTLIfNeeded("agent-zotero.ftl");
        }
      } catch (e) {}
      try {
        attachItemContextMenu(win);
      } catch (e) {
        global.Zotero.logError(e);
      }
      try {
        attachCollectionContextMenu(win);
      } catch (e) {
        global.Zotero.logError(e);
      }
      try {
        if (typeof win.matchMedia === "function") {
          const mq = win.matchMedia("(prefers-color-scheme: dark)");
          const onSchemeChange = () => broadcastThemeChange(win);
          if (typeof mq.addEventListener === "function") {
            mq.addEventListener("change", onSchemeChange);
            const prev = state.windowCleanup.get(win) || [];
            prev.push(() => {
              try {
                mq.removeEventListener("change", onSchemeChange);
              } catch (e) {}
            });
            state.windowCleanup.set(win, prev);
          }
        }
      } catch (e) {}
    }
    try {
      const lvs = win.ZoteroPane && Array.isArray(win.ZoteroPane.libraryViews) ? win.ZoteroPane.libraryViews : null;
      if (lvs && lvs.length) {
        for (const lv of lvs) {
          attachLibraryToolbarButton(win, lv);
          attachCollectionSelectListener(win, lv);
        }
      } else {
        attachLibraryToolbarButton(win);
        attachCollectionSelectListener(win, null);
      }
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  function onMainWindowUnload(win) {
    if (!win) return;
    cancelAgentPanelAnim(win);
    const lvs = state.windowLibraryViews.get(win);
    if (lvs) {
      for (const lv of Array.from(lvs)) {
        onLibraryViewUnload(win, lv);
      }
      state.windowLibraryViews.delete(win);
    }
    const fns = state.windowCleanup.get(win) || [];
    for (const fn of fns) {
      try {
        fn();
      } catch (e) {}
    }
    state.windowCleanup.delete(win);
    state.agentPanels.delete(win);
    state.loadedWindows.delete(win);
    if (state.activeAgentWin === win) {
      const nextWin = state.agentPanels.keys().next().value || null;
      state.activeAgentWin = nextWin;
      const nextPs = nextWin ? state.agentPanels.get(nextWin) : null;
      state.activeAgentItem = nextPs ? nextPs.activeItem : null;
      state.agentPanelIframe = nextPs ? nextPs.iframe : null;
      state.agentPanelBridge = nextPs ? nextPs.bridge : null;
      state.agentPanelListener = nextPs ? nextPs.listener : null;
      state.pendingAgentQuote = nextPs ? nextPs.pendingQuote : null;
      state.pendingBatchParsePrompt = nextPs ? nextPs.pendingBatchParsePrompt : null;
    }
  }

  async function startup({ id, version, rootURI, chromeReady }) {
    state.id = id;
    state.version = version;
    state.rootURI = rootURI;
    state.chromeReady = chromeReady;

    try {
      Prefs.ensureDefaults();
      if (Prefs.get("readerTheme")) Prefs.set("readerTheme", "");
      reconcilePromptsWithLanguage();
      reconcileBackendModelPrefs();
      if (global.AgentZoteroMinerU && typeof global.AgentZoteroMinerU.restoreToken === "function") {
        await global.AgentZoteroMinerU.restoreToken(Prefs);
      }
    } catch (e) {
      global.Zotero.logError(e);
    }

    if (global.Zotero.Prefs && typeof global.Zotero.Prefs.registerObserver === "function") {
      try {
        for (const prefName of ["colorScheme", "reader.darkTheme"]) {
          const sym = global.Zotero.Prefs.registerObserver(prefName, () => broadcastThemeChange());
          if (sym !== undefined && sym !== null) state.themePrefObservers.push(sym);
        }
      } catch (e) {}
    }

    if (global.Zotero.uiReadyPromise) {
      try {
        await global.Zotero.uiReadyPromise;
      } catch (e) {}
    }

    await registerPrefsPane();
    try {
      registerReaderListeners();
    } catch (e) {
      global.Zotero.logError(e);
    }

    const wins = global.Zotero.getMainWindows ? global.Zotero.getMainWindows() : [];
    for (const win of wins) {
      cleanupZombieTabs(win);
      onMainWindowLoad(win);
    }

    // Retroactively inject toolbar buttons into PDF tabs already open at startup/install
    global.setTimeout(insertToolbarButtonsIntoExistingReaders, 250);
    global.setTimeout(insertToolbarButtonsIntoExistingReaders, 1200);

    // Keep open independent Agent panel synced when switching tabs
    if (global.Zotero.Notifier && typeof global.Zotero.Notifier.registerObserver === "function") {
      try {
        state.tabNotifierID = global.Zotero.Notifier.registerObserver(
          {
            notify(event, type, ids, extraData) {
              if (type !== "tab" || event !== "select") return;
              const tabID = Array.isArray(ids) ? ids[0] : null;
              const winID = tabID && extraData && extraData[tabID] && extraData[tabID].windowID;
              const win = findMainWindowByID(winID) || global.Zotero.getMainWindow();
              if (!win || !isAgentPanelOpen(win)) return;
              const item = getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win);
              if (item) openAgentPanel(item, win);
            },
          },
          ["tab"],
          "agent-zotero-panel",
        );
        state.annNotifierID = global.Zotero.Notifier.registerObserver(
          {
            notify(event, type) {
              if (type !== "item" || !["add", "modify", "delete", "trash"].includes(event)) return;
              if (!state.openTabs.size) return;
              if (state.annSyncTimer) global.clearTimeout(state.annSyncTimer);
              state.annSyncTimer = global.setTimeout(() => {
                state.annSyncTimer = null;
                for (const [, entry] of state.openTabs.entries()) {
                  if (!entry || !entry.parent) continue;
                  const { parent: p, attachment: a } = resolveRegularAndAttachment(entry.parent);
                  if (p) broadcastAnnotationsForItem(p, a).catch(() => {});
                }
              }, 260);
            },
          },
          ["item"],
          "agent-zotero-annotations",
        );
        state.syncNotifierID = global.Zotero.Notifier.registerObserver(
          {
            notify(event, type) {
              if (type !== "sync" || event !== "finish") return;
              if (!state.openTabs.size) return;
              if (state.syncPullTimer) global.clearTimeout(state.syncPullTimer);
              state.syncPullTimer = global.setTimeout(() => {
                state.syncPullTimer = null;
                const curPrefs = Prefs.getAll();
                for (const [key, entry] of state.openTabs.entries()) {
                  if (!entry || !entry.parent) continue;
                  const { parent: p } = resolveRegularAndAttachment(entry.parent);
                  if (!p) continue;
                  ensureCacheRestoredFromCloud(p, key, curPrefs)
                    .then((res) => {
                      if (!res || !Array.isArray(res.restoredFiles) || !res.restoredFiles.length) return;
                      if (typeof entry.reloadFromCloud === "function") {
                        return entry.reloadFromCloud(res);
                      }
                    })
                    .catch(() => {});
                }
              }, 500);
            },
          },
          ["sync"],
          "agent-zotero-sync",
        );
      } catch (e) {}
    }
  }

  function shutdown() {
    try {
      clearBatchParseAutoHideTimer();
      stopBatchParse();
    } catch (e) {}
    state.batchParseJob = null;
    state.pendingBatchParsePrompt = null;

    for (const key of Array.from(state.activeRuns.keys())) {
      abortRun(key);
    }

    if (state.annSyncTimer) {
      try {
        global.clearTimeout(state.annSyncTimer);
      } catch (e) {}
      state.annSyncTimer = null;
    }

    if (state.syncPullTimer) {
      try {
        global.clearTimeout(state.syncPullTimer);
      } catch (e) {}
      state.syncPullTimer = null;
    }

    if (state.cloudSyncTimer) {
      try {
        global.clearTimeout(state.cloudSyncTimer);
      } catch (e) {}
      state.cloudSyncTimer = null;
    }
    if (state.cloudSyncPendingLibs) {
      state.cloudSyncPendingLibs.clear();
    }

    cancelAgentPanelAnim();

    if (state.syncNotifierID && global.Zotero.Notifier && typeof global.Zotero.Notifier.unregisterObserver === "function") {
      try {
        global.Zotero.Notifier.unregisterObserver(state.syncNotifierID);
      } catch (e) {}
      state.syncNotifierID = null;
    }

    if (state.annNotifierID && global.Zotero.Notifier && typeof global.Zotero.Notifier.unregisterObserver === "function") {
      try {
        global.Zotero.Notifier.unregisterObserver(state.annNotifierID);
      } catch (e) {}
      state.annNotifierID = null;
    }

    if (state.tabNotifierID && global.Zotero.Notifier && typeof global.Zotero.Notifier.unregisterObserver === "function") {
      try {
        global.Zotero.Notifier.unregisterObserver(state.tabNotifierID);
      } catch (e) {}
      state.tabNotifierID = null;
    }

    if (Array.isArray(state.themePrefObservers) && state.themePrefObservers.length) {
      if (global.Zotero.Prefs && typeof global.Zotero.Prefs.unregisterObserver === "function") {
        for (const sym of state.themePrefObservers) {
          try {
            global.Zotero.Prefs.unregisterObserver(sym);
          } catch (e) {}
        }
      }
      state.themePrefObservers = [];
    }

    try {
      for (const w of getAllManagedWindows()) {
        const doc = w && w.document;
        if (!doc) continue;
        removeElementById(doc, "az-host-layout-style");
        removeElementById(doc, "az-agent-panel");
        removeElementById(doc, "az-agent-splitter");
        if (typeof doc.querySelectorAll === "function") {
          doc.querySelectorAll(".az-lib-companion-btn").forEach((el) => {
            try { el.remove(); } catch (e) {}
          });
        }
        removeElementById(doc, "az-library-companion-btn");
        removeElementById(doc, "agent-zotero-col-companion");
      }
    } catch (e) {}
    state.agentPanels.clear();
    state.loadedWindows.clear();
    state.activeAgentWin = null;
    state.activeAgentItem = null;
    state.agentPanelIframe = null;
    state.agentPanelBridge = null;
    state.agentPanelReady = false;
    state.agentPanelListener = null;
    state.pendingAgentQuote = null;

    for (const grp of state.injectedToolbarGroups) {
      try {
        grp.remove();
      } catch (e) {}
    }
    state.injectedToolbarGroups.clear();

    try {
      const readers = global.Zotero.Reader && global.Zotero.Reader._readers;
      if (Array.isArray(readers)) {
        for (const r of readers) {
          const doc = r && r._iframeWindow && r._iframeWindow.document;
          if (doc) removeElementById(doc, "agent-zotero-popup-css");
        }
      }
    } catch (e) {}

    if (global.Zotero.Reader && typeof global.Zotero.Reader.unregisterEventListener === "function") {
      for (const [type, handler] of state.readerListeners) {
        try {
          global.Zotero.Reader.unregisterEventListener(type, handler);
        } catch (e) {}
      }
    }
    state.readerListeners = [];

    if (state.registeredPaneID && global.Zotero.ItemPaneManager) {
      try {
        global.Zotero.ItemPaneManager.unregisterSection(state.registeredPaneID);
      } catch (e) {}
      state.registeredPaneID = null;
    }

    for (const [lv, fns] of state.libraryViewCleanup.entries()) {
      for (const fn of fns) {
        try {
          fn();
        } catch (e) {}
      }
      state.libraryViewCleanup.delete(lv);
    }
    state.windowLibraryViews.clear();

    for (const [win, fns] of state.windowCleanup.entries()) {
      for (const fn of fns) {
        try {
          fn();
        } catch (e) {}
      }
      state.windowCleanup.delete(win);
    }

    try {
      for (const { tabID, win } of state.openTabs.values()) {
        const targetWin = win || (global.Zotero.getMainWindow && global.Zotero.getMainWindow());
        const Zotero_Tabs = targetWin && targetWin.Zotero_Tabs;
        if (Zotero_Tabs) {
          try {
            Zotero_Tabs.close(tabID);
          } catch (e) {}
        }
      }
    } catch (e) {}
    state.openTabs.clear();
    state.tabToItemKey.clear();
    state.sidebarInstances.clear();
    state.itemTitleCache.clear();
    state.detectedCLIsCache = null;
  }

  const exported = {
    startup,
    shutdown,
    onMainWindowLoad,
    onMainWindowUnload,
    onLibraryViewLoad,
    onLibraryViewUnload,
    openMarkdownReader,
    openPreferences,
    askInSidebar,
    // Helpers exposed for preferences.js
    getPrefs: () => Prefs.getAll(),
    setPref: (k, v) => {
      const prevLang = k === "targetLang" ? Prefs.get("targetLang") : null;
      const prevUiLang = k === "uiLang" ? Prefs.get("uiLang") : null;
      Prefs.set(k, v);
      if (k === "targetLang" && String(prevLang || "").trim() !== String(v || "").trim()) {
        handleTargetLangChange(prevLang, v);
      } else if (k === "uiLang" && String(prevUiLang || "").trim() !== String(v || "").trim()) {
        handleUiLangChange(prevUiLang, v);
      } else if (k === "cliBackend") {
        const synced = syncActiveBackendModelPrefs(v);
        for (const tabKey of state.openTabs.keys()) {
          emitToTab(tabKey, "backend-changed", { backend: v });
        }
        pushAgentPanelUpdate(state.activeAgentItem, null, {
          backend: v,
          model: synced.model,
          thinking: synced.thinking,
        });
      }
    },
    syncUiLang: (prevLang, nextLang) => handleUiLangChange(prevLang, nextLang),
    setEnabled: (flag) => setServiceEnabled(flag),
    isEnabled: () => isServiceEnabled(),
    getZoteroAgentStatus: () => getZoteroAgentStatus(),
    buildLibraryContext: (parent, question, scope, lang) => buildLibraryContext(parent, question, scope, lang),
    resetPrefs: () => Prefs.resetAll(),
    getDefaultPrompts: (langOverride) => getLangDefaultPrompts(langOverride),
    notifyPromptsChanged: () => {
      const qps = getEffectiveQuickPrompts();
      const pps = getEffectiveFullPaperPrompts();
      pushAgentPanelUpdate(state.activeAgentItem, null, {
        quickPrompts: qps,
        paperPrompts: pps,
        literatureReviewLabel: getLiteratureReviewSpec(state.activeAgentItem).label,
      });
      for (const k of state.openTabs.keys()) {
        emitToTab(k, "prompts-updated", { quickPrompts: qps });
      }
    },
    detectCLIs: () => Runner.detectCLIs(Prefs.getAll()),
    detectDesktopApps: () => (typeof Runner.detectDesktopApps === "function" ? Runner.detectDesktopApps() : Promise.resolve({})),
    scanBackendBinding: (backend, opts = {}) =>
      typeof Runner.scanBackendBinding === "function"
        ? Runner.scanBackendBinding(backend, Prefs.getAll(), opts)
        : Promise.resolve({ backend, models: [], boundModel: "", boundThinking: "", modelEfforts: {}, thinkingOptions: [""], source: "" }),
    testCLI: (prompt, backendOverride) => {
      const labels = getPromptLabels();
      return Runner.run({
        prompt: prompt || labels.testPrompt,
        systemPrompt: labels.testSystemPrompt,
        prefs: Prefs.getAll(),
        backendOverride,
      });
    },
    getCacheStats: () => Cache.getStats(),
    scanTranslationHealth: () => Cache.scanTranslationHealth(),
    stopRepairTranslations: () => {
      abortRun("tr-repair");
    },
    async repairCorruptedTranslations({ onProgress } = {}) {
      const runKey = "tr-repair";
      if (state.activeRuns.has(runKey)) {
        throw new Error("修复任务正在运行中");
      }
      const ctrl = new global.AbortController();
      state.activeRuns.set(runKey, ctrl);
      const prefs = Prefs.getAll();
      const { glFile, trFile: activeTrFile } = getLangCacheFiles(prefs.targetLang);
      const root = Cache.getRootDir();
      let repaired = 0;
      let failed = 0;
      let skipped = 0;
      let aborted = false;

      try {
        if (!(await global.IOUtils.exists(root))) {
          return { repaired, failed, skipped, aborted, remaining: { scanned: 0, corrupted: 0 } };
        }
        const children = await global.IOUtils.getChildren(root);
        const targets = [];
        for (const dir of children) {
          const itemKey = String(dir || "").split(/[\\/]/).pop();
          if (!itemKey || itemKey.startsWith("_")) continue;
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
          for (const trPath of trPaths) {
            const trName = String(trPath || "").split(/[\\/]/).pop();
            try {
              const tr = JSON.parse(await global.IOUtils.readUTF8(trPath));
              const health = Cache.inspectTranslationHealth(doc, tr);
              if (health.corrupted) {
                targets.push({ itemKey, dir, trPath, trName, doc, tr, health });
              }
            } catch (e) {
              targets.push({
                itemKey,
                dir,
                trPath,
                trName,
                doc,
                tr: {},
                health: { corrupted: true, severeDrift: true, badIds: [], orphanIds: [] },
              });
            }
          }
        }

        const total = targets.length;
        for (let i = 0; i < targets.length; i++) {
          if (ctrl.signal.aborted) {
            aborted = true;
            break;
          }
          const target = targets[i];
          const { itemKey, trPath, trName, doc, tr, health } = target;
          if (typeof onProgress === "function") {
            try {
              onProgress({ done: i, total, itemKey });
            } catch (_) {}
          }
          try {
            // Chinese source with Chinese target (e.g. legacy 836ULNPN cache): drop bogus translation file
            if (trName === activeTrFile && shouldSkipTranslationForDoc(doc, prefs.targetLang)) {
              await global.IOUtils.remove(trPath);
              repaired++;
              continue;
            }
            // Only re-translate active target-language translation files automatically
            if (trName !== activeTrFile) {
              skipped++;
              continue;
            }

            const glossary = (await Cache.readJSON(itemKey, glFile, [])) || [];
            const next = Object.assign({}, tr && typeof tr === "object" ? tr : {});
            for (const oid of health.orphanIds || []) {
              delete next[oid];
            }

            if (health.severeDrift) {
              const res = await Chunker.translateAll({
                blocks: doc.blocks,
                existingTranslations: {},
                glossary,
                runner: Runner,
                prefs,
                signal: ctrl.signal,
                force: true,
                onUpdate: async (allTranslations) => {
                  await Cache.writeJSON(itemKey, trName, allTranslations);
                },
              });
              await Cache.writeJSON(itemKey, trName, res.translations || {});
              try {
                const libId = global.Zotero?.Libraries?.userLibraryID;
                const pItem = libId && global.Zotero?.Items?.getByLibraryAndKey ? global.Zotero.Items.getByLibraryAndKey(libId, itemKey) : null;
                if (pItem) syncFulltextNoteIfEnabled(pItem, itemKey, doc, res.translations || {}, glossary, { cacheOnly: true }).catch(() => {});
              } catch (_) {}
              repaired++;
            } else {
              const byId = new Map((doc.blocks || []).map((b) => [b.id, b]));
              const toFix = (health.badIds || []).filter((id) => {
                const b = byId.get(id);
                return b && Chunker.isTranslatableBlock(b);
              });
              if (!toFix.length && !(health.orphanIds || []).length) {
                skipped++;
                continue;
              }
              for (const id of toFix) {
                if (ctrl.signal.aborted) {
                  aborted = true;
                  break;
                }
                const block = byId.get(id);
                const fixed = await Chunker.translateBlock({
                  block,
                  glossary,
                  runner: Runner,
                  prefs,
                  signal: ctrl.signal,
                });
                if (fixed && String(fixed).trim()) {
                  next[id] = String(fixed).trim();
                  await Cache.writeJSON(itemKey, trName, next);
                }
              }
              if (!aborted) {
                await Cache.writeJSON(itemKey, trName, next);
                try {
                  const libId = global.Zotero?.Libraries?.userLibraryID;
                  const pItem = libId && global.Zotero?.Items?.getByLibraryAndKey ? global.Zotero.Items.getByLibraryAndKey(libId, itemKey) : null;
                  if (pItem) syncFulltextNoteIfEnabled(pItem, itemKey, doc, next, glossary, { cacheOnly: true }).catch(() => {});
                } catch (_) {}
                repaired++;
              }
            }
          } catch (e) {
            if (e && e.name === "AbortError") {
              aborted = true;
              break;
            }
            failed++;
            try { global.Zotero.logError(e); } catch (_) {}
          }
        }

        const remaining = await Cache.scanTranslationHealth();
        return { repaired, failed, skipped, aborted, remaining };
      } finally {
        if (state.activeRuns.get(runKey) === ctrl) {
          state.activeRuns.delete(runKey);
        }
      }
    },
    clearCache: () => Cache.clearAll(),
    openCacheDir: async () => {
      try {
        const dir = await Cache.ensureDir(Cache.getRootDir());
        if (global.Zotero.File && typeof global.Zotero.File.reveal === "function") {
          global.Zotero.File.reveal(dir);
        }
      } catch (e) {
        global.Zotero.logError(e);
      }
    },
    get rootURI() {
      return state.rootURI;
    },
    setMineruToken: async (val) => {
      if (global.AgentZoteroMinerU && typeof global.AgentZoteroMinerU.saveToken === "function") {
        return await global.AgentZoteroMinerU.saveToken(val, Prefs);
      }
      Prefs.set("mineruApiToken", String(val || "").trim());
      return String(val || "").trim();
    },
    testMineruToken: async (val) => {
      if (!global.AgentZoteroMinerU || typeof global.AgentZoteroMinerU.testToken !== "function") {
        throw new Error("MinerU 模块未加载");
      }
      const tok = val !== undefined ? val : Prefs.get("mineruApiToken");
      return await global.AgentZoteroMinerU.testToken(tok, Prefs.get("mineruApiUrl"));
    },
    getIconURI: (name) => state.rootURI + "icons/" + (name || "prefs-64.png"),
    getVersion: () => state.version,
    getPresets: () => Constants.CLI_PRESETS,
    getReadingTheme: () => resolveReadingTheme(),
    markdown: MD,
    getReaderBootstrap(itemKey) {
      const entry = state.openTabs.get(itemKey);
      if (!entry) return null;
      return {
        bridge: entry.bridge,
        md: MD,
        theme: resolveReadingTheme(),
        autoTranslate: Boolean(entry.autoTranslate),
      };
    },
    async getAgentBootstrap(callerWin = null) {
      const win = resolveAgentPanelWindow(callerWin);
      const ps = getPanelState(win, true);
      if (ps && ps.iframe) revealAgentIframe(ps.iframe);
      const bridge = (ps && ps.bridge) || createAgentPanelBridge(win);
      if (ps) ps.bridge = bridge;
      if (!state.activeAgentWin || win === state.activeAgentWin) {
        state.agentPanelBridge = bridge;
      }
      const item =
        (ps && ps.activeItem) ||
        (!callerWin ? state.activeAgentItem : null) ||
        getActiveOpenReaderItem(win) ||
        getSelectedCollectionOrLibraryContext(win, getActiveLibraryView(win));
      let msgs = [];
      if (item) {
        setWindowActiveItem(win, item);
      }
      const prefs = Prefs.getAll();
      const theme = resolveReadingTheme(win);
      const backend = prefs.cliBackend || "claude";
      const customTemplate = prefs.customTemplate || "";
      const isVirtualScope = Boolean(item && item.isVirtualScope);
      const scopeKind = (item && item.scopeKind) || "item";
      const literatureReviewLabel = getLiteratureReviewSpec(item).label;
      let libraryScope = prefs.libraryScope || "item";
      if (isVirtualScope && libraryScope === "item") {
        libraryScope = scopeKind === "collection" ? "collection" : "library";
      }
      const fontSize = Number(prefs.defaultFontSize) || 24;
      const lineHeight = Number(prefs.readerLineHeight) || 1.8;
      const font = prefs.readerFont || "serif";
      const model = getEffectiveModel(prefs, backend);
      const thinking = getEffectiveThinking(prefs, backend);
      const thinkingOptions = Runner.getThinkingOptions(backend);
      let sessions = [];
      let activeSessionId = "";
      let running = false;
      if (item) {
        const sObj = await getActiveSessionObj(item.key);
        sessions = buildSessionSummaries(item.key, sObj.data);
        activeSessionId = sObj.data.activeId;
        msgs = sObj.session.messages || [];
        running = state.activeRuns.has(`sb:${item.key}:${sObj.session.id}`);
      }
      const baseCiteIndex = isVirtualScope
        ? { isVirtualScope: true, blocks: {}, pageToBlock: {}, order: [], totalPages: 0 }
        : item
        ? await getCiteIndex(item.key)
        : null;
      const citeIndex = item ? await attachCitedItemTitles(baseCiteIndex, msgs, item.libraryID) : baseCiteIndex;
      const detected = await getDetectedCLIsCached(prefs);
      let pendingQuote = null;
      const pq = (ps && ps.pendingQuote) || (!callerWin ? state.pendingAgentQuote : null);
      if (
        pq &&
        pq.quote &&
        (!pq.itemKey || (item && pq.itemKey === item.key))
      ) {
        pendingQuote = pq.quote;
        if (ps) ps.pendingQuote = null;
        if (!state.activeAgentWin || win === state.activeAgentWin || !callerWin) {
          state.pendingAgentQuote = null;
        }
      }
      const bpPrompt =
        ps && ps.pendingBatchParsePrompt !== undefined && ps.pendingBatchParsePrompt !== null
          ? ps.pendingBatchParsePrompt
          : !callerWin
          ? state.pendingBatchParsePrompt || null
          : null;
      const mcpAccessMode = normalizeMcpAccessMode(prefs.mcpAccessMode);
      const snapshot = {
        theme,
        itemKey: item ? item.key : "",
        title: item ? getItemTitle(item) : "",
        isVirtualScope,
        scopeKind,
        literatureReviewLabel,
        backend,
        model,
        thinking,
        thinkingOptions,
        modelChoices: [],
        customTemplate,
        libraryScope,
        mcpAccessMode,
        fontSize,
        lineHeight,
        font,
        citeIndex,
        sessions,
        activeSessionId,
        messages: msgs,
        streaming: running,
        statusText: running ? "思考中…" : "已就绪",
        batchParsePrompt: bpPrompt,
        batchParse: getBatchParseSnapshot(),
      };
      if (pendingQuote) snapshot.pendingQuote = pendingQuote;
      return {
        bridge,
        md: MD,
        theme,
        isVirtualScope,
        scopeKind,
        literatureReviewLabel,
        backend,
        model,
        thinking,
        thinkingOptions,
        modelChoices: [],
        customTemplate,
        libraryScope,
        mcpAccessMode,
        fontSize,
        lineHeight,
        font,
        citeIndex,
        sessions,
        activeSessionId,
        detected,
        presets: Constants.CLI_PRESETS,
        quickPrompts: getEffectiveQuickPrompts(),
        paperPrompts: getEffectiveFullPaperPrompts(),
        snapshot,
      };
    },
  };

  global.AgentZotero = exported;
  global.CLICompanion = exported;
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
