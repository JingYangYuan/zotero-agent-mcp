#!/usr/bin/env node
/**
 * Smoke & Unit Tests for Agent-Zotero:
 *  - Markdown renderer (headings, tables, math, page-ref buttons, XSS defense)
 *  - CLI runner (shell splitting, claude/codex/custom specs, JSONL stream parsers)
 *  - Chunker & Glossary (batching, delimiter parsing, resume translateAll)
 *  - Exporter (bilingual Markdown & offline HTML structure/escaping)
 *  - Python PyMuPDF extractor against a real two-column synthetic academic PDF
 *  - Built .xpi archive integrity check
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Simulate Zotero's Services.scriptloader.loadSubScriptWithOptions sandbox!
function loadPluginSandbox() {
  const ctx = {
    Zotero: {
      initializationPromise: Promise.resolve(),
      Prefs: { get: () => undefined, set: () => {} },
      Profile: { dir: os.tmpdir() },
      logError: () => {},
      getMainWindows: () => [],
    },
    Services: {},
    Components: {},
    Cc: {},
    Ci: {},
    Cu: {},
    ChromeUtils: {},
    IOUtils: {
      exists: async () => false,
      readUTF8: async () => "",
      writeUTF8: async () => {},
      makeDirectory: async () => {},
      remove: async () => {},
      stat: async () => ({ size: 0, lastModified: 0 }),
      getChildren: async () => [],
    },
    PathUtils: { join: (...parts) => path.join(...parts) },
    URL,
    TextDecoder,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch,
    console,
    rootURI: "file:///mock/",
    id: "zotero-agent-mcp@yjy.dev",
    version: "0.99.0",
    chromeReady: true,
  };
  ctx._globalThis = ctx;
  ctx.globalThis = ctx;
  const vmCtx = vm.createContext(ctx);
  const coreFiles = [
    "core/constants.js",
    "core/prefs.js",
    "core/markdown.js",
    "core/cache.js",
    "core/repair-rules.js",
    "core/mineru.js",
    "core/python-extractor-source.js",
    "core/popup-css-source.js",
    "core/cli-runner.js",
    "core/pdf-parser.js",
    "core/chunker.js",
    "core/exporter.js",
    "core/companion.js",
  ];
  for (const rel of coreFiles) {
    const full = path.join(rootDir, "plugin", "agent-zotero", rel);
    const code = fs.readFileSync(full, "utf8");
    vm.runInContext(code, vmCtx, { filename: full });
  }
  return ctx;
}

const sandbox = loadPluginSandbox();
const MD = sandbox.CLICompanionMarkdown;
const Runner = sandbox.CLICompanionRunner;
const Chunker = sandbox.CLICompanionChunker;
const Exporter = sandbox.CLICompanionExporter;
const Companion = sandbox.CLICompanion;

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log("Running Agent-Zotero smoke tests...");

// 1. Markdown renderer
await test("Markdown renders headings, tables, math, citations, and blocks XSS", () => {
  const sample = [
    "# Title [p.1]",
    "",
    "Body with **bold**, $x \\to \\infty$, and <script>alert(1)</script>.",
    "",
    "$$\\sum_{i=1}^n x_i \\leq 10$$",
    "",
    "| Var | Coef |",
    "| --- | --- |",
    "| X1 | 0.42 |",
    "",
    "[bad](javascript:alert(1)) [ok](https://example.com)",
  ].join("\n");

  const html = MD.renderMarkdown(sample);
  assert.ok(html.includes("<h1>Title "));
  assert.ok(html.includes('data-page="1"'));
  assert.ok(html.includes("<strong>bold</strong>"));
  assert.ok(html.includes("→ ∞"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("cc-math-block"));
  assert.ok(html.includes("∑"));
  assert.ok(html.includes("<table>"));
  assert.ok(!html.includes("javascript:alert"));
  assert.ok(html.includes('href="https://example.com"'));

  // Safe inline HTML tags (<br>, <b>, <em>, <sup>, <sub>, <code>) inside Markdown table cells & prose, while blocking attrs/scripts
  const brTbl = MD.renderMarkdownWithCitations(
    "| 概念 | 说明 |\n| --- | --- |\n| 博弈论 | ① 理性[b0003]。<br>② <b>集体行动</b><br/><b onclick=\"alert(1)\">x</b><script>bad()</script> |",
    { citeIndex: MD.buildCiteIndex({ blocks: [{ id: "b0003", page: 1, type: "paragraph", text: "Game theory." }] }) },
  ).html;
  assert.ok(brTbl.includes("<br />") && !brTbl.includes("&lt;br&gt;") && !brTbl.includes("&lt;br/&gt;"), "table cells must render <br> as real line breaks");
  assert.ok(brTbl.includes("<b>集体行动</b>") && brTbl.includes(">[1]</a>"), "safe inline tags and citations must render inside table cells");
  assert.ok(!brTbl.includes("<b onclick=") && brTbl.includes("&lt;b onclick=") && !brTbl.includes("<script>"), "inline tag attributes and script tags must stay escaped");

  // Verify JSON table/folding + rich LaTeX fractions, sub/sup & collapsible source
  const rich = [
    "$$\\frac{\\alpha + 1}{\\beta_i} = \\mathbb{E}[x^2]$$",
    "",
    "\\(y_{it} = \\hat{\\gamma} + \\varepsilon_{it}\\)",
    "",
    "```json",
    JSON.stringify([
      { term: "myth", translation: "神话", note: "制度环境" },
      { term: "decoupling", translation: "脱耦", note: "形式与实践分离" },
    ]),
    "```",
    "",
    '{"a":1,"b":2,"c":3,"d":4,"e":5,"f":6}',
  ].join("\n");
  const richHtml = MD.renderMarkdown(rich);
  assert.ok(richHtml.includes("cc-frac") && richHtml.includes("α") && richHtml.includes("𝔼"));
  assert.ok(richHtml.includes("<sub>i</sub>") && richHtml.includes("<sup>2</sup>"));
  assert.ok(richHtml.includes("cc-latex-fold") && richHtml.includes("LaTeX 源码"));
  assert.ok(richHtml.includes("cc-json-fold") && richHtml.includes("cc-json-table"));
  assert.ok(richHtml.includes("JSON 对象 · 6 个字段"));
  assert.ok(richHtml.includes("cc-j-key"));

  // Verify universal superscript [1] paragraph citation rendering & empty-paren prevention
  const citeDoc = {
    totalPages: 24,
    blocks: [
      { id: "b0001", page: 1, type: "heading", text: "Institutionalized Organizations" },
      { id: "b0003", page: 1, type: "paragraph", text: "Many formal organizational structures arise as reflections of rationalized institutional rules." },
      { id: "b0005", page: 2, type: "paragraph", text: "Institutionalized products function as powerful myths." },
      { id: "b0018", page: 18, type: "paragraph", text: "Decoupling enables organizations to maintain legitimacy." },
      { id: "b0020", page: 20, type: "paragraph", text: "Confidence and good faith sustain ritualized inspection." },
    ],
  };
  const citeIndex = MD.buildCiteIndex(citeDoc);
  const citeMd = [
    "- 核心命题：对理性化神话的模仿（[b0003], [b0005]）",
    "- 重复引用：再次提及[b0003]与[[b0005]]以及【b0018】",
    "- 区间与旧页码：仪式化评估（[b0018]–[b0020]），旧格式（[p.1], [p.2]）",
    "- 越界期刊页码与幻觉编号：正式结构（[p.340], [p.343]）与（[b9999]）",
    "- 行内列表：[b0003, b0005] 和 `代码里的[b0003]`",
  ].join("\n");
  const { html: citeHtml, citations } = MD.renderMarkdownWithCitations(citeMd, { citeIndex });
  assert.ok(citeHtml.includes('<sup class="az-cite-sup">'), "should render superscript wrapper");
  assert.ok(citeHtml.includes('data-block-id="b0003"'), "should link to b0003");
  assert.ok(citeHtml.includes('data-block-id="b0005"'), "should link to b0005");
  assert.ok(citeHtml.includes('>[1]</a>') && citeHtml.includes('>[2]</a>') && citeHtml.includes('>[3]</a>') && citeHtml.includes('>[4]</a>'));
  assert.ok(!citeHtml.includes("（, ）") && !citeHtml.includes("（–）") && !citeHtml.includes("（）"), "must never leave empty parens");
  assert.ok(!citeHtml.includes("<button"), "citations must use selectable <a> links, not <button>");
  assert.ok(citeHtml.includes("<code>代码里的[b0003]</code>"), "inline code must remain untouched");
  assert.ok(citeHtml.includes('class="az-cite-sep">–</span>'), "range en-dash should be preserved");
  assert.equal(citations.length, 5, "duplicate refs should reuse numbers 1..5 (b0003, b0005, b0018, b0020, and b0001 via [p.1])");
  assert.deepEqual(
    Array.from(citations.map((c) => c.blockId)),
    ["b0003", "b0005", "b0018", "b0020", "b0001"],
  );
  const copied = MD.formatCitationsAsText("模仿神话（[b0003], [b0005]），再次提及[b0003]。", citeIndex);
  assert.equal(copied.text, "模仿神话[1][2]，再次提及[1]。");

  // Cross-paper [item:KEY] citation links alongside current-paper [bXXXX]
  const cross = MD.renderMarkdownWithCitations("参见本文核心论断[b0003]与相关研究（[item:ABCD1234], [key:EFGH5678]）。", { citeIndex });
  assert.ok(cross.html.includes('data-block-id="b0003"') && cross.html.includes('>[1]</a>'));
  assert.ok(cross.html.includes('data-item-key="ABCD1234"') && cross.html.includes("az-cite-item") && cross.html.includes('>[2]</a>'));
  assert.ok(cross.html.includes('data-item-key="EFGH5678"') && cross.html.includes('>[3]</a>'));
  assert.ok(!cross.html.includes("（, ）") && cross.citations.length === 3);
});

// 2. CLI runner
await test("CLI runner builds safe claude/codex/custom specs and parses streaming JSONL", () => {
  assert.deepEqual(Array.from(Runner.splitShellArgs(`--model "gpt-5" --note 'a b'`)), [
    "--model",
    "gpt-5",
    "--note",
    "a b",
  ]);

  const claudeSpec = Runner.buildCommandSpec({
    backend: "claude",
    commandPath: "/Users/test/.npm-global/bin/claude",
    model: "sonnet",
    systemPrompt: "Sys",
    extraArgs: "",
    prompt: "Hello",
  });
  assert.equal(claudeSpec.mode, "claude-stream-json");
  assert.ok(claudeSpec.args.includes("--no-session-persistence"));
  assert.ok(claudeSpec.args.includes("--strict-mcp-config"));
  assert.ok(!claudeSpec.args.includes("--mcp-config"), "default mode should not attach MCP config");
  assert.ok(claudeSpec.args.includes("--tools="), "should use --tools= so Windows Subprocess does not drop empty value");
  assert.ok(!claudeSpec.args.includes(""), "claude args must not contain empty-string entries");
  assert.equal(claudeSpec.stdinText, "Hello");

  const claudeMcpSpec = Runner.buildCommandSpec({
    backend: "claude",
    commandPath: "/Users/test/.npm-global/bin/claude",
    model: "sonnet",
    systemPrompt: "Sys",
    extraArgs: "",
    prompt: "Find related",
    enableMcp: true,
    mcpConfigPath: "/tmp/zotero-agent-readonly.mcp.json",
  });
  assert.ok(claudeMcpSpec.args.includes("--strict-mcp-config"));
  assert.equal(claudeMcpSpec.args[claudeMcpSpec.args.indexOf("--mcp-config") + 1], "/tmp/zotero-agent-readonly.mcp.json");
  assert.ok(claudeMcpSpec.args.includes("--tools="));
  assert.ok(!claudeMcpSpec.args.includes(""));
  const allowedTools = claudeMcpSpec.args[claudeMcpSpec.args.indexOf("--allowedTools") + 1];
  assert.ok(allowedTools.includes("mcp__zotero-agent__zotero_search") && !allowedTools.includes("delete") && !allowedTools.includes("add_item"));

  const cState = { text: "", sawDelta: false, error: "", status: "", thinkingChars: 0 };
  assert.equal(
    Runner.parseClaudeLine(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_start", content_block: { type: "tool_use", name: "mcp__zotero-agent__zotero_search" } },
      }),
      cState,
    ),
    "",
  );
  assert.equal(cState.status, "calling:mcp__zotero-agent__zotero_search");
  assert.equal(
    Runner.parseClaudeLine(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hmm" } },
      }),
      cState,
    ),
    "",
  );
  assert.equal(cState.status, "thinking");
  assert.equal(cState.thinkingChars, 3);
  assert.equal(
    Runner.parseClaudeLine(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_delta", delta: { type: "text_delta", text: "你好" } },
      }),
      cState,
    ),
    "你好",
  );
  assert.equal(
    Runner.parseClaudeLine(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_delta", delta: { type: "text_delta", text: "世界" } },
      }),
      cState,
    ),
    "世界",
  );
  assert.equal(cState.text, "你好世界");

  const codexSpec = Runner.buildCommandSpec({
    backend: "codex",
    commandPath: "/Users/test/.npm-global/bin/codex",
    model: "",
    systemPrompt: "Sys",
    prompt: "Explain",
    tmpOutputFile: "/tmp/out.txt",
  });
  assert.equal(codexSpec.mode, "codex-jsonl");
  assert.ok(codexSpec.args.includes("exec"));
  assert.ok(codexSpec.args.includes("read-only"));
  assert.ok(codexSpec.args.includes("--ephemeral"));
  assert.ok(codexSpec.args.includes('approval_policy="never"'));
  assert.equal(codexSpec.args[codexSpec.args.length - 1], "-");

  const xState = { text: "", sawDelta: false, error: "", completed: false };
  assert.equal(
    Runner.parseCodexLine(
      JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "解析完成" } }),
      xState,
    ),
    "解析完成",
  );
  assert.equal(Runner.parseCodexLine(JSON.stringify({ type: "turn.completed" }), xState), "");
  assert.equal(xState.completed, true);

  const customSpec = Runner.buildCommandSpec({
    backend: "custom",
    customTemplate: `ollama run qwen2.5:14b`,
    customUseStdin: true,
    prompt: "Hi",
  });
  assert.equal(customSpec.command, "ollama");
  assert.deepEqual(Array.from(customSpec.args), ["run", "qwen2.5:14b"]);
  assert.equal(customSpec.stdinText, "Hi");
});

// 3. Chunker & Glossary (default unlimited single-pass + streaming + auto-continue)
await test("Chunker defaults to unlimited single-pass, live-streams closed blocks, and auto-continues missing blocks", async () => {
  const blocks = [
    { id: "b0001", page: 1, type: "heading", text: "Introduction", md: "## Introduction" },
    { id: "b0002", page: 1, type: "paragraph", text: "Platform labor raises governance challenges.", md: "Platform labor raises governance challenges." },
    { id: "b0003", page: 1, type: "figure", text: "Figure 1", md: "![Fig](file:///tmp/a.png)" },
    { id: "b0004", page: 2, type: "paragraph", text: "Algorithmic control reshapes autonomy.", md: "Algorithmic control reshapes autonomy." },
  ];

  // Default 0 = single chunk regardless of document length
  const unlimitedChunks = Chunker.groupBlocksIntoChunks(blocks, 0);
  assert.equal(unlimitedChunks.length, 1);
  assert.equal(unlimitedChunks[0].length, 3); // figure skipped

  // Huge synthetic document still stays 1 chunk when maxChars=0
  const many = Array.from({ length: 40 }, (_, i) => ({
    id: `m${i}`,
    page: Math.floor(i / 3) + 1,
    type: "paragraph",
    text: "Long academic text ".repeat(30),
    md: "Long academic text ".repeat(30),
  }));
  assert.equal(Chunker.groupBlocksIntoChunks(many, 0).length, 1);
  // Explicit positive limit still respected if configured by user
  assert.ok(Chunker.groupBlocksIntoChunks(many, 2400).length > 5);

  const glossary = Chunker.parseGlossaryResponse(
    "```json\n" +
      JSON.stringify([{ term: "algorithmic control", translation: "算法控制", note: "核心机制" }]) +
      "\n```",
  );
  assert.equal(glossary.length, 1);
  assert.equal(glossary[0].translation, "算法控制");

  const prompt = Chunker.formatChunkPrompt(unlimitedChunks[0], glossary, "简体中文");
  assert.ok(prompt.includes("algorithmic control → 算法控制"));
  assert.ok(prompt.includes("<<<BLOCK:b0002>>>"));

  // onlyClosed=true emits only closed blocks during live streaming
  const partial = Chunker.parseChunkResponse(
    "<<<BLOCK:b0002>>>\n平台劳动带来了治理挑战。\n\n<<<BLOCK:b0004>>>\n算法控制正在输出中",
    unlimitedChunks[0],
    { onlyClosed: true },
  );
  assert.equal(partial.b0002, "平台劳动带来了治理挑战。");
  assert.equal(partial.b0004, undefined);

  // First call streams b0002 and intentionally omits b0004 -> auto-continuation fetches b0004!
  const mockRunner = {
    calls: 0,
    async run({ prompt: p, onDelta, timeoutSecondsOverride }) {
      this.calls++;
      assert.ok(!p.includes("b0001")); // resumed past already translated block
      assert.ok(timeoutSecondsOverride >= 1200 || timeoutSecondsOverride === 0);
      if (this.calls === 1) {
        const chunk1 = "<<<BLOCK:b0002>>>\n平台劳动带来了治理挑战。\n\n<<<BLOCK:b0005>>>\n";
        if (onDelta) onDelta(chunk1, chunk1);
        return { text: "<<<BLOCK:b0002>>>\n平台劳动带来了治理挑战。" };
      }
      assert.ok(p.includes("b0004") && !p.includes("b0002"));
      return { text: "<<<BLOCK:b0004>>>\n算法控制重塑了自主性。" };
    },
  };

  const updates = [];
  const res = await Chunker.translateAll({
    blocks,
    existingTranslations: { b0001: "引言" },
    glossary,
    runner: mockRunner,
    prefs: { targetLang: "简体中文", translateChunkChars: 0, timeoutSeconds: 900 },
    onUpdate: (all) => updates.push(Object.keys(all).length),
  });
  assert.equal(mockRunner.calls, 2); // 1 direct pass + 1 auto-continue for skipped b0004
  assert.equal(res.done, 3);
  assert.equal(res.total, 3);
  assert.equal(res.translations.b0001, "引言");
  assert.equal(res.translations.b0002, "平台劳动带来了治理挑战。");
  assert.equal(res.translations.b0004, "算法控制重塑了自主性。");
  assert.ok(updates.includes(2) && updates.includes(3));
  assert.equal(Companion.getPrefs().cliBackend, "claude");
  assert.equal(Companion.getPrefs().translateChunkChars, 0);
  assert.equal(Companion.getPrefs().maxContextChars, 0);
  assert.ok(sandbox.POPUP_CSS_SRC.includes("data-az-dark=\"1\""));
  assert.ok(sandbox.POPUP_CSS_SRC.includes("flex-wrap: nowrap"));
  assert.equal(Chunker.isChineseText([{ type: "paragraph", text: "本研究基于平台经济背景下的组织制度逻辑，探讨算法控制与劳动者自主性之间的张力（Granovetter, 1985; Meyer & Rowan, 1977）。" }]), true, "should detect Chinese paper with English citations");
  assert.equal(Chunker.isChineseText([{ type: "paragraph", text: "Many formal organizational structures arise as reflections of rationalized institutional rules in modern society. 摘要：制度化组织。" }]), false, "English paper with tiny Chinese abstract should not be skipped");
  assert.equal(Chunker.isTargetChinese("简体中文"), true);
  assert.equal(Chunker.isTargetChinese("English"), false);
});

// 4. Exporter
await test("Exporter builds bilingual Markdown and self-contained HTML safely", () => {
  const fakeItem = {
    key: "ABC12345",
    getField: () => "Algorithmic <Control> in Platform Work",
  };
  const doc = {
    engine: "pymupdf",
    totalPages: 2,
    blocks: [
      { id: "b0001", page: 1, type: "heading", level: 2, text: "1. Introduction", md: "## 1. Introduction" },
      { id: "b0002", page: 1, type: "paragraph", text: "Hello world.", md: "Hello world." },
    ],
  };
  const tr = { b0001: "一、引言", b0002: "你好，世界。" };
  const gl = [{ term: "platform work", translation: "平台劳动", note: "核心对象" }];

  const mdOut = Exporter.buildBilingualMarkdown(fakeItem, doc, tr, gl);
  assert.ok(mdOut.includes("zotero_key: \"ABC12345\""));
  assert.ok(mdOut.includes("platform work | 平台劳动"));
  assert.ok(mdOut.includes("> Hello world."));
  assert.ok(mdOut.includes("你好，世界。"));

  const htmlOut = Exporter.buildBilingualHTML(fakeItem, doc, tr, gl);
  assert.ok(htmlOut.includes("Algorithmic &lt;Control&gt; in Platform Work"));
  assert.ok(htmlOut.includes('data-mode="side"'));
  assert.ok(htmlOut.includes("你好，世界。"));

  const noteHtml = Exporter.buildBilingualNoteHTML(fakeItem, doc, tr, gl);
  assert.ok(noteHtml.includes("[Agent-Zotero] 全文对照"), "synced note should have Agent-Zotero heading marker");
  assert.ok(noteHtml.includes("结构目录") && noteHtml.includes("[b0001 · p.1]") && noteHtml.includes("[b0002 · p.1]"), "synced note should expose TOC and block/page locators for zotero-agent");
  assert.ok(noteHtml.includes("你好，世界。") && noteHtml.includes("platform work"), "synced note should include original, translation, and glossary");
  const zhOnlyNote = Exporter.buildBilingualNoteHTML(fakeItem, doc, {}, []);
  assert.ok(zhOnlyNote.includes("[Agent-Zotero] 原文精校") && zhOnlyNote.includes("Hello world."), "untranslated/Chinese docs should sync original-only note");
});

function resolvePython() {
  for (const bin of ["python3", "python", "py"]) {
    try {
      execFileSync(bin, ["-c", "import sys; print(sys.version_info[0])"], { stdio: "ignore" });
      return bin;
    } catch {}
  }
  throw new Error("No working Python interpreter found (tried python3, python, py)");
}

// 5. Python PyMuPDF extractor end-to-end test on a synthetic two-column PDF
await test("Python PyMuPDF extractor handles 2-column order, headers, hyphenation, and headings", () => {
  const py = resolvePython();
  const scriptPath = path.join(rootDir, "helper/extract_pdf.py");
  let hasFitz = false;
  try {
    execFileSync(py, ["-c", "import fitz"], { stdio: "ignore" });
    hasFitz = true;
  } catch (e) {
    hasFitz = false;
  }
  if (!hasFitz) {
    execFileSync(py, ["-m", "py_compile", scriptPath], { stdio: "inherit" });
    console.log("    (skipped live PyMuPDF run: fitz not installed)");
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-pdf-test-"));
  const pdfPath = path.join(tmpDir, "two_col.pdf");
  const jsonPath = path.join(tmpDir, "out.json");

  try {
    execFileSync(
      py,
      [
        "-c",
        `
import fitz
doc = fitz.open()
for pno in range(4):
    page = doc.new_page(width=595, height=842)
    # Repeated running header
    page.insert_text((50, 30), "Journal of Companion Reading", fontsize=8)
    if pno == 0:
        page.insert_text((50, 80), "Platform Governance Theory", fontsize=20, fontname="hebo")
        page.insert_text((50, 140), "1. Introduction", fontsize=13, fontname="hebo")
        page.insert_textbox(fitz.Rect(50, 165, 280, 320),
            "LEFT_COL_FIRST discusses organiza-\\ntional autonomy under algorithmic systems.", fontsize=10)
        page.insert_textbox(fitz.Rect(50, 340, 280, 480),
            "LEFT_COL_SECOND examines worker resistance and feedback loops.", fontsize=10)
        page.insert_textbox(fitz.Rect(315, 165, 545, 320),
            "RIGHT_COL_FIRST explains institutional embedding across cities.", fontsize=10)
        page.insert_textbox(fitz.Rect(315, 340, 545, 480),
            "RIGHT_COL_SECOND concludes with policy implications.", fontsize=10)
    else:
        page.insert_textbox(fitz.Rect(50, 120, 520, 260),
            f"Subsequent page {pno+1} narrative paragraph discussing findings.", fontsize=10)
doc.save(${JSON.stringify(pdfPath)})
doc.close()
`,
      ],
      { stdio: "inherit" },
    );

    execFileSync(py, [scriptPath, "--pdf", pdfPath, "--out", jsonPath], { stdio: "inherit" });
    const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    assert.equal(parsed.engine, "pymupdf");
    assert.equal(parsed.pages, 4);
    const fullText = parsed.blocks.map((b) => b.text).join("\n");
    // Running header stripped
    assert.ok(!fullText.includes("Journal of Companion Reading"), "Running header should be stripped");
    // Hyphenation repaired
    assert.ok(fullText.includes("organizational"), "Hyphenation should be repaired");
    // Two-column reading order preserved (LEFT before RIGHT)
    const idxL2 = fullText.indexOf("LEFT_COL_SECOND");
    const idxR1 = fullText.indexOf("RIGHT_COL_FIRST");
    assert.ok(idxL2 !== -1 && idxR1 !== -1 && idxL2 < idxR1, `Expected LEFT_COL_SECOND before RIGHT_COL_FIRST (got ${idxL2} vs ${idxR1})`);
    // Heading detected
    assert.ok(parsed.blocks.some((b) => b.type === "heading" && b.text.includes("Platform Governance")));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// 6. Strict Zotero 11 bootstrap.js sandbox test (NO AbortController / NO console globals!)
await test("bootstrap.js startup() registers prefs, sidebar, reader hooks, and item menu without AbortController/console", async () => {
  const calls = { prefsPane: null, section: null, readerEvents: [], menuAdded: false, prefsSet: 0 };
  const fakeMenu = {
    id: "zotero-itemmenu",
    children: [],
    appendChild(el) {
      this.children.push(el);
      calls.menuAdded = true;
    },
  };
  const fakeDoc = {
    getElementById: (id) => (id === "zotero-itemmenu" ? fakeMenu : null),
    createXULElement: (tag) => ({
      tag,
      attrs: {},
      classList: { add() {} },
      children: [],
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener() {},
      appendChild(c) { this.children.push(c); },
    }),
    createElementNS: (_ns, tag) => ({
      tag,
      attrs: {},
      style: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener() {},
    }),
  };
  let addedTab = null;
  const fakeWin = {
    document: fakeDoc,
    MozXULElement: { insertFTLIfNeeded: () => {} },
    Zotero_Tabs: {
      // Seed a broken tab with data: undefined to verify cleanup
      _tabs: [{ id: "tab-broken", type: "agent-zotero-reader", data: undefined }],
      add(tab) {
        this._tabs.push(tab);
        // Mirror Zotero 11 tabs.js _update() iterating ALL tabs and reading t.data.icon!
        for (const t of this._tabs) {
          if (!t.data || typeof t.data !== "object") {
            throw new TypeError("can't access property \"icon\", tab.data is undefined");
          }
          void t.data.icon;
        }
        addedTab = tab;
        return {
          id: "tab-test-1",
          container: {
            style: {},
            setAttribute() {},
            appendChild() {},
          },
        };
      },
      select() {},
      close() {},
    },
  };
  const prefStore = new Map();
  const fakeZotero = {
    initializationPromise: Promise.resolve(),
    uiReadyPromise: Promise.resolve(),
    Prefs: {
      get: (k) => prefStore.get(k),
      set: (k, v) => { prefStore.set(k, v); calls.prefsSet++; },
    },
    Profile: { dir: os.tmpdir() },
    DataDirectory: { dir: os.tmpdir() },
    Server: { port: 23119, Endpoints: {} },
    Libraries: { getAll: () => [], get: () => null, userLibraryID: 1, getType: () => "user", getName: () => "My Library" },
    logError: (e) => { throw e; },
    warn: () => {},
    debug: () => {},
    getMainWindow: () => fakeWin,
    getMainWindows: () => [fakeWin],
    PreferencePanes: {
      register: async (opts) => {
        if (!calls.prefsPanes) calls.prefsPanes = [];
        calls.prefsPanes.push(opts);
        calls.prefsPane = opts;
        return opts.id;
      },
    },
    ItemPaneManager: { registerSection: (opts) => { calls.section = opts; return opts.paneID; } },
    Reader: {
      registerEventListener: (type) => { calls.readerEvents.push(type); },
      unregisterEventListener: () => {},
    },
  };
  const bootScope = {
    Zotero: fakeZotero,
    Services: {
      io: { newURI: (u) => u },
      scriptloader: {
        loadSubScriptWithOptions: (url, { target }) => {
          const rel = url.replace("file:///mock/", "");
          const full = path.join(rootDir, "plugin", rel);
          vm.runInContext(fs.readFileSync(full, "utf8"), vm.createContext(target), { filename: full });
        },
        loadSubScript: () => { throw new Error("should use loadSubScriptWithOptions"); },
      },
    },
    ChromeUtils: {},
    IOUtils: {
      exists: async () => false,
      readUTF8: async () => "",
      writeUTF8: async () => {},
      makeDirectory: async () => {},
      remove: async () => {},
      stat: async () => ({ size: 0, lastModified: 0 }),
      getChildren: async () => [],
    },
    PathUtils: { join: (...parts) => path.join(...parts) },
    URL,
    TextDecoder,
    TextEncoder,
    fetch,
    setTimeout,
    clearTimeout,
    // Intentionally omit AbortController, console, Components to match strict Zotero 11 sandbox!
  };
  const bootCtx = vm.createContext(bootScope);
  vm.runInContext(fs.readFileSync(path.join(rootDir, "plugin/bootstrap.js"), "utf8"), bootCtx);
  await bootScope.startup(
    { id: "zotero-agent-mcp@yjy.dev", version: "0.99.0", rootURI: "file:///mock/" },
    1,
  );
  assert.ok(fakeZotero.AgentMCP, "Zotero.AgentMCP should be mounted");
  assert.ok(fakeZotero.AgentZotero, "Zotero.AgentZotero should be mounted");
  assert.equal(calls.prefsPanes.length, 2, "unified plugin should register both preference panes");
  assert.equal(calls.prefsPanes[0].id, "zotero-agent-mcp-prefs");
  assert.equal(calls.prefsPanes[1].id, "agent-zotero-prefs");
  assert.equal(fakeZotero.AgentZotero.rootURI, "file:///mock/agent-zotero/");
  assert.equal(fakeZotero.AgentZotero.getPrefs().pdfParser, "mineru");
  assert.equal(fakeZotero.AgentZotero.getPrefs().translateChunkChars, 0, "default should be unlimited");
  assert.equal(fakeZotero.AgentZotero.getPrefs().timeoutSeconds, 900, "default timeout should be 900s");
  assert.equal(fakeZotero.AgentZotero.getPrefs().maxContextChars, 0, "default context should be unlimited");
  assert.equal(fakeZotero.AgentZotero.getPrefs().extractImages, true, "default extractImages should be true");
  assert.equal(fakeZotero.AgentZotero.getPrefs().defaultViewMode, "side-by-side", "default view should be side-by-side");
  assert.equal(fakeZotero.AgentZotero.getPrefs().translateGlossaryFirst, true, "default auto glossary should be true");
  assert.equal(fakeZotero.AgentZotero.getPrefs().includeFulltextContext, true, "default include fulltext context should be true");
  assert.ok(fakeZotero.AgentZotero.getPrefs().translateSystemPrompt.includes("严守原文声称边界"), "should use paper-master-4ss translate prompt");
  assert.ok(fakeZotero.AgentZotero.getPrefs().explainSystemPrompt.includes("Toulmin"), "should use paper-master-4ss explain prompt");
  assert.ok(Object.keys(fakeZotero.AgentZotero.getPresets()).length >= 22, "Should expose expanded Zotero-Agent-matching CLI presets");
  const piSpec = Runner.buildCommandSpec({ backend: "pi", commandPath: "/mock/pi", model: "antigravity/gemini-4-helium", thinking: "xhigh", prompt: "hi" });
  assert.deepEqual(Array.from(piSpec.args), ["-p", "--no-session", "--mode", "json", "--model", "antigravity/gemini-4-helium", "--thinking", "xhigh"]);
  const claudeEffSpec = Runner.buildCommandSpec({ backend: "claude", commandPath: "/mock/claude", model: "opus", thinking: "high", prompt: "hi" });
  assert.ok(claudeEffSpec.args.includes("--effort") && claudeEffSpec.args[claudeEffSpec.args.indexOf("--effort") + 1] === "high");
  const codexEffSpec = Runner.buildCommandSpec({ backend: "codex", commandPath: "/mock/codex", thinking: "max", prompt: "hi" });
  assert.ok(codexEffSpec.args.includes("--effort") && codexEffSpec.args[codexEffSpec.args.indexOf("--effort") + 1] === "xhigh");
  const agyEffSpec = Runner.buildCommandSpec({ backend: "agy", commandPath: "/mock/agy", thinking: "off", prompt: "hi" });
  assert.ok(agyEffSpec.args.includes("--effort") && agyEffSpec.args[agyEffSpec.args.indexOf("--effort") + 1] === "none");
  const agyConflictSpec = Runner.buildCommandSpec({ backend: "agy", commandPath: "/mock/agy", model: "gemini-helium-low", thinking: "medium", prompt: "hi" });
  assert.ok(!agyConflictSpec.args.includes("--effort"), "agy model with embedded effort suffix must omit --effort");
  const agyNoSuffixSpec = Runner.buildCommandSpec({ backend: "agy", commandPath: "/mock/agy", model: "gemini-pro-orchestrator", thinking: "high", prompt: "hi" });
  assert.ok(agyNoSuffixSpec.args.includes("--effort") && agyNoSuffixSpec.args[agyNoSuffixSpec.args.indexOf("--effort") + 1] === "high");
  const piConflictSpec = Runner.buildCommandSpec({ backend: "pi", commandPath: "/mock/pi", model: "sonnet:high", thinking: "low", prompt: "hi" });
  assert.ok(!piConflictSpec.args.includes("--thinking"), "pi model with embedded :thinking suffix must omit --thinking");
  const piState = { text: "", sawDelta: false, error: "", status: "", thinkingChars: 0, completed: false };
  assert.equal(Runner.parsePiLine(JSON.stringify({ type: "message_update", assistantMessageEvent: { type: "toolcall_start", toolName: "mcp__zotero_agent__zotero_search" } }), piState), "");
  assert.equal(piState.status, "calling:mcp__zotero_agent__zotero_search");
  assert.equal(Runner.parsePiLine(JSON.stringify({ type: "message_update", assistantMessageEvent: { type: "thinking_delta", delta: "t" } }), piState), "");
  assert.equal(piState.status, "thinking");
  assert.equal(Runner.parsePiLine(JSON.stringify({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "你好" } }), piState), "你好");
  assert.equal(piState.text, "你好");

  const agySpec = Runner.buildCommandSpec({ backend: "agy", commandPath: "/mock/agy", prompt: "hi" });
  assert.ok(agySpec.args.includes("stream-json") && agySpec.stdinText.includes('"event":"user"'));
  const agyState = { text: "", sawDelta: false, error: "", status: "", completed: false };
  assert.equal(Runner.parseAgyLine(JSON.stringify({ event: "step_update", step_update: { step_type: "agent_response", text_delta: "神话" } }), agyState), "神话");
  assert.equal(agyState.text, "神话");

  const ocSpec = Runner.buildCommandSpec({ backend: "opencode", commandPath: "/mock/opencode", prompt: "hi" });
  assert.deepEqual(Array.from(ocSpec.args), ["run", "--archived", "--format", "json"]);
  const ocState = { text: "", error: "", completed: false };
  assert.equal(Runner.parseOpencodeLine(JSON.stringify({ type: "text", part: { text: "完成" } }), ocState), "完成");
  assert.equal(ocState.text, "完成");

  const zcodeSpec = Runner.buildCommandSpec({ backend: "zcode", commandPath: "/mock/zcode", prompt: "hi" });
  assert.ok(
    zcodeSpec.args.includes("-p") &&
      zcodeSpec.args.includes("--mode") &&
      zcodeSpec.args[zcodeSpec.args.indexOf("--mode") + 1] === "yolo" &&
      zcodeSpec.args.includes("--disallowed-tools") &&
      zcodeSpec.args[zcodeSpec.args.indexOf("--disallowed-tools") + 1].includes("ExitPlanMode") &&
      zcodeSpec.args[zcodeSpec.args.indexOf("--disallowed-tools") + 1].includes("Bash") &&
      zcodeSpec.args.includes("--output-format") &&
      zcodeSpec.args[zcodeSpec.args.indexOf("--output-format") + 1] === "stream-json" &&
      !zcodeSpec.args.includes("--json"),
    "zcode spec must use --mode yolo --disallowed-tools with stream-json and omit --json",
  );
  assert.ok(calls.prefsSet > 0, "default prefs should be written");
  assert.equal(calls.prefsPane?.id, "agent-zotero-prefs");
  assert.ok(calls.prefsPane?.src.startsWith("file:///mock/agent-zotero/prefs/preferences.xhtml"));
  assert.ok(calls.prefsPane?.image.endsWith("icons/prefs-64.png"));
  assert.equal(calls.section, null, "ItemPaneManager sidenav section should not be registered");
  assert.ok(calls.readerEvents.includes("renderTextSelectionPopup"));
  assert.ok(calls.readerEvents.includes("renderToolbar"));
  assert.ok(calls.readerEvents.includes("createViewContextMenu"));
  assert.ok(calls.menuAdded, "zotero-itemmenu entry should be attached");

  // Also test openMarkdownReader passes a valid data object to Zotero_Tabs.add()
  const fakeParent = {
    id: 42,
    key: "MOCKKEY1",
    isRegularItem: () => true,
    isAttachment: () => false,
    getAttachments: () => [43],
    getField: () => "Sample Paper",
  };
  const fakeAtt = {
    id: 43,
    key: "MOCKATT1",
    parentItemID: 42,
    isRegularItem: () => false,
    isAttachment: () => true,
    attachmentContentType: "application/pdf",
  };
  fakeZotero.Items = { get: (id) => (id === 42 ? fakeParent : fakeAtt) };
  await fakeZotero.AgentZotero.openMarkdownReader(fakeAtt);
  assert.equal(addedTab?.type, "agent-zotero-reader");
  assert.equal(addedTab?.data?.itemID, 42);
  assert.ok(!fakeWin.Zotero_Tabs._tabs.some((t) => t.id === "tab-broken"), "broken tab should be removed");
  const rBoot = fakeZotero.AgentZotero.getReaderBootstrap("MOCKKEY1");
  assert.ok(rBoot?.bridge && typeof rBoot.bridge.setEventListener === "function", "getReaderBootstrap should expose bridge");
  assert.equal(typeof rBoot.bridge.openAgentPanel, "function", "bridge should expose openAgentPanel");
  assert.equal(typeof rBoot.bridge.askInAgent, "function", "bridge should expose askInAgent");
  assert.equal(typeof rBoot.bridge.setAgentPanelWidth, "function", "bridge should expose setAgentPanelWidth");
  const readerHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.html"), "utf8");
  assert.ok(readerHtml.includes('id="btn-agent"'), "reader.html should have companion button");
  assert.ok(readerHtml.includes("<span>伴读</span>"), "btn-agent label should be 伴读");
  assert.ok(!readerHtml.includes('id="btn-summary"'), "reader.html should not have old summary button");
  assert.ok(!readerHtml.includes('id="explain-drawer"'), "reader.html should not duplicate explain-drawer");

  const agentHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.html"), "utf8");
  assert.ok(!agentHtml.includes('id="btn-open-md"'), "agent.html should remove 全文对照 header button");
  assert.ok(!agentHtml.includes('id="az-empty"'), "agent.html should remove splash empty state");
  assert.ok(agentHtml.includes('id="az-cli-icon"'), "agent.html should show active CLI icon in header");
  assert.ok(agentHtml.includes('id="az-center-icon"'), "agent.html should show centered active CLI icon when empty");
  assert.ok(agentHtml.includes('id="az-cli-name"'), "agent.html should show active CLI name");
  assert.ok(agentHtml.includes('id="az-scope"'), "agent.html should expose library scope selector");
  assert.ok(agentHtml.includes('id="btn-new-tab"') && agentHtml.includes('id="az-tabs"'), "agent.html should support multi-tab sessions");
  assert.ok(agentHtml.includes('id="az-model"') && agentHtml.includes('id="az-thinking"'), "agent.html should expose bottom-right model and thinking selectors");
  assert.ok(agentHtml.includes('placeholder="Enter 发送，Shift+Enter 换行"'), "input placeholder should keep only send/newline hint");
  assert.ok(readerHtml.includes('data-font-pick="song"') && readerHtml.includes('data-font-pick="kai"') && readerHtml.includes('data-font-pick="mono"'), "reader.html should offer richer font choices");
  assert.ok(readerHtml.includes('data-align-pick="left"') && readerHtml.includes('data-align-pick="right"') && readerHtml.includes('data-align-pick="center"') && readerHtml.includes('data-align-pick="justify"') && readerHtml.includes("两端对齐"), "reader.html should offer 4 alignment options ending with 两端对齐");
  assert.ok(!readerHtml.includes('id="mi-clean-local"') && !readerHtml.includes('id="mi-clean-ai"'), "manual clean menu items should be merged into automatic settings toggle");
  assert.ok(/id="az-chips"[^>]*\bhidden\b/.test(agentHtml), "agent.html should hide bottom quick chips in empty state");

  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  assert.ok(agentJs.includes("chips.hidden = !hasMsgs"), "agent.js should toggle chips visibility by message count");
  assert.ok(agentJs.includes("M8.086.457"), "codex should use verified LobeHub Codex SVG path");
  assert.ok(agentJs.includes("az-agy-0-"), "agy should use verified LobeHub Antigravity SVG mark");
  assert.ok(!agentJs.includes("az-prompt-fold") && !agentJs.includes("内置提示词"), "agent.js should render builtin prompt labels cleanly with matching user font and no 内置提示词 badge");
  assert.ok(agentJs.includes("resetModelsForBackendSwitch") && agentJs.includes("modelFetchSeq"), "agent.js should immediately clear and refresh models with race guard when switching agents");
  assert.ok(readerHtml.includes('id="btn-extract-glossary" class="zr-btn zr-btn-accent">抽取</button>') && !readerHtml.includes("CLI 自动抽取"), "glossary button should say 抽取 instead of CLI 自动抽取");
  assert.ok(sandbox.CLICompanionConstants.GLOSSARY_ZH_PROMPT, "should define Chinese concept explanation glossary prompt");
  assert.ok(readerHtml.includes('id="ref-return-pill"'), "reader.html should provide floating return pill for author-year jumps");
  const readerCssSrc = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");
  assert.ok(readerCssSrc.includes("minmax(0, 1fr) minmax(0, 1fr)"), "side-by-side grid must lock both columns to minmax(0, 1fr)");
  assert.ok(readerHtml.includes('id="view-mode-seg"') && readerHtml.includes('id="fn-popover"') && !readerHtml.includes('id="doc-meta"'), "reader.html should remove doc-meta for all papers and include fn-popover");
  const readerJsSrc = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  assert.ok(readerJsSrc.includes("buildReferenceMap") && readerJsSrc.includes("enhanceAuthorYearRefsInEl") && readerJsSrc.includes("extractNarrativeAuthor") && readerJsSrc.includes("returnToRefOrigin"), "reader.js should link parenthetical and narrative author-year citations to references with jump-back");
  assert.ok(readerJsSrc.includes("seg.hidden = skipDoc") && readerJsSrc.includes("buildFootnoteMap") && readerJsSrc.includes("enhanceFootnotesInEl"), "reader.js should hide view toggles on Chinese docs and render clickable footnote superscripts");
  // Safe HTML table sanitization (MinerU regression tables)
  const tblHtml = MD.renderMarkdown(
    '<table><tr><td rowspan="2" onclick="evil()">模型</td><td colspan="2">自变量<script>alert(1)</script></td></tr><tr><td>B</td><td>R2</td></tr></table>',
  );
  assert.ok(tblHtml.includes('<div class="cc-table-wrap"><table>'), "HTML table should render as real table wrapper");
  assert.ok(tblHtml.includes('rowspan="2"') && tblHtml.includes('colspan="2"'), "rowspan/colspan should be preserved");
  assert.ok(!tblHtml.includes("onclick") && !tblHtml.includes("<script"), "unsafe table attributes/scripts must be stripped");
  // MinerU CNKI corruption detection & sanitization
  const MinerU = sandbox.AgentZoteroMinerU;
  assert.ok(MinerU.isDocTextCorrupted({ blocks: [{ type: "paragraph", text: "本文通过对中国 年五城市调查资料的分析\x82经学者推动" }] }), "should detect missing CNKI year/control chars");
  assert.ok(!MinerU.isDocTextCorrupted({ blocks: [{ type: "paragraph", text: "本文通过对中国1999年五城市调查资料的分析，经学者推动，结论如下。" }] }), "clean Chinese prose should not be flagged");
  const cleaned = MinerU.sanitizeMineruText("２００９年<sub>：</sub><sup>“</sup>副作用<sup>”</sup> $^{①}$\x82");
  assert.equal(cleaned, "2009年：“副作用” ①", "sanitizeMineruText should unwrap bogus sub/sup punctuation, strip control chars, and normalize full-width alphanumerics");
  assert.equal(MD.renderInline("发现\\* 占 12\\% \\$100 \\*\\*\\*"), "发现* 占 12% $100 ***", "Markdown should unescape MinerU backslash escapes without triggering italic");
  assert.equal(MD.renderInline("vis-a\\`-vis \\'e \\\"u \\c{c}"), "vis-à-vis é ü ç", "Markdown should normalize prefix/postfix LaTeX diacritics");
  assert.equal(MinerU.sanitizeMineruText("vis-a\\`-vis \\'e \\\"u"), "vis-à-vis é ü", "sanitizeMineruText should normalize LaTeX diacritics");
  const tfStrip = MinerU.sanitizeMineruText("<sup>Taylor</sup> <sup>and</sup> <sup>Francis</sup> <sup>RAMA_A_404891.sgm</sup> <sup>10.1080/19</sup> <sup>Academy</sup> Abstract");
  assert.ok(!tfStrip.includes("RAMA_A_404891.sgm") && tfStrip.includes("Abstract"), "should strip publisher SGML margin <sup> watermark clusters");
  // Universal AI proofreading ops: set_type + split_block + truncation guardrail
  const opRes = MinerU.applyCleanOps(
    { blocks: [{ id: "b0001", page: 1, type: "footnote", text: "Ref A 2020\nRef B 2021" }, { id: "b0002", page: 1, type: "paragraph", text: "X".repeat(400) }] },
    [
      { action: "split_block", id: "b0001", items: [{ type: "reference", text: "Ref A 2020" }, { type: "reference", text: "Ref B 2021" }] },
      { action: "fix_text", id: "b0002", text: "oops", reason: "bad shrink" },
    ],
  );
  assert.equal(opRes.doc.blocks.length, 3, "split_block should expand glued entries into separate blocks");
  assert.equal(opRes.doc.blocks[0].type, "reference");
  assert.ok(sandbox.AgentZoteroRepairRules.TEXT_RULES.length >= 8, "repair-rules registry should preserve all reusable text rules");
  const skewFixed = sandbox.AgentZoteroRepairRules.applyTextRules(
    "<sub>Back</sub> <sub>at</sub> <sub>CCO</sub>: <sub>Prev</sub>i<sub>ous</sub> <sub>Efforts</sub> <sub>to</sub> <sub>Theor</sub>i<sub>ze</sub> <sub>Com</sub><sup>mun</sup>i<sup>cat</sup>i<sup>on</sup> <sup>as</sup> <sup>P</sup>i<sup>vota</sup>l",
  );
  assert.equal(skewFixed, "Back at CCO: Previous Efforts to Theorize Communication as Pivotal", "R008 should unwrap skewed prose sub/sup syllable runs");
  const arrHtml = MD.renderMathText(
    "\\begin{array}{r l} \\text { Effect   of   factor - augmenting   technologies   on   labor   demand } & = \\text { Productivity   effect } \\\\ & + \\text { Substitution   effect }. \\end{array}",
  );
  assert.ok(arrHtml.includes('<table class="cc-math-array">') && arrHtml.includes("Effect of factor-augmenting technologies on labor demand") && !arrHtml.includes("\\begin{array}"), "should render LaTeX array and \\text { ... } cleanly");
  // M002: MinerU whitespace between _/^/\frac/\mathcal/\sqrt and braces + \tag{A8} + \ln/\overline/\ell
  const eqA8 = MD.renderMathText("W _ {c} L _ {c} = \\sum_ {i \\in \\mathcal {I}} \\alpha s _ {c i} ^ {L} \\nu_ {i} P _ {c i} ^ {X ^ {1 - \\sigma}} Y _ {c}.\\tag{A8}");
  assert.ok(!eqA8.includes("{c}") && !eqA8.includes("\\mathcal") && !eqA8.includes("\\tag") && eqA8.includes("ℐ") && eqA8.includes("(A8)") && eqA8.includes("<sub>c</sub>"), "M002 should render spaced braces, \\mathcal, and \\tag{A8}");
  const eq1 = MD.renderMathText("X _ { c i } = \\nu _ { i } P _ { c i } ^ { X - \\sigma } Y _ { c } ,");
  assert.ok(!eq1.includes("{") && eq1.includes("X<sub>c i</sub>") && eq1.includes("<sup>X - σ</sup>"), "M002 should render MinerU X _ { c i } and P ^ { X - \\sigma } without leaked braces or stray spaces");
  const eqFrac = MD.renderMathText("\\ln \\frac { a } { b } + \\overline { x } + \\ell + Y ^ { \\ast }");
  assert.ok(eqFrac.includes("cc-frac") && eqFrac.includes("cc-overline") && eqFrac.includes("ℓ") && eqFrac.includes("∗") && !eqFrac.includes("\\"), "M002 should handle spaced \\frac, \\overline, \\ln, \\ell, \\ast");
  assert.equal(sandbox.AgentZoteroRepairRules.applyTextRules("Robots and Jobs: Evidence from US Labor <sub>Markets.</sub><sup>∗</sup>"), "Robots and Jobs: Evidence from US Labor Markets.∗", "R003+R009 should unwrap title word sub and U+2217 asterisk sup");
  assert.equal(opRes.doc.blocks[2].text.length, 400, "fix_text guardrail must reject catastrophic shrink of long body text");
  const recDoc = MinerU.reconcileMissingReferences(
    [
      { id: "b0001", page: 15, type: "heading", text: "REFERENCES" },
      { id: "b0002", page: 18, type: "heading", text: "BIOGRAPHICAL NOTE" },
      { id: "b0003", page: 18, type: "paragraph", text: "Author bio paragraph that must stay outside references." },
    ],
    "## REFERENCES\n\nChan, A. (2018) Labour NGOs.\n\nXu, Y. (2013) Labor NGOs.\n\n## BIOGRAPHICAL NOTE\n\nAuthor bio paragraph.",
  );
  assert.equal(recDoc.recoveredRefs, 2, "reconcileMissingReferences must recover refs even when BIOGRAPHICAL NOTE follows");
  assert.equal(recDoc.blocks[recDoc.blocks.length - 1].id, "b0003", "trailing BIOGRAPHICAL NOTE block ID must remain unchanged");
  const hless = MinerU.reconcileMissingReferences(
    [{ id: "b0001", page: 1, type: "paragraph", text: "Intro" }, { id: "b0002", page: 2, type: "paragraph", text: "Body" }],
    "P1\n\nP2\n\nP3\n\nP4\n\nP5\n\n[1] A. Author (2020) Title.\n\n[2] B. Author (2021) Title.\n\n[3] C. Author (2022) Title.\n\n[4] D. Author (2023) Title.\n\n[责任编辑:张三]",
  );
  assert.equal(hless.recoveredRefs, 4, "should recover headingless [1]..[N] bibliography without mis-tagging editor footer as a reference");
  const brkDoc = MinerU.reconcileMissingReferences(
    [{ id: "b0001", page: 7, type: "heading", text: "[参考文献]" }, { id: "b0002", page: 7, type: "heading", text: "English Title" }],
    "## [参考文献]\n\n[1] First Ref 2006.\n\n[2] Second Ref 2007.\n\n(作者单位:复旦大学) (责任编辑 方晋)\n\n# English Title\n\nAbstract here.",
  );
  assert.equal(brkDoc.recoveredRefs, 2, "should match bracketed [参考文献], stop reference tagging at affiliation marker, and keep trailing heading");
  // S006: Spaced CJK heading "参 考 文 献" + trailing non-heading journal TOC (FLR9ZEBD regression)
  const spacedDoc = MinerU.cleanParsedDoc(
    {
      engine: "mineru",
      pages: 9,
      totalPages: 9,
      blocks: [
        { id: "b0001", page: 7, type: "heading", level: 2, text: "参 考 文 献" },
        { id: "b0002", page: 7, type: "paragraph", text: "王学渊：浙江工商大学经济学院，杭州，310000" },
        { id: "b0003", page: 8, type: "paragraph", text: "Agricultural Insurance Supervision ... Deng Yi ( 49)" },
        { id: "b0004", page: 8, type: "paragraph", text: "Long TOC abstract paragraph block that previously caused betweenCount > 1 to skip recovery." },
      ],
    },
    {
      fullMd: "## 参 考 文 献\n\n1． Araral, E. World Development, 2009, 37(3): 687-697.\n\n2. Olson, M. 1965. The Logic of Collective Action.\n\n( 作者单位: 南京财经大学)\n\nAgricultural Insurance Supervision ... Deng Yi ( 49)\n\nLong TOC abstract paragraph block that previously caused betweenCount > 1 to skip recovery.",
      reindex: false,
    },
  );
  assert.equal(spacedDoc.blocks.filter((b) => b.type === "reference").length, 2, "S006 should recover refs under spaced 参 考 文 献 even with TOC blocks following");
  assert.ok(spacedDoc.blocks.some((b) => b.id === "b0002" && b.text.includes("王学渊")), "affiliation line must stay intact");
  // S006: Bilingual heading with HTML sub tags (KHDY6T8Q regression)
  assert.equal(sandbox.AgentZoteroRepairRules.isReferenceHeading("参考文献（R<sub>e</sub>f<sub>erences</sub>）"), true);
  // S007: Inline glued REFERENCES without # heading (LDSIJWWS regression)
  const inlineRefDoc = MinerU.reconcileMissingReferences(
    [
      { id: "b0001", page: 30, type: "heading", text: "Acknowledgments" },
      { id: "b0002", page: 30, type: "paragraph", text: "We thank our reviewers for guidance." },
      { id: "b0003", page: 39, type: "paragraph", text: "Isidore, C." },
      { id: "b0004", page: 49, type: "heading", text: "Authors’ Biographies" },
    ],
    "## Acknowledgments\n\nWe thank our reviewers for guidance.\n\nREFERENCES Abraham, M., T. L. Botelho 2024 Academy of Management.\n\nIsidore, C. 2020 CNN Business report on worker cooperatives.\n\n## Authors’ Biographies\n\nAuthor bio.",
  );
  assert.equal(inlineRefDoc.blocks.filter((b) => b.type === "reference").length, 2, "S007 should recover inline REFERENCES entries and replace orphan stub");
  assert.ok(inlineRefDoc.blocks[inlineRefDoc.blocks.length - 1].text === "Authors’ Biographies", "should anchor before Authors’ Biographies");
  // S007: Continuation append order (836ULNPN regression: keep p.15 refs before p.16 full.md refs)
  const contDoc = MinerU.reconcileMissingReferences(
    [
      { id: "b0001", page: 15, type: "heading", text: "参考文献：" },
      { id: "b0002", page: 15, type: "reference", text: "边燕杰, 2010, 《关系社会学及其学科地位》, 《西安交通大学学报》。" },
      { id: "b0003", page: 17, type: "heading", text: "How to Explain" },
    ],
    "## 参考文献：\n\nBurt, Ronald S. 2000. Network Structure. Research in Org Behavior.\n\nGranovetter, Mark S. 1973. Strength of Weak Ties. AJS 78: 1360.\n\n# How to Explain\n\nAbstract.",
  );
  const contRefs = contDoc.blocks.filter((b) => b.type === "reference");
  assert.equal(contRefs.length, 3);
  assert.ok(contRefs[0].text.includes("边燕杰") && contRefs[1].text.includes("Burt"), "should append p.16 continuation refs after existing p.15 refs");
  // S008: contentListToBlocks unknown type & zero-drop missing markdown chunk fallback
  const unknownCl = MinerU.contentListToBlocks(
    [
      { type: "text", text: "Title", text_level: 1, page_idx: 0 },
      { type: "ref_text", text: "Meyer, J. 1977. Institutionalized Organizations. AJS.", page_idx: 1 },
      { type: "discarded", text: "A very substantial dropped paragraph that should still be preserved so readers never lose real content.", page_idx: 2 },
    ],
    {},
    "",
    3,
  );
  assert.equal(unknownCl.blocks.filter((b) => b.type === "reference").length, 1, "unknown ref_text type must be salvaged as reference");
  assert.ok(unknownCl.blocks.some((b) => b.text.includes("substantial dropped paragraph")), "discarded long prose must not be silently dropped");
  const missRecovered = MinerU.reconcileMissingMarkdownChunks(
    [{ id: "b0001", page: 1, type: "paragraph", text: "Opening intro paragraph present in the document already." }],
    "Opening intro paragraph present in the document already.\n\nThis entire section paragraph was silently dropped by content_list extraction and exceeds one hundred and forty normalized characters so the zero-drop safety net must restore it right after the anchor.",
    [],
  );
  assert.equal(missRecovered.recoveredMissing, 1, "zero-drop net should restore substantial missing full.md chunks");
  assert.equal(sandbox.CLICompanionConstants.DEFAULT_PREFS.mineruIsOcr, true, "MinerU OCR should default to true to protect CNKI PDFs");
  assert.ok(agentJs.includes("jumpToBlock"), "agent.js should jump to block in 全文 view");

  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(companionJs.includes("getEffectiveQuickPromptById"), "selection explain/translate should reuse unified QUICK_PROMPTS");
  assert.ok(companionJs.includes("_repair-history.jsonl"), "AI proofreading should persist discovered repair ops");
  assert.ok(!companionJs.includes("中文文献，无需翻译"), "companion.js should not emit redundant 中文文献，无需翻译 banner");
  assert.equal(sandbox.CLICompanionConstants.DEFAULT_PREFS.defaultFontSize, 24, "default font size should be 24");
  assert.equal(sandbox.CLICompanionConstants.DEFAULT_PREFS.readerColGap, 20, "default column gap should be 20px");
  assert.ok(!companionJs.includes("已自动保存双语译文至条目下"), "should remove auto-save bilingual toast message");
  assert.ok(!companionJs.includes('"全文对照"') && !companionJs.includes('"全文双语对照"'), "labels should be renamed to 全文");
  assert.ok(companionJs.includes("ensurePreparedInBackground"), "should trigger background parse and translation");

  const prefsXhtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.xhtml"), "utf8");
  assert.ok(prefsXhtml.includes('id="az-enabled"'), "prefs should expose enable service checkbox");
  assert.ok(prefsXhtml.includes('id="az-autosave-item"'), "prefs should expose auto-save translation checkbox");
  assert.ok(prefsXhtml.includes('id="az-version"'), "prefs should keep version chip");
  assert.ok(prefsXhtml.includes('id="az-status"'), "prefs should keep running status pill");
  assert.ok(prefsXhtml.includes('id="az-path"'), "prefs should show clean CLI path line");
  assert.ok(prefsXhtml.includes('id="az-mineru-model"') && prefsXhtml.includes('id="az-mineru-lang"') && prefsXhtml.includes('id="az-mineru-ocr"'), "prefs should expose official MinerU options");
  assert.ok(prefsXhtml.includes('id="az-auto-clean"'), "prefs should expose merged auto clean & AI proofread toggle");
  assert.ok(prefsXhtml.includes('id="az-sum-prompt"') && prefsXhtml.includes('id="az-qp-select"') && prefsXhtml.includes('id="az-qp-text"'), "prefs should allow editing built-in summary and quick prompts");
  assert.ok(prefsXhtml.includes("Agent 伴读") && !prefsXhtml.includes("CLI 伴读"), "prefs heading should say Agent 伴读");
  const prefsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.js"), "utf8");
  assert.ok(prefsJs.includes("更多客户端（") && !prefsJs.includes("更多 CLI（"), "prefs toggle should say 更多客户端");
  assert.ok(sandbox.POPUP_CSS_SRC.includes("color: #111111 !important") && sandbox.POPUP_CSS_SRC.includes("color: #ffffff !important"), "toolbar/popup buttons should be monochrome black/white");
  assert.ok(!/b91c1c|0f766e|cc2936|ffe4e6|ccfbf1/i.test(sandbox.POPUP_CSS_SRC), "toolbar/popup CSS must have zero color tints");
  assert.ok(!companionJs.includes("mdBtn.title =") && !companionJs.includes("chatBtn.title ="), "toolbar/popup buttons must not have hover tooltip text");
  assert.equal(fakeZotero.AgentZotero.getPrefs().autoCleanMarkdown, true, "autoCleanMarkdown should default to true");
  assert.ok(prefsXhtml.includes("min-width: 132px;"), "prefs name column width should match Zotero-Agent");
  assert.ok(prefsXhtml.includes(".az-badge.warn { color: #bf8700;"), "prefs warn badge should match Zotero-Agent amber");
  assert.ok(prefsXhtml.includes(".az-badge.bad"), "prefs should include Zotero-Agent bad badge style");
  assert.ok(prefsXhtml.includes('class="az-manual"'), "prefs custom CLI should match Zotero-Agent dashed manual card");
  assert.ok(prefsXhtml.includes('<description id="az-test-result"/>'), "prefs test result should match Zotero-Agent");
  assert.ok(prefsXhtml.includes(">v—</html:span>"), "prefs version chip should hydrate dynamically like Zotero-Agent");
  assert.ok(!prefsXhtml.includes('id="az-zam-badge"'), "prefs should remove Zotero-Agent badge");
  assert.ok(!prefsXhtml.includes('id="az-subtitle"'), "prefs should remove old prefixed subtitle");
  assert.ok(!prefsXhtml.includes('id="az-chunk-chars"'), "prefs should remove 单批字数 input");
  assert.ok(!prefsXhtml.includes('id="az-max-pages"'), "prefs should remove 页数 input");

  const aBoot = await fakeZotero.AgentZotero.getAgentBootstrap();
  assert.ok(aBoot?.bridge && typeof aBoot.bridge.setEventListener === "function", "getAgentBootstrap should expose bridge");
  assert.equal(typeof aBoot.bridge.setLibraryScope, "function", "agent bridge should expose setLibraryScope");
  assert.equal(typeof aBoot.bridge.jumpToBlock, "function", "agent bridge should expose jumpToBlock");
  assert.equal(typeof aBoot.bridge.jumpToItem, "function", "agent bridge should expose jumpToItem");
  assert.equal(typeof aBoot.bridge.createSession, "function", "agent bridge should expose createSession");
  assert.equal(typeof aBoot.bridge.switchSession, "function", "agent bridge should expose switchSession");
  assert.equal(typeof aBoot.bridge.closeSession, "function", "agent bridge should expose closeSession");
  assert.equal(typeof aBoot.bridge.listModels, "function", "agent bridge should expose listModels");
  assert.equal(typeof aBoot.bridge.setModelForBackend, "function", "agent bridge should expose setModelForBackend");
  assert.equal(typeof aBoot.bridge.setThinkingForBackend, "function", "agent bridge should expose setThinkingForBackend");
  assert.ok(Array.isArray(aBoot.sessions), "agent bootstrap should expose sessions list");
  assert.ok("citeIndex" in aBoot, "agent bootstrap should expose citeIndex");
  assert.equal(aBoot.font, "serif", "agent bootstrap should sync reader font");
  assert.ok(aBoot.fontSize >= 10 && aBoot.lineHeight >= 1.1, "agent bootstrap should sync typography");
  assert.equal(typeof aBoot.customTemplate, "string", "agent bootstrap should include customTemplate for initial icon");

  // Verify Zotero-Agent detection, service toggle, and cross-paper library context
  fakeZotero.AgentMCP = { version: "0.9.0" };
  const zamStatus = fakeZotero.AgentZotero.getZoteroAgentStatus();
  assert.equal(zamStatus.installed, true);
  assert.equal(zamStatus.version, "0.9.0");
  assert.equal(fakeZotero.AgentZotero.setEnabled(false), false);
  assert.equal(fakeZotero.AgentZotero.isEnabled(), false);
  assert.equal(fakeZotero.AgentZotero.setEnabled(true), true);

  const manySiblings = Array.from({ length: 75 }, (_, i) => ({
    id: 200 + i,
    key: `SIB${i}`,
    libraryID: 1,
    isRegularItem: () => true,
    getField: (f) =>
      f === "title"
        ? `Institutional Paper #${i}`
        : f === "date"
        ? "2020"
        : f === "abstractNote"
        ? "Explores institutional myths in depth."
        : "",
    getCreators: () => [{ lastName: `Author${i}` }],
    getTags: () => [{ tag: "institutionalism" }],
    getCollections: () => [7],
    getNotes: () => [],
    getAttachments: () => [],
  }));
  fakeParent.libraryID = 1;
  fakeParent.getCollections = () => [7];
  fakeZotero.Collections = {
    get: () => ({ key: "COL7ABCD", name: "组织社会学", getChildItems: () => [fakeParent, ...manySiblings] }),
  };
  fakeZotero.Items.getAll = async () => [fakeParent, ...manySiblings];

  // With Zotero-Agent MCP enabled: must return lightweight MCP callback directive (never dump fulltext!)
  prefStore.set("zotero-agent-mcp.enabled", true);
  const colCtx = await fakeZotero.AgentZotero.buildLibraryContext(fakeParent, "institutional myths", "collection");
  assert.ok(colCtx.includes("zotero-agent MCP") && colCtx.includes('collection: "COL7ABCD"'), "collection scope should emit MCP callback directive");
  assert.ok(colCtx.includes('scope="collection"') && colCtx.length < 1000, "MCP directive must stay tiny");
  assert.ok(!colCtx.includes("Explores institutional myths in depth."), "must not inline bulk abstracts into prompt");
  const libCtx = await fakeZotero.AgentZotero.buildLibraryContext(fakeParent, "institutional myths", "library");
  assert.ok(libCtx.includes("zotero-agent MCP") && libCtx.includes('scope="search"') && libCtx.length < 1000, "library scope should emit tiny MCP directive");

  // Without Zotero-Agent MCP: strictly bounded compact metadata fallback (<= 10000 chars)
  prefStore.set("zotero-agent-mcp.enabled", false);
  const fallbackCtx = await fakeZotero.AgentZotero.buildLibraryContext(fakeParent, "institutional myths", "library");
  assert.ok(fallbackCtx.includes("zotero-agent MCP 未启用") && fallbackCtx.length <= 10500, "fallback must stay compact");
  assert.ok(!fallbackCtx.includes("Explores institutional myths in depth."), "fallback must omit long abstracts/fulltext");
  prefStore.set("zotero-agent-mcp.enabled", true);
});

// 7. Verify built unified XPI structure
await test("Built unified .xpi contains both Zotero-Agent and Agent-Zotero modules", () => {
  const xpiPath = path.join(rootDir, "build", "zotero-agent-zotero.xpi");
  assert.ok(fs.existsSync(xpiPath), "XPI file missing");
  const listOut = execFileSync(
    resolvePython(),
    [
      "-c",
      `
import zipfile, json
with zipfile.ZipFile(${JSON.stringify(xpiPath)}) as z:
    names = z.namelist()
    m = json.loads(z.read("manifest.json"))
    print(json.dumps({"names": names, "manifest": m}))
`,
    ],
    { encoding: "utf8" },
  );
  const { names, manifest } = JSON.parse(listOut);
  const zApp = manifest.applications?.zotero || {};
  assert.equal(manifest.name, "Zotero-Agent-Zotero");
  const pkgVersion = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")).version;
  assert.equal(manifest.version, pkgVersion);
  assert.equal(zApp.id, "zotero-agent-mcp@yjy.dev");
  assert.ok(zApp.update_url, "Zotero 11 requires applications.zotero.update_url");
  assert.equal(new URL(zApp.update_url).protocol, "https:");
  assert.ok(zApp.strict_min_version && !zApp.strict_min_version.includes("*"));
  assert.equal(zApp.strict_max_version, "11.*");
  for (const required of [
    "manifest.json",
    "bootstrap.js",
    "zotero-agent-mcp.js",
    "prefs.xhtml",
    "prefs.js",
    "bridge-source.js",
    "skill-source.js",
    "clients-source.js",
    "icons/icon-48.png",
    "icons/icon-96.png",
    "icons/addon-split.svg",
    "icons/prefs-32.png",
    "icons/prefs-64.png",
    "locale/zh-CN/agent-zotero.ftl",
    "locale/en-US/agent-zotero.ftl",
    "agent-zotero/icons/icon.svg",
    "agent-zotero/icons/icon-16.svg",
    "agent-zotero/icons/icon-20.svg",
    "agent-zotero/icons/prefs-32.png",
    "agent-zotero/icons/prefs-64.png",
    "agent-zotero/icons/icon-48.png",
    "agent-zotero/icons/icon-96.png",
    "agent-zotero/prefs/preferences.xhtml",
    "agent-zotero/prefs/preferences.js",
    "agent-zotero/prefs/preferences.css",
    "agent-zotero/content/reader.html",
    "agent-zotero/content/reader.css",
    "agent-zotero/content/reader.js",
    "agent-zotero/content/agent.html",
    "agent-zotero/content/agent.css",
    "agent-zotero/content/agent.js",
    "agent-zotero/content/sidebar.css",
    "agent-zotero/content/pdf-selection-popup.css",
    "agent-zotero/core/constants.js",
    "agent-zotero/core/prefs.js",
    "agent-zotero/core/markdown.js",
    "agent-zotero/core/cache.js",
    "agent-zotero/core/repair-rules.js",
    "agent-zotero/core/mineru.js",
    "agent-zotero/core/python-extractor-source.js",
    "agent-zotero/core/popup-css-source.js",
    "agent-zotero/core/cli-runner.js",
    "agent-zotero/core/pdf-parser.js",
    "agent-zotero/core/chunker.js",
    "agent-zotero/core/exporter.js",
    "agent-zotero/core/companion.js",
  ]) {
    assert.ok(names.includes(required), `Missing ${required} inside XPI`);
  }
});

// 8. MinerU Markdown -> structured bilingual blocks
await test("MinerU markdownToBlocks parses headings, math, tables, and images", () => {
  const md = [
    "# Paper Title",
    "",
    "Intro paragraph.",
    "",
    "$$E = mc^2$$",
    "",
    "<table><tr><td>A</td><td>B</td></tr></table>",
    "",
    "![Fig](file:///tmp/x.png)",
  ].join("\n");
  const parsed = sandbox.AgentZoteroMinerU.markdownToBlocks(md, 5);
  assert.equal(parsed.engine, "mineru");
  assert.equal(parsed.totalPages, 5);
  assert.equal(parsed.hasTables, true);
  assert.equal(parsed.titleGuess, "Paper Title");
  assert.equal(parsed.blocks.length, 5);
  assert.equal(parsed.blocks[0].type, "heading");
  assert.equal(parsed.blocks[3].type, "table");
  assert.equal(parsed.blocks[4].type, "figure");

  // Also verify content_list.json exact page_idx -> 1-indexed page mapping
  const clDoc = sandbox.AgentZoteroMinerU.contentListToBlocks(
    [
      { type: "text", text: "Abstract", text_level: 1, page_idx: 0 },
      { type: "text", text: "Body on page 3", page_idx: 2 },
      { type: "equation", text: "y = ax + b", page_idx: 3 },
      { type: "table", table_caption: ["Table 1"], table_body: "<table><tr><td>1</td></tr></table>", page_idx: 4 },
      { type: "image", img_path: "images/fig1.png", image_caption: ["Fig 1"], page_idx: 5 },
    ],
    { "fig1.png": "file:///tmp/fig1.png" },
    "",
    6,
  );
  assert.equal(clDoc.engine, "mineru");
  assert.equal(clDoc.totalPages, 6);
  assert.equal(clDoc.blocks[0].type, "heading");
  assert.equal(clDoc.blocks[1].page, 3);
  assert.equal(clDoc.blocks[2].page, 4);
  assert.equal(clDoc.blocks[3].type, "table");
  assert.ok(clDoc.blocks[4].md.includes("file:///tmp/fig1.png"));

  // Verify MinerU list/reference/header/footer/page_number handling, split merge, and AI ops
  const dirtyCl = sandbox.AgentZoteroMinerU.contentListToBlocks(
    [
      { type: "header", text: "American Journal of Sociology", page_idx: 0 },
      { type: "text", text: "Paper Title", text_level: 1, page_idx: 0 },
      { type: "text", text: "American Journal of Sociology", text_level: 2, page_idx: 1 },
      { type: "text", text: "Organizations adopt myths to secure legiti-", page_idx: 1 },
      { type: "text", text: "macy and external resources.", page_idx: 1 },
      { type: "text", text: "American Journal of Sociology", text_level: 2, page_idx: 2 },
      { type: "page_number", text: "342", page_idx: 2 },
      { type: "list", list_items: ["Point A", "Point B"], page_idx: 2 },
      { type: "text", text: "REFERENCES", text_level: 2, page_idx: 3 },
      { type: "list", sub_type: "ref_text", list_items: ["Meyer 1977.", "Weber 1947."], page_idx: 3 },
    ],
    {},
    "",
    4,
    { publicationTitle: "American Journal of Sociology" },
  );
  assert.ok(!dirtyCl.blocks.some((b) => b.text.includes("American Journal of Sociology")), "running headers should be stripped");
  assert.ok(!dirtyCl.blocks.some((b) => b.text === "342"), "page number should be stripped");
  assert.ok(dirtyCl.blocks.some((b) => b.text.includes("legitimacy and external resources.")), "split hyphenated paragraph should be merged");
  assert.ok(dirtyCl.blocks.some((b) => b.type === "list" && b.md.includes("- Point A")), "body list should be preserved");
  assert.equal(dirtyCl.blocks.filter((b) => b.type === "reference").length, 2, "references should be preserved as reference blocks");
  assert.equal(Chunker.isTranslatableBlock(dirtyCl.blocks.find((b) => b.type === "reference")), false, "references should skip auto translation");

  // Verify recovery from full.md when content_list dropped references
  const staleDoc = {
    engine: "mineru",
    pages: 2,
    totalPages: 2,
    blocks: [
      { id: "b0001", page: 1, type: "heading", level: 1, text: "Title", md: "# Title" },
      { id: "b0002", page: 2, type: "heading", level: 2, text: "REFERENCES", md: "## REFERENCES" },
    ],
  };
  const recovered = sandbox.AgentZoteroMinerU.cleanParsedDoc(staleDoc, {
    fullMd: "# Title\n\n## REFERENCES\n\nMeyer, J. 1977. Myths.\n\nWeick, K. 1976. Loosely Coupled.",
    reindex: false,
  });
  assert.equal(recovered.cleanStats.recoveredRefs, 2, "should recover missing refs from full.md");
  assert.equal(recovered.blocks.filter((b) => b.type === "reference").length, 2);

  // Verify AI clean patch application
  const { doc: patched, applied } = sandbox.AgentZoteroMinerU.applyCleanOps(recovered, [
    { action: "fix_text", id: "b0001", text: "Fixed Title" },
  ]);
  assert.equal(applied, 1);
  assert.equal(patched.blocks[0].text, "Fixed Title");

  // Verify Chinese numeric & author-year reference mapping (93LRUT7Y grouped [4]..[16], FLR9ZEBD end-of-line year)
  const readerSrc = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  assert.ok(readerSrc.includes("enhanceNumericRefsInEl") && readerSrc.includes("extractLeadingRefNums"), "reader.js should support numeric citation jumps");
  assert.ok(readerSrc.includes("cc-num-ref-sup") && !readerSrc.includes("if (isSup) {\n          const sup ="), "reader.js should render all matched numeric citation links as superscripts");
  const extractFn = (name) => {
    const idx = readerSrc.indexOf(`  function ${name}(`);
    let d = 0, s = false;
    for (let i = idx; i < readerSrc.length; i++) {
      if (readerSrc[i] === "{") { d++; s = true; }
      else if (readerSrc[i] === "}" && --d === 0 && s) return readerSrc.slice(idx, i + 1);
    }
    throw new Error("fn missing: " + name);
  };
  const rCtx = vm.createContext({});
  vm.runInContext(
    ["extractLeadingRefNums", "foldLatin", "buildReferenceMap", "getAcronym", "scoreCandidate", "lookupReference"].map(extractFn).join("\n") +
      "\nglobalThis.R = { buildReferenceMap, lookupReference };",
    rCtx,
  );
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const MinerU = sandbox.AgentZoteroMinerU;
  assert.ok(!companionJs.includes("title: `AZ · "), "Zotero tab title must not have AZ · prefix");
  assert.ok(companionJs.includes('b.type === "table"') && companionJs.includes("rawDoc"), "AI clean must skip table blocks and pass rawDoc for table restoration");
  const agentCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.css"), "utf8");
  assert.ok(agentCss.includes("--ui-size: clamp(10px, calc(var(--font-size) - 8px), 12px);"), "all sidebar UI chrome should unify to the compact 12px selector font size");
  assert.ok(agentCss.includes("--ui-meta-size: var(--ui-size);"), "sidebar meta and selector controls should share unified --ui-size");
  assert.ok(companionJs.includes("pendingQuote:") && companionJs.includes('"引用"'), "openAgentPanel and PDF selection popup should support quoting into sidebar");
  assert.ok(companionJs.includes('"backend-changed"') && readerSrc.includes('type === "backend-changed"') && readerSrc.includes("btn-sel-quote"), "backend live-sync and reader selection quote button should be wired");
  assert.ok(MD.renderMarkdown("<table><tr><td> $R^2$ </td><td>0.204***(0.051)</td></tr></table>").includes("<sup>2</sup>") && MD.renderMarkdown("<table><tr><td> $R^2$ </td><td>0.204***(0.051)</td></tr></table>").includes("0.204***(0.051)"), "sanitizeHtmlTable should render cell math without breaking significance stars");
  const guardedTableDoc = MinerU.applyCleanOps(
    {
      blocks: [
        { id: "t1", page: 9, type: "table", text: "表2 变量 模型1", md: "**表2**\n\n<table><tr><td>变量</td><td>模型1</td></tr><tr><td>收入</td><td>0.204</td></tr></table>" },
      ],
    },
    [
      { action: "fix_text", id: "t1", text: "表2 变量 模型1 收入 0.204" },
      { action: "drop", id: "t1" },
    ],
  );
  assert.ok(guardedTableDoc.doc.blocks.length === 1 && guardedTableDoc.doc.blocks[0].md.includes("<table>"), "applyCleanOps must refuse to flatten or drop structured HTML tables");
  const restoredTbl = MinerU.restoreFlattenedTables(
    [{ id: "t1", page: 9, type: "table", text: "表2 新就业形态 变量 模型1 个人年职业收入 0.204", md: "表2 新就业形态 变量 模型1 个人年职业收入 0.204" }],
    "",
    { blocks: [{ id: "t1", page: 9, type: "table", text: "表2 新就业形态", md: "**表2 新就业形态**\n\n<table><tr><td>变量</td><td>模型1</td></tr><tr><td>个人年职业收入</td><td>0.204</td></tr></table>" }] },
  );
  assert.equal(restoredTbl.restoredTables, 1, "restoreFlattenedTables must recover HTML table from doc.raw.json");
  assert.ok(restoredTbl.blocks[0].md.includes("<table>"));

  const rm = rCtx.R.buildReferenceMap([
    { id: "r1", type: "reference", text: "[4][11][12][13][14][15][16]Perri 6. Towards Holistic Governance 2002." },
    { id: "r2", type: "reference", text: "11. Naidu S. C. Heterogeneity and Collective Management: Evidence from Common Forests in Himachal Pradesh, India. World Development, 37(3): 676-686, 2009" },
    { id: "r3", type: "reference", text: "13. Rokkan A. I.; Buvik A. Inter-firm Cooperation and the Problem of Free-riding Behavior: an Empirical Study of Voluntary Retail Chains. Journal of Purchasing and Supply Management, 2003, 9(5): 247-256" },
    { id: "r4", type: "reference", text: "15. 马彦丽，孟彩英. 我国农民专业合作社的双重委托代理关系. 农业经济问题，2008(5): 55-60" },
    { id: "r5", type: "reference", text: "Brynjolfsson, Erik, and Andrew McAfee. 2014. The Second Machine Age: Work, Progress, and Prosperity in a Time of Brilliant Technologies. New York: W. W. Norton & Company." },
    { id: "r6", type: "reference", text: "Bloom, Nicholas, Mirko Draca, and John Van Reenen. 2015. Trade Induced Technical Change." },
    { id: "r7", type: "reference", text: "Baumol, William J. 1967. Macroeconomics of Unbalanced Growth. American Economic Review." },
    { id: "r8", type: "reference", text: "Frey, Carl Benedikt, and Michael A. Osborne. 2013. The Future of Employment." },
  ]);
  assert.equal(rm.byNum.get(15)?.id, "r1", "grouped [4][11]..[16] entry must resolve [15]");
  assert.equal(rCtx.R.lookupReference(rm, "Naidu", "2009")?.id, "r2", "must find year at end of long reference past char 140");
  assert.equal(rCtx.R.lookupReference(rm, "Rokkan ＆ Bu-vik", "2003")?.id, "r3", "must match fullwidth ampersand and hyphenated surname");
  assert.equal(rCtx.R.lookupReference(rm, "马彦丽、孟彩英", "2008")?.id, "r4", "must match numbered Chinese reference");
  assert.equal(rCtx.R.lookupReference(rm, "MIT scholars Erik Brynjolfsson and Andrew McAfee", "2014")?.id, "r5", "must match full-name co-authors with role prefix");
  assert.equal(rCtx.R.lookupReference(rm, "Bloom, Draca and Van Reenen", "2015")?.id, "r6", "must match 3 authors with particle surname");
  assert.equal(rCtx.R.lookupReference(rm, "Baumol’s", "1967")?.id, "r7", "must match possessive author name");
  assert.equal(rCtx.R.lookupReference(rm, "Carl Frey and Michael Osborne", "2013")?.id, "r8", "must match full-name co-authors");
});

await test("PDF annotations read Zotero 7-11 Item[] objects, direct properties, regular items, and numeric IDs", async () => {
  const mcpCode = fs.readFileSync(path.join(rootDir, "plugin/zotero-agent-mcp.js"), "utf8");
  const companionCode = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");

  // 1. Verify Zotero-Agent annotationsJSON + getPDFAnnotations inside a mock Zotero 7-11 runtime
  const makeAnnItem = ({ key, parentItemID, type, text, comment, color, pageLabel, position, sortIndex }) => ({
    key,
    id: Math.floor(Math.random() * 100000) + 1000,
    deleted: false,
    parentItemID,
    annotationType: type,
    annotationText: text,
    annotationComment: comment,
    annotationColor: color,
    annotationPageLabel: pageLabel,
    annotationPosition: position,
    annotationSortIndex: sortIndex,
    dateModified: "2026-12-24 13:50:00",
    getField() {
      throw new Error("Invalid field 'annotationType'");
    },
  });
  const ann1 = makeAnnItem({
    key: "FHPABLLZ",
    parentItemID: 7516,
    type: "highlight",
    text: "合作社是农业产业化经营的重要组织形式，但因固有的集体产权特征，社员搭便车激励始终存在。",
    comment: "核心观点",
    color: "#ffd400",
    pageLabel: "6",
    position: '{"pageIndex":5,"rects":[[81.9,225.76,286.93,237.57]]}',
    sortIndex: "00005|000604|00000",
  });
  const ann2 = makeAnnItem({
    key: "XK84BQFR",
    parentItemID: 7516,
    type: "highlight",
    text: "合作社是农业产业化经营的重要组织形式，但因固有的集体产权特征，社员搭便车激励始终存在。",
    comment: "1",
    color: "#ffd400",
    pageLabel: "6",
    position: '{"pageIndex":5,"rects":[[81.9,225.76,286.93,237.57]]}',
    sortIndex: "00005|000604|00001",
  });
  const attObj = {
    key: "ATT7516X",
    id: 7516,
    deleted: false,
    isRegularItem: () => false,
    isAttachment: () => true,
    isFileAttachment: () => true,
    loadAllData: async () => {},
    getAnnotations: () => [ann1, ann2], // Zotero 7-11 returns Zotero.Item[] objects by default!
  };
  const attLegacy = {
    key: "ATTLEGA1",
    id: 8888,
    deleted: false,
    isRegularItem: () => false,
    isAttachment: () => true,
    isFileAttachment: () => true,
    loadAllData: async () => {},
    getAnnotations: () => [ann1.id], // Legacy numeric-ID return shape
  };
  const parentObj = {
    key: "FLR9ZEBD",
    id: 7226,
    libraryID: 1,
    deleted: false,
    isRegularItem: () => true,
    isAttachment: () => false,
    getAttachments: () => [7516],
    getAnnotations: () => {
      throw new Error("getAnnotations() can only be called on file attachments");
    },
  };
  const itemMap = new Map([
    [7226, parentObj],
    [7516, attObj],
    [8888, attLegacy],
    [ann1.id, ann1],
    [ann2.id, ann2],
  ]);
  const keyMap = new Map([
    ["FLR9ZEBD", parentObj],
    ["ATT7516X", attObj],
    ["ATTLEGA1", attLegacy],
  ]);
  const zMock = {
    Libraries: { userLibraryID: 1 },
    Items: {
      get: (id) => itemMap.get(id) || null,
      getAsync: async (ids) => {
        if (!Array.isArray(ids) || ids.some((x) => typeof x === "object")) {
          throw new Error("ids must be numbers");
        }
        return ids.map((id) => itemMap.get(id)).filter(Boolean);
      },
      getByLibraryAndKeyAsync: async (_lib, key) => keyMap.get(key) || null,
    },
    logError: () => {},
  };

  // Extract readAnnotationField + annotationsJSON directly from plugin/zotero-agent-mcp.js
  const startIdx = mcpCode.indexOf("  function readAnnotationField(ann, prop)");
  const endIdx = mcpCode.indexOf("  async function createPDFAnnotation");
  assert.ok(startIdx > 0 && endIdx > startIdx, "annotationsJSON block must exist in zotero-agent-mcp.js");
  const annSlice = mcpCode.slice(startIdx, endIdx);
  const fn = new Function("Zotero", `${annSlice}\nreturn { readAnnotationField, annotationsJSON };`);
  const { annotationsJSON } = fn(zMock);

  // Regular parent item (must NOT throw on getAnnotations())
  const fromParent = await annotationsJSON(parentObj);
  assert.equal(fromParent.length, 2, "annotationsJSON on regular item must load child PDF annotations");
  assert.equal(fromParent[0].key, "FHPABLLZ");
  assert.equal(fromParent[0].type, "highlight");
  assert.equal(fromParent[0].pageIndex, 5);
  assert.equal(fromParent[0].comment, "核心观点");
  assert.equal(fromParent[1].key, "XK84BQFR");

  // Legacy numeric ID return shape
  const fromLegacy = await annotationsJSON(attLegacy);
  assert.equal(fromLegacy.length, 1);
  assert.equal(fromLegacy[0].key, "FHPABLLZ");

  // 2. Verify companion.js matchAnnotationToBlock & readAnnProp fallback
  const mStart = companionCode.indexOf("  function isChineseHeavy(str)");
  const mEnd = companionCode.indexOf("  async function loadMappedAnnotations");
  assert.ok(mStart > 0 && mEnd > mStart, "matchAnnotationToBlock block must exist in companion.js");
  const mFn = new Function(`${companionCode.slice(mStart, mEnd)}\nreturn { matchAnnotationToBlock, readAnnProp };`);
  const { matchAnnotationToBlock, readAnnProp } = mFn();

  assert.equal(readAnnProp(ann1, "annotationType"), "highlight", "readAnnProp must prefer direct property");
  const docFLR = {
    blocks: [
      { id: "b0044", page: 5, type: "paragraph", text: "其他段落" },
      { id: "b0045", page: 6, type: "paragraph", text: "合作社是农业产业化经营的重要组织形式，但因固有的集体产权特征，社员搭便车激励始终存在。" },
      { id: "b0060", page: 9, type: "figure", text: "图1" },
    ],
  };
  const matched = matchAnnotationToBlock(fromParent[0], docFLR, null);
  assert.equal(matched.blockId, "b0045", "FLR9ZEBD annotation must match b0045 even without annotations-map.json");
  const fallbackRef = matchAnnotationToBlock({ pageIndex: 8, text: "" }, docFLR, null);
  assert.equal(fallbackRef.blockId, "b0060", "figure-only page annotation must still attach to a visible block instead of empty blockId");

  // 3. Static safety checks for reader.js and companion.js
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  assert.ok(readerJs.includes("state.bridge.refreshAnnotations"), "reader.js must refresh annotations after async parse/doc-ready");
  assert.ok(companionCode.includes("broadcastAnnotationsForItem(parent, attachment)"), "companion.js must broadcast annotations after doc-ready");
  const focusChecks = readerJs.match(/if \(type === "focus-block" && payload\)/g) || [];
  assert.equal(focusChecks.length, 1, "duplicate focus-block handler in reader.js must be removed");
});

await test("pendingQuote survives cold-start sidebar opening and is consumed on bootstrap", async () => {
  const companionCode = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(
    !companionCode.includes("pushAgentPanelUpdate(parent, win,"),
    "reader bridge openAgentPanel must never pass win as messages",
  );
  assert.ok(
    companionCode.includes("openRightCompanionPane(reader, {\n          pendingQuote:"),
    "AZ 引用 must pass pendingQuote through openRightCompanionPane",
  );
  assert.ok(
    companionCode.includes("pendingAgentQuote: null"),
    "companion state must track pendingAgentQuote for cold-start sidebar boot",
  );
  assert.ok(
    companionCode.includes("if (pendingQuote) snapshot.pendingQuote = pendingQuote;"),
    "getAgentBootstrap must forward buffered pendingQuote in snapshot",
  );

  // Behavioral check in an isolated sandbox where the iframe listener is not registered yet
  const sb = loadPluginSandbox();
  const fakeParent = {
    key: "ITEMCOLD",
    id: 101,
    libraryID: 1,
    isRegularItem: () => true,
    isAttachment: () => false,
    getField: (f) => (f === "title" ? "Cold Start Paper" : ""),
    getAttachments: () => [],
  };
  const fakeAtt = {
    key: "ATTCOLD1",
    id: 102,
    libraryID: 1,
    parentItemID: 101,
    isRegularItem: () => false,
    isAttachment: () => true,
    getField: () => "",
  };
  sb.Zotero.Items = { get: (id) => (id === 101 ? fakeParent : null) };
  sb.Zotero.getMainWindow = () => ({
    document: {
      getElementById: () => null,
    },
    Zotero_Tabs: { selectedID: "" },
  });
  sb.Zotero.getActiveZoteroPane = () => ({
    getSelectedItems: () => [fakeAtt],
  });

  // Load a small instrumented copy that lets us trigger pushAgentPanelUpdate directly while cold
  const instrumented = companionCode.replace(
    "global.CLICompanion = exported;",
    "exported.__test = { state, pushAgentPanelUpdate };\n  global.CLICompanion = exported;",
  );
  const vmCtx = vm.createContext(sb);
  vm.runInContext(instrumented, vmCtx, { filename: "companion-cold.js" });
  const comp = sb.AgentZotero;
  comp.__test.state.activeAgentItem = fakeParent;
  comp.__test.state.agentPanelListener = null;
  comp.__test.state.agentPanelIframe = null;

  // Cold-start quote push (passing attachment item — must still resolve to parent!)
  comp.__test.pushAgentPanelUpdate(fakeAtt, null, {
    pendingQuote: { text: "测试冷启动引用段落", page: 6, blockId: "b0045" },
  });
  assert.equal(comp.__test.state.pendingAgentQuote?.quote?.text, "测试冷启动引用段落");

  const boot1 = await comp.getAgentBootstrap();
  assert.deepEqual(
    boot1.snapshot.pendingQuote,
    { text: "测试冷启动引用段落", page: 6, blockId: "b0045" },
    "first bootstrap must deliver buffered pendingQuote",
  );
  const boot2 = await comp.getAgentBootstrap();
  assert.equal(boot2.snapshot.pendingQuote, undefined, "buffered pendingQuote must be consumed after first bootstrap");
});

await test("Single-line ellipsis quote with pinned 原文 link and 5s jump highlight", () => {
  const agentCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.css"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const readerCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");

  assert.ok(!agentCss.includes("max-height: 76px;"), "quote box must not use multi-line 76px clamp");
  assert.ok(agentCss.includes(".az-msg-quote-text") && agentCss.includes("text-overflow: ellipsis;"));
  assert.ok(agentCss.includes(".az-msg-quote-link") && agentCss.includes("flex: 0 0 auto;"));
  assert.ok(agentJs.includes('a.textContent = "原文";') && agentJs.includes("state.bridge.jumpToBlock(blockId, page, quote);"));
  assert.ok(companionJs.includes("focusQuote: String(quote || \"\").trim()"));
  assert.ok(readerJs.includes("highlightJumpSnippet") && readerJs.includes("}, 5000);"));
  assert.ok(readerCss.includes("animation: az-blk-flash 5s ease-out forwards;") && readerCss.includes("mark.cc-jump-hl"));
});

await test("Cross-paper citation tooltips show real paper titles instead of raw item keys", () => {
  const withTitle = MD.renderMarkdownWithCitations("奥斯特罗姆的研究[item:8AT8LG66]", {
    citeIndex: {
      blocks: {},
      pageToBlock: {},
      items: { "8AT8LG66": { title: "公共事务的治理之道" } },
    },
  });
  assert.ok(
    withTitle.html.includes('title="打开引用文献 PDF：公共事务的治理之道"'),
    "tooltip must display resolved paper title",
  );
  assert.ok(
    !withTitle.html.includes('title="打开引用文献 PDF：8AT8LG66"'),
    "tooltip must never show raw item key as title",
  );

  const withoutTitle = MD.renderMarkdownWithCitations("奥斯特罗姆的研究[item:8AT8LG66]", {
    citeIndex: { blocks: {}, pageToBlock: {} },
  });
  assert.ok(
    withoutTitle.html.includes('title="打开引用文献 PDF（8AT8LG66）"'),
    "fallback tooltip should use parenthesized key when title is unresolved",
  );

  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  assert.ok(companionJs.includes("async resolveItemTitles(keys)"), "companion bridge must expose resolveItemTitles");
  assert.ok(companionJs.includes("attachCitedItemTitles("), "companion must pre-populate cited item titles");
  assert.ok(agentJs.includes("state.bridge.resolveItemTitles"), "agent.js must live-resolve missing citation titles");

  const readerCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  assert.ok(!readerCss.includes("max-width: 280px;"), "top-left reader title must not be capped at 280px");
  assert.ok(
    readerCss.includes(".zr-tb-left { flex: 1 1 80px; min-width: 40px; overflow: hidden; }") &&
      readerCss.includes(".zr-tb-right { flex: 0 0 auto; gap: 4px; justify-content: flex-end; }"),
    "reader toolbar must give all remaining horizontal space to the left title without overlapping buttons",
  );
  assert.ok(readerJs.includes('$("doc-title").title = state.title;'), "reader title must expose full title on hover");
});

await test("Bilingual sentence alignment maps translated selections to exact source sentences", () => {
  const companionCode = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const start = companionCode.indexOf("  const SENT_ABBR_RE =");
  const end = companionCode.indexOf("  function readAnnProp(ann, prop)");
  assert.ok(start > 0 && end > start, "alignment helpers must exist in companion.js");
  const fn = new Function(`${companionCode.slice(start, end)}\nreturn { splitAcademicSentences, alignParallelSelection };`);
  const { splitAcademicSentences, alignParallelSelection } = fn();

  const enPara =
    "The idea that rational agents were not likely to cooperate in certain settings, even when such cooperation would be to their mutual benefit, was also soon shown to have the structure of an n-person prisoner's dilemma game (Hardin 1971, 1982). Indeed, the prisoner's dilemma game, along with other social dilemmas, has come to be viewed as the canonical representation of collective action problems (Lichbach, 1996). The zero contribution thesis underpins the presumption in policy textbooks (and many contemporary public policies) that individuals cannot overcome collective action problems and need to have externally enforced rules to achieve their own long-term self-interest.";
  const zhPara =
    "理性行动者在某些情境下不太可能合作——即使这种合作符合他们的共同利益——这一观点也很快被证明具有 n 人囚徒困境博弈的结构 (Hardin 1971, 1982) 。事实上，囚徒困境博弈连同其他社会困境，已被视为集体行动问题的典范表征 (Lichbach, 1996) 。零贡献命题构成了政策教科书（以及许多当代公共政策）中一项预设的基础：个人无法克服集体行动问题，需要外部强制的规则来实现自身的长期自利。";

  assert.equal(splitAcademicSentences(enPara).length, 3, "English paragraph must split into exactly 3 sentences");
  assert.equal(splitAcademicSentences(zhPara).length, 3, "Chinese paragraph must split into exactly 3 sentences");

  const zh3 = "零贡献命题构成了政策教科书（以及许多当代公共政策）中一项预设的基础：个人无法克服集体行动问题，需要外部强制的规则来实现自身的长期自利。";
  const aligned3 = alignParallelSelection(zhPara, enPara, zh3);
  assert.ok(
    aligned3.startsWith("The zero contribution thesis") && aligned3.endsWith("self-interest."),
    `Expected English sentence 3, got: ${aligned3}`,
  );

  const zh2 = "事实上，囚徒困境博弈连同其他社会困境，已被视为集体行动问题的典范表征 (Lichbach, 1996) 。";
  const aligned2 = alignParallelSelection(zhPara, enPara, zh2);
  assert.ok(aligned2.startsWith("Indeed,") && aligned2.includes("Lichbach, 1996"));

  const zh1 = "理性行动者在某些情境下不太可能合作——即使这种合作符合他们的共同利益——这一观点也很快被证明具有 n 人囚徒困境博弈的结构 (Hardin 1971, 1982) 。";
  const aligned1 = alignParallelSelection(zhPara, enPara, zh1);
  assert.ok(aligned1.startsWith("The idea that rational agents") && aligned1.includes("Hardin 1971, 1982"));

  // Reverse alignment: English sentence 3 -> Chinese sentence 3
  const rev3 = alignParallelSelection(enPara, zhPara, aligned3);
  assert.ok(rev3.startsWith("零贡献命题") && rev3.endsWith("长期自利。"));

  // Mismatched sentence count (3 EN sentences merged into 2 ZH sentences) using anchor + proportion
  const zhMerged =
    "理性行动者在特定情境下不太可能合作，这具有 n 人囚徒困境博弈的结构 (Hardin 1971, 1982) ；事实上，它连同其他社会困境已成为集体行动问题的典范表征 (Lichbach, 1996) 。零贡献命题构成了政策教科书（以及许多当代公共政策）中一项预设的基础：个人无法克服集体行动问题，需要外部强制规则。";
  const alignedMerged = alignParallelSelection(zhMerged, enPara, "零贡献命题构成了政策教科书（以及许多当代公共政策）中一项预设的基础：个人无法克服集体行动问题，需要外部强制规则。");
  assert.ok(alignedMerged.startsWith("The zero contribution thesis"), `Merged-count alignment failed: ${alignedMerged}`);

  // Full paragraph selection returns full target paragraph
  assert.equal(alignParallelSelection(zhPara, enPara, zhPara), enPara);

  // Reader cross-node full-sentence highlight check
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  assert.ok(readerJs.includes("wrapAcrossNodes") && readerJs.includes("ann.highlightText || ann.text"));
});

await test("PDF toolbar button, footnote translation (refs excluded), Unicode superscripts, and FLIP mode glide", () => {
  // 1. Footnote blocks are translatable; references/figures/code stay excluded
  assert.equal(Chunker.isTranslatableBlock({ id: "fn1", type: "footnote", text: "See Milgrom (1990)." }), true);
  assert.equal(Chunker.isTranslatableBlock({ id: "r1", type: "reference", text: "Olson, M. 1965." }), false);
  assert.equal(Chunker.isTranslatableBlock({ id: "f1", type: "figure", text: "Fig 1" }), false);
  assert.equal(Chunker.isTranslatableBlock({ id: "c1", type: "code", text: "x = 1" }), false);

  // 2. Unicode superscript footnote numbers (¹–⁸)
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const readerHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.html"), "utf8");
  const readerCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");

  const start = readerJs.indexOf("  const SUP_DIGIT_MAP =");
  const end = readerJs.indexOf("  function buildFootnoteMap(");
  assert.ok(start > 0 && end > start, "SUP_DIGIT_MAP and parseFootnoteLead must exist");
  const fn = new Function(
    `const CIRCLED_DIGITS = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";\nconst circledToNum = (c) => String(CIRCLED_DIGITS.indexOf(c) + 1);\nconst unescapeMdChars = (t) => String(t || "").replace(/\\\\([*_&#%$~[\\]+])/g, "$1");\n${readerJs.slice(start, end)}\nreturn { parseFootnoteLead };`,
  );
  const { parseFootnoteLead } = fn();
  assert.deepEqual(parseFootnoteLead("¹ See Milgrom, North and Weingast (1990)"), {
    num: "1",
    label: "1",
    text: "See Milgrom, North and Weingast (1990)",
  });

  // 3. Toolbar PDF button wiring
  assert.ok(readerHtml.includes('id="btn-open-pdf"') && readerJs.includes("getCurrentVisiblePage()"));
  assert.ok(readerJs.includes("state.bridge?.jumpToPDF?.(getCurrentVisiblePage())"));

  // 4. Footnote appendix & popover translations
  assert.ok(readerJs.includes("getFootnoteTranslationText(") && readerJs.includes("updateFootnoteRowTranslation("));
  assert.ok(readerCss.includes(".cc-fn-tr") && readerCss.includes("body.mode-target .cc-fn-row.has-tr .cc-fn-src"));

  // 5. Smooth FLIP mode-switch glide & sliding segment thumb
  assert.ok(!readerCss.includes("transition: max-width 0.12s ease;"), "zr-page max-width transition must not fight FLIP");
  assert.ok(readerCss.includes(".zr-seg-thumb") && readerJs.includes("syncSegThumb("));
  assert.ok(readerJs.includes("translate3d(") && readerJs.includes("cubic-bezier(0.22, 1, 0.36, 1)"));

  // 6. 4-mode synchronized outline & unified smooth expand/collapse animations
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(readerJs.includes("updateOutlineItemTranslation(") && readerJs.includes("zr-ol-tr"));
  assert.ok(
    readerCss.includes("body.mode-stacked .cc-outline-item.has-tr,\nbody.mode-side-by-side .cc-outline-item.has-tr {\n  grid-template-columns: minmax(0, 1fr);") &&
      readerCss.includes("body.mode-source .zr-ol-tr") &&
      readerCss.includes("body.mode-target .cc-outline-item.has-tr .zr-ol-src"),
    "outline must stay vertically stacked in both stacked and side-by-side modes",
  );
  assert.ok(
    readerCss.includes(".zr-outline.collapsed { display: none; }") &&
      !readerCss.includes("transition: width 420ms cubic-bezier(0.22, 1, 0.36, 1)") &&
      readerJs.includes("function toggleOutlinePane()"),
    "outline drawer must use zero-reflow GPU FLIP glide instead of per-frame width animation",
  );
  assert.ok(
    companionJs.includes("azClosing") &&
      companionJs.includes("iframe.dataset.azPendingSrc") &&
      companionJs.includes("await hydrateAgentPanel(") &&
      companionJs.includes("translate3d(100%, 0, 0)") &&
      companionJs.includes("getDetectedCLIsCached(") &&
      companionJs.includes('"panel-resize-begin"') &&
      companionJs.includes('"panel-resize-commit"') &&
      companionJs.includes('panel.style.position = "fixed"') &&
      readerJs.includes("function playViewportColFlip(") &&
      readerJs.includes("const myOutlineSeq = ++state.outlineAnimSeq;") &&
      companionJs.includes("openRightCompanionPane(reader, { toggle: true })") &&
      !companionJs.includes("width 420ms cubic-bezier(0.22, 1, 0.36, 1)"),
    "companion sidebar and outline must avoid seq collisions and support toolbar toggle close",
  );

  // 7. Toolbar overlap fix & autoTranslateOnOpen ("默认翻译") setting
  const constants = sandbox.CLICompanionConstants;
  assert.equal(constants.DEFAULT_PREFS.autoTranslateOnOpen, true);
  const prefsXhtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.xhtml"), "utf8");
  const prefsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.js"), "utf8");
  assert.ok(prefsXhtml.includes('id="az-auto-translate"') && prefsXhtml.includes('label="默认翻译"'));
  assert.ok(
    prefsJs.includes('bindCheck("az-auto-translate", "autoTranslateOnOpen")') &&
      prefsJs.includes('autoTranslate: "默认翻译"') &&
      prefsJs.includes('autoTranslate: "預設翻譯"') &&
      prefsJs.includes('autoTranslate: "Auto-translate"') &&
      prefsJs.includes('autoTranslate: "自動翻訳"'),
    "preferences.js must bind autoTranslateOnOpen with 4-locale i18n",
  );
  assert.ok(
    companionJs.includes('Prefs.get("autoTranslateOnOpen") !== false') &&
      readerJs.includes("state.prefs.autoTranslateOnOpen !== false"),
    "auto-translate triggers must respect autoTranslateOnOpen",
  );
  assert.ok(
    readerCss.includes("appearance: none;") && readerCss.includes(".zr-tb-right > *, .zr-tb-center > * { flex-shrink: 0; }"),
    "toolbar select and buttons must not overlap",
  );
});

await test("Markdown renders figure-caption LaTeX, trailing-prose display math, sequential arrays, binom, gets, and unbraced accents", () => {
  const stripFold = (h) => h.replace(/<details class="cc-fold cc-latex-fold">[\s\S]*?<\/details>/g, "");

  // 1. Figure caption inline math: "图5 节点 $X$ 的马尔可夫毯"
  const figHtml = MD.renderMarkdown("![图5 节点 $X$ 的马尔可夫毯](file:///a.jpg)", { citeMode: "none" });
  assert.ok(figHtml.includes('<figcaption>图5 节点 <span class="cc-math-inline"'), `caption math failed: ${figHtml}`);
  assert.ok(!stripFold(figHtml).replace(/<[^>]+>/g, "").includes("$X$"));

  // 2. Display math with trailing prose on closing line
  const dmHtml = MD.renderMarkdown("$$\nY_c = \\alpha + \\beta X_c\n$$ where $\\sigma > 0$ and $C_c$ denotes consumption.", { citeMode: "none" });
  const dmPlain = stripFold(dmHtml).replace(/<[^>]+>/g, " ");
  assert.ok(dmHtml.includes("cc-math-block") && dmHtml.includes("<p>where "), `trailing prose must split into <p>: ${dmHtml}`);
  assert.ok(!dmPlain.includes("$") && dmPlain.includes("σ &gt; 0"), `residual $ in display math tail: ${dmPlain}`);

  // 3. Sequential \begin{array}...\end{array} boxes
  const seqHtml = MD.renderMarkdown(
    "$$\n\\begin{array}{c} \\mathrm{early} \\\\ \\mathrm{inst} \\end{array} \\Rightarrow \\begin{array}{c} \\mathrm{current} \\\\ \\mathrm{inst} \\end{array}\n$$",
    { citeMode: "none" },
  );
  const seqPlain = stripFold(seqHtml).replace(/<[^>]+>/g, " ");
  assert.ok(seqHtml.includes("cc-math-inline-array") && seqPlain.includes("⇒"));
  assert.ok(!seqPlain.includes("\\begin") && !seqPlain.includes("\\end"), `residual env cmd: ${seqPlain}`);

  // 4. \binom, \gets, unbraced \widehat \beta
  const miscHtml = MD.renderMarkdown("$\\binom{100}{1}$, $X \\gets Y \\gets Z$, ${ \\widehat \\beta } _ { W }$", { citeMode: "none" });
  const miscPlain = stripFold(miscHtml).replace(/<[^>]+>/g, " ");
  assert.ok(miscHtml.includes("cc-binom") && miscPlain.includes("←") && miscPlain.includes("β\u0302"));
  assert.ok(!/\\(?:binom|gets|widehat)\b/.test(miscPlain), `residual cmd: ${miscPlain}`);
});

await test("ensureTranslateJob deduplicates concurrent calls without self-abort and bindCheck falls back to defaults", async () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const prefsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.js"), "utf8");

  assert.ok(
    companionJs.includes("function ensureTranslateJob(") &&
      !companionJs.includes("async function ensureTranslateJob("),
    "ensureTranslateJob must register synchronously without async/await before translateJobs.set",
  );
  assert.ok(
    prefsJs.includes("api()?.getPrefs?.()?.[key]"),
    "bindCheck must fall back to DEFAULT_PREFS via api().getPrefs() when pref is unset",
  );

  const fnStart = companionJs.indexOf("  function ensureTranslateJob(");
  const fnEnd = companionJs.indexOf("\n  function ensurePreparedInBackground(", fnStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart, "could not slice ensureTranslateJob");
  const fnSrc = companionJs.slice(fnStart, fnEnd);

  const events = [];
  const state = {
    translateJobs: new Map(),
    pausedTranslateKeys: new Set(),
    activeRuns: new Map(),
    translateProgress: new Map(),
  };
  let aborted = 0;
  const mockFactory = new Function(
    "global",
    "state",
    "Prefs",
    "Cache",
    "Chunker",
    "Runner",
    "Exporter",
    "getLangCacheFiles",
    "shouldSkipTranslationForDoc",
    "abortRun",
    "emitToTab",
    "pushBgStatusToPanel",
    "syncFulltextNoteIfEnabled",
    "notify",
    `${fnSrc}\nreturn ensureTranslateJob;`,
  );
  const ensureTranslateJob = mockFactory(
    { AbortController, Zotero: { logError() {} } },
    state,
    { getAll: () => ({ targetLang: "zh-CN", translateGlossaryFirst: false, autoSaveTranslationToItem: false }) },
    {
      readJSON: async () => {
        await new Promise((r) => setTimeout(r, 15));
        return {};
      },
      writeJSON: async () => {},
    },
    {
      isTranslatableBlock: () => true,
      translateAll: async ({ signal }) => {
        if (signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
        return { translations: { b1: "译文" }, done: 1, total: 1 };
      },
    },
    {},
    {},
    () => ({ trFile: "tr.json", glFile: "gl.json" }),
    () => false,
    (k) => {
      aborted += 1;
      const c = state.activeRuns.get(k);
      if (c) c.abort();
    },
    (_k, ev) => events.push(ev),
    () => {},
    async () => {},
    () => {},
  );

  const parent = { key: "ITEM1" };
  const doc = { blocks: [{ id: "b1", type: "paragraph", text: "Hello world" }] };
  const p1 = ensureTranslateJob(parent, doc, { force: false, background: true });
  const p2 = ensureTranslateJob(parent, doc, { force: false, background: false });
  assert.strictEqual(p1, p2, "concurrent background + foreground calls must share the same job Promise");
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(aborted, 0, "non-forced concurrent call must not abort the running job");
  assert.ok(!events.includes("translate-aborted"), "must not emit translate-aborted");
  assert.equal(r1.done, 1);
  assert.equal(r2.done, 1);
});

await test("highlightJumpSnippetInCol matches full cross-node selection before prefix fallback and explain prompt stays anchored", () => {
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const constants = sandbox.CLICompanionConstants;

  const fnStart = readerJs.indexOf("  function highlightJumpSnippetInCol(");
  const fnEnd = readerJs.indexOf("\n  function highlightJumpSnippet(", fnStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart, "could not slice highlightJumpSnippetInCol");
  const fnSrc = readerJs.slice(fnStart, fnEnd);

  // Minimal assertion that full-quote cross-node match precedes prefix fallback
  assert.ok(
    fnSrc.indexOf("tryMatch(wsRe, fullWs)") < fnSrc.indexOf("for (const len of [120, 60, 32, 16, 10])") &&
      fnSrc.indexOf("tryMatch(normRe, fullNorm)") < fnSrc.indexOf("for (const len of [120, 60, 32, 16, 10])"),
    "highlightJumpSnippetInCol must try full cross-node ws & norm matches before any prefix fallback",
  );
  assert.ok(
    !fnSrc.includes("const prefixLens = [120, 60, 32, 16, 10];"),
    "must not keep legacy single-node prefix truncation loop",
  );

  // Selection-focused explain prompt & recency focus anchor in companion.js
  assert.ok(
    constants.QUICK_PROMPTS[0].prompt.includes("紧扣用户选中的这段原话") &&
      constants.DEFAULT_PREFS.explainSystemPrompt.includes("紧扣用户选中的") &&
      constants.buildDefaultPromptsForLang("English").quickPrompts[0].prompt.includes("exact selected text"),
    "explain prompts must anchor strictly on the user's selected text",
  );
  assert.ok(
    constants.buildPromptLabelsForLang("简体中文").selectedAnchorHeader &&
      constants.buildPromptLabelsForLang("English").selectedAnchorHeader &&
      companionJs.includes("${focusAnchorBlock}${promptLabels.currentQuestionHeader}") &&
      companionJs.includes("${focusAnchorBlock}${promptLabels.currentTaskHeader}") &&
      !companionJs.includes("focusParts.push(`原文段落："),
    "companion.js must place focusAnchorBlock immediately before currentQuestionHeader/currentTaskHeader and localize askCLI",
  );

  // All 5 quick prompts across all 4 built-in languages avoid whole-paragraph drift
  for (const lang of ["简体中文", "繁體中文", "English", "日本語"]) {
    const pack = constants.buildDefaultPromptsForLang(lang);
    assert.equal(pack.quickPrompts.length, 5, `${lang} must have 5 quick prompts`);
    for (const qp of pack.quickPrompts) {
      assert.ok(!qp.prompt.includes("这一段") && !/this passage/i.test(qp.prompt), `${lang}/${qp.id} must not use whole-paragraph wording`);
    }
  }
  assert.equal((companionJs.match(/5\. 触发边界/g) || []).length, 2, "both zh-CN collection & library MCP branches must have restraint");
  assert.equal((companionJs.match(/5\. 觸發邊界/g) || []).length, 2, "both zh-TW collection & library MCP branches must have restraint");
  assert.equal((companionJs.match(/5\. Restraint/g) || []).length, 1, "non-zh MCP branch must have restraint");
  assert.equal((companionJs.match(/5\. 呼び出し条件/g) || []).length, 1, "ja MCP branch must have restraint");
  assert.ok(
    Array.isArray(constants.LEGACY_DEFAULT_PREFIXES?.quickPrompt) &&
      constants.LEGACY_DEFAULT_PREFIXES.quickPrompt.length >= 20,
    "LEGACY_DEFAULT_PREFIXES.quickPrompt must cover legacy built-in quick prompts across languages",
  );
});

await test("Switching CLI backend isolates per-backend model and thinking without leaking stale cliModel", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const runnerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/cli-runner.js"), "utf8");
  const prefsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.js"), "utf8");

  assert.ok(
    companionJs.includes("Object.keys(map).length === 0 && b === prefs.cliBackend") &&
      companionJs.includes("function syncActiveBackendModelPrefs(") &&
      companionJs.includes("reconcileBackendModelPrefs();"),
    "companion.js must isolate per-backend models, sync on switch, and reconcile stale cliModel on startup",
  );
  assert.ok(
    runnerJs.includes("const resolveBackendPref = (overrideVal, mapJson, fallbackVal) =>") &&
      runnerJs.includes("resolveBackendPref(modelOverride, prefs.backendModelsJson, prefs.cliModel)"),
    "cli-runner.js must resolve per-backend model/thinking from backendModelsJson/backendThinkingJson",
  );
  assert.ok(
    prefsJs.includes('h.setPref("cliBackend", d.id)') && prefsJs.includes('h.setPref("cliBackend", "custom")'),
    "preferences.js must switch cliBackend via h.setPref so model/thinking stay synced",
  );

  // Runtime check of resolveBackendPref extracted from cli-runner.js
  const start = runnerJs.indexOf("    const resolveBackendPref = ");
  const end = runnerJs.indexOf("\n    const spec = tmpPromptFile", start);
  assert.ok(start > 0 && end > start, "could not slice resolveBackendPref");
  const resolveFn = new Function(
    "backend",
    "modelOverride",
    "thinkingOverride",
    "prefs",
    `${runnerJs.slice(start, end)}\nreturn { effectiveModel, effectiveThinking };`,
  );
  const stalePrefs = {
    cliBackend: "agy",
    cliModel: "opencode-go/deepseek-v4.1-flash[1m]",
    cliThinking: "high",
    backendModelsJson: JSON.stringify({ claude: "opencode-go/deepseek-v4.1-flash[1m]" }),
    backendThinkingJson: JSON.stringify({ claude: "high" }),
  };
  assert.deepEqual(resolveFn("agy", undefined, undefined, stalePrefs), {
    effectiveModel: "",
    effectiveThinking: "",
  });
  assert.deepEqual(resolveFn("claude", undefined, undefined, stalePrefs), {
    effectiveModel: "opencode-go/deepseek-v4.1-flash[1m]",
    effectiveThinking: "high",
  });
  assert.deepEqual(
    resolveFn("agy", undefined, undefined, Object.assign({}, stalePrefs, { backendModelsJson: JSON.stringify({ claude: "opencode-go/deepseek-v4.1-flash[1m]", agy: "Gemini Helium (High)" }) })),
    { effectiveModel: "Gemini Helium (High)", effectiveThinking: "" },
  );
});

await test("Chat tab renaming supports manual & Agent naming and ignores built-in button labels", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  const agentHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.html"), "utf8");

  assert.ok(
    companionJs.includes("!session.customTitle &&") &&
      companionJs.includes("!isBuiltinPrompt &&") &&
      companionJs.includes("!isSummary &&") &&
      companionJs.includes("deriveSessionTitle(question,") &&
      !companionJs.includes("deriveSessionTitle(titleHint || question"),
    "askInSidebar must not name chat tabs after clicked built-in buttons or overwrite custom titles",
  );
  assert.ok(
    companionJs.includes("async renameSession(sessionId, newTitle)") &&
      companionJs.includes("async autoNameSession(sessionId)") &&
      companionJs.includes("customTitle: Boolean(s.customTitle)"),
    "companion.js must expose renameSession/autoNameSession and persist customTitle",
  );
  assert.ok(
    agentHtml.includes('id="az-rename-modal"') &&
      agentHtml.includes('id="az-rename-ai"') &&
      agentJs.includes("state.bridge?.renameSession?.(") &&
      agentJs.includes("state.bridge?.autoNameSession?.(") &&
      agentJs.includes('"dblclick"') &&
      agentJs.includes('"contextmenu"') &&
      agentJs.includes('"az-tab-edit"'),
    "agent UI must support manual rename and Agent naming via edit icon, double-click, and context menu",
  );

  // Unit-test nextSessionTitle & sanitizeSessionTitle extracted from companion.js
  const start = companionJs.indexOf("  function nextSessionTitle(");
  const end = companionJs.indexOf("\n  function deriveSessionTitle(", start);
  assert.ok(start > 0 && end > start, "could not slice session title helpers");
  const helperFn = new Function(
    `${companionJs.slice(start, end)}\nreturn { nextSessionTitle, sanitizeSessionTitle };`,
  );
  const { nextSessionTitle, sanitizeSessionTitle } = helperFn();
  assert.equal(nextSessionTitle([{ title: "对话 1" }, { title: "对话 3" }]), "对话 2");
  assert.equal(sanitizeSessionTitle('## 1. 「社会困境的定义与演化」。\n更多说明'), "社会困境的定义与演化");
  assert.equal(sanitizeSessionTitle('**Reciprocity and Evolution**'), "Reciprocity and Evolution");
  assert.equal(sanitizeSessionTitle(""), "对话 1");
});

await test("Reader search highlights matches with jump list & bottom nav, and Agent-Zotero/split icons drop outer red border", () => {
  const readerHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.html"), "utf8");
  const readerCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");

  for (const id of [
    "search-nav-inline",
    "search-results",
    "btn-search-first",
    "btn-search-prev",
    "btn-search-next",
    "btn-search-last",
    "reader-bottom-nav",
    "btn-nav-first",
    "btn-nav-prev",
    "btn-nav-next",
    "btn-nav-last",
  ]) {
    assert.ok(readerHtml.includes(`id="${id}"`), `reader.html missing #${id}`);
  }
  assert.ok(readerCss.includes("mark.cc-search-hl") && readerCss.includes(".zr-bottom-nav"));
  assert.ok(
    readerJs.includes("function jumpToSearchMatch(") &&
      readerJs.includes("function jumpToDocumentEdgeOrPage(") &&
      readerJs.includes("mark.cc-search-hl"),
    "reader.js must implement highlighted search jump navigation and bottom nav bar",
  );

  for (const svgRel of [
    "plugin/agent-zotero/icons/icon.svg",
    "plugin/agent-zotero/icons/icon-16.svg",
    "plugin/agent-zotero/icons/icon-20.svg",
    "plugin/icons/addon-split.svg",
  ]) {
    const svg = fs.readFileSync(path.join(rootDir, svgRel), "utf8");
    assert.ok(!/<rect[^>]*stroke="#cc2936"/i.test(svg), `${svgRel} must not keep outer red rect border`);
  }
  assert.ok(!/<rect[^>]*stroke="#cc2936"/i.test(readerHtml), "reader.html inline brand SVG must not keep outer red rect border");
});

await test("Library toolbar companion button mounts at trailing end of toolbar with collection menu & virtual scope support", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(
    companionJs.includes('const LIB_BTN_ID = "az-library-companion-btn"') &&
      companionJs.includes('doc.getElementById("zotero-tb-search-spinner")') &&
      companionJs.includes('doc.getElementById("zotero-tb-search")') &&
      companionJs.includes("toolbar.appendChild(btn)") &&
      companionJs.includes('doc.getElementById("zotero-collectionmenu")') &&
      companionJs.includes("function makeVirtualScopeContext(") &&
      companionJs.includes("function getSelectedCollectionOrLibraryContext(") &&
      companionJs.includes("attachLibraryToolbarButton(win);") &&
      companionJs.includes("attachCollectionContextMenu(win);"),
    "companion.js must mount companion button at trailing end of items toolbar, add collection menu, and support virtual collection/library contexts",
  );
  // Extract and unit-test attachLibraryToolbarButton insertion order (LEFT of search box)
  const start = companionJs.indexOf("  function attachLibraryToolbarButton(");
  const end = companionJs.indexOf("\n  function attachCollectionContextMenu(", start);
  assert.ok(start > 0 && end > start, "could not slice attachLibraryToolbarButton");
  const children = [{ id: "zotero-tb-add" }, { id: "zotero-tb-search-spinner" }, { id: "zotero-tb-search" }];
  const toolbar = {
    insertBefore(node, ref) {
      const i = children.indexOf(ref);
      children.splice(i >= 0 ? i : children.length, 0, node);
    },
    appendChild(node) {
      children.push(node);
    },
  };
  const fakeDoc = {
    getElementById(id) {
      if (id === "zotero-items-toolbar") return toolbar;
      return children.find((c) => c.id === id) || null;
    },
    createXULElement() {
      return {
        attrs: {},
        style: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener() {},
      };
    },
  };
  const mountFn = new Function(
    "global",
    "state",
    "isServiceEnabled",
    "getURI",
    "removeElementById",
    "closeAgentPanel",
    "openAgentPanel",
    "getActiveReaderOrSelectedItem",
    "getSelectedCollectionOrLibraryContext",
    "isAgentPanelOpen",
    "bindInstantButtonAction",
    `${companionJs.slice(start, end)}\nreturn attachLibraryToolbarButton;`,
  );
  const state = { windowCleanup: new Map() };
  const attach = mountFn(
    { setTimeout() {} },
    state,
    () => true,
    (_k, p) => p,
    () => {},
    () => {},
    () => {},
    () => null,
    () => null,
    () => false,
    (btn, action, opts) => btn.addEventListener(opts?.secondaryEvent || "click", action),
  );
  attach({ document: fakeDoc });
  const btnIdx = children.findIndex((c) => c.id === "az-library-companion-btn");
  const searchIdx = children.findIndex((c) => c.id === "zotero-tb-search");
  assert.ok(btnIdx >= 0 && btnIdx > searchIdx, `companion button must be appended AFTER #zotero-tb-search (got ${btnIdx} vs ${searchIdx})`);
});

await test("Batch parse prompt (no auto-translate), open-reader-only scope, 4-char submenu, virtual-scope review button & no ItemPane icon", async () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const agentHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.html"), "utf8");
  const agentCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.css"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");

  // 1. ItemPane sidenav A icon must not be registered in startup()
  assert.ok(!companionJs.includes("registerItemPaneSection();"), "startup() must not register redundant ItemPane sidenav icon");

  // 2. Right-click submenu labels must be concise 4-character Chinese buttons
  for (const [id, label] of [
    ["agent-zotero-mi-open", "双语阅读"],
    ["agent-zotero-mi-translate", "翻译全文"],
    ["agent-zotero-mi-summary", "生成导读"],
    ["agent-zotero-mi-prefs", "插件设置"],
  ]) {
    assert.ok(companionJs.includes(`addItem("${id}", "${label}"`), `submenu ${id} should use label "${label}"`);
  }

  // 3. Library toolbar button and tabNotifier must NOT hijack context with unopened selected items
  const libBtnIdx = companionJs.indexOf("function attachLibraryToolbarButton(");
  const libBtnEnd = companionJs.indexOf("\n  function attachCollectionContextMenu(", libBtnIdx);
  const libBtnSrc = companionJs.slice(libBtnIdx, libBtnEnd);
  assert.ok(
    libBtnSrc.includes("getSelectedCollectionOrLibraryContext(win)") &&
      !libBtnSrc.includes("getActiveReaderOrSelectedItem(") &&
      libBtnSrc.includes("{ forceScope: true, fromLibraryPage: true }"),
    "library toolbar companion button must open collection/library context with fromLibraryPage: true",
  );
  assert.ok(
    companionJs.includes("const item = getActiveOpenReaderItem(win) || getSelectedCollectionOrLibraryContext(win);"),
    "tabNotifier must use getActiveOpenReaderItem instead of selected list row",
  );

  // 4. fromLibraryPage: true only passed by library toolbar button and collection context menu
  const fromLibMatches = companionJs.match(/fromLibraryPage:\s*true/g) || [];
  assert.equal(fromLibMatches.length, 2, `expected exactly 2 fromLibraryPage: true call sites, got ${fromLibMatches.length}`);
  assert.ok(
    companionJs.includes("const fromLibraryPage = Boolean(opts && opts.fromLibraryPage);") &&
      companionJs.includes("if (fromLibraryPage) {") &&
      companionJs.includes("} else if (attachment) {"),
    "hydrateAgentPanel must skip ensurePreparedInBackground when opened from library page",
  );

  // 5. startBatchParse calls ensureParseJob ONLY (never ensureTranslateJob / ensurePreparedInBackground)
  const bpStart = companionJs.indexOf("  function getBatchParseSnapshot()");
  const bpEnd = companionJs.indexOf("\n  async function maybePromptBatchParseOnLibraryOpen(", bpStart);
  assert.ok(bpStart > 0 && bpEnd > bpStart, "could not slice batch parse helpers");
  const bpSrc = companionJs.slice(bpStart, bpEnd);
  assert.ok(
    bpSrc.includes("ensureParseJob(") &&
      !bpSrc.includes("ensureTranslateJob") &&
      !bpSrc.includes("ensurePreparedInBackground"),
    "startBatchParse must only call ensureParseJob and never trigger translation",
  );

  // Unit-test startBatchParse concurrency <= 2, cache skip, no translation, and stopBatchParse abort
  let inFlight = 0;
  let maxInFlight = 0;
  const parsedKeys = [];
  const cachedKeys = new Set(["K_CACHED"]);
  const mockItems = ["K_CACHED", "K1", "K2", "K3", "K4"].map((key) => ({
    parent: { key, title: key },
    attachment: { key: `${key}_ATT` },
  }));
  const state = { batchParseJob: null, pendingBatchParsePrompt: null, activeAgentItem: null };
  const makeBatch = new Function(
    "global",
    "state",
    "Prefs",
    "collectPdfTargetsForScope",
    "isItemParseCached",
    "ensureParseJob",
    "getItemTitle",
    "pushAgentPanelUpdate",
    "notify",
    `${bpSrc}\nreturn { startBatchParse, stopBatchParse, getBatchParseSnapshot };`,
  );
  const api = makeBatch(
    { AbortController, Zotero: { logError() {} } },
    state,
    { getAll: () => ({ pdfParser: "mineru", mineruApiToken: "tok" }) },
    async () => mockItems,
    async (p) => cachedKeys.has(p.key),
    async (p, _att, opts) => {
      inFlight++;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      parsedKeys.push(p.key);
      await new Promise((r) => setTimeout(r, 15));
      if (opts && opts.signal && opts.signal.aborted) {
        inFlight--;
        const err = new Error("aborted");
        err.name = "AbortError";
        throw err;
      }
      inFlight--;
      return { blocks: [{ id: "b0001" }] };
    },
    (p) => p.title,
    () => {},
    () => {},
  );
  const doneSnap = await api.startBatchParse({ scope: "collection", collectionID: 1, libraryID: 1 });
  assert.ok(!parsedKeys.includes("K_CACHED"), "cached items must be skipped");
  assert.equal(doneSnap.succeeded, 4);
  assert.equal(doneSnap.failed, 0);
  assert.ok(maxInFlight <= 2, `batch parse concurrency must be <= 2, got ${maxInFlight}`);

  // 6. UI wiring: batch bar, batch modal, and virtual-scope single Literature Review button
  for (const id of ["az-batch-bar", "az-batch-text", "az-batch-stop", "az-batch-fill", "az-batch-parse-modal", "az-bp-col", "az-bp-lib", "az-bp-skip"]) {
    assert.ok(agentHtml.includes(`id="${id}"`), `agent.html missing #${id}`);
  }
  assert.ok(agentCss.includes(".az-batch-bar") && agentCss.includes(".az-bp-actions"));
  assert.ok(
    companionJs.includes('mi.setAttribute("label", "在Agent中打开本分类")'),
    "collection context menu label should be 在Agent中打开本分类",
  );
  assert.ok(
    agentJs.includes("if (state.isVirtualScope)") &&
      agentJs.includes("if (chips) chips.hidden = !hasMsgs || state.isVirtualScope;") &&
      agentJs.includes("state.bridge?.literatureReview?.()") &&
      agentJs.includes("function renderBatchParsePrompt(") &&
      agentJs.includes("function renderBatchParseBar(") &&
      agentJs.includes("state.bridge?.startBatchParse?.(") &&
      agentJs.includes("state.bridge?.stopBatchParse?.("),
    "agent.js must wire virtual-scope single literature review button and batch parse modal/progress bar",
  );
});

await test("Companion chat preserves per-tab scroll position across tab switches instead of jumping to bottom", () => {
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  assert.ok(
    !agentJs.includes("stream.scrollTop = stream.scrollHeight;"),
    "renderMessages must not unconditionally force scrollTop to scrollHeight",
  );
  assert.ok(
    agentJs.includes("scrollPositions: Object.create(null)") &&
      agentJs.includes("function getScrollKey(") &&
      agentJs.includes("function saveCurrentScrollPosition(") &&
      agentJs.includes("function applyScrollTop(") &&
      agentJs.includes("forceScrollBottomOnce") &&
      agentJs.includes("saveCurrentScrollPosition();") &&
      agentJs.includes("updateActiveTurnFromScroll();") &&
      agentJs.includes("renderMessages({ contextChanged, prevScrollTop, wasNearBottom: prevWasNearBottom })"),
    "agent.js must track and restore scroll position per item/session across switches and only auto-follow when appropriate",
  );
});

await test("Reader & companion follow Zotero/OS theme live in two modes (light / black) with no stale override", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const readerHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.html"), "utf8");
  const readerCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const agentHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.html"), "utf8");
  const agentCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.css"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");

  assert.ok(
    companionJs.includes("function isZoteroDarkMode(") &&
      companionJs.includes('extensions.zotero.colorScheme') &&
      companionJs.includes('function resolveReadingTheme(win) {\n    return isZoteroDarkMode(win) ? "black" : "light";\n  }') &&
      companionJs.includes("function broadcastThemeChange(") &&
      companionJs.includes('emitToTab(k, "theme-changed", { theme })') &&
      companionJs.includes('registerObserver(prefName, () => broadcastThemeChange())') &&
      companionJs.includes('win.matchMedia("(prefers-color-scheme: dark)")'),
    "companion.js must detect and live-broadcast light/black theme changes",
  );
  assert.ok(!readerHtml.includes('data-theme="light"') && !readerHtml.includes("data-theme-pick="), "reader.html should not hardcode light theme or render 4-swatch theme picker");
  assert.ok(!agentHtml.includes('data-theme="light"'), "agent.html should not hardcode light theme");
  assert.ok(readerCss.includes("@media (prefers-color-scheme: dark)") && agentCss.includes("@media (prefers-color-scheme: dark)"), "CSS must match dark mode on first paint");
  assert.ok(
    readerJs.includes('if (type === "theme-changed")') &&
      !readerJs.includes('setPref("readerTheme"') &&
      readerJs.includes('const valid = theme === "dark" || theme === "black" ? "black" : "light";') &&
      agentJs.includes('const valid = theme === "dark" || theme === "black" ? "black" : "light";'),
    "reader.js and agent.js must stay strictly light/black and never persist stale readerTheme",
  );
});

await test("Agent sidebar adds right-edge multi-turn jump capsule with smooth hover-scale popover", () => {
  const agentHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.html"), "utf8");
  const agentCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.css"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");

  for (const id of ["az-turn-nav", "az-turn-pill", "az-turn-popover"]) {
    assert.ok(agentHtml.includes(`id="${id}"`), `agent.html missing #${id}`);
  }
  assert.ok(agentHtml.includes('class="az-stream-wrap"'), "agent.html must wrap #az-stream in .az-stream-wrap");
  assert.ok(
    agentCss.includes("--turn-glass:") &&
      agentCss.includes(".az-turn-nav") &&
      agentCss.includes(".az-turn-pill") &&
      agentCss.includes(".az-turn-popover") &&
      agentCss.includes("scale(0.86)") &&
      agentCss.includes("scale(1)"),
    "agent.css must style the theme-aware hover-scale turn navigation popover",
  );
  assert.ok(
    agentJs.includes("function renderTurnNav(") &&
      agentJs.includes("function updateActiveTurnFromScroll(") &&
      agentJs.includes("function jumpToTurn(") &&
      agentJs.includes('behavior: "smooth"') &&
      agentJs.includes("turns.length < 2"),
    "agent.js must render turn nav when >=2 turns and smoothly jump to selected turns",
  );
});

await test("Right-clicking a different collection switches Agent context & batch scan target", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(
    companionJs.includes("function resolveCollectionContextFromPopup(") &&
      companionJs.includes("cv.tree._targetIndex") &&
      companionJs.includes('menu.addEventListener("popupshowing", onPopupShowing)') &&
      companionJs.includes("async function scanUnparsedPdfTargets(win, targetCtx)") &&
      companionJs.includes("targetCtx.collectionID") &&
      companionJs.includes("if (isAgentPanelOpen(win))"),
    "companion.js must resolve right-clicked collection row via _targetIndex, capture on popupshowing, pass targetCtx to batch scan, and toggle panel immediately on toolbar click",
  );
});

await test("Quick-action and empty-state Chinese buttons use concise 2-char labels", () => {
  const sb = loadPluginSandbox();
  const constants = sb.CLICompanionConstants;
  const labels = Array.from(constants.QUICK_PROMPTS, (q) => q.label);
  assert.deepEqual(labels, ["解释", "通俗", "精翻", "追问", "方法"]);
  const paperLabels = Array.from(constants.buildFullPaperPromptsForLang("简体中文"), (q) => q.label);
  assert.deepEqual(paperLabels, ["导读", "概念", "机制", "方法", "发现", "局限"]);
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const readerHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.html"), "utf8");
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");

  assert.ok(companionJs.includes('const label = "综述";'), "virtual scope review button must be 综述");
  assert.ok(
    companionJs.includes("const defById = new Map((defList || []).map((q) => [q.id, q]));") &&
      companionJs.includes("return def ? Object.assign({}, x, { label: def.label }) : x;"),
    "getEffectiveQuickPrompts must always apply canonical built-in labels",
  );
  // Selection pill must hold all 4 selection buttons + quote + note
  for (const id of ["btn-sel-explain", "btn-sel-plain", "btn-sel-translate", "btn-sel-critique", "btn-sel-quote", "btn-sel-note"]) {
    assert.ok(readerHtml.includes(`id="${id}"`), `reader.html #selection-pill missing #${id}`);
  }
  assert.ok(
    readerJs.includes('bindSelPrompt("btn-sel-explain", "explain", "解释")') &&
      readerJs.includes('bindSelPrompt("btn-sel-plain", "plain", "通俗")') &&
      readerJs.includes('bindSelPrompt("btn-sel-translate", "translate", "精翻")') &&
      readerJs.includes('bindSelPrompt("btn-sel-critique", "critique", "追问")'),
    "reader.js must bind each selection pill button with its exact quickId",
  );
  const centerFn = agentJs.slice(agentJs.indexOf("function renderCenterPresets()"), agentJs.indexOf("const $ = (id)"));
  const chipsFn = agentJs.slice(agentJs.indexOf("function renderChips()"), agentJs.indexOf("function renderBackends("));
  assert.ok(
    agentJs.includes("function triggerPaperPrompt(") &&
      centerFn.includes("state.paperPrompts") &&
      !centerFn.includes("state.quickPrompts") &&
      chipsFn.includes("state.paperPrompts") &&
      !chipsFn.includes("state.quickPrompts"),
    "agent.js empty page and bottom chips must render full-paper paperPrompts instead of selection quickPrompts",
  );
});

await test("Dedicated fine-translation pipeline (glossary, local context, no MCP) & replaceBlockTranslation", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");

  assert.ok(
    companionJs.includes("function buildFineTranslateSystemPrompt(") &&
      companionJs.includes("function buildFineTranslatePrompt(") &&
      companionJs.includes("function extractRefinedTranslation(") &&
      companionJs.includes("const fineTranslateMode = !parent.isVirtualScope && (Boolean(isFineTranslate) || quickId === \"translate\");") &&
      companionJs.includes("async replaceBlockTranslation(msg)"),
    "companion.js must implement dedicated fine-translation pipeline and replaceBlockTranslation bridge",
  );

  // Extract and unit-test extractRefinedTranslation
  const start = companionJs.indexOf("  function extractRefinedTranslation(");
  const end = companionJs.indexOf("\n  async function askInSidebar(", start);
  assert.ok(start > 0 && end > start, "could not slice extractRefinedTranslation");
  const extract = new Function(`${companionJs.slice(start, end)}\nreturn extractRefinedTranslation;`)();
  assert.equal(
    extract("### 精译定稿\n集体行动的困境并不必然导向合作失败。\n\n### 译法要点\n- not necessarily → 并不必然"),
    "集体行动的困境并不必然导向合作失败。",
  );
  assert.equal(
    extract("### Refined Translation\nCollective action dilemmas do not necessarily fail.\n\n### Translation Notes\n- Keep hedging."),
    "Collective action dilemmas do not necessarily fail.",
  );
  assert.equal(
    extract("这是直接输出的精译定稿。\n\n| 原词 | 译法 |\n|---|---|\n| norm | 规范 |"),
    "这是直接输出的精译定稿。",
  );

  assert.ok(
    agentJs.includes('replaceBtn.textContent = "替换译文";') &&
      agentJs.includes("state.bridge.replaceBlockTranslation(") &&
      agentJs.includes("quickId: pp.id") &&
      readerJs.includes('bindSelPrompt("btn-sel-translate", "translate", "精翻")'),
    "agent.js and reader.js must pass quickId and expose the 替换译文 button for fine-translation replies",
  );
});

await test("OpenCode ACP streaming, ZCode stream-json & model discovery, and 5s batch-parse auto-hide", () => {
  const zcSpec = Runner.buildCommandSpec({
    backend: "zcode",
    commandPath: "/Users/test/.local/bin/zcode",
    prompt: "hello",
  });
  assert.equal(zcSpec.mode, "zcode-stream-json");
  assert.ok(
    zcSpec.args.includes("--output-format") &&
      zcSpec.args[zcSpec.args.indexOf("--output-format") + 1] === "stream-json" &&
      !zcSpec.args.includes("--json"),
    "zcode spec must emit --output-format stream-json and omit --json",
  );

  const zState = { text: "", sawDelta: false, error: "", status: "", completed: false };
  assert.equal(
    Runner.parseStreamLine(
      "zcode-stream-json",
      JSON.stringify({ type: "model.streaming", payload: { kind: "reasoning_delta", delta: "hmm" } }),
      zState,
    ),
    "",
  );
  assert.equal(zState.status, "thinking");
  assert.equal(
    Runner.parseStreamLine(
      "zcode-stream-json",
      JSON.stringify({ type: "model.streaming", payload: { kind: "text_delta", delta: "你好" } }),
      zState,
    ),
    "你好",
  );
  assert.equal(zState.sawDelta, true);
  assert.equal(
    Runner.parseStreamLine(
      "zcode-stream-json",
      JSON.stringify({ type: "turn.completed", payload: { response: "你好" } }),
      zState,
    ),
    "",
  );
  assert.equal(zState.completed, true);

  const zFallback = { text: "", sawDelta: false, error: "", status: "", completed: false };
  assert.equal(
    Runner.parseStreamLine(
      "zcode-stream-json",
      JSON.stringify({ type: "result", response: "fallback text" }),
      zFallback,
    ),
    "fallback text",
  );
  assert.equal(zFallback.completed, true);

  const zErr = { text: "", sawDelta: false, error: "", status: "", completed: false };
  Runner.parseStreamLine(
    "zcode-stream-json",
    JSON.stringify({ type: "turn.failed", payload: { error: { message: "bad model" } } }),
    zErr,
  );
  assert.equal(zErr.error, "bad model");

  assert.deepEqual(Array.from(Runner.getThinkingOptions("opencode")), ["", "off", "low", "high", "max"]);

  const runnerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/cli-runner.js"), "utf8");
  assert.ok(
    runnerJs.includes("function runOpencodeAcp(") &&
      runnerJs.includes("agent_message_chunk") &&
      runnerJs.includes("agent_thought_chunk") &&
      runnerJs.includes("session/set_config_option") &&
      runnerJs.includes("acpInitFailed") &&
      runnerJs.includes("async function readZcodeSettingsModels(") &&
      runnerJs.includes('if (id === "zcode")'),
    "cli-runner.js must implement OpenCode ACP streaming with fallback and ZCode model discovery",
  );

  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(
    companionJs.includes("batchParseClearTimer") &&
      companionJs.includes("clearBatchParseAutoHideTimer()") &&
      companionJs.includes("5000") &&
      companionJs.includes("state.batchParseJob = null;"),
    "companion.js must auto-hide the batch-parse bar 5s after completion",
  );
});

await test("Full local-agent audit: DSH ACP/headless/YAML, Codex app-server, Grok & Hermes streaming", () => {
  const constants = sandbox.CLICompanionConstants;
  assert.ok(
    constants.EXTRA_PATHS.includes("/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin"),
    "EXTRA_PATHS must include DeepSeek Harness.app CLI directory",
  );
  assert.ok(constants.CLI_PRESETS.grok && constants.CLI_PRESETS.hermes, "CLI_PRESETS must include grok and hermes");

  // DSH headless spec + stream parser + YAML model parser
  const dshSpec = Runner.buildCommandSpec({ backend: "dsh", commandPath: "/mock/dsh", prompt: "hi" });
  assert.equal(dshSpec.mode, "dsh-headless-json");
  assert.deepEqual(Array.from(dshSpec.args), ["--profile", "headless", "--json", "--approval-policy", "never", "-"]);
  const dState = { text: "", sawDelta: false, error: "", status: "", completed: false };
  assert.equal(Runner.parseStreamLine("dsh-headless-json", JSON.stringify({ type: "status", phase: "step_start" }), dState), "");
  assert.equal(dState.status, "requesting");
  assert.equal(Runner.parseStreamLine("dsh-headless-json", JSON.stringify({ type: "text", text: "你好" }), dState), "你好");
  assert.equal(Runner.parseStreamLine("dsh-headless-json", JSON.stringify({ type: "final", text: "你好" }), dState), "");
  assert.equal(dState.completed, true);

  const parsedYaml = Runner.parseDshYamlModels([
    "- id: llm-pi-ai",
    "  config:",
    "    providers:",
    "      magpie:",
    "        models:",
    "          - id: opencode-go/deepseek-v4.1-flash",
    "            name: DeepSeek V4.1 Flash",
    "- id: agent-default-model",
    "  config:",
    "    provider: magpie",
    "    model: opencode-go/deepseek-v4.1-flash",
  ].join("\n"));
  assert.equal(parsedYaml.defaultProvider, "magpie");
  assert.equal(parsedYaml.defaultModel, "opencode-go/deepseek-v4.1-flash");
  assert.equal(parsedYaml.items[0].id, "magpie::opencode-go/deepseek-v4.1-flash");

  // Grok spec + stream parser (timestamp_ms chunks must not duplicate final assistant event)
  const grokSpec = Runner.buildCommandSpec({ backend: "grok", commandPath: "/mock/grok", model: "magpie/test", thinking: "high", prompt: "hi" });
  assert.equal(grokSpec.mode, "grok-stream-json");
  assert.ok(
    grokSpec.args.includes("--include-partial-messages") &&
      grokSpec.args.includes("stream-json") &&
      grokSpec.args.includes("--no-plan") &&
      grokSpec.args.includes("--disallowed-tools"),
    "grok spec must disable plan mode and disallow mutating/plan-exit tools",
  );
  const gState = { text: "", sawDelta: false, error: "", status: "", completed: false };
  assert.equal(Runner.parseStreamLine("grok-stream-json", JSON.stringify({ type: "thinking", subtype: "delta", text: "think" }), gState), "");
  assert.equal(gState.status, "thinking");
  assert.equal(
    Runner.parseStreamLine(
      "grok-stream-json",
      JSON.stringify({ type: "assistant", timestamp_ms: 1234, message: { content: [{ type: "text", text: "制度" }] } }),
      gState,
    ),
    "制度",
  );
  assert.equal(
    Runner.parseStreamLine(
      "grok-stream-json",
      JSON.stringify({ type: "assistant", timestamp_ms: 1235, message: { content: [{ type: "text", text: "同构" }] } }),
      gState,
    ),
    "同构",
  );
  assert.equal(
    Runner.parseStreamLine(
      "grok-stream-json",
      JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "制度同构" }] } }),
      gState,
    ),
    "",
  );
  assert.equal(gState.text, "制度同构");
  assert.equal(Runner.parseStreamLine("grok-stream-json", JSON.stringify({ type: "result", result: "制度同构" }), gState), "");
  assert.equal(gState.completed, true);

  // Hermes spec + stream parser
  const hSpec = Runner.buildCommandSpec({ backend: "hermes", commandPath: "/mock/hermes", model: "m1", thinking: "low", prompt: "hi" });
  assert.equal(hSpec.mode, "hermes-stream-json");
  assert.ok(hSpec.args.includes("--format") && hSpec.args[hSpec.args.indexOf("--format") + 1] === "stream-json");
  const hErr = { text: "", sawDelta: false, error: "", status: "", completed: false };
  Runner.parseStreamLine("hermes-stream-json", JSON.stringify({ type: "result", exit_code: 1, text: "API key rejected" }), hErr);
  assert.equal(hErr.error, "API key rejected");
  const hOk = { text: "", sawDelta: false, error: "", status: "", completed: false };
  assert.equal(Runner.parseStreamLine("hermes-stream-json", JSON.stringify({ type: "result", exit_code: 0, text: "完成" }), hOk), "完成");
  assert.equal(hOk.completed, true);

  const runnerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/cli-runner.js"), "utf8");
  assert.ok(
    runnerJs.includes("async function runAcpClient(") &&
      runnerJs.includes('acpArgs = ["--profile", "acp"') &&
      runnerJs.includes("async function runCodexAppServer(") &&
      runnerJs.includes("item/agentMessage/delta") &&
      runnerJs.includes("item/reasoning/summaryTextDelta") &&
      runnerJs.includes("thread/start") &&
      runnerJs.includes("turn/start") &&
      runnerJs.includes("hermes-acp") &&
      runnerJs.includes("async function readGrokSettingsModels("),
    "cli-runner.js must wire DSH ACP+--patch, Codex app-server, Grok models, and Hermes ACP",
  );
});

await test("Virtual-scope literature review strips [bXXXX] red citations & both prefs panes space buttons", () => {
  const virtualIndex = { isVirtualScope: true, blocks: {}, pageToBlock: {}, order: [], totalPages: 0, items: { ABCD1234: { title: "Paper A" } } };
  const res = MD.renderMarkdownWithCitations("理论基础[b0001][b0002]（[b0003]），后续研究[item:ABCD1234]。", { citeIndex: virtualIndex });
  assert.ok(!res.html.includes("data-block-id="), "virtual scope must never emit red paragraph data-block-id links");
  assert.ok(!res.html.includes("[b0001]") && !res.html.includes("[b0003]") && !res.html.includes("（）"), "virtual scope must strip [bXXXX] without empty parens");
  assert.ok(res.html.includes('data-item-key="ABCD1234"') && res.html.includes("az-cite-item") && res.html.includes(">[1]</a>"), "virtual scope must preserve blue [item:KEY] links");

  const vContract = sandbox.CLICompanionConstants.buildCitationContractForLang("简体中文", { virtualScope: true });
  assert.ok(vContract.includes("严禁输出任何单篇段落编号") && vContract.includes("[item:8位KEY]"), "virtual citation contract must forbid [bXXXX] and require [item:KEY]");

  const zamPrefs = fs.readFileSync(path.join(rootDir, "plugin/prefs.xhtml"), "utf8");
  const azPrefs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.xhtml"), "utf8");
  assert.ok(
    zamPrefs.includes("#zotero-agent-mcp-prefs hbox:not(.button-box) { gap: 8px; }") &&
      zamPrefs.includes("button:not([image]) > .button-box > .button-icon { display: none !important; }") &&
      zamPrefs.includes(".button-text { margin: 0 !important; text-align: center !important; }") &&
      zamPrefs.includes("min-height: 36px"),
    "Zotero-Agent prefs pane must space hbox buttons, center button text, and space client rows",
  );
  assert.ok(
    azPrefs.includes("#agent-zotero-prefs hbox:not(.button-box) { gap: 8px; }") &&
      azPrefs.includes("button:not([image]) > .button-box > .button-icon { display: none !important; }") &&
      azPrefs.includes(".button-text { margin: 0 !important; text-align: center !important; }") &&
      azPrefs.includes("min-height: 36px"),
    "Agent-Zotero prefs pane must space hbox buttons, center button text, and space client rows",
  );
});

await test("Permanent MinerU skip (>200 pages) prevents re-parse loops & Codex bypasses Node execve wrapper", () => {
  const PdfParser = sandbox.CLICompanionPdfParser;
  const over200 = {
    engine: "pymupdf",
    pages: 211,
    totalPages: 211,
    blocks: [{ id: "b0001", page: 1, type: "paragraph", text: "Building China" }],
    warnings: ["MinerU 失败已自动回退本地解析：MinerU 解析失败：number of pages exceeds limit (200 pages), please split the file and try again"],
  };
  assert.equal(PdfParser.isPermanentMineruSkip(over200), true, "211-page PDF must be marked permanent MinerU skip");
  assert.equal(PdfParser.isCacheCompatible(over200, "mineru", true), true, "211-page local fallback must satisfy mineru cache check");

  const normalFallback = {
    engine: "pymupdf",
    pages: 18,
    totalPages: 18,
    blocks: [{ id: "b0001", page: 1, type: "paragraph", text: "Short paper" }],
    warnings: ["MinerU 失败已自动回退本地解析：network timeout"],
  };
  assert.equal(PdfParser.isPermanentMineruSkip(normalFallback), false, "transient failure should not be permanently skipped");
  assert.equal(PdfParser.isCacheCompatible(normalFallback, "mineru", true), false, "transient fallback should still retry MinerU");

  const explicitSkip = {
    engine: "pymupdf",
    pages: 120,
    totalPages: 120,
    mineruSkipReason: "PDF 超过 MinerU 200MB 上限",
    blocks: [{ id: "b0001", page: 1, type: "paragraph", text: "Huge PDF" }],
  };
  assert.equal(PdfParser.isCacheCompatible(explicitSkip, "mineru", true), true, "explicit mineruSkipReason must satisfy mineru cache check");
  assert.equal(
    PdfParser.isPageLimitMessage("number of pages exceeds limit (200 pages), please split the file and try again"),
    true,
  );
  assert.equal(PdfParser.isPageLimitMessage("PDF 超过 MinerU 200MB 上限"), false);
  const pdfParserSrc = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/pdf-parser.js"), "utf8");
  assert.ok(
    pdfParserSrc.includes("超过 200 页，无法扫描为 Markdown（请拆分 PDF 后再试）") &&
      pdfParserSrc.includes("throw createPageLimitError(msg)"),
    "pdf-parser.js must fail directly on >200 pages instead of silently falling back",
  );
  const mcpSrc = fs.readFileSync(path.join(rootDir, "plugin/zotero-agent-mcp.js"), "utf8");
  assert.ok(
    mcpSrc.includes('"ocr_page_limit"') &&
      mcpSrc.includes("超过 200 页，无法扫描为 Markdown（请拆分 PDF 后再试）"),
    "zotero-agent-mcp.js must surface ocr_page_limit for >200 page PDFs",
  );
  const pkgVer = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")).version;
  const manVer = JSON.parse(fs.readFileSync(path.join(rootDir, "plugin/manifest.json"), "utf8")).version;
  const bridgeVer = fs.readFileSync(path.join(rootDir, "bridge/zotero-agent-mcp.mjs"), "utf8").match(/const VERSION = "([^"]+)"/)?.[1];
  const compVer = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8").match(/version:\s*"([^"]+)"/)?.[1];
  assert.equal(pkgVer, "0.99.0");
  assert.equal(manVer, "0.99.0");
  assert.equal(bridgeVer, "0.99.0");
  assert.equal(compVer, "0.99.0");

  const runnerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/cli-runner.js"), "utf8");
  assert.ok(
    runnerJs.includes("async function resolveNativeCodexBinary(") &&
      runnerJs.includes("disclaim: !isWindows()") &&
      runnerJs.includes("environmentAppend: false") &&
      !runnerJs.includes("proc.kill(15)"),
    "cli-runner.js must launch native Codex binary cleanly (with !isWindows() disclaim guard) and use ms timeout (not signal 15) in proc.kill()",
  );
});

await test("agent.js embeds official SVG icons for Grok, Hermes, and Oh My Pi (omp)", () => {
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  assert.ok(
    agentJs.includes("M9.27 15.29l7.978-5.897") && agentJs.includes("grok: {"),
    "agent.js must include official LobeHub Grok SVG mark",
  );
  assert.ok(
    agentJs.includes("M5.938 12.835c.127-.039") && agentJs.includes("hermes: {"),
    "agent.js must include official LobeHub NousResearch/Hermes SVG mark",
  );
  assert.ok(
    agentJs.includes("az-omp-__ID__") && agentJs.includes("M10 14h45v9h-9v33h-9V23h-9v22h-9V23h-9z"),
    "agent.js must include official Oh My Pi (omp) gradient SVG logo",
  );
});

await test("Collection selection auto-switches open companion & Zotero 11 multi-window libraryViews stay isolated", async () => {
  const bootstrapJs = fs.readFileSync(path.join(rootDir, "plugin/bootstrap.js"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");

  assert.ok(
    bootstrapJs.includes("function onLibraryViewLoad({ window, libraryView })") &&
      bootstrapJs.includes("function onLibraryViewUnload({ window, libraryView })"),
    "bootstrap.js must export Zotero 11 onLibraryViewLoad / onLibraryViewUnload hooks",
  );
  assert.ok(
    agentJs.includes("host.getAgentBootstrap(window)"),
    "agent.js must pass its own iframe window to getAgentBootstrap for multi-window isolation",
  );

  // Build two mock Zotero 11 windows with independent <library-view> elements & collection trees
  const makeFakeEl = (tag = "box", id = "") => {
    const attrs = {};
    const listeners = {};
    const el = {
      tagName: tag,
      id,
      className: "",
      style: {},
      dataset: {},
      children: [],
      parentNode: null,
      collapsed: false,
      offsetWidth: 380,
      setAttribute(k, v) {
        attrs[k] = String(v);
        if (k === "id") this.id = String(v);
        if (k === "class") this.className = String(v);
        if (k === "collapsed") this.collapsed = v === "true" || v === true;
      },
      getAttribute(k) {
        return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null;
      },
      removeAttribute(k) {
        delete attrs[k];
        if (k === "collapsed") this.collapsed = false;
      },
      appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
      },
      insertBefore(child, ref) {
        child.parentNode = this;
        const i = this.children.indexOf(ref);
        this.children.splice(i >= 0 ? i : this.children.length, 0, child);
        return child;
      },
      remove() {
        if (this.parentNode && Array.isArray(this.parentNode.children)) {
          const idx = this.parentNode.children.indexOf(this);
          if (idx >= 0) this.parentNode.children.splice(idx, 1);
        }
      },
      querySelector(sel) {
        if (sel === ".az-lib-companion-btn") {
          return this.children.find((c) => String(c.className || "").includes("az-lib-companion-btn")) || null;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          if (!node) return;
          if (sel === ".az-lib-companion-btn" && String(node.className || "").includes("az-lib-companion-btn")) {
            out.push(node);
          }
          for (const c of node.children || []) walk(c);
        };
        walk(this);
        return out;
      },
      addEventListener(type, fn) {
        (listeners[type] = listeners[type] || []).push(fn);
      },
      removeEventListener(type, fn) {
        if (!listeners[type]) return;
        listeners[type] = listeners[type].filter((f) => f !== fn);
      },
      dispatch(type) {
        for (const fn of listeners[type] || []) fn();
      },
      getBoundingClientRect() {
        return { width: 380, height: 700, top: 0, left: 0 };
      },
    };
    return el;
  };

  const makeFakeWindow = (windowID, colObj) => {
    const root = makeFakeEl("window");
    const hbox = root.appendChild(makeFakeEl("hbox"));
    const ctxPane = hbox.appendChild(makeFakeEl("box", "zotero-context-pane"));
    const toolbar = makeFakeEl("hbox", "zotero-items-toolbar");
    const addBtn = toolbar.appendChild(makeFakeEl("toolbarbutton", "zotero-tb-add"));
    const spinner = toolbar.appendChild(makeFakeEl("image", "zotero-tb-search-spinner"));
    const search = toolbar.appendChild(makeFakeEl("quick-search-textbox", "zotero-tb-search"));
    void addBtn; void search; void ctxPane;

    let currentCol = colObj;
    const selectListeners = [];
    const cv = {
      onSelect: {
        addListener(fn) { selectListeners.push(fn); },
        removeListener(fn) {
          const idx = selectListeners.indexOf(fn);
          if (idx >= 0) selectListeners.splice(idx, 1);
        },
      },
      getSelectedCollections() { return currentCol ? [currentCol] : []; },
      getSelectedLibraryIDs() { return [currentCol ? currentCol.libraryID : 1]; },
      async fireSelect(nextCol) {
        currentCol = nextCol;
        for (const fn of selectListeners.slice()) await fn();
      },
    };

    const doc = {
      getElementById(id) {
        const find = (node) => {
          if (node.id === id) return node;
          for (const c of node.children || []) {
            const hit = find(c);
            if (hit) return hit;
          }
          return null;
        };
        return find(root);
      },
      querySelectorAll(sel) {
        return root.querySelectorAll(sel);
      },
      createXULElement(tag) { return makeFakeEl(tag); },
      createElementNS(_ns, tag) {
        const el = makeFakeEl(tag);
        el.contentWindow = { parent: win };
        return el;
      },
    };

    const libraryView = {
      ownerDocument: doc,
      isVisible: true,
      collectionsView: cv,
      getElement(baseId) {
        if (baseId === "zotero-items-toolbar") return toolbar;
        if (baseId === "zotero-tb-search-spinner") return spinner;
        if (baseId === "zotero-tb-search") return search;
        return null;
      },
    };

    const win = {
      document: doc,
      Zotero_Tabs: { windowID, selectedID: "tab-lib", selectedIsLibrary: true, selectedType: "library" },
      ZoteroPane: {
        libraryView,
        libraryViews: [libraryView],
        collectionsView: cv,
        getLibraryView: () => libraryView,
        getSelectedCollection: () => currentCol,
        getSelectedLibraryID: () => (currentCol ? currentCol.libraryID : 1),
      },
      requestAnimationFrame: (fn) => fn(),
    };
    doc.defaultView = win;
    // Note: intentionally do NOT attach toolbar inside root so doc.getElementById("zotero-items-toolbar") returns null,
    // simulating Zotero 11 suffixed IDs inside <library-view>!
    return { win, libraryView, toolbar, search, cv, selectListeners };
  };

  const colA = { id: 1, key: "COLAAAA1", name: "分类A", libraryID: 1 };
  const colB = { id: 2, key: "COLBBBB2", name: "分类B", libraryID: 1 };
  const colC = { id: 3, key: "COLCCCC3", name: "分类C", libraryID: 1 };
  const w1 = makeFakeWindow("win-1", colA);
  const w2 = makeFakeWindow("win-2", colB);

  const sb = loadPluginSandbox();
  sb.Zotero.getMainWindows = () => [w1.win, w2.win];
  sb.Zotero.getMainWindow = () => w1.win;
  sb.Zotero.Libraries = { get: () => ({ name: "我的文库" }) };
  sb.Zotero.Collections = { get: (id) => ({ 1: colA, 2: colB, 3: colC }[id] || null) };
  const instrumented = companionJs.replace(
    "global.CLICompanion = exported;",
    "exported.__test = { state, openAgentPanel, closeAgentPanel, pushAgentPanelUpdate };\n  global.CLICompanion = exported;",
  );
  vm.runInContext(instrumented, vm.createContext(sb), { filename: "companion-multiwin.js" });
  const comp = sb.AgentZotero;
  await comp.startup({ id: "zotero-agent-mcp@yjy.dev", version: "0.99.0", rootURI: "file:///mock/", chromeReady: false });

  // 1. Both windows got their own companion button even when Zotero 11 hides suffixed IDs from document.getElementById
  comp.onLibraryViewLoad(w1.win, w1.libraryView);
  comp.onLibraryViewLoad(w2.win, w2.libraryView);
  const b1Idx = w1.toolbar.children.findIndex((c) => String(c.className).includes("az-lib-companion-btn"));
  const s1Idx = w1.toolbar.children.indexOf(w1.search);
  const b2Idx = w2.toolbar.children.findIndex((c) => String(c.className).includes("az-lib-companion-btn"));
  const s2Idx = w2.toolbar.children.indexOf(w2.search);
  assert.ok(b1Idx >= 0 && b1Idx > s1Idx, "window 1 libraryView must mount companion button at trailing end of toolbar");
  assert.ok(b2Idx >= 0 && b2Idx > s2Idx, "window 2 libraryView must mount companion button at trailing end of toolbar");

  // 2. Opening companion in Window 1 (colA) and Window 2 (colB) keeps states strictly isolated
  const ctxA = { isVirtualScope: true, scopeKind: "collection", key: "col_COLAAAA1", collectionKey: "COLAAAA1", collectionID: 1, collectionName: "分类A", libraryID: 1, title: "分类：分类A" };
  const ctxB = { isVirtualScope: true, scopeKind: "collection", key: "col_COLBBBB2", collectionKey: "COLBBBB2", collectionID: 2, collectionName: "分类B", libraryID: 1, title: "分类：分类B" };
  await comp.__test.openAgentPanel(ctxA, w1.win, { forceScope: true, fromLibraryPage: false });
  await comp.__test.openAgentPanel(ctxB, w2.win, { forceScope: true, fromLibraryPage: false });
  await new Promise((r) => setTimeout(r, 380));

  const w1Events = [];
  const w2Events = [];
  const bootW1 = await comp.getAgentBootstrap(w1.win.document.getElementById("az-agent-iframe").contentWindow);
  const bootW2 = await comp.getAgentBootstrap(w2.win.document.getElementById("az-agent-iframe").contentWindow);
  assert.equal(bootW1.snapshot.itemKey, "col_COLAAAA1", "window 1 bootstrap must return colA");
  assert.equal(bootW2.snapshot.itemKey, "col_COLBBBB2", "window 2 bootstrap must return colB");
  bootW1.bridge.setEventListener((p) => w1Events.push(p));
  bootW2.bridge.setEventListener((p) => w2Events.push(p));

  // Updates for colA must reach ONLY window 1, not window 2
  comp.__test.pushAgentPanelUpdate(ctxA, null, { statusText: "W1_ONLY" });
  assert.equal(w1Events.at(-1)?.statusText, "W1_ONLY");
  assert.equal(w2Events.length, 0, "window 2 must not receive updates meant for window 1's collection");

  // 3. Clicking colC in Window 1 auto-switches Window 1 ONLY (Window 2 stays on colB)
  await w1.cv.fireSelect(colC);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(w1Events.at(-1)?.itemKey, "col_COLCCCC3", "clicking colC in window 1 must auto-switch window 1 companion");
  assert.equal(w1Events.at(-1)?.title, "分类：分类C");
  assert.equal(w2Events.length, 0, "switching collection in window 1 must not affect window 2");

  // 4. Hidden libraryView or reader tab must NOT hijack companion
  w1.libraryView.isVisible = false;
  const countBeforeHidden = w1Events.length;
  await w1.cv.fireSelect(colA);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w1Events.length, countBeforeHidden, "hidden libraryView selection must not switch companion");
  w1.libraryView.isVisible = true;
  w1.win.Zotero_Tabs.selectedIsLibrary = false;
  w1.win.Zotero_Tabs.selectedType = "reader";
  await w1.cv.fireSelect(colA);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w1Events.length, countBeforeHidden, "reader tab must not switch companion on background collection change");
  w1.win.Zotero_Tabs.selectedIsLibrary = true;
  w1.win.Zotero_Tabs.selectedType = "library";

  // 5. Unloading Window 2 cleans up Window 2's button and listener without affecting Window 1
  comp.onMainWindowUnload(w2.win);
  assert.equal(w2.toolbar.children.filter((c) => String(c.className).includes("az-lib-companion-btn")).length, 0);
  assert.equal(w2.selectListeners.length, 0);
  assert.equal(w1.toolbar.children.filter((c) => String(c.className).includes("az-lib-companion-btn")).length, 1);
  assert.equal(w1.selectListeners.length, 1);

  comp.shutdown();
  assert.equal(w1.selectListeners.length, 0);
  assert.equal(w1.toolbar.children.filter((c) => String(c.className).includes("az-lib-companion-btn")).length, 0);
});

await test("reader.js footnote map prevents per-page cross-matching, supports legacy caches, cross-page continuation & endnotes", () => {
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const start = readerJs.indexOf("  const CIRCLED_DIGITS =");
  const end = readerJs.indexOf("  function closeFootnotePopover()");
  assert.ok(start > 0 && end > start, "could not slice footnote helpers from reader.js");

  const makeNode = (type, value = "") => ({
    nodeType: type,
    nodeValue: value,
    parentElement: null,
    children: [],
    replaceWith(frag) {
      const parent = this.parentElement;
      if (!parent) return;
      const list = parent.childNodes || parent.children;
      const idx = list.indexOf(this);
      if (idx === -1) return;
      const items = frag.nodeType === 11 ? frag.children : [frag];
      for (const it of items) it.parentElement = parent;
      list.splice(idx, 1, ...items);
    },
  });
  const makeEl = (tag) => {
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      className: "",
      dataset: {},
      textContent: "",
      title: "",
      children: [],
      parentElement: null,
      classList: { contains: (c) => el.className.split(/\s+/).includes(c) },
      closest: (sel) => (sel.split(/\s*,\s*/).some((s) => s === el.tagName.toLowerCase()) ? el : null),
      addEventListener() {},
      appendChild(child) {
        child.parentElement = el;
        el.children.push(child);
        return child;
      },
      querySelectorAll: () => [],
    };
    return el;
  };
  const fakeDoc = {
    createElement: (tag) => makeEl(tag),
    createTextNode: (v) => makeNode(3, v),
    createDocumentFragment: () => {
      const frag = {
        nodeType: 11,
        children: [],
        appendChild(c) {
          if (c && c.nodeType === 11) {
            frag.children.push(...c.children);
          } else {
            frag.children.push(c);
          }
          return c;
        },
      };
      return frag;
    },
    createTreeWalker: (root) => {
      const nodes = [];
      const walk = (node) => {
        for (const c of node.childNodes || node.children || []) {
          if (c.nodeType === 3) nodes.push(c);
          else walk(c);
        }
      };
      walk(root);
      let idx = 0;
      return { nextNode: () => (idx < nodes.length ? nodes[idx++] : null) };
    },
  };
  const fnCtx = {
    document: fakeDoc,
    Node: { TEXT_NODE: 3 },
    NodeFilter: { SHOW_TEXT: 4 },
    Map,
    Set,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Math,
    parseInt,
    Boolean,
    openFootnotePopover() {},
  };
  vm.runInContext(
    `${readerJs.slice(start, end)}\nglobalThis.FN = { buildFootnoteMap, lookupFootnote, enhanceFootnotesInEl };`,
    vm.createContext(fnCtx),
  );
  const { buildFootnoteMap, lookupFootnote, enhanceFootnotesInEl } = fnCtx.FN;

  // 1. Per-page restarting numbering: p.1 ①, p.2 ①, p.3 ① exact match; deleting p.1 ① and p.3 ① must NOT cross-match p.2 ①
  const basePerPage = [
    { id: "p1_body", page: 1, type: "paragraph", text: "正文一①以及补充②。" },
    { id: "fn_p1_1", page: 1, type: "footnote", text: "① 第一页第一注。" },
    { id: "fn_p1_2", page: 1, type: "footnote", text: "② 第一页第二注。" },
    { id: "p2_body", page: 2, type: "paragraph", text: "正文二①以及补充②。" },
    { id: "fn_p2_1", page: 2, type: "footnote", text: "① 第二页第一注。" },
    { id: "fn_p2_2", page: 2, type: "footnote", text: "② 第二页第二注。" },
    { id: "p3_body", page: 3, type: "paragraph", text: "正文三①。" },
    { id: "fn_p3_1", page: 3, type: "footnote", text: "① 第三页第一注。" },
  ];
  const fullMap = buildFootnoteMap(basePerPage);
  assert.equal(fullMap.isPerPage, true);
  assert.equal(lookupFootnote(fullMap, 1, "①")?.id, "fn_p1_1");
  assert.equal(lookupFootnote(fullMap, 2, "①")?.id, "fn_p2_1");
  assert.equal(lookupFootnote(fullMap, 3, "①")?.id, "fn_p3_1");

  const deletedMap = buildFootnoteMap(basePerPage.filter((b) => b.id !== "fn_p1_1" && b.id !== "fn_p3_1"));
  assert.equal(deletedMap.isPerPage, true, "remaining p.1/p.2 duplicate ② keeps per-page mode active");
  assert.equal(lookupFootnote(deletedMap, 1, "①"), null, "missing p.1 ① must NOT cross-match p.2 ①");
  assert.equal(lookupFootnote(deletedMap, 3, "①"), null, "missing p.3 ① must NOT cross-match p.2 ①");
  assert.equal(lookupFootnote(deletedMap, 2, "①")?.id, "fn_p2_1");

  // 2. Legacy cache compatibility: reference/paragraph circled, quote footnote, inline split, questionnaire exclusion, Roman ^i^
  const legacyMap = buildFootnoteMap([
    { id: "leg_ref", page: 1, type: "reference", text: "① 旧缓存误标为 reference 的脚注。" },
    { id: "leg_para", page: 1, type: "paragraph", text: "② 旧缓存误标为 paragraph 的脚注。" },
    { id: "leg_q1", page: 1, type: "quote", text: "> ③ 引用块脚注。" },
    { id: "leg_q2", page: 1, type: "quote", text: "> \\* 星号引用注释。" },
    { id: "leg_inline", page: 2, type: "paragraph", text: "① 第一条行内脚注。② 第二条行内脚注。" },
    { id: "leg_opt1", page: 2, type: "paragraph", text: "① 是 ② 否 ③ 不知道" },
    { id: "leg_opt2", page: 2, type: "paragraph", text: "⑥ 其他" },
    { id: "leg_rom1", page: 3, type: "footnote", text: "i First roman note." },
    { id: "leg_rom3", page: 3, type: "footnote", text: "iii Third roman note." },
  ]);
  assert.equal(lookupFootnote(legacyMap, 1, "①")?.id, "leg_ref");
  assert.equal(lookupFootnote(legacyMap, 1, "②")?.id, "leg_para");
  assert.equal(lookupFootnote(legacyMap, 1, "③")?.id, "leg_q1");
  assert.equal(lookupFootnote(legacyMap, 1, "③")?.text, "引用块脚注。");
  assert.equal(lookupFootnote(legacyMap, 1, "*")?.id, "leg_q2");
  assert.equal(lookupFootnote(legacyMap, 2, "①")?.id, "leg_inline");
  assert.equal(lookupFootnote(legacyMap, 2, "②")?.id, "leg_inline_1");
  assert.equal(legacyMap.hiddenIds.has("leg_opt1"), false, "questionnaire choice line must not be absorbed");
  assert.equal(legacyMap.hiddenIds.has("leg_opt2"), false, "short questionnaire option must not be absorbed");
  assert.equal(lookupFootnote(legacyMap, 3, "i")?.id, "leg_rom1");
  assert.equal(lookupFootnote(legacyMap, 3, "iii")?.id, "leg_rom3");

  // enhanceFootnotesInEl: strict lowercase paired ^i^..^xx^ converts when backed; x^2 / a^i / ^I^ / unbacked ^v^ stay intact
  const root = makeEl("div");
  root.appendChild(makeNode(3, "platform^i^ and ^iii^ vs x^2, a^i, ^I^, ^v^"));
  enhanceFootnotesInEl(root, 3, legacyMap);
  const buttons = root.children.filter((c) => c.tagName === "SUP").map((s) => s.children[0]?.textContent);
  assert.deepEqual(Array.from(buttons), ["i", "iii"]);
  const plainText = root.children.filter((c) => c.nodeType === 3).map((t) => t.nodeValue).join("");
  assert.ok(plainText.includes("x^2, a^i, ^I^, ^v^"), `unexpected plain text: ${plainText}`);

  // 3. Per-page cross-page continuation: allowed when p+1 has same number and NO inline marker on p+1 body
  const contAllowedMap = buildFootnoteMap([
    { id: "cp1_b", page: 1, type: "paragraph", text: "正文一①以及②。" },
    { id: "cp1_2", page: 1, type: "footnote", text: "② 第一页第二注。" },
    { id: "cp2_b", page: 2, type: "paragraph", text: "第二页正文不含首号标记，但有②标记。" },
    { id: "cp2_1", page: 2, type: "footnote", text: "① 续到第二页的第一注。" },
    { id: "cp2_2", page: 2, type: "footnote", text: "② 第二页第二注。" },
  ]);
  assert.equal(contAllowedMap.isPerPage, true);
  assert.equal(lookupFootnote(contAllowedMap, 1, "①")?.id, "cp2_1", "should allow p+1 continuation when p+1 body lacks inline marker");

  // 4. Continuous / endnote mode (no restart, or duplicate with >=11 highNum) keeps byGlobal fallback
  const endnoteMap = buildFootnoteMap([
    { id: "en_body", page: 2, type: "paragraph", text: "See note ② and note ⑫." },
    { id: "en_2", page: 15, type: "footnote", text: "② Endnote two." },
    { id: "en_12", page: 15, type: "footnote", text: "12 Endnote twelve." },
    { id: "en_dup", page: 16, type: "footnote", text: "② OCR-truncated endnote twenty-two." },
  ]);
  assert.equal(endnoteMap.isPerPage, false, "highNum >= 11 must prevent false per-page mode");
  assert.equal(lookupFootnote(endnoteMap, 2, "②")?.id, "en_2", "endnote mode must keep byGlobal fallback");
  assert.equal(lookupFootnote(endnoteMap, 2, "12")?.id, "en_12");
});

