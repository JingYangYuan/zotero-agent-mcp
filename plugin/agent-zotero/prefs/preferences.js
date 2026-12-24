/* Agent-Zotero — Preferences Pane (mirrors Zotero-Agent's exact lifecycle & XUL layout)
 *
 * Uses MutationObserver (start()) because Zotero 11 injects preference pane
 * scripts before the pane DOM exists and does NOT re-fire DOMContentLoaded or
 * inline onload handlers on dynamically added XUL fragments.
 */
(function () {
  if (window.__agentZoteroPrefsLoaded) return;
  window.__agentZoteroPrefsLoaded = true;

  const XUL = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";
  const HTML = "http://www.w3.org/1999/xhtml";
  const PREFIX = "extensions.agent-zotero.";

  const $ = (id) => window.document.getElementById(id);
  const api = () => (typeof Zotero !== "undefined" ? Zotero.AgentZotero : null);
  const P = (k) => {
    try {
      return Zotero.Prefs.get(PREFIX + k, true);
    } catch (e) {
      return undefined;
    }
  };
  const S = (k, v) => {
    try {
      Zotero.Prefs.set(PREFIX + k, v, true);
    } catch (e) {}
  };

  const STRINGS = {
    "zh-CN": {
      service: "服务", enableService: "启用服务", autosaveItem: "原文与译文自动同步为条目笔记（兼容 Zotero-Agent）",
      fulltextSection: "全文解析", mineruPlaceholder: "留空 = 自动回退本地 PyMuPDF",
      show: "显示", hide: "隐藏", test: "测试",
      parserEngine: "解析引擎", extractImages: "提取图片", mineruOcr: "强制 OCR",
      mineruModel: "MinerU 模型", mineruLang: "文档语言",
      autoClean: "自动净化与 AI 精校原文（去页眉/接断句/补参考文献）",
      agentSection: "Agent 伴读", detecting: "检测中…", detect: "检测", testConn: "连接测试",
      customTitle: "未在列表中的客户端？自定义命令",
      customDesc: "填写任意本地 CLI 命令模板（支持 {{prompt}} / {{model}} 占位符，留空占位符时通过 stdin 传入）。",
      useDefault: "设为默认",
      readingSection: "阅读与联动", defaultView: "默认视图", libScope: "检索范围",
      targetLang: "目标语言", glossaryFirst: "翻译前自动提取术语表", includeCtx: "伴读自动附带正文上下文",
      advanced: "高级", advDesc: "语言 · 路径 · 超时 · 代理 · 提示词 · 缓存",
      expand: "展开", collapse: "收起", uiLang: "界面语言",
      cliPath: "CLI 路径", autoDetectPh: "留空 = 自动检测",
      cliModel: "指定模型", defaultModelPh: "留空 = 使用 CLI 默认模型",
      timeoutSec: "超时（秒）", maxCtx: "上下文上限", extraArgs: "附加参数", httpProxy: "HTTP 代理",
      trPrompt: "翻译 Prompt", exPrompt: "伴读 Prompt", sumPrompt: "全文导读 Prompt",
      qpPrompt: "快捷指令 Prompt", qpReset: "恢复此条默认",
      qpHint: "点击侧栏快捷按钮或划词操作时，对话气泡仅显示指令名，并与此处提示词保持一致。",
      openDir: "打开目录", clearCache: "清理缓存", resetAll: "恢复默认",
      running: "运行中", stopped: "已停用", notReady: "未就绪",
      targetLangSynced: "已切换目标语言为 {lang}（默认提示词已同步适配）",
    },
    "zh-TW": {
      service: "服務", enableService: "啟用服務", autosaveItem: "原文與譯文自動同步為條目筆記（相容 Zotero-Agent）",
      fulltextSection: "全文解析", mineruPlaceholder: "留空 = 自動回退本機 PyMuPDF",
      show: "顯示", hide: "隱藏", test: "測試",
      parserEngine: "解析引擎", extractImages: "擷取圖片", mineruOcr: "強制 OCR",
      mineruModel: "MinerU 模型", mineruLang: "文件語言",
      autoClean: "自動淨化與 AI 精校原文（去頁首/接斷句/補參考文獻）",
      agentSection: "Agent 伴讀", detecting: "偵測中…", detect: "偵測", testConn: "連線測試",
      customTitle: "未在清單中的用戶端？自訂指令",
      customDesc: "填寫任意本機 CLI 指令範本（支援 {{prompt}} / {{model}} 預留位置，留空時透過 stdin 傳入）。",
      useDefault: "設為預設",
      readingSection: "閱讀與聯動", defaultView: "預設檢視", libScope: "檢索範圍",
      targetLang: "目標語言", glossaryFirst: "翻譯前自動擷取術語表", includeCtx: "伴讀自動附帶正文上下文",
      advanced: "進階", advDesc: "語言 · 路徑 · 逾時 · 代理 · 提示詞 · 快取",
      expand: "展開", collapse: "收起", uiLang: "介面語言",
      cliPath: "CLI 路徑", autoDetectPh: "留空 = 自動偵測",
      cliModel: "指定模型", defaultModelPh: "留空 = 使用 CLI 預設模型",
      timeoutSec: "逾時（秒）", maxCtx: "上下文上限", extraArgs: "附加參數", httpProxy: "HTTP 代理",
      trPrompt: "翻譯 Prompt", exPrompt: "伴讀 Prompt", sumPrompt: "全文導讀 Prompt",
      qpPrompt: "快捷指令 Prompt", qpReset: "恢復此條預設",
      qpHint: "點擊側欄快捷按鈕或劃詞操作時，對話氣泡僅顯示指令名稱，並與此處提示詞保持一致。",
      openDir: "開啟目錄", clearCache: "清理快取", resetAll: "恢復預設",
      running: "執行中", stopped: "已停用", notReady: "未就緒",
      targetLangSynced: "已切換目標語言為 {lang}（預設提示詞已同步適配）",
    },
    en: {
      service: "Service", enableService: "Enable service", autosaveItem: "Auto-sync original & translation as item note (Zotero-Agent compatible)",
      fulltextSection: "Full-text parsing", mineruPlaceholder: "Empty = fallback to local PyMuPDF",
      show: "Show", hide: "Hide", test: "Test",
      parserEngine: "Parser engine", extractImages: "Extract images", mineruOcr: "Force OCR",
      mineruModel: "MinerU model", mineruLang: "Document language",
      autoClean: "Auto-clean & AI-proofread text (headers / split lines / references)",
      agentSection: "Agent companion", detecting: "Detecting…", detect: "Detect", testConn: "Test connection",
      customTitle: "Client not listed? Custom command",
      customDesc: "Enter any local CLI command template (supports {{prompt}} / {{model}}; uses stdin when omitted).",
      useDefault: "Use as default",
      readingSection: "Reading & sync", defaultView: "Default view", libScope: "Search scope",
      targetLang: "Target language", glossaryFirst: "Extract glossary before translating", includeCtx: "Include full-text context",
      advanced: "Advanced", advDesc: "Language · Paths · Timeout · Proxy · Prompts · Cache",
      expand: "Expand", collapse: "Collapse", uiLang: "UI language",
      cliPath: "CLI path", autoDetectPh: "Empty = auto-detect",
      cliModel: "Model override", defaultModelPh: "Empty = CLI default model",
      timeoutSec: "Timeout (s)", maxCtx: "Context limit", extraArgs: "Extra args", httpProxy: "HTTP proxy",
      trPrompt: "Translation Prompt", exPrompt: "Companion Prompt", sumPrompt: "Summary Prompt",
      qpPrompt: "Quick Prompt", qpReset: "Reset this prompt",
      qpHint: "Quick buttons and selection actions show only the short label and use the prompt defined here.",
      openDir: "Open folder", clearCache: "Clear cache", resetAll: "Reset defaults",
      running: "Running", stopped: "Disabled", notReady: "Not ready",
      targetLangSynced: "Target language switched to {lang} (default prompts synced)",
    },
    ja: {
      service: "サービス", enableService: "サービスを有効化", autosaveItem: "原文と訳文をアイテムノートへ自動同期（Zotero-Agent 互換）",
      fulltextSection: "全文解析", mineruPlaceholder: "空欄 = ローカル PyMuPDF へ自動フォールバック",
      show: "表示", hide: "隠す", test: "テスト",
      parserEngine: "解析エンジン", extractImages: "画像を抽出", mineruOcr: "強制 OCR",
      mineruModel: "MinerU モデル", mineruLang: "文書言語",
      autoClean: "自動クリーン＆AI 校正（ヘッダー除去／段落結合／参考文献補完）",
      agentSection: "Agent 伴読", detecting: "検出中…", detect: "検出", testConn: "接続テスト",
      customTitle: "一覧にないクライアント？カスタムコマンド",
      customDesc: "任意のローカル CLI コマンドテンプレート（{{prompt}} / {{model}} 対応、省略時は stdin）。",
      useDefault: "デフォルトにする",
      readingSection: "閲覧と連携", defaultView: "デフォルト表示", libScope: "検索範囲",
      targetLang: "翻訳先言語", glossaryFirst: "翻訳前に用語集を自動抽出", includeCtx: "本文コンテキストを自動添付",
      advanced: "詳細", advDesc: "言語 · パス · タイムアウト · プロキシ · プロンプト · キャッシュ",
      expand: "展開", collapse: "折りたたむ", uiLang: "UI 言語",
      cliPath: "CLI パス", autoDetectPh: "空欄 = 自動検出",
      cliModel: "モデル指定", defaultModelPh: "空欄 = CLI デフォルト",
      timeoutSec: "タイムアウト（秒）", maxCtx: "コンテキスト上限", extraArgs: "追加引数", httpProxy: "HTTP プロキシ",
      trPrompt: "翻訳プロンプト", exPrompt: "伴読プロンプト", sumPrompt: "要約プロンプト",
      qpPrompt: "クイックプロンプト", qpReset: "この項目を初期化",
      qpHint: "サイドバーや選択メニューでは短いラベルのみ表示され、ここのプロンプトが使用されます。",
      openDir: "フォルダを開く", clearCache: "キャッシュ削除", resetAll: "デフォルトに戻す",
      running: "実行中", stopped: "停止中", notReady: "未準備",
      targetLangSynced: "翻訳先言語を {lang} に切り替えました（デフォルトプロンプトを同期済み）",
    },
  };

  const state = {
    lang: "zh-CN",
    initialized: false,
    armedAt: 0,
    detected: {},
    showMore: false,
    toastTimer: null,
    quickPrompts: [],
    defaultPrompts: { summaryPrompt: "", quickPrompts: [] },
  };

  function t(key, vars) {
    let table = STRINGS[state.lang] || STRINGS["zh-CN"];
    let s = table[key];
    if (s === undefined) s = STRINGS["zh-CN"][key];
    if (s === undefined) s = key;
    if (vars) {
      for (let [k, v] of Object.entries(vars)) s = s.split("{" + k + "}").join(String(v));
    }
    return s;
  }

  function detectLang() {
    let saved = P("uiLang");
    if (saved && STRINGS[saved]) return saved;
    try {
      let mcpSaved = Zotero.Prefs.get("zotero-agent-mcp.uiLang");
      if (mcpSaved && STRINGS[mcpSaved]) return mcpSaved;
    } catch (e) {}
    let loc = "";
    try {
      loc = String(Zotero.locale || "").toLowerCase();
    } catch (e) {}
    if (!loc) return "zh-CN";
    if (loc.includes("zh")) {
      return loc.includes("tw") || loc.includes("hk") || loc.includes("hant") ? "zh-TW" : "zh-CN";
    }
    if (loc.includes("ja")) return "ja";
    return "en";
  }

  function applyI18n() {
    for (let elNode of window.document.querySelectorAll("[data-i18n]")) {
      let val = t(elNode.getAttribute("data-i18n"));
      if (elNode.hasAttribute("label")) elNode.setAttribute("label", val);
      else if (elNode.hasAttribute("value")) elNode.setAttribute("value", val);
      else elNode.textContent = val;
    }
    for (let elNode of window.document.querySelectorAll("[data-i18n-ph]")) {
      elNode.setAttribute("placeholder", t(elNode.getAttribute("data-i18n-ph")));
    }
  }

  function refreshToggleLabels() {
    let mineru = $("az-mineru-token");
    let mt = $("az-mineru-toggle");
    if (mt) mt.setAttribute("label", mineru && mineru.getAttribute("type") === "text" ? t("hide") : t("show"));
    let adv = $("az-advanced");
    let ab = $("az-adv-toggle");
    if (ab) ab.setAttribute("label", adv && !adv.hasAttribute("hidden") ? t("collapse") : t("expand"));
  }

  function bindLang() {
    let ml = $("az-ui-lang");
    if (!ml) return;
    ml.value = state.lang;
    ml.addEventListener("command", () => {
      let v = ml.value;
      if (!STRINGS[v]) return;
      state.lang = v;
      S("uiLang", v);
      try {
        Zotero.Prefs.set("zotero-agent-mcp.uiLang", v);
      } catch (e) {}
      applyI18n();
      refreshToggleLabels();
      refreshStatus();
      renderCLIList();
      if ($("az-advanced") && !$("az-advanced").hasAttribute("hidden")) refreshAdvancedInfo();
    });
  }

  function el(ns, tag, attrs, text) {
    let node = window.document.createElementNS(ns, tag);
    if (attrs) {
      for (let [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null) continue;
        if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function toast(msg) {
    let node = $("az-toast");
    if (!node) return;
    node.textContent = msg;
    node.classList.add("show");
    if (state.toastTimer) clearTimeout(state.toastTimer);
    let ms = msg && msg.length > 24 ? 4000 : 1800;
    state.toastTimer = setTimeout(() => node.classList.remove("show"), ms);
  }

  function showResult(text, detail = "") {
    let out = $("az-test-result");
    if (out) out.textContent = text || "";
    let pre = $("az-test-detail");
    if (!pre) return;
    if (!detail) {
      pre.setAttribute("hidden", "hidden");
      pre.textContent = "";
      return;
    }
    pre.removeAttribute("hidden");
    pre.textContent = detail;
  }

  function setBusy(btn, busy) {
    if (!btn) return;
    btn.disabled = !!busy;
  }

  function bindCheck(id, key, cb) {
    let node = $(id);
    if (!node) return;
    let cur = P(key);
    node.checked = cur === undefined ? false : !!cur;
    node.addEventListener("command", () => {
      S(key, !!node.checked);
      if (cb) cb();
    });
  }

  function bindInput(id, key, numeric = false) {
    let node = $(id);
    if (!node) return;
    let cur = P(key);
    node.value = cur === undefined || cur === null ? "" : String(cur);
    let save = () => {
      if (numeric) {
        let n = parseInt(node.value, 10);
        S(key, isNaN(n) ? 0 : n);
      } else {
        S(key, node.value);
      }
    };
    node.addEventListener("change", save);
    node.addEventListener("input", save);
  }

  function bindMenu(id, key, cb) {
    let node = $(id);
    if (!node) return;
    let cur = P(key);
    if (cur !== undefined && cur !== null) node.value = String(cur);
    node.addEventListener("command", () => {
      S(key, node.value);
      if (cb) cb(node.value);
    });
  }

  function refreshStatus() {
    let h = api();
    let prefs = h ? h.getPrefs() : {};
    let serviceOn = prefs.enabled !== false;
    let active = prefs.cliBackend || "claude";
    let cliPath = active === "custom" ? (prefs.customTemplate || "") : (state.detected[active] || "");
    let cliOk = Boolean(cliPath);
    let pill = $("az-status");
    if (pill) {
      if (!serviceOn) {
        pill.textContent = t("stopped");
        pill.className = "az-pill off";
      } else {
        pill.textContent = cliOk ? t("running") : t("notReady");
        pill.className = cliOk ? "az-pill" : "az-pill off";
      }
    }
    let pathEl = $("az-path");
    if (pathEl) {
      pathEl.textContent = cliPath || "—";
    }
  }

  const TOP_CLI_IDS = [
    "claude",
    "agy",
    "codex",
    "gemini",
    "workbuddy",
    "pi",
    "dsh",
    "zcode",
    "minimax",
    "kimi",
    "omp",
  ];

  function buildCliRow(d, path, active) {
    let row = el(XUL, "hbox", { align: "center", class: "az-client" });
    row.appendChild(el(HTML, "span", { class: "az-name" }, d.label || d.name || d.id));
    row.appendChild(
      el(HTML, "span", { class: "az-badge " + (path ? "ok" : "") }, path ? "已安装" : "未安装"),
    );
    if (active === d.id) {
      row.appendChild(el(HTML, "span", { class: "az-badge warn", style: "margin-left:6px" }, "默认"));
    }
    row.appendChild(el(XUL, "spacer", { flex: "1" }));

    if (path && active !== d.id) {
      row.appendChild(
        el(XUL, "button", {
          label: "设为默认",
          title: path,
          oncommand: () => {
            S("cliBackend", d.id);
            renderCLIList();
            refreshStatus();
            toast(`已切换默认 CLI：${d.label || d.id}`);
          },
        }),
      );
    }

    if (path) {
      row.appendChild(
        el(XUL, "button", {
          label: "测试",
          title: path,
          oncommand: (ev) => runTest(d.id, ev.target),
        }),
      );
    }
    return row;
  }

  function renderCLIList() {
    let list = $("az-cli-list");
    let h = api();
    if (!list || !h) return;
    while (list.firstChild) list.removeChild(list.firstChild);

    let prefs = h.getPrefs();
    let active = prefs.cliBackend || "claude";
    let presets = (typeof h.getPresets === "function" ? h.getPresets() : {}) || {};
    let defs = Object.values(presets).filter((p) => p && p.id !== "custom");
    if (!defs.length) {
      defs = [
        { id: "claude", label: "Claude Code", command: "claude" },
        { id: "codex", label: "Codex CLI", command: "codex" },
        { id: "agy", label: "Antigravity CLI", command: "agy" },
      ];
    }

    let installed = 0;
    for (let d of defs) {
      if (state.detected[d.id]) installed++;
    }

    let byId = new Map(defs.map((d) => [d.id, d]));
    let top = TOP_CLI_IDS.map((id) => byId.get(id)).filter(Boolean);
    top.sort((a, b) => {
      let aa = a.id === active ? 0 : state.detected[a.id] ? 1 : 2;
      let ba = b.id === active ? 0 : state.detected[b.id] ? 1 : 2;
      if (aa !== ba) return aa - ba;
      return TOP_CLI_IDS.indexOf(a.id) - TOP_CLI_IDS.indexOf(b.id);
    });

    let rest = defs.filter((d) => !TOP_CLI_IDS.includes(d.id));
    rest.sort((a, b) => {
      let aa = a.id === active ? 0 : state.detected[a.id] ? 1 : 2;
      let ba = b.id === active ? 0 : state.detected[b.id] ? 1 : 2;
      if (aa !== ba) return aa - ba;
      return String(a.label || a.id).localeCompare(String(b.label || b.id));
    });

    for (let d of top) list.appendChild(buildCliRow(d, state.detected[d.id] || "", active));
    if (rest.length) {
      let moreRow = el(XUL, "hbox", { class: "az-more-row", align: "center" });
      moreRow.appendChild(
        el(XUL, "button", {
          label: state.showMore ? "收起更多" : `更多客户端（${rest.length}）`,
          oncommand: () => {
            state.showMore = !state.showMore;
            renderCLIList();
          },
        }),
      );
      list.appendChild(moreRow);
      if (state.showMore) {
        for (let d of rest) list.appendChild(buildCliRow(d, state.detected[d.id] || "", active));
      }
    }

    let summary = $("az-cli-summary");
    if (summary) {
      summary.textContent = `${installed} 个已安装 · 默认：${active}`;
    }
    refreshStatus();
  }

  async function detectCLIs(showToast = false) {
    let h = api();
    if (!h) {
      surfaceError("Zotero.AgentZotero 尚未就绪");
      return;
    }
    let summary = $("az-cli-summary");
    if (summary) summary.textContent = "检测中…";
    try {
      state.detected = await h.detectCLIs();
      renderCLIList();
      if (showToast) toast("本机 CLI 检测完成");
    } catch (e) {
      if (summary) summary.textContent = `检测失败：${e.message || e}`;
      showResult(`检测失败：${e.message || e}`);
    }
  }

  async function runTest(backendOverride, btn) {
    let h = api();
    if (!h) return;
    let backend = backendOverride || P("cliBackend") || "claude";
    let targetBtn = btn || $("az-btn-test");
    setBusy(targetBtn, true);
    showResult("测试中…");
    let t0 = Date.now();
    try {
      let res = await h.testCLI("请只回复：连接正常", backend);
      showResult(`连接正常 · ${Date.now() - t0}ms · ${backend}`, res.text && res.text.trim() !== "连接正常" ? res.text.trim() : "");
      toast(`${backend} 连接正常`);
    } catch (e) {
      showResult(`失败：${e.message || e}`);
      toast(`${backend} 测试失败`);
    } finally {
      setBusy(targetBtn, false);
    }
  }

  async function refreshAdvancedInfo() {
    let h = api();
    let elInfo = $("az-cache-info");
    if (!h || !elInfo) return;
    try {
      let stats = await h.getCacheStats();
      elInfo.textContent = `已缓存文献：${stats.items} 篇 · ${stats.dir}`;
    } catch (e) {}
  }

  function getQuickPromptsCopy() {
    let h = api();
    let defList = (h && typeof h.getDefaultPrompts === "function" ? h.getDefaultPrompts().quickPrompts : []) || [];
    state.defaultPrompts = (h && typeof h.getDefaultPrompts === "function" ? h.getDefaultPrompts() : null) || {
      summaryPrompt: "",
      quickPrompts: [],
    };
    let raw = P("quickPromptsJson");
    let list = [];
    if (raw) {
      try {
        let parsed = JSON.parse(String(raw));
        if (Array.isArray(parsed)) list = parsed.filter((x) => x && x.id && x.label);
      } catch (e) {}
    }
    if (!list.length) {
      list = defList.map((x) => Object.assign({}, x));
    } else {
      let byId = new Map(list.map((x) => [x.id, x]));
      for (let d of defList) {
        if (!byId.has(d.id)) list.push(Object.assign({}, d));
      }
    }
    return list;
  }

  function renderQuickPromptEditor() {
    let sel = $("az-qp-select");
    let ta = $("az-qp-text");
    if (!sel || !ta) return;
    let prevId = sel.value || "";
    state.quickPrompts = getQuickPromptsCopy();
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    let popup = el(XUL, "menupopup", {});
    for (let qp of state.quickPrompts) {
      popup.appendChild(el(XUL, "menuitem", { value: qp.id, label: qp.label }));
    }
    sel.appendChild(popup);
    let target = state.quickPrompts.find((q) => q.id === prevId) || state.quickPrompts[0];
    if (target) {
      sel.value = target.id;
      ta.value = String(target.prompt || "");
    } else {
      ta.value = "";
    }
  }

  function saveQuickPromptCurrent() {
    let sel = $("az-qp-select");
    let ta = $("az-qp-text");
    if (!sel || !ta) return;
    let id = sel.value;
    let entry = state.quickPrompts.find((q) => q.id === id);
    if (!entry) return;
    entry.prompt = ta.value;
    S("quickPromptsJson", JSON.stringify(state.quickPrompts));
    let h = api();
    if (h && typeof h.notifyPromptsChanged === "function") h.notifyPromptsChanged();
  }

  function loadAllFields() {
    let h = api();
    let logo = $("az-logo");
    if (logo && h) {
      try {
        logo.setAttribute("src", h.rootURI + "icons/prefs-64.png");
      } catch (e) {}
    }
    let ver = $("az-version");
    if (ver && h && typeof h.getVersion === "function") {
      ver.textContent = "v" + h.getVersion();
    }
    if ($("az-enabled")) $("az-enabled").checked = P("enabled") !== false;
    if ($("az-autosave-item")) $("az-autosave-item").checked = P("autoSaveTranslationToItem") !== false;
    if ($("az-lib-scope")) $("az-lib-scope").value = String(P("libraryScope") || "item");
    let mineruInput = $("az-mineru-token");
    if (mineruInput) mineruInput.value = String(P("mineruApiToken") || "");
    if ($("az-parser")) $("az-parser").value = String(P("pdfParser") || "mineru");
    if ($("az-mineru-model")) $("az-mineru-model").value = String(P("mineruModelVersion") || "vlm");
    if ($("az-mineru-lang")) $("az-mineru-lang").value = String(P("mineruLanguage") || "ch");
    if ($("az-mineru-ocr")) $("az-mineru-ocr").checked = !!P("mineruIsOcr");
    if ($("az-auto-clean")) $("az-auto-clean").checked = P("autoCleanMarkdown") !== false;
    if ($("az-view-mode")) $("az-view-mode").value = String(P("defaultViewMode") || "side-by-side");
    if ($("az-custom-tpl")) $("az-custom-tpl").value = String(P("customTemplate") || "");
    if ($("az-target-lang")) $("az-target-lang").value = String(P("targetLang") || "简体中文");
    if ($("az-extract-img")) $("az-extract-img").checked = !!P("extractImages");
    if ($("az-glossary-first")) $("az-glossary-first").checked = P("translateGlossaryFirst") !== false;
    if ($("az-include-ctx")) $("az-include-ctx").checked = P("includeFulltextContext") !== false;
    if ($("az-cli-path")) $("az-cli-path").value = String(P("cliPath") || "");
    if ($("az-cli-model")) $("az-cli-model").value = String(P("cliModel") || "");
    if ($("az-timeout")) $("az-timeout").value = String(P("timeoutSeconds") ?? 900);
    if ($("az-max-ctx")) $("az-max-ctx").value = String(P("maxContextChars") ?? 0);
    if ($("az-extra-args")) $("az-extra-args").value = String(P("cliExtraArgs") || "");
    if ($("az-proxy")) $("az-proxy").value = String(P("proxyUrl") || "");
    if ($("az-python")) $("az-python").value = String(P("pythonPath") || "");
    if ($("az-mineru-url")) $("az-mineru-url").value = String(P("mineruApiUrl") || "https://mineru.net/api/v4");
    if ($("az-tr-sys")) $("az-tr-sys").value = String(P("translateSystemPrompt") || "");
    if ($("az-ex-sys")) $("az-ex-sys").value = String(P("explainSystemPrompt") || "");
    let defPrompts = h && typeof h.getDefaultPrompts === "function" ? h.getDefaultPrompts() : { summaryPrompt: "" };
    if ($("az-sum-prompt")) $("az-sum-prompt").value = String(P("summaryPrompt") || defPrompts.summaryPrompt || "");
    renderQuickPromptEditor();
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;
    // Ignore spurious XUL command events fired while the pane is inserted
    state.armedAt = Date.now() + 400;
    let root = $("agent-zotero-prefs");
    if (root) {
      root.addEventListener(
        "command",
        (ev) => {
          if (Date.now() < state.armedAt) {
            ev.stopPropagation();
            ev.preventDefault();
          }
        },
        true,
      );
    }

    state.lang = detectLang();
    applyI18n();
    loadAllFields();
    bindLang();
    refreshToggleLabels();

    bindCheck("az-enabled", "enabled", () => {
      let h = api();
      let on = !!$("az-enabled")?.checked;
      if (h && typeof h.setEnabled === "function") h.setEnabled(on);
      refreshStatus();
      toast(on ? "已启用 Agent-Zotero" : "已停用 Agent-Zotero");
    });
    bindCheck("az-autosave-item", "autoSaveTranslationToItem");
    bindMenu("az-lib-scope", "libraryScope", () => toast("已保存检索范围"));

    // MinerU API Key input + Show/Hide + link (matches Zotero-Agent verbatim)
    let mineruInput = $("az-mineru-token");
    if (mineruInput) {
      let saveKey = () => {
        let v = mineruInput.value.trim();
        S("mineruApiToken", v);
        let h = api();
        if (h && typeof h.setMineruToken === "function") {
          h.setMineruToken(v).catch(() => {});
        }
        refreshStatus();
      };
      mineruInput.addEventListener("change", () => {
        saveKey();
        toast(mineruInput.value.trim() ? "MinerU API Key 已保存" : "已清除 MinerU API Key");
      });
      mineruInput.addEventListener("input", saveKey);
    }
    $("az-mineru-toggle")?.addEventListener("command", () => {
      if (!mineruInput) return;
      let show = mineruInput.getAttribute("type") !== "text";
      mineruInput.setAttribute("type", show ? "text" : "password");
      $("az-mineru-toggle").setAttribute("label", show ? "隐藏" : "显示");
    });
    $("az-mineru-test")?.addEventListener("command", async () => {
      let btn = $("az-mineru-test");
      let out = $("az-mineru-result");
      let h = api();
      if (!h || typeof h.testMineruToken !== "function") return;
      setBusy(btn, true);
      if (out) out.textContent = "正在校验 MinerU API Key…";
      try {
        let tok = mineruInput ? mineruInput.value.trim() : "";
        let res = await h.testMineruToken(tok);
        if (out) out.textContent = `✓ ${res.message}`;
        toast("MinerU API Key 有效");
      } catch (e) {
        if (out) out.textContent = `✗ ${e.message || e}`;
        toast("MinerU 校验失败");
      } finally {
        setBusy(btn, false);
      }
    });
    $("az-mineru-link")?.addEventListener("click", () => {
      try {
        Zotero.launchURL("https://mineru.net/apiManage");
      } catch (e) {}
    });

    bindMenu("az-parser", "pdfParser", () => {
      refreshStatus();
      toast("已保存默认解析引擎");
    });
    bindCheck("az-extract-img", "extractImages");
    const syncMineru = (k, v) => {
      try {
        if (typeof Zotero !== "undefined" && Zotero.AgentMCP && typeof Zotero.AgentMCP.syncMineruOption === "function") {
          Zotero.AgentMCP.syncMineruOption(k, v);
        } else if (typeof Zotero !== "undefined" && Zotero.Prefs) {
          Zotero.Prefs.set("zotero-agent-mcp." + k, v);
        }
      } catch (e) {}
    };
    bindCheck("az-mineru-ocr", "mineruIsOcr", () => syncMineru("mineruIsOcr", !!$("az-mineru-ocr")?.checked));
    bindCheck("az-auto-clean", "autoCleanMarkdown");
    bindMenu("az-mineru-model", "mineruModelVersion", (v) => {
      syncMineru("mineruModelVersion", v);
      toast("已保存 MinerU 模型版本");
    });
    bindMenu("az-mineru-lang", "mineruLanguage", (v) => {
      syncMineru("mineruLanguage", v);
      toast("已保存 MinerU 文档语言");
    });

    $("az-btn-detect")?.addEventListener("command", () => detectCLIs(true));
    $("az-btn-test")?.addEventListener("command", () => runTest());
    bindInput("az-custom-tpl", "customTemplate", false);
    $("az-btn-use-custom")?.addEventListener("command", () => {
      S("customTemplate", ($("az-custom-tpl")?.value || "").trim());
      S("cliBackend", "custom");
      renderCLIList();
      toast("已切换为自定义 CLI");
    });

    bindMenu("az-view-mode", "defaultViewMode", () => toast("已保存默认对照模式"));
    {
      const tlInput = $("az-target-lang");
      if (tlInput) {
        const applyTargetLang = () => {
          const next = String(tlInput.value || "").trim() || "简体中文";
          if (tlInput.value !== next) tlInput.value = next;
          const prev = String(P("targetLang") || "简体中文").trim();
          if (next === prev) return;
          const h = api();
          if (h && typeof h.setPref === "function") h.setPref("targetLang", next);
          else S("targetLang", next);
          // Immediately refresh prompt textareas to reflect language-adapted defaults
          const defs = h && typeof h.getDefaultPrompts === "function" ? h.getDefaultPrompts(next) : null;
          if ($("az-tr-sys")) $("az-tr-sys").value = String(P("translateSystemPrompt") || (defs && defs.translateSystemPrompt) || "");
          if ($("az-ex-sys")) $("az-ex-sys").value = String(P("explainSystemPrompt") || (defs && defs.explainSystemPrompt) || "");
          if ($("az-sum-prompt")) $("az-sum-prompt").value = String(P("summaryPrompt") || (defs && defs.summaryPrompt) || "");
          renderQuickPromptEditor();
          toast(t("targetLangSynced", { lang: next }));
        };
        tlInput.addEventListener("change", applyTargetLang);
        tlInput.addEventListener("blur", applyTargetLang);
      }
    }
    bindCheck("az-glossary-first", "translateGlossaryFirst");
    bindCheck("az-include-ctx", "includeFulltextContext");

    $("az-adv-toggle")?.addEventListener("command", () => {
      let box = $("az-advanced");
      if (!box) return;
      let show = box.hasAttribute("hidden");
      box.toggleAttribute("hidden", !show);
      $("az-adv-toggle").setAttribute("label", show ? "收起" : "展开");
      if (show) refreshAdvancedInfo();
    });

    bindInput("az-cli-path", "cliPath", false);
    bindInput("az-cli-model", "cliModel", false);
    bindInput("az-timeout", "timeoutSeconds", true);
    bindInput("az-max-ctx", "maxContextChars", true);
    bindInput("az-extra-args", "cliExtraArgs", false);
    bindInput("az-proxy", "proxyUrl", false);
    bindInput("az-python", "pythonPath", false);
    bindInput("az-mineru-url", "mineruApiUrl", false);
    $("az-mineru-url")?.addEventListener("change", () => {
      try {
        let v = String($("az-mineru-url")?.value || "").trim();
        if (typeof Zotero !== "undefined" && Zotero.AgentMCP && typeof Zotero.AgentMCP.syncMineruOption === "function") {
          Zotero.AgentMCP.syncMineruOption("mineruApiUrl", v);
        }
      } catch (e) {}
    });
    bindInput("az-tr-sys", "translateSystemPrompt", false);
    bindInput("az-ex-sys", "explainSystemPrompt", false);
    bindInput("az-sum-prompt", "summaryPrompt", false);
    $("az-qp-select")?.addEventListener("command", () => {
      let id = $("az-qp-select")?.value;
      let entry = state.quickPrompts.find((q) => q.id === id);
      if ($("az-qp-text")) $("az-qp-text").value = entry ? String(entry.prompt || "") : "";
    });
    $("az-qp-text")?.addEventListener("input", saveQuickPromptCurrent);
    $("az-qp-text")?.addEventListener("change", saveQuickPromptCurrent);
    $("az-qp-reset")?.addEventListener("command", () => {
      let id = $("az-qp-select")?.value;
      let defItem = (state.defaultPrompts.quickPrompts || []).find((q) => q.id === id);
      let entry = state.quickPrompts.find((q) => q.id === id);
      if (!defItem || !entry) return;
      entry.prompt = defItem.prompt;
      if ($("az-qp-text")) $("az-qp-text").value = defItem.prompt;
      S("quickPromptsJson", JSON.stringify(state.quickPrompts));
      let h = api();
      if (h && typeof h.notifyPromptsChanged === "function") h.notifyPromptsChanged();
      toast(`已恢复「${entry.label}」默认提示词`);
    });

    $("az-btn-open-cache")?.addEventListener("command", () => {
      let h = api();
      if (h && typeof h.openCacheDir === "function") h.openCacheDir();
    });
    $("az-btn-clear-cache")?.addEventListener("command", async () => {
      let h = api();
      if (!h) return;
      await h.clearCache();
      await refreshAdvancedInfo();
      toast("已清理全部本地缓存");
    });
    $("az-btn-reset")?.addEventListener("command", () => {
      let h = api();
      if (!h) return;
      h.resetPrefs();
      state.lang = detectLang();
    applyI18n();
    loadAllFields();
    bindLang();
    refreshToggleLabels();
      refreshStatus();
      renderCLIList();
      toast("已恢复默认设置");
    });

    window.requestAnimationFrame(() => detectCLIs(false));
  }

  function start() {
    if (window.document.getElementById("agent-zotero-prefs")) return init();
    let observer = new MutationObserver(() => {
      if (!window.document.getElementById("agent-zotero-prefs")) return;
      observer.disconnect();
      init();
    });
    try {
      observer.observe(window.document.documentElement, { childList: true, subtree: true });
    } catch (e) {
      return;
    }
    window.setTimeout(() => {
      try {
        observer.disconnect();
      } catch (e) {}
    }, 10000);
  }

  function surfaceError(msg) {
    try {
      let box = window.document.getElementById("az-cli-summary");
      if (box) box.textContent = `初始化失败：${msg}`;
    } catch (e) {}
  }

  window.addEventListener("error", (ev) => surfaceError((ev && ev.message) || "unknown"));

  try {
    start();
  } catch (e) {
    surfaceError(String((e && e.message) || e));
    try {
      Zotero.logError(e);
    } catch (e2) {}
  }
})();
