#!/usr/bin/env node
/* zotero-agent MCP bridge — zero-dependency Model Context Protocol server over stdio.
 * Released by "Zotero-Agent-MCP" to <Zotero data dir>/zotero-agent-mcp/zotero-agent-mcp.mjs.
 *
 * Config (CLI args or env):
 *   --url / -u         or ZOTERO_AGENT_URL (default http://127.0.0.1:23119/zotero-agent-mcp)
 *   --tools            or ZOTERO_AGENT_TOOLS: "full" (default, 11 tools), "core" (7), or "readonly" (6)
 *
 * Protocol: newline-delimited JSON-RPC 2.0 (MCP stdio transport).
 * All diagnostics go to stderr; stdout carries only protocol messages.
 *
 * v0.9.0: consolidated 34 -> 11 resource-oriented tools with one-line descriptions,
 * strict read/write/delete separation, zero legacy aliases, and no local token required.
 */

import readline from "node:readline";

const VERSION = "0.99.1";

function parseArgs(argv) {
  const opts = { token: "", url: "", tools: "", help: false, version: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      opts.help = true;
    } else if (a === "--version" || a === "-v") {
      opts.version = true;
    } else if (a === "--token" || a === "-t") {
      // Silent backward compatibility when connecting to older v0.8.x plugins.
      if (i + 1 < argv.length) opts.token = argv[++i];
    } else if (a.startsWith("--token=")) {
      opts.token = a.slice("--token=".length);
    } else if (a === "--url" || a === "-u") {
      if (i + 1 < argv.length) opts.url = argv[++i];
    } else if (a.startsWith("--url=")) {
      opts.url = a.slice("--url=".length);
    } else if (a === "--tools") {
      if (i + 1 < argv.length) opts.tools = argv[++i];
    } else if (a.startsWith("--tools=")) {
      opts.tools = a.slice("--tools=".length);
    }
  }
  return opts;
}

const CLI = parseArgs(process.argv.slice(2));
if (CLI.version) {
  process.stdout.write(`zotero-agent-mcp ${VERSION}\n`);
  process.exit(0);
}
if (CLI.help) {
  process.stdout.write(
    [
      `zotero-agent-mcp v${VERSION} — MCP stdio bridge for Zotero-Agent-MCP`,
      ``,
      `Usage:`,
      `  zotero-agent-mcp [--url <URL>] [--tools full|core|readonly]`,
      `  npx --prefer-offline -y zotero-agent-mcp`,
      `  zotero-agent-mcp --selftest      # one-shot connectivity check, prints JSON`,
      ``,
      `Options:`,
      `  -u, --url <URL>      Plugin base URL (default: http://127.0.0.1:23119/zotero-agent-mcp)`,
      `      --tools <set>    "full" (default, 11 tools), "core" (7), or "readonly" (6)`,
      `  -v, --version        Print version and exit`,
      `  -h, --help           Show this help and exit`,
    ].join("\n") + "\n"
  );
  process.exit(0);
}

const BASE_URL = (CLI.url || process.env.ZOTERO_AGENT_URL || "http://127.0.0.1:23119/zotero-agent-mcp").replace(/\/+$/, "");
const TOKEN = CLI.token || process.env.ZOTERO_AGENT_TOKEN || "";
const rawToolSet = String(CLI.tools || process.env.ZOTERO_AGENT_TOOLS || "full").toLowerCase();
const TOOL_SET = rawToolSet === "core" ? "core" : rawToolSet === "readonly" ? "readonly" : "full";

function log(msg) {
  process.stderr.write(`[zotero-agent-mcp] ${msg}\n`);
}