await test("reader.js citation matching fixes hyphens, folded Latin, 4F7HX9WP multi-cites, refMap parsing & numeric math guards", () => {
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const s1 = readerJs.indexOf("  function extractLeadingRefNums(");
  const e1 = readerJs.indexOf("\n  function clearRefTargetHighlight(", s1);
  const s2 = readerJs.indexOf("  function createInlineRefEl(");
  const e2 = readerJs.indexOf("\n  function updateBlockTranslation(", s2);
  assert.ok(s1 > 0 && e1 > s1 && s2 > e1 && e2 > s2, "could not slice citation helpers from reader.js");

  const makeNode = (type, value = "") => ({
    nodeType: type,
    nodeValue: value,
    parentElement: null,
    children: [],
    replaceWith(frag) {
      const parent = this.parentElement;
      if (!parent) return;
      const list = parent.childNodes || parent.children;
      const idx = list.indexOf(this);
      if (idx === -1) return;
      const items = frag.nodeType === 11 ? frag.children : [frag];
      for (const it of items) it.parentElement = parent;
      list.splice(idx, 1, ...items);
    },
  });
  const matchesSimple = (el, sel) => {
    const s = sel.trim();
    if (!s) return false;
    const cls = el.className ? el.className.split(/\s+/).filter(Boolean) : [];
    const m = s.match(/^([a-z0-9]+)?(?:\.([a-z0-9_-]+))?$/i);
    if (!m) return false;
    if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
    if (m[2] && !cls.includes(m[2])) return false;
    return true;
  };
  const makeEl = (tag, className = "") => {
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      className,
      dataset: {},
      textContent: "",
      title: "",
      childNodes: [],
      get children() {
        return el.childNodes.filter((c) => c.nodeType === 1);
      },
      parentElement: null,
      get firstElementChild() {
        return el.childNodes.find((c) => c.nodeType === 1) || null;
      },
      classList: { contains: (c) => el.className.split(/\s+/).includes(c) },
      setAttribute() {},
      closest(sel) {
        const sels = sel.split(/\s*,\s*/);
        let cur = el;
        while (cur) {
          if (cur.nodeType === 1 && sels.some((s) => matchesSimple(cur, s))) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      addEventListener() {},
      appendChild(child) {
        if (child.nodeType === 11) {
          for (const it of child.children) {
            it.parentElement = el;
            el.childNodes.push(it);
          }
        } else {
          child.parentElement = el;
          el.childNodes.push(child);
        }
        return child;
      },
      replaceWith(frag) {
        const parent = this.parentElement;
        if (!parent) return;
        const idx = parent.childNodes.indexOf(this);
        if (idx === -1) return;
        const items = frag.nodeType === 11 ? frag.children : [frag];
        for (const it of items) it.parentElement = parent;
        parent.childNodes.splice(idx, 1, ...items);
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          for (const c of node.childNodes || []) {
            if (c.nodeType === 1) {
              if (matchesSimple(c, sel)) out.push(c);
              walk(c);
            }
          }
        };
        walk(el);
        return out;
      },
    };
    return el;
  };
  const fakeDoc = {
    createElement: (tag) => makeEl(tag),
    createTextNode: (v) => makeNode(3, v),
    createDocumentFragment: () => {
      const frag = {
        nodeType: 11,
        children: [],
        appendChild(c) {
          if (c && c.nodeType === 11) {
            frag.children.push(...c.children);
          } else {
            frag.children.push(c);
          }
          return c;
        },
      };
      return frag;
    },
    createTreeWalker: (root) => {
      const nodes = [];
      const walk = (node) => {
        for (const c of node.childNodes || node.children || []) {
          if (c.nodeType === 3) nodes.push(c);
          else walk(c);
        }
      };
      walk(root);
      let idx = 0;
      return { nextNode: () => (idx < nodes.length ? nodes[idx++] : null) };
    },
  };
  const citeCtx = {
    document: fakeDoc,
    NodeFilter: { SHOW_TEXT: 4 },
    Map,
    Set,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Math,
    parseInt,
    Boolean,
    jumpToReferenceBlock() {},
  };
  vm.runInContext(
    `${readerJs.slice(s1, e1)}\n${readerJs.slice(s2, e2)}\nglobalThis.C = { buildReferenceMap, lookupReference, enhanceNumericRefsInEl, enhanceAuthorYearRefsInEl };`,
    vm.createContext(citeCtx),
  );
  const { buildReferenceMap, lookupReference, enhanceNumericRefsInEl, enhanceAuthorYearRefsInEl } = citeCtx.C;

  const collectRefs = (root) => {
    const hits = [];
    const walk = (node) => {
      for (const c of node.childNodes || node.children || []) {
        if (c.nodeType === 1) {
          if (c.className && c.className.includes("cc-author-ref")) {
            hits.push({ id: c.dataset.refId, label: c.textContent, title: c.title });
          }
          walk(c);
        }
      }
    };
    walk(root);
    return hits;
  };
  const flattenText = (node) => {
    if (node.nodeType === 3) return node.nodeValue;
    const kids = node.childNodes || node.children || [];
    return kids.length ? kids.map(flattenText).join("") : (node.textContent || "");
  };

  // Build comprehensive reference map covering all #33 fixes
  const refBlocks = [
    { id: "r_ioo", type: "reference", text: "The Internet of Ownership, 2016. Directory. Available at: <https://ioo.coop/directory/>." },
    { id: "r_pcc", type: "reference", text: "Platform Cooperativism Consortium, 2021. Directory. Available at: <https://directory.platform.coop/>." },
    { id: "r_ben", type: "reference", text: "Ben-Ner, A. 1988. Comparative empirical observations on worker-owned and capitalist firms." },
    { id: "r_pet", type: "reference", text: "Peticca-Harris, A., deGama, N., & Ravishankar, M. N. 2018. Postcapitalist precarious work." },
    { id: "r_euo", type: "reference", text: "EU-OSHA. 2015a. A review on the future of work." },
    { id: "r_cal", type: "reference", text: "Çalışkan, K., & Callon, M. 2009. Economization, part 1." },
    { id: "r_odo", type: "reference", text: "O'Donovan, C. 2016. Uber driver lawsuits." },
    { id: "r_del", type: "reference", text: "Deliveroo. 2021. Annual report." },
    { id: "r_alj", type: "reference", text: "Al Jazeera. 2017. Gig economy report." },
    { id: "r_usd", type: "reference", text: "U.S. Department of Labor. 2015. Misclassification guide." },
    { id: "r_no", type: "reference", text: "World Bank. No. 12077, (2006b). Policy Research Working Paper." },
    { id: "r_rng", type: "reference", text: "Autor, D., Chin, C., Salomons, A., & Seegmiller, B. 2024. New Frontiers: The Origins and Content of New Work, 1940–2018 [J]. QJE, 2024." },
    { id: "r_iso", type: "reference", text: "OECD. 2016-01-28. Automation and Independent Work." },
    { id: "r_sch", type: "reference", text: "Schumpeter, J. A. [1911 (1934)]. The Theory of Economic Development." },
    { id: "r_fc", type: "reference", text: "Cortés, P., & Pan, J. Forthcoming. Children and the Remaining Gender Gap in the 2000s." },
    { id: "r_ip", type: "reference", text: "Fairhurst, G., & Cooren, F. In press. Leadership as hybrid." },
    { id: "r_nd", type: "reference", text: "US Energy Information Administration. n.d. Electricity overview." },
    { id: "r_ilo1", type: "reference", text: "ILO. 2014. World of Work Report." },
    { id: "r_ilo2", type: "reference", text: "–. 2015a. Non-standard forms of employment." },
    { id: "r_ev", type: "reference", text: "D. S. Evans. 2003. Some Empirical Aspects of Multi-sided Platform Industries." },
    { id: "r_bls", type: "reference", text: "U.S. Bureau of Labor Statistics. 2018. Contingent and Alternative Employment Arrangements." },
    { id: "r_cyr", type: "reference", text: "Гимпельсон, В. Е. 2019. Рынок труда в России." },
    { id: "r_kur1", type: "reference", text: "Kuran, T. 1991. Now out of never." },
    { id: "r_kur2", type: "reference", text: "Kuran, T. 1995. Private truths, public lies." },
    { id: "r_kur3", type: "reference", text: "Kuran, T. 1997. Islam and Mammon." },
    { id: "r_lj1", type: "reference", text: "李骏. 2016. 社会网络与收入." },
    { id: "r_lj2", type: "reference", text: "李骏. 2018. 城市化与流动." },
    { id: "r_a16a", type: "reference", text: "Acemoglu, D. 2016a. Robots and jobs." },
    { id: "r_a16b", type: "reference", text: "Acemoglu, D. 2016b. Tasks and automation." },
    { id: "r_gaw", type: "reference", text: "Gawer, A., & Cusumano, M. A. [2002]. Platform Leadership." },
    { id: "r_pol", type: "reference", text: "Polanyi, K. 1944/2001. The Great Transformation." },
    { id: "r_gil", type: "reference", text: "Gilson, R., Sabel, C., & Scott, R. 2009. Contracting for Innovation." },
    { id: "r_lan", type: "reference", text: "Landes, D. 1998. The Wealth and Poverty of Nations." },
    { id: "r_col", type: "reference", text: "Colfer, L. J., & Baldwin, C. Y. 2016. The mirroring hypothesis." },
    { id: "r_hur", type: "reference", text: "Hurst, E., & Pugsley, B. W. 2015. Non-pecuniary benefits." },
    { id: "r_bel", type: "reference", text: "Bellon, A., et al. 2021. Personal wealth and entrepreneurship." },
    { id: "r_n1", type: "reference", text: "[1] First numeric reference." },
    { id: "r_n3", type: "reference", text: "[3] Third numeric reference." },
    { id: "r_n4", type: "reference", text: "[4] Fourth numeric reference." },
    { id: "r_n13", type: "reference", text: "[13] Thirteenth numeric reference." },
    { id: "r_n14", type: "reference", text: "[14] Fourteenth numeric reference." },
  ];
  const rm = buildReferenceMap(refBlocks);

  // 1. Hyphenated surnames, folded Latin, domains, org spacing & dot-initial orgs
  assert.equal(lookupReference(rm, "Ben-Ner", "1988")?.id, "r_ben");
  assert.equal(lookupReference(rm, "Ben\u2010Ner", "1988")?.id, "r_ben");
  assert.equal(lookupReference(rm, "Peticca-Harris et al.", "2018")?.id, "r_pet");
  assert.equal(lookupReference(rm, "EU-OSHA", "2015a")?.id, "r_euo");
  assert.equal(lookupReference(rm, "Caliskan & Callon", "2009")?.id, "r_cal");
  assert.equal(lookupReference(rm, "O’Donovan", "2016")?.id, "r_odo");
  assert.equal(lookupReference(rm, "Deliveroo.co.uk", "2021")?.id, "r_del");
  assert.equal(lookupReference(rm, "AlJazeera", "2017")?.id, "r_alj");
  assert.equal(lookupReference(rm, "U.S Department of Labor", "2015")?.id, "r_usd");

  // 2. buildReferenceMap parsing fixes
  assert.ok(rm.byId.get("r_ioo").text.includes("https://ioo.coop/directory/"), "angle-bracket URL must be preserved");
  assert.equal(rm.byId.get("r_no").yearBase, "2006", "No. 12077 must not be parsed as year 2077");
  assert.equal(rm.byId.get("r_rng").yearBase, "2024", "1940–2018 title range must not steal publication year 2024");
  assert.equal(rm.byId.get("r_iso").yearBase, "2016", "ISO date 2016-01-28 must parse year 2016");
  assert.equal(lookupReference(rm, "Schumpeter", "1934")?.id, "r_sch");
  assert.equal(lookupReference(rm, "Schumpeter", "1911")?.id, "r_sch");
  assert.equal(rm.byId.get("r_fc").yearBase, "forthcoming", "forthcoming must not grab 2000s decade");
  assert.equal(lookupReference(rm, "Cortés and Pan", "forthcoming")?.id, "r_fc");
  assert.equal(lookupReference(rm, "Fairhurst & Cooren", "in press")?.id, "r_ip");
  assert.equal(lookupReference(rm, "US Energy Information Administration", "n.d.")?.id, "r_nd");
  assert.equal(lookupReference(rm, "ILO", "2015a")?.id, "r_ilo2", "en-dash ditto must inherit ILO");
  assert.equal(rm.byId.get("r_ev").firstSurname, "evans");
  assert.equal(rm.byId.get("r_bls").firstSurname, "us");
  assert.equal(rm.byId.get("r_cyr").firstSurname, "гимпельсон");

  // 3. 4F7HX9WP multi-cites, Chinese wrappers, variants, narrative comma guard & long parens
  const checkAuthorYear = (text) => {
    const root = makeEl("div");
    root.appendChild(makeNode(3, text));
    enhanceAuthorYearRefsInEl(root, "b1", rm);
    return { hits: collectRefs(root), flat: flattenText(root) };
  };

  const en4f = checkAuthorYear("(collected in directories of The Internet of Ownership, 2016 and Platform Cooperativism Consortium, 2021)");
  assert.deepEqual(en4f.hits.map((h) => h.id), ["r_ioo", "r_pcc"]);
  assert.equal(en4f.flat, "(collected in directories of The Internet of Ownership, 2016 and Platform Cooperativism Consortium, 2021)");

  const zh4f = checkAuthorYear("（收录于 The Internet of Ownership, 2016 和 Platform Cooperativism Consortium, 2021 的名录中）");
  assert.deepEqual(zh4f.hits.map((h) => h.id), ["r_ioo", "r_pcc"]);
  assert.deepEqual(zh4f.hits.map((h) => h.label), ["The Internet of Ownership, 2016", "Platform Cooperativism Consortium, 2021"]);
  assert.equal(zh4f.flat, "（收录于 The Internet of Ownership, 2016 和 Platform Cooperativism Consortium, 2021 的名录中）");

  const orMulti = checkAuthorYear("(Hurst and Pugsley, 2015 or Bellon et al., 2021)");
  assert.deepEqual(orMulti.hits.map((h) => h.id), ["r_hur", "r_bel"]);

  const kuran = checkAuthorYear("（Kuran，1991、1995、1997）");
  assert.deepEqual(kuran.hits.map((h) => h.id), ["r_kur1", "r_kur2", "r_kur3"]);

  const lijun = checkAuthorYear("李骏(2016;2018)");
  assert.deepEqual(lijun.hits.map((h) => h.id), ["r_lj1", "r_lj2"]);

  const compact = checkAuthorYear("(Acemoglu, 2016a,b)");
  assert.deepEqual(compact.hits.map((h) => h.id), ["r_a16a", "r_a16b"]);

  const brkYr = checkAuthorYear("Gawer and Cusumano [2002]");
  assert.deepEqual(brkYr.hits.map((h) => h.id), ["r_gaw"]);

  const slashYr = checkAuthorYear("Polanyi (1944/2001)");
  assert.deepEqual(slashYr.hits.map((h) => h.id), ["r_pol"]);

  const etAlTypo = checkAuthorYear("(Gilson et. al, 2009)");
  assert.deepEqual(etAlTypo.hits.map((h) => h.id), ["r_gil"]);

  const zhCh = checkAuthorYear("Landes (1998, 第19章和第20章)");
  assert.deepEqual(zhCh.hits.map((h) => h.id), ["r_lan"]);

  const narrComma = checkAuthorYear("Although, Colfer and Baldwin (2016)");
  assert.deepEqual(narrComma.hits.map((h) => h.id), ["r_col"]);

  // Long parenthetical (>220 and <=520 chars) still links cleanly
  const longParen =
    "(see Ben-Ner, 1988; Peticca-Harris et al., 2018; EU-OSHA, 2015a; Caliskan & Callon, 2009; O’Donovan, 2016; Deliveroo.co.uk, 2021; AlJazeera, 2017; U.S Department of Labor, 2015; Platform Cooperativism Consortium, 2021; The Internet of Ownership, 2016; Hurst and Pugsley, 2015)";
  assert.ok(longParen.length > 220 && longParen.length <= 520, `len=${longParen.length}`);
  const longRes = checkAuthorYear(longParen);
  assert.ok(
    longRes.hits.map((h) => h.id).includes("r_ben") &&
      longRes.hits.map((h) => h.id).includes("r_pet") &&
      longRes.hits.map((h) => h.id).includes("r_euo") &&
      longRes.hits.length >= 10,
    `expected >=10 hits in long paren, got ${JSON.stringify(longRes.hits.map((h) => h.id))}`,
  );

  // 4. enhanceNumericRefsInEl: chained sup [3][4] & [13][14] link; math interval $[0,1]$ MUST NOT link
  const numRoot = makeEl("div");
  const supEl = makeEl("sup");
  supEl.textContent = "[3][4]";
  supEl.appendChild(makeNode(3, "[3][4]"));
  numRoot.appendChild(supEl);
  const mathSupWrap = makeEl("span", "cc-math-inline");
  mathSupWrap.textContent = "[13][14]";
  const mathSupInner = makeEl("sup");
  mathSupInner.textContent = "[13][14]";
  mathSupInner.appendChild(makeNode(3, "[13][14]"));
  mathSupWrap.appendChild(mathSupInner);
  numRoot.appendChild(mathSupWrap);
  const mathInterval = makeEl("span", "cc-math-inline");
  mathInterval.appendChild(makeNode(3, "[0,1]"));
  numRoot.appendChild(mathInterval);

  enhanceNumericRefsInEl(numRoot, "b2", rm);
  const numHits = collectRefs(numRoot);
  assert.deepEqual(numHits.map((h) => h.id), ["r_n3", "r_n4", "r_n13", "r_n14"], "must link chained sup citations and never mislink math [0,1]");
});

