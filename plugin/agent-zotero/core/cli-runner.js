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

  function getHomeDir() {
    try {
      const env = getEnvService();
      const home = env ? env.get("HOME") || env.get("USERPROFILE") : "";
      if (home) return home;
    } catch (e) {}
    try {
      return global.PathUtils.profileDir
        ? global.PathUtils.parent(global.PathUtils.parent(global.PathUtils.parent(global.PathUtils.profileDir)))
        : "";
    } catch (e) {}
    return "";
  }

  function getSearchPaths() {
    const dirs = [];
    const seen = new Set();
    const add = (d) => {
      if (!d) return;
      const clean = d.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        dirs.push(clean);
      }
    };

    const env = getEnvService();
    const curPath = env ? env.get("PATH") : "";
    if (curPath) {
      for (const p of curPath.split(":")) add(p);
    }

    const home = getHomeDir();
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
    return dirs;
  }

  function buildEnvironment(prefs = {}) {
    const envSvc = getEnvService();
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
    ];
    if (envSvc) {
      for (const k of keepKeys) {
        const v = envSvc.get(k);
        if (v) env[k] = v;
      }
    }
    env.PATH = getSearchPaths().join(":");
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

  async function resolveExecutable(nameOrPath) {
    const raw = String(nameOrPath || "").trim();
    if (!raw) return null;

    if (raw.includes("/")) {
      try {
        if (await global.IOUtils.exists(raw)) return raw;
      } catch (e) {}
      return null;
    }

    const dirs = getSearchPaths();
    for (const dir of dirs) {
      const candidate = `${dir.replace(/\/+$/, "")}/${raw}`;
      try {
        if (await global.IOUtils.exists(candidate)) {
          return candidate;
        }
      } catch (e) {}
    }

    // Fallback to Subprocess.pathSearch
    try {
      const Subprocess = getSubprocess();
      if (typeof Subprocess.pathSearch === "function") {
        return await Subprocess.pathSearch(raw, { PATH: dirs.join(":") });
      }
    } catch (e) {}
    return null;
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

  const THINKING_LEVELS_BY_BACKEND = {
    claude: ["", "low", "medium", "high", "xhigh", "max"],
    codex: ["", "low", "medium", "high", "xhigh"],
    pi: ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
    omp: ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
    agy: ["", "off", "low", "medium", "high", "xhigh", "max"],
  };

  function getThinkingOptions(backend) {
    return THINKING_LEVELS_BY_BACKEND[backend] || [""];
  }

  const BUILTIN_MODELS_BY_BACKEND = {
    claude: ["sonnet", "opus", "haiku", "claude-sonnet-4-6", "claude-opus-4-6"],
    codex: ["gpt-5", "gpt-5-codex", "o3", "o4-mini"],
    gemini: ["gemini-2.5-pro", "gemini-2.5-flash"],
  };

  const _modelListCache = new Map(); // backend -> { ts, models }

  async function readClaudeSettingsModels() {
    const items = [];
    const seen = new Set();
    const seenBase = new Set();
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
      const cfgDir = (envSvc && envSvc.get("CLAUDE_CONFIG_DIR")) || (home ? `${home}/.claude` : "");
      if (!cfgDir || !global.IOUtils?.readUTF8 || !global.IOUtils?.exists) return items;

      for (const fname of ["settings.json", "settings.local.json"]) {
        const fp = global.PathUtils?.join ? global.PathUtils.join(cfgDir, fname) : `${cfgDir}/${fname}`;
        if (!(await global.IOUtils.exists(fp))) continue;
        let data = null;
        try {
          data = JSON.parse(await global.IOUtils.readUTF8(fp));
        } catch (e) {
          continue;
        }
        if (!data || typeof data !== "object") continue;

        // 1. Gateway pickers (e.g. Magpie writes modelPicker.options)
        if (data.modelPicker && Array.isArray(data.modelPicker.options)) {
          for (const opt of data.modelPicker.options) {
            if (!opt) continue;
            const id = opt.model || opt.id || opt.value || "";
            const label = opt.label || opt.name || "";
            push(id, label, false);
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
        // 5. Env override model vars
        if (data.env && data.env.ANTHROPIC_MODEL) {
          push(data.env.ANTHROPIC_MODEL, "", true);
        }
      }
    } catch (e) {}
    return items;
  }

  async function readCodexSettingsModels() {
    const items = [];
    const seen = new Set();
    const push = (id, label = "") => {
      const clean = String(id || "").trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      items.push({ id: clean, label: String(label || clean).trim() });
    };

    try {
      const envSvc = getEnvService();
      const home = getHomeDir();
      const cfgDir = (envSvc && envSvc.get("CODEX_HOME")) || (home ? `${home}/.codex` : "");
      if (!cfgDir || !global.IOUtils?.readUTF8 || !global.IOUtils?.exists) return items;

      let configuredModel = "";
      let catalogPath = "";
      const tomlPath = global.PathUtils?.join ? global.PathUtils.join(cfgDir, "config.toml") : `${cfgDir}/config.toml`;
      if (await global.IOUtils.exists(tomlPath)) {
        const toml = await global.IOUtils.readUTF8(tomlPath);
        for (const rawLine of String(toml || "").split(/\r?\n/)) {
          const line = rawLine.trim();
          if (line.startsWith("[")) break; // top-level keys only
          if (!line || line.startsWith("#")) continue;
          const mm = line.match(/^model\s*=\s*"([^"]+)"/);
          if (mm && !configuredModel) configuredModel = mm[1].trim();
          const cm = line.match(/^model_catalog_json\s*=\s*"([^"]+)"/);
          if (cm && !catalogPath) catalogPath = cm[1].trim();
        }
      }

      if (configuredModel) push(configuredModel, configuredModel);

      const candidateFiles = [];
      if (catalogPath) candidateFiles.push(catalogPath);
      candidateFiles.push(
        global.PathUtils?.join ? global.PathUtils.join(cfgDir, "models_cache.json") : `${cfgDir}/models_cache.json`,
      );

      for (const fp of candidateFiles) {
        if (!fp || !(await global.IOUtils.exists(fp))) continue;
        try {
          const parsed = JSON.parse(await global.IOUtils.readUTF8(fp));
          const list = Array.isArray(parsed?.models) ? parsed.models : Array.isArray(parsed) ? parsed : [];
          let added = 0;
          for (const m of list) {
            if (!m || typeof m !== "object") continue;
            const slug = String(m.slug || m.id || m.model || "").trim();
            if (!slug) continue;
            if (m.visibility === "hide" && slug !== configuredModel) continue;
            const label = String(m.display_name || m.displayName || m.name || slug).trim();
            push(slug, label);
            added++;
          }
          // Prefer catalog file (e.g. magpie-desktop-models.json) when it yields visible entries
          if (added > 0 && fp === catalogPath) break;
        } catch (e) {}
      }
    } catch (e) {}
    return items;
  }

  async function listModels(backend, prefs = {}) {
    const id = backend || prefs.cliBackend || "claude";
    const cached = _modelListCache.get(id);
    if (cached && Date.now() - cached.ts < 5 * 60 * 1000 && cached.models.length) {
      return cached.models;
    }

    const fallback = BUILTIN_MODELS_BY_BACKEND[id] || [];
    if (id === "claude") {
      const gwModels = await readClaudeSettingsModels();
      if (gwModels.length) {
        const merged = gwModels.slice();
        const seen = new Set(gwModels.map((m) => m.id));
        for (const f of fallback) {
          if (!seen.has(f)) {
            seen.add(f);
            merged.push({ id: f, label: f });
          }
        }
        _modelListCache.set(id, { ts: Date.now(), models: merged });
        return merged;
      }
      return fallback;
    }

    if (id === "codex") {
      const cxModels = await readCodexSettingsModels();
      if (cxModels.length) {
        _modelListCache.set(id, { ts: Date.now(), models: cxModels });
        return cxModels;
      }
      return fallback;
    }

    if (id !== "pi" && id !== "omp" && id !== "agy" && id !== "opencode") {
      return fallback;
    }

    try {
      const bin = await resolveExecutable(id);
      if (!bin) return fallback;
      const args = id === "pi" || id === "omp" ? ["--list-models"] : ["models"];
      const res = await runRawProcess({ command: bin, args, timeoutMs: 12000 });
      if (res.exitCode !== 0 && !res.stdout.trim()) return fallback;
      const models = [];
      const seen = new Set();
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
        if (modelId && !seen.has(modelId)) {
          seen.add(modelId);
          models.push(label ? { id: modelId, label } : modelId);
        }
      }
      if (models.length) {
        _modelListCache.set(id, { ts: Date.now(), models });
        return models;
      }
    } catch (e) {}
    return fallback;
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
    if (backend === "agy") {
      if (t === "off") return "none";
      if (t === "minimal") return "low";
      return ["none", "low", "medium", "high", "xhigh", "max"].includes(t) ? t : "";
    }
    if (backend === "pi" || backend === "omp") {
      return ["off", "minimal", "low", "medium", "high", "xhigh", "max"].includes(t) ? t : "";
    }
    return "";
  }

  function buildCommandSpec({ backend, commandPath, model, thinking = "", systemPrompt, extraArgs, customTemplate, customUseStdin, prompt, tmpOutputFile, enableMcp = false, mcpConfigPath = "" }) {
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
      args.push("--tools", "");
      if (enableMcp && mcpConfigPath) {
        args.push("--allowedTools", READONLY_ZOTERO_MCP_TOOLS.join(","));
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
      const hasEmbeddedEffort = /(?:^|[-_])(none|low|medium|high|xhigh|max)$/i.test(String(model || "").trim());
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
      const args = ["-p", fullPrompt, "--mode", "plan", "--no-color"];
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: "",
        mode: "plain",
        tmpOutputFile: null,
      };
    }

    if (backend === "gemini") {
      const args = [];
      if (model) args.push("-m", String(model).trim());
      args.push(...extra);
      return {
        command: commandPath,
        args,
        stdinText: fullPrompt,
        mode: "plain",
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

  function parseStreamLine(mode, line, state) {
    if (mode === "claude-stream-json") return parseClaudeLine(line, state);
    if (mode === "codex-jsonl") return parseCodexLine(line, state);
    if (mode === "pi-json") return parsePiLine(line, state);
    if (mode === "agy-stream-json") return parseAgyLine(line, state);
    if (mode === "opencode-json") return parseOpencodeLine(line, state);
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
        "gemini",
        "pi",
        "opencode",
        "omp",
        "zcode",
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
    if (backend === "zcode" && String(prompt || "").length + String(systemPrompt || "").length > 60000) {
      try {
        const tmpDir = global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache", "_tmp");
        await global.IOUtils.makeDirectory(tmpDir, { ignoreExisting: true, createAncestors: true });
        tmpPromptFile = global.PathUtils.join(
          tmpDir,
          `zcode_prompt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.txt`,
        );
        const content = systemPrompt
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

    const spec = tmpPromptFile
      ? {
          command: commandPath,
          args: ["--attach", tmpPromptFile, "-p", "请完整阅读附件文件并严格按其中要求作答。", "--mode", "plan", "--no-color", ...splitShellArgs(prefs.cliExtraArgs || "")],
          stdinText: "",
          mode: "plain",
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
        });

    // Ensure custom command resolves to absolute path too
    const resolvedCmd = (await resolveExecutable(spec.command)) || spec.command;
    const env = buildEnvironment(prefs);

    // Work in isolated tmp dir so CLI agents never pollute or read arbitrary project files
    let workdir = null;
    try {
      workdir = global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache", "_tmp");
      await global.IOUtils.makeDirectory(workdir, { ignoreExisting: true, createAncestors: true });
    } catch (e) {
      workdir = null;
    }

    const proc = await Subprocess.call({
      command: resolvedCmd,
      arguments: spec.args,
      environment: env,
      environmentAppend: true,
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
        proc.kill(15);
      } catch (e) {}
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
      } else {
        signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    const rawTimeout =
      timeoutSecondsOverride !== undefined
        ? Number(timeoutSecondsOverride)
        : prefs.timeoutSeconds !== undefined && prefs.timeoutSeconds !== null
        ? Number(prefs.timeoutSeconds)
        : 900;
    const timeoutMs =
      !Number.isFinite(rawTimeout) || rawTimeout <= 0 ? 0 : Math.max(15, rawTimeout) * 1000;
    const timer =
      timeoutMs > 0
        ? global.setTimeout(() => {
            timedOut = true;
            try {
              proc.kill(15);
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
          ["codex-jsonl", "agy-stream-json", "pi-json", "opencode-json"].includes(spec.mode) &&
          !completionKillTimer
        ) {
          completionKillTimer = global.setTimeout(() => {
            try {
              proc.kill(15);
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
        const detail = stderrText.trim().slice(0, 600);
        throw new Error(`CLI 退出异常（code ${exitCode}）${detail ? ": " + detail : ""}`);
      }
      if (!state.text.trim() && stderrText.trim()) {
        throw new Error(`CLI 未返回正文：${stderrText.trim().slice(0, 600)}`);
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
    const proc = await Subprocess.call({
      command: resolved,
      arguments: args,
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
        proc.kill(15);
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
    THINKING_LEVELS_BY_BACKEND,
    getThinkingOptions,
    mapEffortForBackend,
    listModels,
    getSearchPaths,
    buildEnvironment,
    resolveExecutable,
    splitShellArgs,
    buildCommandSpec,
    parseClaudeLine,
    parseCodexLine,
    parsePiLine,
    parseAgyLine,
    parseOpencodeLine,
    detectCLIs,
    run,
    runRawProcess,
  };
  global.CLICompanionRunner = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