async function api(apiPath, { method = "GET", query = {}, body } = {}) {
  const u = new URL(BASE_URL + apiPath);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  }
  const headers = {};
  if (TOKEN) {
    headers.Authorization = `Bearer ${TOKEN}`;
    headers["X-Agent-Token"] = TOKEN;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(u, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new Error(`Cannot reach Zotero AgentMCP at ${BASE_URL} — is Zotero running with the plugin enabled? (${e.message})`);
  }
  let json;
  try {
    json = await res.json();
  } catch (e) {
    json = { error: "bad_response", message: `HTTP ${res.status} with non-JSON body` };
  }
  if (!res.ok) {
    const err = new Error(json.message || `HTTP ${res.status}`);
    err.apiStatus = res.status;
    err.apiError = json.error || "error";
    err.apiBody = json;
    throw err;
  }
  return json;
}

// ---------- schema helpers (every byte here lands in the model's context) ----------
const S = { type: "string" };
const N = { type: "number" };
const B = { type: "boolean" };
const A = { type: "array", items: { type: "string" } };
const O = { type: "object", additionalProperties: { type: "string" } };
const CA = { type: "array", items: { type: "object" } };
const LIB = { type: "string", description: "user|id|all" };
const KEY = { type: "string", description: "8-char key" };

// MCP annotation defaults are conservative (destructiveHint/openWorldHint default true,
// readOnlyHint default false), so only the non-default cases are spelled out.
const RO = { readOnlyHint: true };
const WD = { destructiveHint: false };
const DEL = { readOnlyHint: false, destructiveHint: true };

const TOOLS_ALL = [
  {
    name: "zotero_info",
    description: "Status, libraries, schema, tags, saved searches, or sync versions.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["ping", "libraries", "schema", "versions", "tags", "searches"], description: "def ping" },
        library: LIB,
        item_type: { type: "string", description: "for schema, e.g. journalArticle" },
        type: { type: "string", description: "versions: items|collections|searches|fulltext" },
        since: N,
        query: { type: "string", description: "filter tags" },
        limit: N,
        offset: N,
      },
    },
  },
  {
    name: "zotero_collections",
    description: "List collection tree or search collections by name/path.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        query: S,
        library: LIB,
        limit: N,
        offset: N,
      },
    },
  },
  {
    name: "zotero_search",
    description: "Search or list items (search, recent, collection, unfiled, trash, saved_search).",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["search", "recent", "collection", "unfiled", "trash", "saved_search"], description: "auto if omitted" },
        query: S,
        mode: { type: "string", enum: ["title", "everything"] },
        collection: { type: "string", description: "key|name|root|unfiled" },
        saved_search: KEY,
        tag: S,
        item_type: S,
        unfiled: B,
        recursive: B,
        compact: B,
        limit: N,
        offset: N,
        library: LIB,
      },
    },
  },
  {
    name: "zotero_get_item",
    description: "Get item metadata; optionally include children, annotations, or attachment path.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        key: KEY,
        include: { type: "array", items: { type: "string", enum: ["children", "annotations", "path", "companion"] } },
        library: LIB,
      },
      required: ["key"],
    },
  },
  {
    name: "zotero_get_fulltext",
    description: "Read PDF/EPUB text (offset/max_chars). Scanned PDFs OCR in background (pending).",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        key: KEY,
        library: LIB,
        offset: N,
        max_chars: { type: "number", description: "def 200000" },
        ocr: { type: "string", enum: ["auto", "force", "never"], description: "def auto" },
        source: { type: "string", enum: ["auto", "agent-zotero", "bilingual", "translation", "zotero", "mineru"], description: "def auto" },
      },
      required: ["key"],
    },
  },
  {
    name: "zotero_cite",
    description: "Format citation/bibliography or export bibtex/ris/csljson/csv.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        key: KEY,
        library: LIB,
        format: { type: "string", description: "bibliography|citation|bibtex|ris|csljson|csv" },
        style: S,
      },
      required: ["key"],
    },
  },
  {
    name: "zotero_add_item",
    description: "Create an item from a local file and/or metadata, tags, collections, or note.",
    annotations: WD,
    inputSchema: {
      type: "object",
      properties: {
        path: S,
        title: S,
        item_type: { type: "string", description: "e.g. journalArticle" },
        fields: O,
        creators: CA,
        collections: A,
        tags: A,
        note: S,
        mode: { type: "string", enum: ["import", "link"] },
        parent_key: KEY,
        recognize: B,
        library: LIB,
      },
    },
  },
  {
    name: "zotero_update_item",
    description: "Update metadata, collections, tags, child note, attachment, or fulltext index.",
    annotations: WD,
    inputSchema: {
      type: "object",
      properties: {
        key: KEY,
        title: S,
        item_type: S,
        fields: O,
        creators: CA,
        tags: { type: "array", items: S, description: "replace all tags" },
        add_tags: A,
        remove_tags: A,
        collections: { type: "array", items: S, description: "[]+replace unfiles" },
        collections_mode: { type: "string", enum: ["replace", "add", "remove"], description: "def replace" },
        note: { type: "string", description: "edit note item HTML" },
        add_note: { type: "string", description: "add child note HTML" },
        attach_file: {
          type: "object",
          properties: {
            path: S,
            mode: { type: "string", enum: ["import", "link"] },
            title: S,
            recognize: B,
          },
          required: ["path"],
        },
        fulltext: { type: "string", description: "set attachment fulltext" },
        deleted: B,
        version: N,
        library: LIB,
      },
      required: ["key"],
    },
  },
  {
    name: "zotero_manage_collection",
    description: "Create, rename, move, or restore/trash a collection.",
    annotations: WD,
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["create", "update"] },
        key: KEY,
        name: S,
        parent: { type: ["string", "null"], description: "key|name|null(top)" },
        deleted: B,
        library: LIB,
      },
      required: ["action"],
    },
  },
  {
    name: "zotero_saved_search",
    description: "Create or update a saved search from {condition,operator,value} rules.",
    annotations: WD,
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["create", "update"] },
        key: KEY,
        name: S,
        conditions: CA,
        library: LIB,
      },
      required: ["action"],
    },
  },
  {
    name: "zotero_delete",
    description: "Delete item, collection, tags, or saved_search (trash by default; permanent=true erases).",
    annotations: DEL,
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string", enum: ["item", "collection", "tags", "saved_search"] },
        key: KEY,
        tags: A,
        permanent: B,
        library: LIB,
      },
      required: ["target"],
    },
  },
];