test("cache.js detects corrupted/truncated translations and prefs exposes one-click rescan", () => {
  const pluginRoot = path.join(rootDir, "plugin/agent-zotero");
  const cacheCode = fs.readFileSync(path.join(pluginRoot, "core/cache.js"), "utf8");
  const cacheCtx = {
    module: { exports: {} },
    PathUtils: { join: (...parts) => parts.join("/") },
    Zotero: { Profile: { dir: "/mock" }, logError: () => {} },
    IOUtils: {},
  };
  cacheCtx.globalThis = cacheCtx;
  vm.runInNewContext(cacheCode, cacheCtx);
  const { inspectTranslationHealth } = cacheCtx.CLICompanionCache;

  const healthyDoc = {
    blocks: [
      { id: "b1", type: "paragraph", text: "This study builds on Acemoglu (2018) and Autor (2019) to show clear labor market polarization across urban districts over several decades." },
      { id: "b2", type: "paragraph", text: "The authors interviewed forty platform workers during the spring fieldwork and documented how algorithmic dispatch reshapes daily schedules across the city.5" },
    ],
  };
  const healthyTr = {
    b1: "本文基于 Acemoglu（2018）和 Autor（2019）的研究，揭示了数十年来城市地区的劳动力市场极化现象。",
    b2: "作者在春季田野调查中访谈了四十名平台劳动者，并记录了算法派单如何重塑整座城市的日常工作安排。5",
  };
  assert.equal(inspectTranslationHealth(healthyDoc, healthyTr).corrupted, false);

  // Empty parentheses + year loss (836ULNPN-style)
  const emptyParenTr = {
    b1: "本文基于（  ）和（  ）的研究，揭示了劳动力市场极化现象。",
    b2: healthyTr.b2,
  };
  const epRes = inspectTranslationHealth(healthyDoc, emptyParenTr);
  assert.equal(epRes.corrupted, true);
  assert.ok(epRes.emptyParens >= 2 && epRes.yearLoss >= 1);

  // Truncated mid-sentence / dangling paren (LCZEUR8C / T4PD6SSL-style)
  const longDoc = {
    blocks: [{ id: "b1", type: "paragraph", text: "A".repeat(400) + "." }],
  };
  assert.equal(inspectTranslationHealth(longDoc, { b1: "这是一个在半截截断的译文（Pacanowsky & O’Donnell-Trujillo, 1983;" }).corrupted, true);
  assert.equal(inspectTranslationHealth(longDoc, { b1: "图 4 看起来类似于极化的图形，工资持续上升" }).corrupted, true);

  // Block ID drift (KJAS3UN5-style)
  const driftRes = inspectTranslationHealth(longDoc, { b1: "$$\\frac{x}{y} = z$$" });
  assert.equal(driftRes.drift, 1);
  assert.deepEqual([...driftRes.badIds], ["b1"]);

  // Severe drift triggers full re-translation flag (orphans >= 15 or drift >= 3)
  const orphanTr = {};
  for (let i = 1; i <= 15; i++) orphanTr["x" + i] = "orphan";
  const sevRes = inspectTranslationHealth(healthyDoc, orphanTr);
  assert.equal(sevRes.corrupted, true);
  assert.equal(sevRes.severeDrift, true);
  assert.equal(sevRes.orphanIds.length, 15);

  // LLM meta-note (RT78U4FL-style)
  const metaRes = inspectTranslationHealth(healthyDoc, { b1: "（注：本段译文已并入上文，此处保留原块结构：）" });
  assert.equal(metaRes.metaNotes, 1);
  assert.deepEqual([...metaRes.badIds], ["b1"]);

  // Preferences & companion wiring
  const prefsXhtml = fs.readFileSync(path.join(pluginRoot, "prefs/preferences.xhtml"), "utf8");
  const prefsJs = fs.readFileSync(path.join(pluginRoot, "prefs/preferences.js"), "utf8");
  const companionJs = fs.readFileSync(path.join(pluginRoot, "core/companion.js"), "utf8");
  assert.ok(prefsXhtml.includes('id="az-tr-health-text"') && prefsXhtml.includes('id="az-btn-repair-tr"') && !prefsXhtml.includes('id="az-btn-rescan-tr"'));
  assert.ok(prefsJs.includes("scanTranslationHealth") && prefsJs.includes("repairCorruptedTranslations") && prefsJs.includes("trHealthRepair"));
  assert.ok(companionJs.includes("scanTranslationHealth: () => Cache.scanTranslationHealth()"));
  assert.ok(companionJs.includes("async repairCorruptedTranslations(") && companionJs.includes("stopRepairTranslations"));
});

