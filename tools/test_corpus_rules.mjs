#!/usr/bin/env node
/**
 * Large-scale parsing, OCR self-healing, justified citation wrapping & footnote
 * regression test suite for Zotero-Agent-Zotero (v0.99.0).
 *
 * 1. Deterministic unit & adversarial tests (always run, CI-safe).
 * 2. Read-only scan over all real cached papers in the local Zotero profile
 *    (runs automatically when agent-zotero-cache exists; never modifies files).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createSandbox() {
  const store = new Map();
  const ctx = {
    Zotero: {
      Prefs: {
        get: (k) => store.get(k),
        set: (k, v) => store.set(k, v),
      },
      Profile: { dir: os.tmpdir() },
      logError: () => {},
      debug: () => {},
    },
    IOUtils: {},
    PathUtils: { join: (...parts) => path.join(...parts) },
    console,
  };
  ctx._globalThis = ctx;
  ctx.globalThis = ctx;
  const vmCtx = vm.createContext(ctx);
  for (const rel of [
    "constants.js",
    "prefs.js",
    "markdown.js",
    "cache.js",
    "repair-rules.js",
    "mineru.js",
    "cli-runner.js",
    "pdf-parser.js",
  ]) {
    const fp = path.join(rootDir, "plugin", "agent-zotero", "core", rel);
    vm.runInContext(fs.readFileSync(fp, "utf8"), vmCtx, { filename: fp });
  }
  return { ctx, store };
}

const { ctx, store } = createSandbox();
const Rules = ctx.AgentZoteroRepairRules;
const MinerU = ctx.AgentZoteroMinerU;
const PdfParser = ctx.CLICompanionPdfParser;
const Prefs = ctx.CLICompanionPrefs;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log("Running corpus & typography regression tests...");

// 1. Exact user blockchain snippet triggers D007 + D008 and invalidates non-OCR cache even at schema=2
test("Blockchain CNKI partial-punctuation collapse is detected and invalidates non-OCR cache", () => {
  const snippet =
    "目前，国外主要关注区块链技术发展的三大政策设计问题，即区块链技术的应用 优势和限度 现有研究发现，区块链技术研究的核心主题包括: 区块链商业应用的考虑与现实，安全 廉洁和信任构建，商业模式和商业过程应用，区块链应用的成本和绩效，加密货币和在线交易，潜在的区块链业务应用，评估区块链的利益和市场破坏潜力，区块链应用的限制与障碍等( Hughes et al． ，2019) 。";
  const body = Array(20).fill(snippet).join("\n");
  const det = Rules.detectCorruption(body);
  assert.equal(det.corrupted, true, "must flag partial punctuation collapse");
  assert.ok(det.hitIds.includes("D007_cjk_interchar_space_spike"), `expected D007, got ${det.hitIds}`);
  assert.ok(det.hitIds.includes("D008_cjk_period_collapse"), `expected D008, got ${det.hitIds}`);

  const fakeDoc = {
    engine: "mineru",
    isOcr: false,
    parserSchemaVersion: 2,
    blocks: [{ id: "b0001", type: "paragraph", page: 1, text: body }],
  };
  assert.equal(PdfParser.isCacheCompatible(fakeDoc, "mineru", true), false, "must invalidate corrupted non-OCR cache even when schema=2");

  const healedDoc = Object.assign({}, fakeDoc, { isOcr: true });
  assert.equal(PdfParser.isCacheCompatible(healedDoc, "mineru", true), true, "must keep OCR-verified cache");
});

// 2. New deterministic repair rules R003 / R010 / R011 / R012 / R013
test("R003/R010/R011/R012/R013 clean artifacts without damaging valid text or URLs", () => {
  assert.equal(Rules.applyTextRules("困境<sup>:</sup>理论分析"), "困境:理论分析");
  assert.equal(Rules.applyTextRules("<sup>\uf02a</sup> Author"), "* Author");
  assert.equal(Rules.applyTextRules("Between\u00a0the\u00a0State"), "Between the State");
  assert.equal(Rules.applyTextRules("He said &quot;yes&quot; &apos;ok&apos;"), `He said "yes" 'ok'`);
  assert.equal(
    Rules.applyTextRules("核心主题包括: 区块链等( Hughes et al． ，2019) 。见 https://example.com/a: b"),
    "核心主题包括：区块链等(Hughes et al., 2019)。见 https://example.com/a: b",
  );
  assert.equal(
    Rules.applyTextRules("Efects of diferent coeficients at the ofice"),
    "Effects of different coefficients at the office",
  );
  assert.equal(
    Rules.applyTextRules("After and before we identify how institutions influence outcomes"),
    "After and before we identify how institutions influence outcomes",
  );
});

// 3. D009 detects English ff-ligature drops without false positives
test("D009 detects >=5 English ff-ligature drops cleanly", () => {
  const bad = "The efects are diferent. Another efect in the ofice shows diferences and coeficients.";
  const detBad = Rules.detectCorruption(bad);
  assert.ok(detBad.hitIds.includes("D009_en_ff_ligature_drop"));

  const clean = "The effects are different. Another effect in the office shows differences and coefficients.";
  const detClean = Rules.detectCorruption(clean);
  assert.equal(detClean.corrupted, false);
});

// 4. One-time mineruIsOcr migration
test("Prefs.ensureDefaults() migrates legacy mineruIsOcr=false to true exactly once", () => {
  store.clear();
  store.set("extensions.agent-zotero.mineruIsOcr", false);
  Prefs.ensureDefaults();
  assert.equal(store.get("extensions.agent-zotero.mineruIsOcr"), true);
  assert.equal(store.get("zotero-agent-mcp.mineruIsOcr"), true);
  assert.equal(store.get("extensions.agent-zotero.mineruIsOcrMigratedV1"), true);

  // Subsequent explicit user choice to disable must be respected
  store.set("extensions.agent-zotero.mineruIsOcr", false);
  Prefs.ensureDefaults();
  assert.equal(store.get("extensions.agent-zotero.mineruIsOcr"), false);
});

// 5. Justified inline citation wrapping & footnote <sup> parsing/rendering in reader.js/reader.css
test("reader.js/reader.css fix justified inline citation wrapping and footnote <sup> labels", () => {
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const readerCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");

  assert.ok(readerJs.includes("function createInlineRefEl("), "reader.js should use createInlineRefEl helper");
  assert.ok(readerJs.includes('el.setAttribute("role", "button")'), "inline citations must be <span role='button'> not <button>");
  assert.ok(!readerJs.includes('btn.className = "cc-author-ref'), "must not create unbreakable <button class='cc-author-ref'>");
  assert.ok(readerJs.includes('srcCol.lang = latinCnt > cjkCnt ? "en" : "zh-CN"'), "srcCol should set lang for Gecko hyphenation");
  assert.ok(readerCss.includes("box-decoration-break: clone") && readerCss.includes("white-space: normal"), "reader.css must allow inline ref wrapping");
  assert.ok(readerCss.includes('html[data-align="justify"] .cc-author-ref'), "reader.css should enable hyphens: auto for justified refs");
  assert.ok(readerJs.includes("srcEl.innerHTML = renderMdSafe(fn.text)"), "footnote appendix must render markdown via renderMdSafe");
  assert.ok(readerJs.includes("srcDiv.innerHTML = renderMdSafe(entry.text)"), "footnote popover must render markdown via renderMdSafe");
  assert.ok(!/\bMD\b/.test(readerJs), "reader.js must not reference undefined bare global MD");
  assert.ok(readerJs.includes('if (skipTr) card.classList.add("cc-block-single")'), "reader.js must mark single-column blocks with cc-block-single");
  assert.ok(
    readerCss.includes("body.mode-target .cc-block:not(.cc-block-single) .cc-col-src:not(:only-child)"),
    "reader.css must keep single-column blocks (references/figures/code) visible in mode-target",
  );
  assert.ok(!/body\.mode-target\s+\.cc-col-src\s*\{/.test(readerCss), "reader.css must not unconditionally hide .cc-col-src in mode-target");
  const exporterJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/exporter.js"), "utf8");
  assert.ok(exporterJs.includes("blk-src-only"), "exporter.js must mark src-only blocks so mode-target preserves references/figures/code");
  assert.ok(readerJs.includes('renderMarkdown(text || "", { citeMode: "none" })'), "reader.js renderMdSafe must disable AI cite-link rewriting");
  assert.ok(
    (exporterJs.match(/const render = \(s\) => md\.renderMarkdown\(s, \{ citeMode: "none" \}\);/g) || []).length === 2,
    "exporter.js buildBilingualHTML and buildBilingualNoteHTML must pass citeMode: 'none'",
  );

  // Verify markdown.js preserves paper page citations under citeMode: "none" while keeping AI cite links under "sup"
  const MD = ctx.CLICompanionMarkdown;
  const berkTr = "感知收益（p. 364）——来解释结果。“（p. 368）”。（p. 372）。详见 (pp. 415–22)。";
  const bodyHtml = MD.renderMarkdown(berkTr, { citeMode: "none" });
  assert.ok(bodyHtml.includes("（p. 364）") && bodyHtml.includes("（p. 368）") && bodyHtml.includes("（p. 372）") && bodyHtml.includes("(pp. 415–22)"), "citeMode: 'none' must keep journal page citations verbatim");
  assert.ok(!bodyHtml.includes("az-cite-sup") && !bodyHtml.includes("az-cite-ref") && !bodyHtml.includes("[1]"), "citeMode: 'none' must never emit [1] hyperlinks");
  const aiHtml = MD.renderMarkdown("核心结论[b0003]", { citeMode: "sup", citeIndex: MD.buildCiteIndex({ blocks: [{ id: "b0003", page: 1, type: "paragraph", text: "Test" }] }) });
  assert.ok(aiHtml.includes("az-cite-ref") && aiHtml.includes(">[1]</a>"), "citeMode: 'sup' must still link [b0003] as [1] for AI chat/summary");

  // Ordered list numbering preservation & 0./year exclusion
  assert.equal(MD.renderMarkdown("4. 投票。内容", { citeMode: "none" }), '<ol start="4"><li>投票。内容</li></ol>');
  assert.equal(MD.renderMarkdown("5. 教育获得。内容", { citeMode: "none" }), '<ol start="5"><li>教育获得。内容</li></ol>');
  assert.equal(MD.renderMarkdown("6. 离开社交场合。内容", { citeMode: "none" }), '<ol start="6"><li>离开社交场合。内容</li></ol>');
  assert.equal(MD.renderMarkdown("7. 迁移。内容", { citeMode: "none" }), '<ol start="7"><li>迁移。内容</li></ol>');
  assert.equal(MD.renderMarkdown("1. A\n2. B", { citeMode: "none" }), "<ol><li>A</li><li>B</li></ol>");
  assert.equal(MD.renderMarkdown("2. A\n5. B", { citeMode: "none" }), '<ol start="2"><li>A</li><li value="5">B</li></ol>');
  assert.ok(MD.renderMarkdown("0. 1 = \\frac{\\psi}{\\varepsilon}", { citeMode: "none" }).startsWith("<p>"), "0. decimal must not become <ol>");
  assert.ok(MD.renderMarkdown('1972. "A Process of Residential Segregation"', { citeMode: "none" }).startsWith("<p>"), "4-digit year must not become <ol>");
  assert.ok(readerCss.includes("overflow-wrap: anywhere"), "footnotes must wrap long URLs cleanly");

  // Extract parseFootnoteLead & buildFootnoteMap directly from reader.js and test real cases
  const start = readerJs.indexOf("  const CIRCLED_DIGITS =");
  const end = readerJs.indexOf("  function createFnButton(");
  assert.ok(start !== -1 && end > start, "could not slice parseFootnoteLead");
  const fnScope = {};
  vm.runInContext(
    readerJs.slice(start, end) + "\nthis.parseFootnoteLead = parseFootnoteLead;\nthis.buildFootnoteMap = buildFootnoteMap;",
    vm.createContext(fnScope),
  );

  const fn1 = Object.assign({}, fnScope.parseFootnoteLead("<sup>1</sup> https://streamscharts.com/channels/caedrel"));
  assert.deepEqual(fn1, { num: "1", label: "1", text: "https://streamscharts.com/channels/caedrel" });

  const fn2 = Object.assign({}, fnScope.parseFootnoteLead("<sup>2</sup> www.zev.lu (Zenter fir exzessiivt Verhalen – Luxembourg)"));
  assert.deepEqual(fn2, { num: "2", label: "2", text: "www.zev.lu (Zenter fir exzessiivt Verhalen – Luxembourg)" });

  const fn3 = Object.assign({}, fnScope.parseFootnoteLead("<sup>1</sup>Frey and Osborne (2013)"));
  assert.deepEqual(fn3, { num: "1", label: "1", text: "Frey and Osborne (2013)" });

  const fn4 = Object.assign({}, fnScope.parseFootnoteLead("<sup>\uf02a</sup> Alex Jingwei He"));
  assert.deepEqual(fn4, { num: "*", label: "*", text: "Alex Jingwei He" });

  const fn5 = Object.assign({}, fnScope.parseFootnoteLead("$^{3}$ Note text"));
  assert.deepEqual(fn5, { num: "3", label: "3", text: "Note text" });
});

// 6. Real cached corpus scan (strictly read-only)
const profilesDir = path.join(os.homedir(), "Library/Application Support/Zotero/Profiles");
let cacheRoot = "";
if (fs.existsSync(profilesDir)) {
  for (const ent of fs.readdirSync(profilesDir)) {
    const cand = path.join(profilesDir, ent, "agent-zotero-cache");
    if (fs.existsSync(cand)) {
      cacheRoot = cand;
      break;
    }
  }
}

if (cacheRoot) {
  test("Read-only real cached corpus scan (all papers)", () => {
    const items = fs
      .readdirSync(cacheRoot)
      .filter((d) => !d.startsWith("_") && fs.existsSync(path.join(cacheRoot, d, "doc.json")))
      .sort();

    const expectedCorrupted = new Set(["59ZFT9TI", "UM7FD9GT", "J4JQ93LI", "KHDY6T8Q", "GMTWYJ7Z", "KJAS3UN5"]);
    const expectedCleanOcr = new Set(["72JVFB58", "836ULNPN", "93LRUT7Y", "A4CYHW5S", "IISSC62K"]);
    let supFootnotesParsed = 0;

    // Extract parseFootnoteLead from reader.js for footnote audit
    const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
    const fnScope = {};
    vm.runInContext(
      readerJs.slice(readerJs.indexOf("  const CIRCLED_DIGITS ="), readerJs.indexOf("  function buildFootnoteMap(")) +
        "\nthis.parseFootnoteLead = parseFootnoteLead;",
      vm.createContext(fnScope),
    );

    const summary = [];
    for (const key of items) {
      const doc = JSON.parse(fs.readFileSync(path.join(cacheRoot, key, "doc.json"), "utf8"));
      const mDir = path.join(cacheRoot, key, "mineru");
      let fullMd = "";
      if (fs.existsSync(mDir)) {
        const mdFile = fs.readdirSync(mDir).find((f) => f.endsWith(".md"));
        if (mdFile) fullMd = fs.readFileSync(path.join(mDir, mdFile), "utf8");
      }

      const corrupted = MinerU.isDocTextCorrupted(doc);
      const compat = PdfParser.isCacheCompatible(doc, "mineru", true);

      if (expectedCorrupted.has(key)) {
        if (doc.isOcr === true || (doc.cleanStats && (doc.cleanStats.removedWatermarks > 0 || doc.cleanStats.normalizedText > 0) && !corrupted)) {
          assert.equal(corrupted, false, `healed ${key} should now be clean`);
          assert.equal(compat, true, `healed ${key} should stay cached`);
        } else {
          assert.equal(corrupted, true, `${key} should be flagged corrupted`);
          assert.equal(compat, false, `${key} should be invalidated by isCacheCompatible`);
        }
      }
      if (expectedCleanOcr.has(key)) {
        assert.equal(corrupted, false, `clean OCR paper ${key} must not trigger false positive`);
      }

      const origTables = (doc.blocks || []).filter((b) => b && b.type === "table" && /<table[\s>]/i.test(String(b.md || ""))).length;
      const cleaned = MinerU.cleanParsedDoc(doc, { fullMd, reindex: false });
      const newTables = (cleaned.blocks || []).filter((b) => b && b.type === "table" && /<table[\s>]/i.test(String(b.md || ""))).length;
      assert.ok(newTables >= origTables, `${key} lost HTML tables (${origTables} -> ${newTables})`);

      for (const b of doc.blocks || []) {
        if (b && b.type === "footnote" && /^<sup>/i.test(String(b.text || "").trim())) {
          const parsed = fnScope.parseFootnoteLead(b.text);
          assert.ok(parsed && parsed.num, `${key}/${b.id} <sup> footnote should parse num/asterisk, got ${JSON.stringify(parsed)}`);
          supFootnotesParsed++;
        }
      }

      if (key === "836ULNPN") {
        const refs = (cleaned.blocks || []).filter((b) => b && b.type === "reference").length;
        assert.ok(refs >= 15, `836ULNPN glued references should split, got ${refs}`);
      }
      if (key === "UIRHZBCA") {
        const nbspLeft = (cleaned.blocks || []).filter((b) => /\u00a0/.test(String(b.text || ""))).length;
        assert.equal(nbspLeft, 0, "UIRHZBCA should have zero NBSP left");
      }
      if (key === "KJAS3UN5") {
        const badFf = (cleaned.blocks || []).filter((b) => /\b(?:efects|diferences|diferent)\b/i.test(String(b.text || ""))).length;
        assert.equal(badFf, 0, "KJAS3UN5 should have zero common ff-ligature drops left after cleaning");
        const giantRefs = (cleaned.blocks || []).filter((b) => b && b.type === "reference" && String(b.text || "").length > 650);
        assert.equal(giantRefs.length, 0, `KJAS3UN5 should have zero table-note giant refs, got ${giantRefs.map((r) => r.id)}`);
      }

      // Universal reference hygiene assertions across ALL cached papers
      const refs = (cleaned.blocks || []).filter((b) => b && b.type === "reference");
      for (const r of refs) {
        assert.equal(Rules.isNoiseFurnitureLine(r.text), false, `${key}/${r.id} noise furniture leaked into reference: ${r.text.slice(0, 80)}`);
        assert.equal(Rules.isReferenceHeading(r.text), false, `${key}/${r.id} stray ref heading leaked into reference: ${r.text}`);
      }
      if (key === "JC6BXMFA") {
        assert.equal(refs.length, 38, `JC6BXMFA should have exactly 38 clean references, got ${refs.length}`);
        assert.ok(refs[0].text.startsWith("Aveni, Adrian."), "JC6BXMFA first ref should be Aveni");
        assert.ok(refs[refs.length - 1].text.startsWith("White, Harrison."), "JC6BXMFA last ref should be White");
        const jcFns = (cleaned.blocks || []).filter((b) => b && b.type === "footnote");
        assert.equal(jcFns.length, 11, `JC6BXMFA should have 11 footnotes after promotion, got ${jcFns.length}`);
        assert.equal(cleaned.blocks.find((b) => b.id === "b0083")?.type, "footnote", "JC6BXMFA b0083 (footnote 9) must be promoted to footnote");
        assert.equal(cleaned.blocks.find((b) => b.id === "b0098")?.type, "footnote", "JC6BXMFA b0098 (footnote 11) must be promoted to footnote");
        const fnMapScope = {};
        vm.runInContext(
          readerJs.slice(readerJs.indexOf("  const CIRCLED_DIGITS ="), readerJs.indexOf("  function createFnButton(")) +
            "\nthis.buildFootnoteMap = buildFootnoteMap;",
          vm.createContext(fnMapScope),
        );
        const fnMap = fnMapScope.buildFootnoteMap(cleaned.blocks);
        assert.ok(fnMap.byGlobal.get("9") && fnMap.hiddenIds.has("b0083"), "footnote 9 must be indexed and hidden from body stream");
        assert.ok(fnMap.byGlobal.get("11") && fnMap.hiddenIds.has("b0098"), "footnote 11 must be indexed and hidden from body stream");
      }
      if (key === "T4PD6SSL") {
        assert.ok(!refs.some((r) => r.text.trim() === "Journal of Economic Perspectives"), "T4PD6SSL running header should be removed");
      }
      if (key === "UIRL5MER") {
        assert.ok(!refs.some((r) => r.text.trim() === "Work, Employment and Society 38(4)"), "UIRL5MER running header should be removed");
      }
      if (key === "LDSIJWWS") {
        const orphanStubs = refs.filter((r) => !/(?:18|19|20)\d{2}/.test(r.text) && r.text.length < 40);
        assert.equal(orphanStubs.length, 0, `LDSIJWWS should have zero orphan author-stub refs, got ${orphanStubs.map((r) => r.text)}`);
      }
      if (key === "KHDY6T8Q") {
        assert.ok(!refs.some((r) => /P(?:<sub>)?ress/i.test(r.text) && r.text.length < 20), "KHDY6T8Q orphan Press fragment should be merged");
      }
      if (key === "XVI83NI8") {
        assert.ok(!refs.some((r) => r.text.trim() === "Stanford CA."), "XVI83NI8 orphan Stanford CA. fragment should be merged");
        assert.ok(!refs.some((r) => r.text.trim() === "1997, The Fraser Institute."), "XVI83NI8 orphan Fraser fragment should be merged");
      }
      if (key === "J4JQ93LI") {
        assert.ok(!refs.some((r) => /责任编辑/.test(r.text)), "J4JQ93LI refs must stop before editor credit line");
      }

      summary.push(`${key}:${corrupted ? "HEAL" : "OK"}(b=${doc.blocks.length}->${cleaned.blocks.length})`);
    }
    console.log(`    Corpus scanned: ${items.length} papers, <sup> footnotes parsed: ${supFootnotesParsed}`);
    console.log(`    Status: ${summary.join(", ")}`);
  });

  test("JC6BXMFA & Q94DKPN3 citation lookup resolves dual-year, ditto, signal-phrase & particle refs", () => {
    const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
    const start = readerJs.indexOf("function extractLeadingRefNums");
    const end = readerJs.indexOf("function clearRefTargetHighlight");
    assert.ok(start !== -1 && end > start, "could not slice reference lookup helpers");
    const refScope = {};
    vm.runInContext(
      readerJs.slice(start, end) + "\nthis.buildReferenceMap = buildReferenceMap;\nthis.lookupReference = lookupReference;",
      vm.createContext(refScope),
    );

    const jcPath = path.join(cacheRoot, "JC6BXMFA", "doc.json");
    if (fs.existsSync(jcPath)) {
      const jcDoc = MinerU.cleanParsedDoc(JSON.parse(fs.readFileSync(jcPath, "utf8")), { reindex: false });
      const refMap = refScope.buildReferenceMap(jcDoc.blocks);
      const cases = [
        ["Turner and Killian", "1957"],
        ["Smelser", "1963"],
        ["see, e.g., Berk", "1974"],
        ["for a review see Wheeler", "1966"],
        ["as in Bailey", "1976"],
        ["Bartholomew", "1967"],
        ["Hamblin, Jacobsen, and Miller", "1973"],
        ["Coleman", "1965"],
        ["Schelling", "1971a"],
        ["Schelling", "1971b"],
        ["Schelling", "1972"],
        ["Schelling", "1973"],
        ["see Rogers", "1975"],
        ["Dozier", "1977"],
        ["see, e.g., Berg", "1970"],
        ["MacDonald and MacDonald", "1964"],
        ["Asch", "1956"],
        ["Milgram, Bickman, and Berkowitz", "1969"],
        ["see Pruitt and Teger", "1971"],
        ["an exception is Aveni", "1977"],
        ["Stark et al.", "1974"],
        ["White", "1962"],
        ["Cohen", "1971"],
        ["Spilerman", "1970"],
        ["Spilerman", "1971"],
        ["Spilerman", "1976"],
        ["Tilly", "1975"],
        ["Banfield", "1970"],
        ["see Luce and Raiffa", "1957"],
        ["see Samuelson", "1967"],
        ["Olson", "1965"],
        ["see Rapoport", "1970"],
        ["Max Weber [1921]", "1968"],
        ["Weber", "1968"],
        ["Weber", "1921"],
        ["Miller", "1956"],
        ["These data are described more fully in Park et al.", "1974"],
        ["see Dozier", "1977"],
        ["see Berger and Luckmann", "1968"],
      ];
      for (const [author, yr] of cases) {
        assert.ok(refScope.lookupReference(refMap, author, yr), `JC6BXMFA failed to resolve ${author} (${yr})`);
      }
    }

    // Synthetic unit checks for OCR-degraded ditto ("-. 1973.", ". 1971.") & "vom" particle
    const synthBlocks = [
      { id: "r1", type: "reference", text: "Schelling, Thomas. 1971a. Dynamic Models." },
      { id: "r2", type: "reference", text: ". 1971b. On the Ecology of Micromotives." },
      { id: "r3", type: "reference", text: "-. 1973. Hockey Helmets." },
      { id: "r4", type: "reference", text: "vom Lehn, Christian. 2018. Understanding the Decline." },
    ];
    const synthMap = refScope.buildReferenceMap(synthBlocks);
    assert.equal(refScope.lookupReference(synthMap, "Schelling", "1971b")?.id, "r2");
    assert.equal(refScope.lookupReference(synthMap, "Schelling", "1973")?.id, "r3");
    assert.equal(refScope.lookupReference(synthMap, "vom Lehn", "2018")?.id, "r4");
  });
}

test("Target-language prompt adaptation, language-scoped cache, and uiLang alignment", () => {
  const chunkerPath = path.join(rootDir, "plugin/agent-zotero/core/chunker.js");
  vm.runInContext(fs.readFileSync(chunkerPath, "utf8"), ctx, { filename: chunkerPath });
  const Constants = ctx.CLICompanionConstants;
  const Chunker = ctx.CLICompanionChunker;

  // 1. Dynamic default prompts per target language
  const pZh = Constants.buildDefaultPromptsForLang("简体中文");
  const pEn = Constants.buildDefaultPromptsForLang("English");
  const pJa = Constants.buildDefaultPromptsForLang("日本語");
  assert.ok(/[\u3400-\u9fff]/.test(pZh.translateSystemPrompt), "zh translate prompt must be Chinese");
  assert.ok(/academic/i.test(pEn.translateSystemPrompt) && !/[\u3400-\u9fff]/.test(pEn.translateSystemPrompt), "en translate prompt must be English");
  assert.ok(pJa.translateSystemPrompt.includes("日本語") && pJa.summaryPrompt.includes("日本語"), "ja prompts must target 日本語");
  assert.ok(pEn.translateSystemPrompt.includes("<<<BLOCK:ID>>>") && pJa.translateSystemPrompt.includes("<<<BLOCK:ID>>>"));
  assert.ok(pEn.explainSystemPrompt.includes("[b0003]") && pJa.explainSystemPrompt.includes("[b0003]"));

  // 2. isBuiltinDefaultPrompt recognizes defaults & legacy defaults, protects custom prompts
  assert.equal(Constants.isBuiltinDefaultPrompt("translateSystemPrompt", pZh.translateSystemPrompt), true);
  assert.equal(Constants.isBuiltinDefaultPrompt("translateSystemPrompt", pEn.translateSystemPrompt), true);
  assert.equal(Constants.isBuiltinDefaultPrompt("translateSystemPrompt", "你是严谨的学术文献翻译专家。请将英文或外文学术段落..."), true);
  assert.equal(Constants.isBuiltinDefaultPrompt("translateSystemPrompt", "My custom translator prompt"), false);
  assert.equal(Constants.isBuiltinDefaultPrompt("quickPrompt", pZh.quickPrompts[0].prompt, [], "explain"), true);
  assert.equal(Constants.isBuiltinDefaultPrompt("quickPrompt", "Custom explain prompt", [], "explain"), false);

  // 3. Language-scoped cache filenames
  assert.equal(Chunker.getTranslationsFilename("简体中文"), "translations.json");
  assert.equal(Chunker.getTranslationsFilename("繁体中文"), "translations.json");
  assert.equal(Chunker.getTranslationsFilename("English"), "translations.en.json");
  assert.equal(Chunker.getGlossaryFilename("English"), "glossary.en.json");
  assert.equal(Chunker.getTranslationsFilename("日本語"), "translations.ja.json");
  assert.equal(Chunker.getGlossaryFilename("日本語"), "glossary.ja.json");

  // 4. Chinese source paper: skip when target=zh, translate when target=English/日本語
  const zhBlocks = [{ id: "b0001", type: "paragraph", text: "本文通过实证研究探讨中国社会网络与职业流动之间的因果机制，结果表明强关系在转型期劳动力市场中仍发挥重要作用。" }];
  assert.equal(Chunker.isChineseText(zhBlocks) && Chunker.isTargetChinese("简体中文"), true);
  assert.equal(Chunker.isChineseText(zhBlocks) && Chunker.isTargetChinese("English"), false);
  assert.equal(Chunker.isChineseText(zhBlocks) && Chunker.isTargetChinese("日本語"), false);
  const enPrompt = Chunker.formatChunkPrompt(zhBlocks, [], "English");
  assert.ok(/Translate ALL 1 marked academic blocks/i.test(enPrompt) && /English/.test(enPrompt));
  const adaptedLegacySys = Chunker.buildTranslateSystemPrompt({ translateSystemPrompt: "你是严谨的学术文献翻译专家。请将英文或外文学术段落准确翻译为{{targetLang}}。" }, "English");
  assert.ok(adaptedLegacySys.includes("无论原文为中文或其他语言") && adaptedLegacySys.includes("English"));

  // 5. Static verification of aligned uiLang selector and targetLang preset datalist
  const azXhtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.xhtml"), "utf8");
  const azPrefsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.js"), "utf8");
  const zamPrefsJs = fs.readFileSync(path.join(rootDir, "plugin/prefs.js"), "utf8");
  assert.ok(azXhtml.includes('id="az-ui-lang"') && azXhtml.includes('id="az-target-lang-list"'), "Agent-Zotero prefs must include az-ui-lang & az-target-lang-list");
  assert.ok(azPrefsJs.includes('Zotero.Prefs.set("zotero-agent-mcp.uiLang", v)'), "Agent-Zotero prefs must sync uiLang to Zotero-Agent");
  assert.ok(zamPrefsJs.includes('Zotero.Prefs.set("extensions.agent-zotero.uiLang", v, true)'), "Zotero-Agent prefs must sync uiLang to Agent-Zotero");
  assert.ok(zamPrefsJs.includes("Zotero.AgentZotero.syncUiLang(prevAzLang, v)"), "Zotero-Agent prefs must trigger Agent-Zotero prompt sync");
  assert.ok(azPrefsJs.includes('refreshPromptFields()') && !azPrefsJs.includes('elInfo.textContent = `已缓存文献：'), "Agent-Zotero prefs must refresh prompt fields on uiLang switch and localize cache info");

  // 6. Localized quick-prompt labels, citation contracts & anti-pronoun sentence-completeness rules
  const pZhTw = Constants.buildDefaultPromptsForLang("繁體中文");
  assert.equal(pZh.quickPrompts[0].label, "解释");
  assert.equal(pZhTw.quickPrompts[0].label, "解釋");
  assert.equal(pEn.quickPrompts[0].label, "Explain");
  assert.equal(pJa.quickPrompts[0].label, "解説");
  assert.equal(Constants.buildDefaultPromptsForLang("Français").quickPrompts[0].label, "Explain");
  assert.ok(/[\u3400-\u9fff]/.test(pZhTw.explainSystemPrompt) && pZhTw.explainSystemPrompt.includes("嚴禁把 [bXXXX]"));
  assert.ok(pJa.explainSystemPrompt.includes("日本語") && pJa.explainSystemPrompt.includes("絶対に用いないでください"));
  assert.ok(Constants.DEFAULT_PREFS.explainSystemPrompt.includes("严禁把 [bXXXX]"));
  assert.ok(pEn.explainSystemPrompt.includes("NEVER use [bXXXX] or [item:KEY]"));

  const ccZh = Constants.buildCitationContractForLang("简体中文");
  const ccZhTw = Constants.buildCitationContractForLang("繁體中文");
  const ccEn = Constants.buildCitationContractForLang("English");
  const ccJa = Constants.buildCitationContractForLang("日本語");
  assert.ok(ccZh.includes("[b0003]") && ccZh.includes("严禁把 [bXXXX]"));
  assert.ok(ccZhTw.includes("[b0003]") && ccZhTw.includes("嚴禁把 [bXXXX]"));
  assert.ok(ccEn.includes("[b0003]") && ccEn.includes("[item:ABCD1234]") && ccEn.includes("NEVER use [bXXXX] or [item:KEY]") && !/[\u3400-\u9fff]/.test(ccEn));
  assert.ok(ccJa.includes("[b0003]") && ccJa.includes("[item:ABCD1234]") && ccJa.includes("絶対に用いないでください"));

  // 7. Static check that companion.js wires getCitationContract, reconcilePromptsWithLanguage & syncUiLang
  const companionJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/companion.js"), "utf8");
  assert.ok(
    companionJs.includes("reconcilePromptsWithLanguage();") &&
      companionJs.includes("getCitationContract(promptLang)") &&
      companionJs.includes("syncUiLang: (prevLang, nextLang) => handleUiLangChange(prevLang, nextLang)") &&
      companionJs.includes("严禁用 [bXXXX]/[item:KEY] 充当主语、宾语或代词"),
    "companion.js must reconcile prompts on startup, use localized citation contracts, and enforce anti-pronoun rule",
  );
});

test("Settings i18n isolation, concise labels, custom example, and PDF note attachment wiring", () => {
  const zamPrefsJs = fs.readFileSync(path.join(rootDir, "plugin/prefs.js"), "utf8");
  const azPrefsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.js"), "utf8");
  const azXhtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/prefs/preferences.xhtml"), "utf8");
  const readerHtml = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.html"), "utf8");
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");
  const agentJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/agent.js"), "utf8");
  const mcpJs = fs.readFileSync(path.join(rootDir, "plugin/zotero-agent-mcp.js"), "utf8");
  const constantsJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/core/constants.js"), "utf8");

  // 1. Scoped i18n (no cross-pane DOM collisions)
  assert.ok(zamPrefsJs.includes('let root = $("zotero-agent-mcp-prefs");'), "Zotero-Agent applyI18n must be scoped to its root");
  assert.ok(azPrefsJs.includes('let root = $("agent-zotero-prefs");'), "Agent-Zotero applyI18n must be scoped to its root");
  assert.ok(!zamPrefsJs.includes('window.document.querySelectorAll("[data-i18n]")'));
  assert.ok(!azPrefsJs.includes('window.document.querySelectorAll("[data-i18n]")'));

  // 2. Removed redundant advanced fields & updated custom CLI example
  for (const removedId of ["az-cli-path", "az-cli-model", "az-timeout", "az-max-ctx", "az-extra-args", "az-proxy", "az-python", "az-mineru-url"]) {
    assert.ok(!azXhtml.includes(`id="${removedId}"`), `removed redundant setting ${removedId} must not remain in preferences.xhtml`);
  }
  assert.ok(constantsJs.includes(`customTemplate: 'claude -p "{{prompt}}"'`), "customTemplate default should use popular claude CLI example");
  assert.ok(!azXhtml.includes("防知网/华光字体层缺字") && !azXhtml.includes("去页眉/接断句/补参考文献") && !azXhtml.includes("兼容 Zotero-Agent"), "concise labels should not have verbose parenthetical notes");

  // 3. PDF note composer + sidebar attach button + Zotero-Agent createPDFAnnotation
  assert.ok(readerHtml.includes('id="btn-sel-note"') && readerHtml.includes('id="note-popover"'), "reader.html must include note button & popover");
  assert.ok(readerJs.includes("state.bridge.addPDFAnnotation(") && readerJs.includes("state.bridge.getLastAgentReply("), "reader.js must wire note saving & AI reply fill");
  assert.ok(readerJs.includes("renderBlockAnnotations") && readerJs.includes('type === "annotations-updated"') && readerJs.includes("isTranslation"), "reader.js must sync/render PDF annotations & track translation selections");
  assert.ok(agentJs.includes("state.bridge.attachToPDF(") && agentJs.includes('saveBtn.textContent = "存笔记"') && agentJs.includes('childBtn.textContent = "子笔记"'), "agent.js must wire 存笔记 to attachToPDF and keep 子笔记");
  assert.ok(mcpJs.includes("this.createPDFAnnotation = createPDFAnnotation;") && mcpJs.includes("hAnnotationsDispatch"), "zotero-agent-mcp.js must expose createPDFAnnotation & POST annotations route");
  assert.ok(mcpJs.includes("this.getPDFAnnotations =") && mcpJs.includes("this.updatePDFAnnotation =") && mcpJs.includes("this.deletePDFAnnotation ="), "zotero-agent-mcp.js must expose annotation CRUD helpers");
  assert.ok(mcpJs.includes('if (annType === "highlight" || annType === "underline")') && mcpJs.includes("ann.annotationText = rawText;"), "createPDFAnnotation must only set annotationText on highlight/underline");

  // 4. Numbered reference <ol><li> must reset inherited text-indent so numbers never overlap text
  const readerCss = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.css"), "utf8");
  assert.ok(readerCss.includes(".cc-block-reference .cc-col-src ol") && readerCss.includes("text-indent: 0;"), "reader.css must reset text-indent for numbered references");
});

test("R014-R016 escape/percent cleanup, Springer/running-header ref filters, comma-separated multi-cites & Unicode sup footnotes", () => {
  const rules = ctx.AgentZoteroRepairRules;
  const mineru = ctx.AgentZoteroMinerU;
  const readerJs = fs.readFileSync(path.join(rootDir, "plugin/agent-zotero/content/reader.js"), "utf8");

  // R014: escaped tilde
  assert.equal(rules.applyTextRules("suggests \\~157,000 drivers and 20%\\~30%"), "suggests ~157,000 drivers and 20%~30%");
  // R015: LaTeX-wrapped percentages (must NOT touch $$ display math)
  assert.equal(rules.applyTextRules("下降 $14%$，在 $10\\%$ 和 $26.6%$ 水平显著"), "下降 14%，在 10% 和 26.6% 水平显著");
  assert.equal(rules.applyTextRules("$$x = 5%$$"), "$$x = 5%$$");
  // R016: line-leading escaped hyphen bullet
  assert.equal(rules.applyTextRules("\\- Pay employees\n  \\- Offer flexibility"), "- Pay employees\n  - Offer flexibility");
  // Stop marker: Springer Nature boilerplate
  assert.equal(
    rules.isReferenceStopMarker("Publisher's note Springer Nature remains neutral with regard to jurisdictional claims in published maps and institutional affiliations."),
    true,
  );
  // Running header inside References (Annual Reviews "16.16 Vallas • Schor")
  const cleanedHdr = mineru.cleanParsedDoc({
    blocks: [
      { id: "b0001", page: 16, type: "heading", level: 2, text: "References", md: "## References" },
      { id: "b0002", page: 16, type: "reference", text: "16.16 Vallas • Schor", md: "16.16 Vallas • Schor" },
      { id: "b0003", page: 16, type: "reference", text: "Burtch, G., Carnahan, S., Greenwood, B.N. 2018. Can You Gig It? Management Science. 64(12) 5497-5520.", md: "Burtch, G., Carnahan, S., Greenwood, B.N. 2018. Can You Gig It? Management Science. 64(12) 5497-5520." },
    ],
  });
  assert.equal(cleanedHdr.blocks.filter((b) => b.type === "reference").length, 1);

  // Reader: comma-separated multi-work citations, Unicode superscript footnotes, and multi-footnote sup groups
  assert.ok(readerJs.includes('seg === "\\u0001"'), "reader.js must split comma-separated multi-work parenthetical citations");
  assert.ok(readerJs.includes("([¹²³⁴⁵⁶⁷⁸⁹⁰]{1,3})"), "reader.js must convert Unicode superscript footnote markers");
  assert.ok(readerJs.includes("buildFnSupGroup("), "reader.js must support multi-footnote superscript groups like 5,6");

  // Diacritic-aware European author matching (Richtnér, Sørensen, etc.)
  const s1 = readerJs.indexOf("  function extractLeadingRefNums(");
  const e1 = readerJs.indexOf("\n  function clearRefTargetHighlight(", s1);
  const refCtx = { Map, Set, RegExp, Array, Object, String, Number, Math, parseInt, Boolean, console };
  vm.createContext(refCtx);
  vm.runInContext(`${readerJs.slice(s1, e1)}\nglobalThis.api = { buildReferenceMap, lookupReference };`, refCtx);
  const synthMap = refCtx.api.buildReferenceMap([
    { id: "r1", type: "reference", text: "Richtnér, A., Åhlström, P., Goffin, K. 2014. Squeezing R&D. Journal of Product Innovation Management. 31(6) 1268-1290." },
    { id: "r2", type: "reference", text: "Sørensen, J.B. 2007. Bureaucracy and Entrepreneurship. Administrative Science Quarterly. 52(3) 387-412." },
    { id: "r3", type: "reference", text: "Parker, G.G., Van Alstyne, M.W. 2005. Two-Sided Network Effects. Management Science. 51(10) 1494-1504." },
  ]);
  assert.equal(refCtx.api.lookupReference(synthMap, "Richtnér et al.", "2014")?.id, "r1");
  assert.equal(refCtx.api.lookupReference(synthMap, "Sørensen", "2007")?.id, "r2");
  assert.equal(refCtx.api.lookupReference(synthMap, "Sorensen", "2007")?.id, "r2");
  assert.equal(refCtx.api.lookupReference(synthMap, "Parker and Van Alstyne", "2005")?.id, "r3");

  // Chinese-translated connectors between English authors + leading Chinese clause + adverb-comma narrative cites
  const s2 = readerJs.indexOf("    const extractNarrativeAuthor = ");
  const e2 = readerJs.indexOf("\n    for (const tn of textNodes) {", s2);
  const trCtx = { Map, Set, RegExp, Array, Object, String, Number, Math, parseInt, Boolean, console };
  vm.createContext(trCtx);
  vm.runInContext(
    `${readerJs.slice(s1, e1)}\n${readerJs.slice(s2, e2)}\nglobalThis.api = { buildReferenceMap, lookupReference, extractNarrativeAuthor };`,
    trCtx,
  );
  const trMap = trCtx.api.buildReferenceMap([
    { id: "e1", type: "reference", text: "Edelman, B., Luca, M. 2014. Digital Discrimination: The Case of Airbnb.Com. Harvard Business School." },
    { id: "e2", type: "reference", text: "Bertrand, M., Duflo, E., Mullainathan, S. 2002. How Much Should We Trust Differences-in-Differences Estimates? NBER." },
    { id: "e3", type: "reference", text: "Voss, G.B., Sirdeshmukh, D., Voss, Z.G. 2008. The Effects of Slack Resources. Academy of Management Journal. 51(1) 147-164." },
    { id: "e4", type: "reference", text: "Dawes, R.M., McTavish, J., Shaklee, H. 1977. Behavior, communication, and assumptions. JPSP." },
  ]);
  const edNa = trCtx.api.extractNarrativeAuthor("只有三个显著的例外。Edelman 和 Luca");
  assert.equal(edNa, "Edelman 和 Luca");
  assert.equal(trCtx.api.lookupReference(trMap, edNa, "2014")?.id, "e1");
  const dwNa = trCtx.api.extractNarrativeAuthor("自从 Dawes、McTavish 和 Shaklee");
  assert.equal(trCtx.api.lookupReference(trMap, dwNa, "1977")?.id, "e4");
  const vossNa = trCtx.api.extractNarrativeAuthor("Graham 2012). Similarly, Voss et al.");
  assert.equal(trCtx.api.lookupReference(trMap, vossNa, "2008")?.id, "e3");
  // Surnames containing "and" (like Bertrand) must NEVER be split
  assert.equal(trCtx.api.lookupReference(trMap, "Bertrand et al.", "2002")?.id, "e2");
  // Chinese clause before English author in parentheses
  assert.equal(trCtx.api.lookupReference(trMap, "跨国模式见 Bertrand et al.", "2002")?.id, "e2");
});

test("R017-R020 clean dirty sub splits, non-math stars, extra PUA, CJK quotes & broken $i \\ t$ without damaging formulas", () => {
  // R017: unwrap bogus <sub> splits, keep chemistry/math subscripts intact
  assert.equal(Rules.applyTextRules("陈云松<sub>．</sub> 2012"), "陈云松． 2012");
  assert.equal(Rules.applyTextRules("Euro<sub>p</sub>ean union"), "European union");
  assert.equal(Rules.applyTextRules("Democrac<sub>y</sub> today"), "Democracy today");
  assert.equal(Rules.applyTextRules("一<sub>、</sub>引言"), "一、引言");
  assert.equal(Rules.applyTextRules("（<sub>J</sub>SNET）"), "（JSNET）");
  assert.equal(Rules.applyTextRules("see <sub>pp</sub>. 12-15"), "see pp. 12-15");
  assert.equal(Rules.applyTextRules("a <sub>＝</sub> b"), "a ＝ b");
  // Chemistry & math subscripts MUST stay preserved
  for (const keep of ["H<sub>2</sub>O", "CO<sub>2</sub>", "x<sub>i</sub>", "v<sub>l</sub>", "PM<sub>2.5</sub>"]) {
    assert.equal(Rules.applyTextRules(keep), keep, `R017 must preserve ${keep}`);
  }

  // R018: unescape \* outside math without harming math or \\* line breaks
  assert.equal(Rules.applyTextRules("\\*\\*\\* p<0.001"), "*** p<0.001");
  assert.equal(Rules.applyTextRules("# Title\\*"), "# Title*");
  assert.equal(Rules.applyTextRules("$$x * y$$ and $$a \\* b$$"), "$$x * y$$ and $$a \\* b$$");
  assert.equal(Rules.applyTextRules("inline $a \\* b$ and \\*outside\\*"), "inline $a \\* b$ and *outside*");
  assert.equal(Rules.applyTextRules("line1 \\\\* line2"), "line1 \\\\* line2");

  // R019: extra PUA normalization
  assert.equal(Rules.applyTextRules("\uf6d9 2020 Author \uf075 item"), "© 2020 Author • item");

  // R020: CJK open quote spacing & broken $i \ t$ math
  assert.equal(Rules.applyTextRules("平台的 “灵活用工” 模式"), "平台的“灵活用工” 模式");
  assert.equal(Rules.applyTextRules("y_{it} = $i \\ t$"), "y_{it} = $it$");
  assert.equal(Rules.applyTextRules("x_{it} = $i \\ t$ + $a \\ b$"), "x_{it} = $it$ + $a \\ b$");

  // R021: strip trailing CNKI watermark only when >=8 chars of real prose remain
  assert.equal(Rules.isNoiseFurnitureLine("中国知网 https://www.cnki.net"), true);
  assert.equal(Rules.applyTextRules("中国知网 https://www.cnki.net"), "中国知网 https://www.cnki.net");
  assert.equal(Rules.isNoiseFurnitureLine("一时全县城乡沸沸扬中国知网 https://www.cnki.net"), false);
  assert.equal(Rules.applyTextRules("一时全县城乡沸沸扬中国知网 https://www.cnki.net"), "一时全县城乡沸沸扬");
});

test("Circled footnotes, Notes section, quote footnotes, endnotes, questionnaire exclusion, Russian refs & watermarks", () => {
  // Russian reference headings
  assert.equal(Rules.isReferenceHeading("Список источников"), true);
  assert.equal(Rules.isReferenceHeading("Список литературы"), true);
  assert.equal(Rules.isNotesHeading("注释:"), true);
  assert.equal(Rules.isNotesHeading("Endnotes"), true);

  // Watermark rules (Oxford/Informs/Annual Reviews/CNKI/SpringerOpen/世界经济/JPMorgan/Cambridge/JSTOR)
  const watermarks = [
    "Downloaded from https://esr.oxfordjournals.org/ by guest on October 1, 2015",
    "Downloaded from informs.org by 128.1.2.3 on March 2020",
    "Downloaded from www.annualreviews.org at Example University",
    "中国知网 https://www.cnki.net",
    "Submit your next manuscript at springeropen.com",
    "世界经济 * 2020年第3期 · 15",
    "©2021 JPMorgan Chase & Co. All rights reserved",
    "Link to this article: https://journals.cambridge.org/abstract_S0001",
    "Stable URL: https://www.jstor.org/stable/123456",
    "Your use of the JSTOR archive indicates your acceptance of the Terms",
    "JSTOR is a not-for-profit service that helps scholars",
    "THE AUSTRALIAN JOURNAL OF CHINESE AFFAIRS, NO.29",
  ];
  for (const wm of watermarks) {
    assert.equal(Rules.isNoiseFurnitureLine(wm), true, `expected watermark: ${wm}`);
  }
  assert.equal(Rules.isNoiseFurnitureLine("本文讨论世界经济格局变化及其长期影响。"), false);

  // Questionnaire option exclusion
  assert.equal(Rules.isCircledFootnoteLine("① 是 ② 否"), false);
  assert.equal(Rules.isCircledFootnoteLine("① 同意 ② 不同意 ③ 不了解"), false);
  assert.equal(Rules.isCircledFootnoteLine("① 参见维基百科相关词条。"), true);

  // cleanParsedDoc classification: circled footnote (no ref heading), glued split, Notes section, quote footnotes,
  // questionnaire tail exclusion, explicit sup footnote in REFERENCES, bio/DOI exit, boilerplate subheading
  const cleaned = MinerU.cleanParsedDoc({
    engine: "mineru",
    pages: 5,
    totalPages: 5,
    blocks: [
      { id: "b0001", page: 1, type: "heading", level: 2, text: "零工经济*", md: "## 零工经济*" },
      { id: "b0002", page: 1, type: "reference", text: "① 第一条注释。② 第二条注释。", md: "① 第一条注释。② 第二条注释。" },
      { id: "b0003", page: 1, type: "quote", text: "> ① 引用块注释。", md: "> ① 引用块注释。" },
      { id: "b0004", page: 1, type: "quote", text: "> 1 Liu Binyan noted this.", md: "> 1 Liu Binyan noted this." },
      { id: "b0005", page: 2, type: "paragraph", section: "问卷调查", text: "① 小于10人 ② 10-50人 ③ 51-100人 ④ 101-500人", md: "① 小于10人 ② 10-50人 ③ 51-100人 ④ 101-500人" },
      { id: "b0006", page: 2, type: "paragraph", section: "问卷调查", text: "⑤ 5001人及以上", md: "⑤ 5001人及以上" },
      { id: "b0007", page: 3, type: "footnote", text: "注释:", md: "注释:" },
      { id: "b0008", page: 3, type: "reference", text: "[1][31] See archival records.", md: "[1][31] See archival records." },
      { id: "b0009", page: 3, type: "reference", text: "DOI: 10.1234/abcd.2020", md: "DOI: 10.1234/abcd.2020" },
      { id: "b0010", page: 4, type: "heading", level: 2, text: "Bibliography", md: "## Bibliography" },
      { id: "b0011", page: 4, type: "heading", level: 3, text: "All Eurofound publications are available at eurofound.europa.eu", md: "### All Eurofound publications are available at eurofound.europa.eu" },
      { id: "b0012", page: 4, type: "paragraph", text: "Eurofound (2018) Employment and working conditions. Publications Office.", md: "Eurofound (2018) Employment and working conditions. Publications Office." },
      { id: "b0013", page: 4, type: "reference", text: "$^{1}$ Footnote accidentally placed inside references.", md: "$^{1}$ Footnote accidentally placed inside references." },
    ],
  }, { reindex: false });

  assert.equal(cleaned.titleGuess, "零工经济", "computeTitleGuess should strip trailing footnote marker from non-H1 first heading");
  const gluedSplit = cleaned.blocks.filter((b) => b.text === "① 第一条注释。" || b.text === "② 第二条注释。");
  assert.equal(gluedSplit.length, 2, "glued circled footnotes must split into 2 blocks");
  assert.ok(gluedSplit.every((b) => b.type === "footnote"));
  assert.equal(cleaned.blocks.find((b) => b.id === "b0003")?.type, "footnote");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0003")?.text, "① 引用块注释。");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0004")?.type, "footnote");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0004")?.text, "1 Liu Binyan noted this.");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0005")?.type, "paragraph", "questionnaire options must stay paragraph");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0006")?.type, "paragraph", "questionnaire option tail must stay paragraph");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0007")?.type, "heading", "mis-typed 注释: heading must be promoted");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0008")?.type, "footnote", "composite endnote in 注释 section must be footnote");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0009")?.type, "paragraph", "DOI line must be paragraph, not reference");
  assert.equal(cleaned.blocks.find((b) => b.id === "b0013")?.type, "footnote", "explicit sup footnote inside Bibliography must be footnote");
  // Verify Bibliography boilerplate subheading keeps subsequent bare URL reference mergeable
  const refUrlMerge = MinerU.cleanParsedDoc({
    blocks: [
      { id: "u1", page: 5, type: "heading", level: 2, text: "Bibliography", md: "## Bibliography" },
      { id: "u2", page: 5, type: "heading", level: 3, text: "All Eurofound publications are available at eurofound.europa.eu", md: "### All Eurofound publications are available at eurofound.europa.eu" },
      { id: "u3", page: 5, type: "reference", text: "Eurofound (2018) Report.", md: "Eurofound (2018) Report." },
      { id: "u4", page: 5, type: "reference", text: "https://www.eurofound.europa.eu/report (accessed 1 May 2020).", md: "https://www.eurofound.europa.eu/report (accessed 1 May 2020)." },
    ],
  }, { reindex: false });
  assert.equal(refUrlMerge.blocks.filter((b) => b.type === "reference").length, 1, "bare URL reference must merge back into preceding reference");
  assert.ok(refUrlMerge.blocks.find((b) => b.type === "reference")?.text.includes("https://www.eurofound.europa.eu/report"));
});

test("applyCleanOps guardrails reject circled footnotes as reference and sync heading section updates", () => {
  const noRefDoc = {
    blocks: [
      { id: "b0001", page: 1, type: "heading", level: 2, section: "旧标题", text: "旧标题", md: "## 旧标题" },
      { id: "b0002", page: 1, type: "paragraph", section: "旧标题", text: "正文段落。", md: "正文段落。" },
      { id: "b0003", page: 1, type: "footnote", section: "旧标题", text: "① 按页编号脚注。", md: "① 按页编号脚注。" },
      { id: "b0004", page: 2, type: "heading", level: 2, section: "下一节", text: "下一节", md: "## 下一节" },
      { id: "b0005", page: 2, type: "paragraph", section: "下一节", text: "下一节正文。", md: "下一节正文。" },
      { id: "b0006", page: 2, type: "paragraph", section: "下一节", text: "① 注释一 ② 注释二", md: "① 注释一 ② 注释二" },
    ],
  };
  const res = MinerU.applyCleanOps(noRefDoc, [
    { action: "fix_text", id: "b0001", text: "新标题" },
    { action: "set_type", id: "b0003", type: "reference" },
    {
      action: "split_block",
      id: "b0006",
      items: [
        { type: "reference", text: "① 拆分脚注一。" },
        { type: "reference", text: "② 拆分脚注二。" },
      ],
    },
  ]);
  const b = (id) => res.doc.blocks.find((x) => x.id === id);
  assert.equal(b("b0001")?.section, "新标题");
  assert.equal(b("b0002")?.section, "新标题", "following body block must sync section");
  assert.equal(b("b0003")?.section, "新标题", "following footnote must sync section");
  assert.equal(b("b0003")?.type, "footnote", "set_type must refuse converting circled footnote to reference without Ref heading");
  assert.equal(b("b0004")?.section, "下一节", "section sync must stop at next heading");
  assert.equal(b("b0005")?.section, "下一节");
  const splits = res.doc.blocks.filter((x) => x.text.includes("拆分脚注"));
  assert.equal(splits.length, 2);
  assert.ok(splits.every((x) => x.type === "footnote"), "split_block must force circled footnotes to footnote without Ref heading");
});

test("reconcileMissingMarkdownChunks filters watermarks/reordering & reconcileMissingReferences recomputes anchor page", () => {
  // 1. Watermark garbage must never be backfilled & trailing-half chunk must not jump to index 0
  const baseBlocks = [
    { id: "b0001", page: 5, type: "paragraph", text: "Opening paragraph on page five already present in doc blocks." },
    { id: "b0002", page: 6, type: "paragraph", text: "Middle paragraph on page six discussing institutional logic in detail." },
    { id: "b0003", page: 7, type: "paragraph", text: "Closing paragraph on page seven summarizing core empirical findings." },
  ];
  const mdWithJunk = [
    "Opening paragraph on page five already present in doc blocks.",
    "",
    "Stable URL: https://www.jstor.org/stable/9999999 Your use of the JSTOR archive indicates your acceptance of Terms and Conditions. Link to this article: https://journals.cambridge.org/abstract_S0001 © 2021 JPMorgan Chase & Co. All rights reserved.",
    "",
    "Middle paragraph on page six discussing institutional logic in detail.",
    "",
    "Closing paragraph on page seven summarizing core empirical findings.",
  ].join("\n");
  const noJunkRes = MinerU.reconcileMissingMarkdownChunks(baseBlocks, mdWithJunk, []);
  assert.equal(noJunkRes.recoveredMissing, 0, "watermark chunks must not be backfilled");

  // Leading omission before b0001 (anchorIdx === -1) must inherit blocks[0].page (5), not hardcoded 1
  const missingLead = "This leading prologue paragraph was omitted during content list extraction and is well over one hundred and forty normalized characters to ensure the safety net triggers accurately.";
  const leadRes = MinerU.reconcileMissingMarkdownChunks(
    baseBlocks,
    `${missingLead}\n\n${baseBlocks.map((x) => x.text).join("\n\n")}`,
    [],
  );
  assert.equal(leadRes.recoveredMissing, 1);
  assert.equal(leadRes.blocks[0].page, 5, "anchorIdx < 0 must inherit blocks[0].page");

  // Trailing-half omission with forward match to first half must append at end, not jump to index 0
  const missingTail = "This appendix note appears in the trailing half of the paper and exceeds one hundred and forty normalized characters so it must be appended after the last block instead of jumping to index zero.";
  const tailMd = [
    "Short line 0.",
    "Short line 1.",
    "Short line 2.",
    missingTail,
    "Opening paragraph on page five already present in doc blocks.",
  ].join("\n\n");
  const tailRes = MinerU.reconcileMissingMarkdownChunks(baseBlocks, tailMd, []);
  assert.ok(tailRes.blocks[tailRes.blocks.length - 1].text.includes("This appendix note appears in the trailing half"), "trailing-half chunk must never jump before first half");

  // 2. reconcileMissingReferences recomputes resolvedStartPage from actual anchor block (not trailing table/bio page)
  const refAnchorBlocks = [
    { id: "b0001", page: 1, type: "heading", text: "Intro" },
    { id: "b0002", page: 46, type: "paragraph", text: "We thank our colleagues for helpful feedback on earlier drafts of this paper." },
    { id: "b0003", page: 64, type: "heading", text: "Authors’ Biographies" },
    { id: "b0004", page: 64, type: "paragraph", text: "Author bio on page sixty four." },
  ];
  const refMd = [
    "We thank our colleagues for helpful feedback on earlier drafts of this paper.",
    "",
    "REFERENCES",
    "",
    "Meyer, J. W., and B. Rowan. 1977. Institutionalized Organizations. AJS.",
    "",
    "DiMaggio, P. J., and W. W. Powell. 1983. The Iron Cage Revisited. ASR.",
    "",
    "## Authors’ Biographies",
    "",
    "Author bio on page sixty four.",
  ].join("\n");
  const rec = MinerU.reconcileMissingReferences(refAnchorBlocks, refMd);
  assert.equal(rec.recoveredRefs, 2);
  const recRefs = rec.blocks.filter((x) => x.type === "reference");
  assert.equal(recRefs.length, 2);
  assert.ok(recRefs.every((x) => x.page === 46), `expected recovered refs on anchor page 46, got ${recRefs.map((x) => x.page)}`);
});

test("contentListToBlocks preserves table_footnote, image_footnote, and chart blocks", () => {
  const doc = MinerU.contentListToBlocks(
    [
      {
        type: "table",
        table_caption: ["Table 1. Summary"],
        table_body: "<table><tr><td>A</td><td>1</td></tr></table>",
        table_footnote: ["Note: * p < 0.05."],
        page_idx: 0,
      },
      {
        type: "image",
        img_path: "images/fig1.png",
        image_caption: ["Figure 1. Network"],
        image_footnote: ["Source: Authors' survey."],
        page_idx: 1,
      },
      {
        type: "chart",
        img_path: "images/chart1.png",
        chart_caption: ["Chart 1. Growth"],
        chart_footnote: ["Source: World Bank."],
        page_idx: 2,
      },
    ],
    { "fig1.png": "file:///tmp/fig1.png", "chart1.png": "file:///tmp/chart1.png" },
    "",
    3,
  );
  const tbl = doc.blocks.find((b) => b.type === "table");
  assert.ok(tbl && tbl.text.includes("Note: * p < 0.05.") && tbl.md.includes("Note: * p < 0.05."), "table_footnote must be preserved");
  const figs = doc.blocks.filter((b) => b.type === "figure");
  assert.equal(figs.length, 2, "both image and chart must be preserved as figure blocks");
  assert.ok(figs[0].text.includes("Source: Authors' survey.") && figs[0].md.includes("Source: Authors' survey."), "image_footnote must be preserved");
  assert.ok(figs[1].text.includes("Chart 1. Growth") && figs[1].text.includes("Source: World Bank.") && figs[1].md.includes("file:///tmp/chart1.png"), "chart caption/footnote/uri must be preserved");
});

test("cleanStats separates normalizedText from removedWatermarks", () => {
  const normOnly = MinerU.cleanParsedDoc({
    blocks: [
      { id: "b0001", page: 1, type: "paragraph", text: "suggests \\~157,000 drivers and Euro<sub>p</sub>ean trends.", md: "suggests \\~157,000 drivers and Euro<sub>p</sub>ean trends." },
      { id: "b0002", page: 1, type: "paragraph", text: "\uf6d9 2020 \uf075 bullet", md: "\uf6d9 2020 \uf075 bullet" },
    ],
  }, { reindex: false });
  assert.equal(normOnly.cleanStats.normalizedText, 2, "text rule edits must increment normalizedText");
  assert.equal(normOnly.cleanStats.removedWatermarks, 0, "pure text normalization must NOT increment removedWatermarks");

  const withWm = MinerU.cleanParsedDoc({
    blocks: [
      { id: "b0001", page: 1, type: "paragraph", text: "suggests \\~157,000 drivers.", md: "suggests \\~157,000 drivers." },
      { id: "b0002", page: 1, type: "paragraph", text: "中国知网 https://www.cnki.net", md: "中国知网 https://www.cnki.net" },
    ],
  }, { reindex: false });
  assert.equal(withWm.cleanStats.normalizedText, 1);
  assert.equal(withWm.cleanStats.removedWatermarks, 1, "real watermark deletion must increment removedWatermarks");
});

test("cleanParsedDoc merges cross-block unclosed citation parens across footnotes without corrupting mismatched brackets", () => {
  const wrcDoc = {
    blocks: [
      {
        id: "b0010",
        page: 1,
        type: "paragraph",
        text: "The rise of on-demand gig work in the 2010s (Gandini, 2019; Hall and Krueger, 2015; Rosenblat, 2018; Schor, 2020; Thelen, 2019;",
        md: "The rise of on-demand gig work in the 2010s (Gandini, 2019; Hall and Krueger, 2015; Rosenblat, 2018; Schor, 2020; Thelen, 2019;",
      },
      {
        id: "b0011",
        page: 1,
        type: "footnote",
        text: "Corresponding author: Ashley Baber.",
        md: "Corresponding author: Ashley Baber.",
      },
      {
        id: "b0012",
        page: 2,
        type: "paragraph",
        text: "Veen et al., 2019). Indicative of the erosion of standard employment.",
        md: "Veen et al., 2019). Indicative of the erosion of standard employment.",
      },
    ],
  };
  const merged = MinerU.cleanParsedDoc(wrcDoc, { reindex: false });
  assert.equal(merged.cleanStats.mergedSplits, 1);
  assert.equal(merged.blocks.length, 2, "b0012 should merge into b0010 while keeping b0011 footnote");
  assert.equal(merged.blocks[0].id, "b0010");
  assert.ok(
    merged.blocks[0].text.includes("Thelen, 2019; Veen et al., 2019).") &&
      merged.blocks[0].md.includes("Thelen, 2019; Veen et al., 2019)."),
    "both text and md must reflect merged citation",
  );
  assert.equal(merged.blocks[1].id, "b0011");
  assert.equal(merged.blocks[1].type, "footnote");

  // Negative guard: mismatched fullwidth/halfwidth bracket ("（参见图10)") must NOT merge with next paragraph
  const mismatchDoc = {
    blocks: [
      { id: "m1", page: 1, type: "paragraph", text: "如图所示（参见图10)", md: "如图所示（参见图10)" },
      { id: "m2", page: 1, type: "paragraph", text: "Smith, 2020). Subsequent sentence.", md: "Smith, 2020). Subsequent sentence." },
    ],
  };
  const resMismatch = MinerU.cleanParsedDoc(mismatchDoc, { reindex: false });
  assert.equal(resMismatch.cleanStats.mergedSplits, 0, "mismatched halfwidth/fullwidth brackets must not trigger merge");
  assert.equal(resMismatch.blocks.length, 2);
});

console.log(`\nALL ${passed} corpus & typography regression tests passed!`);