const CORE_TOOLS = new Set([
  "zotero_info",
  "zotero_collections",
  "zotero_search",
  "zotero_get_item",
  "zotero_get_fulltext",
  "zotero_add_item",
  "zotero_update_item",
]);

const READONLY_TOOLS = new Set([
  "zotero_info",
  "zotero_collections",
  "zotero_search",
  "zotero_get_item",
  "zotero_get_fulltext",
  "zotero_cite",
]);

const TOOLS =
  TOOL_SET === "core"
    ? TOOLS_ALL.filter((t) => CORE_TOOLS.has(t.name))
    : TOOL_SET === "readonly"
      ? TOOLS_ALL.filter((t) => READONLY_TOOLS.has(t.name))
      : TOOLS_ALL;
// Serialize once: tools/list is sent on every client connect and must stay cheap.
const TOOLS_RESULT_JSON = JSON.stringify({ tools: TOOLS });

function pick(obj, ...keys) {
  for (const k of keys) {
    if (obj[k] !== undefined) return obj[k];
  }
  return undefined;
}

function reqKey(obj, ...aliases) {
  const v = pick(obj, "key", ...aliases);
  if (v === undefined || v === null || String(v).trim() === "") {
    throw new Error("Missing required parameter 'key'");
  }
  return String(v);
}

function reqNonEmpty(val, name) {
  if (val === undefined || val === null || String(val).trim() === "") {
    throw new Error(`Missing required parameter '${name}'`);
  }
  return String(val);
}

function hasText(val) {
  return val !== undefined && val !== null && String(val).trim() !== "";
}