await test("WRCCTCEI regressions: unified translation progress, unclosed-paren citation fallback & companion clean/translate race", () => {
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");

  // 1. reader.js unified isTranslatableBlock + countTranslationProgress
  const pStart = readerJs.indexOf("  function isTranslatableBlock(");
  const pEnd = readerJs.indexOf("\n  function updateMetaBar(", pStart);
  assert.ok(pStart > 0 && pEnd > pStart, "could not slice progress helpers from reader.js");
  const { isTranslatableBlock, countTranslationProgress } = new Function(
    `${readerJs.slice(pStart, pEnd)}\nreturn { isTranslatableBlock, countTranslationProgress };`,
  )();

  assert.equal(isTranslatableBlock({ id: "n1", type: "paragraph", text: "12 / 34" }), false, "pure numeric/punct line must be skipped");
  assert.equal(isTranslatableBlock({ id: "n2", type: "paragraph", text: "2024—2025" }), false);
  assert.equal(isTranslatableBlock({ id: "r1", type: "reference", text: "Gandini, 2019." }), false);
  assert.equal(isTranslatableBlock({ id: "p1", type: "paragraph", text: "Valid sentence." }), true);

  const synthBlocks = [
    ...Array.from({ length: 74 }, (_, i) => ({ id: `ok${i}`, type: "paragraph", text: `Paragraph ${i}.` })),
    { id: "b0165", type: "paragraph", text: "Author bio." },
    { id: "b0166", type: "paragraph", text: "Date submitted." },
    { id: "b0167", type: "paragraph", text: "Date accepted." },
    { id: "pg_num", type: "paragraph", text: "14 - 15" },
    { id: "ref_1", type: "reference", text: "Gandini, 2019." },
  ];
  const synthTr = {};
  for (let i = 0; i < 74; i++) synthTr[`ok${i}`] = `译文 ${i}`;
  // 4 orphan keys + 1 residual reference key must be ignored
  synthTr.b0003 = "孤儿 1";
  synthTr.b0019 = "孤儿 2";
  synthTr.b0030 = "孤儿 3";
  synthTr.b0042 = "孤儿 4";
  synthTr.ref_1 = "非可译残留";
  assert.deepEqual(countTranslationProgress({ blocks: synthBlocks }, synthTr), {
    done: 74,
    total: 77,
    missing: 3,
  });

  // 2. reader.js unclosed-paren citation fallback (trailing open & leading orphan close with prevUnclosedParen)
  const s1 = readerJs.indexOf("  function extractLeadingRefNums(");
  const e1 = readerJs.indexOf("\n  function clearRefTargetHighlight(", s1);
  const s2 = readerJs.indexOf("  function createInlineRefEl(");
  const e2 = readerJs.indexOf("\n  function updateBlockTranslation(", s2);
  assert.ok(s1 > 0 && e1 > s1 && s2 > e1 && e2 > s2);

  const makeNode = (type, value = "") => ({
    nodeType: type,
    nodeValue: value,
    parentElement: null,
    childNodes: [],
    replaceWith(frag) {
      const parent = this.parentElement;
      if (!parent) return;
      const idx = parent.childNodes.indexOf(this);
      if (idx === -1) return;
      const items = frag.nodeType === 11 ? frag.childNodes : [frag];
      for (const it of items) it.parentElement = parent;
      parent.childNodes.splice(idx, 1, ...items);
    },
  });
  const makeEl = (tag, className = "") => {
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      className,
      dataset: {},
      textContent: "",
      title: "",
      childNodes: [],
      parentElement: null,
      classList: { contains: (c) => el.className.split(/\s+/).includes(c) },
      setAttribute() {},
      closest: () => null,
      addEventListener() {},
      appendChild(child) {
        if (child.nodeType === 11) {
          for (const it of child.childNodes) {
            it.parentElement = el;
            el.childNodes.push(it);
          }
        } else {
          child.parentElement = el;
          el.childNodes.push(child);
        }
        return child;
      },
      querySelectorAll: () => [],
    };
    return el;
  };
  const fakeDoc = {
    createElement: (tag) => makeEl(tag),
    createTextNode: (v) => makeNode(3, v),
    createDocumentFragment: () => {
      const f = {
        nodeType: 11,
        childNodes: [],
        appendChild(c) {
          if (c && c.nodeType === 11) f.childNodes.push(...c.childNodes);
          else f.childNodes.push(c);
          return c;
        },
      };
      return f;
    },
    createTreeWalker: (root) => {
      const nodes = [];
      const walk = (node) => {
        for (const c of node.childNodes || []) {
          if (c.nodeType === 3) nodes.push(c);
          else walk(c);
        }
      };
      walk(root);
      let idx = 0;
      return { nextNode: () => (idx < nodes.length ? nodes[idx++] : null) };
    },
  };
  const uCtx = {
    document: fakeDoc,
    NodeFilter: { SHOW_TEXT: 4 },
    Map,
    Set,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Math,
    parseInt,
    Boolean,
    jumpToReferenceBlock() {},
  };
  vm.runInContext(
    `${readerJs.slice(s1, e1)}\n${readerJs.slice(s2, e2)}\nglobalThis.U = { buildReferenceMap, enhanceAuthorYearRefsInEl };`,
    vm.createContext(uCtx),
  );
  const wrcRm = uCtx.U.buildReferenceMap([
    { id: "r_gan", type: "reference", text: "Gandini, A. 2019. Labour process theory and the gig economy." },
    { id: "r_hal", type: "reference", text: "Hall, J. V., & Krueger, A. B. 2015. An analysis of the labor market." },
    { id: "r_ros", type: "reference", text: "Rosenblat, A. 2018. Uberland." },
    { id: "r_sch", type: "reference", text: "Schor, J. 2020. After the Gig." },
    { id: "r_the", type: "reference", text: "Thelen, K. 2019. The American precariat." },
    { id: "r_vee", type: "reference", text: "Veen, A., Barratt, T., & Goods, C. 2019. Platform-capital’s app-etite." },
  ]);
  const runUnclosed = (text, opts) => {
    const root = makeEl("div");
    root.appendChild(makeNode(3, text));
    uCtx.U.enhanceAuthorYearRefsInEl(root, "b1", wrcRm, opts);
    const hits = [];
    const walk = (n) => {
      for (const c of n.childNodes || []) {
        if (c.nodeType === 1) {
          if (c.className.includes("cc-author-ref")) hits.push(c.dataset.refId);
          walk(c);
        }
      }
    };
    walk(root);
    return hits;
  };
  assert.deepEqual(
    runUnclosed("2010年代零工应用(hereafter ‘app’)的兴起（Gandini, 2019; Hall and Krueger, 2015; Rosenblat, 2018; Schor, 2020; Thelen, 2019;"),
    ["r_gan", "r_hal", "r_ros", "r_sch", "r_the"],
    "trailing unclosed citation paren must link all entries even after a nested closed paren",
  );
  assert.deepEqual(
    runUnclosed("Veen et al., 2019）。作为标准雇佣关系瓦解的表征。", { prevUnclosedParen: true }),
    ["r_vee"],
    "leading orphan close paren must link when prevUnclosedParen is true",
  );
  assert.deepEqual(
    runUnclosed("Veen et al., 2019）。作为标准雇佣关系瓦解的表征。", { prevUnclosedParen: false }),
    [],
    "leading orphan close paren must NOT link when prevUnclosedParen is false",
  );

  // 3. companion.js cleanJobs <-> ensureTranslateJob race protection wiring
  assert.ok(
    companionJs.includes("state.cleanJobs.has(itemKey)") &&
      companionJs.includes("await state.cleanJobs.get(itemKey).catch(") &&
      companionJs.includes('const latestDocBefore = await Cache.readJSON(itemKey, "doc.json", null);') &&
      companionJs.includes('const latestDocAfter = await Cache.readJSON(itemKey, "doc.json", null);') &&
      companionJs.includes('op.action === "merge_next"') &&
      companionJs.includes("mergedInto"),
    "companion.js must serialize translate behind cleanJobs, reload doc.json, and handle merge_next",
  );

  // 4. MCP access mode toggle (readonly / core / full) wiring
  const constantsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/constants.js"), "utf8");
  const agentHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.html"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  assert.ok(constantsJs.includes('mcpAccessMode: "readonly"'));
  assert.ok(
    companionJs.includes("async function ensureMcpConfig(") &&
      companionJs.includes("`--tools=${mode}`") &&
      companionJs.includes("setMcpAccessMode(val)") &&
      companionJs.includes("zotero_add_item"),
    "companion.js must support switching MCP toolset between readonly/core/full",
  );
  assert.ok(
    agentHtml.includes('id="az-access-mode"') &&
      agentHtml.includes('value="readonly"') &&
      agentHtml.includes('value="core"') &&
      agentHtml.includes('value="full"'),
    "agent.html must expose 只读/可写/完全 mode selector",
  );
  assert.ok(
    agentJs.includes("az-access-mode") &&
      agentJs.includes("setMcpAccessMode") &&
      !agentJs.includes("showToast("),
    "agent.js must wire az-access-mode using existing toast() helper",
  );
  // Verify every CLI backend helper enforces readonly / core / full consistently
  const runnerMod = Runner;
  assert.equal(runnerMod.getAllowedZoteroMcpTools("readonly").length, 6);
  assert.equal(runnerMod.getAllowedZoteroMcpTools("core").length, 8);
  assert.ok(runnerMod.getAllowedZoteroMcpTools("core").includes("mcp__zotero-agent__zotero_update_item"));
  assert.ok(!runnerMod.getAllowedZoteroMcpTools("core").includes("mcp__zotero-agent__zotero_delete"));
  assert.equal(runnerMod.getAllowedZoteroMcpTools("full").length, 11);
  assert.equal(runnerMod.getDisallowedZoteroMcpTools("readonly").length, 5);
  assert.equal(runnerMod.getDisallowedZoteroMcpTools("core").length, 3);
  assert.equal(runnerMod.getDisallowedZoteroMcpTools("full").length, 0);
  assert.equal(runnerMod.isAllowedZoteroAcpTool("zotero_update_item", "readonly"), false);
  assert.equal(runnerMod.isAllowedZoteroAcpTool("zotero_update_item", "core"), true);
  assert.equal(runnerMod.isAllowedZoteroAcpTool("zotero_delete", "core"), false);
  assert.equal(runnerMod.isAllowedZoteroAcpTool("zotero_delete", "full"), true);
  assert.ok(!runnerMod.getZcodeDisallowedTools("core").includes("mcp__zotero-agent__zotero_update_item"));
  assert.ok(runnerMod.getZcodeDisallowedTools("core").includes("mcp__zotero-agent__zotero_delete"));
  assert.ok(runnerMod.getGrokDisallowedTools("readonly").includes("mcp__zotero-agent__zotero_update_item"));
  assert.ok(!runnerMod.getGrokDisallowedTools("core").includes("mcp__zotero-agent__zotero_update_item"));
  assert.ok(!runnerMod.getGrokDisallowedTools("full").includes("mcp__zotero-agent__zotero_delete"));
  const claudeCore = runnerMod.buildCommandSpec({
    backend: "claude",
    commandPath: "/usr/bin/claude",
    prompt: "hi",
    enableMcp: true,
    mcpConfigPath: "/tmp/z.json",
    mcpAccessMode: "core",
  });
  const allowIdx = claudeCore.args.indexOf("--allowedTools");
  assert.ok(allowIdx >= 0 && claudeCore.args[allowIdx + 1].includes("zotero_update_item"));
  assert.ok(!claudeCore.args[allowIdx + 1].includes("zotero_delete"));
  assert.ok(companionJs.includes("mcpAccessMode: accessMode"));
});

