/* Zotero-Agent-MCP — bootstrap
 * Pattern follows the Zotero 7–11 bootstrap convention (compatible with
 * Zotero 11 / Firefox 153 scriptloader allowUnsafeURL requirements).
 */

var AgentMCP = null;

function loadScript(url, target) {
  if (typeof Services.scriptloader.loadSubScriptWithOptions === "function") {
    try {
      Services.scriptloader.loadSubScriptWithOptions(url, { target, allowUnsafeURL: true });
      return;
    } catch (e) {}
  }
  Services.scriptloader.loadSubScript(url, target);
}

async function startup({ id, version, resourceURI, rootURI }, reason) {
  await Zotero.initializationPromise;

  // String 'rootURI' introduced in Zotero 7
  if (!rootURI) {
    rootURI = resourceURI.spec;
  }

  var ctx = {
    Zotero,
    rootURI,
    id,
    version,
  };
  ctx._globalThis = ctx;

  // Core module (endpoints, auth, scopes, audit). Assigns ctx.AgentMCP.
  loadScript(rootURI + "zotero-agent-mcp.js", ctx);
  // Bridge source, agent skill and client registry as JS string constants
  // (jar:-safe, no fetch needed, no I/O before the endpoints go live).
  loadScript(rootURI + "bridge-source.js", ctx);
  loadScript(rootURI + "skill-source.js", ctx);
  loadScript(rootURI + "clients-source.js", ctx);

  AgentMCP = ctx.AgentMCP;
  await AgentMCP.startup({
    id,
    version,
    rootURI,
    bridgeSource: ctx.BRIDGE_SRC,
    skillSource: ctx.SKILL_SRC,
    clientsSource: ctx.CLIENTS_SRC,
  });
}

function shutdown({ id, version, resourceURI, rootURI }, reason) {
  if (reason === APP_SHUTDOWN) {
    return;
  }

  if (typeof Zotero === "undefined") {
    Zotero = Components.classes["@zotero.org/Zotero;1"].getService(
      Components.interfaces.nsISupports,
    ).wrappedJSObject;
  }

  try {
    if (AgentMCP) {
      AgentMCP.shutdown();
    }
  } catch (e) {
    Zotero.logError(e);
  }
  AgentMCP = null;

  for (const file of ["zotero-agent-mcp.js", "bridge-source.js", "skill-source.js", "clients-source.js"]) {
    try {
      Cu.unload(rootURI + file);
    } catch (e) {}
  }

  Components.classes["@mozilla.org/intl/stringbundle;1"]
    .getService(Components.interfaces.nsIStringBundleService)
    .flushBundles();
}

function install(data, reason) {}
function uninstall(data, reason) {}