async function handleInfo(args) {
  const action = String(args.action || "ping").toLowerCase();
  switch (action) {
    case "ping":
      return api("/ping");
    case "libraries":
      return api("/libraries");
    case "schema":
      return api("/schema", { query: { itemType: pick(args, "item_type", "itemType") } });
    case "versions":
      return api("/versions", {
        query: { type: args.type, since: args.since, limit: args.limit, offset: args.offset, library: args.library },
      });
    case "tags":
      return api("/tags", {
        query: { q: pick(args, "query", "q"), library: args.library, limit: args.limit, offset: args.offset },
      });
    case "searches":
      return api("/searches", { query: { library: args.library } });
    default:
      throw new Error(`Invalid action '${args.action}'; expected ping|libraries|schema|versions|tags|searches`);
  }
}

async function handleCollections(args) {
  const q = pick(args, "query", "q");
  if (hasText(q)) {
    return api("/collections/search", {
      query: { q: String(q).trim(), library: args.library, limit: args.limit, offset: args.offset },
    });
  }
  return api("/collections", { query: { library: args.library } });
}

async function handleSearch(args) {
  const q = pick(args, "query", "q");
  const hasQ = hasText(q);
  const itemType = pick(args, "item_type", "itemType");
  const savedSearch = pick(args, "saved_search", "savedSearch", "search_key", "searchKey");
  const collection = pick(args, "collection", "collection_key", "collectionKey");
  let scope = args.scope !== undefined && args.scope !== null ? String(args.scope).toLowerCase() : "";

  if (scope && !["search", "recent", "collection", "unfiled", "trash", "saved_search"].includes(scope)) {
    throw new Error(`Invalid scope '${args.scope}'; expected search|recent|collection|unfiled|trash|saved_search`);
  }
  if (!scope) {
    if (hasText(savedSearch)) scope = "saved_search";
    else if (args.unfiled && !hasQ && !hasText(args.tag) && !hasText(itemType) && !hasText(collection)) scope = "unfiled";
    else if (hasText(collection) && !hasQ && !hasText(args.tag) && !hasText(itemType) && !hasText(args.mode)) scope = "collection";
    else scope = "search";
  }

  if ((scope === "recent" || scope === "trash" || scope === "saved_search" || scope === "unfiled") && hasQ) {
    throw new Error(`Parameter 'query' only applies to scope='search' (got scope='${scope}')`);
  }
  if (scope === "collection" && (hasQ || hasText(args.tag) || hasText(itemType) || hasText(args.mode))) {
    throw new Error("Use scope='search' when combining 'collection' with 'query', 'tag', 'item_type', or 'mode'");
  }

  switch (scope) {
    case "saved_search": {
      const sk = reqNonEmpty(savedSearch || args.key, "saved_search");
      return api(`/search/${encodeURIComponent(sk)}/items`, {
        query: { library: args.library, compact: args.compact, limit: args.limit, offset: args.offset },
      });
    }
    case "trash":
      return api("/items/trash", {
        query: { library: args.library, limit: args.limit, offset: args.offset, compact: args.compact },
      });
    case "recent":
      return api("/items/recent", {
        query: { library: args.library, limit: args.limit, offset: args.offset, unfiled: args.unfiled, compact: args.compact },
      });
    case "unfiled":
      return api("/collection/unfiled/items", {
        query: { library: args.library, compact: args.compact, limit: args.limit, offset: args.offset },
      });
    case "collection": {
      const col = reqNonEmpty(collection, "collection");
      return api(`/collection/${encodeURIComponent(col)}/items`, {
        query: { library: args.library, recursive: args.recursive, compact: args.compact, limit: args.limit, offset: args.offset },
      });
    }
    case "search":
      return api("/search", {
        query: {
          q: hasQ ? String(q).trim() : undefined,
          library: args.library,
          mode: args.mode,
          tag: args.tag,
          itemType,
          collection,
          recursive: args.recursive,
          compact: args.compact,
          limit: args.limit,
          offset: args.offset,
        },
      });
  }
}