test("companion.js separates macOS (50vw cap) and Windows (36vw/520px cap + host flex) panel sizing logic", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const fnStart = companionJs.indexOf("  function isWindowsHost()");
  const fnEnd = companionJs.indexOf("  function ensureAgentPanel(", fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart, "isWindowsHost/clampAgentPanelWidth/applyHostFlexShrink block must exist");
  const slice = companionJs.slice(fnStart, fnEnd);

  const makeSandbox = (isWin) => {
    const styles = new Map();
    const doc = {
      head: { appendChild: (el) => styles.set(el.id, el) },
      getElementById: (id) => styles.get(id) || null,
      createElementNS: (_ns, tag) => ({
        tag,
        id: "",
        textContent: "",
        remove() { styles.delete(this.id); },
      }),
    };
    const build = new Function("global", `${slice}\nreturn { isWindowsHost, clampAgentPanelWidth, applyHostFlexShrink };`);
    return { api: build({ Zotero: { isWin } }), doc, styles };
  };

  // macOS / non-Windows: capped at 50% of window width, min 280, default 380, never injects host style
  const mac = makeSandbox(false);
  assert.equal(mac.api.isWindowsHost(), false);
  assert.equal(mac.api.clampAgentPanelWidth({ innerWidth: 1200 }, undefined), 380);
  assert.equal(mac.api.clampAgentPanelWidth({ innerWidth: 1200 }, 120), 280);
  assert.equal(mac.api.clampAgentPanelWidth({ innerWidth: 1200 }, 560), 560);
  assert.equal(mac.api.clampAgentPanelWidth({ innerWidth: 1200 }, 780), 600);
  assert.equal(mac.api.clampAgentPanelWidth({ innerWidth: 1920 }, 1280), 960);
  mac.api.applyHostFlexShrink(mac.doc, true);
  assert.equal(mac.styles.size, 0, "macOS must not inject #az-host-layout-style");
  mac.styles.set("az-host-layout-style", { id: "az-host-layout-style", remove() { mac.styles.delete("az-host-layout-style"); } });
  mac.api.applyHostFlexShrink(mac.doc, true);
  assert.equal(mac.styles.size, 0, "macOS must clear stale #az-host-layout-style if present");

  // Windows: capped to [260, min(520, floor(winW * 0.36))], default 360, injects & removes host style
  const win = makeSandbox(true);
  assert.equal(win.api.isWindowsHost(), true);
  assert.equal(win.api.clampAgentPanelWidth({ innerWidth: 1280 }, undefined), 360);
  assert.equal(win.api.clampAgentPanelWidth({ innerWidth: 1280 }, 120), 260);
  assert.equal(win.api.clampAgentPanelWidth({ innerWidth: 1280 }, 780), 460);
  assert.equal(win.api.clampAgentPanelWidth({ innerWidth: 1920 }, 780), 520);
  win.api.applyHostFlexShrink(win.doc, true);
  assert.ok(win.styles.has("az-host-layout-style"), "Windows must inject #az-host-layout-style when open");
  win.api.applyHostFlexShrink(win.doc, false);
  assert.ok(!win.styles.has("az-host-layout-style"), "Windows must remove #az-host-layout-style when closed");
});

