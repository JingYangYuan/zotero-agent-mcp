#!/usr/bin/env node
/* Offline unit + mock-HTTP bridge E2E tests for pagination, filtering, compact mode, and 11-tool bridge orchestration. */
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const BRIDGE = path.join(ROOT, "bridge", "zotero-agent-mcp.mjs");
const PLUGIN_JS = path.join(ROOT, "plugin", "zotero-agent-mcp.js");
const BASELINE = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "bench-baseline.json"), "utf8"));

// 1. Unit test helper functions extracted from plugin/zotero-agent-mcp.js
{
  const src = fs.readFileSync(PLUGIN_JS, "utf8");
  const startMarker = "  const COMPACT_ITEM_FIELDS = new Set([";
  const endMarker = "  function clampInt(";
  const helperStart = src.indexOf("  function boolParam(v)");
  const helperEnd = src.indexOf("  async function itemToJSON") >= 0
    ? src.indexOf("  function sortItemsDesc(items)")
    : -1;
  assert.ok(src.indexOf(startMarker) > 0, "COMPACT_ITEM_FIELDS must exist in plugin/zotero-agent-mcp.js");
  assert.ok(src.indexOf(endMarker) > 0, "clampInt must exist");
  assert.ok(helperStart > 0 && helperEnd > helperStart, "pagination helpers must exist");

  const compactBlock = src.slice(src.indexOf(startMarker), src.indexOf("  // ---------- search ----------"));
  const sortEnd = src.indexOf("\n  }\n", src.indexOf("  function sortItemsDesc(items)")) + 4;
  const pureHelpers = src.slice(src.indexOf("  function clampInt("), sortEnd);

  const ancStart = src.indexOf("  function expandCollectionAncestors(ids, byID)");
  const ancEnd = src.indexOf("  function ancestorCollectionIDs(");
  assert.ok(ancStart > 0 && ancEnd > ancStart, "expandCollectionAncestors must exist");
  const ancHelpers = src.slice(ancStart, ancEnd);

  const fieldsStart = src.indexOf("  function applyItemFields(item, fields)");
  const fieldsEnd = src.indexOf("  function applyItemTags(item, tags)");
  assert.ok(fieldsStart > 0 && fieldsEnd > fieldsStart, "applyItemFields/applyItemCreators must exist");
  const fieldHelpers = src.slice(fieldsStart, fieldsEnd);

  const ctx = {
    Zotero: {
      Libraries: { getName: () => "My Library" },
      CreatorTypes: { getID: (t) => (t === "author" || t === "editor" ? 1 : 0) },
    },
  };
  vm.runInNewContext(
    compactBlock + "\n" + pureHelpers + "\n" + ancHelpers + "\n" + fieldHelpers + "\nthis.__exports = { itemToJSON, clampInt, boolParam, parseLimit, parseOffset, pageMeta, sortItemsDesc, expandCollectionAncestors, applyItemFields, applyItemCreators };",
    ctx
  );
  const { itemToJSON, boolParam, parseLimit, parseOffset, pageMeta, sortItemsDesc, expandCollectionAncestors, applyItemFields, applyItemCreators } = ctx.__exports;

  const plain = (x) => JSON.parse(JSON.stringify(x));

  const setCalls = [];
  let setCreatorsPayload = null;
  const mockWritableItem = {
    setField(k, v) {
      if (k === "badField") throw new Error("invalid");
      setCalls.push([k, v]);
    },
    setCreators(c) {
      setCreatorsPayload = c;
    },
  };
  const skipped = applyItemFields(mockWritableItem, {
    title: "Ignored Top Title",
    itemType: "journalArticle",
    item_type: "journalArticle",
    DOI: "10.1000/xyz",
    badField: "nope",
  });
  assert.deepEqual(plain(skipped), ["badField"]);
  assert.deepEqual(plain(setCalls), [["DOI", "10.1000/xyz"]]);
  applyItemCreators(mockWritableItem, [
    { creator_type: "editor", first_name: "Ada", last_name: "Lovelace" },
    { name: "张三" },
  ]);
  assert.deepEqual(plain(setCreatorsPayload), [
    { creatorType: "editor", lastName: "Lovelace", firstName: "Ada", fieldMode: 0 },
    { creatorType: "author", name: "张三", fieldMode: 1 },
  ]);

  const colTree = new Map([
    [1, { id: 1, parentID: 0 }],
    [2, { id: 2, parentID: 1 }],
    [3, { id: 3, parentID: 2 }],
    [4, { id: 4, parentID: 2 }],
  ]);
  assert.deepEqual(plain(expandCollectionAncestors([3], colTree)), [3, 2, 1]);
  assert.deepEqual(plain(expandCollectionAncestors([3, 4], colTree)), [3, 2, 1, 4]);
  assert.deepEqual(plain(expandCollectionAncestors([1], colTree)), [1]);
  const cyclicTree = new Map([
    [10, { id: 10, parentID: 20 }],
    [20, { id: 20, parentID: 10 }],
  ]);
  assert.deepEqual(plain(expandCollectionAncestors([10], cyclicTree)), [10, 20]);

  assert.equal(boolParam(true), true);
  assert.equal(boolParam("true"), true);
  assert.equal(boolParam("1"), true);
  assert.equal(boolParam("false"), false);
  assert.equal(boolParam(null), false);

  const p1 = new URLSearchParams("limit=9999&offset=120");
  assert.equal(parseLimit(p1, 25, 500, false), 500);
  assert.equal(parseLimit(p1, 25, 500, true), 1000);
  assert.equal(parseOffset(p1), 120);
  assert.equal(parseOffset(new URLSearchParams("offset=-5")), 0);

  assert.deepEqual(plain(pageMeta(250, 0, 100, 100)), { total: 250, offset: 0, limit: 100, hasMore: true, nextOffset: 100 });
  assert.deepEqual(plain(pageMeta(250, 200, 100, 50)), { total: 250, offset: 200, limit: 100, hasMore: false, nextOffset: null });

  const sorted = sortItemsDesc([
    { key: "AAAA1111", dateModified: "2026-01-01T00:00:00Z" },
    { key: "BBBB2222", dateModified: "2026-01-02T00:00:00Z" },
    { key: "CCCC3333", dateModified: "2026-01-02T00:00:00Z" },
  ]);
  assert.deepEqual(sorted.map((x) => x.key), ["CCCC3333", "BBBB2222", "AAAA1111"]);

  const fakeItem = {
    key: "ITEM0001",
    libraryID: 1,
    dateAdded: "2026-01-01T00:00:00Z",
    dateModified: "2026-01-02T00:00:00Z",
    version: 7,
    toJSON: () => ({
      itemType: "journalArticle",
      title: "Compact Title",
      creators: [{ lastName: "Doe" }],
      date: "2026",
      abstractNote: "Very long abstract that should be dropped in compact mode",
      extra: "Long extra block",
      DOI: "10.1000/test",
    }),
    isRegularItem: () => true,
    isFileAttachment: () => false,
    getBestAttachment: async () => ({ key: "ATT00001" }),
    getAttachments: () => [10],
    getNotes: () => [],
    getAnnotations: () => [20, 21],
  };

  const fullObj = await itemToJSON(fakeItem, { compact: false });
  assert.ok(fullObj.abstractNote, "full item keeps abstractNote");
  assert.ok(fullObj.extra, "full item keeps extra");
  const compactObj = await itemToJSON(fakeItem, { compact: true });
  assert.equal(compactObj.title, "Compact Title");
  assert.equal(compactObj.DOI, "10.1000/test");
  assert.equal(compactObj.bestAttachmentKey, "ATT00001");
  assert.equal(compactObj.abstractNote, undefined);
  assert.equal(compactObj.extra, undefined);
}