async function handleGetItem(args) {
  const key = reqKey(args, "item_key", "itemKey");
  const encKey = encodeURIComponent(key);
  let include = [];
  if (args.include !== undefined) {
    if (!Array.isArray(args.include)) {
      throw new Error("Parameter 'include' must be an array of 'children', 'annotations', 'path', 'companion'");
    }
    for (const raw of args.include) {
      const v = String(raw).toLowerCase();
      if (!["children", "annotations", "path", "companion"].includes(v)) {
        throw new Error(`Invalid include '${raw}'; expected children|annotations|path|companion`);
      }
      if (!include.includes(v)) include.push(v);
    }
  }

  const query = { library: args.library };
  const [item, annotationsRes, pathRes, companionRes] = await Promise.all([
    api(`/item/${encKey}`, { query }),
    include.includes("annotations") ? api(`/item/${encKey}/annotations`, { query }) : null,
    include.includes("path") ? api(`/item/${encKey}/path`, { query }) : null,
    include.includes("companion") ? api(`/item/${encKey}/companion`, { query }) : null,
  ]);

  if (include.includes("children") && item.children === undefined) {
    item.children = await api(`/item/${encKey}/children`, { query });
  }
  if (annotationsRes) {
    item.annotations = annotationsRes.annotations ?? annotationsRes;
  }
  if (pathRes) {
    item.attachmentPath = pathRes;
  }
  if (companionRes) {
    item.companion = companionRes;
  }
  return item;
}

async function handleAddItem(args) {
  const itemType = pick(args, "item_type", "itemType");
  const created = await api("/item", {
    method: "POST",
    body: {
      path: args.path,
      title: args.title,
      itemType,
      fields: args.fields,
      creators: args.creators,
      collections: args.collections,
      includeAncestors: pick(args, "include_ancestors", "includeAncestors"),
      tags: args.tags,
      mode: args.mode,
      parentKey: pick(args, "parent_key", "parentKey"),
      attachmentTitle: pick(args, "attachment_title", "attachmentTitle"),
      library: args.library,
      recognize: args.recognize,
    },
  });
  if (hasText(args.note) && String(itemType || "") !== "note" && created?.itemKey) {
    created.note = await api("/note", {
      method: "POST",
      body: { itemKey: created.itemKey, html: String(args.note), library: args.library },
    });
  }
  return created;
}