await test("Cloud-sync note metadata round-trip, isItemParseCached fallback, 5s modal auto-hide, no-flash theme & install scripts", async () => {
  // 1. exporter.js round-trips isOcr / autoCleanedVersion / mineruSkipReason and exposes fast getFulltextNoteMeta()
  const fakeItem = {
    key: "SYNC1234",
    getField: (f) => (f === "title" ? "Cloud Sync Paper" : ""),
    getDisplayTitle: () => "Cloud Sync Paper",
  };
  const docWithMeta = {
    engine: "pymupdf",
    pages: 240,
    totalPages: 240,
    isOcr: true,
    autoCleanedVersion: 3,
    mineruSkipReason: "PDF exceeds 200 pages",
    blocks: [
      { id: "b0001", page: 1, type: "heading", level: 2, text: "1. Intro", md: "## 1. Intro" },
      { id: "b0002", page: 1, type: "paragraph", text: "Synced body paragraph.", md: "Synced body paragraph." },
    ],
  };
  const html = Exporter.buildBilingualNoteHTML(fakeItem, docWithMeta, { b0002: "已同步正文段落。" }, []);
  assert.ok(html.includes("<b>ocr:</b> 1"), "synced note header should persist ocr flag");
  assert.ok(html.includes("<b>cleaned:</b> 3"), "synced note header should persist cleaned version");
  assert.ok(html.includes("<b>skip:</b> PDF exceeds 200 pages"), "synced note header should persist mineruSkipReason");

  const restored = Exporter.parseFulltextNoteHTML(html, "SYNC1234");
  assert.ok(restored && restored.doc, "parseFulltextNoteHTML must restore doc");
  assert.equal(restored.doc.isOcr, true);
  assert.equal(restored.doc.autoCleanedVersion, 3);
  assert.equal(restored.doc.mineruSkipReason, "PDF exceeds 200 pages");
  assert.equal(restored.translations.b0002, "已同步正文段落。");

  const noteSandbox = loadPluginSandbox();
  noteSandbox.Zotero.Items = {
    get: (id) =>
      id === 999
        ? {
            deleted: false,
            isNote: () => true,
            hasTag: (t) => t === Exporter.FULLTEXT_NOTE_TAG,
            getNote: () => html,
          }
        : null,
  };
  const meta = noteSandbox.CLICompanionExporter.getFulltextNoteMeta({ getNotes: () => [999] });
  assert.ok(meta, "getFulltextNoteMeta must parse synced note header");
  assert.equal(meta.engine, "pymupdf");
  assert.equal(meta.totalPages, 240);
  assert.equal(meta.blocksCount, 2);
  assert.equal(meta.isOcr, true);
  assert.equal(meta.autoCleanedVersion, 3);
  assert.equal(meta.mineruSkipReason, "PDF exceeds 200 pages");

  // 2. companion.js checks synced fulltext notes in isItemParseCached and avoids white flash via theme query + opacity fade
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const isCachedBlock = companionJs.slice(
    companionJs.indexOf("async function isItemParseCached("),
    companionJs.indexOf("function collectCollectionRegularItems("),
  );
  assert.ok(
    isCachedBlock.includes("Exporter.getFulltextNoteMeta") && isCachedBlock.includes("Exporter.hasFulltextNote"),
    "isItemParseCached must recognize Zotero cloud-synced fulltext notes",
  );
  assert.ok(
    companionJs.includes("?v=${encodeURIComponent(state.version)}-xplat8&theme=${encodeURIComponent(initTheme)}"),
    "companion.js must pass xplat8 cache-buster and initial theme query param",
  );
  assert.ok(
    companionJs.includes('iframe.addEventListener("load"') &&
      companionJs.includes("opacity:0") &&
      companionJs.includes("revealAgentIframe"),
    "companion.js must fade iframe in after load and guarantee revealAgentIframe fallback",
  );

  // 3. agent.html sets initial theme/background inline before CSS/JS loads
  const agentHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.html"), "utf8");
  assert.ok(
    agentHtml.includes("agent.css?v=0.99.0-xplat8") && agentHtml.includes("agent.js?v=0.99.0-xplat8"),
    "agent.html must use xplat8 cache-buster",
  );
  assert.ok(
    agentHtml.includes("[?&]theme=(black|dark|light)") && agentHtml.indexOf("theme=(black|dark|light)") < agentHtml.indexOf("agent.css"),
    "agent.html must apply ?theme= background before agent.css loads",
  );

  // 4. agent.js auto-hides az-batch-parse-modal after 5s and pauses on hover/focus
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  assert.ok(
    agentJs.includes("scheduleBatchModalAutoHide(5000)") &&
      agentJs.includes("dismissBatchParseModal") &&
      agentJs.includes("batchModalPaused"),
    "agent.js must auto-hide batch parse modal after 5s and pause on hover/focus",
  );

  // 5. install-win.ps1 checks running process path & App Paths registry; install.sh supports auto-launch & --no-launch
  const installWin = fs.readFileSync(path.join(rootDir, "tools/install-win.ps1"), "utf8");
  assert.ok(
    installWin.includes("$detectedZoteroExe") && installWin.includes("App Paths\\zotero.exe"),
    "install-win.ps1 must detect running zotero.exe path and registry App Paths",
  );
  const installSh = fs.readFileSync(path.join(rootDir, "tools/install.sh"), "utf8");
  assert.ok(
    installSh.includes("--no-launch") && installSh.includes("open -a Zotero"),
    "install.sh must auto-launch Zotero and support --no-launch",
  );
});

