/* Zotero-Agent-Zotero — Unified Zotero 7–11 Bootstrap
 * Loads both subsystems in a single XPI (id: zotero-agent-mcp@yjy.dev):
 *   1. Zotero-Agent (AgentMCP): local HTTP API + zero-dependency MCP bridge
 *   2. Agent-Zotero (AgentZotero): PDF→Markdown bilingual reader + CLI companion
 *
 * Verified against Zotero 11.0 / Firefox 153 ESR sandbox globals:
 * - Uses loadSubScriptWithOptions(..., { allowUnsafeURL: true, ignoreCache: true })
 * - Guards bare Components / Cu / AbortController / console globals
 * - Registers Zotero-Agent preference pane before Agent-Zotero
 */

var AgentMCP = null;
var AgentZotero = null;
var chromeHandle = null;
var azStartedByUs = false;
var azRootURI = "";

const MCP_FILES = [
  "zotero-agent-mcp.js",
  "bridge-source.js",
  "skill-source.js",
  "clients-source.js",
];

const AZ_CORE_FILES = [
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

function createAbortControllerPolyfill() {
  return class ZoteroAgentAbortController {
    constructor() {
      const listeners = [];
      this.signal = {
        aborted: false,
        addEventListener(type, fn) {
          if (type === "abort" && typeof fn === "function") listeners.push(fn);
        },
        removeEventListener(type, fn) {
          const idx = listeners.indexOf(fn);
          if (idx !== -1) listeners.splice(idx, 1);
        },
      };
      this.abort = () => {
        if (this.signal.aborted) return;
        this.signal.aborted = true;
        for (const fn of listeners.slice()) {
          try {
            fn();
          } catch (e) {}
        }
        listeners.length = 0;
      };
    }
  };
}

function getSafeConsole() {
  if (typeof console !== "undefined" && console) return console;
  return {
    log: (...args) => {
      try {
        Zotero.debug("[ZoteroAgentZotero] " + args.map(String).join(" "));
      } catch (e) {}
    },
    warn: (...args) => {
      try {
        Zotero.warn("[ZoteroAgentZotero] " + args.map(String).join(" "));
      } catch (e) {}
    },
    error: (...args) => {
      try {
        Zotero.logError(
          args[0] instanceof Error
            ? args[0]
            : new Error("[ZoteroAgentZotero] " + args.map(String).join(" "))
        );
      } catch (e) {}
    },
  };
}

function loadScript(url, target) {
  if (typeof Services.scriptloader.loadSubScriptWithOptions === "function") {
    try {
      Services.scriptloader.loadSubScriptWithOptions(url, {
        target,
        allowUnsafeURL: true,
        ignoreCache: true,
      });
      return;
    } catch (e) {
      // Fallback below for older Zotero builds
    }
  }
  Services.scriptloader.loadSubScript(url, target);
}

function registerChromeURI(rootURI) {
  try {
    const comp = typeof Components !== "undefined" ? Components : null;
    if (!comp || !comp.classes || !comp.interfaces) return;
    const aomStartup = comp.classes[
      "@mozilla.org/addons/addon-manager-startup;1"
    ].getService(comp.interfaces.amIAddonManagerStartup);
    const manifestURI = Services.io.newURI(rootURI + "manifest.json");
    chromeHandle = aomStartup.registerChrome(manifestURI, [
      ["content", "agent-zotero", "agent-zotero/content/"],
      ["content", "agent-zotero-prefs", "agent-zotero/prefs/"],
      ["content", "agent-zotero-icons", "agent-zotero/icons/"],
    ]);
  } catch (e) {
    try {
      Zotero.logError(e);
    } catch (_) {}
    chromeHandle = null;
  }
}

async function startup({ id, version, resourceURI, rootURI }, reason) {
  await Zotero.initializationPromise;

  if (!rootURI && resourceURI) {
    rootURI = resourceURI.spec;
  }
  if (rootURI && !rootURI.endsWith("/")) {
    rootURI += "/";
  }

  const comp = typeof Components !== "undefined" ? Components : null;
  const mainWin = (() => {
    try {
      return Zotero.getMainWindow ? Zotero.getMainWindow() : null;
    } catch (e) {
      return null;
    }
  })();

  // 1. Start Zotero-Agent (AgentMCP) first so its preference pane registers first
  const mcpCtx = {
    Zotero,
    Services,
    Components: comp,
    IOUtils: typeof IOUtils !== "undefined" ? IOUtils : null,
    PathUtils: typeof PathUtils !== "undefined" ? PathUtils : null,
    rootURI,
    id,
    version,
  };
  mcpCtx._globalThis = mcpCtx;

  for (const file of MCP_FILES) {
    loadScript(rootURI + file, mcpCtx);
  }

  AgentMCP = mcpCtx.AgentMCP;
  await AgentMCP.startup({
    id,
    version,
    rootURI,
    bridgeSource: mcpCtx.BRIDGE_SRC,
    skillSource: mcpCtx.SKILL_SRC,
    clientsSource: mcpCtx.CLIENTS_SRC,
  });

  // 2. Start Agent-Zotero (unless an external standalone Agent-Zotero already registered)
  if (Zotero.AgentZotero) {
    try {
      Zotero.debug("[ZoteroAgentZotero] External Zotero.AgentZotero detected; skipping embedded Agent-Zotero startup.");
    } catch (e) {}
    return;
  }

  azRootURI = rootURI + "agent-zotero/";
  registerChromeURI(rootURI);

  const AbortCtor =
    (typeof AbortController !== "undefined" && AbortController) ||
    (mainWin && mainWin.AbortController) ||
    createAbortControllerPolyfill();

  const azCtx = {
    Zotero,
    Services,
    Components: comp,
    Cc: comp ? comp.classes : typeof Cc !== "undefined" ? Cc : null,
    Ci: comp ? comp.interfaces : typeof Ci !== "undefined" ? Ci : null,
    Cu: comp ? comp.utils : typeof Cu !== "undefined" ? Cu : null,
    ChromeUtils: typeof ChromeUtils !== "undefined" ? ChromeUtils : null,
    IOUtils: typeof IOUtils !== "undefined" ? IOUtils : null,
    PathUtils: typeof PathUtils !== "undefined" ? PathUtils : null,
    URL: typeof URL !== "undefined" ? URL : mainWin ? mainWin.URL : null,
    TextDecoder:
      typeof TextDecoder !== "undefined"
        ? TextDecoder
        : mainWin
          ? mainWin.TextDecoder
          : null,
    TextEncoder:
      typeof TextEncoder !== "undefined"
        ? TextEncoder
        : mainWin
          ? mainWin.TextEncoder
          : null,
    AbortController: AbortCtor,
    setTimeout:
      typeof setTimeout !== "undefined"
        ? setTimeout
        : mainWin
          ? mainWin.setTimeout.bind(mainWin)
          : null,
    clearTimeout:
      typeof clearTimeout !== "undefined"
        ? clearTimeout
        : mainWin
          ? mainWin.clearTimeout.bind(mainWin)
          : null,
    fetch:
      typeof fetch !== "undefined"
        ? fetch
        : mainWin
          ? mainWin.fetch.bind(mainWin)
          : null,
    console: getSafeConsole(),
    rootURI: azRootURI,
    id,
    version,
    chromeReady: Boolean(chromeHandle),
  };
  azCtx._globalThis = azCtx;

  for (const file of AZ_CORE_FILES) {
    loadScript(azRootURI + file, azCtx);
  }

  AgentZotero = azCtx.AgentZotero;
  Zotero.AgentZotero = AgentZotero;
  azStartedByUs = true;

  await AgentZotero.startup({
    id,
    version,
    rootURI: azRootURI,
    chromeReady: Boolean(chromeHandle),
  });
}

function onMainWindowLoad({ window }) {
  try {
    if (azStartedByUs && AgentZotero && typeof AgentZotero.onMainWindowLoad === "function") {
      AgentZotero.onMainWindowLoad(window);
    }
  } catch (e) {
    try {
      Zotero.logError(e);
    } catch (_) {}
  }
}

function onMainWindowUnload({ window }) {
  try {
    if (azStartedByUs && AgentZotero && typeof AgentZotero.onMainWindowUnload === "function") {
      AgentZotero.onMainWindowUnload(window);
    }
  } catch (e) {
    try {
      Zotero.logError(e);
    } catch (_) {}
  }
}

function onLibraryViewLoad({ window, libraryView }) {
  try {
    if (azStartedByUs && AgentZotero && typeof AgentZotero.onLibraryViewLoad === "function") {
      AgentZotero.onLibraryViewLoad(window, libraryView);
    }
  } catch (e) {
    try {
      Zotero.logError(e);
    } catch (_) {}
  }
}

function onLibraryViewUnload({ window, libraryView }) {
  try {
    if (azStartedByUs && AgentZotero && typeof AgentZotero.onLibraryViewUnload === "function") {
      AgentZotero.onLibraryViewUnload(window, libraryView);
    }
  } catch (e) {
    try {
      Zotero.logError(e);
    } catch (_) {}
  }
}

function shutdown({ id, version, resourceURI, rootURI }, reason) {
  if (typeof APP_SHUTDOWN !== "undefined" && reason === APP_SHUTDOWN) {
    return;
  }

  const comp = typeof Components !== "undefined" ? Components : null;
  if (typeof Zotero === "undefined" && comp && comp.classes && comp.interfaces) {
    Zotero = comp.classes["@zotero.org/Zotero;1"].getService(
      comp.interfaces.nsISupports
    ).wrappedJSObject;
  }

  if (!rootURI && resourceURI) {
    rootURI = resourceURI.spec;
  }
  if (rootURI && !rootURI.endsWith("/")) {
    rootURI += "/";
  }

  if (azStartedByUs) {
    try {
      if (AgentZotero) {
        AgentZotero.shutdown();
      }
    } catch (e) {
      try {
        Zotero.logError(e);
      } catch (_) {}
    }

    if (typeof Zotero !== "undefined" && Zotero.AgentZotero === AgentZotero) {
      delete Zotero.AgentZotero;
    }
    AgentZotero = null;
    azStartedByUs = false;
  }

  try {
    if (AgentMCP) {
      AgentMCP.shutdown();
    }
  } catch (e) {
    try {
      Zotero.logError(e);
    } catch (_) {}
  }
  if (typeof Zotero !== "undefined" && Zotero.AgentMCP === AgentMCP) {
    delete Zotero.AgentMCP;
  }
  AgentMCP = null;

  if (chromeHandle) {
    try {
      chromeHandle.destruct();
    } catch (e) {
      try {
        Zotero.logError(e);
      } catch (_) {}
    }
    chromeHandle = null;
  }

  const unloadFn =
    comp && comp.utils && typeof comp.utils.unload === "function"
      ? (u) => comp.utils.unload(u)
      : typeof Cu !== "undefined" && typeof Cu.unload === "function"
        ? (u) => Cu.unload(u)
        : null;

  if (unloadFn) {
    const azBase = azRootURI || (rootURI ? rootURI + "agent-zotero/" : "");
    if (azBase) {
      for (const file of AZ_CORE_FILES) {
        try {
          unloadFn(azBase + file);
        } catch (e) {}
      }
    }
    if (rootURI) {
      for (const file of MCP_FILES) {
        try {
          unloadFn(rootURI + file);
        } catch (e) {}
      }
    }
  }

  try {
    if (comp && comp.classes && comp.interfaces) {
      comp.classes["@mozilla.org/intl/stringbundle;1"]
        .getService(comp.interfaces.nsIStringBundleService)
        .flushBundles();
    }
  } catch (e) {}
}

function install(data, reason) {}
function uninstall(data, reason) {}