// 2. Mock HTTP + MCP stdio bridge tests: 11-tool list budget, orchestration & validation
const recorded = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const rawBody = Buffer.concat(chunks).toString("utf8");
    let body = null;
    if (rawBody) {
      try { body = JSON.parse(rawBody); } catch { body = rawBody; }
    }
    recorded.push({
      method: req.method,
      path: u.pathname,
      query: Object.fromEntries(u.searchParams.entries()),
      headers: req.headers,
      body,
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    if (u.pathname === "/zotero-agent-mcp/item" && req.method === "POST") {
      res.end(JSON.stringify({ created: true, itemKey: "NEW00001", body }));
    } else if (u.pathname === "/zotero-agent-mcp/item/ITM00001") {
      res.end(JSON.stringify({ key: "ITM00001", title: "Mock Item", children: { attachments: [], notes: [] } }));
    } else if (u.pathname === "/zotero-agent-mcp/item/ITM00001/annotations") {
      res.end(JSON.stringify({ key: "ITM00001", annotations: [{ key: "ANN00001", text: "hl" }] }));
    } else if (u.pathname === "/zotero-agent-mcp/item/ITM00001/path") {
      res.end(JSON.stringify({ key: "ITM00001", attachmentKey: "ATT00001", path: "/tmp/doc.pdf" }));
    } else {
      res.end(JSON.stringify({ ok: true, path: u.pathname, query: Object.fromEntries(u.searchParams.entries()), body }));
    }
  });
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}/zotero-agent-mcp`;

function spawnBridge(extraArgs = []) {
  const proc = spawn(process.execPath, [BRIDGE, "--url", baseUrl, ...extraArgs], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buf = "";
  const pending = new Map();
  proc.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  let nextId = 1;
  const rpc = (method, params) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout for ${method}`)), 5000);
      pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  };
  return { proc, rpc };
}