async function handleUpdateItem(args) {
  const key = reqKey(args, "item_key", "itemKey");
  const encKey = encodeURIComponent(key);

  if (args.add_tags !== undefined && !Array.isArray(args.add_tags)) {
    throw new Error("'add_tags' must be an array of strings");
  }
  if (args.remove_tags !== undefined && !Array.isArray(args.remove_tags)) {
    throw new Error("'remove_tags' must be an array of strings");
  }
  const addTags = [...new Set((args.add_tags || []).map((t) => String(t).trim()).filter(Boolean))];
  const removeTags = [...new Set((args.remove_tags || []).map((t) => String(t).trim()).filter(Boolean))];
  if (args.tags !== undefined && (addTags.length > 0 || removeTags.length > 0)) {
    throw new Error("Cannot combine full-replace 'tags' with incremental 'add_tags'/'remove_tags'");
  }

  const colsModeRaw = pick(args, "collections_mode", "collectionsMode");
  let colsMode = "replace";
  if (colsModeRaw !== undefined) {
    if (args.collections === undefined) {
      throw new Error("'collections_mode' requires 'collections'");
    }
    colsMode = String(colsModeRaw).toLowerCase();
    if (!["replace", "add", "remove"].includes(colsMode)) {
      throw new Error(`Invalid collections_mode '${colsModeRaw}'; expected replace|add|remove`);
    }
  }

  if (args.attach_file !== undefined) {
    if (!args.attach_file || typeof args.attach_file !== "object" || !hasText(args.attach_file.path)) {
      throw new Error("'attach_file' must be an object with a non-empty 'path'");
    }
  }

  const itemType = pick(args, "item_type", "itemType");
  const includeAncestors = pick(args, "include_ancestors", "includeAncestors");
  const hasCoreUpdate = [args.title, itemType, args.fields, args.creators, args.tags, args.note, args.deleted, args.version].some(
    (v) => v !== undefined
  );
  const foldCollections = args.collections !== undefined && hasCoreUpdate && colsMode === "replace";

  const results = {};
  let callCount = 0;
  let lastSingle = null;

  if (hasCoreUpdate) {
    const res = await api(`/item/${encKey}/update`, {
      method: "POST",
      body: {
        title: args.title,
        itemType,
        fields: args.fields,
        creators: args.creators,
        tags: args.tags,
        ...(foldCollections ? { collections: args.collections, includeAncestors } : {}),
        note: args.note,
        deleted: args.deleted,
        version: args.version,
        library: args.library,
      },
    });
    results.updated = res;
    lastSingle = res;
    callCount++;
  }

  if (args.collections !== undefined && !foldCollections) {
    const res = await api(`/item/${encKey}/collections`, {
      method: "POST",
      body: {
        collections: args.collections,
        mode: colsMode,
        includeAncestors,
        library: args.library,
      },
    });
    results.collections = res;
    lastSingle = res;
    callCount++;
  }

  if (addTags.length > 0 || removeTags.length > 0) {
    const tagResults = [];
    for (const tag of addTags) {
      const res = await api("/tag", {
        method: "POST",
        body: { itemKey: key, tag, action: "add", library: args.library },
      });
      tagResults.push(res);
      lastSingle = res;
      callCount++;
    }
    for (const tag of removeTags) {
      const res = await api("/tag", {
        method: "POST",
        body: { itemKey: key, tag, action: "remove", library: args.library },
      });
      tagResults.push(res);
      lastSingle = res;
      callCount++;
    }
    results.tags = tagResults;
  }

  if (args.add_note !== undefined) {
    const res = await api("/note", {
      method: "POST",
      body: { itemKey: key, html: args.add_note, library: args.library },
    });
    results.note = res;
    lastSingle = res;
    callCount++;
  }

  if (args.attach_file !== undefined) {
    const res = await api(`/item/${encKey}/attach`, {
      method: "POST",
      body: {
        path: args.attach_file.path,
        mode: args.attach_file.mode,
        title: args.attach_file.title,
        recognize: args.attach_file.recognize,
        library: args.library,
      },
    });
    results.attachment = res;
    lastSingle = res;
    callCount++;
  }

  if (args.fulltext !== undefined) {
    const res = await api(`/item/${encKey}/fulltext/set`, {
      method: "POST",
      body: { content: args.fulltext, library: args.library },
    });
    results.fulltext = res;
    lastSingle = res;
    callCount++;
  }

  if (callCount === 0) {
    throw new Error("No update fields provided");
  }
  return callCount === 1 ? lastSingle : { key, ...results };
}

async function handleManageCollection(args) {
  const action = String(args.action || "").toLowerCase();
  const parent = pick(args, "parent", "parent_key", "parentKey");
  if (action === "create") {
    return api("/collection", {
      method: "POST",
      body: { name: reqNonEmpty(args.name, "name"), parent, library: args.library },
    });
  }
  if (action === "update") {
    const key = reqKey(args, "collection_key", "collectionKey");
    return api(`/collection/${encodeURIComponent(key)}/update`, {
      method: "POST",
      body: { name: args.name, parent, deleted: args.deleted, library: args.library },
    });
  }
  throw new Error(`Invalid action '${args.action}'; expected create|update`);
}

async function handleSavedSearch(args) {
  const action = String(args.action || "").toLowerCase();
  if (action === "create") {
    return api("/searches", {
      method: "POST",
      body: { name: reqNonEmpty(args.name, "name"), conditions: args.conditions, library: args.library },
    });
  }
  if (action === "update") {
    const key = reqKey(args, "search_key", "searchKey");
    return api(`/search/${encodeURIComponent(key)}/update`, {
      method: "POST",
      body: { name: args.name, conditions: args.conditions, library: args.library },
    });
  }
  throw new Error(`Invalid action '${args.action}'; expected create|update`);
}

