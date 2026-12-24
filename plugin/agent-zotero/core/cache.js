/* CLI Companion Reader — Persistent Local Cache (IOUtils / PathUtils) */

(function (global) {
  "use strict";

  function getRootDir() {
    return global.PathUtils.join(global.Zotero.Profile.dir, "agent-zotero-cache");
  }

  function sanitizeKey(key) {
    return String(key || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_");
  }

  function getItemDir(itemKey) {
    return global.PathUtils.join(getRootDir(), sanitizeKey(itemKey));
  }

  function getFiguresDir(itemKey) {
    return global.PathUtils.join(getItemDir(itemKey), "figures");
  }

  async function ensureDir(path) {
    await global.IOUtils.makeDirectory(path, { ignoreExisting: true, createAncestors: true });
    return path;
  }

  async function readJSON(itemKey, filename, fallback = null) {
    try {
      const path = global.PathUtils.join(getItemDir(itemKey), filename);
      const exists = await global.IOUtils.exists(path);
      if (!exists) return fallback;
      const raw = await global.IOUtils.readUTF8(path);
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  async function writeJSON(itemKey, filename, data) {
    const dir = await ensureDir(getItemDir(itemKey));
    const path = global.PathUtils.join(dir, filename);
    await global.IOUtils.writeUTF8(path, JSON.stringify(data, null, 2));
    return path;
  }

  async function clearItem(itemKey) {
    const dir = getItemDir(itemKey);
    try {
      if (await global.IOUtils.exists(dir)) {
        await global.IOUtils.remove(dir, { recursive: true });
      }
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  async function clearAll() {
    const dir = getRootDir();
    try {
      if (await global.IOUtils.exists(dir)) {
        await global.IOUtils.remove(dir, { recursive: true });
      }
      await ensureDir(dir);
    } catch (e) {
      global.Zotero.logError(e);
    }
  }

  async function getStats() {
    const dir = getRootDir();
    try {
      if (!(await global.IOUtils.exists(dir))) {
        return { items: 0, dir };
      }
      const children = await global.IOUtils.getChildren(dir);
      return { items: children.length, dir };
    } catch (e) {
      return { items: 0, dir };
    }
  }

  const exported = {
    getRootDir,
    getItemDir,
    getFiguresDir,
    ensureDir,
    readJSON,
    writeJSON,
    clearItem,
    clearAll,
    getStats,
  };
  global.CLICompanionCache = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
