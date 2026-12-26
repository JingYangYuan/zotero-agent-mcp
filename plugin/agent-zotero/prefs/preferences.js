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
      service: "服务", enableService: "启用服务", autosaveItem: "自动同步缓存附件 (JSON)",
      fulltextSection: "全文解析", mineruPlaceholder: "留空则本地解析",
      show: "显示", hide: "隐藏", test: "测试",
      parserEngine: "解析引擎", extractImages: "提取图片", mineruOcr: "强制 OCR",
      mineruModel: "MinerU 模型", mineruLang: "文档语言",
      autoClean: "自动净化与精校",
      agentSection: "Agent 伴读", detecting: "检测中…", detect: "检测", testConn: "连接测试",
      customTitle: "自定义命令",
      customDesc: "支持 {{prompt}} / {{model}}，留空则用 stdin",
      useDefault: "设为默认",
      readingSection: "阅读与联动", defaultView: "默认视图", libScope: "检索范围",
      targetLang: "目标语言", autoTranslate: "默认翻译", glossaryFirst: "自动提取术语表", includeCtx: "附带正文上下文",
      advanced: "高级", advDesc: "语言 · 提示词 · 缓存",
      expand: "展开", collapse: "收起", uiLang: "界面语言",
      trPrompt: "翻译 Prompt", exPrompt: "伴读 Prompt", sumPrompt: "全文导读 Prompt",
      qpPrompt: "快捷指令 Prompt", qpReset: "恢复此条默认",
      openDir: "打开目录", clearCache: "清理缓存", resetAll: "恢复默认",
      running: "运行中", stopped: "已停用", notReady: "未就绪",
      cacheInfo: "已缓存文献：{count} 篇 · {dir}",
      trHealthChecking: "正在扫描译文…",
      trHealthRepair: "一键修复",
      trHealthStop: "停止修复",
      trHealthRepairing: "正在修复译文 {done}/{total} 篇…",
      trHealthEmpty: "暂无已缓存译文",
      trHealthOk: "译文检查正常（共 {scanned} 篇，未发现损坏）",
      trHealthBad: "检测到 {count} 篇译文存在损坏或截断",
      trHealthToastOk: "扫描完成：未发现损坏的译文",
      trHealthRepairDone: "修复完成：已修复 {repaired} 篇",
      trHealthRepairPartial: "修复完成：{repaired} 篇已修复，{failed} 篇失败",
      targetLangSynced: "已切换目标语言为 {lang}（默认提示词已同步适配）",
      uiLangSynced: "已切换界面语言（默认提示词已同步）",
    },
    "zh-TW": {
      service: "服務", enableService: "啟用服務", autosaveItem: "自動同步快取附件 (JSON)",
      fulltextSection: "全文解析", mineruPlaceholder: "留空則本機解析",
      show: "顯示", hide: "隱藏", test: "測試",
      parserEngine: "解析引擎", extractImages: "擷取圖片", mineruOcr: "強制 OCR",
      mineruModel: "MinerU 模型", mineruLang: "文件語言",
      autoClean: "自動淨化與精校",
      agentSection: "Agent 伴讀", detecting: "偵測中…", detect: "偵測", testConn: "連線測試",
      customTitle: "自訂指令",
      customDesc: "支援 {{prompt}} / {{model}}，留空則用 stdin",
      useDefault: "設為預設",
      readingSection: "閱讀與聯動", defaultView: "預設檢視", libScope: "檢索範圍",
      targetLang: "目標語言", autoTranslate: "預設翻譯", glossaryFirst: "自動擷取術語表", includeCtx: "附帶正文上下文",
      advanced: "進階", advDesc: "語言 · 提示詞 · 快取",
      expand: "展開", collapse: "收起", uiLang: "介面語言",
      trPrompt: "翻譯 Prompt", exPrompt: "伴讀 Prompt", sumPrompt: "全文導讀 Prompt",
      qpPrompt: "快捷指令 Prompt", qpReset: "恢復此條預設",
      openDir: "開啟目錄", clearCache: "清理快取", resetAll: "恢復預設",
      running: "執行中", stopped: "已停用", notReady: "未就緒",
      cacheInfo: "已快取文獻：{count} 篇 · {dir}",
      trHealthChecking: "正在掃描譯文…",
      trHealthRepair: "一鍵修復",
      trHealthStop: "停止修復",
      trHealthRepairing: "正在修復譯文 {done}/{total} 篇…",
      trHealthEmpty: "暫無已快取譯文",
      trHealthOk: "譯文檢查正常（共 {scanned} 篇，未發現損壞）",
      trHealthBad: "偵測到 {count} 篇譯文存在損壞或截斷",
      trHealthToastOk: "掃描完成：未發現損壞的譯文",
      trHealthRepairDone: "修復完成：已修復 {repaired} 篇",
      trHealthRepairPartial: "修復完成：{repaired} 篇已修復，{failed} 篇失敗",
      targetLangSynced: "已切換目標語言為 {lang}（預設提示詞已同步適配）",
      uiLangSynced: "已切換介面語言（預設提示詞已同步）",
    },
    en: {
      service: "Service", enableService: "Enable service", autosaveItem: "Auto-sync cache attachment (JSON)",
      fulltextSection: "Full-text parsing", mineruPlaceholder: "Empty = local parse",
      show: "Show", hide: "Hide", test: "Test",
      parserEngine: "Parser", extractImages: "Extract images", mineruOcr: "Force OCR",
      mineruModel: "MinerU model", mineruLang: "Document language",
      autoClean: "Auto-clean & proofread",
      agentSection: "Agent companion", detecting: "Detecting…", detect: "Detect", testConn: "Test",
      customTitle: "Custom command",
      customDesc: "Supports {{prompt}} / {{model}}, or stdin when omitted",
      useDefault: "Use default",
      readingSection: "Reading & sync", defaultView: "Default view", libScope: "Scope",
      targetLang: "Target language", autoTranslate: "Auto-translate", glossaryFirst: "Auto-extract glossary", includeCtx: "Attach full text",
      advanced: "Advanced", advDesc: "Language · Prompts · Cache",
      expand: "Expand", collapse: "Collapse", uiLang: "Language",
      trPrompt: "Translation Prompt", exPrompt: "Companion Prompt", sumPrompt: "Summary Prompt",
      qpPrompt: "Quick Prompt", qpReset: "Reset prompt",
      openDir: "Open folder", clearCache: "Clear cache", resetAll: "Reset defaults",
      running: "Running", stopped: "Disabled", notReady: "Not ready",
      cacheInfo: "Cached papers: {count} · {dir}",
      trHealthChecking: "Scanning translations…",
      trHealthRepair: "Repair",
      trHealthStop: "Stop",
      trHealthRepairing: "Repairing translations {done}/{total}…",
      trHealthEmpty: "No cached translations",
      trHealthOk: "Translations healthy ({scanned} checked, 0 corrupted)",
      trHealthBad: "{count} translated paper(s) appear corrupted or truncated",
      trHealthToastOk: "Scan complete: no corrupted translations found",
      trHealthRepairDone: "Repair complete: {repaired} paper(s) fixed",
      trHealthRepairPartial: "Repair complete: {repaired} fixed, {failed} failed",
      targetLangSynced: "Target language switched to {lang} (default prompts synced)",
      uiLangSynced: "Language updated (default prompts synced)",
    },
    ja: {
      service: "サービス", enableService: "サービスを有効化", autosaveItem: "キャッシュ添付を自動同期 (JSON)",
      fulltextSection: "全文解析", mineruPlaceholder: "空欄でローカル解析",
      show: "表示", hide: "隠す", test: "テスト",
      parserEngine: "エンジン", extractImages: "画像抽出", mineruOcr: "強制 OCR",
      mineruModel: "MinerU モデル", mineruLang: "文書言語",
      autoClean: "自動クリーン・校正",
      agentSection: "Agent 伴読", detecting: "検出中…", detect: "検出", testConn: "接続テスト",
      customTitle: "カスタムコマンド",
      customDesc: "{{prompt}} / {{model}} 対応（省略時は stdin）",
      useDefault: "既定にする",
      readingSection: "閲覧と連携", defaultView: "表示モード", libScope: "検索範囲",
      targetLang: "翻訳先言語", autoTranslate: "自動翻訳", glossaryFirst: "用語集を自動抽出", includeCtx: "本文を自動添付",
      advanced: "詳細", advDesc: "言語 · プロンプト · キャッシュ",
      expand: "展開", collapse: "折りたたむ", uiLang: "表示言語",
      trPrompt: "翻訳プロンプト", exPrompt: "伴読プロンプト", sumPrompt: "要約プロンプト",
      qpPrompt: "クイックプロンプト", qpReset: "初期値に戻す",
      openDir: "フォルダを開く", clearCache: "キャッシュ削除", resetAll: "デフォルトに戻す",
      running: "実行中", stopped: "停止中", notReady: "未準備",
      cacheInfo: "キャッシュ済み論文：{count} 件 · {dir}",
      trHealthChecking: "翻訳をスキャン中…",
      trHealthRepair: "一括修復",
      trHealthStop: "停止",
      trHealthRepairing: "翻訳を修復中 {done}/{total} 件…",
      trHealthEmpty: "キャッシュ済み翻訳はありません",
      trHealthOk: "翻訳は正常です（{scanned} 件確認、破損なし）",
      trHealthBad: "{count} 件の翻訳に破損または欠落が見つかりました",
      trHealthToastOk: "スキャン完了：破損した翻訳はありません",
      trHealthRepairDone: "修復完了：{repaired} 件を修復しました",
      trHealthRepairPartial: "修復完了：{repaired} 件成功、{failed} 件失敗",
      targetLangSynced: "翻訳先言語を {lang} に切り替えました（デフォルトプロンプトを同期済み）",
      uiLangSynced: "言語を切り替えました（デフォルトプロンプトを同期済み）",
    },
  };

  const state = {
    lang: "zh-CN",
    initialized: false,
    armedAt: 0,
    detected: {},
    desktopApps: {},
    bindings: {},
    showMore: false,
    toastTimer: null,
    lastTrHealth: null,
    repairingTr: false,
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
    let root = $("agent-zotero-prefs");
    if (!root) return;
    for (let elNode of root.querySelectorAll("[data-i18n]")) {
      let val = t(elNode.getAttribute("data-i18n"));
      if (elNode.hasAttribute("label")) elNode.setAttribute("label", val);
      else if (elNode.hasAttribute("value")) elNode.setAttribute("value", val);
      else elNode.textContent = val;
    }
    for (let elNode of root.querySelectorAll("[data-i18n-ph]")) {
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

  function refreshPromptFields(langOverride) {
    let h = api();
    let curTarget = langOverride || String(P("targetLang") || "简体中文");
    if ($("az-target-lang")) $("az-target-lang").value = curTarget;
    let defs = h && typeof h.getDefaultPrompts === "function" ? h.getDefaultPrompts(curTarget) : null;
    if ($("az-tr-sys")) $("az-tr-sys").value = String(P("translateSystemPrompt") || (defs && defs.translateSystemPrompt) || "");
    if ($("az-ex-sys")) $("az-ex-sys").value = String(P("explainSystemPrompt") || (defs && defs.explainSystemPrompt) || "");
    if ($("az-sum-prompt")) $("az-sum-prompt").value = String(P("summaryPrompt") || (defs && defs.summaryPrompt) || "");
    renderQuickPromptEditor();
  }

  function bindLang() {
    let ml = $("az-ui-lang");
    if (!ml) return;
    ml.value = state.lang;
    ml.addEventListener("command", () => {
      let v = ml.value;
      if (!STRINGS[v]) return;
      state.lang = v;
      let h = api();
      if (h && typeof h.setPref === "function") h.setPref("uiLang", v);
      else S("uiLang", v);
      try {
        Zotero.Prefs.set("zotero-agent-mcp.uiLang", v);
      } catch (e) {}
      applyI18n();
      refreshToggleLabels();
      refreshPromptFields();
      refreshStatus();
      renderCLIList();
      if (state.lastTrHealth) renderTranslationHealth(state.lastTrHealth);
      if ($("az-advanced") && !$("az-advanced").hasAttribute("hidden")) refreshAdvancedInfo();
      toast(t("uiLangSynced"));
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
    if (cur === undefined) {
      cur = api()?.getPrefs?.()?.[key];
    }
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
    "workbuddy",
    "doubao-work",
    "pi",
    "dsh",
    "zcode",
    "minimax",
    "kimi",
    "omp",
  ];

  function shortBindingText(info) {
    if (!info) return "";
    const rawModel = String(info.boundModel || "").trim();
    const shortModel = rawModel ? rawModel.split("/").pop().replace(/^[^:]+::/, "") : "";
    const think = String(info.boundThinking || "").trim();
    if (!shortModel && !think) return "";
    return [shortModel, think].filter(Boolean).join(" · ");
  }

  function buildCliRow(d, path, active) {
    let row = el(XUL, "hbox", { align: "center", class: "az-client" });
    row.appendChild(el(HTML, "span", { class: "az-name" }, d.label || d.name || d.id));
    let desktopPath = state.desktopApps && state.desktopApps[d.id] ? state.desktopApps[d.id] : "";
    if (path) {
      row.appendChild(
        el(HTML, "span", { class: "az-badge ok", title: path }, "已安装"),
      );
    } else if (desktopPath) {
      row.appendChild(
        el(HTML, "span", { class: "az-badge warn", title: `${desktopPath}（当前无独立 CLI，请通过上方 MCP / Skill 连接）` }, "桌面端"),
      );
    } else {
      row.appendChild(
        el(HTML, "span", { class: "az-badge" }, "未安装"),
      );
    }
    if (active === d.id) {
      row.appendChild(el(HTML, "span", { class: "az-badge warn", style: "margin-left:6px" }, "默认"));
    }
    let bindInfo = state.bindings && state.bindings[d.id];
    let bindText = shortBindingText(bindInfo);
    if (bindText && (path || desktopPath)) {
      let tip = [
        bindInfo.boundModel ? `模型：${bindInfo.boundModel}` : "",
        bindInfo.boundThinking ? `思考：${bindInfo.boundThinking}` : "",
        bindInfo.source ? `来源：${bindInfo.source}` : "",
      ].filter(Boolean).join(" | ");
      row.appendChild(
        el(HTML, "span", { class: "az-mono", style: "margin-left:6px;opacity:.85;min-width:0;flex-shrink:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px", title: tip }, bindText),
      );
    }
    row.appendChild(el(XUL, "spacer", { flex: "1" }));

    if (path && active !== d.id) {
      row.appendChild(
        el(XUL, "button", {
          label: "设为默认",
          title: path,
          oncommand: () => {
            let h = api();
            if (h && typeof h.setPref === "function") h.setPref("cliBackend", d.id);
            else S("cliBackend", d.id);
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
    const rank = (a) => {
      if (a.id === active) return 0;
      if (state.detected[a.id]) return 1;
      if (state.desktopApps && state.desktopApps[a.id]) return 2;
      return 3;
    };
    top.sort((a, b) => {
      let aa = rank(a);
      let ba = rank(b);
      if (aa !== ba) return aa - ba;
      return TOP_CLI_IDS.indexOf(a.id) - TOP_CLI_IDS.indexOf(b.id);
    });

    let rest = defs.filter((d) => !TOP_CLI_IDS.includes(d.id));
    rest.sort((a, b) => {
      let aa = rank(a);
      let ba = rank(b);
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
      const [detected, desktopApps] = await Promise.all([
        h.detectCLIs(),
        typeof h.detectDesktopApps === "function" ? h.detectDesktopApps() : Promise.resolve({}),
      ]);
      state.detected = detected || {};
      state.desktopApps = desktopApps || {};
      renderCLIList();
      if (typeof h.scanBackendBinding === "function") {
        const targets = Object.keys(state.detected).filter(
          (id) => (state.detected[id] || (state.desktopApps && state.desktopApps[id])) && id !== "python3" && id !== "pdftotext" && id !== "customPath",
        );
        await Promise.allSettled(
          targets.map(async (id) => {
            try {
              const info = await h.scanBackendBinding(id, { forceRefresh: Boolean(showToast) });
              if (info) state.bindings[id] = info;
            } catch (e) {}
          }),
        );
        renderCLIList();
      }
      if (showToast) toast("本机 CLI 与模型绑定检测完成");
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

  function renderTranslationHealth(res) {
    let elText = $("az-tr-health-text");
    let repairBtn = $("az-btn-repair-tr");
    if (!elText) return;
    state.lastTrHealth = res || { scanned: 0, corrupted: 0 };
    const scanned = Number(state.lastTrHealth.scanned) || 0;
    const corrupted = Number(state.lastTrHealth.corrupted) || 0;
    if (repairBtn && !state.repairingTr) {
      repairBtn.setAttribute("label", t("trHealthRepair"));
    }
    if (scanned === 0) {
      elText.textContent = t("trHealthEmpty");
      elText.style.color = "";
    } else if (corrupted === 0) {
      elText.textContent = t("trHealthOk", { scanned });
      elText.style.color = "#2da44e";
    } else {
      elText.textContent = t("trHealthBad", { count: corrupted });
      elText.style.color = "#bf8700";
    }
  }

  async function runRepairTranslations() {
    let h = api();
    let elText = $("az-tr-health-text");
    let repairBtn = $("az-btn-repair-tr");
    if (!h || typeof h.scanTranslationHealth !== "function" || typeof h.repairCorruptedTranslations !== "function" || !elText) return;
    if (state.repairingTr) {
      if (typeof h.stopRepairTranslations === "function") h.stopRepairTranslations();
      return;
    }
    state.repairingTr = true;
    if (repairBtn) {
      repairBtn.setAttribute("label", t("trHealthStop"));
    }
    try {
      // Step 1: always scan first
      elText.style.color = "";
      elText.textContent = t("trHealthChecking");
      const scanRes = await h.scanTranslationHealth();
      renderTranslationHealth(scanRes);
      const found = Number(scanRes && scanRes.corrupted) || 0;
      if (found === 0) {
        toast(t("trHealthToastOk"));
        return;
      }

      // Step 2: repair corrupted papers
      elText.style.color = "#bf8700";
      elText.textContent = t("trHealthRepairing", { done: 0, total: found });
      const res = await h.repairCorruptedTranslations({
        onProgress: (info) => {
          if (!elText || !info) return;
          elText.textContent = t("trHealthRepairing", { done: info.done + 1, total: info.total });
        },
      });
      state.repairingTr = false;
      renderTranslationHealth(res.remaining || { scanned: 0, corrupted: 0 });
      const msg =
        res.failed > 0
          ? t("trHealthRepairPartial", { repaired: res.repaired, failed: res.failed })
          : t("trHealthRepairDone", { repaired: res.repaired });
      toast(msg);
    } catch (e) {
      state.repairingTr = false;
      if (repairBtn) repairBtn.setAttribute("label", t("trHealthRepair"));
      elText.textContent = String((e && e.message) || e);
      elText.style.color = "#cf222e";
    } finally {
      state.repairingTr = false;
      if (repairBtn) repairBtn.setAttribute("label", t("trHealthRepair"));
    }
  }

  async function scanTranslationHealth(showToast = false) {
    let h = api();
    let elText = $("az-tr-health-text");
    let btn = $("az-btn-repair-tr");
    if (!h || typeof h.scanTranslationHealth !== "function" || !elText) return;
    if (state.repairingTr) return;
    setBusy(btn, true);
    if (showToast) elText.textContent = t("trHealthChecking");
    try {
      let res = await h.scanTranslationHealth();
      renderTranslationHealth(res);
      if (showToast) {
        const corrupted = Number(res && res.corrupted) || 0;
        toast(corrupted > 0 ? t("trHealthBad", { count: corrupted }) : t("trHealthToastOk"));
      }
    } catch (e) {
      elText.textContent = String((e && e.message) || e);
      elText.style.color = "#cf222e";
    } finally {
      setBusy(btn, false);
    }
  }

  async function refreshAdvancedInfo() {
    let h = api();
    let elInfo = $("az-cache-info");
    if (!h || !elInfo) return;
    try {
      let stats = await h.getCacheStats();
      elInfo.textContent = t("cacheInfo", { count: stats.items, dir: stats.dir });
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
    let defById = new Map((defList || []).map((q) => [q.id, q]));
    let list = [];
    if (raw) {
      try {
        let parsed = JSON.parse(String(raw));
        if (Array.isArray(parsed)) {
          list = parsed
            .filter((x) => x && x.id && x.label)
            .map((x) => {
              let def = defById.get(x.id);
              return def ? Object.assign({}, x, { label: def.label }) : x;
            });
        }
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
      $("az-mineru-toggle").setAttribute("label", show ? t("hide") : t("show"));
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
      let h = api();
      S("customTemplate", ($("az-custom-tpl")?.value || "").trim());
      if (h && typeof h.setPref === "function") h.setPref("cliBackend", "custom");
      else S("cliBackend", "custom");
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
          refreshPromptFields(next);
          toast(t("targetLangSynced", { lang: next }));
        };
        tlInput.addEventListener("change", applyTargetLang);
        tlInput.addEventListener("blur", applyTargetLang);
      }
    }
    bindCheck("az-auto-translate", "autoTranslateOnOpen");
    bindCheck("az-glossary-first", "translateGlossaryFirst");
    bindCheck("az-include-ctx", "includeFulltextContext");
    $("az-btn-repair-tr")?.addEventListener("command", () => runRepairTranslations());

    $("az-adv-toggle")?.addEventListener("command", () => {
      let box = $("az-advanced");
      if (!box) return;
      let show = box.hasAttribute("hidden");
      box.toggleAttribute("hidden", !show);
      $("az-adv-toggle").setAttribute("label", show ? t("collapse") : t("expand"));
      if (show) refreshAdvancedInfo();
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
      await scanTranslationHealth(false);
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

    window.requestAnimationFrame(() => {
      detectCLIs(false);
      scanTranslationHealth(false);
    });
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