async function handleDelete(args) {
  const target = String(args.target || "").toLowerCase();
  switch (target) {
    case "item":
      return api(`/item/${encodeURIComponent(reqKey(args, "item_key", "itemKey"))}/delete`, {
        method: "POST",
        body: { permanent: args.permanent, library: args.library },
      });
    case "collection":
      return api(`/collection/${encodeURIComponent(reqKey(args, "collection_key", "collectionKey"))}/delete`, {
        method: "POST",
        body: { permanent: args.permanent, library: args.library },
      });
    case "tags":
      if (!Array.isArray(args.tags) || args.tags.length === 0) {
        throw new Error("Missing required parameter 'tags' (non-empty array) for target='tags'");
      }
      return api("/tags/delete", { method: "POST", body: { tags: args.tags, library: args.library } });
    case "saved_search":
      return api(`/search/${encodeURIComponent(reqKey(args, "search_key", "searchKey"))}/delete`, {
        method: "POST",
        body: { library: args.library },
      });
    default:
      throw new Error(`Invalid target '${args.target}'; expected item|collection|tags|saved_search`);
  }
}

const LEGACY_TOOL_HINTS = {
  zotero_ping: "zotero_info({ action: 'ping' })",
  zotero_libraries: "zotero_info({ action: 'libraries' })",
  zotero_get_schema: "zotero_info({ action: 'schema', item_type })",
  zotero_versions: "zotero_info({ action: 'versions', type, since })",
  zotero_get_tags: "zotero_info({ action: 'tags', query })",
  zotero_get_searches: "zotero_info({ action: 'searches' })",
  zotero_search_collections: "zotero_collections({ query })",
  zotero_recent: "zotero_search({ scope: 'recent' })",
  zotero_get_collection_items: "zotero_search({ scope: 'collection', collection })",
  zotero_get_trash: "zotero_search({ scope: 'trash' })",
  zotero_run_search: "zotero_search({ scope: 'saved_search', saved_search })",
  zotero_get_children: "zotero_get_item({ key, include: ['children'] })",
  zotero_get_annotations: "zotero_get_item({ key, include: ['annotations'] })",
  zotero_get_attachment_path: "zotero_get_item({ key, include: ['path'] })",
  zotero_set_item_collections: "zotero_update_item({ key, collections, collections_mode })",
  zotero_add_tag: "zotero_update_item({ key, add_tags/remove_tags })",
  zotero_add_note: "zotero_update_item({ key, add_note })",
  zotero_attach_file: "zotero_update_item({ key, attach_file: { path } })",
  zotero_set_fulltext: "zotero_update_item({ key, fulltext })",
  zotero_create_collection: "zotero_manage_collection({ action: 'create', name, parent })",
  zotero_update_collection: "zotero_manage_collection({ action: 'update', key, name, parent, deleted })",
  zotero_create_search: "zotero_saved_search({ action: 'create', name, conditions })",
  zotero_update_search: "zotero_saved_search({ action: 'update', key, name, conditions })",
  zotero_delete_item: "zotero_delete({ target: 'item', key, permanent })",
  zotero_delete_collection: "zotero_delete({ target: 'collection', key, permanent })",
  zotero_delete_tags: "zotero_delete({ target: 'tags', tags })",
  zotero_delete_search: "zotero_delete({ target: 'saved_search', key })",
  zotero_search_items: "zotero_search({ query })",
  zotero_manage_note: "zotero_update_item({ key, add_note })",
  zotero_get_notes: "zotero_get_item({ key, include: ['children'] })",
  zotero_get_item_metadata: "zotero_get_item({ key })",
  zotero_get_item_fulltext: "zotero_get_fulltext({ key })",
  zotero_export_bibliography: "zotero_cite({ key, format, style })",
};