const { proc: child, rpc } = spawnBridge();

try {
  await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } });

  const listResp = await rpc("tools/list", {});
  const tools = listResp.result.tools;
  assert.equal(tools.length, 11, "must expose exactly 11 consolidated tools");

  const expectedNames = [
    "zotero_info",
    "zotero_collections",
    "zotero_search",
    "zotero_get_item",
    "zotero_get_fulltext",
    "zotero_cite",
    "zotero_add_item",
    "zotero_update_item",
    "zotero_manage_collection",
    "zotero_saved_search",
    "zotero_delete",
  ];
  assert.deepEqual(tools.map((t) => t.name), expectedNames);

  const roCount = tools.filter((t) => t.annotations?.readOnlyHint === true).length;
  const wdCount = tools.filter((t) => t.annotations?.destructiveHint === false && t.annotations?.readOnlyHint !== true).length;
  const delCount = tools.filter((t) => t.annotations?.destructiveHint === true && t.annotations?.readOnlyHint === false).length;
  assert.equal(roCount, 6, "6 read-only tools");
  assert.equal(wdCount, 4, "4 non-destructive write tools");
  assert.equal(delCount, 1, "1 destructive delete tool");

  const resultBytes = Buffer.byteLength(JSON.stringify(listResp.result), "utf8");
  const maxAllowed = Math.floor(BASELINE.toolsListBytes * 0.6);
  console.log({ resultBytes, baselineBytes: BASELINE.toolsListBytes, ratio: +(resultBytes / BASELINE.toolsListBytes).toFixed(3), maxAllowed });
  assert.ok(resultBytes <= maxAllowed, `tools/list bytes (${resultBytes}) exceeded 60% budget (${maxAllowed})`);

  for (const t of tools) {
    assert.ok(t.annotations, `missing annotations on ${t.name}`);
    assert.ok(t.description.length <= 90, `description too long on ${t.name}: ${t.description.length}`);
  }

  // Legacy 34-tool names must NOT execute, and must return migration hints
  for (const [legacy, expectedTarget] of [
    ["zotero_ping", "zotero_info"],
    ["zotero_recent", "zotero_search"],
    ["zotero_add_note", "zotero_update_item"],
    ["zotero_attach_file", "zotero_update_item"],
    ["zotero_delete_item", "zotero_delete"],
    ["zotero_set_item_collections", "zotero_update_item"],
  ]) {
    const r = await rpc("tools/call", { name: legacy, arguments: {} });
    assert.equal(r.result.isError, true, `legacy tool ${legacy} should be rejected`);
    assert.match(r.result.content[0].text, /Unknown tool/);
    assert.match(r.result.content[0].text, new RegExp(expectedTarget));
  }

  // Silent backward-compatible optional token passthrough (v0.8.x interoperability)
  {
    const tokBridge = spawnBridge(["--token", "legacy-tok"]);
    try {
      await tokBridge.rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } });
      await tokBridge.rpc("tools/call", { name: "zotero_info", arguments: { action: "ping" } });
      const tokReq = recorded[recorded.length - 1];
      assert.equal(tokReq.headers.authorization, "Bearer legacy-tok");
      assert.equal(tokReq.headers["x-agent-token"], "legacy-tok");
    } finally {
      tokBridge.proc.kill();
    }
  }

  // --tools=core (7) and --tools=readonly (6)
  for (const [preset, count] of [["core", 7], ["readonly", 6]]) {
    const sub = spawnBridge([`--tools=${preset}`]);
    try {
      await sub.rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } });
      const l = await sub.rpc("tools/list", {});
      assert.equal(l.result.tools.length, count, `--tools=${preset} must expose ${count} tools`);
    } finally {
      sub.proc.kill();
    }
  }

  // zotero_info all 6 actions (default bridge sends no auth headers)
  await rpc("tools/call", { name: "zotero_info", arguments: {} });
  assert.equal(recorded[recorded.length - 1].headers.authorization, undefined);
  assert.equal(recorded[recorded.length - 1].headers["x-agent-token"], undefined);
  await rpc("tools/call", { name: "zotero_info", arguments: { action: "libraries" } });
  await rpc("tools/call", { name: "zotero_info", arguments: { action: "schema", itemType: "conferencePaper" } });
  await rpc("tools/call", { name: "zotero_info", arguments: { action: "versions", type: "items", since: 10, limit: 100, offset: 5 } });
  await rpc("tools/call", { name: "zotero_info", arguments: { action: "tags", query: "read", limit: 1000, offset: 100 } });
  await rpc("tools/call", { name: "zotero_info", arguments: { action: "searches" } });
  const badInfo = await rpc("tools/call", { name: "zotero_info", arguments: { action: "nope" } });
  assert.equal(badInfo.result.isError, true);

  // zotero_collections tree vs search
  await rpc("tools/call", { name: "zotero_collections", arguments: { library: "user" } });
  await rpc("tools/call", { name: "zotero_collections", arguments: { query: "ml", limit: 200, offset: 50 } });

  // zotero_search scopes & guards
  await rpc("tools/call", {
    name: "zotero_search",
    arguments: { tag: "ml", collection: "Parent / Sub", recursive: true, compact: true, limit: 200, offset: 400 },
  });
  await rpc("tools/call", { name: "zotero_search", arguments: { scope: "recent", limit: 100, offset: 200, unfiled: true, compact: true } });
  await rpc("tools/call", { name: "zotero_search", arguments: { collection: "root", recursive: true, compact: true, limit: 500, offset: 500 } });
  await rpc("tools/call", { name: "zotero_search", arguments: { scope: "unfiled", compact: true, limit: 50, offset: 0 } });
  await rpc("tools/call", { name: "zotero_search", arguments: { scope: "trash", limit: 100, offset: 100, compact: true } });
  await rpc("tools/call", { name: "zotero_search", arguments: { saved_search: "SRCH0001", compact: true, limit: 300, offset: 150 } });

  const searchConflict1 = await rpc("tools/call", { name: "zotero_search", arguments: { scope: "recent", query: "llm" } });
  assert.equal(searchConflict1.result.isError, true);
  const searchConflict2 = await rpc("tools/call", { name: "zotero_search", arguments: { scope: "collection", collection: "C1", query: "llm" } });
  assert.equal(searchConflict2.result.isError, true);

  // zotero_get_item plain & include
  const recBeforeItem = recorded.length;
  await rpc("tools/call", { name: "zotero_get_item", arguments: { key: "ITM00001" } });
  assert.equal(recorded.length - recBeforeItem, 1, "plain get_item issues 1 call");

  const recBeforeInclude = recorded.length;
  const incResp = await rpc("tools/call", {
    name: "zotero_get_item",
    arguments: { key: "ITM00001", include: ["children", "annotations", "path"] },
  });
  const incParsed = JSON.parse(incResp.result.content[0].text);
  assert.equal(incParsed.annotations[0].key, "ANN00001");
  assert.equal(incParsed.attachmentPath.path, "/tmp/doc.pdf");
  assert.equal(recorded.length - recBeforeInclude, 3, "include skips redundant /children when /item already embeds children");

  const badInclude = await rpc("tools/call", { name: "zotero_get_item", arguments: { key: "ITM00001", include: ["bogus"] } });
  assert.equal(badInclude.result.isError, true);
  const missingKeyResp = await rpc("tools/call", { name: "zotero_get_item", arguments: {} });
  assert.equal(missingKeyResp.result.isError, true);
  assert.match(missingKeyResp.result.content[0].text, /Missing required parameter 'key'/);

  // fulltext & cite
  await rpc("tools/call", { name: "zotero_get_fulltext", arguments: { itemKey: "ATT00001", maxChars: 12000, ocr: "never" } });
  await rpc("tools/call", { name: "zotero_cite", arguments: { key: "ITM00001", format: "bibtex", style: "apa" } });

  // zotero_add_item with note
  const addResp = await rpc("tools/call", {
    name: "zotero_add_item",
    arguments: {
      title: "Alias Paper",
      itemType: "journalArticle",
      parentKey: "PAR00001",
      attachmentTitle: "PDF File",
      includeAncestors: false,
      path: "/tmp/a.pdf",
      note: "Initial child note",
    },
  });
  const addParsed = JSON.parse(addResp.result.content[0].text);
  assert.equal(addParsed.itemKey, "NEW00001");
  assert.equal(addParsed.note.ok, true);

  // zotero_update_item validation + single/multi orchestration
  const badTagCombo = await rpc("tools/call", {
    name: "zotero_update_item",
    arguments: { key: "ITM00001", tags: ["a"], add_tags: ["b"] },
  });
  assert.equal(badTagCombo.result.isError, true);
  const badColMode = await rpc("tools/call", {
    name: "zotero_update_item",
    arguments: { key: "ITM00001", collections_mode: "add" },
  });
  assert.equal(badColMode.result.isError, true);
  const emptyUpd = await rpc("tools/call", { name: "zotero_update_item", arguments: { key: "ITM00001" } });
  assert.equal(emptyUpd.result.isError, true);

  await rpc("tools/call", {
    name: "zotero_update_item",
    arguments: { itemKey: "ITM00001", itemType: "book", includeAncestors: false },
  });
  const multiUpd = await rpc("tools/call", {
    name: "zotero_update_item",
    arguments: {
      key: "ITM00001",
      fields: { volume: "12" },
      collections: ["COL00001"],
      collections_mode: "add",
      add_tags: ["t1", "t2"],
      remove_tags: ["t3"],
      add_note: "Summary note",
      attach_file: { path: "/tmp/x.pdf", mode: "import" },
      fulltext: "hello text",
    },
  });
  const multiParsed = JSON.parse(multiUpd.result.content[0].text);
  assert.equal(multiParsed.key, "ITM00001");
  assert.ok(multiParsed.updated && multiParsed.collections && multiParsed.tags.length === 3 && multiParsed.note && multiParsed.attachment && multiParsed.fulltext);

  // manage_collection, saved_search, delete
  await rpc("tools/call", { name: "zotero_manage_collection", arguments: { action: "create", name: "ColA", parent: "ROOT1234" } });
  await rpc("tools/call", { name: "zotero_manage_collection", arguments: { action: "update", key: "COL00001", deleted: false } });
  await rpc("tools/call", { name: "zotero_saved_search", arguments: { action: "create", name: "S1", conditions: [{ condition: "tag", operator: "is", value: "x" }] } });
  await rpc("tools/call", { name: "zotero_saved_search", arguments: { action: "update", key: "SRC00001", name: "S2" } });
  await rpc("tools/call", { name: "zotero_delete", arguments: { target: "item", key: "ITM00001", permanent: false } });
  await rpc("tools/call", { name: "zotero_delete", arguments: { target: "collection", key: "COL00001", permanent: true } });
  await rpc("tools/call", { name: "zotero_delete", arguments: { target: "tags", tags: ["old-tag"] } });
  await rpc("tools/call", { name: "zotero_delete", arguments: { target: "saved_search", key: "SRC00001" } });

  // v0.99.0: zotero_get_item include=["companion"] and zotero_get_fulltext source param
  await rpc("tools/call", {
    name: "zotero_get_item",
    arguments: { key: "ITM00001", include: ["children", "companion"] },
  });
  await rpc("tools/call", {
    name: "zotero_get_fulltext",
    arguments: { key: "ITM00001", source: "bilingual" },
  });
  const ftBiReq = recorded.find((r) => r.path === "/zotero-agent-mcp/item/ITM00001/fulltext" && r.query.source === "bilingual");
  assert.ok(ftBiReq, "expected zotero_get_fulltext to pass source=bilingual");

  // Spot-check recorded endpoints & params
  const paths = recorded.map((r) => `${r.method} ${r.path}`);
  for (const expected of [
    "GET /zotero-agent-mcp/ping",
    "GET /zotero-agent-mcp/libraries",
    "GET /zotero-agent-mcp/schema",
    "GET /zotero-agent-mcp/versions",
    "GET /zotero-agent-mcp/tags",
    "GET /zotero-agent-mcp/searches",
    "GET /zotero-agent-mcp/collections",
    "GET /zotero-agent-mcp/collections/search",
    "GET /zotero-agent-mcp/search",
    "GET /zotero-agent-mcp/items/recent",
    "GET /zotero-agent-mcp/collection/root/items",
    "GET /zotero-agent-mcp/collection/unfiled/items",
    "GET /zotero-agent-mcp/items/trash",
    "GET /zotero-agent-mcp/search/SRCH0001/items",
    "GET /zotero-agent-mcp/item/ITM00001",
    "GET /zotero-agent-mcp/item/ITM00001/annotations",
    "GET /zotero-agent-mcp/item/ITM00001/path",
    "GET /zotero-agent-mcp/item/ITM00001/companion",
    "GET /zotero-agent-mcp/item/ATT00001/fulltext",
    "GET /zotero-agent-mcp/item/ITM00001/cite",
    "POST /zotero-agent-mcp/item",
    "POST /zotero-agent-mcp/note",
    "POST /zotero-agent-mcp/item/ITM00001/update",
    "POST /zotero-agent-mcp/item/ITM00001/collections",
    "POST /zotero-agent-mcp/tag",
    "POST /zotero-agent-mcp/item/ITM00001/attach",
    "POST /zotero-agent-mcp/item/ITM00001/fulltext/set",
    "POST /zotero-agent-mcp/collection",
    "POST /zotero-agent-mcp/collection/COL00001/update",
    "POST /zotero-agent-mcp/searches",
    "POST /zotero-agent-mcp/search/SRC00001/update",
    "POST /zotero-agent-mcp/item/ITM00001/delete",
    "POST /zotero-agent-mcp/collection/COL00001/delete",
    "POST /zotero-agent-mcp/tags/delete",
    "POST /zotero-agent-mcp/search/SRC00001/delete",
  ]) {
    assert.ok(paths.includes(expected), `expected HTTP call not recorded: ${expected}`);
  }

  console.log("ALL MCP PAGINATION, ALIAS & 11-TOOL ORCHESTRATION TESTS PASSED");
} finally {
  child.kill();
  server.close();
}