test("Toolbar 全文 and 伴读 buttons fire immediately on first click (mousedown + dedupe) and toggle closes across tabs", () => {
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  const popupCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/pdf-selection-popup.css"), "utf8");
  assert.ok(popupCss.includes(".cc-toolbar-btn > *") && popupCss.includes("pointer-events: none"), "toolbar button children must have pointer-events: none");
  assert.ok(popupCss.includes("-moz-window-dragging: no-drag"), "toolbar buttons must opt out of Zotero Windows titlebar dragging");
  assert.ok(companionJs.includes("-moz-window-dragging:no-drag"), "inline toolbar group & library button must opt out of window dragging");
  assert.ok(companionJs.includes("function bindInstantButtonAction("), "bindInstantButtonAction helper must exist");
  assert.ok(companionJs.includes('bindInstantButtonAction(mdBtn,'), "全文 button must use bindInstantButtonAction");
  assert.ok(companionJs.includes('bindInstantButtonAction(chatBtn,'), "PDF 伴读 button must use bindInstantButtonAction");
  assert.ok(companionJs.includes('secondaryEvent: "command"'), "Library 伴读 button must use mousedown + command dedupe");
  assert.ok(companionJs.includes("if (opts && opts.toggle && !opts.pendingQuote && isAgentPanelOpen(win))"), "openRightCompanionPane toggle must close immediately even across tabs");
  assert.ok(companionJs.includes("if (toggle && !quote && isAgentPanelOpen(win))"), "reader bridge toggle must close immediately even across tabs");
  assert.ok(companionJs.includes('panel.style.minWidth = isWindowsHost() ? "260px" : "280px";'), "closeAgentPanel must preserve Windows 260px minWidth");
});