async function callTool(name, args) {
  args = args || {};
  switch (name) {
    case "zotero_info":
      return handleInfo(args);
    case "zotero_collections":
      return handleCollections(args);
    case "zotero_search":
      return handleSearch(args);
    case "zotero_get_item":
      return handleGetItem(args);
    case "zotero_get_fulltext":
      return api(`/item/${encodeURIComponent(reqKey(args, "item_key", "itemKey"))}/fulltext`, {
        query: {
          library: args.library,
          offset: args.offset,
          maxChars: pick(args, "max_chars", "maxChars"),
          ocr: args.ocr,
          source: args.source,
        },
      });
    case "zotero_cite":
      return api(`/item/${encodeURIComponent(reqKey(args, "item_key", "itemKey"))}/cite`, {
        query: { library: args.library, format: args.format, style: args.style },
      });
    case "zotero_add_item":
      return handleAddItem(args);
    case "zotero_update_item":
      return handleUpdateItem(args);
    case "zotero_manage_collection":
      return handleManageCollection(args);
    case "zotero_saved_search":
      return handleSavedSearch(args);
    case "zotero_delete":
      return handleDelete(args);
    default: {
      const hint = LEGACY_TOOL_HINTS[name];
      throw new Error(hint ? `Unknown tool: ${name}. In v0.99.0 use ${hint}.` : `Unknown tool: ${name}`);
    }
  }
}

// Compact JSON: responses are fed straight into a model context, so indentation is pure cost.
function textContent(obj) {
  return { content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj) }] };
}
function errorContent(e) {
  return {
    content: [{ type: "text", text: `Error${e.apiStatus ? ` (HTTP ${e.apiStatus}, ${e.apiError})` : ""}: ${e.message}` }],
    isError: true,
  };
}

function writeRaw(json) {
  process.stdout.write(json + "\n");
}
function respond(id, result) {
  writeRaw(`{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":${JSON.stringify(result)}}`);
}
function respondError(id, code, message) {
  writeRaw(`{"jsonrpc":"2.0","id":${JSON.stringify(id)},"error":${JSON.stringify({ code, message })}}`);
}

// One-shot connectivity check used by the settings pane's "连接测试" button:
// verifies node + bridge file + the plugin's HTTP surface in one process.
if (process.argv.slice(2).includes("--selftest")) {
  const t0 = Date.now();
  const out = {
    ok: false,
    version: VERSION,
    tools: TOOLS.length,
    toolSet: TOOL_SET,
    url: BASE_URL,
    httpMs: 0,
    totalMs: 0,
    error: null,
  };
  try {
    const ping = await api("/ping");
    out.httpMs = Date.now() - t0;
    out.ok = !!(ping && ping.plugin === "zotero-agent-mcp");
    out.enabled = ping ? ping.enabled : null;
    out.scopes = ping ? ping.scopes : null;
    out.pluginVersion = ping ? ping.version : null;
    if (!out.ok) out.error = "unexpected /ping payload";
  } catch (e) {
    out.error = String((e && e.message) || e);
  }
  out.totalMs = Date.now() - t0;
  process.stdout.write(JSON.stringify(out) + "\n");
  process.exit(out.ok ? 0 : 1);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on("line", async (line) => {
  const s = line.trim();
  if (!s) return;
  let msg;
  try {
    msg = JSON.parse(s);
  } catch (e) {
    log(`unparseable message: ${s.slice(0, 200)}`);
    return;
  }
  const { id, method, params } = msg;
  if (id === undefined || id === null) {
    // notification — nothing to answer
    return;
  }
  try {
    switch (method) {
      case "initialize":
        respond(id, {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "zotero-agent-mcp", version: VERSION },
        });
        break;
      case "ping":
        respond(id, {});
        break;
      case "tools/list":
        writeRaw(`{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":${TOOLS_RESULT_JSON}}`);
        break;
      case "prompts/list":
        respond(id, { prompts: [] });
        break;
      case "resources/list":
        respond(id, { resources: [] });
        break;
      case "tools/call": {
        const toolName = params?.name;
        try {
          const result = await callTool(toolName, params?.arguments);
          respond(id, textContent(result));
        } catch (e) {
          log(`tool ${toolName} failed: ${e.message}`);
          respond(id, errorContent(e));
        }
        break;
      }
      default:
        respondError(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    log(`handler error: ${e.stack || e}`);
    respondError(id, -32603, String(e.message || e));
  }
});

rl.on("close", () => process.exit(0));
log(`bridge ready — ${BASE_URL} (${TOOLS.length} tools, set=${TOOL_SET})`);
