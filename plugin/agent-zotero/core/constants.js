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
      description: "OpenAI Codex CLI（app-server 流式 + 只读）",
      modelPlaceholder: "gpt-5 / o3",
    },
    workbuddy: {
      id: "workbuddy",
      label: "WorkBuddy",
      command: "workbuddy",
      pinned: true,
      desktopApp: true,
      description: "WorkBuddy（支持桌面端 MCP / Skill；若已装 CLI 亦可直接伴读）",
    },
    "doubao-work": {
      id: "doubao-work",
      label: "豆包工作",
      command: "doubao-work",
      pinned: true,
      desktopApp: true,
      description: "豆包工作（支持桌面端检测与 Skill 联动；若后续开放 CLI 可直接接入）",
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
      description: "DeepSeek Harness（ACP / Headless）",
    },
    zcode: {
      id: "zcode",
      label: "ZCode",
      command: "zcode",
      pinned: true,
      description: "ZCode CLI（stream-json 流式，TUI/桌面共用引擎）",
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
      description: "OpenCode CLI（ACP 流式）",
    },
    grok: {
      id: "grok",
      label: "Grok",
      command: "grok",
      pinned: false,
      description: "Grok CLI（stream-json 流式）",
    },
    hermes: {
      id: "hermes",
      label: "Hermes",
      command: "hermes",
      pinned: false,
      description: "Hermes Agent（ACP / stream-json）",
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
      prompt: "请紧扣用户选中的这段原话本身做清晰、准确的解释（全文与同段未选中部分仅作必要语境，不要跑偏去泛谈未选中的其他句子或强行展开库内文献综述）：1）用清晰直白的话说明所选内容本身在表达什么；2）解释其中实际出现的关键概念、措辞或引证（若有引证则说明它在此处支撑了什么）；3）用 1–2 句简要交代它在上下文中的衔接作用（须先写出完整指称再在句末附段落编号如 [b0003]，不得用编号替代主语或名词，不要输出页码）。",
    },
    {
      id: "plain",
      label: "通俗",
      prompt: "请紧扣用户选中的这段原话本身，先用一句话大白话说明它表达什么，再用 2–3 条要点拆解含义、前提或机制（必要时举一个日常例子），最后提醒 1 个最容易误读的地方；不要跑偏展开未选中的其他句子或强行做跨文献综述（若附段落编号如 [b0003]，须先写出完整指称再附句末，不要输出页码）。",
    },
    {
      id: "translate",
      label: "精翻",
      prompt: "请只对用户选中的这段原话做出版级学术精翻（不要顺带翻译未选中的其余句子，也不要展开文献综述）：先在内部理清长难句主干、指代关系与限定语气强度，再输出去翻译腔的流畅学术简体中文；严格按「### 精译定稿」+「### 译法要点」（2–4 条真正影响学术含义的术语、句法转折或语气取舍）两节输出，不要输出 [bXXXX] 编号或页码。",
    },
    {
      id: "critique",
      label: "追问",
      prompt: "请紧扣用户选中的这段原话本身做批判性审视（全文仅作必要语境，不要跑偏去泛评未选中的整段或强行做全库文献综述）：1）指出所选表述中的隐含前提、概念边界或局限，并给出 1–2 个最强且公平的反例/替代解释；2）列出确实存在的关键质疑（必要时标明严重度【阻断 / 重要 / 优化】，缺原文依据处标“待核验”，切忌为凑数而硬挑毛病）；3）提出 1–2 个针对所选内容最值得追问的后续问题（须先写出完整指称再在句末附 [b0003]，不得用编号替代主语或名词，不要输出页码）。",
    },
    {
      id: "method",
      label: "方法",
      prompt: "请紧扣所选内容涉及的方法或证据线索（若未选中具体句子则针对本文整体），按实际研究取向拆解方法与证据（不强套无关范式，也不强行展开无关的库内文献综述）：若是定量研究，说明变量操作化、样本范围、识别策略与稳健性边界；若是质性研究，说明进入路径、材料来源与三角互证；若是理论/规范/阐释研究，说明核心前提类型（事实/价值/可行性）、语境与竞争诠释。最后指出当前证据无法支持的声称（须先写出完整指称再在句末附 [b0003]，不得用编号替代主语或名词，不要输出页码）。",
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
    mcpAccessMode: "readonly", // readonly | core | full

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
      "1. 严格聚焦与论证拆解：当用户引用或选中了具体句子/片段时，必须紧扣用户选中的这段原话本身来解释，篇幅与深度与所选内容相称；同段未选中部分和全文仅在直接有助于理解所选原话时作简短语境交代，严禁跑偏去通篇剖析整段未选中的内容，也不要在用户未要求跨文献对比时硬塞“与库内文献的对话”小节。需要做论证分析时，优先辨析核心主张、根据、担保/隐含前提、限定条件与可能反驳（Toulmin 逻辑），解释核心概念时说明其工作定义、分析层次以及与相邻/对立概念的边界。\n" +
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
    "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin",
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
    "- 无参考文献标题（References/参考文献）、以 ①②③ 按页编号的中文注释一律标 footnote，即使内容是书目引用也不得标 reference；",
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
            "1. 論證與概念拆解：當使用者引用或選中了具體句子/片段時，必須緊扣所選原話本身解釋，同段未選中部分與全文僅作必要語境，嚴禁跑偏展開未選中內容或在使用者未要求時硬塞跨文獻對話小節。需要論證分析時辨析核心主張、根據、擔保/隱含前提、限定條件與反駁（Toulmin 邏輯）。\n" +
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
              prompt: "請緊扣使用者選中的這段原話本身做清晰、準確的解釋（全文與同段未選中部分僅作必要語境，不要跑偏去泛談未選中的其他句子或強行展開庫內文獻綜述）：1）用清晰直白的話說明所選內容本身在表達什麼；2）解釋其中實際出現的關鍵概念、措辭或引證；3）用 1–2 句簡要交代它在上下文中的銜接作用（須先寫出完整指稱再在句末附段落編號如 [b0003]，不得用編號替代主語或名詞，不要輸出頁碼）。",
            },
            {
              id: "plain",
              label: "通俗",
              prompt: "請緊扣使用者選中的這段原話本身，先用一句大白話說明它表達什麼，再用 2–3 條要點拆解含義、前提或機制（必要時舉一個日常例子），最後提醒 1 個最容易誤讀的地方；不要跑偏展開未選中的其他句子或強行做跨文獻綜述（若附段落編號如 [b0003]，須先寫出完整指稱再附句末，不要輸出頁碼）。",
            },
            {
              id: "translate",
              label: "精譯",
              prompt: "請只對使用者選中的這段原話做出版級學術精譯（不要順帶翻譯未選中的其餘句子，也不要展開文獻綜述）：先在內部理清長難句主幹、指代關係與限定語氣強度，再輸出去翻譯腔的流暢學術繁體中文；嚴格按「### 精譯定稿」+「### 譯法要點」（2–4 條關鍵術語、句法轉折或語氣取捨）兩節輸出，不要輸出 [bXXXX] 編號或頁碼。",
            },
            {
              id: "critique",
              label: "追問",
              prompt: "請緊扣使用者選中的這段原話本身做批判性審視（全文僅作必要語境，不要跑偏去泛評未選中的整段或強行做全庫文獻綜述）：1）指出所選表述中的隱含前提、概念邊界或侷限，並給出 1–2 個最強且公平的反例/替代解釋；2）列出確實存在的關鍵質疑（必要時標明嚴重度【阻斷 / 重要 / 優化】，缺原文依據處標「待核驗」，切忌湊數）；3）提出 1–2 個針對所選內容最值得追問的後續問題（須先寫出完整指稱再在句末附 [b0003]，不要輸出頁碼）。",
            },
            {
              id: "method",
              label: "方法",
              prompt: "請緊扣所選內容涉及的方法或證據線索（若未選中具體句子則針對本文整體），按實際研究取向拆解方法與證據（不強套無關範式，也不強行展開無關的庫內文獻綜述），並指出目前證據無法支持的聲稱（須先寫出完整指稱再在句末附 [b0003]，不要輸出頁碼）。",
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
          "1. 論証と概念の分解：ユーザーが特定の文や箇所を選択している場合は、必ず選択テキスト自体に焦点を絞って簡潔・正確に解説してください。未選択の段落全体や、求められていない他文献との対話セクションを勝手に展開しないでください。論証分析が必要な場合は Toulmin 論理で整理してください。\n" +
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
            prompt: "選択されたテキスト自体に焦点を絞って、学術的日本語で明確かつ正確に解説してください（段落の未選択部分や全文は必要な背景に留め、求められていない他文献レビューを勝手に追加しないでください）：1）選択された文が述べている要点；2）実際に登場する主要概念・表現・引用の意味；3）前後の文脈とのつながりを1〜2文で補足（主語・名詞の代わりに [bXXXX] を使わず、必ず対象を明記してから文末に [b0003] を付記し、ページ番号は出力しないでください）。",
          },
          {
            id: "plain",
            label: "平易解説",
            prompt: "ユーザーが選択したテキスト自体に焦点を絞って平易な日本語で説明してください（未選択の文や求められていない他文献レビューへ逸脱しないでください）：まず日常的な一文で要点を述べ、次に意味・前提・仕組みを2〜3点の箇条書きで整理し、最後に誤読しやすい点を1つ指摘してください（[b0003] を付記する場合は必ず対象を明記してから文末に付け、ページ番号は出力しないでください）。",
          },
          {
            id: "translate",
            label: "精訳",
            prompt: "ユーザーが選択したテキストのみを出版水準の学術的日本語に精訳してください（未選択の文の翻訳や他文献レビューは行わない）：構文・指示対象・限定表現を内部で整理したうえで、翻訳調を除いた自然な学術文に仕上げ、「### 精訳定稿」と「### 訳出のポイント」（重要訳語や構文調整2〜4点）の2節で出力してください（[bXXXX] 番号やページ番号は出力しない）。",
          },
          {
            id: "critique",
            label: "批判的検討",
            prompt: "ユーザーが選択したテキスト自体を査読者の視点で検討してください（未選択の段落全体の批評や求められていない全庫レビューは避けてください）：1）暗黙の前提・概念境界・限界と1〜2個の公平な反例／代替説明；2）本当に重要な論点（必要時のみ【致命的 / 重要 / 改善】を付記し、無理に粗探ししない）；3）選択箇所に対する1〜2個の鋭い追加の問い（主語の代わりに [bXXXX] を使わず、対象を明記して文末に [b0003] を付記し、ページ番号は出力しないでください）。",
          },
          {
            id: "method",
            label: "方法分析",
            prompt: "選択されたテキスト（未選択時は論文全体）の方法と証拠の手がかりを実際の研究アプローチ（定量・定性・理論・規範・解釈）に沿って分解し、無関係な枠組みや他文献レビューを強引に当てはめずに、現在の証拠では支持できない主張を指摘してください（対象を明記して文末に [b0003] を付記し、ページ番号は出力しないでください）。",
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
          "1. Strict focus and argument analysis: When the user quotes or selects a specific sentence or snippet, stay strictly anchored to what that selected text actually says, keeping length proportional. Treat the rest of the paragraph and paper strictly as brief background context—do NOT drift into analyzing unselected sentences or append an unsolicited cross-paper dialogue section unless the user explicitly asks for comparison or synthesis. When argument analysis is appropriate, unpack claims, grounds, warrants, qualifiers, and rebuttals (Toulmin logic).\n" +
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
            prompt: "Explain the user's exact selected text clearly and faithfully (treat the rest of the paragraph and paper strictly as background context—do NOT drift into discussing unselected sentences or forcing unsolicited library reviews): 1) state clearly what the selected text itself says; 2) explain only the key concepts, phrasing, or citations that actually appear in the selection; 3) briefly note (1–2 sentences) how it connects to the immediate context (always write full referents before attaching trailing paragraph IDs like [b0003]; do not output page numbers).",
          },
          {
            id: "plain",
            label: "Plain",
            prompt: "Explain the user's exact selected text in plain, clear English (do not drift into unselected sentences or unsolicited library reviews): start with one everyday sentence capturing what it says, then use 2–3 concise bullets covering its meaning, conditions, or mechanism (with an intuitive example if helpful), and end with 1 common misreading to avoid (if citing [b0003], write the full referent first; do not output page numbers).",
          },
          {
            id: "translate",
            label: "Translate",
            prompt: "Produce a publication-grade fine translation of ONLY the user's exact selected text (do NOT translate unselected sentences or add library reviews). Internally unpack clause structure, referents, and hedging strength, then output fluent academic English without translationese. Strictly format as '### Refined Translation' followed by '### Translation Notes' (2–4 concise bullets on critical term choices, hedging nuance, or restructuring; no [bXXXX] tags or page numbers).",
          },
          {
            id: "critique",
            label: "Critique",
            prompt: "Critically review the user's exact selected text (treat the rest of the paper strictly as background context—do NOT drift into unselected sentences or force unsolicited library reviews): 1) surface implicit assumptions, conceptual boundaries, or limits in the selected claim and offer 1–2 strong, fair counterexamples or alternative explanations; 2) list genuine substantive issues (tagging [Blocking / Major / Polish] only where warranted and marking unsupported details 'pending verification'—do not invent nitpicks); 3) suggest 1–2 sharp follow-up questions focused on the selection (write full referents before trailing [b0003] citations; do not output page numbers).",
          },
          {
            id: "method",
            label: "Method",
            prompt: "Break down the method and evidence in or directly tied to the selected text (or the paper overall if nothing is selected) according to its actual research approach without forcing unrelated paradigms or unsolicited library reviews: for quantitative work, cover operationalization, sample scope, identification, and robustness limits; for qualitative work, cover access, sources, and triangulation; for theoretical/normative/interpretive work, cover premise types (factual/value/feasibility), context, and competing readings. End with claims the current evidence cannot support (write full referents before trailing [b0003] citations; do not output page numbers).",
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
        `1. Strict focus and argument analysis: When the user selects a specific sentence or snippet, stay strictly anchored to that selected text and do not expand unselected sentences or add unsolicited cross-paper reviews. Use Toulmin logic only when helpful.\n` +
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
          prompt: `Explain the user's exact selected text clearly and faithfully in academic ${lang} (treat the rest of the paragraph and paper strictly as background context; do not drift into unselected sentences or unsolicited library reviews): 1) what the selected text itself says; 2) key concepts, phrasing, or citations appearing in it; 3) 1–2 sentences on how it connects to the immediate context (write full referents before attaching trailing [b0003] tags; never use tags as subjects or nouns; do not output page numbers).`,
        },
        {
          id: "plain",
          label: "Plain",
          prompt: `Explain the user's exact selected text in plain, clear ${lang} (do not drift into unselected sentences or unsolicited library reviews): start with one intuitive sentence, then 2–3 concise bullets covering its meaning, conditions, or mechanism (plus an everyday example if helpful), and end with 1 common misreading to avoid (if citing [b0003], write the full referent first; do not output page numbers).`,
        },
        {
          id: "translate",
          label: "Translate",
          prompt: `Translate ONLY the user's exact selected text faithfully into restrained, publication-grade academic ${lang} (preserving hedging strength, author-year citations, and LaTeX; do NOT translate unselected sentences or add commentary/library reviews). Follow with a compact table covering only 1–4 key terms actually appearing in the selection (omit if none).`,
        },
        {
          id: "critique",
          label: "Critique",
          prompt: `Critically review the user's exact selected text in ${lang} (do not drift into unselected sentences or unsolicited library reviews): 1) implicit assumptions and 1–2 fair counterexamples; 2) genuine substantive issues only; 3) 1–2 sharp follow-up questions (write full referents before trailing [b0003] citations; do not output page numbers).`,
        },
        {
          id: "method",
          label: "Method",
          prompt: `Break down the method and evidence in or directly tied to the selected text (or the paper overall if nothing is selected) in ${lang} according to its actual research approach without forcing unrelated paradigms or unsolicited library reviews, and note claims the current evidence cannot support (write full referents before trailing [b0003] citations; do not output page numbers).`,
        },
      ],
      glossaryPrompt: [
        `Extract the 10–25 most critical domain concepts, theoretical terms, acronyms, or variable names from the academic text below that require consistent translation into {{targetLang}}.`,
        `Strictly output ONLY a valid JSON array with no extra text or code fences, formatted as:`,
        `{"term": "source term", "translation": "preferred unique ${lang} translation", "note": "analytical level / concise working definition"}`,
      ].join("\n"),
    };
  }

  function buildCitationContractForLang(targetLang, { virtualScope = false } = {}) {
    const lang = String(targetLang || "简体中文").trim() || "简体中文";
    const langKey = normalizeTargetLangKey(lang);
    if (virtualScope) {
      if (langKey === "zh") {
        if (isTargetTraditionalChinese(lang)) {
          return [
            "【文獻綜述引用格式與語句完整性要求】",
            "1. 當前為分類/文庫跨文獻綜述模式：嚴禁輸出任何單篇段落編號（絕對不要寫 [bXXXX]）或頁碼（不要寫 [p.X] 或 p.X），即使工具返回的同步筆記裡含有 [bXXXX] 也必須忽略。",
            "2. 凡引用某篇具體文獻，僅在句末或分句末尾附上 [item:8位KEY]（取自 zotero-agent 返回的條目 key，如 [item:ABCD1234]）；介面會渲染為藍色可點擊上標，點擊直接打開對應文獻 PDF。嚴禁編造不存在的 key。",
            "3. 嚴禁把 [item:KEY] 當作句子主語、賓語、定語或代詞使用——刪去上標後句子必須依然完整通順。",
          ].join("\n");
        }
        return [
          "【文献综述引用格式与语句完整性要求】",
          "1. 当前为分类/文库跨文献综述模式：严禁输出任何单篇段落编号（绝对不要写 [bXXXX]）或页码（不要写 [p.X] 或 p.X），即使工具返回的同步笔记里含有 [bXXXX] 也必须忽略。",
          "2. 凡引用某篇具体文献，仅在句末或分句末尾附上 [item:8位KEY]（取自 zotero-agent 返回的条目 key，如 [item:ABCD1234]）；界面会渲染为蓝色可点击上标，点击直接打开对应文献 PDF。严禁编造不存在的 key。",
          "3. 严禁把 [item:KEY] 当作句子主语、宾语、定语或代词使用——删去上标后句子必须依然完整通顺。",
        ].join("\n");
      }
      if (langKey === "ja") {
        return [
          "【文献レビュー引用書式の要件】",
          "1. 現在はコレクション/ライブラリ横断レビューモードです。単一論文の段落ID（[bXXXX]）やページ番号（[p.X]）は絶対に出力しないでください（同期ノートに含まれていても無視してください）。",
          "2. 各文献を参照する際は、文末に [item:8桁KEY]（例：[item:ABCD1234]）のみを付記してください。",
          "3. [item:KEY] を主語・目的語・代名詞として使わないでください。",
        ].join("\n");
      }
      const vLines = [
        "[Literature Review Citation Format Requirements]",
        "1. You are in collection/library-wide literature review mode. NEVER output single-paper paragraph IDs ([bXXXX]) or page numbers ([p.X] / p.X), even if synced notes returned by zotero-agent contain [bXXXX] tags.",
        "2. Only attach clickable cross-paper citations [item:8-char-KEY] (e.g. [item:ABCD1234]) at the end of claims referencing specific papers. Never fabricate keys.",
        "3. NEVER use [item:KEY] as a grammatical subject, object, modifier, or pronoun—every sentence must remain complete and natural with all superscripts removed.",
      ];
      if (langKey !== "en") {
        vLines.push(`4. Respond strictly in ${lang}.`);
      }
      return vLines.join("\n");
    }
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
          selectedAnchorHeader: "【本次必須聚焦的選中原話",
          selectedAnchorRule: "使用者只選中了下面這段文字。請嚴格圍繞這段原話回答，篇幅與深度保持相稱；不要跑偏去通篇剖析同段未選中的其他句子，除非使用者明確要求，否則不要展開跨文獻綜述。",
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
        selectedAnchorHeader: "【本次必须聚焦的选中原话",
        selectedAnchorRule: "用户只选中了下面这段文字。请严格围绕这段原话回答，篇幅与深度保持相称；不要跑偏去通篇剖析同段未选中的其他句子，除非用户明确要求，否则不要展开跨文献综述。",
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
        selectedAnchorHeader: "【今回焦点を当てる選択テキスト",
        selectedAnchorRule: "ユーザーが選択したのは以下のテキストのみです。このテキスト自体に厳密に焦点を当てて簡潔・正確に回答し、未選択の文の解説や求められていない他文献のレビューへ逸脱しないでください。",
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
      selectedAnchorHeader: "[Exact Selected Text to Focus On",
      selectedAnchorRule: "The user specifically selected ONLY the text below. Keep your answer strictly anchored to THIS selected text and proportional in length—do NOT drift into unselected sentences of the same paragraph or add cross-paper reviews unless explicitly asked.",
      sourcePassage: "Source Passage:",
      translationPassage: "Translation:",
      selectedText: "Selected Text:",
      testPrompt: langKey === "en" ? "Please reply only: CLI connected" : `Please reply only in ${lang}: CLI connected`,
      testSystemPrompt: langKey === "en" ? "Reply briefly in English." : `Reply briefly in ${lang}.`,
    };
  }

  function buildFullPaperPromptsForLang(targetLang) {
    const langKey = normalizeTargetLangKey(targetLang);
    const isTrad = langKey === "zh" && isTargetTraditionalChinese(targetLang);
    if (langKey === "zh") {
      if (isTrad) {
        return [
          { id: "summary", label: "導讀", prompt: buildDefaultPromptsForLang(targetLang).summaryPrompt },
          {
            id: "concepts",
            label: "概念",
            prompt: "請系統梳理本文的 4–8 個核心概念：對每個概念給出原文詞、推薦中文譯法、工作定義、分析層次、適用邊界與最易混淆的相鄰概念（先寫出完整指稱再在句末附段落編號如 [b0003]，不要輸出頁碼）。",
          },
          {
            id: "mechanism",
            label: "機制",
            prompt: "請提煉本文的核心理論機制與論證鏈條：1）按「條件/起點 → 中介過程/行動者互動 → 結果」梳理主幹邏輯；2）交代作者回應了哪些競爭性解釋或替代假說；3）說明該機制在什麼條件下可能失效或反轉（先寫出完整指稱再在句末附 [b0003]，不要輸出頁碼）。",
          },
          {
            id: "method",
            label: "方法",
            prompt: "請按論文的實際研究取向拆解全文研究設計與證據底座（定量/質性/理論/規範/闡釋，不強套無關範式）：交代材料/數據、關鍵操作化或文本語境、識別/論證邏輯，並指出當前證據無法支持的聲稱（先寫出完整指稱再在句末附 [b0003]，不要輸出頁碼）。",
          },
          {
            id: "findings",
            label: "發現",
            prompt: "請凝練本文的主要發現與核心命題：按條列出關鍵結論及對應證據（句末附 [b0003]），嚴格區分「效應不顯著/微弱」與「缺乏證據」，並明確標出本文未檢驗或不能外推的邊界（不要輸出頁碼）。",
          },
          {
            id: "limitations",
            label: "侷限",
            prompt: "請以匿名審稿人視角評估全文的主要侷限：1）列出 3–4 條實質性方法、概念或外推侷限（必要時標註【阻斷 / 重要 / 優化】，缺原文依據標「待核驗」）；2）給出最強的反例或替代解釋；3）提出 2–3 個具體的後續研究切入點（先寫出完整指稱再在句末附 [b0003]，不要輸出頁碼）。",
          },
        ];
      }
      return [
        { id: "summary", label: "导读", prompt: SUMMARY_PROMPT },
        {
          id: "concepts",
          label: "概念",
          prompt: "请系统梳理本文的 4–8 个核心概念：对每个概念给出英文原词、推荐中文译法、工作定义、分析层次、适用边界与最易混淆的相邻概念（先写出完整指称再在句末附段落编号如 [b0003]，不要输出页码）。",
        },
        {
          id: "mechanism",
          label: "机制",
          prompt: "请提炼本文的核心理论机制与论证链条：1）按「条件/起点 → 中介过程/行动者互动 → 结果」梳理主干逻辑；2）交代作者回应了哪些竞争性解释或替代假说；3）说明该机制在什么条件下可能失效或反转（先写出完整指称再在句末附 [b0003]，不要输出页码）。",
        },
        {
          id: "method",
          label: "方法",
          prompt: "请按论文的实际研究取向拆解全文研究设计与证据底座（定量/质性/理论/规范/阐释，不强套无关范式）：交代材料/数据、关键操作化或文本语境、识别/论证逻辑，并指出当前证据无法支持的声称（先写出完整指称再在句末附 [b0003]，不要输出页码）。",
        },
        {
          id: "findings",
          label: "发现",
          prompt: "请凝练本文的主要发现与核心命题：按条列出关键结论及对应证据（句末附 [b0003]），严格区分「效应不显著/微弱」与「缺乏证据」，并明确标出本文未检验或不能外推的边界（不要输出页码）。",
        },
        {
          id: "limitations",
          label: "局限",
          prompt: "请以匿名审稿人视角评估全文的主要局限：1）列出 3–4 条实质性方法、概念或外推局限（必要时标注【阻断 / 重要 / 优化】，缺原文依据标「待核验」）；2）给出最强的反例或替代解释；3）提出 2–3 个具体的后续研究切入点（先写出完整指称再在句末附 [b0003]，不要输出页码）。",
        },
      ];
    }
    if (langKey === "ja") {
      return [
        { id: "summary", label: "導読", prompt: buildDefaultPromptsForLang(targetLang).summaryPrompt },
        { id: "concepts", label: "概念", prompt: "本論文の中核概念を4〜8個整理し、原語・訳語・操作的定義・分析水準・適用境界・混同しやすい隣接概念を示してください（対象を明記して文末に [b0003] を付記し、ページ番号は出力しない）。" },
        { id: "mechanism", label: "機序", prompt: "本論文の中核的な理論メカニズムを「条件/起点 → 媒介過程/相互作用 → 結果」の連鎖で整理し、競合する説明や成立しない境界条件を指摘してください（文末に [b0003] を付記し、ページ番号は出力しない）。" },
        { id: "method", label: "方法", prompt: "研究アプローチに沿って論文全体の研究設計・データ/資料・識別/解釈論理を分解し、現行証拠では支持できない主張を指摘してください（文末に [b0003] を付記し、ページ番号は出力しない）。" },
        { id: "findings", label: "知見", prompt: "主要な知見と命題を証拠とともに整理し、「効果なし/小さい」と「証拠不足」を区別し、外挿できない境界を明記してください（文末に [b0003] を付記し、ページ番号は出力しない）。" },
        { id: "limitations", label: "限界", prompt: "査読者の視点から論文全体の実質的な限界を3〜4点挙げ（必要時【致命的 / 重要 / 改善】）、最も強い反例/代替説明と今後の研究課題を2〜3点提案してください（文末に [b0003] を付記し、ページ番号は出力しない）。" },
      ];
    }
    return [
      { id: "summary", label: "Summary", prompt: buildDefaultPromptsForLang(targetLang).summaryPrompt },
      { id: "concepts", label: "Concepts", prompt: "Map the paper's 4–8 core concepts: source term, working definition, analytical level, scope boundary, and confusable adjacent concepts (write full referents before trailing [b0003] citations; no page numbers)." },
      { id: "mechanism", label: "Mechanism", prompt: "Reconstruct the paper's core theoretical mechanism as a chain (conditions -> mediating process/interaction -> outcome), noting competing explanations addressed and scope conditions where the mechanism breaks down (trailing [b0003] citations; no page numbers)." },
      { id: "method", label: "Method", prompt: "Break down the full paper's research design, data/sources, operationalization or interpretive logic suited to its actual paradigm, and claims unsupported by current evidence (trailing [b0003] citations; no page numbers)." },
      { id: "findings", label: "Findings", prompt: "Synthesize the main empirical or theoretical findings and propositions with [b0003] citations, strictly distinguishing null/small effects from lack of evidence and stating extrapolation boundaries (no page numbers)." },
      { id: "limitations", label: "Limits", prompt: "Evaluate 3–4 substantive limitations of the paper (tag [Blocking / Major / Polish] only when warranted), offer the strongest counterexample or alternative explanation, and propose 2–3 follow-up research directions (trailing [b0003] citations; no page numbers)." },
    ];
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
    quickPrompt: [
      "请围绕这一段做结构化解析",
      "请先用一句话大白话说明这段话在说什么",
      "请紧扣所选内容，先用一句话大白话",
      "请将这一段精准翻译为",
      "请将所选内容精准翻译为",
      "请以匿名审稿人视角审视这一段",
      "请紧扣所选内容，以匿名审稿人视角审视",
      "请按论文的实际研究取向拆解方法与证据",
      "请按所选内容及论文的实际研究取向拆解方法与证据",
      "請圍繞這一段做結構化解析",
      "請先用一句大白話說明這段話在說什麼",
      "請緊扣所選內容，先用一句大白話",
      "請將這一段精準翻譯為",
      "請將所選內容精準翻譯為",
      "請以匿名審稿人視角審視這一段",
      "請緊扣所選內容，以匿名審稿人視角審視",
      "請按論文實際研究取向拆解方法與證據",
      "請按所選內容及論文實際研究取向拆解方法與證據",
      "Provide a structured analysis of this passage",
      "Explain this passage in plain",
      "Explain the selected text in plain",
      "Translate this passage faithfully",
      "Translate the selected text faithfully",
      "Review this passage in",
      "Review the selected text in",
      "Break down the method and evidence in",
      "この段落を学術的日本語で構造化して解説",
      "この段落を平易な日本語で説明",
      "選択されたテキストを平易な日本語で説明",
      "この段落を自然で厳密な学術的日本語に翻訳",
      "選択されたテキストを自然で厳密な学術的日本語に翻訳",
      "査読者の視点からこの段落を日本語で検討",
      "査読者の視点から選択されたテキストを日本語で検討",
      "論文の研究アプローチ",
      "選択されたテキストおよび論文の研究アプローチ",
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
    buildFullPaperPromptsForLang,
    buildCitationContractForLang,
    buildPromptLabelsForLang,
    isBuiltinQuickLabel,
    isBuiltinDefaultPrompt,
    LEGACY_DEFAULT_PREFIXES,
  };

  global.CLICompanionConstants = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
