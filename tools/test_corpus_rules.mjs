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
  assert.ok(readerJs.includes("txt.innerHTML = MD ? MD.renderMarkdown(fn.text)"), "footnote appendix must render markdown instead of raw textContent");
  assert.ok(readerJs.includes("srcDiv.innerHTML = MD ? MD.renderMarkdown(entry.text)"), "footnote popover must render markdown instead of raw textContent");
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
        assert.equal(corrupted, true, `${key} should be flagged corrupted`);
        assert.equal(compat, false, `${key} should be invalidated by isCacheCompatible`);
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
      }

      summary.push(`${key}:${corrupted ? "HEAL" : "OK"}(b=${doc.blocks.length}->${cleaned.blocks.length})`);
    }
    console.log(`    Corpus scanned: ${items.length} papers, <sup> footnotes parsed: ${supFootnotesParsed}`);
    console.log(`    Status: ${summary.join(", ")}`);
  });
}

console.log(`\nALL ${passed} corpus & typography regression tests passed!`);
