/* Agent-Zotero — Preferences Wrapper */

(function (global) {
  "use strict";

  const constants =
    global.CLICompanionConstants ||
    (typeof require !== "undefined" ? require("./constants.js") : {});

  const { PREF_PREFIX, DEFAULT_PREFS } = constants;

  function get(key, fallback) {
    const def =
      fallback !== undefined
        ? fallback
        : Object.prototype.hasOwnProperty.call(DEFAULT_PREFS, key)
        ? DEFAULT_PREFS[key]
        : undefined;
    try {
      const val = global.Zotero.Prefs.get(PREF_PREFIX + key, true);
      if (val === undefined || val === null) return def;
      return val;
    } catch (e) {
      return def;
    }
  }

  function set(key, value) {
    global.Zotero.Prefs.set(PREF_PREFIX + key, value, true);
  }

  function getAll() {
    const out = {};
    for (const [k, v] of Object.entries(DEFAULT_PREFS)) {
      out[k] = get(k, v);
    }
    return out;
  }

  function ensureDefaults() {
    for (const [k, v] of Object.entries(DEFAULT_PREFS)) {
      try {
        const cur = global.Zotero.Prefs.get(PREF_PREFIX + k, true);
        if (cur === undefined || cur === null) {
          global.Zotero.Prefs.set(PREF_PREFIX + k, v, true);
        }
      } catch (e) {}
    }
    // One-time migration: turn on MinerU OCR by default for installs that had legacy mineruIsOcr=false
    try {
      const migrated = global.Zotero.Prefs.get(PREF_PREFIX + "mineruIsOcrMigratedV1", true);
      if (!migrated) {
        global.Zotero.Prefs.set(PREF_PREFIX + "mineruIsOcr", true, true);
        try {
          global.Zotero.Prefs.set("zotero-agent-mcp.mineruIsOcr", true);
        } catch (e) {}
        global.Zotero.Prefs.set(PREF_PREFIX + "mineruIsOcrMigratedV1", true, true);
      }
    } catch (e) {}
  }

  function resetAll() {
    for (const [k, v] of Object.entries(DEFAULT_PREFS)) {
      try {
        global.Zotero.Prefs.set(PREF_PREFIX + k, v, true);
      } catch (e) {}
    }
  }

  const exported = { PREF_PREFIX, get, set, getAll, ensureDefaults, resetAll };
  global.CLICompanionPrefs = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
