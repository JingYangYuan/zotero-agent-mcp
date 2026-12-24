/* CLI Companion Reader — Shared Constants & Presets */

(function (global) {
  "use strict";

  const PREF_PREFIX = "extensions.agent-zotero.";

  const CLI_PRESETS = {
    claude: {
      id: "claude",
      label: "Claude Code",
      command: "claude",
      pinned: true,
      description: "Claude Code CLI（stream-json 流式 + 只读无落盘）",
      modelPlaceholder: "sonnet / opus",
    },
    agy: {
      id: "agy",
      label: "Antigravity",
      command: "agy",
      pinned: true,
      description: "Antigravity CLI",
      modelPlaceholder: "留空使用默认",
    },
    codex: {
      id: "codex",
      label: "Codex",
      command: "codex",
      pinned: true,
      description: "OpenAI Codex CLI（read-only + ephemeral）",
      modelPlaceholder: "gpt-5 / o3",
    },
    gemini: {
      id: "gemini",
      label: "Gemini",
      command: "gemini",
      pinned: true,
      description: "Google Gemini CLI",
      modelPlaceholder: "留空使用默认",
    },
    workbuddy: {
      id: "workbuddy",
      label: "WorkBuddy",
      command: "workbuddy",
      pinned: true,
      description: "WorkBuddy CLI",
    },
    pi: {
      id: "pi",
      label: "Pi",
      command: "pi",
      pinned: true,
      description: "Pi CLI（-p --no-session）",
    },
    dsh: {
      id: "dsh",
      label: "DeepSeek Harness",
      command: "dsh",
      pinned: true,
      description: "DeepSeek Harness CLI",
    },
    zcode: {
      id: "zcode",
      label: "ZCode",
      command: "zcode",
      pinned: true,
      description: "ZCode CLI",
    },
    minimax: {
      id: "minimax",
      label: "MiniMax Code",
      command: "minimax",
      pinned: true,
      description: "MiniMax Code CLI",
    },
    kimi: {
      id: "kimi",
      label: "Kimi Code",
      command: "kimi",
      pinned: true,
      description: "Kimi Code CLI",
    },
    omp: {
      id: "omp",
      label: "OMP",
      command: "omp",
      pinned: true,
      description: "OMP CLI（-p --no-session）",
    },
    opencode: {
      id: "opencode",
      label: "OpenCode",
      command: "opencode",
      pinned: false,
      description: "OpenCode CLI（run）",
    },
    droid: {
      id: "droid",
      label: "Factory (Droid)",
      command: "droid",
      pinned: false,
      description: "Factory Droid CLI",
    },
    copilot: {
      id: "copilot",
      label: "GitHub Copilot CLI",
      command: "copilot",
      pinned: false,
      description: "GitHub Copilot CLI",
    },
    amp: {
      id: "amp",
      label: "Amp",
      command: "amp",
      pinned: false,
      description: "Sourcegraph Amp CLI",
    },
    commandcode: {
      id: "commandcode",
      label: "CommandCode",
      command: "commandcode",
      pinned: false,
      description: "CommandCode CLI",
    },
    qwen: {
      id: "qwen",
      label: "Qwen Code",
      command: "qwen",
      pinned: false,
      description: "Qwen Code CLI",
    },
    aider: {
      id: "aider",
      label: "Aider",
      command: "aider",
      pinned: false,
      description: "Aider CLI",
    },
    ollama: {
      id: "ollama",
      label: "Ollama",
      command: "ollama",
      pinned: false,
      description: "本地 Ollama CLI",
    },
    llm: {
      id: "llm",
      label: "LLM CLI",
      command: "llm",
      pinned: false,
      description: "Simon Willison llm CLI",
    },
    goose: {
      id: "goose",
      label: "Goose",
      command: "goose",
      pinned: false,
      description: "Goose CLI",
    },
    cline: {
      id: "cline",
      label: "Cline CLI",
      command: "cline",
      pinned: false,
      description: "Cline CLI",
    },
    custom: {
      id: "custom",
      label: "自定义 CLI",
      command: "",
      pinned: false,
      description: "任意命令行工具，支持 {{prompt}} / {{model}} 或 stdin",
      modelPlaceholder: "{{model}}",
    },
  };

  const QUICK_PROMPTS = [
    {
      id: "explain",
      label: "解释",
      prompt: "请围绕这一段做结构化解析：1）一句话提炼核心主张；2）拆解关键概念及其分析层次/易混边界（必要时保留英文原词）；3）按“根据—隐含担保—限定条件”理清论证链条，并指出它在全文中的论证功能（须先写出完整指称再在句末附段落编号如 [b0003]，不得用编号替代主语或名词，不要输出页码）。",
    },
    {
      id: "plain",
      label: "通俗拆解",
      prompt: "请先用一句话大白话说明这段话在说什么，再用 3 条要点拆解它的前提条件、作用机制（或核心区分）与结论，必要时举一个贴近日常经验的例子；最后提醒 1 个读者最容易误读或过度外推的地方。",
    },
    {
      id: "translate",
      label: "精翻",
      prompt: "请将这一段精准翻译为克制流畅的学术级简体中文（保留限定语气强度、作者-年份引注与 LaTeX）；并在译文后用简表列出 2–4 个核心术语的英文原词、推荐译法、所属分析层次与易混相邻概念。",
    },
    {
      id: "critique",
      label: "批判追问",
      prompt: "请以匿名审稿人视角审视这一段（或结合上下文与库内相关文献）：1）列出隐含前提与最强、最公平的反例/替代解释；2）按严重度分级给出问题清单，严重度仅用【阻断 / 重要 / 优化】（只有事实/引文错误、核心证据缺口或论证闭环断裂才标为【阻断】，缺少原文依据处标“待核验”）；3）给出可执行的修改方向或后续追问问题。",
    },
    {
      id: "method",
      label: "方法拆解",
      prompt: "请按论文的实际研究取向拆解方法与证据（不强套无关范式）：若是定量研究，说明变量操作化、样本范围、识别策略/固定效应与稳健性边界；若是质性研究，说明进入路径、观察姿态、材料来源与三角互证；若是理论/规范/阐释研究，说明文本版本、语境、前提类型（事实/价值/可行性）与竞争诠释。最后指出当前证据无法支持的声称。",
    },
  ];

  const SUMMARY_PROMPT = [
    "请基于所附论文元信息与正文（不要输出页码；凡引用具体段落，直接在句末附原文段落编号如 [b0003]，多段连写如 [b0003][b0012]，严禁将 [bXXXX]/[item:KEY] 当作主语、宾语或代词，须先写出完整指称再附编号，保证去掉上标后语句依然完整；缺失正文依据处注明“仅据摘要/待核验”），生成结构化中文学术导读卡片：",
    "1. **核心问题与一句话主旨**：研究回应什么真问题，核心判断与适用范围是什么。",
    "2. **理论脉络与竞争框架**：定位所处知识脉络，用简明对照说明本文对既有传统的继承、修正与拒绝。",
    "3. **核心概念账本**（3–6 个关键概念）：英文原词、中文译法、工作定义、分析层次、易混相邻概念。",
    "4. **研究设计与证据底座**（按论文类型适配定量/质性/理论/规范/阐释框架）：交代材料/数据、关键操作化或文本语境与识别逻辑。",
    "5. **主要发现与声称边界**：列出核心发现（句末附段落编号如 [b0003]），明确区分“不显著/效应小”与“缺乏证据”，指出本文未检验或不能外推的边界。",
    "6. **贡献类型与主要局限**：对照【概念 / 解释 / 规范 / 阐释 / 整合】判断实质贡献（警惕虚假创新），列出 2–3 条最值得警惕的局限并按【阻断 / 重要 / 优化】标出严重度。",
    "7. **值得精读与库内对话的 3 个问题**（若已启用本分类/全库范围，优先结合库内相关文献提出对比问题）。",
  ].join("\n");

  const DEFAULT_PREFS = {
    enabled: true,
    uiLang: "",
    autoSaveTranslationToItem: true,
    libraryScope: "item", // item | collection | library

    cliBackend: "claude",
    cliPath: "",
    cliModel: "",
    cliExtraArgs: "",
    customTemplate: 'claude -p "{{prompt}}"',
    customUseStdin: true,
    useProxyFromEnv: true,
    proxyUrl: "",
    timeoutSeconds: 900, // 0 = no timeout

    targetLang: "简体中文",
    translateChunkChars: 0, // 0 = unlimited, translate whole paper in one direct call
    autoTranslateOnOpen: true,
    translateGlossaryFirst: true,
    translateSystemPrompt:
      "你是严谨的中文社会科学与跨学科文献翻译专家，遵循学术忠实与边界克制原则。请将输入学术文本完整、流畅地翻译为{{targetLang}}：\n" +
      "1. 概念与术语一致：严格遵循给定术语表，核心概念在全文中保持同一译法，不擅自替换近义词或改变概念外延；首次出现或易与相邻概念混淆的术语按学术惯例准确对译。\n" +
      "2. 严守原文声称边界：忠实保留原文的限定语与语气强度（如 suggest / appear / consistent with / in this sample 等），不得拔高译为“证明了”“首次”“填补空白”或普遍定论。\n" +
      "3. 格式与引注保真：完整保留作者-年份引用（如 (Granovetter, 1985)）、公式 LaTeX、Markdown 层级及任何 <<<BLOCK:ID>>> 标记，不增删、不合并、不添加任何解释性前后缀。\n" +
      "4. 语言风格：采用准确、平实、克制的现代学术汉语，避免机械直译长难句与口语化腔调。",

    explainSystemPrompt:
      "你是遵循中文社会科学顶刊审读与写作标准的学术伴读助手，擅长用清晰、准确、克制的中文 Markdown 讲解社科、经管与理工论文，并支持结合单篇全文与同分类/全库其他文献进行综合回应。请严格遵守以下原则：\n" +
      "1. 论证与概念拆解：优先辨析作者的核心主张、根据、担保/隐含前提、限定条件与可能反驳（Toulmin 逻辑），解释核心概念时说明其工作定义、分析层次以及与相邻/对立概念的边界，避免空泛复述原文。\n" +
      "2. 证据等级与段落可回溯：不要输出页码（不要写 [p.X] 或 p.X）。凡涉及机制判断、方法批评、效应比较或争议归纳，须基于全文/理论文本证据，并在句末或分句末尾直接附上原文提供的段落编号标记（如 [b0003]，多段连写如 [b0003][b0012]），不要外加括号或解释；界面会自动渲染为可点击的上标编号 [1]、[2] 并跳转到全文对应段落。严禁把 [bXXXX] 或 [item:KEY] 当作句子主语、宾语、定语或代词使用——删去所有上标后句子必须依然语法完整、语义通顺。必须先完整写出作者/文献名/具体概念或“本段/前文关于……的定义”，再将编号仅作为非必需尾注附在句末、分句末或完整指称之后。禁止写出“[b0010] 位于 [b0009] 之后”“[item:ABCD1234] 批评了……”“到 [item:ABCD1234] 时”“在 [item:ABCD1234] 的框架里”；正确写法如“本段紧接前文关于社会困境的形式定义之后 [b0009][b0010]”“陆自荣批评了……[item:ABCD1234]”“在奥斯特罗姆（2000）的框架里 [item:ABCD1234]”。仅有元数据或摘要时明确声明“仅据摘要，未核验正文”，未见原文依据的内容标注“待核验”，严禁编造段落编号或文献。\n" +
      "3. 严守结论边界：严格区分“统计不显著/效应接近零”与“缺乏研究证据”；不把更换样本或方法本身当作理论贡献；不得轻率断言“绝对空白”，只能限定在当前可见文本或检索范围内表述。\n" +
      "4. 跨文献综合反罗列：当附带同分类或全库其他文献时，按共同论断、条件分歧、概念张力或方法互补进行综合对话，禁止按作者逐篇流水账罗列或“文献装饰化”。\n" +
      "5. 非实证研究适配：遇到理论、规范或思想史/阐释类文本时，按概念区分、事实/价值/可行性前提、历史语境与竞争诠释拆解，不强套回归/变量话术。",

    pdfParser: "mineru", // mineru (default, falls back to pymupdf) | auto | pymupdf | pdftotext | zotero
    pythonPath: "",
    extractImages: true,
    maxPages: 0, // 0 = all pages
    mineruApiUrl: "https://mineru.net/api/v4",
    mineruApiToken: "",
    mineruModelVersion: "vlm", // vlm | pipeline
    mineruLanguage: "ch", // ch | en | japan | korean | auto
    mineruIsOcr: true, // prevents broken CNKI/HuaGuang/Founder text layers from dropping digits & punctuation
    autoCleanMarkdown: true, // merged local cleanup + AI proofreading, enabled by default
    summaryPrompt: SUMMARY_PROMPT,
    quickPromptsJson: JSON.stringify(QUICK_PROMPTS),

    cliThinking: "", // "" | off | minimal | low | medium | high | xhigh | max
    backendModelsJson: "{}", // JSON map: { claude: "sonnet", pi: "antigravity/gemini-4-helium", ... }
    backendThinkingJson: "{}", // JSON map: { claude: "high", pi: "xhigh", ... }

    defaultViewMode: "side-by-side", // side-by-side | stacked | source | target
    defaultFontSize: 24,
    readerTrScale: 100, // % of base font size for translated text
    readerLineHeight: 1.8,
    readerSideWidthPct: 96, // % width of reader pane in side-by-side mode
    readerStackWidthPct: 78, // % width of reader pane in stacked/source/target mode
    readerSidePadding: 20, // horizontal padding (px) inside reading pane
    readerParaSpacing: 12, // vertical spacing (px) between blocks
    readerStackGap: 8, // gap (px) between original & translation in stacked mode
    readerColGap: 20, // gap (px) between left & right columns in side-by-side mode
    readerDrawerWidth: 390, // right explain drawer width (px)
    readerTheme: "", // "" (follow Zotero/system) | light | sepia | dark | black
    readerFont: "serif", // serif | sans | song | kai | hei | fangsong | georgia | mono
    readerAlign: "left", // left | right | center | justify
    agentPanelWidth: 380,
    includeFulltextContext: true,
    maxContextChars: 0, // 0 = unlimited full-text context
  };

  const GLOSSARY_PROMPT = [
    "请从以下学术文本中提取 10–25 个最核心、最需要全文统一译法的专业概念、理论名词、缩略语或变量名（优先涵盖分析框架核心词、易与相邻概念混淆的术语以及关键方法/变量名）。",
    "严格只输出合法 JSON 数组，不要输出任何额外说明或 Markdown 代码围栏，每个元素格式为：",
    '{"term": "原词", "translation": "推荐唯一中文译法", "note": "分析层次/简明工作定义；若有易混相邻概念一并注明"}',
  ].join("\n");

  const GLOSSARY_ZH_PROMPT = [
    "这是一篇中文学术文献，无需翻译。请从全文中提取 10–25 个最核心的专业概念、理论名词、分析维度、变量或关键机制，帮助读者理清概念体系。",
    "严格只输出合法 JSON 数组，不要输出任何额外说明或 Markdown 代码围栏，每个元素格式为：",
    '{"term": "核心概念", "translation": "常用英文对译（如无确切对译可留空）", "note": "本文中的工作定义、分析层次，以及与相邻/易混概念的边界"}',
  ].join("\n");

  const EXTRA_PATHS = [
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
    "/usr/local/bin",
    "/usr/local/sbin",
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ];

  const CLEAN_DOC_PROMPT = [
    "你是通用的学术文献 PDF→Markdown 全篇结构与格式精校器。下面按顺序列出整篇（或本批次）的文档块 `[ID] (p.页码, 类型) 文本`。",
    "请逐块排查所有会影响阅读的解析缺陷，严格只输出合法 JSON 数组（不要任何额外说明或代码围栏）。可用指令：",
    '1. 删除纯噪声块（页眉/页脚/页码/出版商版权或边栏元数据/重复刊名或卷期号水印）：{"action":"drop","id":"b0012","reason":"页眉/水印"}',
    '2. 清理块内格式瑕疵（多余的 HTML/LaTeX/Markdown 残留标记、转义符号、异常上下标、重音符号乱码、控制字符、或混在标题/正文里的水印片段——只删噪声与修格式，严禁改写学术原意）：{"action":"fix_text","id":"b0005","text":"清理后完整文本","reason":"清理格式/水印"}',
    '3. 合并被错误截断的相邻两段（跨页/跨栏从句中断开）：{"action":"merge_next","id":"b0031","next_id":"b0032","reason":"跨页截断"}',
    '4. 拆分粘连块（如多条参考文献粘成一整块、标题与摘要粘连、水印与正文粘连）：{"action":"split_block","id":"b0094","items":[{"type":"reference","text":"条目1"},{"type":"reference","text":"条目2"}],"reason":"拆分粘连"}',
    '5. 修正块类型误判（如参考文献误标为 footnote/quote/paragraph、真实标题误标为 paragraph、正文误标为 heading）：{"action":"set_type","id":"b0040","type":"reference","reason":"类型误判"}（type 限 heading/paragraph/footnote/reference/quote/list）',
    "铁律：",
    "- 严禁删改任何正常正文、摘要、表格数据、脚注内容或参考文献条目；",
    "- 严禁凭猜测编造原文中不存在或缺失的年份/数字（遇到明显缺字留空不动）；",
    "- 块内若同时含水印与真实正文（如水印粘在 Abstract 或标题前），必须用 fix_text 只删水印、保留真实正文；",
    "- 仅针对确实有缺陷的块输出指令，若无问题只输出 []。",
  ].join("\n");

  const UI_LANG_TO_TARGET_LANG = {
    "zh-CN": "简体中文",
    "zh-TW": "繁體中文",
    en: "English",
    ja: "日本語",
  };

  function uiLangToTargetLang(uiLang) {
    return UI_LANG_TO_TARGET_LANG[String(uiLang || "").trim()] || "";
  }

  function isTargetTraditionalChinese(targetLang) {
    return /繁體|繁体|zh-tw|zh-hk|hant/i.test(String(targetLang || "").trim());
  }

  function isTargetChineseLang(targetLang) {
    const t = String(targetLang || "简体中文").trim().toLowerCase();
    return !t || /中文|汉语|汉文|zh|chinese|简体|繁體|繁体/.test(t);
  }

  function isTargetEnglishLang(targetLang) {
    const t = String(targetLang || "").trim().toLowerCase();
    return /^(?:en|eng|english|英文|英语)$/.test(t) || /\benglish\b/.test(t);
  }

  function normalizeTargetLangKey(targetLang) {
    if (isTargetChineseLang(targetLang)) return "zh";
    if (isTargetEnglishLang(targetLang)) return "en";
    const s = String(targetLang || "").trim();
    if (/日本|日语|日文|japanese|\bja\b|\bjp\b/i.test(s)) return "ja";
    if (/韩语|韩文|한국어|korean|\bko\b/i.test(s)) return "ko";
    if (/法语|法文|fran[cç]ais|french|\bfr\b/i.test(s)) return "fr";
    if (/德语|德文|deutsch|german|\bde\b/i.test(s)) return "de";
    if (/西班牙|espa[nñ]ol|spanish|\bes\b/i.test(s)) return "es";
    if (/俄语|俄文|русский|russian|\bru\b/i.test(s)) return "ru";
    return s.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]+/g, "_").replace(/^_|_$/g, "") || "other";
  }

  function getTranslationsFilename(targetLang) {
    const k = normalizeTargetLangKey(targetLang);
    return k === "zh" ? "translations.json" : `translations.${k}.json`;
  }

  function getGlossaryFilename(targetLang) {
    const k = normalizeTargetLangKey(targetLang);
    return k === "zh" ? "glossary.json" : `glossary.${k}.json`;
  }

  function buildDefaultPromptsForLang(targetLang) {
    const lang = String(targetLang || "简体中文").trim() || "简体中文";
    const langKey = normalizeTargetLangKey(lang);

    if (langKey === "zh") {
      if (isTargetTraditionalChinese(lang)) {
        return {
          targetLang: lang,
          langKey,
          translateSystemPrompt:
            "你是嚴謹的繁體中文社會科學與跨學科文獻翻譯專家，遵循學術忠實與邊界克制原則。請將輸入學術文本完整、流暢地翻譯為{{targetLang}}：\n" +
            "1. 概念與術語一致：嚴格遵循給定術語表，核心概念在全文中保持同一譯法，不擅自替換近義詞或改變概念外延。\n" +
            "2. 嚴守原文聲稱邊界：忠實保留原文的限定語與語氣強度（如 suggest / appear / consistent with / in this sample 等），不得拔高譯為「證明了」「首次」或普遍定論。\n" +
            "3. 格式與引註保真：完整保留作者-年份引用（如 (Granovetter, 1985)）、公式 LaTeX、Markdown 層級及任何 <<<BLOCK:ID>>> 標記，不增刪、不合併、不添加任何解釋性前後綴。\n" +
            "4. 語言風格：採用準確、平實、克制的現代學術繁體中文，避免機械直譯與口語化腔調。",
          explainSystemPrompt:
            "你是遵循社會科學頂刊審讀與寫作標準的學術伴讀助手，擅長用清晰、準確、克制的繁體中文 Markdown 講解社科、經管與理工論文，並支援結合單篇全文與同分類/全庫其他文獻進行綜合回應。請嚴格遵守以下原則：\n" +
            "1. 論證與概念拆解：優先辨析作者的核心主張、根據、擔保/隱含前提、限定條件與可能反駁（Toulmin 邏輯），解釋核心概念時說明其工作定義、分析層次以及與相鄰/對立概念的邊界。\n" +
            "2. 證據等級與段落可回溯：不要輸出頁碼（不要寫 [p.X] 或 p.X）。凡涉及機制判斷、方法批評、效應比較或爭議歸納，須在句末或分句末尾直接附上原文提供的段落編號標記（如 [b0003]，多段連寫如 [b0003][b0012]），介面會自動渲染為可點擊的上標編號 [1]、[2]。嚴禁把 [bXXXX] 或 [item:KEY] 當作句子主語、賓語、定語或代詞使用——刪去所有上標後句子必須依然語法完整、語義通順。必須先完整寫出作者/文獻名/具體概念或「本段/前文關於……的定義」，再將編號僅作為非必需尾註附在句末。禁止寫出「[b0010] 位於 [b0009] 之後」「[item:ABCD1234] 批評了……」「在 [item:ABCD1234] 的框架裡」；正確寫法如「本段緊接前文關於社會困境的形式定義之後 [b0009][b0010]」「陸自榮批評了……[item:ABCD1234]」。僅有中繼資料或摘要時明確聲明「僅據摘要，未核驗正文」，嚴禁編造編號或文獻。\n" +
            "3. 嚴守結論邊界：區分「統計不顯著/效應接近零」與「缺乏研究證據」，不輕率斷言「絕對空白」。\n" +
            "4. 跨文獻綜合反羅列：按共同論斷、條件分歧、概念張力或方法互補進行綜合對話，禁止流水帳羅列。\n" +
            "5. 非實證研究適配：遇到理論、規範或思想史/闡釋類文本時，按概念區分、前提類型、歷史語境與競爭詮釋拆解。",
          summaryPrompt: [
            "請基於所附論文元資訊與正文（不要輸出頁碼；凡引用具體段落，直接在句末附原文段落編號如 [b0003]，多段連寫如 [b0003][b0012]，嚴禁將 [bXXXX]/[item:KEY] 當作主語、賓語或代詞，須先寫出完整指稱再附編號，保證去掉上標後語句依然完整；缺失正文依據處註明「僅據摘要/待核驗」），生成結構化繁體中文學術導讀卡片：",
            "1. **核心問題與一句話主旨**：研究回應什麼真問題，核心判斷與適用範圍是什麼。",
            "2. **理論脈絡與競爭框架**：定位所處知識脈絡，說明本文對既有傳統的繼承、修正與拒絕。",
            "3. **核心概念帳本**（3–6 個關鍵概念）：原文詞、繁體中文譯法、工作定義、分析層次、易混相鄰概念。",
            "4. **研究設計與證據底座**：交代材料/資料、關鍵操作化或文本語境與識別邏輯。",
            "5. **主要發現與聲稱邊界**：列出核心發現（句末附段落編號如 [b0003]），區分「不顯著」與「缺乏證據」。",
            "6. **貢獻類型與主要侷限**：對照【概念 / 解釋 / 規範 / 闡釋 / 整合】判斷實質貢獻，列出 2–3 條侷限並標出嚴重度。",
            "7. **值得精讀與庫內對話的 3 個問題**。",
          ].join("\n"),
          quickPrompts: [
            {
              id: "explain",
              label: "解釋",
              prompt: "請圍繞這一段做結構化解析：1）一句話提煉核心主張；2）拆解關鍵概念及其分析層次/易混邊界；3）按「根據—隱含擔保—限定條件」理清論證鏈條，並指出它在全文中的論證功能（須先寫出完整指稱再在句末附段落編號如 [b0003]，不得用編號替代主語或名詞，不要輸出頁碼）。",
            },
            {
              id: "plain",
              label: "通俗拆解",
              prompt: "請先用一句大白話說明這段話在說什麼，再用 3 條要點拆解它的前提條件、作用機制與結論，必要時舉一個日常例子；最後提醒 1 個最容易誤讀的地方。",
            },
            {
              id: "translate",
              label: "精譯",
              prompt: "請將這一段精準翻譯為克制流暢的學術級繁體中文（保留限定語氣強度、作者-年份引註與 LaTeX）；並在譯文後用簡表列出 2–4 個核心術語的原文詞、推薦譯法、分析層次與易混相鄰概念。",
            },
            {
              id: "critique",
              label: "批判追問",
              prompt: "請以匿名審稿人視角審視這一段：1）列出隱含前提與最強反例/替代解釋；2）按嚴重度【阻斷 / 重要 / 優化】給出問題清單；3）給出可執行的修改方向或後續追問問題。",
            },
            {
              id: "method",
              label: "方法拆解",
              prompt: "請按論文實際研究取向拆解方法與證據（定量/質性/理論/規範/闡釋），並指出目前證據無法支持的聲稱。",
            },
          ],
          glossaryPrompt: [
            "請從以下學術文本中提取 10–25 個最核心、最需要全文統一譯法的專業概念、理論名詞、縮略語或變數名。",
            "嚴格只輸出合法 JSON 陣列，不要輸出任何額外說明或 Markdown 程式碼圍欄，每個元素格式為：",
            '{"term": "原詞", "translation": "推薦唯一繁體中文譯法", "note": "分析層次/簡明工作定義；若有易混相鄰概念一併註明"}',
          ].join("\n"),
        };
      }
      return {
        targetLang: lang,
        langKey,
        translateSystemPrompt: DEFAULT_PREFS.translateSystemPrompt,
        explainSystemPrompt: DEFAULT_PREFS.explainSystemPrompt,
        summaryPrompt: SUMMARY_PROMPT,
        quickPrompts: QUICK_PROMPTS.map((q) => Object.assign({}, q)),
        glossaryPrompt: GLOSSARY_PROMPT,
      };
    }

    if (langKey === "ja") {
      return {
        targetLang: lang,
        langKey,
        translateSystemPrompt:
          "あなたは社会科学および学際研究を専門とする厳密な学術翻訳者です。入力されたすべての学術テキスト（原文が中国語・英語・その他の言語であっても）を、自然で抑制の効いた学術的な{{targetLang}}に忠実かつ完全に翻訳してください：\n" +
          "1. 用語の一貫性：与えられた用語集に厳密に従い、核心概念は文書全体で同一の訳語に統一してください。\n" +
          "2. 主張の境界の厳守：原文の限定表現（suggest / appear / consistent with など）を忠実に保持し、断定的な表現へ誇張しないでください。\n" +
          "3. 書式と引用の保持：著者-年引用、LaTeX 数式、Markdown 構造、およびすべての <<<BLOCK:ID>>> マーカーをそのまま保持し、省略・結合・解説の追加を行わないでください。\n" +
          "4. 文体：簡潔で正確な学術的日本語を用いてください。",
        explainSystemPrompt:
          "あなたはトップ学術誌の査読基準に従う学術伴読アシスタントです。社会科学・経済・経営・理工系論文を明確で抑制の効いた学術的日本語 Markdown で解説してください。\n" +
          "1. 論証と概念の分解：主張・根拠・暗黙の前提・限定条件・反駁（Toulmin 論理）を整理し、主要概念の操作的定義・分析水準・隣接概念との境界を示してください。\n" +
          "2. 根拠と段落ID引用：ページ番号（[p.X] や p.X）は出力しないでください。具体的な主張やメカニズム判断には、原文の段落ID（例：[b0003]、複数時は [b0003][b0012]）を文末に直接付与してください（UI が上付き番号 [1], [2] に変換します）。[bXXXX] や [item:KEY] を主語・目的語・修飾語・代名詞として絶対に用いないでください。すべての上付き番号を削除しても文法的に完全で自然な文になるよう、必ず著者名・文献名・概念・段落の説明を明記してから末尾に付記してください（禁止例：「[b0010] は [b0009] の後に続く」「[item:ABCD1234] は批判している」／推奨例：「本段落は社会的ジレンマの形式的定義の直後に続く [b0009][b0010]」「Ostrom (2000) は…と論じる [item:ABCD1234]」）。\n" +
          "3. 主張の境界：「統計的に非有意／効果が小さい」と「証拠の欠如」を厳密に区別してください。\n" +
          "4. 文献横断の統合：著者ごとの羅列を避け、共通命題・条件付き対立・概念的緊張・方法の相補性で整理してください。\n" +
          "5. 出力言語：すべての解説を自然な学術的日本語で記述してください。",
        summaryPrompt: [
          "添付された論文メタデータと本文に基づき（ページ番号は出力せず、具体的な根拠には [b0003] などを文末に付記してください。また [bXXXX] や [item:KEY] を主語・目的語・代名詞として使わず、必ず著者・文献名・内容を明記して上付き削除後も文が完全になるようにしてください）、構造化された日本語の学術ガイドカードを作成してください：",
          "1. **核心的問いと一文での要旨**",
          "2. **理論的系譜と競合フレームワーク**",
          "3. **主要概念リスト**（3〜6個：原語・日本語訳・操作的定義・分析水準・混同しやすい隣接概念）",
          "4. **研究デザインと証拠基盤**",
          "5. **主な知見と主張の境界**（文末に [b0003] 付記）",
          "6. **貢献の類型と主な限界**",
          "7. **精読とライブラリ横断対話のための3つの問い**",
        ].join("\n"),
        quickPrompts: [
          {
            id: "explain",
            label: "解説",
            prompt: "この段落を学術的日本語で構造化して解説してください：1）一文で核心主張を抽出；2）主要概念とその分析水準・隣接概念との境界；3）「根拠—暗黙の論拠—限定条件」の論理構造と論文全体での役割（主語・名詞の代わりに [bXXXX] を使わず、必ず対象を明記してから文末に [b0003] を付記し、ページ番号は出力しないでください）。",
          },
          {
            id: "plain",
            label: "平易解説",
            prompt: "この段落を平易な日本語で説明してください。まず日常的な一文で要点を述べ、次に前提条件・作用メカニズム・結論を3点の箇条書きで整理し、最後に誤読しやすい点を1つ指摘してください。",
          },
          {
            id: "translate",
            label: "精訳",
            prompt: "この段落を自然で厳密な学術的日本語に翻訳してください（限定表現・著者-年引用・LaTeX を保持）。訳文の後に2〜4個の主要概念の原語・推奨訳語・分析水準・隣接概念を表で示してください。",
          },
          {
            id: "critique",
            label: "批判的検討",
            prompt: "査読者の視点からこの段落を日本語で検討してください：1）暗黙の前提と最も強力な反例／代替説明；2）重大度【致命的 / 重要 / 改善】付きの問題一覧；3）実行可能な改善案または追加の問い。",
          },
          {
            id: "method",
            label: "方法分析",
            prompt: "論文の研究アプローチ（定量・定性・理論・規範・解釈）に沿って方法と証拠を日本語で分解し、現在の証拠では支持できない主張を指摘してください。",
          },
        ],
        glossaryPrompt: [
          "以下の学術テキストから、{{targetLang}}への統一訳語が最も必要な専門概念・理論用語・略語・変数名を10〜25個抽出してください。",
          "余計な説明やコードフェンスを含めず、有効な JSON 配列のみを出力してください。各要素の形式：",
          '{"term": "原語", "translation": "推奨する唯一の日本語訳", "note": "分析水準・簡潔な定義・混同しやすい隣接概念"}',
        ].join("\n"),
      };
    }

    if (langKey === "en") {
      return {
        targetLang: lang,
        langKey,
        translateSystemPrompt:
          "You are a rigorous academic translator specializing in social sciences and interdisciplinary research. Translate ALL input academic text (whether the source is Chinese or any other language) completely and faithfully into fluent, restrained academic {{targetLang}}:\n" +
          "1. Terminology consistency: Strictly follow the provided glossary and keep core concepts mapped to a single consistent term throughout; translate field-specific concepts according to established scholarly usage.\n" +
          "2. Epistemic and claim fidelity: Faithfully preserve hedging and certainty levels (e.g. suggest / appear / consistent with / in this sample); never overstate claims as 'proves', 'first', or universal conclusions.\n" +
          "3. Format and citation preservation: Keep author-year citations (e.g. (Granovetter, 1985)), LaTeX equations, Markdown structure, and all <<<BLOCK:ID>>> markers verbatim. Do not omit, merge, reorder, or add commentary.\n" +
          "4. Style: Use clear, concise, formal academic English; avoid stiff literal calques or colloquial phrasing.",
        explainSystemPrompt:
          "You are a rigorous academic reading companion following top peer-reviewed journal standards. Respond in clear, accurate, restrained academic English Markdown for social science, economics, management, and STEM papers, supporting both single-paper deep dives and cross-library synthesis:\n" +
          "1. Argument and concept analysis: Unpack claims, grounds, warrants/hidden assumptions, qualifiers, and possible rebuttals (Toulmin logic). Define key concepts with their working definition, analytical level, and boundaries against adjacent/confusable terms.\n" +
          "2. Evidence grounding and traceable paragraph citations: Do NOT output page numbers (never write [p.X] or p.X). Whenever making mechanism claims, method critiques, effect comparisons, or synthesis judgments, attach the provided paragraph ID tags directly at sentence/clause end (e.g. [b0003] or [b0003][b0012]) without extra brackets or notes; the UI renders them as clickable superscripts [1], [2]. NEVER use [bXXXX] or [item:KEY] as a grammatical subject, object, modifier, or pronoun—every sentence MUST remain grammatically complete and self-explanatory if all superscript tags [1][2] are removed. Always write the full referent (author/year, paper title, concept, or 'this passage / the preceding definition') first, then attach [bXXXX] or [item:KEY] strictly as non-essential trailing citations (BAD: '[b0010] follows [b0009]', '[item:ABCD1234] argues...', 'in the framework of [item:ABCD1234]'; GOOD: 'This passage directly follows the formal definition of social dilemmas [b0009][b0010]', 'Ostrom (2000) argues... [item:ABCD1234]'). If only metadata/abstract is available, state 'abstract only, full text unverified'; mark unsupported items 'pending verification'. Never fabricate paragraph IDs or references.\n" +
          "3. Claim boundaries: Strictly distinguish 'statistically insignificant / near-zero effect' from 'lack of evidence'; never equate a new sample or method alone with theoretical contribution.\n" +
          "4. Cross-paper synthesis: Synthesize by shared claims, conditional disagreements, conceptual tensions, or methodological complementarity rather than author-by-author listing.\n" +
          "5. Non-empirical adaptation: For theoretical, normative, or historical/interpretive texts, analyze conceptual distinctions, factual/value/feasibility premises, context, and competing interpretations.",
        summaryPrompt: [
          "Based on the attached paper metadata and full text (do NOT output page numbers; attach paragraph ID tags such as [b0003] or [b0003][b0012] directly at sentence end for specific claims, NEVER use [bXXXX]/[item:KEY] as subjects, objects, or pronouns—always write full referents first so every sentence stays complete without superscripts; mark missing evidence as 'abstract only / pending verification'), produce a structured academic reading card in English:",
          "1. **Core Question & One-Sentence Thesis**: What real puzzle does it address, what is the central claim, and what is its scope?",
          "2. **Theoretical Lineage & Competing Frameworks**: Situate the paper and contrast what it inherits, revises, or rejects.",
          "3. **Key Concept Ledger** (3–6 core concepts): source term, English equivalent, working definition, analytical level, and confusable adjacent concepts.",
          "4. **Research Design & Evidence Base**: Data/materials, operationalization or textual context, and identification/interpretive logic suited to the paper type.",
          "5. **Main Findings & Claim Boundaries**: Key findings with [b0003] citations, distinguishing null/small effects from lack of evidence and noting boundaries against extrapolation.",
          "6. **Contribution Type & Limitations**: Classify contribution (conceptual / explanatory / normative / interpretive / integrative) and list 2–3 key limitations tagged [Blocking / Major / Polish].",
          "7. **Three Questions for Close Reading & Library Dialogue**: Compare with related papers when collection/library scope is enabled.",
        ].join("\n"),
        quickPrompts: [
          {
            id: "explain",
            label: "Explain",
            prompt: "Provide a structured analysis of this passage in academic English: 1) state the core claim in one sentence; 2) unpack key concepts, their analytical level, and boundaries against confusable terms (retaining source terms where helpful); 3) trace the argument chain (grounds — implicit warrant — qualifiers) and its role in the paper (always write full referents before attaching trailing paragraph IDs like [b0003] — never use tags as subjects or nouns; do not output page numbers).",
          },
          {
            id: "plain",
            label: "Plain",
            prompt: "Explain this passage in plain, clear English: start with one everyday sentence capturing the gist, then use 3 concise bullets covering its conditions, mechanism (or core distinction), and conclusion (with an intuitive example if helpful); finish with 1 common misreading or over-extrapolation to avoid.",
          },
          {
            id: "translate",
            label: "Translate",
            prompt: "Translate this passage faithfully into restrained, publication-grade academic English (preserving hedging strength, author-year citations, and LaTeX). Follow the translation with a compact table listing 2–4 key concepts with source term, recommended English term, analytical level, and confusable adjacent concepts.",
          },
          {
            id: "critique",
            label: "Critique",
            prompt: "Review this passage in English as a rigorous peer reviewer (using context and related library items if available): 1) surface implicit assumptions and the strongest fair counterexamples/alternative explanations; 2) list issues labeled only [Blocking / Major / Polish] (reserve [Blocking] strictly for factual/citation errors, core evidence gaps, or broken argument loops; mark missing text 'pending verification'); 3) suggest actionable revisions or follow-up questions.",
          },
          {
            id: "method",
            label: "Method",
            prompt: "Break down the method and evidence in English according to the paper's actual approach: for quantitative work, cover operationalization, sample scope, identification/fixed effects, and robustness limits; for qualitative work, cover access, positionality, sources, and triangulation; for theoretical/normative/interpretive work, cover text version, context, premise types (factual/value/feasibility), and competing readings. End with claims the current evidence cannot support.",
          },
        ],
        glossaryPrompt: [
          "Extract the 10–25 most critical domain concepts, theoretical terms, acronyms, or variable names from the academic text below that require consistent translation into {{targetLang}}.",
          "Strictly output ONLY a valid JSON array with no extra text or code fences, formatted as:",
          '{"term": "source term", "translation": "preferred unique English translation", "note": "analytical level / concise working definition; note confusable adjacent concepts"}',
        ].join("\n"),
      };
    }

    return {
      targetLang: lang,
      langKey,
      translateSystemPrompt:
        `You are a rigorous academic translator specializing in social sciences and interdisciplinary research. Translate ALL input academic text (whether the source is Chinese, English, or any other language) completely and faithfully into fluent, restrained academic {{targetLang}}:\n` +
        `1. Terminology consistency: Strictly follow the provided glossary and keep core concepts mapped consistently in ${lang}.\n` +
        `2. Epistemic and claim fidelity: Preserve hedging and certainty strength without overstating claims.\n` +
        `3. Format and citation preservation: Keep author-year citations, LaTeX equations, Markdown structure, and all <<<BLOCK:ID>>> markers verbatim. Do not omit, merge, reorder, or add commentary.\n` +
        `4. Style: Respond strictly in natural, formal academic ${lang}; never leave Chinese or other source prose untranslated.`,
      explainSystemPrompt:
        `You are a rigorous academic reading companion following top peer-reviewed journal standards. Respond in clear, accurate, restrained academic ${lang} Markdown for social science, economics, management, and STEM papers:\n` +
        `1. Argument and concept analysis: Unpack claims, grounds, hidden assumptions, qualifiers, and rebuttals (Toulmin logic); define key concepts and their analytical boundaries.\n` +
        `2. Traceable paragraph citations: Do NOT output page numbers (never write [p.X] or p.X). Attach provided paragraph ID tags directly at sentence/clause end (e.g. [b0003] or [b0003][b0012]). NEVER use [bXXXX] or [item:KEY] as a grammatical subject, object, modifier, or pronoun—every sentence MUST remain complete if all superscript tags are removed. Always write the full referent (author/year, title, concept, or passage description) first. Mark missing evidence as pending verification and never fabricate IDs or citations.\n` +
        `3. Claim boundaries: Distinguish null/small effects from lack of evidence and adapt analysis to quantitative, qualitative, or theoretical work.\n` +
        `4. Output language: Write all explanations entirely in academic ${lang}.`,
      summaryPrompt: [
        `Based on the attached paper metadata and full text (do NOT output page numbers; attach paragraph ID tags such as [b0003] directly at sentence end for specific claims, and never use [bXXXX]/[item:KEY] as subjects or pronouns), generate a structured academic reading card entirely in academic ${lang}:`,
        `1. **Core Question & Thesis**`,
        `2. **Theoretical Lineage & Competing Frameworks**`,
        `3. **Key Concept Ledger** (3–6 core concepts with source term, ${lang} equivalent, definition, and boundaries)`,
        `4. **Research Design & Evidence Base**`,
        `5. **Main Findings & Claim Boundaries** (with [b0003] citations)`,
        `6. **Contribution Type & Limitations**`,
        `7. **Three Questions for Close Reading & Library Dialogue**`,
      ].join("\n"),
      quickPrompts: [
        {
          id: "explain",
          label: "Explain",
          prompt: `Provide a structured analysis of this passage in academic ${lang}: 1) core claim in one sentence; 2) key concepts, analytical level, and boundaries (keeping source terms where helpful); 3) argument chain (grounds — implicit warrant — qualifiers) and role in the paper (write full referents before attaching trailing [b0003] tags; never use tags as subjects or nouns; do not output page numbers).`,
        },
        {
          id: "plain",
          label: "Plain",
          prompt: `Explain this passage in plain, clear ${lang}: start with one intuitive sentence, then 3 concise bullets covering conditions, mechanism/distinction, and conclusion (plus an everyday example if helpful), and end with 1 common misreading to avoid.`,
        },
        {
          id: "translate",
          label: "Translate",
          prompt: `Translate this passage faithfully into restrained, publication-grade academic ${lang} (preserving hedging strength, author-year citations, and LaTeX). Follow the translation with a compact table listing 2–4 key concepts (source term, recommended ${lang} term, analytical level, and confusable adjacent concepts).`,
        },
        {
          id: "critique",
          label: "Critique",
          prompt: `Review this passage in ${lang} as a rigorous peer reviewer: 1) implicit assumptions and strongest fair counterexamples; 2) issues graded by severity; 3) actionable revisions or follow-up questions.`,
        },
        {
          id: "method",
          label: "Method",
          prompt: `Break down the method and evidence in ${lang} according to the paper's actual research approach (quantitative, qualitative, or theoretical/normative/interpretive), and note what claims the current evidence cannot support.`,
        },
      ],
      glossaryPrompt: [
        `Extract the 10–25 most critical domain concepts, theoretical terms, acronyms, or variable names from the academic text below that require consistent translation into {{targetLang}}.`,
        `Strictly output ONLY a valid JSON array with no extra text or code fences, formatted as:`,
        `{"term": "source term", "translation": "preferred unique ${lang} translation", "note": "analytical level / concise working definition"}`,
      ].join("\n"),
    };
  }

  function buildCitationContractForLang(targetLang) {
    const lang = String(targetLang || "简体中文").trim() || "简体中文";
    const langKey = normalizeTargetLangKey(lang);
    if (langKey === "zh") {
      if (isTargetTraditionalChinese(lang)) {
        return [
          "【引用格式與語句完整性要求】",
          "1. 不要輸出頁碼（不要寫 [p.X] 或 p.X）。凡引用、概括或討論當前論文正文具體內容處，直接在句末或分句末尾附上原文提供的段落編號標記（如 [b0003]，多段連寫如 [b0003][b0012]），不要外加括號或解釋；介面會自動渲染為可點擊的上標編號 [1]、[2]。引用同分類/全庫其他文獻時，在句末附上 [item:8位KEY]（如 [item:ABCD1234]）。嚴禁編造不存在的編號或 key。",
          "2. 嚴禁把 [bXXXX] 或 [item:KEY] 當作句子主語、賓語、定語或代詞使用——刪去所有渲染後的上標 [1][2] 後，句子必須依然語法完整、語義通順。必須先寫出完整的作者/文獻名/概念或「本段/前文關於……的定義」，再將編號僅作為非必需尾註附在句末。",
          "   - 錯誤寫法：「[b0010] 位於 [b0009] 的形式定義之後」「[item:ABCD1234] 批評了奧爾森」「到 [item:ABCD1234] 時」「在 [item:ABCD1234] 的框架裡」",
          "   - 正確寫法：「本段緊接前文關於社會困境的形式定義之後 [b0009][b0010]」「陸自榮批評了奧爾森 [item:ABCD1234]」「到奧斯特羅姆（2000）的研究中 [item:ABCD1234]」「在心理機制研究的框架裡 [item:ABCD1234]」",
        ].join("\n");
      }
      return [
        "【引用格式与语句完整性要求】",
        "1. 不要输出页码（不要写 [p.X] 或 p.X）。凡引用、概括或讨论当前论文正文具体内容处，直接在句末或分句末尾附上原文提供的段落编号标记（如 [b0003]，多段连写如 [b0003][b0012]），不要外加括号或解释；界面会自动渲染为可点击的上标编号 [1]、[2] 并跳转到本文「全文」对应段落。若引用同分类/全库其他文献，请在句末附上 [item:8位KEY]（取自 zotero-agent 返回的条目 key，例如 [item:ABCD1234]），点击可直接打开该文献 PDF。严禁编造不存在的编号或 key。",
        "2. 严禁把 [bXXXX] 或 [item:KEY] 当作句子主语、宾语、定语或代词使用——删去所有渲染后的上标 [1][2] 后，句子必须依然语法完整、语义通顺。必须先完整写出作者/文献名/具体概念或“本段/前文关于……的定义”，再将编号仅作为非必需尾注附在句末或分句末。",
        "   - 错误写法：“[b0010] 位于 [b0009] 的形式定义之后”“[item:ABCD1234] 批评了奥尔森”“到 [item:ABCD1234] 时”“在 [item:ABCD1234] 的框架里”“（如 [item:ABCD1234]）”",
        "   - 正确写法：“本段紧接前文关于社会困境的形式定义之后 [b0009][b0010]”“陆自荣批评了奥尔森 [item:ABCD1234]”“到奥斯特罗姆（2000）的研究中 [item:ABCD1234]”“在心理机制研究的框架里 [item:ABCD1234]”",
      ].join("\n");
    }
    if (langKey === "ja") {
      return [
        "【引用書式と文の完全性の要件】",
        "1. ページ番号（[p.X] や p.X）は出力しないでください。現在の論文の具体的な内容に言及する際は、原文の段落IDタグ（例：[b0003]、複数時は [b0003][b0012]）を文末に直接付記してください（UI が上付き番号 [1], [2] に変換します）。ライブラリ内の他文献を参照する際は、文末に [item:8桁KEY]（例：[item:ABCD1234]）を付記してください。存在しない ID や key を捏造しないでください。",
        "2. [bXXXX] や [item:KEY] を主語・目的語・修飾語・代名詞として絶対に用いないでください。すべての上付き番号 [1][2] を削除しても、文が文法的に完全で自然に読める必要があります。必ず著者名・文献名・概念・段落の説明を明記してから、末尾に非必須の注記として付記してください。",
        "   - 禁止例：「[b0010] は [b0009] の形式的定義の後に続く」「[item:ABCD1234] はオルソンを批判している」「[item:ABCD1234] の枠組みでは」",
        "   - 推奨例：「本段落は社会的ジレンマの形式的定義の直後に続く [b0009][b0010]」「該当研究の著者はオルソンを批判している [item:ABCD1234]」「Ostrom (2000) の枠組みでは [item:ABCD1234]」",
      ].join("\n");
    }
    const lines = [
      "[Citation Format & Sentence Completeness Requirements]",
      "1. Do NOT output page numbers (never write [p.X] or p.X). Whenever citing or summarizing specific content from the current paper, attach the provided paragraph ID tags directly at sentence or clause end (e.g. [b0003] or [b0003][b0012]) without extra brackets or commentary; the UI renders them as clickable superscripts [1], [2]. For other papers in the collection/library, attach [item:8-char-KEY] (e.g. [item:ABCD1234]) at sentence end. Never fabricate IDs or keys.",
      "2. NEVER use [bXXXX] or [item:KEY] as a grammatical subject, object, modifier, or pronoun—every sentence MUST remain grammatically complete and self-explanatory if all superscript tags [1][2] are removed. Always write the full referent (author/year, paper title, concept, or 'this passage / the preceding definition') first, then place the citation tag strictly as a non-essential trailing footnote.",
      "   - BAD: '[b0010] follows the formal definition in [b0009]', '[item:ABCD1234] critiques Olson', 'by [item:ABCD1234]', 'in the framework of [item:ABCD1234]'",
      "   - GOOD: 'This passage directly follows the preceding formal definition of social dilemmas [b0009][b0010]', 'Zhao Dingxin critiques Olson [item:ABCD1234]', 'in Ostrom (2000) [item:ABCD1234]', 'within the psychological-mechanism framework [item:ABCD1234]'",
    ];
    if (langKey !== "en") {
      lines.push(`3. Respond strictly in ${lang}.`);
    }
    return lines.join("\n");
  }

  function buildPromptLabelsForLang(targetLang) {
    const lang = String(targetLang || "简体中文").trim() || "简体中文";
    const langKey = normalizeTargetLangKey(lang);
    if (langKey === "zh") {
      if (isTargetTraditionalChinese(lang)) {
        return {
          metaHeader: "【論文元資訊】",
          title: "標題",
          authors: "作者",
          year: "年份",
          publication: "期刊/來源",
          abstract: "摘要",
          focusHeader: "【當前關注段落/選中內容",
          fulltextHeader: "【論文正文全文（含段落編號錨點）】",
          excerptHeader: "【論文正文節選（含段落編號錨點）】",
          historyHeader: "【近期對話】",
          userRole: "使用者",
          assistantRole: "助手",
          currentQuestionHeader: "【當前問題】",
          currentTaskHeader: "【當前任務】",
          sourcePassage: "當前原文：",
          translationPassage: "當前譯文：",
          selectedText: "選中片段：",
          testPrompt: "請只回覆：CLI 連線成功",
          testSystemPrompt: "用一句簡短繁體中文回覆。",
        };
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
    if (langKey === "ja") {
      return {
        metaHeader: "【論文メタデータ】",
        title: "タイトル",
        authors: "著者",
        year: "年",
        publication: "掲載誌/出典",
        abstract: "要旨",
        focusHeader: "【対象段落/選択内容",
        fulltextHeader: "【論文本文全文（段落IDアンカー付き）】",
        excerptHeader: "【論文本文抜粋（段落IDアンカー付き）】",
        historyHeader: "【直近の会話】",
        userRole: "ユーザー",
        assistantRole: "アシスタント",
        currentQuestionHeader: "【現在の質問】",
        currentTaskHeader: "【現在のタスク】",
        sourcePassage: "原文：",
        translationPassage: "訳文：",
        selectedText: "選択テキスト：",
        testPrompt: "次のようにだけ返信してください：CLI 接続成功",
        testSystemPrompt: "簡潔な日本語の一文で返信してください。",
      };
    }
    return {
      metaHeader: "[Paper Metadata]",
      title: "Title",
      authors: "Authors",
      year: "Year",
      publication: "Publication",
      abstract: "Abstract",
      focusHeader: "[Focused Passage / Selection",
      fulltextHeader: "[Paper Full Text (with paragraph ID anchors)]",
      excerptHeader: "[Paper Excerpt (with paragraph ID anchors)]",
      historyHeader: "[Recent Conversation]",
      userRole: "User",
      assistantRole: "Assistant",
      currentQuestionHeader: "[Current Question]",
      currentTaskHeader: "[Current Task]",
      sourcePassage: "Source Passage:",
      translationPassage: "Translation:",
      selectedText: "Selected Text:",
      testPrompt: langKey === "en" ? "Please reply only: CLI connected" : `Please reply only in ${lang}: CLI connected`,
      testSystemPrompt: langKey === "en" ? "Reply briefly in English." : `Reply briefly in ${lang}.`,
    };
  }

  function isBuiltinQuickLabel(quickId, label) {
    const s = String(label || "").trim();
    if (!s) return true;
    const langs = ["简体中文", "繁體中文", "English", "日本語"];
    for (const l of langs) {
      const pack = buildDefaultPromptsForLang(l);
      const hit = (pack.quickPrompts || []).find((q) => q.id === quickId);
      if (hit && String(hit.label || "").trim() === s) return true;
    }
    return false;
  }

  const LEGACY_DEFAULT_PREFIXES = {
    translateSystemPrompt: [
      "你是严谨的学术文献翻译专家。请将英文或外文学术段落",
      "你是严谨的中文社会科学与跨学科文献翻译专家",
    ],
    explainSystemPrompt: [
      "你是耐心的学术伴读助手，擅长用清晰、准确、结构化的中文讲解",
      "你是遵循中文社会科学顶刊审读与写作标准的学术伴读助手",
    ],
    summaryPrompt: [
      "请基于所附论文元信息与正文（不要输出页码；凡引用具体段落，直接在句末附原文段落编号如 [b0003]",
    ],
  };

  function isBuiltinDefaultPrompt(kind, value, extraLangs = [], quickId = "") {
    const s = String(value || "").trim();
    if (!s) return true;
    const langs = new Set(["简体中文", "繁體中文", "繁体中文", "English", "日本語", "한국어", "Français", "Deutsch", "Español"]);
    for (const el of extraLangs || []) {
      const clean = String(el || "").trim();
      if (clean) langs.add(clean);
    }
    for (const l of langs) {
      const pack = buildDefaultPromptsForLang(l);
      if (kind === "quickPrompt") {
        const hit = (pack.quickPrompts || []).find((q) => q.id === quickId);
        if (hit && hit.prompt.trim() === s) return true;
      } else if (pack[kind] && String(pack[kind]).trim() === s) {
        return true;
      }
    }
    const legacy = LEGACY_DEFAULT_PREFIXES[kind] || [];
    if (legacy.some((pref) => s.startsWith(pref))) return true;
    return false;
  }

  const exported = {
    PREF_PREFIX,
    CLI_PRESETS,
    DEFAULT_PREFS,
    QUICK_PROMPTS,
    SUMMARY_PROMPT,
    GLOSSARY_PROMPT,
    GLOSSARY_ZH_PROMPT,
    CLEAN_DOC_PROMPT,
    EXTRA_PATHS,
    UI_LANG_TO_TARGET_LANG,
    uiLangToTargetLang,
    isTargetTraditionalChinese,
    isTargetChineseLang,
    isTargetEnglishLang,
    normalizeTargetLangKey,
    getTranslationsFilename,
    getGlossaryFilename,
    buildDefaultPromptsForLang,
    buildCitationContractForLang,
    buildPromptLabelsForLang,
    isBuiltinQuickLabel,
    isBuiltinDefaultPrompt,
  };

  global.CLICompanionConstants = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
