#!/usr/bin/env node
/* E2E test for the zotero-agent 11-tool MCP bridge.
 * Spawns bridge/zotero-agent-mcp.mjs as a subprocess, speaks newline-delimited JSON-RPC,
 * and exercises every tool. Usage: node tools/test_bridge.mjs [bridgePath]
 * Env: ZOTERO_AGENT_URL (defaults to bridge defaults).
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { writeFileSync, readFileSync, unlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bridgePath = process.argv[2] || path.join(root, "bridge", "zotero-agent-mcp.mjs");

const N_TOOLS = 11;
// Env gates: CREATE_ITEM_TEST=1 exercises zotero_add_item (writes & cleans up scratch item);
// SET_COLLECTIONS_TEST=1 exercises zotero_update_item collections_mode (creates e2e collections);
// MANAGE_TEST=1 exercises full CRUD (collections, item update/attach/fulltext/delete, saved searches…)
const CREATE_ITEM_TEST = process.env.CREATE_ITEM_TEST === "1";
const SET_COLLECTIONS_TEST = process.env.SET_COLLECTIONS_TEST === "1";
const MANAGE_TEST = process.env.MANAGE_TEST === "1";

function makeTestPdf(p) {
  const stream = "BT /F1 24 Tf 72 720 Td (zotero-agent-mcp fulltext probe) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  for (let i = 1; i <= objs.length; i++) {
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objs[i - 1]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) out += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  writeFileSync(p, out, "latin1");
}

let localApiKey = null;
let serverId = null;
async function localApiBootstrap() {
  try {
    localApiKey = readFileSync(path.join(root, "tools", ".localapi-key"), "utf8").trim() || null;
  } catch {
    localApiKey = null;
  }
  try {
    const res = await fetch("http://127.0.0.1:23119/api/users/0/collections");
    serverId = res.headers.get("Zotero-Server-ID");
  } catch {}
}

async function ensureCollection(name) {
  const base = "http://127.0.0.1:23119/api/users/0";
  const headers = { Accept: "application/json" };
  if (serverId) headers["Zotero-Server-ID"] = serverId;
  const list = await (await fetch(`${base}/collections`, { headers })).json();
  const found = (Array.isArray(list) ? list : []).find((c) => c.data?.name === name);
  if (found) return found.key;
  if (!localApiKey) return null;
  const res = await fetch(`${base}/collections`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json", "Zotero-API-Key": localApiKey },
    body: JSON.stringify([{ name }]),
  }).then((r) => r.json());
  return res?.success?.["0"];
}

let pass = 0;
let fail = 0;
function ok(name, cond, detail = "") {
  if (cond) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const child = spawn(process.execPath, [bridgePath], {
  env: process.env,
  stdio: ["pipe", "pipe", "pipe"],
});
let stderrBuf = "";
child.stderr.on("data", (d) => (stderrBuf += d.toString()));

const rl = createInterface({ input: child.stdout });
let pending = new Map();
let nextId = 1;
rl.on("line", (line) => {
  const s = line.trim();
  if (!s) return;
  let msg;
  try {
    msg = JSON.parse(s);
  } catch {
    return;
  }
  if (msg.id !== undefined && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});

function request(method, params, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`timeout waiting for ${method}`));
    }, timeoutMs);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}
const notify = (method, params) =>
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");

async function tool(name, args) {
  const msg = await request("tools/call", { name, arguments: args });
  if (msg.error) return { error: msg.error };
  const text = msg.result?.content?.[0]?.text ?? "";
  const parsed = (() => {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  })();
  return { result: msg.result, text, parsed, isError: !!msg.result?.isError };
}

async function listToolsForPreset(preset) {
  const p = spawn(process.execPath, [bridgePath, `--tools=${preset}`], { stdio: ["pipe", "pipe", "ignore"] });
  return new Promise((resolve) => {
    let buf = "";
    const timer = setTimeout(() => {
      try { p.kill(); } catch {}
      resolve(null);
    }, 10000);
    p.stdout.on("data", (d) => {
      buf += d.toString();
      let idx;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        try {
          const msg = JSON.parse(line);
          if (msg.id === 2) {
            clearTimeout(timer);
            resolve(msg.result.tools.map((t) => t.name));
            p.kill();
          }
        } catch {}
      }
    });
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }) + "\n");
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }) + "\n");
  });
}

try {
  await localApiBootstrap();

  const init = await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test-client", version: "0.0.1" },
  });
  ok("initialize returns serverInfo", !!init.result?.serverInfo?.name, JSON.stringify(init).slice(0, 200));
  notify("notifications/initialized", {});

  const tools = await request("tools/list", {});
  const names = (tools.result?.tools || []).map((t) => t.name);
  ok(`tools/list has ${N_TOOLS} tools`, names.length === N_TOOLS, `got ${names.length}: ${names.join(",")}`);

  const toolsBytes = Buffer.byteLength(JSON.stringify(tools.result), "utf8");
  let baseline = null;
  try {
    baseline = JSON.parse(readFileSync(path.join(root, "tools", "bench-baseline.json"), "utf8"));
  } catch {}
  if (baseline && baseline.toolsListBytes) {
    const ratio = toolsBytes / baseline.toolsListBytes;
    ok(
      `tools/list ≤ 60% of v${baseline.tools || 34}-era baseline (${toolsBytes} vs ${baseline.toolsListBytes} bytes = ${(ratio * 100).toFixed(1)}%)`,
      ratio <= 0.6,
      `ratio ${ratio.toFixed(3)}`
    );
  } else {
    console.log("SKIP  tools/list size check (no tools/bench-baseline.json)");
  }
  const longDesc = (tools.result?.tools || []).filter((t) => (t.description || "").length > 90);
  ok("every tool description ≤ 90 chars", longDesc.length === 0, longDesc.map((t) => `${t.name}:${t.description.length}`).join(", "));
  const noAnnotations = (tools.result?.tools || []).filter((t) => !t.annotations);
  ok("every tool carries MCP annotations", noAnnotations.length === 0, noAnnotations.map((t) => t.name).join(", "));

  const ping = await tool("zotero_info", { action: "ping" });
  ok("zotero_info ping ok", !ping.isError && ping.parsed?.plugin === "zotero-agent-mcp", ping.text?.slice(0, 200));

  const libs = await tool("zotero_info", { action: "libraries" });
  ok("zotero_info libraries returns ≥1", !libs.isError && libs.parsed?.libraries?.length >= 1, libs.text?.slice(0, 200));

  const cols = await tool("zotero_collections", { library: "user" });
  ok("zotero_collections tree ok", !cols.isError && Array.isArray(cols.parsed?.collections), cols.text?.slice(0, 150));

  const search = await tool("zotero_search", { query: "the", limit: 3 });
  ok("zotero_search query returns items", !search.isError && Array.isArray(search.parsed?.items), search.text?.slice(0, 200));
  const anyItem = search.parsed?.items?.[0];

  const recent = await tool("zotero_search", { scope: "recent", library: "user", limit: 3 });
  ok("zotero_search scope=recent ok", !recent.isError && Array.isArray(recent.parsed?.items));
  const key = anyItem?.key || recent.parsed?.items?.[0]?.key;
  ok("obtained an item key", !!key);
  if (!key) throw new Error("no item key available for remaining tests");

  const item = await tool("zotero_get_item", { key, include: ["children", "annotations"] });
  ok(
    "zotero_get_item metadata+include",
    !item.isError && item.parsed?.key === key && item.parsed?.itemType && Array.isArray(item.parsed?.annotations) && item.parsed?.children?.attachments !== undefined,
    item.text?.slice(0, 250)
  );

  const ft = await tool("zotero_get_fulltext", { key, max_chars: 3000, ocr: "never" });
  ok("zotero_get_fulltext ok or clean error", !ft.isError === true || Number.isInteger(ft.parsed) === false, ft.text?.slice(0, 200));
  if (!ft.isError) {
    ok("fulltext has content pagination fields", typeof ft.parsed?.totalChars === "number" && typeof ft.parsed?.content === "string");
  } else {
    ok("fulltext error is clean (no_attachment/415/404)", /no_attachment|extraction_unavailable|unsupported_type|file_missing/.test(ft.text));
  }

  const cite = await tool("zotero_cite", { key, format: "bibtex" });
  ok("zotero_cite bibtex text", !cite.isError && /@/.test(cite.parsed?.text || ""), cite.text?.slice(0, 200));
  const cite2 = await tool("zotero_cite", { key, format: "bibliography", style: "apa" });
  ok("zotero_cite apa bibliography", !cite2.isError && String(cite2.parsed?.text || "").length > 10, cite2.text?.slice(0, 200));

  const tagAdd = await tool("zotero_update_item", { key, add_tags: ["zotero-agent-mcp-e2e"] });
  const writeEnabled = !tagAdd.isError;
  if (writeEnabled) {
    ok("zotero_update_item add_tags", tagAdd.parsed?.changed === true || tagAdd.parsed?.changed === false, tagAdd.text?.slice(0, 200));
    const tagRm = await tool("zotero_update_item", { key, remove_tags: ["zotero-agent-mcp-e2e"] });
    ok("zotero_update_item remove_tags", tagRm.parsed?.changed === true, tagRm.text?.slice(0, 200));
  } else {
    ok("zotero_update_item cleanly 403 when write scope off", /scope_disabled/.test(tagAdd.text), tagAdd.text?.slice(0, 200));
  }

  const bad = await tool("zotero_get_item", { key: "ZZZZZZZZ" });
  ok("unknown key -> clean error", bad.isError && /not_found/.test(bad.text), bad.text?.slice(0, 150));

  if (CREATE_ITEM_TEST) {
    const pdfPath = path.join(os.tmpdir(), "zotero-agent-mcp-bridge-test.pdf");
    makeTestPdf(pdfPath);
    const created = await tool("zotero_add_item", {
      path: pdfPath,
      title: "Bridge Suite Metadata",
      item_type: "journalArticle",
      fields: { date: "2023", publicationTitle: "测试期刊", DOI: "10.1234/bridge", bogusField: "x" },
      creators: [{ name: "李四" }, { firstName: "Jane", lastName: "Doe" }],
      tags: ["zotero-agent-mcp-e2e"],
      note: "Initial note created with item",
    });
    try { unlinkSync(pdfPath); } catch {}
    const c = created.parsed;
    if (!created.isError && c?.created === true) {
      ok("zotero_add_item created", true);
      ok("zotero_add_item skippedFields", Array.isArray(c.skippedFields) && c.skippedFields.includes("bogusField"), JSON.stringify(c).slice(0, 200));
      ok("zotero_add_item initial note", c.note?.created === true, JSON.stringify(c).slice(0, 200));
      const back = await tool("zotero_get_item", { key: c.itemKey });
      const b = back.parsed;
      ok(
        "zotero_add_item metadata roundtrip",
        !back.isError && b?.date === "2023" && b?.publicationTitle === "测试期刊" && b?.creators?.[0]?.name === "李四" && b?.creators?.some((x) => x.lastName === "Doe"),
        back.text?.slice(0, 300)
      );
      await tool("zotero_delete", { target: "item", key: c.itemKey, permanent: true });
    } else {
      ok("zotero_add_item created", false, created.text?.slice(0, 300));
      ok("zotero_add_item skippedFields", false);
      ok("zotero_add_item initial note", false);
      ok("zotero_add_item metadata roundtrip", false);
    }
  } else {
    console.log("SKIP  zotero_add_item cases (set CREATE_ITEM_TEST=1)");
  }

  if (SET_COLLECTIONS_TEST) {
    const collA = await ensureCollection("zotero-agent-mcp-e2e-coll-a");
    const collB = await ensureCollection("zotero-agent-mcp-e2e-coll-b");
    if (!collA || !collB) {
      console.log("SKIP  collections_mode cases — run tools/authorize_localapi.sh once (click 'Always Allow') to enable seeding");
    } else {
      const pdfPath = path.join(os.tmpdir(), "zotero-agent-mcp-bridge-collections.pdf");
      makeTestPdf(pdfPath);
      const scratch = await tool("zotero_add_item", { path: pdfPath, title: "Bridge Suite Collections", tags: ["zotero-agent-mcp-e2e"] });
      try { unlinkSync(pdfPath); } catch {}
      const ckey = scratch.parsed?.itemKey;
      if (!scratch.isError && ckey) {
        const rep = await tool("zotero_update_item", { key: ckey, collections: [collA], collections_mode: "replace" });
        ok("collections_mode replace", !rep.isError && rep.parsed?.changed === true && rep.parsed?.collections?.[0]?.key === collA, rep.text?.slice(0, 250));
        const rep2 = await tool("zotero_update_item", { key: ckey, collections: [collA], collections_mode: "replace" });
        ok("collections_mode replace no-op", !rep2.isError && rep2.parsed?.changed === false, rep2.text?.slice(0, 250));
        const add = await tool("zotero_update_item", { key: ckey, collections: ["zotero-agent-mcp-e2e-coll-b"], collections_mode: "add" });
        ok("collections_mode add by name", !add.isError && add.parsed?.collections?.length === 2, add.text?.slice(0, 250));
        const rem = await tool("zotero_update_item", { key: ckey, collections: [collA], collections_mode: "remove" });
        ok("collections_mode remove", !rem.isError && rem.parsed?.collections?.map((c) => c.key).join() === collB, rem.text?.slice(0, 250));
        const unknown = await tool("zotero_update_item", { key: ckey, collections: ["NOPE"], collections_mode: "add" });
        ok("collections_mode unknown -> error", unknown.isError && /not_found/.test(unknown.text), unknown.text?.slice(0, 200));
        await tool("zotero_delete", { target: "item", key: ckey, permanent: true });
      } else {
        ok("collections_mode replace", false, `scratch item failed: ${scratch.text?.slice(0, 200)}`);
        ok("collections_mode replace no-op", false);
        ok("collections_mode add by name", false);
        ok("collections_mode remove", false);
        ok("collections_mode unknown -> error", false);
      }
    }
  } else {
    console.log("SKIP  collections_mode cases (set SET_COLLECTIONS_TEST=1)");
  }

  if (MANAGE_TEST) {
    const coll = await tool("zotero_manage_collection", { action: "create", name: "zotero-agent-mcp-e2e-manage" });
    const collKey = coll.parsed?.key;
    if (!coll.isError && collKey) {
      ok("zotero_manage_collection create", true);
      const sub = await tool("zotero_manage_collection", { action: "create", name: "zotero-agent-mcp-e2e-sub", parent: collKey });
      ok("zotero_manage_collection create sub", !sub.isError && sub.parsed?.parentKey === collKey, sub.text?.slice(0, 200));
      const subKey = sub.parsed?.key;
      const found = await tool("zotero_collections", { query: "e2e-manage" });
      ok("zotero_collections search", !found.isError && found.parsed?.collections?.some((c) => c.key === collKey), found.text?.slice(0, 200));
      const empty = await tool("zotero_search", { scope: "collection", collection: collKey });
      ok("zotero_search scope=collection (empty)", !empty.isError && empty.parsed?.total === 0, empty.text?.slice(0, 200));
      const ren = await tool("zotero_manage_collection", { action: "update", key: collKey, name: "zotero-agent-mcp-e2e-manage-2" });
      ok("zotero_manage_collection rename", !ren.isError && ren.parsed?.name === "zotero-agent-mcp-e2e-manage-2", ren.text?.slice(0, 200));
      const trashColl = await tool("zotero_delete", { target: "collection", key: collKey });
      ok("zotero_delete collection trash", !trashColl.isError && trashColl.parsed?.deleted === true && trashColl.parsed?.permanent === false, trashColl.text?.slice(0, 200));
      const trashList = await tool("zotero_search", { scope: "trash", limit: 500 });
      ok("zotero_search scope=trash lists collection", !trashList.isError && trashList.parsed?.collections?.some((c) => c.key === collKey), trashList.text?.slice(0, 200));
      const restoreColl = await tool("zotero_manage_collection", { action: "update", key: collKey, deleted: false });
      ok("zotero_manage_collection restore", !restoreColl.isError && restoreColl.parsed?.deleted === false, restoreColl.text?.slice(0, 200));
      const restoredChild = await tool("zotero_search", { scope: "collection", collection: subKey });
      ok("restored child collection", !restoredChild.isError, restoredChild.text?.slice(0, 200));

      const item = await tool("zotero_add_item", {
        item_type: "journalArticle",
        title: "Bridge Manage Suite Item",
        creators: [{ name: "测试作者" }],
        fields: { date: "2020" },
        tags: ["zotero-agent-mcp-e2e"],
        collections: [collKey],
      });
      const ikey = item.parsed?.itemKey;
      if (!item.isError && ikey && item.parsed?.mode === "metadata") {
        ok("zotero_add_item metadata-only", true);
        const upd = await tool("zotero_update_item", { key: ikey, fields: { volume: "28", bogusFieldX: "x" }, add_note: "Child note from update" });
        ok("zotero_update_item fields+add_note", !upd.isError && upd.parsed?.updated?.skippedFields?.includes("bogusFieldX") && upd.parsed?.note?.created === true, upd.text?.slice(0, 250));
        const back = await tool("zotero_get_item", { key: ikey });
        ok("zotero_update_item readback", !back.isError && back.parsed?.volume === "28" && back.parsed?.creators?.[0]?.name === "测试作者" && back.parsed?.children?.notes?.length >= 1, back.text?.slice(0, 250));
        const conflict = await tool("zotero_update_item", { key: ikey, version: 1, fields: { date: "1999" } });
        ok("zotero_update_item version advisory", !conflict.isError && typeof conflict.parsed?.version === "number", conflict.text?.slice(0, 200));
        const inside = await tool("zotero_search", { collection: collKey });
        ok("zotero_search collection (1)", !inside.isError && inside.parsed?.total === 1, inside.text?.slice(0, 200));

        const pdfPath = path.join(os.tmpdir(), "zotero-agent-mcp-manage.pdf");
        makeTestPdf(pdfPath);
        const att = await tool("zotero_update_item", {
          key: ikey,
          attach_file: { path: pdfPath },
          fulltext: "bridge manage fulltext probe",
        });
        try { unlinkSync(pdfPath); } catch {}
        ok("zotero_update_item attach_file+fulltext", !att.isError && att.parsed?.attachment?.attachmentKey && att.parsed?.fulltext?.indexedChars > 0, att.text?.slice(0, 250));
        const withPath = await tool("zotero_get_item", { key: ikey, include: ["path"] });
        ok("zotero_get_item include=path", !withPath.isError && typeof withPath.parsed?.attachmentPath?.path === "string" && withPath.parsed.attachmentPath.path.length > 3, withPath.text?.slice(0, 250));
        const fs1 = await tool("zotero_search", { query: "bridge manage fulltext probe", mode: "everything" });
        ok("zotero_search mode=everything finds fulltext parent", !fs1.isError && fs1.parsed?.items?.some((i) => i.key === ikey), fs1.text?.slice(0, 250));

        const s1 = await tool("zotero_saved_search", {
          action: "create",
          name: "zotero-agent-mcp-e2e-search",
          conditions: [{ condition: "tag", operator: "is", value: "zotero-agent-mcp-e2e" }],
        });
        const skey = s1.parsed?.key;
        if (!s1.isError && skey) {
          ok("zotero_saved_search create", true);
          const list = await tool("zotero_info", { action: "searches" });
          ok("zotero_info searches", !list.isError && list.parsed?.searches?.some((s) => s.key === skey), list.text?.slice(0, 200));
          const run = await tool("zotero_search", { scope: "saved_search", saved_search: skey });
          ok("zotero_search scope=saved_search", !run.isError && run.parsed?.total >= 1, run.text?.slice(0, 200));
          const renS = await tool("zotero_saved_search", { action: "update", key: skey, name: "zotero-agent-mcp-e2e-search-2" });
          ok("zotero_saved_search update", !renS.isError && renS.parsed?.name === "zotero-agent-mcp-e2e-search-2", renS.text?.slice(0, 200));
          const delS = await tool("zotero_delete", { target: "saved_search", key: skey });
          ok("zotero_delete saved_search", !delS.isError && delS.parsed?.deleted === true, delS.text?.slice(0, 200));
        } else {
          ok("zotero_saved_search create", false, s1.text?.slice(0, 200));
          ["zotero_info searches", "zotero_search scope=saved_search", "zotero_saved_search update", "zotero_delete saved_search"].forEach((n) => ok(n, false));
        }

        const del = await tool("zotero_delete", { target: "item", key: ikey });
        ok("zotero_delete item trash", !del.isError && del.parsed?.deleted === true && !del.parsed?.permanent, del.text?.slice(0, 200));
        const trash = await tool("zotero_search", { scope: "trash", limit: 100 });
        ok("zotero_search scope=trash contains it", !trash.isError && trash.parsed?.items?.some((i) => i.key === ikey), trash.text?.slice(0, 200));
        const res = await tool("zotero_update_item", { key: ikey, deleted: false });
        ok("zotero_update_item restore", !res.isError && res.parsed?.deleted === false, res.text?.slice(0, 200));
        const del2 = await tool("zotero_delete", { target: "item", key: ikey, permanent: true });
        ok("zotero_delete item permanent", !del2.isError && del2.parsed?.permanent === true, del2.text?.slice(0, 200));
        const gone = await tool("zotero_get_item", { key: ikey });
        ok("permanently deleted -> 404", gone.isError && /not_found/.test(gone.text), gone.text?.slice(0, 150));
      } else {
        ok("zotero_add_item metadata-only", false, item.text?.slice(0, 250));
      }

      const sch = await tool("zotero_info", { action: "schema", item_type: "journalArticle" });
      ok("zotero_info schema", !sch.isError && sch.parsed?.fields?.some((f) => f.field === "publicationTitle"), sch.text?.slice(0, 200));
      const ver = await tool("zotero_info", { action: "versions", type: "items", since: 0 });
      ok("zotero_info versions", !ver.isError && typeof ver.parsed?.libraryVersion === "number", ver.text?.slice(0, 200));
      const tags = await tool("zotero_info", { action: "tags" });
      ok("zotero_info tags", !tags.isError && Array.isArray(tags.parsed?.tags), tags.text?.slice(0, 150));

      const delColl = await tool("zotero_delete", { target: "collection", key: collKey, permanent: true });
      ok("zotero_delete collection permanent", !delColl.isError && delColl.parsed?.deleted === true, delColl.text?.slice(0, 200));
    } else {
      ok("zotero_manage_collection create", false, coll.text?.slice(0, 200));
    }
  } else {
    console.log("SKIP  manage cases (set MANAGE_TEST=1)");
  }

  const legacyTool = await tool("zotero_ping", {});
  ok("legacy tool rejected", legacyTool.isError, legacyTool.text?.slice(0, 150));

  const unknownTool = await request("tools/call", { name: "no_such_tool", arguments: {} });
  ok("unknown tool -> isError content", !!unknownTool.result?.isError || !!unknownTool.error, JSON.stringify(unknownTool).slice(0, 150));

  const pingReq = await request("ping", {});
  ok("protocol ping -> {}", "result" in pingReq);

  ok("stderr has startup line", stderrBuf.includes("bridge ready"));

  const coreTools = await listToolsForPreset("core");
  ok("--tools=core exposes 7 tools", Array.isArray(coreTools) && coreTools.length === 7 && coreTools.includes("zotero_get_item"), coreTools ? coreTools.join(",") : "no response");

  const roTools = await listToolsForPreset("readonly");
  ok("--tools=readonly exposes 6 tools", Array.isArray(roTools) && roTools.length === 6 && roTools.includes("zotero_cite") && !roTools.includes("zotero_delete"), roTools ? roTools.join(",") : "no response");
} catch (e) {
  fail++;
  console.log("FATAL", e);
} finally {
  child.kill();
}

console.log(`\nRESULT: PASS=${pass} FAIL=${fail}`);
process.exit(fail === 0 ? 0 : 1);