await test("Lossless agent-zotero-cache.json attachment round-trips exact blocks, math, translations, glossary & annotationsMap", async () => {
  const memFiles = new Map();
  const fakeAttachments = new Map();
  let nextAttId = 700;
  const sb = loadPluginSandbox();
  sb.IOUtils = {
    exists: async (p) => memFiles.has(p),
    readUTF8: async (p) => {
      if (!memFiles.has(p)) throw new Error("ENOENT " + p);
      return memFiles.get(p);
    },
    writeUTF8: async (p, content) => { memFiles.set(p, content); },
    makeDirectory: async () => {},
    getChildren: async (dir) => {
      const prefix = dir.replace(/[\\/]+$/, "") + path.sep;
      return [...memFiles.keys()].filter((k) => k.startsWith(prefix));
    },
  };
  let resetCount = 0;
  sb.Zotero.Items = { get: (id) => fakeAttachments.get(id) || null };
  sb.Zotero.Sync = { Storage: { Local: { resetFileSyncState: async () => { resetCount++; } } } };
  sb.Zotero.Attachments = {
    importFromFile: async ({ file, parentItemID, title, contentType }) => {
      const id = nextAttId++;
      const storedPath = path.join(os.tmpdir(), "az-cloud-storage", String(id), title);
      memFiles.set(storedPath, memFiles.get(file));
      const tags = new Set();
      const att = {
        id,
        parentItemID,
        deleted: false,
        attachmentFilename: title,
        attachmentContentType: contentType,
        isAttachment: () => true,
        getField: (f) => (f === "title" ? title : ""),
        addTag: (t) => tags.add(t),
        hasTag: (t) => tags.has(t),
        getFilePathAsync: async () => storedPath,
        saveTx: async () => {},
      };
      fakeAttachments.set(id, att);
      return att;
    },
  };
  const parentItem = {
    id: 42,
    key: "LOSS4242",
    getAttachments: () => [...fakeAttachments.values()].filter((a) => a.parentItemID === 42).map((a) => a.id),
  };
  const makeCache = (rootTag) => {
    const store = new Map();
    return {
      store,
      getItemDir: (k) => path.join(os.tmpdir(), rootTag, k),
      readJSON: async (k, f, fb = null) => (store.has(`${k}/${f}`) ? JSON.parse(store.get(`${k}/${f}`)) : fb),
      writeJSON: async (k, f, d) => { store.set(`${k}/${f}`, JSON.stringify(d)); },
    };
  };

  // Machine A writes lossless cloud cache bundle
  const cacheA = makeCache("az-machine-a");
  const fullDoc = {
    itemKey: "LOSS4242",
    engine: "mineru",
    pages: 12,
    totalPages: 12,
    isOcr: true,
    autoCleanedVersion: 2,
    parserSchemaVersion: 3,
    pdfPath: "E:\\Zotero\\storage\\ABC\\paper.pdf",
    markdown: "redundant huge string",
    cleanStats: { droppedHeaders: 4 },
    aiDroppedFingerprints: ["fp1"],
    blocks: [
      { id: "b0001", page: 1, type: "heading", level: 1, section: "1. Intro", text: "1. Intro", md: "# 1. Intro" },
      { id: "b0002", page: 2, type: "paragraph", section: "1. Intro", text: "Formula x^2 + y^2 = z^2.", md: "Formula $$x^2 + y^2 = z^2$$ with **bold**." },
      { id: "b0003", page: 3, type: "figure", section: "2. Method", text: "Long caption ".repeat(30), md: "![Figure 1](figures/fig1.png)" },
    ],
  };
  await cacheA.writeJSON("LOSS4242", "translations.json", { b0001: "1. 引言", b0002: "公式 $$x^2+y^2=z^2$$。" });
  await cacheA.writeJSON("LOSS4242", "glossary.json", [{ term: "gig work", translation: "零工劳动", note: "" }]);
  await cacheA.writeJSON("LOSS4242", "annotations-map.json", { ANN1: { blockId: "b0002", page: 2 } });

  const exp = sb.CLICompanionExporter;
  const att1 = await exp.upsertCacheJSONAttachment(parentItem, "LOSS4242", fullDoc, cacheA);
  assert.ok(att1, "must create agent-zotero-cache.json attachment");
  assert.equal(exp.hasCacheJSONAttachment(parentItem), true);
  const storedRaw1 = memFiles.get(await att1.getFilePathAsync());
  const parsed1 = JSON.parse(storedRaw1);
  assert.equal(parsed1.doc.pdfPath, undefined, "must strip machine-specific pdfPath");
  assert.equal(parsed1.doc.markdown, undefined, "must omit redundant top-level markdown");
  assert.equal(parsed1.doc.blocks[0].level, 1, "must preserve exact heading level");
  assert.equal(parsed1.doc.blocks[1].md, "Formula $$x^2 + y^2 = z^2$$ with **bold**.", "must preserve exact LaTeX & Markdown");
  assert.equal(parsed1.doc.blocks[2].md, "![Figure 1](figures/fig1.png)", "must preserve exact figure markdown");
  assert.ok(parsed1.doc.blocks[2].text.length > 300, "must not truncate long figure captions");

  // Re-calling upsert with identical content must skip rewrite (no WebDAV churn)
  const resetAfterCreate = resetCount;
  await exp.upsertCacheJSONAttachment(parentItem, "LOSS4242", fullDoc, cacheA);
  assert.equal(resetCount, resetAfterCreate, "identical bundle must not trigger resetFileSyncState");

  // Adding a new translation must update attachment and trigger resetFileSyncState
  await cacheA.writeJSON("LOSS4242", "translations.json", {
    b0001: "1. 引言",
    b0002: "公式 $$x^2+y^2=z^2$$。",
    b0003: "图 1 长说明。",
  });
  await exp.upsertCacheJSONAttachment(parentItem, "LOSS4242", fullDoc, cacheA, {
    translations: { b0001: "1. 引言", b0002: "公式 $$x^2+y^2=z^2$$。", b0003: "图 1 长说明。" },
  });
  assert.equal(resetCount, resetAfterCreate + 1, "updated bundle must reset sync state so WebDAV re-uploads");

  // Machine B (empty local cache) restores 100% losslessly from synced attachment
  const cacheB = makeCache("az-machine-b");
  const restored = await exp.restoreCacheFromAttachment(parentItem, "LOSS4242", cacheB);
  assert.ok(restored && restored.doc, "must restore from attachment");
  assert.equal(restored.doc.restoredFromCacheAttachment, true);
  assert.equal(restored.doc.autoCleanedVersion, 2, "must preserve autoCleanedVersion so Machine B skips re-clean");
  assert.equal(restored.doc.blocks[0].level, 1);
  assert.equal(restored.doc.blocks[1].md, "Formula $$x^2 + y^2 = z^2$$ with **bold**.");
  assert.deepEqual(JSON.parse(JSON.stringify(restored.doc.cleanStats)), { droppedHeaders: 4 });
  assert.deepEqual(JSON.parse(JSON.stringify(restored.doc.aiDroppedFingerprints)), ["fp1"]);
  const trB = await cacheB.readJSON("LOSS4242", "translations.json", {});
  assert.equal(trB.b0003, "图 1 长说明。");
  const glB = await cacheB.readJSON("LOSS4242", "glossary.json", []);
  assert.equal(glB[0].term, "gig work");
  const mapB = await cacheB.readJSON("LOSS4242", "annotations-map.json", {});
  assert.equal(mapB.ANN1.blockId, "b0002");

  // PdfParser.isCacheCompatible must accept restoredFromCacheAttachment
  assert.equal(sb.CLICompanionPdfParser.isCacheCompatible(restored.doc, "mineru", true), true);

  // companion.js wires lossless cloud JSON attachment in isItemParseCached, ensureParseJob & getInitialState
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(companionJs.includes("Exporter.hasCacheJSONAttachment(parent)"), "isItemParseCached must check JSON cache attachment");
  assert.ok(companionJs.includes("async function ensureCacheRestoredFromCloud("), "companion.js must define ensureCacheRestoredFromCloud");
  assert.ok(companionJs.includes("Exporter.upsertCacheJSONAttachment("), "syncFulltextNoteIfEnabled must upsert JSON cache attachment");
});

await test("xplat5 conflict guard prevents smaller/older doc from overwriting better cloud doc while merging translations & glossary", async () => {
  const files = new Map();
  let attSeq = 1;
  let resetCount = 0;
  const attItems = new Map();
  const parentItem = {
    id: 202,
    key: "T4CONF01",
    getAttachments: () => Array.from(attItems.keys()),
  };
  const sb = loadPluginSandbox();
  sb.PathUtils = {
    join: (...parts) => parts.join("/"),
  };
  sb.IOUtils = {
    makeDirectory: async () => {},
    exists: async (p) => files.has(p),
    writeUTF8: async (p, content) => { files.set(p, String(content)); },
    readUTF8: async (p) => {
      if (!files.has(p)) throw new Error("ENOENT: " + p);
      return files.get(p);
    },
    getChildren: async (dir) => {
      const prefix = dir.endsWith("/") ? dir : dir + "/";
      return Array.from(files.keys()).filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"));
    },
  };
  sb.Zotero.Profile = { dir: "/tmp/az-xplat5" };
  sb.Zotero.Items = { get: (id) => attItems.get(id) || null };
  sb.Zotero.Sync = { Storage: { Local: { resetFileSyncState: async () => { resetCount++; } } } };
  sb.Zotero.Attachments = {
    importFromFile: async ({ file, parentItemID, title }) => {
      const id = 600 + attSeq++;
      const storedPath = `/tmp/az-xplat5/storage/ATT${id}/${title}`;
      files.set(storedPath, files.get(file));
      const tags = new Set();
      const att = {
        id,
        key: `ATT${id}`,
        parentItemID,
        attachmentFilename: title,
        isAttachment: () => true,
        getField: (f) => (f === "title" ? title : ""),
        getFilePathAsync: async () => storedPath,
        addTag: (t) => tags.add(t),
        hasTag: (t) => tags.has(t),
        saveTx: async () => {},
      };
      attItems.set(id, att);
      return att;
    },
  };
  const exp = sb.CLICompanionExporter;
  const makeCache = (name) => ({
    getItemDir: (k) => `/tmp/${name}/${k}`,
    readJSON: async (k, f, fb) => {
      const p = `/tmp/${name}/${k}/${f}`;
      return files.has(p) ? JSON.parse(files.get(p)) : fb;
    },
    writeJSON: async (k, f, v) => {
      files.set(`/tmp/${name}/${k}/${f}`, JSON.stringify(v));
    },
  });

  // Ranking sanity checks
  assert.ok(exp.docQualityRank({ engine: "mineru", blocks: [{ id: "b1" }] }) > exp.docQualityRank({ engine: "pymupdf", blocks: [{ id: "b1" }] }));
  assert.ok(exp.docQualityRank({ engine: "pymupdf", blocks: [{ id: "b1" }] }) > exp.docQualityRank({ engine: "mineru", restoredFromNote: true, blocks: [{ id: "b1" }] }));
  const winDoc = {
    engine: "mineru",
    autoCleanedVersion: 2,
    parsedAt: 1000,
    blocks: Array.from({ length: 166 }, (_, i) => ({ id: `b${i + 1}`, page: 1, type: "paragraph", text: `win ${i}`, md: `win ${i}` })),
  };
  const macOlderDoc = {
    engine: "mineru",
    autoCleanedVersion: 2,
    parsedAt: 5000, // newer clock, but fewer blocks (163 < 166)!
    blocks: Array.from({ length: 163 }, (_, i) => ({ id: `b${i + 1}`, page: 1, type: "paragraph", text: `mac ${i}`, md: `mac ${i}` })),
  };
  assert.equal(exp.compareCacheDocs(macOlderDoc, 5000, winDoc, 1000), -1, "163 blocks must lose to 166 blocks even with newer timestamp");
  assert.equal(exp.compareCacheDocs(winDoc, 1000, macOlderDoc, 5000, { structuralOnly: true }), 1, "structuralOnly must prefer 166 over 163");

  // Windows uploads 166-block cloud doc + 2 translations + 1 glossary term
  const cacheWin = makeCache("az5-win");
  await cacheWin.writeJSON("T4CONF01", "translations.json", { b1: "W1", b2: "W2" });
  await cacheWin.writeJSON("T4CONF01", "glossary.json", [{ term: "automation", translation: "自动化" }]);
  await exp.upsertCacheJSONAttachment(parentItem, "T4CONF01", winDoc, cacheWin);
  assert.equal(attItems.size, 1);

  // Mac (with 163-block local doc + extra translation b3 + extra glossary term) pushes WITHOUT forceDoc
  const cacheMac = makeCache("az5-mac");
  await cacheMac.writeJSON("T4CONF01", "translations.json", { b2: "M2", b3: "M3" });
  await cacheMac.writeJSON("T4CONF01", "glossary.json", [{ term: "polarization", translation: "极化" }]);
  await exp.upsertCacheJSONAttachment(parentItem, "T4CONF01", macOlderDoc, cacheMac);

  const cloudAtt = exp.findExistingCacheAttachment(parentItem);
  const cloudBundle = JSON.parse(files.get(await cloudAtt.getFilePathAsync()));
  assert.equal(cloudBundle.doc.blocks.length, 166, "cloud 166-block doc MUST NOT be overwritten by Mac 163-block doc");
  assert.equal(cloudBundle.translationsByLang["translations.json"].b1, "W1", "must keep Windows-only translation b1");
  assert.equal(cloudBundle.translationsByLang["translations.json"].b3, "M3", "must merge Mac-only translation b3");
  assert.equal(cloudBundle.glossaryByLang["glossary.json"].length, 2, "must union glossary entries from both machines");
  assert.equal(resetCount, 2, "merged translations/glossary must update cloud attachment");

  // Repeating identical Mac push must NOT trigger resetFileSyncState again
  await exp.upsertCacheJSONAttachment(parentItem, "T4CONF01", macOlderDoc, cacheMac);
  assert.equal(resetCount, 2, "identical merged bundle must skip redundant rewrite");

  // upgradeIfBetter upgrades Mac local 163-block doc -> 166-block cloud doc and pulls b1 + automation
  const upgraded = await exp.restoreCacheFromAttachment(parentItem, "T4CONF01", cacheMac, {
    translationsOnly: true,
    upgradeIfBetter: true,
    localDoc: macOlderDoc,
  });
  assert.equal(upgraded.docUpgraded, true, "upgradeIfBetter must upgrade 163 -> 166");
  assert.equal(upgraded.doc.blocks.length, 166);
  assert.equal((await cacheMac.readJSON("T4CONF01", "doc.json", null)).blocks.length, 166);
  assert.equal((await cacheMac.readJSON("T4CONF01", "translations.json", {})).b1, "W1");

  // Structurally tied doc with upgradeIfBetter must NOT rewrite doc.json
  const tiedRes = await exp.restoreCacheFromAttachment(parentItem, "T4CONF01", cacheMac, {
    translationsOnly: true,
    upgradeIfBetter: true,
    localDoc: upgraded.doc,
  });
  assert.equal(tiedRes.docUpgraded, false, "structurally equal doc must not churn doc.json");

  // Explicit forceDoc replaces cloud doc intentionally (e.g., manual force re-parse / AI clean)
  await exp.upsertCacheJSONAttachment(parentItem, "T4CONF01", macOlderDoc, cacheMac, { forceDoc: true });
  const forcedBundle = JSON.parse(files.get(await cloudAtt.getFilePathAsync()));
  assert.equal(forcedBundle.doc.blocks.length, 163, "forceDoc:true must allow intentional replacement");

  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(companionJs.includes("upgradeIfBetter: true"), "companion.js must pass upgradeIfBetter: true");
  assert.ok(companionJs.includes("forceDoc: Boolean(opts && opts.forceDoc)"), "syncFulltextNoteIfEnabled must forward forceDoc");
});

await test("xplat6 uses real Zotero 11 sync APIs (SYNC_STATE_TO_UPLOAD + Runner.downloadFile) and hooks all glossary/tr updates", async () => {
  const files = new Map();
  const attItems = new Map();
  let attSeq = 1;
  let downloadedKeys = [];
  let changedCalls = 0;
  let savedSyncStates = [];
  const parentItem = {
    id: 303,
    key: "SYNC6001",
    libraryID: 1,
    getAttachments: () => Array.from(attItems.keys()),
  };
  const sb = loadPluginSandbox();
  sb.PathUtils = { join: (...parts) => parts.join("/") };
  sb.IOUtils = {
    makeDirectory: async () => {},
    exists: async (p) => files.has(p),
    writeUTF8: async (p, content) => { files.set(p, String(content)); },
    readUTF8: async (p) => {
      if (!files.has(p)) throw new Error("ENOENT: " + p);
      return files.get(p);
    },
    getChildren: async (dir) => {
      const prefix = dir.endsWith("/") ? dir : dir + "/";
      return Array.from(files.keys()).filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"));
    },
  };
  sb.Zotero.Profile = { dir: "/tmp/az-xplat6" };
  sb.Zotero.Items = { get: (id) => attItems.get(id) || null };
  sb.Zotero.Sync = {
    Storage: { Local: { SYNC_STATE_TO_UPLOAD: 0, SYNC_STATE_IN_SYNC: 2 } },
    Runner: {
      downloadFile: async (att) => {
        downloadedKeys.push(att.key);
        const remote = files.get(`REMOTE:${att.key}`);
        if (remote) files.set(att._storedPath, remote);
      },
    },
  };
  sb.Zotero.Attachments = {
    importFromFile: async ({ file, parentItemID, title }) => {
      const id = 700 + attSeq++;
      const storedPath = `/tmp/az-xplat6/storage/ATT${id}/${title}`;
      files.set(storedPath, files.get(file));
      const tags = new Set();
      const att = {
        id,
        key: `ATT${id}`,
        parentItemID,
        _storedPath: storedPath,
        attachmentFilename: title,
        attachmentSyncState: 2,
        isAttachment: () => true,
        getField: (f) => (f === "title" ? title : ""),
        getFilePathAsync: async () => (files.has(storedPath) ? storedPath : ""),
        addTag: (t) => tags.add(t),
        hasTag: (t) => tags.has(t),
        saveTx: async () => { savedSyncStates.push(att.attachmentSyncState); },
      };
      attItems.set(id, att);
      return att;
    },
  };
  const exp = sb.CLICompanionExporter;
  const cache = {
    getItemDir: (k) => `/tmp/az6/${k}`,
    readJSON: async (k, f, fb) => (files.has(`/tmp/az6/${k}/${f}`) ? JSON.parse(files.get(`/tmp/az6/${k}/${f}`)) : fb),
    writeJSON: async (k, f, v) => { files.set(`/tmp/az6/${k}/${f}`, JSON.stringify(v)); },
  };
  const doc = { engine: "mineru", autoCleanedVersion: 2, blocks: [{ id: "b1", page: 1, type: "paragraph", text: "Hello", md: "Hello" }] };
  await cache.writeJSON("SYNC6001", "translations.json", { b1: "你好" });
  const att = await exp.upsertCacheJSONAttachment(parentItem, "SYNC6001", doc, cache, {
    onChanged: () => { changedCalls++; },
  });
  assert.equal(changedCalls, 1, "creating new cache JSON must fire onChanged");
  assert.equal(att.attachmentSyncState, 0, "new attachment must be marked SYNC_STATE_TO_UPLOAD (0)");

  // Simulate Zotero marking it IN_SYNC (2), then adding glossary.json -> must flip back to 0 and fire onChanged
  att.attachmentSyncState = 2;
  savedSyncStates.length = 0;
  await cache.writeJSON("SYNC6001", "glossary.json", [{ term: "hello", translation: "你好" }]);
  await exp.upsertCacheJSONAttachment(parentItem, "SYNC6001", doc, cache, {
    onChanged: () => { changedCalls++; },
  });
  assert.equal(changedCalls, 2, "adding glossary must fire onChanged");
  assert.equal(att.attachmentSyncState, 0, "updated attachment must be marked SYNC_STATE_TO_UPLOAD (0) so WebDAV uploads it");
  assert.ok(savedSyncStates.includes(0), "saveTx must persist SYNC_STATE_TO_UPLOAD");

  // Simulate undownloaded remote attachment -> restoreCacheFromAttachment must call Zotero.Sync.Runner.downloadFile
  const stored = files.get(att._storedPath);
  files.set(`REMOTE:${att.key}`, stored);
  files.delete(att._storedPath);
  const restored = await exp.restoreCacheFromAttachment(parentItem, "SYNC6001", cache);
  assert.deepEqual(downloadedKeys, [att.key], "must call Zotero.Sync.Runner.downloadFile");
  assert.ok(restored && restored.doc && restored.doc.blocks.length === 1);

  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(companionJs.includes("state.syncNotifierID"), "companion.js must register sync finish observer");
  assert.ok(companionJs.includes("scheduleBackgroundCloudSync("), "companion.js must schedule debounced background cloud sync");
  assert.ok(companionJs.includes("entry.reloadFromCloud"), "sync finish observer must reload open reader tabs");
  assert.ok(!companionJs.includes("Exporter.upsertBilingualNote("), "xplat7 must not auto-write HTML child notes that hit 250KB sync limit or merge conflicts");
  assert.ok(companionJs.includes("!Exporter.hasCacheJSONAttachment(parent)"), "ensureParseJob must seed JSON cache attachment instead of HTML note");
});

await test("Agent registry drops gemini-cli, adds doubao-work + workbuddy, and live-scans bound model & thinking", async () => {
  const os = await import("node:os");
  const clientsJson = JSON.parse(fs.readFileSync(path.join(rootDir, "plugin/clients.json"), "utf8"));
  const clientIds = clientsJson.clients.map((c) => c.id);
  assert.ok(!clientIds.includes("gemini-cli"), "clients.json must remove gemini-cli");
  assert.ok(clientIds.includes("workbuddy"), "clients.json must include workbuddy");
  assert.ok(clientIds.includes("doubao-work"), "clients.json must include doubao-work");
  assert.ok(clientIds.includes("antigravity"), "clients.json must keep antigravity");

  const mcpPrefs = fs.readFileSync(path.join(rootDir, "plugin/prefs.js"), "utf8");
  assert.ok(!mcpPrefs.includes('"gemini-cli"'), "plugin/prefs.js TOP_IDS must remove gemini-cli");
  assert.ok(mcpPrefs.includes('"doubao-work"') && mcpPrefs.includes('"workbuddy"'), "plugin/prefs.js TOP_IDS must include doubao-work & workbuddy");

  const azPrefs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.js"), "utf8");
  assert.ok(!azPrefs.includes('"gemini"'), "preferences.js TOP_CLI_IDS must remove gemini");
  assert.ok(azPrefs.includes('"doubao-work"') && azPrefs.includes('"workbuddy"'), "preferences.js TOP_CLI_IDS must include doubao-work & workbuddy");

  const constantsSrc = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/constants.js"), "utf8");
  const cCtx = {};
  vm.runInNewContext(constantsSrc, cCtx);
  const presets = cCtx.CLICompanionConstants.CLI_PRESETS;
  assert.ok(!presets.gemini, "CLI_PRESETS must remove gemini");
  assert.ok(presets.workbuddy && presets["doubao-work"], "CLI_PRESETS must include workbuddy and doubao-work");

  // Build temp home simulating all major agent configs
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "az-live-scan-"));
  try {
    const write = (rel, content) => {
      const fp = path.join(tmpHome, rel);
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      fs.writeFileSync(fp, content, "utf8");
    };
    write(".claude/settings.json", JSON.stringify({
      model: "opencode-go/deepseek-v4.1-flash[1m]",
      env: {
        CLAUDE_CODE_EFFORT_LEVEL: "max",
        ANTHROPIC_REASONING_MODEL: "deepseek-v4-flash",
      },
      modelPicker: {
        options: [{ model: "auto/glm-5.3-flash[1m]", label: "GLM-5.3-Flash" }],
      },
    }));
    write(".codex/config.toml", 'model = "gpt-6-astra"\nmodel_reasoning_effort = "low"\n[mcp_servers]\n');
    write(".codex/model-catalogs/custom.json", JSON.stringify({
      models: [{
        slug: "gpt-6-astra",
        display_name: "GPT-6 Astra",
        supported_reasoning_levels: [{ effort: "low" }, { effort: "medium" }, { effort: "high" }],
      }],
    }));
    write(".pi/agent/settings.json", JSON.stringify({
      defaultProvider: "magpie",
      defaultModel: "opencode-go/deepseek-v4.1-flash",
      defaultThinkingLevel: "max",
      enabledModels: ["magpie/opencode-go/deepseek-v4.1-flash"],
    }));
    write(".omp/agent/config.yml", "modelRoles:\n  default: magpie/opencode-go/deepseek-v4.1-flash\n  plan: zhipu/glm-5.3:max\n");
    write(".omp/agent/models.yml", "providers:\n  google-antigravity:\n    modelOverrides:\n      gemini-3.8-flash:\n        thinking:\n          efforts:\n            - \"low\"\n            - \"high\"\n");
    write(".config/opencode/opencode.jsonc", '{\n  // comment with http://example.com\n  "model": "magpie/opencode-go/deepseek-v4.1-flash",\n  "providers": {\n    "magpie": { "name": "magpie", },\n  },\n}\n');
    write(".grok/config.toml", '[models]\ndefault = "magpie/auto/glm-5.3-flash"\n[model."magpie/auto/glm-5.3-flash"]\nname = "GLM-5.3-Flash"\nreasoning_efforts = ["low", "high", "max"]\n');
    write(".dsh/profiles/desktop/cordis.patch.yml", '- id: llm-pi-ai\n  config:\n    providers:\n      magpie:\n        models:\n          - id: auto/glm-5.3-flash\n            name: GLM-5.3-Flash\n            reasoningEfforts:\n              low: low\n              high: high\n              max: max\n- id: agent-default-model\n  config:\n    provider: magpie\n    model: "auto/glm-5.3-flash"\n');
    write(".workbuddy/settings.json", JSON.stringify({ variantModels: { lite: "hy4flash-free" } }));
    write(".hermes/config.yaml", "model:\n  default: opencode-go/deepseek-v4.1-flash\n  provider: magpie\nagent:\n  reasoning_effort: xhigh\nstt:\n  whisper:\n    model: \"base\"\n");
    write(".gemini/antigravity-cli/settings.json", JSON.stringify({ model: "Gemini Neon (High)" }));
    write(".config/magpie/applied.json", JSON.stringify({ agy: { fields: { model: "Gemini 4 Hydrogen (XHigh)" } } }));

    const runnerSrc = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/cli-runner.js"), "utf8");
    const rCtx = {
      CLICompanionConstants: cCtx.CLICompanionConstants,
      process: { platform: process.platform, env: { USERPROFILE: tmpHome, HOME: tmpHome, APPDATA: path.join(tmpHome, "AppData/Roaming"), LOCALAPPDATA: path.join(tmpHome, "AppData/Local") } },
      IOUtils: {
        exists: async (p) => fs.existsSync(p),
        readUTF8: async (p) => fs.readFileSync(p, "utf8"),
        getChildren: async (p) => fs.readdirSync(p).map((n) => path.join(p, n)),
      },
      TextDecoder,
      TextEncoder,
      setTimeout,
      clearTimeout,
    };
    vm.runInNewContext(runnerSrc, rCtx);
    const R = rCtx.CLICompanionRunner;

    // JSONC stripping preserves URLs and strips comments + trailing commas
    const stripped = R.stripJsoncComments('{\n // comment\n "url": "http://127.0.0.1:3425/v1", /* block */\n}');
    assert.deepEqual(JSON.parse(stripped), { url: "http://127.0.0.1:3425/v1" });

    const claude1 = await R.scanBackendBinding("claude");
    assert.equal(claude1.boundModel, "opencode-go/deepseek-v4.1-flash[1m]");
    assert.equal(claude1.boundThinking, "max");

    // Mutate settings.json and ensure live re-scan immediately reflects new binding (no stale cache)
    write(".claude/settings.json", JSON.stringify({ model: "claude-opus-4-6", env: { CLAUDE_CODE_EFFORT_LEVEL: "low" } }));
    const claude2 = await R.scanBackendBinding("claude");
    assert.equal(claude2.boundModel, "claude-opus-4-6");
    assert.equal(claude2.boundThinking, "low");

    const codex = await R.scanBackendBinding("codex");
    assert.equal(codex.boundModel, "gpt-6-astra");
    assert.equal(codex.boundThinking, "low");
    assert.deepEqual(Array.from(codex.thinkingOptions), ["", "low", "medium", "high"]);

    const pi = await R.scanBackendBinding("pi");
    assert.equal(pi.boundModel, "magpie/opencode-go/deepseek-v4.1-flash");
    assert.equal(pi.boundThinking, "max");

    const omp = await R.scanBackendBinding("omp");
    assert.equal(omp.boundModel, "magpie/opencode-go/deepseek-v4.1-flash");
    assert.deepEqual(Array.from(omp.modelEfforts["google-antigravity/gemini-3.8-flash"]), ["low", "high"]);

    const oc = await R.scanBackendBinding("opencode");
    assert.equal(oc.boundModel, "magpie/opencode-go/deepseek-v4.1-flash");

    const grok = await R.scanBackendBinding("grok");
    assert.equal(grok.boundModel, "magpie/auto/glm-5.3-flash");
    assert.deepEqual(Array.from(grok.thinkingOptions), ["", "low", "high", "max"]);

    const dsh = await R.scanBackendBinding("dsh");
    assert.equal(dsh.boundModel, "magpie::auto/glm-5.3-flash");
    assert.deepEqual(Array.from(dsh.thinkingOptions), ["", "low", "high", "max"]);

    const wb = await R.scanBackendBinding("workbuddy");
    assert.equal(wb.boundModel, "hy4flash-free");

    const hermes = await R.scanBackendBinding("hermes");
    assert.equal(hermes.boundModel, "opencode-go/deepseek-v4.1-flash");
    assert.equal(hermes.boundThinking, "xhigh");

    // Native ~/.gemini/antigravity-cli/settings.json takes precedence over magpie fallback
    const agyNative = await R.scanBackendBinding("agy");
    assert.equal(agyNative.boundModel, "Gemini Neon (High)");
    assert.equal(agyNative.boundThinking, "high");

    // When native settings.json is absent, fall back to magpie/applied.json
    fs.unlinkSync(path.join(tmpHome, ".gemini/antigravity-cli/settings.json"));
    const agy = await R.scanBackendBinding("agy");
    assert.equal(agy.boundModel, "Gemini 4 Hydrogen (XHigh)");
    assert.equal(agy.boundThinking, "xhigh");
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

console.log(`\nALL ${passed} smoke tests passed!`);
