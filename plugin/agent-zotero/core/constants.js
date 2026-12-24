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
      prompt: "请围绕这一段做结构化解析：1）一句话提炼核心主张；2）拆解关键概念及其分析层次/易混边界（必要时保留英文原词）；3）按“根据—隐含担保—限定条件”理清论证链条，并指出它在全文中的论证功能（句末直接附对应段落编号如 [b0003]，不要输出页码）。",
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
    "请基于所附论文元信息与正文（不要输出页码；凡引用具体段落，直接在句末附原文段落编号如 [b0003]，多段连写如 [b0003][b0012]，缺失正文依据处注明“仅据摘要/待核验”），生成结构化中文学术导读卡片：",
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
      "2. 证据等级与段落可回溯：不要输出页码（不要写 [p.X] 或 p.X）。凡涉及机制判断、方法批评、效应比较或争议归纳，须基于全文/理论文本证据，并在句末或分句末尾直接附上原文提供的段落编号标记（如 [b0003]，多段连写如 [b0003][b0012]），不要外加括号或解释；界面会自动渲染为可点击的上标编号 [1]、[2] 并跳转到全文对应段落。仅有元数据或摘要时明确声明“仅据摘要，未核验正文”，未见原文依据的内容标注“待核验”，严禁编造段落编号或文献。\n" +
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
          "2. Evidence grounding and traceable paragraph citations: Do NOT output page numbers (never write [p.X] or p.X). Whenever making mechanism claims, method critiques, effect comparisons, or synthesis judgments, attach the provided paragraph ID tags directly at sentence/clause end (e.g. [b0003] or [b0003][b0012]) without extra brackets or notes; the UI renders them as clickable superscripts [1], [2]. If only metadata/abstract is available, state 'abstract only, full text unverified'; mark unsupported items 'pending verification'. Never fabricate paragraph IDs or references.\n" +
          "3. Claim boundaries: Strictly distinguish 'statistically insignificant / near-zero effect' from 'lack of evidence'; never equate a new sample or method alone with theoretical contribution.\n" +
          "4. Cross-paper synthesis: Synthesize by shared claims, conditional disagreements, conceptual tensions, or methodological complementarity rather than author-by-author listing.\n" +
          "5. Non-empirical adaptation: For theoretical, normative, or historical/interpretive texts, analyze conceptual distinctions, factual/value/feasibility premises, context, and competing interpretations.",
        summaryPrompt: [
          "Based on the attached paper metadata and full text (do NOT output page numbers; attach paragraph ID tags such as [b0003] or [b0003][b0012] directly at sentence end for specific claims, and mark missing evidence as 'abstract only / pending verification'), produce a structured academic reading card in English:",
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
            label: "解释",
            prompt: "Provide a structured analysis of this passage in academic English: 1) state the core claim in one sentence; 2) unpack key concepts, their analytical level, and boundaries against confusable terms (retaining source terms where helpful); 3) trace the argument chain (grounds — implicit warrant — qualifiers) and its role in the paper (attach paragraph IDs like [b0003] directly at sentence end; do not output page numbers).",
          },
          {
            id: "plain",
            label: "通俗拆解",
            prompt: "Explain this passage in plain, clear English: start with one everyday sentence capturing the gist, then use 3 concise bullets covering its conditions, mechanism (or core distinction), and conclusion (with an intuitive example if helpful); finish with 1 common misreading or over-extrapolation to avoid.",
          },
          {
            id: "translate",
            label: "精翻",
            prompt: "Translate this passage faithfully into restrained, publication-grade academic English (preserving hedging strength, author-year citations, and LaTeX). Follow the translation with a compact table listing 2–4 key concepts with source term, recommended English term, analytical level, and confusable adjacent concepts.",
          },
          {
            id: "critique",
            label: "批判追问",
            prompt: "Review this passage in English as a rigorous peer reviewer (using context and related library items if available): 1) surface implicit assumptions and the strongest fair counterexamples/alternative explanations; 2) list issues labeled only [Blocking / Major / Polish] (reserve [Blocking] strictly for factual/citation errors, core evidence gaps, or broken argument loops; mark missing text 'pending verification'); 3) suggest actionable revisions or follow-up questions.",
          },
          {
            id: "method",
            label: "方法拆解",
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
        `2. Traceable paragraph citations: Do NOT output page numbers (never write [p.X] or p.X). Attach provided paragraph ID tags directly at sentence/clause end (e.g. [b0003] or [b0003][b0012]). Mark missing evidence as pending verification and never fabricate IDs or citations.\n` +
        `3. Claim boundaries: Distinguish null/small effects from lack of evidence and adapt analysis to quantitative, qualitative, or theoretical work.\n` +
        `4. Output language: Write all explanations entirely in academic ${lang}.`,
      summaryPrompt: [
        `Based on the attached paper metadata and full text (do NOT output page numbers; attach paragraph ID tags such as [b0003] directly at sentence end for specific claims), generate a structured academic reading card entirely in academic ${lang}:`,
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
          label: "解释",
          prompt: `Provide a structured analysis of this passage in academic ${lang}: 1) core claim in one sentence; 2) key concepts, analytical level, and boundaries (keeping source terms where helpful); 3) argument chain (grounds — implicit warrant — qualifiers) and role in the paper (attach [b0003] tags at sentence end; do not output page numbers).`,
        },
        {
          id: "plain",
          label: "通俗拆解",
          prompt: `Explain this passage in plain, clear ${lang}: start with one intuitive sentence, then 3 concise bullets covering conditions, mechanism/distinction, and conclusion (plus an everyday example if helpful), and end with 1 common misreading to avoid.`,
        },
        {
          id: "translate",
          label: "精翻",
          prompt: `Translate this passage faithfully into restrained, publication-grade academic ${lang} (preserving hedging strength, author-year citations, and LaTeX). Follow the translation with a compact table listing 2–4 key concepts (source term, recommended ${lang} term, analytical level, and confusable adjacent concepts).`,
        },
        {
          id: "critique",
          label: "批判追问",
          prompt: `Review this passage in ${lang} as a rigorous peer reviewer: 1) implicit assumptions and strongest fair counterexamples; 2) issues graded by severity; 3) actionable revisions or follow-up questions.`,
        },
        {
          id: "method",
          label: "方法拆解",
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
    const langs = new Set(["简体中文", "繁体中文", "English", "日本語", "한국어", "Français", "Deutsch", "Español"]);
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
    isTargetChineseLang,
    isTargetEnglishLang,
    normalizeTargetLangKey,
    getTranslationsFilename,
    getGlossaryFilename,
    buildDefaultPromptsForLang,
    isBuiltinDefaultPrompt,
  };

  global.CLICompanionConstants = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
