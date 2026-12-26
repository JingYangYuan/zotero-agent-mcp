/* Zotero-Agent — preferences pane
 *
 * Layout: status → service → fulltext → agent connect → advanced.
 * Client configs are written directly (merge-only, backed up, undoable);
 * start-up auto-sync keeps client configs up to date. UI strings: zh-CN / zh-TW / en / ja.
 */
(function () {
  if (window.__zoteroAgentMCPPrefsLoaded) return;
  window.__zoteroAgentMCPPrefsLoaded = true;

  const XUL = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";
  const HTML = "http://www.w3.org/1999/xhtml";
  const P = (k) => {
    try {
      return Zotero.Prefs.get("zotero-agent-mcp." + k);
    } catch (e) {
      return undefined;
    }
  };
  const S = (k, v) => Zotero.Prefs.set("zotero-agent-mcp." + k, v);
  const $ = (id) => window.document.getElementById(id);
  const api = () => Zotero.AgentMCP;

  // ---------------------------------------------------------------------
  // i18n
  // ---------------------------------------------------------------------
  const STRINGS = {
    "zh-CN": {
      service: "服务", enableService: "启用服务",
      show: "显示", hide: "隐藏", copy: "复制",
      fulltextSection: "全文解析", mineruPlaceholder: "留空则不启用 OCR",
      testMineru: "测试", mineruModel: "MinerU 模型", mineruLang: "文档语言",
      mineruOcr: "强制 OCR",
      mineruTesting: "正在校验 MinerU API Key…", mineruOk: "MinerU API Key 有效", mineruFail: "MinerU 校验失败",
      agentsSection: "接入 agent", detecting: "检测中…", applyAll: "全部接入",
      test: "连接测试", autosync: "启动时自动同步已安装的客户端",
      installSkill: "安装 skill", undoSkill: "撤销 skill",
      manualTitle: "未在列表中的客户端？手动接入",
      manualDesc: "复制通用 mcpServers 配置粘贴到客户端；沙盒环境可用 npx。",
      copyNode: "复制本地 node 配置", copyNpx: "复制 npx 配置",
      viewConfig: "查看配置", hideConfig: "收起配置",
      advanced: "高级", advDesc: "权限 · 库白名单 · 审计 · 备份与撤销",
      expand: "展开", collapse: "收起", uiLang: "界面语言",
      scopeRead: "读取", scopeFulltext: "全文", scopeAnnotations: "批注",
      scopeExport: "引文 / 导出", scopeWrite: "写入", scopeFiles: "附件下载",
      allowedLibs: "允许的库", libsPlaceholder: "留空 = 全部",
      audit: "审计日志", openAudit: "打开日志", revertAll: "撤销全部接入",
      copyCurl: "复制 curl", openDir: "打开目录",
      moreClients: "更多客户端（{n}）", fewerClients: "收起更多",
      running: "运行中", stopped: "已停用", badgeError: "出错",
      notInstalled: "未安装", connected: "已接入",
      notConnected: "未接入", manualBadge: "手动配置",
      btnUpdate: "更新", btnRemove: "撤销", btnConnect: "接入", btnCopyConfig: "复制配置", btnHelp: "说明",
      dshHelp: "DeepSeek Harness 通过插件 @deepseek-ai/dsh-mcp-client 接入 MCP（项目主页：github.com/deepseek-ai/deepseek-harness）。\n\n安装步骤：\n1. 点「复制配置」，得到一段 YAML。\n2. 打开 ~/.dsh/config.yaml，把它追加到文件末尾（与现有 - insert: 块同级）。\n3. 确认 dsh 已加载 @deepseek-ai/dsh-mcp-client 插件（magpie 的条目用的就是同一插件）。\n4. 完全退出并重启 DeepSeek Harness。\n5. 在 dsh 里执行 /mcp 或 dsh mcp list，确认 zotero-agent 已出现。",
      manualHelp: "把「复制配置」得到的片段粘贴到该客户端的 MCP 配置文件，重启客户端后检查工具列表。",
      summary: "{installed} 个已安装 · {connected} 个已接入",
      detectFailed: "检测失败：{err}", clientMissing: "未找到客户端定义",
      writeFailed: "写入失败", removed: "已撤销", upToDate: "已是最新", written: "已写入",
      applyFailed: "接入失败", appliedN: "已接入 {n} 个", appliedNFail: "，{n} 个失败（{id}: {err}）",
      skillSummary: "skill：{n} 个客户端", skillNone: "skill：未安装",
      testing: "测试中…", testOk: "连接正常 · {ms}ms · {tools} 个工具",
      testFail: "失败：{err}", testIncomplete: "未完成：{err}",
      unknownError: "未知错误", cannotStartNode: "无法启动 node",
      nodeFound: "node：{path}", nodeMissing: "node：未找到，配置里用命令名 node",
      copied: "已复制", copyFailed: "复制失败",
      mineruSaved: "MinerU Token 已保存", mineruCleared: "已清除 MinerU Token",
      nodeConfigCopied: "已复制本地 node 配置", npxConfigCopied: "已复制 npx 配置",
      generateFailed: "生成失败", genConfigFailed: "生成配置失败：{err}",
      skillInstalledN: "skill 已安装到 {n} 个", installFailed: "安装失败",
      undoFailed: "撤销失败", revertedN: "已撤销 {n} 处",
      revertConfirm: "从所有客户端配置中移除 zotero-agent（其余条目保留）。继续？",
      initFailed: "初始化失败：{err}",
      configMode1: "// 方式 1：本地 node 直启（推荐，mcpServers 通用 JSON）",
      configMode2: "// 方式 2：npx 命令（沙盒 / 无路径环境）",
    },
    "zh-TW": {
      service: "服務", enableService: "啟用服務",
      show: "顯示", hide: "隱藏", copy: "複製",
      fulltextSection: "全文解析", mineruPlaceholder: "留空則不啟用 OCR",
      testMineru: "測試", mineruModel: "MinerU 模型", mineruLang: "文件語言",
      mineruOcr: "強制 OCR",
      mineruTesting: "正在驗證 MinerU API Key…", mineruOk: "MinerU API Key 有效", mineruFail: "MinerU 驗證失敗",
      agentsSection: "接入 agent", detecting: "偵測中…", applyAll: "全部接入",
      test: "連線測試", autosync: "啟動時自動同步已安裝的用戶端",
      installSkill: "安裝 skill", undoSkill: "撤銷 skill",
      manualTitle: "未在清單中的用戶端？手動接入",
      manualDesc: "複製通用 mcpServers 設定貼到用戶端；沙盒環境可用 npx。",
      copyNode: "複製本機 node 設定", copyNpx: "複製 npx 設定",
      viewConfig: "檢視設定", hideConfig: "收起設定",
      advanced: "進階", advDesc: "權限 · 資料庫白名單 · 稽核 · 備份與撤銷",
      expand: "展開", collapse: "收起", uiLang: "介面語言",
      scopeRead: "讀取", scopeFulltext: "全文", scopeAnnotations: "註解",
      scopeExport: "引文 / 匯出", scopeWrite: "寫入", scopeFiles: "附件下載",
      allowedLibs: "允許的資料庫", libsPlaceholder: "留空 = 全部",
      audit: "稽核日誌", openAudit: "開啟日誌", revertAll: "撤銷全部接入",
      copyCurl: "複製 curl", openDir: "開啟目錄",
      moreClients: "更多用戶端（{n}）", fewerClients: "收起更多",
      running: "執行中", stopped: "已停用", badgeError: "出錯",
      notInstalled: "未安裝", connected: "已接入",
      notConnected: "未接入", manualBadge: "手動設定",
      btnUpdate: "更新", btnRemove: "撤銷", btnConnect: "接入", btnCopyConfig: "複製設定", btnHelp: "說明",
      dshHelp: "DeepSeek Harness 透過外掛 @deepseek-ai/dsh-mcp-client 接入 MCP（專案首頁：github.com/deepseek-ai/deepseek-harness）。\n\n安裝步驟：\n1. 點「複製設定」，取得一段 YAML。\n2. 開啟 ~/.dsh/config.yaml，將它附加到檔案結尾（與現有 - insert: 區塊同層）。\n3. 確認 dsh 已載入 @deepseek-ai/dsh-mcp-client 外掛（magpie 的項目用的就是同一個外掛）。\n4. 完全結束並重新啟動 DeepSeek Harness。\n5. 在 dsh 裡執行 /mcp 或 dsh mcp list，確認 zotero-agent 已出現。",
      manualHelp: "將「複製設定」取得的片段貼到該用戶端的 MCP 設定檔，重新啟動後檢查工具清單。",
      summary: "{installed} 個已安裝 · {connected} 個已接入",
      detectFailed: "偵測失敗：{err}", clientMissing: "找不到用戶端定義",
      writeFailed: "寫入失敗", removed: "已撤銷", upToDate: "已是最新", written: "已寫入",
      applyFailed: "接入失敗", appliedN: "已接入 {n} 個", appliedNFail: "，{n} 個失敗（{id}: {err}）",
      skillSummary: "skill：{n} 個用戶端", skillNone: "skill：未安裝",
      testing: "測試中…", testOk: "連線正常 · {ms}ms · {tools} 個工具",
      testFail: "失敗：{err}", testIncomplete: "未完成：{err}",
      unknownError: "未知錯誤", cannotStartNode: "無法啟動 node",
      nodeFound: "node：{path}", nodeMissing: "node：未找到，設定裡用指令名 node",
      copied: "已複製", copyFailed: "複製失敗",
      mineruSaved: "MinerU Token 已儲存", mineruCleared: "已清除 MinerU Token",
      nodeConfigCopied: "已複製本機 node 設定", npxConfigCopied: "已複製 npx 設定",
      generateFailed: "產生失敗", genConfigFailed: "產生設定失敗：{err}",
      skillInstalledN: "skill 已安裝到 {n} 個", installFailed: "安裝失敗",
      undoFailed: "撤銷失敗", revertedN: "已撤銷 {n} 處",
      revertConfirm: "從所有用戶端設定中移除 zotero-agent（其餘條目保留）。繼續？",
      initFailed: "初始化失敗：{err}",
      configMode1: "// 方式 1：本機 node 直啟（推薦，mcpServers 通用 JSON）",
      configMode2: "// 方式 2：npx 指令（沙盒 / 無路徑環境）",
    },
    en: {
      service: "Service", enableService: "Enable service",
      show: "Show", hide: "Hide", copy: "Copy",
      fulltextSection: "Full-text parsing", mineruPlaceholder: "Empty = OCR off",
      testMineru: "Test", mineruModel: "MinerU model", mineruLang: "Document language",
      mineruOcr: "Force OCR",
      mineruTesting: "Checking MinerU API Key…", mineruOk: "MinerU API Key is valid", mineruFail: "MinerU check failed",
      agentsSection: "Connect agents", detecting: "Detecting…", applyAll: "Connect all",
      test: "Test connection", autosync: "Auto-sync installed clients at startup",
      installSkill: "Install skill", undoSkill: "Remove skill",
      manualTitle: "Client not listed? Connect manually",
      manualDesc: "Copy the mcpServers config into your client settings; use npx for sandboxed setups.",
      copyNode: "Copy local node config", copyNpx: "Copy npx config",
      viewConfig: "View config", hideConfig: "Hide config",
      advanced: "Advanced", advDesc: "Scopes · library allowlist · audit · backup & undo",
      expand: "Expand", collapse: "Collapse", uiLang: "Language",
      scopeRead: "Read", scopeFulltext: "Full text", scopeAnnotations: "Annotations",
      scopeExport: "Citation / export", scopeWrite: "Write", scopeFiles: "File downloads",
      allowedLibs: "Allowed libraries", libsPlaceholder: "Empty = all",
      audit: "Audit log", openAudit: "Open log", revertAll: "Disconnect all",
      copyCurl: "Copy curl", openDir: "Open folder",
      moreClients: "More clients ({n})", fewerClients: "Show less",
      running: "Running", stopped: "Disabled", badgeError: "Error",
      notInstalled: "Not installed", connected: "Connected",
      notConnected: "Not connected", manualBadge: "Manual setup",
      btnUpdate: "Update", btnRemove: "Remove", btnConnect: "Connect", btnCopyConfig: "Copy config", btnHelp: "How to",
      dshHelp: "DeepSeek Harness consumes MCP servers through the @deepseek-ai/dsh-mcp-client plugin (github.com/deepseek-ai/deepseek-harness).\n\nInstall steps:\n1. Click Copy config to get a YAML block.\n2. Open ~/.dsh/config.yaml and append it at the end (same level as the existing - insert: blocks).\n3. Make sure dsh has loaded @deepseek-ai/dsh-mcp-client (the magpie entry uses the same plugin).\n4. Quit DeepSeek Harness completely and restart it.\n5. Run /mcp or dsh mcp list inside dsh and confirm zotero-agent is listed.",
      manualHelp: "Paste the copied snippet into the client's MCP config file, restart the client, and check its tool list.",
      summary: "{installed} installed · {connected} connected",
      detectFailed: "Detection failed: {err}", clientMissing: "Client definition not found",
      writeFailed: "Write failed", removed: "Removed", upToDate: "Already up to date", written: "Written",
      applyFailed: "Connect failed", appliedN: "Connected {n}", appliedNFail: ", {n} failed ({id}: {err})",
      skillSummary: "skill: {n} clients", skillNone: "skill: not installed",
      testing: "Testing…", testOk: "OK · {ms}ms · {tools} tools",
      testFail: "Failed: {err}", testIncomplete: "Incomplete: {err}",
      unknownError: "unknown error", cannotStartNode: "cannot start node",
      nodeFound: "node: {path}", nodeMissing: "node: not found; use the command name in the config",
      copied: "Copied", copyFailed: "Copy failed",
      mineruSaved: "MinerU token saved", mineruCleared: "MinerU token cleared",
      nodeConfigCopied: "Local node config copied", npxConfigCopied: "npx config copied",
      generateFailed: "Generation failed", genConfigFailed: "Could not build the config: {err}",
      skillInstalledN: "skill installed for {n} clients", installFailed: "Install failed",
      undoFailed: "Remove failed", revertedN: "Removed {n}",
      revertConfirm: "Remove zotero-agent from all client configs (other entries are kept). Continue?",
      initFailed: "Initialization failed: {err}",
      configMode1: "// Option 1: local node (recommended, generic mcpServers JSON)",
      configMode2: "// Option 2: npx command (sandbox / no local path)",
    },
    ja: {
      service: "サービス", enableService: "サービスを有効化",
      show: "表示", hide: "隠す", copy: "コピー",
      fulltextSection: "全文解析", mineruPlaceholder: "空欄 = OCR オフ",
      testMineru: "テスト", mineruModel: "MinerU モデル", mineruLang: "文書言語",
      mineruOcr: "強制 OCR",
      mineruTesting: "MinerU API Key を確認中…", mineruOk: "MinerU API Key は有効です", mineruFail: "MinerU 確認に失敗",
      agentsSection: "エージェント接続", detecting: "検出中…", applyAll: "すべて接続",
      test: "接続テスト", autosync: "起動時にインストール済みクライアントを自動同期",
      installSkill: "スキルをインストール", undoSkill: "スキルを削除",
      manualTitle: "一覧にないクライアント？手動接続",
      manualDesc: "汎用 mcpServers 設定をクライアントへ貼り付けてください。サンドボックス環境は npx 可。",
      copyNode: "ローカル node 設定をコピー", copyNpx: "npx 設定をコピー",
      viewConfig: "設定を表示", hideConfig: "設定を隠す",
      advanced: "詳細設定", advDesc: "権限 · ライブラリ許可リスト · 監査 · バックアップと取り消し",
      expand: "展開", collapse: "折りたたむ", uiLang: "表示言語",
      scopeRead: "読み取り", scopeFulltext: "全文", scopeAnnotations: "注釈",
      scopeExport: "引用・エクスポート", scopeWrite: "書き込み", scopeFiles: "添付ファイルのダウンロード",
      allowedLibs: "許可するライブラリ", libsPlaceholder: "空欄 = すべて",
      audit: "監査ログ", openAudit: "ログを開く", revertAll: "すべて切断",
      copyCurl: "curl をコピー", openDir: "フォルダを開く",
      moreClients: "その他のクライアント（{n}）", fewerClients: "折りたたむ",
      running: "稼働中", stopped: "停止中", badgeError: "エラー",
      notInstalled: "未インストール", connected: "接続済み",
      notConnected: "未接続", manualBadge: "手動設定",
      btnUpdate: "更新", btnRemove: "解除", btnConnect: "接続", btnCopyConfig: "設定をコピー", btnHelp: "手順",
      dshHelp: "DeepSeek Harness は @deepseek-ai/dsh-mcp-client プラグイン経由で MCP を利用します（プロジェクト：github.com/deepseek-ai/deepseek-harness）。\n\nインストール手順：\n1. 「設定をコピー」で YAML を取得します。\n2. ~/.dsh/config.yaml を開き、末尾に追記します（既存の - insert: ブロックと同じ階層）。\n3. dsh が @deepseek-ai/dsh-mcp-client を読み込んでいることを確認します（magpie の項目も同じプラグインです）。\n4. DeepSeek Harness を完全に終了して再起動します。\n5. dsh で /mcp または dsh mcp list を実行し、zotero-agent が表示されることを確認します。",
      manualHelp: "コピーした設定をクライアントの MCP 設定ファイルに貼り付け、再起動後にツール一覧を確認してください。",
      summary: "インストール {installed} · 接続 {connected}",
      detectFailed: "検出に失敗：{err}", clientMissing: "クライアント定義が見つかりません",
      writeFailed: "書き込みに失敗", removed: "解除しました", upToDate: "最新です", written: "書き込みました",
      applyFailed: "接続に失敗", appliedN: "{n} 件を接続", appliedNFail: "、{n} 件失敗（{id}: {err}）",
      skillSummary: "skill：{n} クライアント", skillNone: "skill：未インストール",
      testing: "テスト中…", testOk: "正常 · {ms}ms · ツール {tools} 個",
      testFail: "失敗：{err}", testIncomplete: "未完了：{err}",
      unknownError: "不明なエラー", cannotStartNode: "node を起動できません",
      nodeFound: "node：{path}", nodeMissing: "node：見つかりません。設定ではコマンド名 node を使用",
      copied: "コピーしました", copyFailed: "コピーに失敗",
      mineruSaved: "MinerU トークンを保存しました", mineruCleared: "MinerU トークンを削除しました",
      nodeConfigCopied: "ローカル node 設定をコピーしました", npxConfigCopied: "npx 設定をコピーしました",
      generateFailed: "生成に失敗", genConfigFailed: "設定を生成できません：{err}",
      skillInstalledN: "skill を {n} 件にインストールしました", installFailed: "インストールに失敗",
      undoFailed: "解除に失敗", revertedN: "{n} 件を解除しました",
      revertConfirm: "すべてのクライアント設定から zotero-agent を削除します（他の項目は保持）。続行しますか？",
      initFailed: "初期化に失敗：{err}",
      configMode1: "// 方法 1：ローカル node（推奨、汎用 mcpServers JSON）",
      configMode2: "// 方法 2：npx コマンド（サンドボックス / ローカルパスなし）",
    },
  };

  const LANGS = [
    { id: "zh-CN", label: "简体中文" },
    { id: "zh-TW", label: "繁體中文" },
    { id: "en", label: "English" },
    { id: "ja", label: "日本語" },
  ];

  const state = {
    lang: "zh-CN",
    statuses: [],
    clientMap: new Map(),
    busy: false,
    loadError: "",
    armedAt: 0,
    showMore: false,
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
      let azSaved = Zotero.Prefs.get("extensions.agent-zotero.uiLang", true);
      if (azSaved && STRINGS[azSaved]) return azSaved;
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
    let root = $("zotero-agent-mcp-prefs");
    if (!root) return;
    for (let el of root.querySelectorAll("[data-i18n]")) {
      let val = t(el.getAttribute("data-i18n"));
      if (el.hasAttribute("label")) el.setAttribute("label", val);
      else if (el.hasAttribute("value")) el.setAttribute("value", val);
      else el.textContent = val;
    }
    for (let el of root.querySelectorAll("[data-i18n-ph]")) {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-ph")));
    }
  }

  function refreshToggleLabels() {
    let mineru = $("ab-mineru-token");
    let mt = $("ab-mineru-toggle");
    if (mt) mt.setAttribute("label", mineru && mineru.getAttribute("type") === "text" ? t("hide") : t("show"));
    let adv = $("zam-advanced");
    let ab = $("ab-adv-toggle");
    if (ab) ab.setAttribute("label", adv && !adv.hasAttribute("hidden") ? t("collapse") : t("expand"));
    let pre = $("zam-manual-preview");
    let mb = $("ab-manual-toggle");
    if (mb) mb.setAttribute("label", pre && !pre.hasAttribute("hidden") ? t("hideConfig") : t("viewConfig"));
  }

  function bindLang() {
    let ml = $("ab-lang");
    if (!ml) return;
    ml.value = state.lang;
    ml.addEventListener("command", () => {
      let v = ml.value;
      if (!STRINGS[v]) return;
      let prevAzLang = "";
      try {
        prevAzLang = String(Zotero.Prefs.get("extensions.agent-zotero.uiLang", true) || "");
      } catch (e) {}
      state.lang = v;
      S("uiLang", v);
      try {
        Zotero.Prefs.set("extensions.agent-zotero.uiLang", v, true);
      } catch (e) {}
      try {
        if (typeof Zotero !== "undefined" && Zotero.AgentZotero && typeof Zotero.AgentZotero.syncUiLang === "function") {
          Zotero.AgentZotero.syncUiLang(prevAzLang, v);
        }
      } catch (e) {}
      applyI18n();
      refreshToggleLabels();
      refreshStatus();
      renderClients();
      if ($("zam-advanced") && !$("zam-advanced").hasAttribute("hidden")) refreshAdvancedInfo();
    });
    // Make sure every registered language is offered even if the markup drifts.
    let popup = ml.querySelector("menupopup");
    if (popup && !popup.children.length) {
      for (let l of LANGS) popup.appendChild(x("menuitem", { value: l.id, label: l.label }));
    }
  }

  function el(ns, tag, attrs, text) {
    let node = window.document.createElementNS(ns, tag);
    for (let [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null) continue;
      if (k === "class" || k.startsWith("on")) continue;
      node.setAttribute(k, v);
    }
    if (attrs && attrs.class) node.setAttribute("class", attrs.class);
    if (text !== undefined) node.textContent = text;
    if (attrs) {
      for (let [k, v] of Object.entries(attrs)) {
        if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      }
    }
    return node;
  }
  const h = (tag, attrs, text) => el(HTML, tag, attrs, text);
  const x = (tag, attrs, text) => el(XUL, tag, attrs, text);

  let toastTimer = null;
  function toast(msg) {
    let node = $("zam-toast");
    if (!node) return;
    node.textContent = msg;
    node.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    let ms = msg && msg.length > 24 ? 4000 : 1600;
    toastTimer = setTimeout(() => node.classList.remove("show"), ms);
  }

  function copyText(str) {
    try {
      Components.classes["@mozilla.org/widget/clipboardhelper;1"]
        .getService(Components.interfaces.nsIClipboardHelper)
        .copyString(str);
      return true;
    } catch (e) {
      Zotero.logError(e);
      return false;
    }
  }
  function copyAndToast(str, label) {
    toast(copyText(str) ? label || t("copied") : t("copyFailed"));
  }

  function setBusy(btn, busy) {
    if (!btn) return;
    btn.toggleAttribute("disabled", !!busy);
  }

  // ---------- status ----------
  function refreshStatus() {
    let ver = $("zam-version");
    if (ver) ver.textContent = "v" + (api().version || "");
    let url = $("zam-url");
    if (url) url.textContent = api().baseUrl();
    let st = $("zam-status");
    if (st) {
      let on = !!P("enabled");
      st.classList.toggle("off", !on);
      st.textContent = on ? t("running") : t("stopped");
    }
  }

  // ---------- clients ----------
  // The first row of the settings pane: the tools people actually use.
  const TOP_IDS = [
    "claude-code",
    "antigravity",
    "codex",
    "workbuddy",
    "doubao-work",
    "pi",
    "deepseek-harness",
    "zcode",
    "minimax-code",
    "kimi-code",
    "omp",
  ];

  function isManual(client) {
    return !!client && String(client.format || "").startsWith("manual");
  }

  function badgeFor(s, manual) {
    if (manual) return s.configured ? { cls: "ok", text: t("connected") } : { cls: "", text: t("manualBadge") };
    if (s.error) return { cls: "bad", text: t("badgeError"), title: s.error };
    if (!s.detected && !s.pathExists) return { cls: "", text: t("notInstalled") };
    if (s.configured) return { cls: "ok", text: t("connected") };
    return { cls: "", text: t("notConnected") };
  }

  function clientRow(s) {
    let row = x("hbox", { class: "zam-client", align: "center" });
    row.appendChild(h("span", { class: "zam-name" }, s.label));

    let client = state.clientMap.get(s.id);
    let manual = isManual(client);
    let b = badgeFor(s, manual);
    let badge = h("span", { class: "zam-badge " + b.cls }, b.text);
    if (b.title) badge.setAttribute("title", b.title);
    row.appendChild(badge);
    row.appendChild(x("spacer", { flex: "1" }));

    if (manual) {
      row.appendChild(
        x("button", {
          label: t("btnCopyConfig"),
          title: s.path || "",
          oncommand: async () => {
            try {
              let snippet = await api().clientSnippet(client, "node");
              copyAndToast(snippet, t("copied"));
            } catch (e) {
              toast(t("generateFailed"));
            }
          },
        })
      );
      row.appendChild(
        x("button", {
          label: t("btnHelp"),
          oncommand: () => {
            let help = s.id === "deepseek-harness" ? t("dshHelp") : t("manualHelp");
            try {
              Services.prompt.alert(window, s.label, help);
            } catch (e) {}
          },
        })
      );
      return row;
    }

    if (s.detected || s.pathExists) {
      if (s.configured) {
        row.appendChild(
          x("button", { label: t("btnUpdate"), title: s.path, oncommand: () => writeOne(client, false) })
        );
        row.appendChild(
          x("button", { label: t("btnRemove"), title: s.path, oncommand: () => writeOne(client, true) })
        );
      } else {
        row.appendChild(
          x("button", { label: t("btnConnect"), title: s.path || "", oncommand: () => writeOne(client, false) })
        );
      }
    }
    return row;
  }

  function renderClients() {
    let box = $("zam-clients");
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);

    let installed = 0;
    let connected = 0;
    for (let s of state.statuses) {
      if (s.detected || s.pathExists) installed++;
      if (s.configured) connected++;
    }

    let byId = new Map(state.statuses.map((s) => [s.id, s]));
    let top = TOP_IDS.map((id) => byId.get(id)).filter(Boolean);
    // Connected clients always rank above disconnected ones; the pinned order
    // applies within each half, so the list re-sorts itself as tokens change.
    top.sort((a, b) => {
      let ac = a.configured ? 0 : 1;
      let bc = b.configured ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return TOP_IDS.indexOf(a.id) - TOP_IDS.indexOf(b.id);
    });
    let rest = state.statuses.filter((s) => !TOP_IDS.includes(s.id));
    rest.sort((a, b) => {
      let ac = a.configured ? 0 : 1;
      let bc = b.configured ? 0 : 1;
      if (ac !== bc) return ac - bc;
      let ai = a.detected || a.pathExists ? 0 : 1;
      let bi = b.detected || b.pathExists ? 0 : 1;
      if (ai !== bi) return ai - bi;
      return String(a.label).localeCompare(String(b.label));
    });

    for (let s of top) box.appendChild(clientRow(s));
    if (rest.length) {
      let row = x("hbox", { class: "zam-more-row", align: "center" });
      row.appendChild(
        x("button", {
          label: state.showMore ? t("fewerClients") : t("moreClients", { n: rest.length }),
          oncommand: () => {
            state.showMore = !state.showMore;
            renderClients();
          },
        })
      );
      box.appendChild(row);
      if (state.showMore) {
        for (let s of rest) box.appendChild(clientRow(s));
      }
    }

    let summary = $("zam-client-summary");
    if (summary) {
      summary.textContent = state.loadError
        ? t("detectFailed", { err: state.loadError })
        : t("summary", { installed, connected });
    }
    renderSkillState();
  }

  async function loadClients(force) {
    try {
      let clients = await api().clients(!!force);
      state.clientMap = new Map(clients.map((c) => [c.id, c]));
      state.statuses = await api().clientStatuses(!!force);
      state.loadError = "";
    } catch (e) {
      state.loadError = String((e && e.message) || e);
      try {
        Zotero.logError(e);
      } catch (e2) {}
      state.statuses = [];
    }
    renderClients();
  }

  async function writeOne(client, remove) {
    if (!client) return toast(t("clientMissing"));
    try {
      let r = await api().applyClientConfig(client, { remove });
      if (!r.ok) return toast(r.error || t("writeFailed"));
      toast(remove ? t("removed") : r.unchanged ? t("upToDate") : t("written"));
    } catch (e) {
      Zotero.logError(e);
      toast(t("writeFailed"));
    }
    loadClients(true);
  }

  async function applyAll() {
    let btn = $("ab-apply-all");
    if (state.busy) return;
    state.busy = true;
    setBusy(btn, true);
    try {
      let results = await api().applyAllClientConfigs();
      let ok = results.filter((r) => r.ok).length;
      let failed = results.filter((r) => !r.ok && !r.skipped);
      let msg = t("appliedN", { n: ok });
      if (failed.length) {
        let first = failed[0];
        msg += t("appliedNFail", { n: failed.length, id: first.id, err: first.error || t("writeFailed") });
      }
      toast(msg);
    } catch (e) {
      Zotero.logError(e);
      toast(t("applyFailed"));
    }
    state.busy = false;
    setBusy(btn, false);
    loadClients(true);
  }

  // ---------- skill ----------
  async function renderSkillState() {
    let out = $("zam-skill-result");
    if (!out) return;
    let states = [];
    try {
      states = await api().skillState();
    } catch (e) {}
    let installed = states.filter((s) => s.installed);
    out.textContent = installed.length ? t("skillSummary", { n: installed.length }) : t("skillNone");
  }

  // ---------- connection test ----------
  async function runTest() {
    let out = $("zam-test-result");
    let btn = $("ab-test");
    if (state.busy) return;
    state.busy = true;
    setBusy(btn, true);
    if (out) out.textContent = t("testing");

    let deep = null;
    try {
      deep = await api().testConnection();
    } catch (e) {
      deep = { error: String((e && e.message) || e) };
    }
    let msg;
    let detail = "";
    if (deep && deep.mcpOk) {
      msg = t("testOk", { ms: deep.ms, tools: deep.tools });
    } else if (deep && deep.nodeOk) {
      msg = t("testFail", { err: deep.error || t("unknownError") });
      detail = deep.error || "";
    } else {
      msg = t("testIncomplete", { err: (deep && deep.error) || t("cannotStartNode") });
      detail = (deep && deep.error) || "";
    }
    if (out) out.textContent = msg;
    let pre = $("zam-test-detail");
    if (pre) {
      if (detail && detail.length > 40) {
        pre.removeAttribute("hidden");
        pre.textContent = detail;
      } else {
        pre.setAttribute("hidden", "hidden");
        pre.textContent = "";
      }
    }
    state.busy = false;
    setBusy(btn, false);
  }

  // ---------- advanced ----------
  function bindCheck(id, key, cb) {
    let node = $(id);
    if (!node) return;
    node.checked = P(key) === undefined ? true : !!P(key);
    node.addEventListener("command", () => {
      S(key, !!node.checked);
      if (cb) cb();
    });
  }
  function bindInput(id, key, numeric) {
    let node = $(id);
    if (!node) return;
    let v = P(key);
    node.value = v === undefined || v === null ? "" : String(v);
    node.addEventListener("change", () => {
      if (numeric) {
        let n = parseInt(node.value, 10);
        S(key, isNaN(n) ? 0 : n);
      } else {
        S(key, node.value.trim());
      }
    });
  }

  async function updateManualPreview() {
    let pre = $("zam-manual-preview");
    if (!pre || pre.hasAttribute("hidden")) return;
    try {
      let nodeEntry = await api().serverEntry("node");
      let npxEntry = await api().serverEntry("npx");
      let npxCmd = "npx " + npxEntry.args.join(" ");
      pre.textContent =
        t("configMode1") +
        "\n" +
        JSON.stringify({ mcpServers: { "zotero-agent": nodeEntry } }, null, 2) +
        "\n\n" +
        t("configMode2") +
        "\n" +
        npxCmd;
    } catch (e) {
      pre.textContent = t("genConfigFailed", { err: String((e && e.message) || e) });
    }
  }

  function curlExample() {
    const u = api().baseUrl();
    return [
      `curl ${u}/ping`,
      `curl "${u}/search?q=the&limit=5"`,
      `curl "${u}/item/ABCD1234/fulltext?maxChars=20000"`,
    ].join("\n");
  }

  async function refreshAdvancedInfo() {
    let auditPath = $("zam-audit-path");
    if (auditPath) auditPath.textContent = api().auditPath();
    let bridgePath = $("zam-bridge-path");
    if (bridgePath) bridgePath.textContent = api().bridgePath();
    let nodeInfo = $("zam-node-path");
    if (nodeInfo) {
      try {
        let found = await api().nodeFound();
        nodeInfo.textContent = found
          ? t("nodeFound", { path: await api().nodePath() })
          : t("nodeMissing");
      } catch (e) {}
    }
  }

  function openPath(target) {
    try {
      Zotero.File.reveal(target);
    } catch (e) {
      try {
        Zotero.launchFile(target);
      } catch (e2) {
        Zotero.logError(e2);
      }
    }
  }

  // ---------- init ----------
  function init() {
    if (state.initialized) return;
    state.initialized = true;
    // XUL sometimes dispatches a command event while the pane is being inserted;
    // ignore commands for a moment so buttons never fire on their own.
    state.armedAt = Date.now() + 400;
    state.lang = detectLang();
    let root = $("zotero-agent-mcp-prefs");
    if (root) {
      root.addEventListener(
        "command",
        (ev) => {
          if (Date.now() < state.armedAt) {
            ev.stopPropagation();
            ev.preventDefault();
          }
        },
        true
      );
    }

    applyI18n();
    bindLang();
    refreshToggleLabels();

    let logo = $("zam-logo");
    if (logo) {
      try {
        logo.setAttribute("src", api().rootURI + "icons/prefs-64.png");
      } catch (e) {}
    }

    bindCheck("ab-enabled", "enabled", refreshStatus);
    refreshStatus();

    $("ab-apply-all")?.addEventListener("command", applyAll);
    $("ab-test")?.addEventListener("command", runTest);
    bindCheck("ab-autosync", "autoSync");

    // MinerU OCR settings (mirrored bidirectionally with Agent-Zotero)
    let mineruInput = $("ab-mineru-token");
    if (mineruInput) {
      mineruInput.value = String(P("mineruToken") || "");
      let saveKey = () => {
        let v = mineruInput.value.trim();
        S("mineruToken", v);
        try {
          api().setMineruToken(v).catch(() => {});
        } catch (e) {}
      };
      mineruInput.addEventListener("input", saveKey);
      mineruInput.addEventListener("change", () => {
        saveKey();
        toast(mineruInput.value.trim() ? t("mineruSaved") : t("mineruCleared"));
      });
    }
    $("ab-mineru-toggle")?.addEventListener("command", () => {
      if (!mineruInput) return;
      let show = mineruInput.getAttribute("type") !== "text";
      mineruInput.setAttribute("type", show ? "text" : "password");
      $("ab-mineru-toggle").setAttribute("label", show ? t("hide") : t("show"));
    });
    $("ab-mineru-test")?.addEventListener("command", async () => {
      let btn = $("ab-mineru-test");
      let out = $("zam-mineru-result");
      if (typeof api().testMineruToken !== "function") return;
      setBusy(btn, true);
      if (out) out.textContent = t("mineruTesting");
      try {
        let tok = mineruInput ? mineruInput.value.trim() : "";
        let res = await api().testMineruToken(tok);
        if (out) out.textContent = `✓ ${res.message}`;
        toast(t("mineruOk"));
      } catch (e) {
        if (out) out.textContent = `✗ ${(e && e.message) || e}`;
        toast(t("mineruFail"));
      } finally {
        setBusy(btn, false);
      }
    });
    let mineruModel = $("ab-mineru-model");
    if (mineruModel) {
      mineruModel.value = String(P("mineruModelVersion") || "vlm");
      mineruModel.addEventListener("command", () => {
        if (typeof api().syncMineruOption === "function") api().syncMineruOption("mineruModelVersion", mineruModel.value);
        else S("mineruModelVersion", mineruModel.value);
      });
    }
    let mineruLang = $("ab-mineru-lang");
    if (mineruLang) {
      mineruLang.value = String(P("mineruLanguage") || "ch");
      mineruLang.addEventListener("command", () => {
        if (typeof api().syncMineruOption === "function") api().syncMineruOption("mineruLanguage", mineruLang.value);
        else S("mineruLanguage", mineruLang.value);
      });
    }
    let mineruOcr = $("ab-mineru-ocr");
    if (mineruOcr) {
      mineruOcr.checked = P("mineruIsOcr") !== false;
      mineruOcr.addEventListener("command", () => {
        if (typeof api().syncMineruOption === "function") api().syncMineruOption("mineruIsOcr", !!mineruOcr.checked);
        else S("mineruIsOcr", !!mineruOcr.checked);
      });
    }
    $("ab-mineru-link")?.addEventListener("click", () => {
      try {
        Zotero.launchURL("https://mineru.net/apiManage");
      } catch (e) {
        Zotero.debug("AgentMCP: launchURL failed: " + e);
      }
    });

    $("ab-manual-node")?.addEventListener("command", async () => {
      try {
        let entry = await api().serverEntry("node");
        copyAndToast(JSON.stringify({ mcpServers: { "zotero-agent": entry } }, null, 2), t("nodeConfigCopied"));
      } catch (e) {
        toast(t("generateFailed"));
      }
    });
    $("ab-manual-npx")?.addEventListener("command", async () => {
      try {
        let entry = await api().serverEntry("npx");
        copyAndToast(JSON.stringify({ mcpServers: { "zotero-agent": entry } }, null, 2), t("npxConfigCopied"));
      } catch (e) {
        toast(t("generateFailed"));
      }
    });
    $("ab-manual-toggle")?.addEventListener("command", async () => {
      let pre = $("zam-manual-preview");
      if (!pre) return;
      let show = pre.hasAttribute("hidden");
      pre.toggleAttribute("hidden", !show);
      if (show) {
        await updateManualPreview();
      }
      $("ab-manual-toggle").setAttribute("label", show ? t("hideConfig") : t("viewConfig"));
    });

    $("ab-skill-install")?.addEventListener("command", async () => {
      let btn = $("ab-skill-install");
      setBusy(btn, true);
      try {
        let results = await api().installSkills();
        let ok = results.filter((r) => r.ok).length;
        toast(t("skillInstalledN", { n: ok }));
      } catch (e) {
        Zotero.logError(e);
        toast(t("installFailed"));
      }
      setBusy(btn, false);
      renderSkillState();
    });
    $("ab-skill-undo")?.addEventListener("command", async () => {
      try {
        let results = await api().uninstallSkills();
        toast(t("revertedN", { n: results.filter((r) => r.ok).length }));
      } catch (e) {
        toast(t("undoFailed"));
      }
      renderSkillState();
    });

    $("ab-adv-toggle")?.addEventListener("command", () => {
      let box = $("zam-advanced");
      if (!box) return;
      let show = box.hasAttribute("hidden");
      box.toggleAttribute("hidden", !show);
      $("ab-adv-toggle").setAttribute("label", show ? t("collapse") : t("expand"));
      if (show) refreshAdvancedInfo();
    });

    bindCheck("ab-scope-read", "scope-read");
    bindCheck("ab-scope-fulltext", "scope-fulltext");
    bindCheck("ab-scope-annotations", "scope-annotations");
    bindCheck("ab-scope-export", "scope-export");
    bindCheck("ab-scope-write", "scope-write");
    bindCheck("ab-scope-files", "scope-files");
    bindCheck("ab-audit", "audit");
    bindInput("ab-libs", "allowedLibraries", false);

    $("ab-revert-all")?.addEventListener("command", async () => {
      let ok = Services.prompt.confirm(window, "Zotero-Agent", t("revertConfirm"));
      if (!ok) return;
      try {
        let results = await api().revertAllClientConfigs();
        toast(t("revertedN", { n: results.filter((r) => r.ok).length }));
      } catch (e) {
        toast(t("undoFailed"));
      }
      loadClients(true);
    });
    $("ab-copy-curl")?.addEventListener("command", () => copyAndToast(curlExample(), t("copied")));
    $("ab-open-bridge")?.addEventListener("command", () => openPath(api().bridgePath()));
    $("ab-open-audit")?.addEventListener("command", () => openPath(api().auditPath()));

    window.requestAnimationFrame(() => loadClients(false));
  }

  function start() {
    if (window.document.getElementById("ab-enabled")) return init();
    let observer = new MutationObserver(() => {
      if (!window.document.getElementById("ab-enabled")) return;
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
      let box = window.document.getElementById("zam-client-summary");
      if (box) box.textContent = t("initFailed", { err: msg });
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
