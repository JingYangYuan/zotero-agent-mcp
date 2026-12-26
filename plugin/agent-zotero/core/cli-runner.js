/* CLI Companion Reader — Native Subprocess CLI Runner
 * Uses Gecko's resource://gre/modules/Subprocess.sys.mjs to stream stdout/stderr
 * from local signed-in CLI tools (claude / codex / agy / custom) with zero
 * external daemon server and no API key required.
 */

(function (global) {
  "use strict";

  const constants =
    global.CLICompanionConstants ||
    (typeof require !== "undefined" ? require("./constants.js") : {});

  const { EXTRA_PATHS = [] } = constants;

  let _Subprocess = null;
  function getSubprocess() {
    if (_Subprocess) return _Subprocess;
    if (global.ChromeUtils && typeof global.ChromeUtils.importESModule === "function") {
      _Subprocess = global.ChromeUtils.importESModule(
        "resource://gre/modules/Subprocess.sys.mjs",
      ).Subprocess;
      return _Subprocess;
    }
    throw new Error("Subprocess.sys.mjs is unavailable in this environment.");
  }

  function getEnvService() {
    try {
      return global.Cc["@mozilla.org/process/environment;1"].getService(
        global.Ci.nsIEnvironment,
      );
    } catch (e) {
      return null;
    }
  }

  function isWindows() {
    try {
      if (global.Zotero && typeof global.Zotero.isWin === "boolean") return global.Zotero.isWin;
    } catch (e) {}
    try {
      if (typeof process !== "undefined" && process && process.platform) {
        return process.platform === "win32";
      }
    } catch (e) {}
    try {
      const env = getEnvService();
      if (env && /^win/i.test(env.get("OS") || "")) return true;
      if (env && env.get("USERPROFILE") && /^[A-Za-z]:[\\/]/.test(env.get("USERPROFILE"))) return true;
    } catch (e) {}
    return false;
  }

  function pathDelimiter() {
    return isWindows() ? ";" : ":";
  }

  function normalizeWinPath(p) {
    const s = String(p || "").trim();
    if (!s) return "";
    const out = s.replace(/\//g, "\\");
    if (/^[A-Za-z]:\\+$/.test(out)) return out.slice(0, 2) + "\\";
    return out.replace(/\\+$/, "");
  }

  function joinFsPath(base, seg) {
    const win = isWindows();
    const b = win ? normalizeWinPath(base) : String(base || "").replace(/\/+$/, "");
    const s = win ? String(seg || "").replace(/\//g, "\\").replace(/^\\+/, "") : String(seg || "").replace(/^\/+/, "");
    if (!b) return s;
    if (!s) return b;
    const sep = win ? "\\" : "/";
    return (b.endsWith(sep) ? b : b + sep) + s;
  }

  function getEnvVar(name) {
    try {
      const env = getEnvService();
      if (env) {
        const v = env.get(name);
        if (v) return v;
      }
    } catch (e) {}
    try {
      if (typeof process !== "undefined" && process && process.env && process.env[name]) {
        return process.env[name];
      }
    } catch (e) {}
    return "";
  }

  function getHomeDir() {
    const home = getEnvVar("HOME") || getEnvVar("USERPROFILE");
    if (home) return isWindows() ? normalizeWinPath(home) : home;
    try {
      return global.PathUtils.profileDir
        ? global.PathUtils.parent(global.PathUtils.parent(global.PathUtils.parent(global.PathUtils.profileDir)))
        : "";
    } catch (e) {}
    return "";
  }

  function getSearchPaths() {
    const win = isWindows();
    const delim = pathDelimiter();
    const dirs = [];
    const seen = new Set();
    const add = (d) => {
      if (!d) return;
      const clean = win ? normalizeWinPath(d) : String(d).trim().replace(/\/+$/, "");
      if (!clean) return;
      const key = win ? clean.toLowerCase() : clean;
      if (!seen.has(key)) {
        seen.add(key);
        dirs.push(clean);
      }
    };

    const curPath = getEnvVar("PATH") || getEnvVar("Path");
    if (curPath) {
      for (const p of curPath.split(delim)) add(p);
    }

    const home = getHomeDir();
    if (win) {
      const appData = getEnvVar("APPDATA") || (home ? `${home}\\AppData\\Roaming` : "");
      const localAppData = getEnvVar("LOCALAPPDATA") || (home ? `${home}\\AppData\\Local` : "");
      const progFiles = getEnvVar("ProgramFiles") || getEnvVar("PROGRAMFILES") || "C:\\Program Files";
      const progFilesX86 = getEnvVar("ProgramFiles(x86)") || getEnvVar("PROGRAMFILES(X86)") || "";
      if (appData) {
        add(`${appData}\\npm`);
        add(`${appData}\\Antigravity\\bin`);
      }
      if (localAppData) {
        add(`${localAppData}\\agy\\bin`);
        add(`${localAppData}\\pnpm\\bin`);
        add(`${localAppData}\\pnpm`);
        add(`${localAppData}\\Programs\\DeepSeek Harness\\resources\\runtime\\cli\\bin`);
        add(`${localAppData}\\Programs\\Microsoft VS Code\\bin`);
        add(`${localAppData}\\Programs\\cursor\\resources\\app\\bin`);
        add(`${localAppData}\\Programs\\magpie`);
        add(`${localAppData}\\Programs\\orca\\resources\\bin`);
        add(`${localAppData}\\Microsoft\\WindowsApps`);
        add(`${localAppData}\\Volta\\bin`);
      }
      if (home) {
        add(`${home}\\.gemini\\antigravity\\bin`);
        add(`${home}\\.local\\bin`);
        add(`${home}\\.opencode\\bin`);
        add(`${home}\\.grok\\bin`);
        add(`${home}\\.pi\\agent\\bin`);
        add(`${home}\\.kimi\\bin`);
        add(`${home}\\.amp\\bin`);
        add(`${home}\\.bun\\bin`);
        add(`${home}\\.deno\\bin`);
        add(`${home}\\.cargo\\bin`);
        add(`${home}\\.volta\\bin`);
        add(`${home}\\.npm-global\\bin`);
        add(`${home}\\bin`);
      }
      if (progFiles) add(`${progFiles}\\nodejs`);
      if (progFilesX86) add(`${progFilesX86}\\nodejs`);
    } else {
      if (home) {
        add(`${home}/.npm-global/bin`);
        add(`${home}/.local/bin`);
        add(`${home}/.cargo/bin`);
        add(`${home}/.volta/bin`);
        add(`${home}/Library/pnpm`);
        add(`${home}/Library/pnpm/bin`);
        add(`${home}/.opencode/bin`);
        add(`${home}/.kimi/bin`);
        add(`${home}/.amp/bin`);
        add(`${home}/.bun/bin`);
        add(`${home}/.deno/bin`);
        add(`${home}/.nvm/current/bin`);
        add(`${home}/bin`);
      }
      for (const p of EXTRA_PATHS) add(p);
    }
    return dirs;
  }

  function buildEnvironment(prefs = {}) {
    const envSvc = getEnvService();
    const win = isWindows();
    const env = {};
    const keepKeys = [
      "HOME",
      "USER",
      "LOGNAME",
      "SHELL",
      "LANG",
      "LC_ALL",
      "TMPDIR",
      "XDG_CONFIG_HOME",
      "XDG_DATA_HOME",
      "XDG_CACHE_HOME",
      "CODEX_HOME",
      "CLAUDE_CONFIG_DIR",
      "ANTHROPIC_BASE_URL",
      "ANTHROPIC_API_KEY",
      "OPENAI_API_KEY",
      "OPENAI_BASE_URL",
      "GEMINI_API_KEY",
      "NODE_EXTRA_CA_CERTS",
      "SSL_CERT_FILE",
      "NO_COLOR",
      // Windows essentials
      "USERPROFILE",
      "USERNAME",
      "APPDATA",
      "LOCALAPPDATA",
      "PROGRAMDATA",
      "ProgramFiles",
      "ProgramFiles(x86)",
      "PROGRAMFILES",
      "PROGRAMFILES(X86)",
      "HOMEDRIVE",
      "HOMEPATH",
      "SystemRoot",
      "SYSTEMROOT",
      "SystemDrive",
      "WINDIR",
      "ComSpec",
      "COMSPEC",
      "PATHEXT",
      "TEMP",
      "TMP",
      "OS",
      "NUMBER_OF_PROCESSORS",
      "PROCESSOR_ARCHITECTURE",
    ];
    if (envSvc) {
      for (const k of keepKeys) {
        const v = envSvc.get(k);
        if (v) env[k] = v;
      }
    }
    if (win) {
      const home = getHomeDir();
      if (!env.USERPROFILE && home) env.USERPROFILE = home;
      if (!env.HOME && home) env.HOME = home;
      if (!env.SystemRoot && !env.SYSTEMROOT) env.SystemRoot = "C:\\Windows";
      if (!env.ComSpec && !env.COMSPEC) env.ComSpec = "C:\\Windows\\System32\\cmd.exe";
      if (!env.PATHEXT) env.PATHEXT = ".COM;.EXE;.BAT;.CMD";
    }
    env.PATH = getSearchPaths().join(pathDelimiter());
    env.NO_COLOR = "1";
    env.TERM = "dumb";

    if (prefs.proxyUrl && String(prefs.proxyUrl).trim()) {
      const proxy = String(prefs.proxyUrl).trim();
      env.HTTP_PROXY = proxy;
      env.HTTPS_PROXY = proxy;
      env.http_proxy = proxy;
      env.https_proxy = proxy;
      env.ALL_PROXY = proxy;
    } else if (prefs.useProxyFromEnv !== false && envSvc) {
      for (const pk of [
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "http_proxy",
        "https_proxy",
        "ALL_PROXY",
        "all_proxy",
        "NO_PROXY",
        "no_proxy",
      ]) {
        const v = envSvc.get(pk);
        if (v) env[pk] = v;
      }
    }
    return env;
  }

  const nativeTargets = [
    ["@openai/codex-darwin-arm64", "aarch64-apple-darwin", "codex"],
    ["@openai/codex-darwin-x64", "x86_64-apple-darwin", "codex"],
    ["@openai/codex-linux-arm64", "aarch64-unknown-linux-musl", "codex"],
    ["@openai/codex-linux-x64", "x86_64-unknown-linux-musl", "codex"],
    ["@openai/codex-win32-x64", "x86_64-pc-windows-msvc", "codex.exe"],
    ["@openai/codex-win32-arm64", "aarch64-pc-windows-msvc", "codex.exe"],
  ];

  async function resolveNativeCodexBinary(commandPath) {
    const raw = String(commandPath || "").trim();
    if (!raw || !global.IOUtils?.exists) return raw;
    const win = isWindows();
    const norm = win ? normalizeWinPath(raw) : raw;
    // Already pointing directly to a vendor native binary
    if (/[\\/]vendor[\\/][^\\/]+[\\/]bin[\\/]codex(?:\.exe)?$/i.test(norm)) return norm;
    const prefix = norm
      .replace(/[\\/]bin[\\/]codex(?:\.js)?$/i, "")
      .replace(/[\\/]codex(?:\.cmd|\.ps1|\.bat)?$/i, "");
    const bases = [
      joinFsPath(prefix, win ? "lib\\node_modules\\@openai\\codex\\node_modules" : "lib/node_modules/@openai/codex/node_modules"),
      joinFsPath(prefix, win ? "node_modules\\@openai\\codex\\node_modules" : "node_modules/@openai/codex/node_modules"),
      joinFsPath(prefix, "node_modules"),
    ];
    const order = win
      ? nativeTargets.filter((t) => t[0].includes("win32"))
      : nativeTargets.filter((t) => !t[0].includes("win32"));
    for (const base of bases) {
      for (const [pkg, triple, exe] of order) {
        const candidate = joinFsPath(
          base,
          win ? `${pkg.replace(/\//g, "\\")}\\vendor\\${triple}\\bin\\${exe}` : `${pkg}/vendor/${triple}/bin/${exe}`,
        );
        try {
          if (await global.IOUtils.exists(candidate)) return candidate;
        } catch (e) {}
      }
    }
    return raw;
  }

  function isAbsolutePath(raw) {
    return raw.includes("/") || raw.includes("\\") || /^[A-Za-z]:/.test(raw);
  }

  async function resolveExecutable(nameOrPath) {
    const raw = String(nameOrPath || "").trim();
    if (!raw) return null;
    const win = isWindows();

    if (isAbsolutePath(raw)) {
      const normalized = win ? normalizeWinPath(raw) : raw;
      try {
        if (await global.IOUtils.exists(normalized)) return normalized;
      } catch (e) {}
      if (win && !/\.(exe|cmd|bat)$/i.test(normalized)) {
        for (const ext of [".exe", ".cmd", ".bat"]) {
          try {
            if (await global.IOUtils.exists(normalized + ext)) return normalized + ext;
          } catch (e) {}
        }
      }
      return null;
    }

    // On Windows, prefer the standalone user-installed agy binary under %LOCALAPPDATA%\agy\bin
    // over older copies that may appear earlier on PATH (e.g. ~/.gemini/antigravity/bin).
    if (win && /^agy(?:\.exe)?$/i.test(raw)) {
      const localAppData = getEnvVar("LOCALAPPDATA") || (getHomeDir() ? `${getHomeDir()}\\AppData\\Local` : "");
      if (localAppData) {
        const preferred = joinFsPath(localAppData, "agy\\bin\\agy.exe");
        try {
          if (await global.IOUtils.exists(preferred)) return preferred;
        } catch (e) {}
      }
    }

    const dirs = getSearchPaths();
    const candidates = win && !/\.(exe|cmd|bat)$/i.test(raw)
      ? [`${raw}.exe`, `${raw}.cmd`, `${raw}.bat`]
      : [raw];

    for (const dir of dirs) {
      for (const name of candidates) {
        const candidate = joinFsPath(dir, name);
        try {
          if (await global.IOUtils.exists(candidate)) {
            return candidate;
          }
        } catch (e) {}
      }
    }

    // Only allow extensionless fallback on Windows when no .exe/.cmd/.bat was found anywhere
    if (!win) {
      // Fallback to Subprocess.pathSearch
      try {
        const Subprocess = getSubprocess();
        if (typeof Subprocess.pathSearch === "function") {
          return await Subprocess.pathSearch(raw, { PATH: dirs.join(":") });
        }
      } catch (e) {}
    } else {
      try {
        const Subprocess = getSubprocess();
        if (typeof Subprocess.pathSearch === "function") {
          const found = await Subprocess.pathSearch(raw, { PATH: dirs.join(";") });
          if (found && /\.(exe|cmd|bat)$/i.test(found)) return normalizeWinPath(found);
        }
      } catch (e) {}
    }
    return null;
  }

  async function prepareLaunchSpec(commandPath, args = []) {
    const rawCmd = String(commandPath || "").trim();
    const rawArgs = Array.isArray(args) ? args.map(String) : [];
    if (!isWindows() || !rawCmd) {
      return { command: rawCmd, args: rawArgs };
    }
    const cmd = normalizeWinPath(rawCmd);
    if (!/\.(cmd|bat)$/i.test(cmd)) {
      return { command: cmd, args: rawArgs };
    }
    // Parse standard npm .cmd shims to launch native .exe or `node.exe script.js` directly,
    // bypassing cmd.exe quoting/length limits and preventing flash console windows.
    try {
      if (global.IOUtils?.readUTF8 && global.IOUtils?.exists) {
        const dir = cmd.replace(/\\[^\\]+$/, "");
        const text = await global.IOUtils.readUTF8(cmd);
        // Pattern 1: "%dp0%\node_modules\...\bin\tool.exe" %*
        const exeMatch = text.match(/"%dp0%[\\/]([^"]+?\.exe)"\s+%\*/i);
        if (exeMatch) {
          const targetExe = joinFsPath(dir, exeMatch[1]);
          if (await global.IOUtils.exists(targetExe)) {
            return { command: targetExe, args: rawArgs };
          }
        }
        // Pattern 2: "%_prog%" "%dp0%\node_modules\...\script.js" %*
        const jsMatch = text.match(/"%_prog%"\s+"%dp0%[\\/]([^"]+?\.(?:c?m?js))"\s+%\*/i);
        if (jsMatch) {
          const targetJs = joinFsPath(dir, jsMatch[1]);
          if (await global.IOUtils.exists(targetJs)) {
            const localNode = joinFsPath(dir, "node.exe");
            const nodeBin = (await global.IOUtils.exists(localNode))
              ? localNode
              : (await resolveExecutable("node")) || "node.exe";
            return { command: nodeBin, args: [targetJs, ...rawArgs] };
          }
        }
      }
    } catch (e) {}
    const comspec = getEnvVar("ComSpec") || getEnvVar("COMSPEC") || "C:\\Windows\\System32\\cmd.exe";
    return { command: comspec, args: ["/d", "/s", "/c", cmd, ...rawArgs] };
  }

  function splitShellArgs(str) {
    const args = [];
    const s = String(str || "").trim();
    if (!s) return args;
    let cur = "";
    let quote = null;
    let esc = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (esc) {
        cur += ch;
        esc = false;
        continue;
      }
      if (ch === "\\" && quote !== "'") {
        esc = true;
        continue;
      }
      if (quote) {
        if (ch === quote) {
          quote = null;
        } else {
          cur += ch;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (/\s/.test(ch)) {
        if (cur) {
          args.push(cur);
          cur = "";
        }
        continue;
      }
      cur += ch;
    }
    if (cur) args.push(cur);
    return args;
  }

  const READONLY_ZOTERO_MCP_TOOLS = [
    "mcp__zotero-agent__zotero_info",
    "mcp__zotero-agent__zotero_collections",
    "mcp__zotero-agent__zotero_search",
    "mcp__zotero-agent__zotero_get_item",
    "mcp__zotero-agent__zotero_get_fulltext",
    "mcp__zotero-agent__zotero_cite",
  ];

  const CORE_EXTRA_ZOTERO_MCP_TOOLS = [
    "mcp__zotero-agent__zotero_add_item",
    "mcp__zotero-agent__zotero_update_item",
  ];

  const FULL_EXTRA_ZOTERO_MCP_TOOLS = [
    "mcp__zotero-agent__zotero_manage_collection",
    "mcp__zotero-agent__zotero_saved_search",
    "mcp__zotero-agent__zotero_delete",
  ];

  const ZOTERO_WRITE_MCP_TOOLS = [
    ...CORE_EXTRA_ZOTERO_MCP_TOOLS,
    ...FULL_EXTRA_ZOTERO_MCP_TOOLS,
  ];

  function normalizeMcpAccessMode(val) {
    const s = String(val || "").trim().toLowerCase();
    if (s === "core" || s === "full") return s;
    return "readonly";
  }

  function getAllowedZoteroMcpTools(mode) {
    const m = normalizeMcpAccessMode(mode);
    if (m === "full") return [...READONLY_ZOTERO_MCP_TOOLS, ...ZOTERO_WRITE_MCP_TOOLS];
    if (m === "core") return [...READONLY_ZOTERO_MCP_TOOLS, ...CORE_EXTRA_ZOTERO_MCP_TOOLS];
    return [...READONLY_ZOTERO_MCP_TOOLS];
  }

  function getDisallowedZoteroMcpTools(mode) {
    const m = normalizeMcpAccessMode(mode);
    if (m === "full") return [];
    if (m === "core") return [...FULL_EXTRA_ZOTERO_MCP_TOOLS];
    return [...ZOTERO_WRITE_MCP_TOOLS];
  }

  function isAllowedZoteroAcpTool(toolText, mode) {
    const t = String(toolText || "").toLowerCase();
    if (!t.includes("zotero")) return false;
    const m = normalizeMcpAccessMode(mode);
    if (m === "full") return true;
    if (m === "core") return !/(delete|manage_collection|saved_search)/.test(t);
    return !/(delete|update|add|manage|saved_search)/.test(t);
  }

  const BASE_ZCODE_DISALLOWED_TOOLS = [
    "Bash",
    "Edit",
    "Write",
    "EnterPlanMode",
    "ExitPlanMode",
    "AskUserQuestion",
    "Agent",
    "Skill",
    "CreateSession",
    "ForkSession",
    "SendToSession",
    "InterruptSession",
    "RenameSession",
    "TodoWrite",
  ];

  const ZCODE_DISALLOWED_TOOLS = [
    ...BASE_ZCODE_DISALLOWED_TOOLS,
    ...ZOTERO_WRITE_MCP_TOOLS,
  ];

  function getZcodeDisallowedTools(mode) {
    return [...BASE_ZCODE_DISALLOWED_TOOLS, ...getDisallowedZoteroMcpTools(mode)];
  }

  const GROK_DISALLOWED_TOOLS = [
    "Bash",
    "Edit",
    "Write",
    "EnterPlanMode",
    "ExitPlanMode",
    "AskUserQuestion",
  ];

  function getGrokDisallowedTools(mode) {
    return [...GROK_DISALLOWED_TOOLS, ...getDisallowedZoteroMcpTools(mode)];
  }

  const THINKING_LEVELS_BY_BACKEND = {
    claude: ["", "low", "medium", "high", "xhigh", "max"],
    codex: ["", "low", "medium", "high", "xhigh"],
    pi: ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
    omp: ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
    agy: ["", "off", "low", "medium", "high", "xhigh", "max"],
    opencode: ["", "off", "low", "high", "max"],
    dsh: ["", "off", "low", "medium", "high", "xhigh", "max"],
    grok: ["", "off", "low", "medium", "high", "xhigh", "max"],
    hermes: ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
  };

  function getThinkingOptions(backend, modelId = "", modelEfforts = null) {
    if (modelEfforts && typeof modelEfforts === "object" && modelId) {
      const clean = String(modelId).trim();
      const base = clean.replace(/\[[^\]]+\]$/, "");
      const bare = base.includes("/") ? base.split("/").slice(1).join("/") : base;
      const found =
        modelEfforts[clean] ||
        modelEfforts[base] ||
        modelEfforts[bare] ||
        null;
      if (Array.isArray(found) && found.length) {
        const out = [""];
        for (const lv of found) {
          const norm = normalizeEffortLevel(lv);
          if (norm && !out.includes(norm)) out.push(norm);
        }
        if (out.length > 1) return out;
      }
    }
    return THINKING_LEVELS_BY_BACKEND[backend] || [""];
  }

  function normalizeEffortLevel(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s) return "";
    if (s === "none" || s === "off" || s === "disabled") return "off";
    if (["minimal", "low", "medium", "high", "xhigh", "max", "ultra"].includes(s)) return s;
    return "";
  }

  function stripJsoncComments(text) {
    const s = String(text || "");
    let out = "";
    let inStr = false;
    let esc = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      const next = s[i + 1];
      if (inStr) {
        out += ch;
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        out += ch;
        continue;
      }
      if (ch === "/" && next === "/") {
        while (i < s.length && s[i] !== "\n") i++;
        if (i < s.length) out += "\n";
        continue;
      }
      if (ch === "/" && next === "*") {
        i += 2;
        while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++;
        i++;
        continue;
      }
      out += ch;
    }
    // Remove trailing commas before } or ] outside strings
    let cleaned = "";
    inStr = false;
    esc = false;
    for (let i = 0; i < out.length; i++) {
      const ch = out[i];
      if (inStr) {
        cleaned += ch;
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        cleaned += ch;
        continue;
      }
      if (ch === ",") {
        let j = i + 1;
        while (j < out.length && /\s/.test(out[j])) j++;
        if (out[j] === "}" || out[j] === "]") continue;
      }
      cleaned += ch;
    }
    return cleaned;
  }

  async function readJsonFile(fp, allowJsonc = false) {
    if (!fp || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) return null;
    try {
      if (!(await global.IOUtils.exists(fp))) return null;
      const raw = await global.IOUtils.readUTF8(fp);
      return JSON.parse(allowJsonc ? stripJsoncComments(raw) : raw);
    } catch (e) {
      return null;
    }
  }

  function recordModelEfforts(map, key, rawEfforts) {
    if (!map || !key) return;
    const list = [];
    const pushLv = (v) => {
      const norm = normalizeEffortLevel(v);
      if (norm && !list.includes(norm)) list.push(norm);
    };
    if (Array.isArray(rawEfforts)) {
      for (const e of rawEfforts) {
        if (typeof e === "string") pushLv(e);
        else if (e && typeof e === "object" && (e.effort || e.level || e.id || e.name)) {
          pushLv(e.effort || e.level || e.id || e.name);
        }
      }
    } else if (rawEfforts && typeof rawEfforts === "object") {
      for (const k of Object.keys(rawEfforts)) pushLv(k);
    }
    if (list.length) {
      map[key] = list;
      const base = String(key).replace(/\[[^\]]+\]$/, "");
      if (base !== key && !map[base]) map[base] = list;
    }
  }

  async function readMagpieAppliedBinding(backend) {
    try {
      const home = getHomeDir();
      if (!home) return { model: "", thinking: "", source: "" };
      const fp = joinFsPath(home, isWindows() ? ".config\\magpie\\applied.json" : ".config/magpie/applied.json");
      const data = await readJsonFile(fp, false);
      const entry = data && data[backend];
      if (!entry || !entry.fields || typeof entry.fields !== "object") {
        return { model: "", thinking: "", source: "" };
      }
      const model = String(entry.fields.model || "").trim();
      const thinking = normalizeEffortLevel(entry.fields.effort || entry.fields.reasoning_effort || entry.fields.thinking || "");
      return model || thinking ? { model, thinking, source: "magpie/applied.json" } : { model: "", thinking: "", source: "" };
    } catch (e) {
      return { model: "", thinking: "", source: "" };
    }
  }

  const BUILTIN_MODELS_BY_BACKEND = {
    claude: ["sonnet", "opus", "haiku", "claude-sonnet-4-6", "claude-opus-4-6"],
    codex: ["gpt-5", "gpt-5-codex", "o3", "o4-mini"],
  };

  const _cliModelCache = new Map(); // backend -> { ts, models }
  const CLI_MODEL_CACHE_TTL_MS = 30 * 1000;

  async function readClaudeSettingsInfo() {
    const items = [];
    const seen = new Set();
    const seenBase = new Set();
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    const baseOf = (id) => String(id || "").replace(/\[[^\]]+\]$/, "").toLowerCase();
    const push = (id, label = "", skipIfBaseExists = false) => {
      const clean = String(id || "").trim();
      if (!clean || seen.has(clean)) return;
      const base = baseOf(clean);
      if (skipIfBaseExists && seenBase.has(base)) return;
      seen.add(clean);
      seenBase.add(base);
      items.push(label ? { id: clean, label: String(label).trim() } : { id: clean, label: "" });
    };

    try {
      const envSvc = getEnvService();
      const home = getHomeDir();
      const cfgDir = (envSvc && envSvc.get("CLAUDE_CONFIG_DIR")) || (home ? joinFsPath(home, ".claude") : "");
      if (!cfgDir || !global.IOUtils?.readUTF8 || !global.IOUtils?.exists) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }

      // Read settings.json first, then settings.local.json so local overrides win for boundModel/boundThinking
      for (const fname of ["settings.json", "settings.local.json"]) {
        const fp = joinFsPath(cfgDir, fname);
        const data = await readJsonFile(fp, false);
        if (!data || typeof data !== "object") continue;
        if (!source) source = `~/.claude/${fname}`;

        if (data.model && String(data.model).trim()) {
          boundModel = String(data.model).trim();
          source = `~/.claude/${fname}`;
        } else if (data.env && data.env.ANTHROPIC_MODEL && String(data.env.ANTHROPIC_MODEL).trim()) {
          boundModel = String(data.env.ANTHROPIC_MODEL).trim();
          source = `~/.claude/${fname}`;
        } else if (!boundModel && data.env && data.env.ANTHROPIC_DEFAULT_SONNET_MODEL) {
          boundModel = String(data.env.ANTHROPIC_DEFAULT_SONNET_MODEL).trim();
        }

        const effRaw = (data.env && data.env.CLAUDE_CODE_EFFORT_LEVEL) || data.effortLevel || data.thinkingLevel || "";
        const effNorm = normalizeEffortLevel(effRaw);
        if (effNorm) boundThinking = effNorm;

        // 1. Gateway pickers (e.g. Magpie writes modelPicker.options)
        if (data.modelPicker && Array.isArray(data.modelPicker.options)) {
          for (const opt of data.modelPicker.options) {
            if (!opt) continue;
            const id = opt.model || opt.id || opt.value || "";
            const label = opt.label || opt.name || "";
            push(id, label, false);
            if (id && (opt.reasoningEfforts || opt.efforts || opt.supportedEfforts)) {
              recordModelEfforts(modelEfforts, id, opt.reasoningEfforts || opt.efforts || opt.supportedEfforts);
            }
          }
        }
        // 2. Active default model configured in Claude settings
        if (data.model) push(data.model, "", true);
        // 3. Standard availableModels list if present
        if (Array.isArray(data.availableModels)) {
          for (const m of data.availableModels) {
            if (typeof m === "string") push(m, "", true);
            else if (m && (m.model || m.id)) push(m.model || m.id, m.label || m.name || "", true);
          }
        }
        // 4. Extra models declared in CLAUDE_CODE_MODEL_CAPABILITIES (dedupe against [1m] picker entries)
        const caps = data.env && data.env.CLAUDE_CODE_MODEL_CAPABILITIES;
        if (typeof caps === "string" && caps.trim()) {
          for (const entry of caps.split(";")) {
            const id = entry.split("=")[0].trim();
            if (id) push(id, "", true);
          }
        }
        // 5. Env override model vars (including Magpie/gateway routing vars)
        if (data.env && typeof data.env === "object") {
          for (const ek of [
            "ANTHROPIC_MODEL",
            "CLAUDE_CODE_AUTO_MODE_MODEL",
            "CLAUDE_CODE_SUBAGENT_MODEL",
            "ANTHROPIC_REASONING_MODEL",
            "ANTHROPIC_DEFAULT_SONNET_MODEL",
            "ANTHROPIC_DEFAULT_OPUS_MODEL",
            "ANTHROPIC_DEFAULT_HAIKU_MODEL",
            "ANTHROPIC_SMALL_FAST_MODEL",
          ]) {
            if (data.env[ek]) push(data.env[ek], "", true);
          }
        }
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readClaudeSettingsModels() {
    return (await readClaudeSettingsInfo()).items;
  }

  async function readCodexSettingsInfo() {
    const items = [];
    const seen = new Set();
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    const push = (id, label = "") => {
      const clean = String(id || "").trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      items.push({ id: clean, label: String(label || clean).trim() });
    };

    try {
      const envSvc = getEnvService();
      const home = getHomeDir();
      const cfgDir = (envSvc && envSvc.get("CODEX_HOME")) || (home ? joinFsPath(home, ".codex") : "");
      if (!cfgDir || !global.IOUtils?.readUTF8 || !global.IOUtils?.exists) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }

      let configuredModel = "";
      let catalogPath = "";
      const tomlPath = joinFsPath(cfgDir, "config.toml");
      if (await global.IOUtils.exists(tomlPath)) {
        source = "~/.codex/config.toml";
        const toml = await global.IOUtils.readUTF8(tomlPath);
        for (const rawLine of String(toml || "").split(/\r?\n/)) {
          const line = rawLine.trim();
          if (line.startsWith("[")) break; // top-level keys only
          if (!line || line.startsWith("#")) continue;
          const mm = line.match(/^model\s*=\s*"([^"]+)"/) || line.match(/^model\s*=\s*'([^']+)'/);
          if (mm && !configuredModel) configuredModel = mm[1].trim();
          const em =
            line.match(/^(?:model_reasoning_effort|reasoning_effort)\s*=\s*"([^"]+)"/) ||
            line.match(/^(?:model_reasoning_effort|reasoning_effort)\s*=\s*'([^']+)'/);
          if (em && !boundThinking) boundThinking = normalizeEffortLevel(em[1]);
          const cm = line.match(/^model_catalog_json\s*=\s*"([^"]+)"/);
          if (cm && !catalogPath) catalogPath = cm[1].replace(/\\\\/g, "\\").trim();
          const cms = line.match(/^model_catalog_json\s*=\s*'([^']+)'/);
          if (cms && !catalogPath) catalogPath = cms[1].trim();
        }
      }

      boundModel = configuredModel;
      if (configuredModel) push(configuredModel, configuredModel);

      const candidateFiles = [];
      if (catalogPath) candidateFiles.push(isWindows() ? normalizeWinPath(catalogPath) : catalogPath);
      try {
        const catalogsDir = joinFsPath(cfgDir, "model-catalogs");
        if (global.IOUtils.getChildren && (await global.IOUtils.exists(catalogsDir))) {
          const kids = await global.IOUtils.getChildren(catalogsDir);
          for (const k of kids || []) {
            if (/\.json$/i.test(String(k))) candidateFiles.push(String(k));
          }
        }
      } catch (e) {}
      candidateFiles.push(joinFsPath(cfgDir, "models_cache.json"));

      const visited = new Set();
      for (const fp of candidateFiles) {
        if (!fp || visited.has(fp)) continue;
        visited.add(fp);
        const parsed = await readJsonFile(fp, false);
        if (!parsed) continue;
        const list = Array.isArray(parsed?.models) ? parsed.models : Array.isArray(parsed) ? parsed : [];
        let added = 0;
        for (const m of list) {
          if (!m || typeof m !== "object") continue;
          const slug = String(m.slug || m.id || m.model || "").trim();
          if (!slug) continue;
          if (m.visibility === "hide" && slug !== configuredModel) continue;
          const label = String(m.display_name || m.displayName || m.name || slug).trim();
          push(slug, label);
          if (m.supported_reasoning_levels || m.reasoning_efforts || m.reasoningEfforts) {
            recordModelEfforts(modelEfforts, slug, m.supported_reasoning_levels || m.reasoning_efforts || m.reasoningEfforts);
          }
          added++;
        }
        // Prefer explicit catalog file when it yields visible entries
        if (added > 0 && fp === catalogPath) break;
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readCodexSettingsModels() {
    return (await readCodexSettingsInfo()).items;
  }

  async function readZcodeSettingsInfo() {
    const items = [];
    const seen = new Set();
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    const push = (id, label = "") => {
      const clean = String(id || "").trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      items.push({ id: clean, label: String(label || clean).trim() });
    };

    try {
      const home = getHomeDir();
      const cfgDir = home ? joinFsPath(home, isWindows() ? ".zcode\\v2" : ".zcode/v2") : "";
      if (!cfgDir || !global.IOUtils?.readUTF8 || !global.IOUtils?.exists) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }

      const joinPath = (name) => joinFsPath(cfgDir, name);

      // 1. Read defaultModelSelection from provider_config.json first so active model leads
      const pcfg = await readJsonFile(joinPath("provider_config.json"), false);
      if (pcfg && typeof pcfg === "object") {
        const sel = pcfg?.config?.defaultModelSelection || pcfg?.defaultModelSelection;
        if (sel && sel.modelId) {
          boundModel = String(sel.modelId).trim();
          source = "~/.zcode/v2/provider_config.json";
          push(boundModel, boundModel);
          const eff = normalizeEffortLevel(sel.thinking || sel.reasoningEffort || sel.effort || "");
          if (eff) boundThinking = eff;
        }
      }

      // 2. Read enabled providers and their models from config.json
      const cfg = await readJsonFile(joinPath("config.json"), false);
      if (cfg && typeof cfg === "object") {
        if (!source) source = "~/.zcode/v2/config.json";
        const providers = cfg?.provider && typeof cfg.provider === "object" ? cfg.provider : {};
        for (const [, prov] of Object.entries(providers)) {
          if (!prov || typeof prov !== "object") continue;
          if (prov.enabled === false || prov.systemDisabledReason) continue;
          const deleted = new Set(Array.isArray(prov?.zcode?.deletedModels) ? prov.zcode.deletedModels : []);
          const models = prov.models && typeof prov.models === "object" ? prov.models : {};
          for (const [modelId, meta] of Object.entries(models)) {
            if (!modelId || deleted.has(modelId)) continue;
            const label = (meta && typeof meta === "object" && meta.name) ? String(meta.name).trim() : modelId;
            push(modelId, label);
          }
        }
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readZcodeSettingsModels() {
    return (await readZcodeSettingsInfo()).items;
  }

  function parseDshYamlModels(yamlText) {
    const items = [];
    const seen = new Set();
    const modelEfforts = {};
    let defaultProvider = "";
    let defaultModel = "";
    let defaultThinking = "";
    const push = (prov, id, label = "", efforts = null) => {
      const p = String(prov || "").trim();
      const m = String(id || "").trim();
      if (!m) return;
      const key = p ? `${p}::${m}` : m;
      if (efforts && efforts.length) {
        recordModelEfforts(modelEfforts, key, efforts);
        recordModelEfforts(modelEfforts, m, efforts);
      }
      if (seen.has(key)) return;
      seen.add(key);
      const cleanLabel = String(label || "").trim();
      const display = cleanLabel
        ? (p ? `${cleanLabel} (${p})` : cleanLabel)
        : (p ? `${m} (${p})` : m);
      items.push(efforts && efforts.length ? { id: key, label: display, efforts: efforts.slice() } : { id: key, label: display });
    };

    const unquote = (s) => {
      const t = String(s || "").trim();
      if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
        return t.slice(1, -1).trim();
      }
      return t.replace(/\s+#.*$/, "").trim();
    };

    const lines = String(yamlText || "").split(/\r?\n/);

    // Pass 1: find agent-default-model (provider + model + optional reasoningEffort)
    let inDefaultBlock = false;
    let defaultIndent = -1;
    let inDefaultConfig = false;
    let defaultConfigIndent = -1;
    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = raw.search(/\S/);
      if (/^-\s+id:\s*agent-default-model\b/.test(trimmed)) {
        inDefaultBlock = true;
        defaultIndent = indent;
        inDefaultConfig = false;
        continue;
      }
      if (inDefaultBlock) {
        if (indent <= defaultIndent && trimmed.startsWith("-")) {
          inDefaultBlock = false;
          inDefaultConfig = false;
          continue;
        }
        if (/^config:\s*$/.test(trimmed)) {
          inDefaultConfig = true;
          defaultConfigIndent = indent;
          continue;
        }
        if (inDefaultConfig) {
          if (indent <= defaultConfigIndent) {
            inDefaultConfig = false;
            continue;
          }
          const pm = trimmed.match(/^provider:\s*(.+)$/);
          if (pm && !defaultProvider) defaultProvider = unquote(pm[1]);
          const mm = trimmed.match(/^model:\s*(.+)$/);
          if (mm && !defaultModel) defaultModel = unquote(mm[1]);
          const em = trimmed.match(/^(?:reasoningEffort|reasoning_effort|effort|thinking):\s*(.+)$/);
          if (em && !defaultThinking) defaultThinking = normalizeEffortLevel(unquote(em[1]));
        }
      }
    }

    if (defaultProvider && defaultModel) {
      push(defaultProvider, defaultModel, defaultModel);
    }

    // Pass 2: parse providers -> <prov> -> models -> - id: / name: / reasoningEfforts:
    let providersIndent = -1;
    let curProvider = "";
    let curProviderIndent = -1;
    let modelsIndent = -1;
    let curModelId = "";
    let curModelName = "";
    let curModelIndent = -1;
    let curEfforts = [];
    let effortsIndent = -1;

    const flushModel = () => {
      if (curProvider && curModelId) {
        push(curProvider, curModelId, curModelName, curEfforts);
      }
      curModelId = "";
      curModelName = "";
      curEfforts = [];
      effortsIndent = -1;
    };

    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = raw.search(/\S/);

      if (trimmed === "providers:") {
        flushModel();
        providersIndent = indent;
        curProvider = "";
        curProviderIndent = -1;
        modelsIndent = -1;
        continue;
      }
      if (providersIndent === -1) continue;

      if (indent <= providersIndent) {
        flushModel();
        providersIndent = -1;
        curProvider = "";
        modelsIndent = -1;
        continue;
      }

      if (effortsIndent !== -1 && indent <= effortsIndent) {
        effortsIndent = -1;
      }

      if (modelsIndent !== -1 && indent <= modelsIndent) {
        flushModel();
        modelsIndent = -1;
      }

      if (curProviderIndent !== -1 && indent <= curProviderIndent) {
        flushModel();
        curProvider = "";
        curProviderIndent = -1;
      }

      if (!curProvider) {
        const provMatch = trimmed.match(/^([A-Za-z0-9_.:-]+):\s*$/);
        if (provMatch) {
          curProvider = unquote(provMatch[1]);
          curProviderIndent = indent;
        }
        continue;
      }

      if (modelsIndent === -1) {
        if (trimmed === "models:") {
          modelsIndent = indent;
        }
        continue;
      }

      const idItemMatch = trimmed.match(/^-\s+id:\s*(.+)$/);
      if (idItemMatch) {
        flushModel();
        curModelId = unquote(idItemMatch[1]);
        curModelIndent = indent;
        continue;
      }
      if (curModelId && indent > curModelIndent) {
        if (effortsIndent !== -1) {
          const effKeyMatch = trimmed.match(/^["']?([A-Za-z0-9_-]+)["']?\s*:/);
          if (effKeyMatch) {
            const norm = normalizeEffortLevel(effKeyMatch[1]);
            if (norm && !curEfforts.includes(norm)) curEfforts.push(norm);
          }
          continue;
        }
        if (/^reasoningEfforts:\s*$/.test(trimmed)) {
          effortsIndent = indent;
          continue;
        }
        const nameMatch = trimmed.match(/^name:\s*(.+)$/);
        if (nameMatch && !curModelName) {
          curModelName = unquote(nameMatch[1]);
        }
      }
    }
    flushModel();

    return { items, defaultProvider, defaultModel, defaultThinking, modelEfforts };
  }

  async function readDshDefaultModelAndPatch() {
    const out = { patchPath: "", defaultProvider: "", defaultModel: "", defaultThinking: "" };
    try {
      const home = getHomeDir();
      if (!home || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) return out;
      const candidates = [
        joinFsPath(home, isWindows() ? ".dsh\\profiles\\headless\\cordis.patch.yml" : ".dsh/profiles/headless/cordis.patch.yml"),
        joinFsPath(home, isWindows() ? ".dsh\\profiles\\desktop\\cordis.patch.yml" : ".dsh/profiles/desktop/cordis.patch.yml"),
      ];
      for (const fp of candidates) {
        if (!(await global.IOUtils.exists(fp))) continue;
        if (!out.patchPath) out.patchPath = fp;
        try {
          const parsed = parseDshYamlModels(await global.IOUtils.readUTF8(fp));
          if (!out.defaultProvider && parsed.defaultProvider) out.defaultProvider = parsed.defaultProvider;
          if (!out.defaultModel && parsed.defaultModel) out.defaultModel = parsed.defaultModel;
          if (!out.defaultThinking && parsed.defaultThinking) out.defaultThinking = parsed.defaultThinking;
        } catch (e) {}
        if (out.patchPath && out.defaultProvider && out.defaultModel) break;
      }
    } catch (e) {}
    return out;
  }

  async function readDshSettingsInfo() {
    const items = [];
    const seen = new Set();
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    const add = (m) => {
      if (!m || !m.id || seen.has(m.id)) return;
      seen.add(m.id);
      items.push(m);
    };
    try {
      const home = getHomeDir();
      if (!home || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }
      const files = [
        { fp: joinFsPath(home, isWindows() ? ".dsh\\profiles\\headless\\cordis.patch.yml" : ".dsh/profiles/headless/cordis.patch.yml"), label: "~/.dsh/profiles/headless/cordis.patch.yml" },
        { fp: joinFsPath(home, isWindows() ? ".dsh\\profiles\\desktop\\cordis.patch.yml" : ".dsh/profiles/desktop/cordis.patch.yml"), label: "~/.dsh/profiles/desktop/cordis.patch.yml" },
        { fp: joinFsPath(home, isWindows() ? ".dsh\\settings.yaml" : ".dsh/settings.yaml"), label: "~/.dsh/settings.yaml" },
      ];
      for (const { fp, label } of files) {
        if (!(await global.IOUtils.exists(fp))) continue;
        try {
          const parsed = parseDshYamlModels(await global.IOUtils.readUTF8(fp));
          if (!source) source = label;
          if (!boundModel && parsed.defaultProvider && parsed.defaultModel) {
            boundModel = `${parsed.defaultProvider}::${parsed.defaultModel}`;
            source = label;
          }
          if (!boundThinking && parsed.defaultThinking) {
            boundThinking = parsed.defaultThinking;
          }
          for (const [k, v] of Object.entries(parsed.modelEfforts || {})) {
            if (!modelEfforts[k]) modelEfforts[k] = v;
          }
          for (const it of parsed.items) add(it);
        } catch (e) {}
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readDshSettingsModels() {
    return (await readDshSettingsInfo()).items;
  }

  async function readGrokSettingsInfo() {
    const items = [];
    const seen = new Set();
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    const push = (id, label = "") => {
      const clean = String(id || "").trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      items.push({ id: clean, label: String(label || clean).trim() });
    };
    try {
      const home = getHomeDir();
      if (!home || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }
      const fp = joinFsPath(home, isWindows() ? ".grok\\config.toml" : ".grok/config.toml");
      if (!(await global.IOUtils.exists(fp))) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }
      source = "~/.grok/config.toml";
      const toml = await global.IOUtils.readUTF8(fp);
      let section = "";
      let curModelId = "";
      let defaultModel = "";
      const named = [];
      for (const raw of String(toml || "").split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        const secMatch = line.match(/^\[([^\]]+)\]$/);
        if (secMatch) {
          section = secMatch[1].trim();
          const mSec = section.match(/^model\."([^"]+)"$/) || section.match(/^model\.([A-Za-z0-9_.:/-]+)$/);
          curModelId = mSec ? mSec[1].trim() : "";
          continue;
        }
        if (section === "models") {
          const dm = line.match(/^default\s*=\s*"([^"]+)"/) || line.match(/^default\s*=\s*'([^']+)'/);
          if (dm && !defaultModel) defaultModel = dm[1].trim();
          const em = line.match(/^(?:reasoning_effort|effort|thinking)\s*=\s*"([^"]+)"/) || line.match(/^(?:reasoning_effort|effort|thinking)\s*=\s*'([^']+)'/);
          if (em && !boundThinking) boundThinking = normalizeEffortLevel(em[1]);
        } else if (section === "cli" || section === "ui") {
          const em = line.match(/^(?:reasoning_effort|effort|thinking)\s*=\s*"([^"]+)"/) || line.match(/^(?:reasoning_effort|effort|thinking)\s*=\s*'([^']+)'/);
          if (em && !boundThinking) boundThinking = normalizeEffortLevel(em[1]);
        } else if (curModelId) {
          const nm = line.match(/^name\s*=\s*"([^"]+)"/);
          if (nm) named.push({ id: curModelId, label: nm[1].trim() });
          const rm = line.match(/^reasoning_efforts\s*=\s*\[([^\]]*)\]/);
          if (rm) {
            const arr = rm[1]
              .split(",")
              .map((x) => x.replace(/["'\s]/g, ""))
              .filter(Boolean);
            recordModelEfforts(modelEfforts, curModelId, arr);
          }
        }
      }
      boundModel = defaultModel;
      if (defaultModel) push(defaultModel, defaultModel);
      for (const n of named) push(n.id, n.label);
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readGrokSettingsModels() {
    return (await readGrokSettingsInfo()).items;
  }

  function parseOmpConfigYaml(yamlText) {
    const out = { boundModel: "", boundThinking: "", roles: [] };
    const lines = String(yamlText || "").split(/\r?\n/);
    let inRoles = false;
    let rolesIndent = -1;
    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = raw.search(/\S/);
      if (/^modelRoles:\s*$/.test(trimmed)) {
        inRoles = true;
        rolesIndent = indent;
        continue;
      }
      if (inRoles) {
        if (indent <= rolesIndent) {
          inRoles = false;
          continue;
        }
        const rm = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
        if (rm) {
          const role = rm[1].trim();
          const val = rm[2].trim().replace(/^["']|["']$/g, "");
          if (val && !val.startsWith("web/") && !val.startsWith("local/")) {
            out.roles.push({ role, value: val });
            if (role === "default" && !out.boundModel) {
              const sm = val.match(/^(.*):(off|minimal|low|medium|high|xhigh|max)$/i);
              if (sm) {
                out.boundModel = sm[1].trim();
                out.boundThinking = normalizeEffortLevel(sm[2]);
              } else {
                out.boundModel = val;
              }
            }
          }
        }
      } else {
        const tm = trimmed.match(/^(?:defaultThinkingLevel|thinkingLevel|thinking):\s*(.+)$/);
        if (tm && !out.boundThinking) {
          const norm = normalizeEffortLevel(tm[1].replace(/^["']|["']$/g, ""));
          if (norm) out.boundThinking = norm;
        }
      }
    }
    return out;
  }

  function parseOmpModelsYaml(yamlText) {
    const items = [];
    const modelEfforts = {};
    const lines = String(yamlText || "").split(/\r?\n/);
    let provIndent = -1;
    let curProv = "";
    let curProvIndent = -1;
    let section = "";
    let secIndent = -1;
    let curModelId = "";
    let curEfforts = [];
    let inEfforts = false;
    let effortsIndent = -1;

    const flush = () => {
      if (curProv && curModelId) {
        const fullId = `${curProv}/${curModelId}`;
        if (curEfforts.length) {
          recordModelEfforts(modelEfforts, fullId, curEfforts);
          recordModelEfforts(modelEfforts, curModelId, curEfforts);
        }
        items.push({ id: fullId, label: `${curModelId} (${curProv})` });
      }
      curModelId = "";
      curEfforts = [];
      inEfforts = false;
      effortsIndent = -1;
    };

    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = raw.search(/\S/);
      if (trimmed === "providers:") {
        flush();
        provIndent = indent;
        curProv = "";
        section = "";
        continue;
      }
      if (provIndent === -1) continue;
      if (indent <= provIndent) {
        flush();
        provIndent = -1;
        curProv = "";
        section = "";
        continue;
      }
      if (inEfforts && indent <= effortsIndent) inEfforts = false;
      if (section && indent <= secIndent) {
        flush();
        section = "";
      }
      if (curProv && indent <= curProvIndent) {
        flush();
        curProv = "";
        section = "";
      }
      if (!curProv) {
        const pm = trimmed.match(/^([A-Za-z0-9_.:-]+):\s*$/);
        if (pm) {
          curProv = pm[1];
          curProvIndent = indent;
        }
        continue;
      }
      if (!section) {
        if (trimmed === "models:" || trimmed === "modelOverrides:") {
          section = trimmed.slice(0, -1);
          secIndent = indent;
        }
        continue;
      }
      if (section === "models") {
        const im = trimmed.match(/^(?:-\s+)?id:\s*(.+)$/);
        if (im) {
          const val = im[1].trim().replace(/^["']|["']$/g, "");
          if (trimmed.startsWith("-")) {
            flush();
            curModelId = val;
          } else if (!curModelId) {
            curModelId = val;
          } else {
            flush();
            curModelId = val;
          }
          continue;
        }
      } else if (section === "modelOverrides") {
        const om = trimmed.match(/^([A-Za-z0-9_.:/-]+):\s*$/);
        if (om && indent === secIndent + 2) {
          flush();
          curModelId = om[1];
          continue;
        }
      }
      if (curModelId) {
        if (/^efforts:\s*$/.test(trimmed)) {
          inEfforts = true;
          effortsIndent = indent;
          continue;
        }
        if (inEfforts) {
          const em = trimmed.match(/^-\s*["']?([A-Za-z0-9_-]+)["']?$/);
          if (em) {
            const norm = normalizeEffortLevel(em[1]);
            if (norm && !curEfforts.includes(norm)) curEfforts.push(norm);
          }
        }
      }
    }
    flush();
    return { items, modelEfforts };
  }

  async function readPiLikeSettingsInfo(agentDirName) {
    const items = [];
    const seen = new Set();
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    const push = (id, label = "") => {
      const clean = String(id || "").trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      items.push({ id: clean, label: String(label || clean).trim() });
    };
    try {
      const home = getHomeDir();
      if (!home || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }
      const baseDir = joinFsPath(home, isWindows() ? `.${agentDirName}\\agent` : `.${agentDirName}/agent`);

      // OMP also uses YAML config.yml + models.yml
      if (agentDirName === "omp") {
        const cfgYml = joinFsPath(baseDir, "config.yml");
        if (await global.IOUtils.exists(cfgYml)) {
          try {
            const parsed = parseOmpConfigYaml(await global.IOUtils.readUTF8(cfgYml));
            source = "~/.omp/agent/config.yml";
            if (parsed.boundModel) {
              boundModel = parsed.boundModel;
              push(parsed.boundModel, parsed.boundModel.split("/").pop() || parsed.boundModel);
            }
            if (parsed.boundThinking) boundThinking = parsed.boundThinking;
            for (const r of parsed.roles) {
              const id = r.value.replace(/:(off|minimal|low|medium|high|xhigh|max)$/i, "");
              push(id, id.split("/").pop() || id);
            }
          } catch (e) {}
        }
        const modelsYml = joinFsPath(baseDir, "models.yml");
        if (await global.IOUtils.exists(modelsYml)) {
          try {
            const parsed = parseOmpModelsYaml(await global.IOUtils.readUTF8(modelsYml));
            for (const [k, v] of Object.entries(parsed.modelEfforts || {})) {
              if (!modelEfforts[k]) modelEfforts[k] = v;
            }
            for (const it of parsed.items) push(it.id, it.label);
          } catch (e) {}
        }
      }

      // 1. Read defaultProvider/defaultModel + defaultThinkingLevel + enabledModels from settings.json
      const settings = await readJsonFile(joinFsPath(baseDir, "settings.json"), false);
      if (settings && typeof settings === "object") {
        if (!source) source = `~/.${agentDirName}/agent/settings.json`;
        const defProv = String(settings.defaultProvider || "").trim();
        const defModel = String(settings.defaultModel || "").trim();
        if (defModel && !boundModel) {
          const defId = defProv && !defModel.startsWith(`${defProv}/`) ? `${defProv}/${defModel}` : defModel;
          boundModel = defId;
          push(defId, defModel);
        }
        const thRaw = settings.defaultThinkingLevel || settings.thinkingLevel || settings.thinking || "";
        const thNorm = normalizeEffortLevel(thRaw);
        if (thNorm && !boundThinking) boundThinking = thNorm;
        if (Array.isArray(settings.enabledModels)) {
          for (const m of settings.enabledModels) {
            if (typeof m === "string" && m.trim()) {
              const id = m.trim();
              push(id, id.includes("/") ? id.split("/").slice(1).join("/") : id);
            }
          }
        }
      }

      // 2. Read configured providers (e.g. magpie local gateway) from models.json
      const data = await readJsonFile(joinFsPath(baseDir, "models.json"), false);
      if (data && data.providers && typeof data.providers === "object") {
        const entries = Object.entries(data.providers).sort(([a], [b]) => {
          const am = /magpie|local|gateway/i.test(a) ? 0 : 1;
          const bm = /magpie|local|gateway/i.test(b) ? 0 : 1;
          return am - bm;
        });
        for (const [provName, prov] of entries) {
          if (!prov || typeof prov !== "object" || !Array.isArray(prov.models)) continue;
          for (const m of prov.models) {
            if (!m || !m.id) continue;
            const mid = String(m.id).trim();
            const fullId = `${provName}/${mid}`;
            const label = m.name ? `${String(m.name).trim()} (${provName})` : mid;
            push(fullId, label);
            if (m.reasoningEfforts || m.thinking?.efforts) {
              recordModelEfforts(modelEfforts, fullId, m.reasoningEfforts || m.thinking.efforts);
            }
          }
        }
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readOpencodeSettingsInfo() {
    const items = [];
    const seen = new Set();
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    const push = (id, label = "") => {
      const clean = String(id || "").trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      items.push({ id: clean, label: String(label || clean).trim() });
    };
    try {
      const home = getHomeDir();
      if (!home || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }
      const appData = getEnvVar("APPDATA") || (isWindows() ? joinFsPath(home, "AppData\\Roaming") : "");
      const candidates = [
        { fp: joinFsPath(home, isWindows() ? ".config\\opencode\\opencode.jsonc" : ".config/opencode/opencode.jsonc"), label: "~/.config/opencode/opencode.jsonc" },
        { fp: joinFsPath(home, isWindows() ? ".config\\opencode\\opencode.json" : ".config/opencode/opencode.json"), label: "~/.config/opencode/opencode.json" },
      ];
      if (appData) {
        candidates.push({ fp: joinFsPath(appData, isWindows() ? "opencode\\opencode.jsonc" : "opencode/opencode.jsonc"), label: "%APPDATA%/opencode/opencode.jsonc" });
        candidates.push({ fp: joinFsPath(appData, isWindows() ? "opencode\\opencode.json" : "opencode/opencode.json"), label: "%APPDATA%/opencode/opencode.json" });
      }
      for (const { fp, label } of candidates) {
        const data = await readJsonFile(fp, fp.endsWith(".jsonc"));
        if (!data || typeof data !== "object") continue;
        if (!source) source = label;
        if (typeof data.model === "string" && data.model.trim()) {
          if (!boundModel) {
            boundModel = data.model.trim();
            source = label;
          }
          push(data.model.trim(), data.model.trim());
        }
        const thRaw = data.reasoningEffort || data.effort || data.thinkingLevel || data.variant || "";
        const thNorm = normalizeEffortLevel(thRaw);
        if (thNorm && !boundThinking) boundThinking = thNorm;
        // Support both `provider` (v1) and `providers` (v2 / jsonc)
        const providersObj = Object.assign({}, data.provider || {}, data.providers || {});
        for (const [provName, prov] of Object.entries(providersObj)) {
          if (!prov || typeof prov !== "object" || !prov.models || typeof prov.models !== "object") continue;
          for (const [modelId, meta] of Object.entries(prov.models)) {
            const fullId = `${provName}/${modelId}`;
            const disp = meta && meta.name ? `${String(meta.name).trim()} (${provName})` : fullId;
            push(fullId, disp);
            if (meta && (meta.reasoningEfforts || meta.variants)) {
              recordModelEfforts(modelEfforts, fullId, meta.reasoningEfforts || meta.variants);
            }
          }
        }
      }
      // Check tui.jsonc for variant/thinking defaults
      const tui = await readJsonFile(joinFsPath(home, isWindows() ? ".config\\opencode\\tui.jsonc" : ".config/opencode/tui.jsonc"), true);
      if (tui && typeof tui === "object" && !boundThinking) {
        const thNorm = normalizeEffortLevel(tui.reasoningEffort || tui.effort || tui.variant || "");
        if (thNorm) boundThinking = thNorm;
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readHermesSettingsInfo() {
    const items = [];
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    try {
      const home = getHomeDir();
      if (!home || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }
      const fp = joinFsPath(home, isWindows() ? ".hermes\\config.yaml" : ".hermes/config.yaml");
      if (!(await global.IOUtils.exists(fp))) {
        return { items, boundModel, boundThinking, modelEfforts, source };
      }
      source = "~/.hermes/config.yaml";
      const text = await global.IOUtils.readUTF8(fp);
      let inModelSection = false;
      for (const raw of String(text || "").split(/\r?\n/)) {
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const indent = raw.match(/^\s*/)[0].length;
        if (indent === 0) {
          inModelSection = false;
          if (/^model:\s*(?:#.*)?$/.test(trimmed)) {
            inModelSection = true;
            continue;
          }
          const mm = trimmed.match(/^(?:default_model|model):\s*["']?([^"'#\s]+)["']?/);
          if (mm && !boundModel) {
            boundModel = mm[1].trim();
            items.push({ id: boundModel, label: boundModel });
          }
        } else if (inModelSection && !boundModel) {
          const dm = trimmed.match(/^(?:default|default_model|model):\s*["']?([^"'#\s]+)["']?/);
          if (dm) {
            boundModel = dm[1].trim();
            items.push({ id: boundModel, label: boundModel });
          }
        }
        const rm = trimmed.match(/^(?:reasoning_effort|reasoning|effort):\s*["']?([^"'#\s]+)["']?/);
        if (rm && !boundThinking) {
          boundThinking = normalizeEffortLevel(rm[1]);
        }
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readAgySettingsInfo() {
    const items = [];
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    try {
      const home = getHomeDir();
      if (!home) return { items, boundModel, boundThinking, modelEfforts, source };
      const data = await readJsonFile(
        joinFsPath(home, isWindows() ? ".gemini\\antigravity-cli\\settings.json" : ".gemini/antigravity-cli/settings.json"),
        false,
      );
      if (data && typeof data === "object") {
        if (typeof data.model === "string" && data.model.trim()) {
          boundModel = data.model.trim();
          source = "~/.gemini/antigravity-cli/settings.json";
          items.push({ id: boundModel, label: boundModel });
        }
        const thRaw = data.reasoningEffort || data.effort || data.thinkingLevel || "";
        const thNorm = normalizeEffortLevel(thRaw);
        if (thNorm) boundThinking = thNorm;
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function readWorkbuddySettingsInfo() {
    const items = [];
    const modelEfforts = {};
    let boundModel = "";
    let boundThinking = "";
    let source = "";
    try {
      const home = getHomeDir();
      if (!home) return { items, boundModel, boundThinking, modelEfforts, source };
      const settings = await readJsonFile(joinFsPath(home, isWindows() ? ".workbuddy\\settings.json" : ".workbuddy/settings.json"), false);
      if (settings && settings.variantModels && typeof settings.variantModels === "object") {
        source = "~/.workbuddy/settings.json";
        for (const [k, v] of Object.entries(settings.variantModels)) {
          if (typeof v === "string" && v.trim()) {
            const clean = v.trim();
            if (!boundModel) boundModel = clean;
            items.push({ id: clean, label: `${clean} (${k})` });
          }
        }
      }
      const modelsData = await readJsonFile(joinFsPath(home, isWindows() ? ".workbuddy\\models.json" : ".workbuddy/models.json"), false);
      const list = Array.isArray(modelsData) ? modelsData : Array.isArray(modelsData?.models) ? modelsData.models : [];
      for (const m of list) {
        if (!m || typeof m !== "object") continue;
        const id = String(m.id || m.model || "").trim();
        if (id && !items.some((x) => x.id === id)) {
          items.push({ id, label: String(m.name || id).trim() });
        }
      }
    } catch (e) {}
    return { items, boundModel, boundThinking, modelEfforts, source };
  }

  async function scanBackendBinding(backend, prefs = {}, opts = {}) {
    const id = backend || prefs.cliBackend || "claude";
    const forceRefresh = Boolean(opts && opts.forceRefresh);
    const fallback = BUILTIN_MODELS_BY_BACKEND[id] || [];
    const emptyInfo = { items: [], boundModel: "", boundThinking: "", modelEfforts: {}, source: "" };

    let info = emptyInfo;
    if (id === "claude") info = await readClaudeSettingsInfo();
    else if (id === "codex") info = await readCodexSettingsInfo();
    else if (id === "zcode") info = await readZcodeSettingsInfo();
    else if (id === "dsh") info = await readDshSettingsInfo();
    else if (id === "grok") info = await readGrokSettingsInfo();
    else if (id === "pi" || id === "omp") info = await readPiLikeSettingsInfo(id);
    else if (id === "opencode") info = await readOpencodeSettingsInfo();
    else if (id === "hermes") info = await readHermesSettingsInfo();
    else if (id === "agy") info = await readAgySettingsInfo();
    else if (id === "workbuddy") info = await readWorkbuddySettingsInfo();

    const mergedModels = info.items.slice();
    const seenMerged = new Set(mergedModels.map((m) => (typeof m === "string" ? m : m.id)));
    let boundModel = info.boundModel || "";
    let boundThinking = info.boundThinking || "";
    let source = info.source || "";
    const modelEfforts = Object.assign({}, info.modelEfforts || {});

    // For CLI backends that also support live model enumeration via subprocess
    if (id === "pi" || id === "omp" || id === "agy" || id === "opencode") {
      const cached = _cliModelCache.get(id);
      let cliModels = null;
      if (!forceRefresh && cached && Date.now() - cached.ts < CLI_MODEL_CACHE_TTL_MS && Array.isArray(cached.models)) {
        cliModels = cached.models;
      } else {
        cliModels = [];
        try {
          const bin = await resolveExecutable(id);
          if (bin) {
            const args = id === "pi" || id === "omp" ? ["--list-models"] : ["models"];
            const res = await runRawProcess({ command: bin, args, timeoutMs: 12000 });
            if (res.exitCode === 0 || res.stdout.trim()) {
              for (const raw of res.stdout.split(/\r?\n/)) {
                const line = raw.trim();
                if (!line) continue;
                if (/^(fetching|provider\s+model|---)/i.test(line)) continue;
                let modelId = "";
                let label = "";
                if (id === "pi" || id === "omp") {
                  const cols = line.split(/\s+/);
                  if (cols.length >= 2 && cols[0] !== "provider") {
                    modelId = `${cols[0]}/${cols[1]}`;
                    label = cols[1];
                  }
                } else if (id === "agy") {
                  const parts = line.split(/\t+/);
                  modelId = (parts[0] || line.split(/\s+/)[0] || "").trim();
                  label = (parts[1] || "").trim();
                } else if (id === "opencode") {
                  modelId = line.split(/\s+/)[0] || "";
                }
                if (modelId) cliModels.push(label ? { id: modelId, label } : { id: modelId, label: modelId });
              }
            }
            if (cliModels.length) {
              _cliModelCache.set(id, { ts: Date.now(), models: cliModels });
            }
          }
        } catch (e) {}
      }
      for (const cm of cliModels || []) {
        const mid = typeof cm === "string" ? cm : cm.id;
        if (mid && !seenMerged.has(mid)) {
          seenMerged.add(mid);
          mergedModels.push(cm);
        }
      }
    }

    // Fallback to Magpie's applied.json only when native config did not specify boundModel or boundThinking
    if (!boundModel || !boundThinking) {
      const magpie = await readMagpieAppliedBinding(id);
      if (!boundModel && magpie.model) {
        // Map friendly labels (e.g. "Gemini 4 Hydrogen (XHigh)") to real CLI model id if available
        const hit = mergedModels.find((m) => {
          const mid = typeof m === "string" ? m : m.id;
          const ml = typeof m === "string" ? "" : m.label;
          return mid === magpie.model || (ml && ml.toLowerCase() === magpie.model.toLowerCase());
        });
        boundModel = hit ? (typeof hit === "string" ? hit : hit.id) : magpie.model;
        if (!source) source = magpie.source;
      }
      if (!boundThinking && magpie.thinking) {
        boundThinking = magpie.thinking;
      }
    }

    // For agy/pi/omp models with embedded thinking suffix, extract boundThinking if unset
    if (!boundThinking && boundModel) {
      if (id === "agy") {
        const am = boundModel.match(/(?:^|[-_\s(])(none|low|medium|high|xhigh|max)\)?$/i);
        if (am) boundThinking = normalizeEffortLevel(am[1]);
      } else if (id === "pi" || id === "omp") {
        const pm = boundModel.match(/:(off|minimal|low|medium|high|xhigh|max)$/i);
        if (pm) boundThinking = normalizeEffortLevel(pm[1]);
      }
    }

    // Merge builtin fallbacks for claude/codex
    if (id === "claude" && mergedModels.length) {
      for (const f of fallback) {
        if (!seenMerged.has(f)) {
          seenMerged.add(f);
          mergedModels.push({ id: f, label: f });
        }
      }
    }
    const finalModels = mergedModels.length ? mergedModels : fallback.map((f) => ({ id: f, label: f }));
    const thinkingOptions = getThinkingOptions(id, boundModel, modelEfforts);

    return {
      backend: id,
      models: finalModels,
      boundModel,
      boundThinking,
      modelEfforts,
      thinkingOptions,
      source,
    };
  }

  async function listModels(backend, prefs = {}, opts = {}) {
    const info = await scanBackendBinding(backend, prefs, opts);
    return info.models;
  }

  function mapEffortForBackend(backend, rawThinking) {
    const t = String(rawThinking || "").trim().toLowerCase();
    if (!t) return "";
    if (backend === "claude") {
      if (t === "off") return "";
      if (t === "minimal") return "low";
      return ["low", "medium", "high", "xhigh", "max"].includes(t) ? t : "";
    }
    if (backend === "codex") {
      if (t === "off") return "";
      if (t === "minimal") return "low";
      if (t === "max") return "xhigh";
      return ["low", "medium", "high", "xhigh"].includes(t) ? t : "";
    }
    if (backend === "agy" || backend === "dsh" || backend === "grok") {
      if (t === "off") return "none";
      if (t === "minimal") return "low";
      return ["none", "low", "medium", "high", "xhigh", "max"].includes(t) ? t : "";
    }
    if (backend === "hermes") {
      if (t === "off") return "none";
      return ["none", "minimal", "low", "medium", "high", "xhigh", "max"].includes(t) ? t : "";
    }
    if (backend === "opencode") {
      if (t === "off") return "none";
      if (t === "minimal") return "low";
      if (t === "medium") return "high";
      return ["none", "low", "high", "max"].includes(t) ? t : "";
    }
    if (backend === "pi" || backend === "omp") {
      return ["off", "minimal", "low", "medium", "high", "xhigh", "max"].includes(t) ? t : "";
    }
    return "";
  }

  function buildCommandSpec({ backend, commandPath, model, thinking = "", systemPrompt, extraArgs, customTemplate, customUseStdin, prompt, tmpOutputFile, enableMcp = false, mcpConfigPath = "", mcpAccessMode = "readonly" }) {
    const extra = splitShellArgs(extraArgs);
    const eff = mapEffortForBackend(backend, thinking);
    const fullPrompt = systemPrompt
      ? `[系统要求]\n${systemPrompt.trim()}\n\n[任务内容]\n${prompt}`
      : prompt;

    if (backend === "claude") {
      const args = [
        "-p",
        "--no-session-persistence",
        "--output-format",
        "stream-json",
        "--include-partial-messages",
        "--verbose",
        "--strict-mcp-config",
      ];
      if (enableMcp && mcpConfigPath) {
        args.push("--mcp-config", mcpConfigPath);
      }
      // Use `--tools=` instead of `["--tools", ""]` because Gecko's Windows
      // Subprocess quoteString("") omits empty-string arguments, leaving bare
      // `--tools` to swallow the next flag (`--system-prompt`) and turn the
      // prompt text into a positional argument error.
      args.push("--tools=");
      if (enableMcp && mcpConfigPath) {
        args.push("--allowedTools", getAllowedZoteroMcpTools(mcpAccessMode).join(","));
      }
      if (model) args.push("--model", String(model).trim());
      if (eff) args.push("--effort", eff);
      if (systemPrompt) args.push("--system-prompt", String(systemPrompt).trim());
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: prompt,
        mode: "claude-stream-json",
        tmpOutputFile: null,
      };
    }

    if (backend === "codex") {
      const args = [
        "exec",
        "--skip-git-repo-check",
        "--ephemeral",
        "--sandbox",
        "read-only",
        "-c",
        'approval_policy="never"',
        "--json",
        "--color",
        "never",
      ];
      if (tmpOutputFile) args.push("-o", tmpOutputFile);
      if (model) args.push("-m", String(model).trim());
      if (eff) args.push("--effort", eff);
      args.push(...extra);
      args.push("-");
      return {
        command: commandPath,
        args,
        stdinText: fullPrompt,
        mode: "codex-jsonl",
        tmpOutputFile,
      };
    }

    if (backend === "agy") {
      const hasEmbeddedEffort = /(?:^|[-_\s(])(none|low|medium|high|xhigh|max)\)?$/i.test(String(model || "").trim());
      const args = [
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--disable-slash-commands",
      ];
      if (model) args.push("--model", String(model).trim());
      if (eff && !hasEmbeddedEffort) args.push("--effort", eff);
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText:
          JSON.stringify({
            event: "user",
            message: { role: "user", content: fullPrompt },
          }) + "\n",
        mode: "agy-stream-json",
        tmpOutputFile: null,
      };
    }

    if (backend === "pi" || backend === "omp") {
      const hasEmbeddedThinking = /:(off|minimal|low|medium|high|xhigh|max)$/i.test(String(model || "").trim());
      const args = ["-p", "--no-session", "--mode", "json"];
      if (model) args.push("--model", String(model).trim());
      if (eff && !hasEmbeddedThinking) args.push("--thinking", eff);
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: fullPrompt,
        mode: "pi-json",
        tmpOutputFile: null,
      };
    }

    if (backend === "opencode") {
      const args = ["run", "--archived", "--format", "json"];
      if (model) args.push("--model", String(model).trim());
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: fullPrompt,
        mode: "opencode-json",
        tmpOutputFile: null,
      };
    }

    if (backend === "zcode") {
      const args = [
        "-p",
        fullPrompt,
        "--mode",
        "yolo",
        "--disallowed-tools",
        getZcodeDisallowedTools(mcpAccessMode).join(","),
        "--no-color",
        "--output-format",
        "stream-json",
      ];
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: "",
        mode: "zcode-stream-json",
        tmpOutputFile: null,
      };
    }

    if (backend === "dsh") {
      const args = ["--profile", "headless", "--json", "--approval-policy", "never", ...extra, "-"];
      return {
        command: commandPath,
        args,
        stdinText: fullPrompt,
        mode: "dsh-headless-json",
        tmpOutputFile: null,
      };
    }

    if (backend === "grok") {
      const args = [
        "-p",
        prompt,
        "--output-format",
        "stream-json",
        "--include-partial-messages",
        "--no-plan",
        "--permission-mode",
        "dontAsk",
        "--disallowed-tools",
        getGrokDisallowedTools(mcpAccessMode).join(","),
      ];
      if (model) args.push("-m", String(model).trim());
      if (eff) args.push("--effort", eff);
      if (systemPrompt) args.push("--system-prompt", String(systemPrompt).trim());
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: "",
        mode: "grok-stream-json",
        tmpOutputFile: null,
      };
    }

    if (backend === "hermes") {
      const args = ["chat", "--query-file", "-", "--oneshot", "--format", "stream-json"];
      if (model) args.push("-m", String(model).trim());
      if (eff) args.push("--reasoning", eff);
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: fullPrompt,
        mode: "hermes-stream-json",
        tmpOutputFile: null,
      };
    }

    // Other preset CLIs (installed via Zotero-Agent list): pass prompt via stdin
    if (backend !== "custom" && commandPath) {
      const args = [...extra];
      if (model) args.push("--model", String(model).trim());
      return {
        command: commandPath,
        args,
        stdinText: fullPrompt,
        mode: "plain",
        tmpOutputFile: null,
      };
    }

    // Custom CLI template
    const template = String(customTemplate || commandPath || "").trim();
    const parts = splitShellArgs(template);
    if (!parts.length) {
      throw new Error("未配置自定义 CLI 命令模板。");
    }
    let replacedPrompt = false;
    const cmd = parts[0];
    const resolvedArgs = parts.slice(1).map((tok) => {
      let out = tok;
      if (out.includes("{{model}}")) out = out.split("{{model}}").join(model || "");
      if (out.includes("{{system}}")) out = out.split("{{system}}").join(systemPrompt || "");
      if (out.includes("{{prompt}}")) {
        replacedPrompt = true;
        out = out.split("{{prompt}}").join(fullPrompt);
      }
      return out;
    });
    resolvedArgs.push(...extra);
    return {
      command: cmd,
      args: resolvedArgs,
      stdinText: !replacedPrompt && customUseStdin !== false ? fullPrompt : "",
      mode: "plain",
      tmpOutputFile: null,
    };
  }

  function parseClaudeLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.type === "stream_event" && obj.event) {
      const ev = obj.event;
      if (
        ev.type === "content_block_start" &&
        ev.content_block &&
        ev.content_block.type === "tool_use" &&
        ev.content_block.name
      ) {
        state.status = "calling:" + String(ev.content_block.name);
        return "";
      }
      if (
        ev.type === "content_block_delta" &&
        ev.delta &&
        ev.delta.type === "text_delta" &&
        typeof ev.delta.text === "string"
      ) {
        state.sawDelta = true;
        state.text += ev.delta.text;
        return ev.delta.text;
      }
      if (
        ev.type === "content_block_delta" &&
        ev.delta &&
        ev.delta.type === "thinking_delta"
      ) {
        state.thinkingChars = (state.thinkingChars || 0) + String(ev.delta.thinking || "").length;
        state.status = "thinking";
        return "";
      }
    }

    if (obj.type === "system" && obj.subtype === "status") {
      state.status = obj.status || "requesting";
      return "";
    }

    if (obj.type === "assistant" && obj.message && Array.isArray(obj.message.content)) {
      const full = obj.message.content
        .filter((c) => c && c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("");
      if (full && !state.sawDelta) {
        const delta = full.startsWith(state.text) ? full.slice(state.text.length) : full;
        state.text = full;
        return delta;
      }
    }

    if (obj.type === "result") {
      if (obj.is_error) {
        state.error = typeof obj.result === "string" ? obj.result : "Claude CLI returned an error.";
        return "";
      }
      if (typeof obj.result === "string" && obj.result && !state.text) {
        state.text = obj.result;
        return obj.result;
      }
    }
    return "";
  }

  function parseCodexLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    // Support both codex exec --json schemas (item.completed / item.updated / message)
    const item = obj.item || obj.msg;
    if (item && (item.type === "agent_message" || item.type === "message")) {
      let text = "";
      if (typeof item.text === "string") {
        text = item.text;
      } else if (Array.isArray(item.content)) {
        text = item.content
          .map((c) => (typeof c === "string" ? c : c && (c.text || c.output_text) ? c.text || c.output_text : ""))
          .join("");
      }
      if (text) {
        const delta = text.startsWith(state.text) ? text.slice(state.text.length) : "";
        if (!state.text) {
          state.text = text;
          return text;
        }
        if (delta) {
          state.text = text;
          return delta;
        }
        if (text !== state.text) {
          state.text += (state.text ? "\n\n" : "") + text;
          return "\n\n" + text;
        }
      }
    }

    if (obj.type === "turn.completed") {
      state.completed = true;
      return "";
    }

    if (obj.type === "error" || (obj.type === "turn.failed" && obj.error)) {
      const msg =
        (obj.error && (obj.error.message || obj.error)) ||
        obj.message ||
        "Codex CLI returned an error.";
      state.error = String(msg);
    }
    return "";
  }

  function parsePiLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.type === "message_update" && obj.assistantMessageEvent) {
      const ev = obj.assistantMessageEvent;
      if (ev.type === "toolcall_start" && ev.toolName) {
        state.status = "calling:" + String(ev.toolName);
        return "";
      }
      if (ev.type === "thinking_delta") {
        state.thinkingChars = (state.thinkingChars || 0) + String(ev.delta || "").length;
        state.status = "thinking";
        return "";
      }
      if (ev.type === "text_delta" && typeof ev.delta === "string") {
        state.sawDelta = true;
        state.text += ev.delta;
        return ev.delta;
      }
      if (ev.type === "text_end" && typeof ev.content === "string" && !state.sawDelta && ev.content) {
        const delta = ev.content.startsWith(state.text) ? ev.content.slice(state.text.length) : ev.content;
        state.text = ev.content;
        return delta;
      }
    }

    if (obj.type === "error" || obj.error) {
      state.error = String(obj.error?.message || obj.error || obj.message || "CLI error");
    }
    if (obj.type === "agent_end" || obj.type === "agent_settled") {
      state.completed = true;
    }
    return "";
  }

  function parseAgyLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.event === "step_update" && obj.step_update) {
      const su = obj.step_update;
      if (su.step_type === "agent_response" && typeof su.text_delta === "string" && su.text_delta) {
        state.sawDelta = true;
        state.text += su.text_delta;
        return su.text_delta;
      }
      if (su.step_type === "thinking" || su.thinking_delta) {
        state.status = "thinking";
      }
      return "";
    }

    if (obj.event === "result" && obj.result) {
      if (obj.result.status === "ERROR" || obj.result.error) {
        state.error = String(obj.result.error || "agy returned an error.");
        return "";
      }
      if (typeof obj.result.response === "string" && obj.result.response && !state.sawDelta) {
        state.text = obj.result.response;
        return obj.result.response;
      }
      state.completed = true;
    }
    return "";
  }

  function parseOpencodeLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.type === "text" && obj.part && typeof obj.part.text === "string" && obj.part.text) {
      const txt = obj.part.text;
      const delta = txt.startsWith(state.text) ? txt.slice(state.text.length) : txt;
      if (txt.startsWith(state.text)) {
        state.text = txt;
      } else {
        state.text += txt;
      }
      return delta;
    }
    if (obj.type === "error" || obj.error) {
      state.error = String(obj.error?.message || obj.error || obj.message || "OpenCode error");
    }
    if (obj.type === "step_finish") {
      state.completed = true;
    }
    return "";
  }

  function parseZcodeStreamLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.type === "model.streaming" && obj.payload) {
      const p = obj.payload;
      if (p.kind === "reasoning_start" || p.kind === "reasoning_delta") {
        state.status = "thinking";
        return "";
      }
      if (p.kind === "text_delta" && typeof p.delta === "string" && p.delta) {
        state.sawDelta = true;
        state.text += p.delta;
        return p.delta;
      }
      return "";
    }

    if (obj.type === "tool.call" || obj.type === "tool.started") {
      const tName = (obj.payload && (obj.payload.name || obj.payload.toolName)) || obj.name || "";
      if (tName) state.status = "calling:" + String(tName);
      return "";
    }

    if (obj.type === "tool.turn_control.stop" && !state.text.trim()) {
      const reason = (obj.payload && (obj.payload.reason || obj.payload.toolName)) || "turn stopped";
      state.error = "ZCode 工具调用中止了本轮回复：" + String(reason);
      return "";
    }

    if (obj.type === "turn.completed") {
      state.completed = true;
      const resp = obj.payload && typeof obj.payload.response === "string" ? obj.payload.response : "";
      if (resp && !state.sawDelta) {
        state.text = resp;
        return resp;
      }
      return "";
    }

    if (obj.type === "result") {
      state.completed = true;
      const resp = typeof obj.response === "string" ? obj.response : "";
      if (resp && !state.sawDelta) {
        state.text = resp;
        return resp;
      }
      return "";
    }

    if (obj.type === "turn.failed" || obj.type === "error") {
      const rawErr =
        (obj.payload && (obj.payload.error?.message || obj.payload.error || obj.payload.message)) ||
        obj.error?.message ||
        obj.error ||
        obj.message ||
        "ZCode error";
      state.error = extractConciseCliError(String(rawErr));
      return "";
    }

    return "";
  }

  function extractConciseCliError(rawText) {
    const s = String(rawText || "").trim();
    if (!s) return "";
    // Try extracting APICallError message line
    const apiMatch = s.match(/APICallError[^\n]*?:\s*([^\n]+)/);
    if (apiMatch && apiMatch[1]) {
      return apiMatch[1].trim().slice(0, 300);
    }
    // Try extracting JSON responseBody "message" field
    const msgMatch = s.match(/"message"\s*:\s*"((?:[^"\\]|\\.)+)"/);
    if (msgMatch && msgMatch[1]) {
      try {
        return JSON.parse(`"${msgMatch[1]}"`).slice(0, 300);
      } catch (e) {
        return msgMatch[1].slice(0, 300);
      }
    }
    const firstLine = s.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || s;
    return firstLine.slice(0, 300);
  }

  function parseDshHeadlessLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.type === "status") {
      if (obj.phase === "step_start" && !state.text) {
        state.status = "requesting";
      }
      return "";
    }

    if (obj.type === "text" && typeof obj.text === "string" && obj.text) {
      state.sawDelta = true;
      const txt = obj.text;
      const delta = state.text && txt.startsWith(state.text) ? txt.slice(state.text.length) : txt;
      if (state.text && txt.startsWith(state.text)) {
        state.text = txt;
      } else {
        state.text += txt;
      }
      return delta;
    }

    if (obj.type === "final") {
      state.completed = true;
      if (!state.sawDelta && typeof obj.text === "string" && obj.text) {
        state.text = obj.text;
        return obj.text;
      }
      return "";
    }

    if (obj.type === "error" || obj.error) {
      const rawErr = obj.error?.message || obj.error || obj.message || "DeepSeek Harness error";
      state.error = extractConciseCliError(String(rawErr));
      return "";
    }
    return "";
  }

  function parseGrokLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.type === "thinking") {
      state.status = "thinking";
      return "";
    }

    if (obj.type === "assistant" && obj.message && Array.isArray(obj.message.content)) {
      const txt = obj.message.content
        .map((c) => (typeof c === "string" ? c : c && typeof c.text === "string" ? c.text : ""))
        .join("");
      if (!txt) return "";
      // Grok emits incremental token chunks WITH timestamp_ms, followed by a consolidated
      // assistant message WITHOUT timestamp_ms. Never duplicate the consolidated copy.
      if (obj.timestamp_ms !== undefined) {
        state.sawDelta = true;
        state.text += txt;
        return txt;
      }
      if (!state.sawDelta) {
        state.text = txt;
        return txt;
      }
      return "";
    }

    if (obj.type === "result") {
      state.completed = true;
      if (obj.is_error) {
        state.error = extractConciseCliError(obj.result || obj.error || "Grok CLI error");
        return "";
      }
      if (!state.sawDelta && !state.text && typeof obj.result === "string" && obj.result) {
        state.text = obj.result;
        return obj.result;
      }
      return "";
    }

    if (obj.type === "error" || obj.error) {
      state.error = extractConciseCliError(obj.error?.message || obj.error || obj.message || "Grok CLI error");
      return "";
    }
    return "";
  }

  function parseHermesLine(line, state) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return "";
    }

    if (obj.type === "text_delta" || obj.type === "delta") {
      const chunk = typeof obj.delta === "string" ? obj.delta : typeof obj.text === "string" ? obj.text : "";
      if (chunk) {
        state.sawDelta = true;
        state.text += chunk;
        return chunk;
      }
      return "";
    }

    if (obj.type === "assistant" && typeof obj.text === "string" && obj.text) {
      if (!state.sawDelta) {
        state.sawDelta = true;
        state.text += obj.text;
        return obj.text;
      }
      return "";
    }

    if (obj.type === "result") {
      state.completed = true;
      if (obj.exit_code !== undefined && obj.exit_code !== 0) {
        state.error = extractConciseCliError(obj.text || obj.error || "Hermes CLI error");
        return "";
      }
      if (!state.sawDelta && typeof obj.text === "string" && obj.text) {
        state.text = obj.text;
        return obj.text;
      }
      return "";
    }

    if (obj.type === "error" || obj.error) {
      state.error = extractConciseCliError(obj.error?.message || obj.error || obj.message || "Hermes CLI error");
      return "";
    }
    return "";
  }

  function parseStreamLine(mode, line, state) {
    if (mode === "claude-stream-json") return parseClaudeLine(line, state);
    if (mode === "codex-jsonl") return parseCodexLine(line, state);
    if (mode === "pi-json") return parsePiLine(line, state);
    if (mode === "agy-stream-json") return parseAgyLine(line, state);
    if (mode === "opencode-json") return parseOpencodeLine(line, state);
    if (mode === "zcode-stream-json") return parseZcodeStreamLine(line, state);
    if (mode === "dsh-headless-json") return parseDshHeadlessLine(line, state);
    if (mode === "grok-stream-json") return parseGrokLine(line, state);
    if (mode === "hermes-stream-json") return parseHermesLine(line, state);
    return "";
  }

  async function writeStdin(proc, text) {
    if (!proc.stdin) return;
    try {
      if (text) {
        const s = String(text);
        const chunkChars = 24000;
        for (let off = 0; off < s.length; off += chunkChars) {
          await proc.stdin.write(s.slice(off, off + chunkChars));
        }
      }
    } catch (e) {
      // Ignore "File closed" / broken pipe when CLI exits or user aborts early
    } finally {
      try {
        await proc.stdin.close();
      } catch (e) {}
    }
  }

  async function readStream(pipe, onChunk) {
    if (!pipe) return;
    const decoder = new global.TextDecoder("utf-8", { fatal: false });
    try {
      while (true) {
        const data = await pipe.read();
        if (!data || data.byteLength === 0) break;
        const text = decoder.decode(data, { stream: true });
        if (text) onChunk(text);
      }
      const tail = decoder.decode();
      if (tail) onChunk(tail);
    } catch (e) {
      // Pipe closed on abort/kill
    }
  }

  async function detectCLIs(prefs = {}) {
    const presetIds = Object.keys(constants.CLI_PRESETS || {}).filter((k) => k !== "custom");
    const targets = Array.from(
      new Set([
        ...presetIds,
        "claude",
        "codex",
        "agy",
        "pi",
        "opencode",
        "omp",
        "zcode",
        "dsh",
        "grok",
        "hermes",
        "workbuddy",
        "doubao-work",
        "python3",
        "pdftotext",
        "ollama",
      ]),
    );
    const result = {};
    for (const t of targets) {
      const cmd = (constants.CLI_PRESETS && constants.CLI_PRESETS[t]?.command) || t;
      const found = await resolveExecutable(cmd);
      result[t] = found || "";
    }
    if (prefs.cliPath) {
      result.customPath = (await resolveExecutable(prefs.cliPath)) || "";
    }
    return result;
  }

  async function detectDesktopApps() {
    const out = { workbuddy: "", "doubao-work": "" };
    if (!global.IOUtils?.exists) return out;
    const home = getHomeDir();
    const localAppData = getEnvVar("LOCALAPPDATA") || (home ? joinFsPath(home, isWindows() ? "AppData\\Local" : ".local/share") : "");
    const candidates = isWindows()
      ? {
          workbuddy: [
            localAppData ? joinFsPath(localAppData, "Programs\\WorkBuddy\\WorkBuddy.exe") : "",
            localAppData ? joinFsPath(localAppData, "WorkBuddy\\WorkBuddy.exe") : "",
            home ? joinFsPath(home, ".workbuddy\\mcp.json") : "",
          ],
          "doubao-work": [
            localAppData ? joinFsPath(localAppData, "DoubaoWork\\Application\\DoubaoWork.exe") : "",
            home ? joinFsPath(home, "DoubaoWork\\skills") : "",
            home ? joinFsPath(home, "DoubaoWork") : "",
          ],
        }
      : {
          workbuddy: [
            "/Applications/WorkBuddy.app",
            home ? joinFsPath(home, ".workbuddy/mcp.json") : "",
            home ? joinFsPath(home, ".workbuddy") : "",
          ],
          "doubao-work": [
            "/Applications/DoubaoWork.app",
            home ? joinFsPath(home, "DoubaoWork/skills") : "",
            home ? joinFsPath(home, "DoubaoWork") : "",
          ],
        };
    for (const [id, list] of Object.entries(candidates)) {
      for (const p of list) {
        if (!p) continue;
        try {
          if (await global.IOUtils.exists(p)) {
            out[id] = p;
            break;
          }
        } catch (e) {}
      }
    }
    return out;
  }

  async function loadAcpMcpServers(mcpConfigPath) {
    if (!mcpConfigPath || !global.IOUtils?.exists || !global.IOUtils?.readUTF8) return [];
    try {
      if (!(await global.IOUtils.exists(mcpConfigPath))) return [];
      const raw = JSON.parse(await global.IOUtils.readUTF8(mcpConfigPath));
      const servers = raw && raw.mcpServers && typeof raw.mcpServers === "object" ? raw.mcpServers : {};
      const out = [];
      for (const [name, cfg] of Object.entries(servers)) {
        if (!cfg || typeof cfg !== "object" || !cfg.command) continue;
        const envArr = [];
        if (cfg.env && typeof cfg.env === "object") {
          for (const [k, v] of Object.entries(cfg.env)) {
            envArr.push({ name: String(k), value: String(v) });
          }
        }
        out.push({
          name: String(name),
          command: String(cfg.command),
          args: Array.isArray(cfg.args) ? cfg.args.map(String) : [],
          env: envArr,
        });
      }
      return out;
    } catch (e) {
      return [];
    }
  }

  async function runAcpClient({
    backend = "opencode",
    commandPath,
    acpArgs = ["acp"],
    fullPrompt,
    model = "",
    modelConfigValue = "",
    thinking = "",
    effortConfigId = "effort",
    setPlanMode = true,
    enableMcp = false,
    mcpConfigPath = "",
    mcpAccessMode = "readonly",
    workdir = null,
    env = {},
    timeoutMs = 0,
    signal = null,
    onDelta = null,
    onStatus = null,
  }) {
    const Subprocess = getSubprocess();
    const launch = await prepareLaunchSpec(commandPath, Array.isArray(acpArgs) ? acpArgs : ["acp"]);
    const proc = await Subprocess.call({
      command: launch.command,
      arguments: launch.args,
      environment: env,
      environmentAppend: true,
      workdir,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });

    let aborted = false;
    let timedOut = false;
    let sawDelta = false;
    let acpInitFailed = false;
    let closed = false;
    let nextId = 1;
    let promptReqId = null;
    let text = "";
    let stderrText = "";
    let lastStatus = "";
    let killTimer = null;
    const pending = new Map();

    const sendJson = async (obj) => {
      if (closed || !proc.stdin) return;
      try {
        await proc.stdin.write(JSON.stringify(obj) + "\n");
      } catch (e) {}
    };

    const rejectAllPending = (err) => {
      for (const [, entry] of pending.entries()) {
        try {
          entry.reject(err);
        } catch (e) {}
      }
      pending.clear();
    };

    const request = (method, params) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject, method });
        sendJson({ jsonrpc: "2.0", id, method, params }).catch((err) => {
          if (pending.has(id)) {
            pending.delete(id);
            reject(err);
          }
        });
        return id;
      });

    const cleanupProc = () => {
      if (killTimer) return;
      closed = true;
      try {
        if (proc.stdin) proc.stdin.close().catch(() => {});
      } catch (e) {}
      killTimer = global.setTimeout(() => {
        try {
          proc.kill(500);
        } catch (e) {}
      }, 150);
    };

    const onAbort = () => {
      aborted = true;
      cleanupProc();
      const err = new Error("已取消 CLI 调用");
      err.name = "AbortError";
      rejectAllPending(err);
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }

    const timer =
      timeoutMs > 0
        ? global.setTimeout(() => {
            timedOut = true;
            cleanupProc();
            rejectAllPending(new Error(`CLI 调用超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`));
          }, timeoutMs)
        : null;

    let lineBuf = "";
    const handleLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (e) {
        return;
      }

      // Response to a JSON-RPC request we sent
      if (msg.id !== undefined && msg.method === undefined) {
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.error) {
          const errMsg = extractConciseCliError(msg.error.message || JSON.stringify(msg.error));
          entry.reject(new Error(errMsg || `OpenCode ACP ${entry.method} 失败`));
        } else {
          entry.resolve(msg.result);
        }
        return;
      }

      // Server-initiated request (e.g. session/request_permission)
      if (msg.id !== undefined && msg.method === "session/request_permission") {
        const params = msg.params || {};
        const tc = params.toolCall || {};
        const toolText = `${tc.title || ""} ${tc.kind || ""}`.toLowerCase();
        const isAllowedZotero = enableMcp && isAllowedZoteroAcpTool(toolText, mcpAccessMode);
        const options = Array.isArray(params.options) ? params.options : [];
        let chosen = null;
        if (isAllowedZotero) {
          chosen = options.find((o) => o && (o.kind === "allow_once" || o.kind === "allow_always"));
        } else {
          chosen = options.find((o) => o && (o.kind === "reject_once" || o.kind === "reject_always"));
        }
        sendJson({
          jsonrpc: "2.0",
          id: msg.id,
          result: chosen
            ? { outcome: { outcome: "selected", optionId: chosen.optionId } }
            : { outcome: { outcome: "cancelled" } },
        });
        return;
      }

      // Streaming notifications
      if (msg.method === "session/update" && msg.params && msg.params.update) {
        const u = msg.params.update;
        const kind = u.sessionUpdate;
        if (kind === "agent_thought_chunk") {
          if (lastStatus !== "thinking" && !text && onStatus) {
            lastStatus = "thinking";
            onStatus("CLI 深度思考中…");
          }
          return;
        }
        if (kind === "agent_message_chunk" && u.content && typeof u.content.text === "string" && u.content.text) {
          sawDelta = true;
          text += u.content.text;
          if (onDelta) onDelta(u.content.text, text);
          return;
        }
        if ((kind === "tool_call" || kind === "tool_call_update") && onStatus && !text) {
          const title = String(u.title || u.toolName || "").trim();
          const label = title.toLowerCase().includes("zotero")
            ? "正在通过 zotero-agent 检索文献…"
            : title
            ? `正在调用工具 ${title}…`
            : "正在调用工具…";
          if (lastStatus !== label) {
            lastStatus = label;
            onStatus(label);
          }
        }
      }
    };

    const stdoutTask = readStream(proc.stdout, (chunk) => {
      lineBuf += chunk;
      let nl;
      while ((nl = lineBuf.indexOf("\n")) !== -1) {
        const line = lineBuf.slice(0, nl);
        lineBuf = lineBuf.slice(nl + 1);
        handleLine(line);
      }
    }).then(() => {
      if (lineBuf.trim()) handleLine(lineBuf);
      if (pending.size > 0) {
        rejectAllPending(new Error(extractConciseCliError(stderrText) || "OpenCode ACP 进程提前退出"));
      }
    });

    const stderrTask = readStream(proc.stderr, (chunk) => {
      stderrText += chunk;
    });

    try {
      await request("initialize", { protocolVersion: 1, clientCapabilities: {} });
      const mcpServers = enableMcp ? await loadAcpMcpServers(mcpConfigPath) : [];
      const sessRes = await request("session/new", {
        cwd: workdir || getHomeDir() || "/",
        mcpServers,
      });
      const sessionId = sessRes && sessRes.sessionId;
      if (!sessionId) {
        const e = new Error(`${backend} ACP 未返回 sessionId`);
        e.acpInitFailed = true;
        throw e;
      }

      const configOptions = Array.isArray(sessRes.configOptions) ? sessRes.configOptions : [];
      const hasConfigOption = (id) => configOptions.some((o) => o && o.id === id);

      const effectiveModelValue = String(modelConfigValue || model || "").trim();
      if (effectiveModelValue && hasConfigOption("model")) {
        try {
          await request("session/set_config_option", {
            sessionId,
            configId: "model",
            value: effectiveModelValue,
          });
        } catch (e) {}
      }

      const mappedEffort = mapEffortForBackend(backend, thinking);
      const targetEffortId = hasConfigOption(effortConfigId)
        ? effortConfigId
        : hasConfigOption("reasoning_effort")
        ? "reasoning_effort"
        : hasConfigOption("effort")
        ? "effort"
        : "";
      if (mappedEffort && targetEffortId) {
        try {
          await request("session/set_config_option", {
            sessionId,
            configId: targetEffortId,
            value: mappedEffort,
          });
        } catch (e) {}
      }

      if (setPlanMode && !enableMcp && hasConfigOption("mode")) {
        try {
          await request("session/set_config_option", {
            sessionId,
            configId: "mode",
            value: "plan",
          });
        } catch (e) {}
      }

      promptReqId = nextId;
      const promptRes = await request("session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: fullPrompt }],
      });
      void promptReqId;

      if (aborted) {
        const err = new Error("已取消 CLI 调用");
        err.name = "AbortError";
        throw err;
      }

      cleanupProc();
      await Promise.allSettled([stdoutTask, stderrTask, proc.wait()]);

      if (!text.trim() && promptRes && promptRes.stopReason === "error") {
        throw new Error(extractConciseCliError(stderrText) || `${backend} ACP 返回错误`);
      }

      return {
        text: text.trim(),
        backend,
        command: commandPath,
        exitCode: 0,
        stderr: stderrText.trim(),
      };
    } catch (err) {
      if (!sawDelta && !aborted && !timedOut) {
        err.acpInitFailed = true;
      }
      err.sawDelta = sawDelta;
      err.aborted = aborted;
      cleanupProc();
      await Promise.allSettled([stdoutTask, stderrTask, proc.wait()]);
      throw err;
    } finally {
      if (timer) global.clearTimeout(timer);
      if (killTimer) {
        global.clearTimeout(killTimer);
        killTimer = null;
      }
      if (signal) {
        try {
          signal.removeEventListener("abort", onAbort);
        } catch (e) {}
      }
    }
  }

  function runOpencodeAcp(opts) {
    return runAcpClient(
      Object.assign({}, opts, {
        backend: "opencode",
        acpArgs: ["acp"],
        effortConfigId: "effort",
        setPlanMode: true,
      }),
    );
  }

  async function runCodexAppServer({
    commandPath,
    fullPrompt,
    model = "",
    thinking = "",
    workdir = null,
    env = {},
    timeoutMs = 0,
    signal = null,
    onDelta = null,
    onStatus = null,
  }) {
    const Subprocess = getSubprocess();
    const launch = await prepareLaunchSpec(commandPath, ["app-server"]);
    const proc = await Subprocess.call({
      command: launch.command,
      arguments: launch.args,
      environment: env,
      environmentAppend: false,
      disclaim: !isWindows(),
      workdir,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });

    let aborted = false;
    let timedOut = false;
    let sawDelta = false;
    let closed = false;
    let nextId = 1;
    let text = "";
    let stderrText = "";
    let lastStatus = "";
    let killTimer = null;
    let turnResolve = null;
    let turnReject = null;
    const pending = new Map();

    const sendJson = async (obj) => {
      if (closed || !proc.stdin) return;
      try {
        await proc.stdin.write(JSON.stringify(obj) + "\n");
      } catch (e) {}
    };

    const rejectAll = (err) => {
      for (const [, entry] of pending.entries()) {
        try {
          entry.reject(err);
        } catch (e) {}
      }
      pending.clear();
      if (turnReject) {
        const fn = turnReject;
        turnResolve = null;
        turnReject = null;
        fn(err);
      }
    };

    const request = (method, params) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject, method });
        sendJson({ jsonrpc: "2.0", id, method, params }).catch((err) => {
          if (pending.has(id)) {
            pending.delete(id);
            reject(err);
          }
        });
      });

    const cleanupProc = () => {
      if (killTimer) return;
      closed = true;
      try {
        if (proc.stdin) proc.stdin.close().catch(() => {});
      } catch (e) {}
      killTimer = global.setTimeout(() => {
        try {
          proc.kill(500);
        } catch (e) {}
      }, 150);
    };

    const onAbort = () => {
      aborted = true;
      cleanupProc();
      const err = new Error("已取消 CLI 调用");
      err.name = "AbortError";
      rejectAll(err);
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }

    const timer =
      timeoutMs > 0
        ? global.setTimeout(() => {
            timedOut = true;
            cleanupProc();
            rejectAll(new Error(`CLI 调用超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`));
          }, timeoutMs)
        : null;

    let lineBuf = "";
    const handleLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (e) {
        return;
      }

      if (msg.id !== undefined && msg.method === undefined) {
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.error) {
          entry.reject(new Error(extractConciseCliError(msg.error.message || JSON.stringify(msg.error)) || `codex ${entry.method} 失败`));
        } else {
          entry.resolve(msg.result);
        }
        return;
      }

      if (msg.id !== undefined && msg.method && /approval/i.test(String(msg.method))) {
        sendJson({ jsonrpc: "2.0", id: msg.id, result: { decision: "decline" } });
        return;
      }

      const meth = msg.method;
      const params = msg.params || {};
      if (meth === "item/reasoning/summaryTextDelta") {
        if (lastStatus !== "thinking" && !text && onStatus) {
          lastStatus = "thinking";
          onStatus("CLI 深度思考中…");
        }
        return;
      }
      if (meth === "item/agentMessage/delta" && typeof params.delta === "string" && params.delta) {
        sawDelta = true;
        text += params.delta;
        if (onDelta) onDelta(params.delta, text);
        return;
      }
      if (meth === "item/completed" && params.item && params.item.type === "agentMessage" && !sawDelta) {
        const item = params.item;
        let fallbackTxt = "";
        if (typeof item.text === "string") {
          fallbackTxt = item.text;
        } else if (Array.isArray(item.content)) {
          fallbackTxt = item.content
            .map((c) => (typeof c === "string" ? c : c && (c.text || c.output_text) ? c.text || c.output_text : ""))
            .join("");
        }
        if (fallbackTxt) {
          text = fallbackTxt;
          if (onDelta) onDelta(fallbackTxt, text);
        }
        return;
      }
      if (meth === "turn/completed") {
        const turnErr = params.turn && params.turn.error;
        const failed = (params.turn && params.turn.status === "failed") || Boolean(turnErr);
        if (failed && turnReject) {
          const fn = turnReject;
          turnResolve = null;
          turnReject = null;
          fn(new Error(extractConciseCliError(turnErr?.message || turnErr || "Codex turn failed")));
        } else if (turnResolve) {
          const fn = turnResolve;
          turnResolve = null;
          turnReject = null;
          fn(params);
        }
        return;
      }
      if (meth === "turn/failed" || meth === "error") {
        const errMsg = extractConciseCliError(
          (params.error && (params.error.message || params.error)) || params.message || "Codex error",
        );
        if (turnReject) {
          const fn = turnReject;
          turnResolve = null;
          turnReject = null;
          fn(new Error(errMsg));
        }
      }
    };

    const stdoutTask = readStream(proc.stdout, (chunk) => {
      lineBuf += chunk;
      let nl;
      while ((nl = lineBuf.indexOf("\n")) !== -1) {
        const line = lineBuf.slice(0, nl);
        lineBuf = lineBuf.slice(nl + 1);
        handleLine(line);
      }
    }).then(() => {
      if (lineBuf.trim()) handleLine(lineBuf);
      if (pending.size > 0 || turnReject) {
        rejectAll(new Error(extractConciseCliError(stderrText) || "Codex app-server 进程提前退出"));
      }
    });

    const stderrTask = readStream(proc.stderr, (chunk) => {
      stderrText += chunk;
    });

    try {
      await request("initialize", {
        clientInfo: { name: "agent-zotero", version: "0.99.0" },
        capabilities: { experimentalApi: true },
      });
      await sendJson({ jsonrpc: "2.0", method: "initialized" });

      const threadParams = {
        approvalPolicy: "never",
        sandbox: "read-only",
        ephemeral: true,
      };
      if (model) threadParams.model = String(model).trim();
      const threadRes = await request("thread/start", threadParams);
      const threadId = (threadRes && threadRes.thread && threadRes.thread.id) || (threadRes && threadRes.threadId);
      if (!threadId) {
        const e = new Error("Codex app-server 未返回 threadId");
        e.appServerInitFailed = true;
        throw e;
      }

      const turnDonePromise = new Promise((resolve, reject) => {
        turnResolve = resolve;
        turnReject = reject;
      });

      const eff = mapEffortForBackend("codex", thinking);
      const turnParams = {
        threadId,
        input: [{ type: "text", text: fullPrompt }],
      };
      if (model) turnParams.model = String(model).trim();
      if (eff) turnParams.effort = eff;
      await request("turn/start", turnParams);

      await turnDonePromise;

      if (aborted) {
        const err = new Error("已取消 CLI 调用");
        err.name = "AbortError";
        throw err;
      }

      cleanupProc();
      await Promise.allSettled([stdoutTask, stderrTask, proc.wait()]);

      return {
        text: text.trim(),
        backend: "codex",
        command: commandPath,
        exitCode: 0,
        stderr: stderrText.trim(),
      };
    } catch (err) {
      if (!sawDelta && !aborted && !timedOut) {
        err.appServerInitFailed = true;
      }
      err.sawDelta = sawDelta;
      err.aborted = aborted;
      cleanupProc();
      await Promise.allSettled([stdoutTask, stderrTask, proc.wait()]);
      throw err;
    } finally {
      if (timer) global.clearTimeout(timer);
      if (killTimer) {
        global.clearTimeout(killTimer);
        killTimer = null;
      }
      if (signal) {
        try {
          signal.removeEventListener("abort", onAbort);
        } catch (e) {}
      }
    }
  }

  async function run({
    prompt,
    systemPrompt = "",
    prefs = {},
    backendOverride = "",
    modelOverride = undefined,
    thinkingOverride = undefined,
    onDelta = null,
    onStatus = null,
    signal = null,
    timeoutSecondsOverride = undefined,
    enableMcp = false,
    mcpConfigPath = "",
    mcpAccessMode,
  }) {
    const Subprocess = getSubprocess();
    const backend = backendOverride || prefs.cliBackend || "claude";
    const configuredCmd =
      backend === "custom"
        ? splitShellArgs(prefs.customTemplate || prefs.cliPath || "")[0]
        : (prefs.cliPath && backend === prefs.cliBackend ? prefs.cliPath : backend);

    const commandPath = await resolveExecutable(configuredCmd);
    if (!commandPath) {
      throw new Error(
        `未找到 CLI 可执行文件「${configuredCmd || backend}」。请在偏好设置中检查路径或确认已安装并登录。`,
      );
    }

    let tmpOutputFile = null;
    if (backend === "codex") {
      try {
        const tmpDir = global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache", "_tmp");
        await global.IOUtils.makeDirectory(tmpDir, { ignoreExisting: true, createAncestors: true });
        tmpOutputFile = global.PathUtils.join(
          tmpDir,
          `codex_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.txt`,
        );
      } catch (e) {
        tmpOutputFile = null;
      }
    }

    let tmpPromptFile = null;
    if ((backend === "zcode" || backend === "grok") && String(prompt || "").length + String(systemPrompt || "").length > 60000) {
      try {
        const tmpDir = global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache", "_tmp");
        await global.IOUtils.makeDirectory(tmpDir, { ignoreExisting: true, createAncestors: true });
        tmpPromptFile = global.PathUtils.join(
          tmpDir,
          `${backend}_prompt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.txt`,
        );
        const content =
          backend === "zcode" && systemPrompt
            ? `[系统要求]\n${systemPrompt.trim()}\n\n[任务内容]\n${prompt}`
            : String(prompt || "");
        await global.IOUtils.writeUTF8(tmpPromptFile, content);
      } catch (e) {
        tmpPromptFile = null;
      }
    }

    const resolveBackendPref = (overrideVal, mapJson, fallbackVal) => {
      if (overrideVal !== undefined) return String(overrideVal || "").trim();
      let map = {};
      try {
        const parsed = JSON.parse(String(mapJson || "{}"));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) map = parsed;
      } catch (e) {}
      if (Object.prototype.hasOwnProperty.call(map, backend)) {
        return String(map[backend] || "").trim();
      }
      if (Object.keys(map).length === 0 && backend === (prefs.cliBackend || "claude")) {
        return String(fallbackVal || "").trim();
      }
      return "";
    };

    const effectiveModel = resolveBackendPref(modelOverride, prefs.backendModelsJson, prefs.cliModel);
    const effectiveThinking = resolveBackendPref(thinkingOverride, prefs.backendThinkingJson, prefs.cliThinking);
    const rawMcpMode = String((typeof mcpAccessMode !== "undefined" && mcpAccessMode !== undefined) ? mcpAccessMode : (prefs.mcpAccessMode || "")).trim().toLowerCase();
    const effectiveMcpMode = rawMcpMode === "core" || rawMcpMode === "full" ? rawMcpMode : "readonly";

    const spec = tmpPromptFile
      ? backend === "grok"
        ? (() => {
            const eff = mapEffortForBackend("grok", effectiveThinking);
            const args = [
              "--prompt-file",
              tmpPromptFile,
              "--output-format",
              "stream-json",
              "--include-partial-messages",
              "--no-plan",
              "--permission-mode",
              "dontAsk",
              "--disallowed-tools",
              getGrokDisallowedTools(effectiveMcpMode).join(","),
            ];
            if (effectiveModel) args.push("-m", effectiveModel);
            if (eff) args.push("--effort", eff);
            if (systemPrompt) args.push("--system-prompt", String(systemPrompt).trim());
            args.push(...splitShellArgs(prefs.cliExtraArgs || ""));
            return {
              command: commandPath,
              args,
              stdinText: "",
              mode: "grok-stream-json",
              tmpOutputFile: null,
            };
          })()
        : {
            command: commandPath,
            args: [
              "--attach",
              tmpPromptFile,
              "-p",
              "请完整阅读附件文件并严格按其中要求作答。",
              "--mode",
              "yolo",
              "--disallowed-tools",
              getZcodeDisallowedTools(effectiveMcpMode).join(","),
              "--no-color",
              "--output-format",
              "stream-json",
              ...splitShellArgs(prefs.cliExtraArgs || ""),
            ],
            stdinText: "",
            mode: "zcode-stream-json",
            tmpOutputFile: null,
          }
      : buildCommandSpec({
          backend,
          commandPath,
          model: effectiveModel,
          thinking: effectiveThinking,
          systemPrompt,
          extraArgs: prefs.cliExtraArgs || "",
          customTemplate: backend === "custom" ? prefs.customTemplate : "",
          customUseStdin: prefs.customUseStdin,
          prompt: String(prompt || ""),
          tmpOutputFile,
          enableMcp,
          mcpConfigPath,
          mcpAccessMode: effectiveMcpMode,
        });

    // Ensure custom command resolves to absolute path too
    let resolvedCmd = (await resolveExecutable(spec.command)) || spec.command;
    // Bypass Codex's Node wrapper (which calls process.execve() into a hardened-runtime
    // native Mach-O binary and can be killed with SIGKILL/-9 under Gecko Subprocess).
    if (backend === "codex") {
      resolvedCmd = await resolveNativeCodexBinary(resolvedCmd);
    }
    const env = buildEnvironment(prefs);

    // Work in isolated tmp dir so CLI agents never pollute or read arbitrary project files
    let workdir = null;
    try {
      workdir = global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache", "_tmp");
      await global.IOUtils.makeDirectory(workdir, { ignoreExisting: true, createAncestors: true });
    } catch (e) {
      workdir = null;
    }

    const rawTimeout =
      timeoutSecondsOverride !== undefined
        ? Number(timeoutSecondsOverride)
        : prefs.timeoutSeconds !== undefined && prefs.timeoutSeconds !== null
        ? Number(prefs.timeoutSeconds)
        : 900;
    const timeoutMs =
      !Number.isFinite(rawTimeout) || rawTimeout <= 0 ? 0 : Math.max(15, rawTimeout) * 1000;

    // OpenCode `run --format json` buffers the entire reply until completion.
    // Prefer `opencode acp` (JSON-RPC 2.0 stdio) for true token-by-token streaming,
    // falling back to `opencode run` if ACP fails during startup before emitting text.
    if (backend === "opencode") {
      const fullPrompt = systemPrompt
        ? `[系统要求]\n${systemPrompt.trim()}\n\n[任务内容]\n${String(prompt || "")}`
        : String(prompt || "");
      try {
        return await runOpencodeAcp({
          commandPath: resolvedCmd,
          fullPrompt,
          model: effectiveModel,
          thinking: effectiveThinking,
          enableMcp,
          mcpConfigPath,
          mcpAccessMode: effectiveMcpMode,
          workdir,
          env,
          timeoutMs,
          signal,
          onDelta,
          onStatus,
        });
      } catch (acpErr) {
        if (!acpErr || !acpErr.acpInitFailed || acpErr.sawDelta || acpErr.aborted) {
          throw acpErr;
        }
      }
    }

    // DeepSeek Harness (`dsh`): prefer ACP with desktop/headless cordis.patch.yml
    // and explicit default provider/model injection (so it never falls back to an
    // expired official key), falling back to `dsh --profile headless --json`.
    if (backend === "dsh") {
      const fullPrompt = systemPrompt
        ? `[系统要求]\n${systemPrompt.trim()}\n\n[任务内容]\n${String(prompt || "")}`
        : String(prompt || "");
      const { patchPath, defaultProvider, defaultModel } = await readDshDefaultModelAndPatch();
      const acpArgs = ["--profile", "acp", ...(patchPath ? ["--patch", patchPath] : [])];
      let modelConfigValue = "";
      if (effectiveModel.includes("::")) {
        const idx = effectiveModel.indexOf("::");
        modelConfigValue = JSON.stringify([effectiveModel.slice(0, idx), effectiveModel.slice(idx + 2)]);
      } else if (effectiveModel && effectiveModel.startsWith("[")) {
        modelConfigValue = effectiveModel;
      } else if (effectiveModel && defaultProvider) {
        modelConfigValue = JSON.stringify([defaultProvider, effectiveModel]);
      } else if (defaultProvider && defaultModel) {
        modelConfigValue = JSON.stringify([defaultProvider, defaultModel]);
      }
      try {
        return await runAcpClient({
          backend: "dsh",
          commandPath: resolvedCmd,
          acpArgs,
          fullPrompt,
          model: effectiveModel,
          modelConfigValue,
          thinking: effectiveThinking,
          effortConfigId: "reasoning_effort",
          setPlanMode: false,
          enableMcp,
          mcpConfigPath,
          mcpAccessMode: effectiveMcpMode,
          workdir,
          env,
          timeoutMs,
          signal,
          onDelta,
          onStatus,
        });
      } catch (acpErr) {
        if (!acpErr || !acpErr.acpInitFailed || acpErr.sawDelta || acpErr.aborted) {
          throw acpErr;
        }
      }
    }

    // Codex `exec --json` emits full messages at item completion only.
    // Prefer `codex app-server` (JSON-RPC 2.0) for true token-by-token streaming,
    // falling back to `codex exec --json` if init fails before any tokens emit.
    let codexAppServerErr = "";
    if (backend === "codex") {
      const fullPrompt = systemPrompt
        ? `[系统要求]\n${systemPrompt.trim()}\n\n[任务内容]\n${String(prompt || "")}`
        : String(prompt || "");
      try {
        return await runCodexAppServer({
          commandPath: resolvedCmd,
          fullPrompt,
          model: effectiveModel,
          thinking: effectiveThinking,
          workdir,
          env,
          timeoutMs,
          signal,
          onDelta,
          onStatus,
        });
      } catch (asErr) {
        if (!asErr || !asErr.appServerInitFailed || asErr.sawDelta || asErr.aborted) {
          throw asErr;
        }
        codexAppServerErr = String(asErr.message || asErr || "");
      }
    }

    // Hermes: prefer `hermes-acp` if installed, falling back to `hermes chat --format stream-json`.
    if (backend === "hermes") {
      const hermesAcpPath = await resolveExecutable("hermes-acp");
      if (hermesAcpPath) {
        const fullPrompt = systemPrompt
          ? `[系统要求]\n${systemPrompt.trim()}\n\n[任务内容]\n${String(prompt || "")}`
          : String(prompt || "");
        try {
          return await runAcpClient({
            backend: "hermes",
            commandPath: hermesAcpPath,
            acpArgs: [],
            fullPrompt,
            model: effectiveModel,
            thinking: effectiveThinking,
            effortConfigId: "effort",
            setPlanMode: false,
            enableMcp,
            mcpConfigPath,
            mcpAccessMode: effectiveMcpMode,
            workdir,
            env,
            timeoutMs,
            signal,
            onDelta,
            onStatus,
          });
        } catch (acpErr) {
          if (!acpErr || !acpErr.acpInitFailed || acpErr.sawDelta || acpErr.aborted) {
            throw acpErr;
          }
        }
      }
    }

    const launch = await prepareLaunchSpec(resolvedCmd, spec.args);
    const proc = await Subprocess.call({
      command: launch.command,
      arguments: launch.args,
      environment: env,
      environmentAppend: backend !== "codex",
      disclaim: !isWindows() && backend === "codex",
      workdir,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });

    let aborted = false;
    let timedOut = false;
    let completionKillTimer = null;
    const onAbort = () => {
      aborted = true;
      try {
        proc.kill(500);
      } catch (e) {}
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
      } else {
        signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    const timer =
      timeoutMs > 0
        ? global.setTimeout(() => {
            timedOut = true;
            try {
              proc.kill(500);
            } catch (e) {}
          }, timeoutMs)
        : null;

    const state = { text: "", sawDelta: false, error: "", status: "", thinkingChars: 0, completed: false };
    let lineBuf = "";
    let stderrText = "";

    const handleStdoutChunk = (chunk) => {
      if (spec.mode === "plain") {
        state.text += chunk;
        if (onDelta) onDelta(chunk, state.text);
        return;
      }
      lineBuf += chunk;
      let nl;
      while ((nl = lineBuf.indexOf("\n")) !== -1) {
        const line = lineBuf.slice(0, nl);
        lineBuf = lineBuf.slice(nl + 1);
        const prevStatus = state.status;
        const delta = parseStreamLine(spec.mode, line, state);
        if (state.status && state.status !== prevStatus && onStatus && !state.text) {
          if (state.status.startsWith("calling:")) {
            const tool = state.status.slice("calling:".length);
            const label = tool.includes("zotero")
              ? "正在通过 zotero-agent 检索文献…"
              : `正在调用工具 ${tool.replace(/^mcp__[^_]+__/, "")}…`;
            onStatus(label);
          } else {
            onStatus(state.status === "thinking" ? "CLI 深度思考中…" : "正在连接模型…");
          }
        }
        if (delta && onDelta) onDelta(delta, state.text);
        // Some CLIs (codex / agy / pi / opencode) linger after emitting completion or fatal result,
        // especially when holding MCP stdio child processes open.
        if (
          (state.completed || (spec.mode === "agy-stream-json" && state.error)) &&
          [
            "codex-jsonl",
            "agy-stream-json",
            "pi-json",
            "opencode-json",
            "zcode-stream-json",
            "dsh-headless-json",
            "grok-stream-json",
            "hermes-stream-json",
          ].includes(spec.mode) &&
          !completionKillTimer
        ) {
          completionKillTimer = global.setTimeout(() => {
            try {
              proc.kill(500);
            } catch (e) {}
          }, 800);
        }
      }
    };

    try {
      await Promise.all([
        writeStdin(proc, spec.stdinText),
        readStream(proc.stdout, handleStdoutChunk),
        readStream(proc.stderr, (chunk) => {
          stderrText += chunk;
        }),
      ]);

      // Flush trailing JSONL line
      if (lineBuf.trim() && spec.mode !== "plain") {
        const delta = parseStreamLine(spec.mode, lineBuf, state);
        if (delta && onDelta) onDelta(delta, state.text);
      }

      const waitRes = await proc.wait();
      if (completionKillTimer) {
        global.clearTimeout(completionKillTimer);
        completionKillTimer = null;
      }

      if (tmpOutputFile) {
        try {
          if (await global.IOUtils.exists(tmpOutputFile)) {
            const fileText = (await global.IOUtils.readUTF8(tmpOutputFile)).trim();
            if (fileText && (!state.text.trim() || fileText.length > state.text.trim().length)) {
              const prev = state.text;
              state.text = fileText;
              if (onDelta && !prev.trim()) onDelta(fileText, fileText);
            }
          }
        } catch (e) {}
      }

      if (aborted) {
        const err = new Error("已取消 CLI 调用");
        err.name = "AbortError";
        throw err;
      }
      if (timedOut && !(state.completed && state.text.trim())) {
        throw new Error(`CLI 调用超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`);
      }

      const exitCode = state.completed && state.text.trim() ? 0 : (waitRes ? waitRes.exitCode : 0);
      if (state.error) {
        throw new Error(state.error);
      }
      if (exitCode !== 0 && !state.text.trim()) {
        const detail = extractConciseCliError(stderrText) || stderrText.trim().slice(0, 600) || codexAppServerErr;
        throw new Error(`CLI 退出异常（code ${exitCode}）${detail ? ": " + detail : ""}`);
      }
      if (!state.text.trim() && stderrText.trim()) {
        const cleanedErr = stderrText
          .replace(/^ZCode Built-in skipped[^\n]*$/gim, "")
          .trim();
        if (cleanedErr) {
          throw new Error(`CLI 未返回正文：${cleanedErr.slice(0, 600)}`);
        }
        throw new Error("CLI 未返回正文（可能被工具权限或中断策略终止，请重试或切换 Agent）");
      }
      return {
        text: state.text.trim(),
        backend,
        command: resolvedCmd,
        exitCode,
        stderr: stderrText.trim(),
      };
    } finally {
      if (timer) global.clearTimeout(timer);
      if (completionKillTimer) {
        global.clearTimeout(completionKillTimer);
        completionKillTimer = null;
      }
      if (signal) {
        try {
          signal.removeEventListener("abort", onAbort);
        } catch (e) {}
      }
      if (tmpOutputFile) {
        try {
          if (await global.IOUtils.exists(tmpOutputFile)) {
            await global.IOUtils.remove(tmpOutputFile);
          }
        } catch (e) {}
      }
      if (tmpPromptFile) {
        try {
          if (await global.IOUtils.exists(tmpPromptFile)) {
            await global.IOUtils.remove(tmpPromptFile);
          }
        } catch (e) {}
      }
    }
  }

  async function runRawProcess({ command, args = [], workdir = null, timeoutMs = 120000 }) {
    const Subprocess = getSubprocess();
    const resolved = (await resolveExecutable(command)) || command;
    const launch = await prepareLaunchSpec(resolved, args);
    const proc = await Subprocess.call({
      command: launch.command,
      arguments: launch.args,
      environment: buildEnvironment({}),
      workdir,
      stdout: "pipe",
      stderr: "pipe",
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = global.setTimeout(() => {
      timedOut = true;
      try {
        proc.kill(500);
      } catch (e) {}
    }, timeoutMs);

    try {
      await Promise.all([
        readStream(proc.stdout, (c) => (stdout += c)),
        readStream(proc.stderr, (c) => (stderr += c)),
      ]);
      const res = await proc.wait();
      if (timedOut) throw new Error(`命令执行超时：${command}`);
      return { exitCode: res ? res.exitCode : 0, stdout, stderr };
    } finally {
      if (timer) global.clearTimeout(timer);
    }
  }

  const exported = {
    READONLY_ZOTERO_MCP_TOOLS,
    ZCODE_DISALLOWED_TOOLS,
    getAllowedZoteroMcpTools,
    getDisallowedZoteroMcpTools,
    getZcodeDisallowedTools,
    getGrokDisallowedTools,
    isAllowedZoteroAcpTool,
    THINKING_LEVELS_BY_BACKEND,
    getThinkingOptions,
    normalizeEffortLevel,
    stripJsoncComments,
    mapEffortForBackend,
    scanBackendBinding,
    listModels,
    getSearchPaths,
    buildEnvironment,
    resolveExecutable,
    resolveNativeCodexBinary,
    prepareLaunchSpec,
    splitShellArgs,
    buildCommandSpec,
    parseClaudeLine,
    parseCodexLine,
    parsePiLine,
    parseAgyLine,
    parseOpencodeLine,
    parseZcodeStreamLine,
    parseDshHeadlessLine,
    parseGrokLine,
    parseHermesLine,
    parseStreamLine,
    parseDshYamlModels,
    parseOmpConfigYaml,
    parseOmpModelsYaml,
    readClaudeSettingsInfo,
    readClaudeSettingsModels,
    readCodexSettingsInfo,
    readCodexSettingsModels,
    readZcodeSettingsInfo,
    readZcodeSettingsModels,
    readDshSettingsInfo,
    readDshSettingsModels,
    readGrokSettingsInfo,
    readGrokSettingsModels,
    readPiLikeSettingsInfo,
    readOpencodeSettingsInfo,
    readHermesSettingsInfo,
    readWorkbuddySettingsInfo,
    runAcpClient,
    runOpencodeAcp,
    runCodexAppServer,
    extractConciseCliError,
    detectCLIs,
    detectDesktopApps,
    run,
    runRawProcess,
  };
  global.CLICompanionRunner = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
