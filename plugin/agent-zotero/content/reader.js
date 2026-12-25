/* CLI Companion Reader — Bilingual Markdown Comparison Tab Controller */

(function () {
  "use strict";

  const state = {
    bridge: null,
    md: null,
    doc: null,
    translations: {},
    glossary: [],
    annotations: [],
    prefs: {},
    presets: {},
    quickPrompts: [],
    detected: {},
    title: "",
    viewMode: "stacked",
    fontSize: 16,
    trScale: 100,
    lineHeight: 1.8,
    sideWidthPct: 96,
    stackWidthPct: 78,
    sidePadding: 20,
    paraSpacing: 12,
    stackGap: 8,
    colGap: 28,
    drawerWidth: 380,
    translating: false,
    jumpHighlightTimer: null,
    modeAnimSeq: 0,
    modeAnimTimer: null,
    outlineAnimSeq: 0,
    outlineAnimTimer: null,
    pendingResizeFlip: null,
    searchQuery: "",
    searchMatches: [],
    searchIndex: -1,
    bottomNavScrollRaf: 0,
  };

  const APPEARANCE_DEFAULTS = {
    defaultFontSize: 24,
    readerTrScale: 100,
    readerLineHeight: 1.8,
    readerSideWidthPct: 96,
    readerStackWidthPct: 78,
    readerSidePadding: 20,
    readerParaSpacing: 12,
    readerStackGap: 8,
    readerColGap: 20,
    agentPanelWidth: 380,
    readerAlign: "left",
  };

  const clampNum = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg, duration = 2600) {
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, duration);
  }

  function renderMdSafe(text) {
    if (state.md && typeof state.md.renderMarkdown === "function") {
      return state.md.renderMarkdown(text || "", { citeMode: "none" });
    }
    return String(text || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  }

  function syncSegThumb(animate = true) {
    const seg = $("view-mode-seg");
    if (!seg) return;
    const active = seg.querySelector("button.active");
    if (!active || active.offsetWidth <= 0) return;
    let thumb = seg.querySelector(".zr-seg-thumb");
    if (!thumb) {
      thumb = document.createElement("span");
      thumb.className = "zr-seg-thumb";
      thumb.setAttribute("aria-hidden", "true");
      seg.insertBefore(thumb, seg.firstChild);
      seg.classList.add("has-thumb");
    }
    if (!animate) {
      const prev = thumb.style.transition;
      thumb.style.transition = "none";
      thumb.style.width = `${active.offsetWidth}px`;
      thumb.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
      void thumb.offsetWidth;
      thumb.style.transition = prev;
    } else {
      thumb.style.width = `${active.offsetWidth}px`;
      thumb.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
    }
  }

  function clearModeAnimStyles() {
    if (state.modeAnimTimer) {
      clearTimeout(state.modeAnimTimer);
      state.modeAnimTimer = null;
    }
    document.querySelectorAll(".cc-col[data-flip-active], .zr-ol-src[data-flip-active], .zr-ol-tr[data-flip-active]").forEach((el) => {
      el.style.transition = "";
      el.style.transform = "";
      el.style.opacity = "";
      el.style.willChange = "";
      delete el.dataset.flipActive;
    });
  }

  function applyViewMode(mode, persist = true, animate = false) {
    const valid = ["stacked", "side-by-side", "source", "target"].includes(mode) ? mode : "stacked";
    const prevMode = state.viewMode;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const main = $("reader-main");
    const shouldAnimate = Boolean(animate && prevMode && prevMode !== valid && main && !reduceMotion);

    state.viewMode = valid;
    if (persist && state.bridge) state.bridge.setPref("defaultViewMode", valid);

    if (!shouldAnimate) {
      clearModeAnimStyles();
      document.body.className = `mode-${valid}`;
      document.querySelectorAll(".zr-seg button[data-mode]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mode === valid);
      });
      syncSegThumb(false);
      syncWidthControls();
      return;
    }

    // Viewport-scoped FLIP character-glide animation
    const mySeq = ++state.modeAnimSeq;
    clearModeAnimStyles();
    const mainRect = main.getBoundingClientRect();
    const padY = 500;
    const blocks = Array.from(document.querySelectorAll(".cc-block"));
    let anchorBlock = null;
    let anchorOffset = 0;
    const nearBlocks = [];
    const firstRects = new Map();

    for (const blk of blocks) {
      const r = blk.getBoundingClientRect();
      if (r.height <= 0) continue;
      if (!anchorBlock && r.bottom > mainRect.top + 32) {
        anchorBlock = blk;
        anchorOffset = r.top - mainRect.top;
      }
      if (r.bottom >= mainRect.top - padY && r.top <= mainRect.bottom + padY) {
        nearBlocks.push(blk);
        blk.querySelectorAll(".cc-col-src, .cc-col-dst").forEach((col) => {
          const cr = col.getBoundingClientRect();
          if (cr.width > 0 && cr.height > 0) firstRects.set(col, cr);
        });
      }
    }

    const outlinePane = $("outline-pane");
    const outlineEls =
      outlinePane && !outlinePane.classList.contains("collapsed")
        ? Array.from(outlinePane.querySelectorAll(".zr-ol-src, .zr-ol-tr"))
        : [];
    for (const el of outlineEls) {
      const er = el.getBoundingClientRect();
      if (er.width > 0 && er.height > 0) firstRects.set(el, er);
    }

    // Switch layout class (LAST state)
    document.body.className = `mode-${valid}`;
    document.querySelectorAll(".zr-seg button[data-mode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === valid);
    });
    syncSegThumb(true);
    syncWidthControls();

    // Keep the paragraph the user is reading anchored in view
    if (anchorBlock) {
      const afterRect = anchorBlock.getBoundingClientRect();
      if (afterRect.height > 0) {
        main.scrollTop += Math.round(afterRect.top - (mainRect.top + anchorOffset));
      }
    }

    const animated = [];
    const clampDelta = (v, lim) => Math.max(-lim, Math.min(lim, v));

    for (const blk of nearBlocks) {
      blk.querySelectorAll(".cc-col-src, .cc-col-dst").forEach((col) => {
        const last = col.getBoundingClientRect();
        if (last.width <= 0 || last.height <= 0) return;
        const first = firstRects.get(col);
        const isSrc = col.classList.contains("cc-col-src");
        col.dataset.flipActive = "1";
        col.style.transition = "none";
        if (first) {
          const dx = clampDelta(first.left - last.left, 900);
          const dy = clampDelta(first.top - last.top, 600);
          if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
            delete col.dataset.flipActive;
            col.style.transition = "";
            return;
          }
          col.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
          col.style.willChange = "transform";
        } else {
          let ex = 0;
          let ey = 0;
          if (valid === "side-by-side") ex = isSrc ? -28 : 28;
          else if (prevMode === "source" && valid === "target") ex = 28;
          else if (prevMode === "target" && valid === "source") ex = -28;
          else ey = 14;
          col.style.opacity = "0";
          col.style.transform = `translate3d(${ex}px, ${ey}px, 0)`;
          col.style.willChange = "transform, opacity";
        }
        animated.push(col);
      });
    }

    for (const el of outlineEls) {
      const last = el.getBoundingClientRect();
      if (last.width <= 0 || last.height <= 0) continue;
      const first = firstRects.get(el);
      const isSrc = el.classList.contains("zr-ol-src");
      el.dataset.flipActive = "1";
      el.style.transition = "none";
      if (first) {
        const dx = clampDelta(first.left - last.left, 240);
        const dy = clampDelta(first.top - last.top, 240);
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
          delete el.dataset.flipActive;
          el.style.transition = "";
          continue;
        }
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        el.style.willChange = "transform";
      } else {
        const ey = valid === "stacked" || valid === "side-by-side" ? 8 : 0;
        const ex = ey ? 0 : prevMode === "source" && valid === "target" ? 12 : -12;
        el.style.opacity = "0";
        el.style.transform = `translate3d(${ex}px, ${ey}px, 0)`;
        el.style.willChange = "transform, opacity";
      }
      animated.push(el);
    }

    if (!animated.length) return;
    void main.offsetHeight;
    requestAnimationFrame(() => {
      if (mySeq !== state.modeAnimSeq) return;
      for (const col of animated) {
        col.style.transition =
          "transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 340ms cubic-bezier(0.22, 1, 0.36, 1)";
        col.style.transform = "translate3d(0, 0, 0)";
        col.style.opacity = "1";
      }
      state.modeAnimTimer = setTimeout(() => {
        if (mySeq !== state.modeAnimSeq) return;
        clearModeAnimStyles();
        if (state.searchQuery) applySearchFilter(state.searchQuery, { preserveIndex: true });
      }, 460);
    });
  }

  function getCurrentVisiblePage() {
    const main = $("reader-main");
    if (!main) return 1;
    const mainTop = main.getBoundingClientRect().top + 16;
    const cards = main.querySelectorAll(".cc-block");
    for (const card of cards) {
      const r = card.getBoundingClientRect();
      if (r.height > 0 && r.bottom > mainTop) {
        const pgBtn = card.querySelector(".cc-page-ref");
        const p = pgBtn && pgBtn.dataset ? parseInt(pgBtn.dataset.page, 10) : 0;
        if (p > 0) return p;
      }
    }
    return 1;
  }

  function currentWidthPct() {
    return state.viewMode === "side-by-side" ? state.sideWidthPct : state.stackWidthPct;
  }

  function syncWidthControls() {
    const pct = currentWidthPct();
    const rng = $("range-width");
    const lbl = $("val-width");
    if (rng) rng.value = String(pct);
    if (lbl) lbl.textContent = `${pct}%`;
    document.querySelectorAll("[data-width-preset]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.widthPreset) === pct);
    });
  }

  function applyContentWidth(pct, persist = true) {
    const next = Math.round(clampNum(pct, 40, 100, state.viewMode === "side-by-side" ? 96 : 78));
    if (state.viewMode === "side-by-side") {
      state.sideWidthPct = next;
      document.documentElement.style.setProperty("--side-width", `${next}%`);
      if (persist && state.bridge) state.bridge.setPref("readerSideWidthPct", next);
    } else {
      state.stackWidthPct = next;
      document.documentElement.style.setProperty("--stack-width", `${next}%`);
      if (persist && state.bridge) state.bridge.setPref("readerStackWidthPct", next);
    }
    syncWidthControls();
  }

  function applySidePadding(px, persist = true) {
    const next = Math.round(clampNum(px, 0, 160, 20));
    state.sidePadding = next;
    document.documentElement.style.setProperty("--side-pad", `${next}px`);
    if ($("range-pad-x")) $("range-pad-x").value = String(next);
    if ($("val-pad-x")) $("val-pad-x").textContent = `${next}px`;
    if (persist && state.bridge) state.bridge.setPref("readerSidePadding", next);
  }

  function applyFontSize(sz, persist = true) {
    const next = Math.round(clampNum(sz, 10, 42, 16));
    state.fontSize = next;
    document.documentElement.style.setProperty("--font-size", `${next}px`);
    if ($("range-font-size")) $("range-font-size").value = String(next);
    if ($("font-size-val")) $("font-size-val").textContent = `${next}px`;
    if (persist && state.bridge) state.bridge.setPref("defaultFontSize", next);
  }

  function applyTrScale(pct, persist = true) {
    const next = Math.round(clampNum(pct, 65, 140, 100));
    state.trScale = next;
    document.documentElement.style.setProperty("--tr-scale", String(next / 100));
    if ($("range-tr-scale")) $("range-tr-scale").value = String(next);
    if ($("val-tr-scale")) $("val-tr-scale").textContent = `${next}%`;
    if (persist && state.bridge) state.bridge.setPref("readerTrScale", next);
  }

  function applyLineHeight(lh, persist = true) {
    const next = Math.round(clampNum(lh, 1.1, 3.2, 1.8) * 100) / 100;
    state.lineHeight = next;
    document.documentElement.style.setProperty("--line-height", String(next));
    if ($("range-line-height")) $("range-line-height").value = String(next);
    if ($("val-line-height")) $("val-line-height").textContent = next.toFixed(2);
    if (persist && state.bridge) state.bridge.setPref("readerLineHeight", next);
  }

  function applyParaSpacing(px, persist = true) {
    const next = Math.round(clampNum(px, 0, 64, 12));
    state.paraSpacing = next;
    document.documentElement.style.setProperty("--para-gap", `${next}px`);
    if ($("range-para-gap")) $("range-para-gap").value = String(next);
    if ($("val-para-gap")) $("val-para-gap").textContent = `${next}px`;
    if (persist && state.bridge) state.bridge.setPref("readerParaSpacing", next);
  }

  function applyStackGap(px, persist = true) {
    const next = Math.round(clampNum(px, 0, 44, 8));
    state.stackGap = next;
    document.documentElement.style.setProperty("--stack-gap", `${next}px`);
    if ($("range-stack-gap")) $("range-stack-gap").value = String(next);
    if ($("val-stack-gap")) $("val-stack-gap").textContent = `${next}px`;
    if (persist && state.bridge) state.bridge.setPref("readerStackGap", next);
  }

  function applyColGap(px, persist = true) {
    const next = Math.round(clampNum(px, 4, 140, 28));
    state.colGap = next;
    document.documentElement.style.setProperty("--col-gap", `${next}px`);
    if ($("range-col-gap")) $("range-col-gap").value = String(next);
    if ($("val-col-gap")) $("val-col-gap").textContent = `${next}px`;
    if (persist && state.bridge) state.bridge.setPref("readerColGap", next);
  }

  function applyDrawerWidth(px, persist = true) {
    const next = Math.round(clampNum(px, 280, 960, 380));
    state.drawerWidth = next;
    if ($("range-drawer-w")) $("range-drawer-w").value = String(next);
    if ($("val-drawer-w")) $("val-drawer-w").textContent = `${next}px`;
    if (persist && state.bridge && typeof state.bridge.setAgentPanelWidth === "function") {
      state.bridge.setAgentPanelWidth(next);
    }
  }

  function applyAllAppearance(prefsObj, persist = false) {
    const p = prefsObj || {};
    state.sideWidthPct = Math.round(clampNum(p.readerSideWidthPct, 40, 100, APPEARANCE_DEFAULTS.readerSideWidthPct));
    state.stackWidthPct = Math.round(clampNum(p.readerStackWidthPct, 40, 100, APPEARANCE_DEFAULTS.readerStackWidthPct));
    document.documentElement.style.setProperty("--side-width", `${state.sideWidthPct}%`);
    document.documentElement.style.setProperty("--stack-width", `${state.stackWidthPct}%`);
    syncWidthControls();
    if (persist && state.bridge) {
      state.bridge.setPref("readerSideWidthPct", state.sideWidthPct);
      state.bridge.setPref("readerStackWidthPct", state.stackWidthPct);
    }
    applySidePadding(p.readerSidePadding ?? APPEARANCE_DEFAULTS.readerSidePadding, persist);
    applyFontSize(p.defaultFontSize ?? APPEARANCE_DEFAULTS.defaultFontSize, persist);
    applyTrScale(p.readerTrScale ?? APPEARANCE_DEFAULTS.readerTrScale, persist);
    applyLineHeight(p.readerLineHeight ?? APPEARANCE_DEFAULTS.readerLineHeight, persist);
    applyParaSpacing(p.readerParaSpacing ?? APPEARANCE_DEFAULTS.readerParaSpacing, persist);
    applyStackGap(p.readerStackGap ?? APPEARANCE_DEFAULTS.readerStackGap, persist);
    applyColGap(p.readerColGap ?? APPEARANCE_DEFAULTS.readerColGap, persist);
    applyDrawerWidth(p.agentPanelWidth ?? APPEARANCE_DEFAULTS.agentPanelWidth, persist);
    applyAlign(p.readerAlign ?? APPEARANCE_DEFAULTS.readerAlign, persist);
  }

  function applyTheme(theme) {
    const valid = theme === "dark" || theme === "black" ? "black" : "light";
    document.documentElement.setAttribute("data-theme", valid);
  }

  const VALID_FONTS = ["serif", "sans", "song", "kai", "hei", "fangsong", "georgia", "mono"];

  function applyFontFamily(font) {
    const valid = VALID_FONTS.includes(font) ? font : "serif";
    document.documentElement.setAttribute("data-font", valid);
    document.querySelectorAll("[data-font-pick]").forEach((b) => {
      b.classList.toggle("active", b.dataset.fontPick === valid);
    });
    if (state.bridge) state.bridge.setPref("readerFont", valid);
  }

  function applyAlign(align, persist = true) {
    const valid = ["left", "right", "center", "justify"].includes(align) ? align : "left";
    document.documentElement.setAttribute("data-align", valid);
    document.querySelectorAll("[data-align-pick]").forEach((b) => {
      b.classList.toggle("active", b.dataset.alignPick === valid);
    });
    if (persist && state.bridge) state.bridge.setPref("readerAlign", valid);
  }

  function isDocChinese(doc) {
    if (!doc || !Array.isArray(doc.blocks)) return false;
    let sample = "";
    for (const b of doc.blocks) {
      if (!b || ["figure", "reference", "code", "footnote"].includes(b.type)) continue;
      sample += " " + String(b.text || "");
      if (sample.length > 20000) break;
    }
    const cjk = (sample.match(/[\u3400-\u9fff]/g) || []).length;
    const latin = (sample.match(/[a-zA-Z]/g) || []).length;
    return cjk >= 20 && cjk / Math.max(1, cjk + latin) >= 0.45;
  }

  function isTargetChineseLang(targetLang) {
    const t = String(targetLang || "简体中文").trim().toLowerCase();
    return !t || /中文|汉语|汉文|zh|chinese|简体|繁體|繁体/.test(t);
  }

  function shouldSkipTranslation(doc) {
    return isDocChinese(doc) && isTargetChineseLang(state.prefs.targetLang);
  }

  function isTranslatableBlock(block) {
    if (!block || !block.text) return false;
    if (block.type === "figure" || block.type === "reference" || block.type === "code") return false;
    const t = String(block.text).trim();
    if (!t) return false;
    // Match chunker.js isTranslatableBlock: skip pure page numbers / punctuation lines
    if (/^[\d\s\-–—./]+$/.test(t)) return false;
    return true;
  }

  function countTranslationProgress(doc, translations) {
    const blocks = (doc && doc.blocks) || [];
    const tr = translations || {};
    const translatable = blocks.filter(isTranslatableBlock);
    const done = translatable.filter((b) => tr[b.id] && String(tr[b.id]).trim()).length;
    return { done, total: translatable.length, missing: translatable.length - done };
  }

  function updateMetaBar() {
    if (!state.doc) return;
    const skipDoc = shouldSkipTranslation(state.doc);
    const seg = $("view-mode-seg");
    const btn = $("btn-translate");
    const stopBtn = $("btn-stop-translate");
    const miRetr = $("mi-retranslate");

    if (seg) seg.hidden = skipDoc;
    if (miRetr) miRetr.hidden = skipDoc;
    if (skipDoc) {
      if (state.viewMode !== "source") applyViewMode("source", false);
      if (btn) btn.hidden = true;
      if (stopBtn) stopBtn.hidden = true;
      return;
    }

    if (btn) btn.hidden = state.translating;
    if (!state.translating && btn) {
      const { done: trDone, total: trTotal } = countTranslationProgress(state.doc, state.translations);
      btn.textContent = trDone === 0 ? "翻译全文" : trDone < trTotal ? `继续翻译 (${trDone}/${trTotal})` : "全部已译";
      btn.disabled = trDone >= trTotal && trTotal > 0;
    }
  }

  function cleanOutlineHeading(raw) {
    return String(raw || "")
      .replace(/^#+\s*/, "")
      .replace(/\\([*_&#%$~[\]+])/g, "$1")
      .replace(/\*{1,2}/g, "")
      .replace(/[*＊]+\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function updateOutlineItemTranslation(blockId) {
    const btn = document.querySelector(`#outline-list .cc-outline-item[data-block-id="${blockId}"]`);
    if (!btn) return;
    const h = (state.doc?.blocks || []).find((b) => b && b.id === blockId);
    const srcTitle = cleanOutlineHeading(h ? h.text : btn.querySelector(".zr-ol-src")?.textContent || "");
    const rawTr = !shouldSkipTranslation(state.doc) ? state.translations[blockId] : "";
    const trTitle = rawTr ? cleanOutlineHeading(rawTr) : "";
    const showTr = Boolean(trTitle && trTitle !== srcTitle);
    btn.classList.toggle("has-tr", showTr);
    let trEl = btn.querySelector(".zr-ol-tr");
    if (showTr) {
      if (!trEl) {
        trEl = document.createElement("span");
        trEl.className = "zr-ol-tr";
        btn.appendChild(trEl);
      }
      trEl.textContent = trTitle;
    } else if (trEl) {
      trEl.remove();
    }
    const pg = h ? h.page : "";
    btn.title = showTr ? `${srcTitle}\n${trTitle}${pg ? ` (p.${pg})` : ""}` : `${srcTitle}${pg ? ` (p.${pg})` : ""}`;
  }

  function renderOutline() {
    const nav = $("outline-list");
    nav.textContent = "";
    const headings = (state.doc?.blocks || []).filter((b) => b.type === "heading");
    if (!headings.length) {
      const p = document.createElement("div");
      p.className = "cc-meta";
      p.style.padding = "6px 8px";
      p.textContent = "未检测到章节标题";
      nav.appendChild(p);
      return;
    }
    const skipDoc = shouldSkipTranslation(state.doc);
    for (const h of headings) {
      const srcTitle = cleanOutlineHeading(h.text);
      const rawTr = !skipDoc ? state.translations[h.id] : "";
      const trTitle = rawTr ? cleanOutlineHeading(rawTr) : "";
      const showTr = Boolean(trTitle && trTitle !== srcTitle);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.blockId = h.id;
      btn.className = `cc-outline-item cc-outline-lvl-${h.level || 2}` + (showTr ? " has-tr" : "");

      const srcSpan = document.createElement("span");
      srcSpan.className = "zr-ol-src";
      srcSpan.textContent = srcTitle;
      btn.appendChild(srcSpan);

      if (showTr) {
        const trSpan = document.createElement("span");
        trSpan.className = "zr-ol-tr";
        trSpan.textContent = trTitle;
        btn.appendChild(trSpan);
      }

      btn.title = showTr ? `${srcTitle}\n${trTitle} (p.${h.page})` : `${srcTitle} (p.${h.page})`;
      btn.addEventListener("click", () => {
        const el = document.getElementById(`blk-${h.id}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      nav.appendChild(btn);
    }
  }

  function bindPageRefs(root) {
    root.querySelectorAll(".cc-page-ref").forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const p = parseInt(btn.dataset.page, 10);
        if (p > 0 && state.bridge) state.bridge.jumpToPDF(p);
      });
    });
  }

  const CIRCLED_DIGITS = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";

  function circledToNum(ch) {
    const idx = CIRCLED_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx + 1) : "";
  }

  function unescapeMdChars(text) {
    return String(text || "").replace(/\\([*_&#%$~[\]+])/g, "$1");
  }

  const SUP_DIGIT_MAP = {
    "⁰": "0",
    "¹": "1",
    "²": "2",
    "³": "3",
    "⁴": "4",
    "⁵": "5",
    "⁶": "6",
    "⁷": "7",
    "⁸": "8",
    "⁹": "9",
  };
  function unicodeSupToNum(s) {
    return String(s || "").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (ch) => SUP_DIGIT_MAP[ch] || ch);
  }

  function parseFootnoteLead(text) {
    const t = unescapeMdChars(String(text || "").trim());
    if (!t) return null;
    // 0. Leading Unicode superscript digits (e.g. "¹ See Milgrom...")
    const uniSup = t.match(/^([¹²³⁴⁵⁶⁷⁸⁹⁰]{1,3})\s*([\s\S]+)$/);
    if (uniSup) {
      const n = parseInt(unicodeSupToNum(uniSup[1]), 10);
      if (n >= 1 && n <= 250) {
        return { num: String(n), label: String(n), text: uniSup[2].trim() || t };
      }
    }
    // 1. HTML <sup>...</sup> or LaTeX $^{...}$ footnote lead (e.g. "<sup>1</sup> https://...", "<sup>1</sup>Frey...")
    const supLead = t.match(/^(?:<sup>\s*([①-⑳]|\d{1,3}|[*＊∗\uf02a†‡])\s*<\/sup>|\$\^\{([①-⑳]|\d{1,3}|[*＊∗\uf02a†‡])\}\$)\s*([\s\S]+)$/i);
    if (supLead) {
      const tok = String(supLead[1] || supLead[2] || "").replace("\uf02a", "*").trim();
      const rest = supLead[3].trim();
      if (CIRCLED_DIGITS.includes(tok)) {
        return { num: circledToNum(tok), label: tok, text: rest || t };
      }
      if (/^\d{1,3}$/.test(tok)) {
        const n = parseInt(tok, 10);
        if (n >= 1 && n <= 250) {
          return { num: String(n), label: String(n), text: rest || t };
        }
      }
      return { num: "*", label: "*", text: rest || t };
    }
    if (CIRCLED_DIGITS.includes(t[0])) {
      return { num: circledToNum(t[0]), label: t[0], text: t.slice(1).trim() || t };
    }
    // 2. Bracketed / parenthesized numeric lead: "[1] ...", "(1) ...", "1) ..."
    const brk = t.match(/^(?:\[(\d{1,3})\]|\((\d{1,3})\)|(\d{1,3})\))\s+([\s\S]+)$/);
    if (brk) {
      const n = parseInt(brk[1] || brk[2] || brk[3], 10);
      const rest = brk[4].trim();
      if (n >= 1 && n <= 250 && !/^(?:年|月|日|%|％|—|-)/.test(rest)) {
        return { num: String(n), label: String(n), text: rest };
      }
    }
    // 3. Plain numeric lead: "1 ...", "1. ..." (also allows URLs like https:// or www.)
    const nm = t.match(/^(\d{1,3})(?:\s+|\.\s*)(?=[A-Za-z\u3400-\u9fff'“"(\[]|https?:\/\/|www\.)([\s\S]+)$/i);
    if (nm) {
      const n = parseInt(nm[1], 10);
      const rest = nm[2].trim();
      if (n >= 1 && n <= 250 && !/^(?:年|月|日|%|％|—|-)/.test(rest)) {
        return { num: String(n), label: String(n), text: rest };
      }
    }
    const sm = t.match(/^(?:\\?\*|＊|∗|\uf02a|†|‡)\s*([\s\S]+)$/);
    if (sm) {
      return { num: "*", label: "*", text: sm[1].trim() || t };
    }
    if (/^(?:作者简介|作者[:：]?|基金项目|本文所报告|通信作者|通讯作者|感谢)/.test(t)) {
      return { num: "", label: "注", text: t };
    }
    return null;
  }

  function buildFootnoteMap(blocks) {
    const byId = new Map();
    const byPage = new Map();
    const byGlobal = new Map();
    const hiddenIds = new Set();
    const pagesByNum = new Map();
    const list = [];
    let lastFn = null;

    const refHeadingRe =
      /^(?:[\d一二三四五六七八九十百]+[、.．]\s*|[（(]?[\d一二三四五六七八九十]+[）)]\s*)?(?:references?|bibliography|works\s+cited|literature\s+cited|参考文献|引用文献|主要参考文献|参考书目)\s*[:：]?\s*$/i;
    const noteHeadingRe =
      /^(?:[\d一二三四五六七八九十百]+[、.．]\s*|[（(]?[\d一二三四五六七八九十]+[）)]\s*)?(?:notes?|endnotes?|footnotes?|注释|尾注|脚注)\s*[:：]?\s*$/i;
    const romanLeadRe =
      /^(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xvi{0,3}|xix|xx)\s+(?=[A-Z“"'(\[])([\s\S]+)$/;

    const hasRefHeading = (blocks || []).some(
      (x) =>
        x &&
        x.type === "heading" &&
        refHeadingRe.test(String(x.text || "").replace(/^#+\s*/, "").trim()),
    );

    const isQuestionnaireCircledLine = (t) => {
      const s = String(t || "").trim();
      if (!/^[①-⑳]/.test(s)) return false;
      const circledMatches = s.match(/[①-⑳]/g) || [];
      if (circledMatches.length >= 2) {
        const secondIdx = s.indexOf(circledMatches[1], 1);
        const firstSeg = s.slice(0, secondIdx);
        // Questionnaire options pack multiple circled items without sentence-ending punctuation
        if (!/[。；！？.!?]/.test(firstSeg) && firstSeg.length < 48) return true;
        return false;
      }
      if (
        s.length < 24 &&
        !/[。；！？.!?]/.test(s) &&
        /^[①-⑳]\s*(?:其他|其它|是|否|无|有|男|女|\d+(?:\s*[-–—~～]\s*\d+)?\s*(?:人|万|元|年|岁|%|％)?(?:以上|以下|及以上|及以下)?)\s*$/.test(s)
      ) {
        return true;
      }
      return false;
    };

    const stripQuotePrefix = (s) =>
      String(s || "")
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*>\s?/, ""))
        .join("\n")
        .trim();

    const splitInlineCircledFootnotes = (s) => {
      const text = String(s || "").trim();
      if (!/^[①-⑳]\s*\S/.test(text) || isQuestionnaireCircledLine(text)) return null;
      const re = /([。；！？])\s*(?=[②-⑳]\s*\S)/g;
      const parts = [];
      let start = 0;
      let prevNum = parseInt(circledToNum(text[0]), 10);
      let m;
      while ((m = re.exec(text)) !== null) {
        const cut = m.index + m[1].length;
        const nextCh = text.slice(cut).trim()[0];
        const nextNum = nextCh ? parseInt(circledToNum(nextCh), 10) : 0;
        if (nextNum > 0 && nextNum === prevNum + 1) {
          parts.push(text.slice(start, cut).trim());
          start = cut;
          prevNum = nextNum;
        }
      }
      if (parts.length === 0) return null;
      parts.push(text.slice(start).trim());
      return parts.filter(Boolean);
    };

    const pushEntry = (id, page, lead) => {
      const p = page || 1;
      const entry = {
        id,
        extraIds: [],
        page: p,
        num: lead.num,
        label: lead.label,
        text: lead.text,
      };
      byId.set(id, entry);
      if (entry.num) {
        byPage.set(`${p}:${entry.num}`, entry);
        if (!byGlobal.has(entry.num)) byGlobal.set(entry.num, entry);
        if (!pagesByNum.has(entry.num)) pagesByNum.set(entry.num, new Set());
        pagesByNum.get(entry.num).add(p);
      }
      list.push(entry);
      return entry;
    };

    const inlineByBlock = [];
    const inlineTokenRe =
      /<sup>\s*([①-⑳]|\d{1,3}(?:\s*[,，、\-–—]\s*\d{1,3})*|[*＊∗\uf02a†‡])\s*<\/sup>|\$\^\s*\{?\s*([①-⑳]|\d{1,3}(?:\s*[,，、\-–—]\s*\d{1,3})*|\\?[*＊∗\uf02a†‡])\s*\}?\s*\$|([①-⑳])|([¹²³⁴⁵⁶⁷⁸⁹⁰]{1,3})|\^(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xvi{0,3}|xix|xx)\^/gi;
    const collectInlineKeys = (b) => {
      const rawTxt = String(b && b.text ? b.text : "");
      if (!rawTxt || isQuestionnaireCircledLine(rawTxt.trim())) return;
      const keys = [];
      const p = b.page || 1;
      inlineTokenRe.lastIndex = 0;
      let m;
      while ((m = inlineTokenRe.exec(rawTxt)) !== null) {
        if (m[1] || m[2]) {
          const tok = String(m[1] || m[2]).replace(/\\/g, "").trim();
          for (const part of tok.split(/\s*[,，、\-–—]\s*/)) {
            if (!part) continue;
            if (CIRCLED_DIGITS.includes(part)) keys.push(`${p}:${circledToNum(part)}`);
            else if (/^\d{1,3}$/.test(part)) keys.push(`${p}:${part}`);
            else keys.push(`${p}:*`);
          }
        } else if (m[3]) {
          keys.push(`${p}:${circledToNum(m[3])}`);
        } else if (m[4]) {
          const before = rawTxt.slice(Math.max(0, m.index - 8), m.index);
          if (/(?:^|[\s(（\[])(?:\d+(?:\.\d+)?|m|cm|mm|km|ft|in|R|r|χ|t|F|p)$/i.test(before)) continue;
          const nStr = unicodeSupToNum(m[4]);
          const nVal = parseInt(nStr, 10);
          if (nVal >= 1 && nVal <= 250) keys.push(`${p}:${nStr}`);
        } else if (m[5]) {
          keys.push(`${p}:r:${m[5].toLowerCase()}`);
        }
      }
      if (keys.length > 0) inlineByBlock.push({ id: b.id, keys });
    };

    let inRefSection = false;
    for (let i = 0; i < (blocks || []).length; i++) {
      const b = blocks[i];
      if (!b) {
        lastFn = null;
        continue;
      }
      if (b.type === "heading") {
        const ht = String(b.text || "").replace(/^#+\s*/, "").trim();
        if (refHeadingRe.test(ht)) inRefSection = true;
        else if (noteHeadingRe.test(ht)) inRefSection = false;
        collectInlineKeys(b);
        lastFn = null;
        continue;
      }
      const rawTrimmed = String(b.text || "").trim();
      const txt = b.type === "quote" ? stripQuotePrefix(rawTrimmed) : rawTrimmed;
      const isExplicitSupPara =
        b.type === "paragraph" &&
        /^(?:\$\^\s*\{?\s*(?:\d{1,3}|[①-⑳]|\\?[*＊∗†‡])\s*\}?\s*\$|<sup[^>]*>\s*(?:\d{1,3}|[①-⑳]|\\?[*＊∗\uf02a†‡])\s*<\/sup>)\s*\S/i.test(
          txt,
        );
      const isCircledPara =
        b.type === "paragraph" &&
        /^[①-⑳]\s*\S/.test(txt) &&
        !isQuestionnaireCircledLine(txt);
      const isCircledRef =
        b.type === "reference" &&
        (!hasRefHeading || !inRefSection) &&
        /^[①-⑳]\s*\S/.test(txt) &&
        !isQuestionnaireCircledLine(txt);

      if (
        b.type !== "footnote" &&
        b.type !== "quote" &&
        !isExplicitSupPara &&
        !isCircledPara &&
        !isCircledRef
      ) {
        collectInlineKeys(b);
        lastFn = null;
        continue;
      }
      if (!txt) continue;

      // Split merged multi-footnote block (newline-separated or inline circled "[。；！？] ②...")
      if (
        (b.type === "footnote" || b.type === "quote" || isCircledPara || isCircledRef) &&
        txt.includes("\n")
      ) {
        const lines = txt.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
        const parsedLeads = lines.map((l) => parseFootnoteLead(l));
        const leadCount = parsedLeads.filter((p) => p && p.num).length;
        if (leadCount >= 2) {
          hiddenIds.add(b.id);
          let idx = 0;
          for (let li = 0; li < lines.length; li++) {
            const pLead = parsedLeads[li];
            if (pLead && pLead.num) {
              lastFn = pushEntry(idx === 0 ? b.id : `${b.id}_${idx}`, b.page, pLead);
              idx++;
            } else if (lastFn) {
              lastFn.text = `${lastFn.text} ${lines[li]}`.trim();
            } else {
              lastFn = pushEntry(idx === 0 ? b.id : `${b.id}_${idx}`, b.page, { num: "", label: "注", text: lines[li] });
              idx++;
            }
          }
          continue;
        }
      }
      if (b.type === "footnote" || b.type === "quote" || isCircledPara || isCircledRef) {
        const inlineParts = splitInlineCircledFootnotes(txt);
        if (inlineParts && inlineParts.length >= 2) {
          hiddenIds.add(b.id);
          for (let idx = 0; idx < inlineParts.length; idx++) {
            const pLead = parseFootnoteLead(inlineParts[idx]);
            if (pLead && pLead.num) {
              lastFn = pushEntry(idx === 0 ? b.id : `${b.id}_${idx}`, b.page, pLead);
            }
          }
          continue;
        }
      }

      const parseRomanIfFn = (s) => {
        if (b.type !== "footnote") return null;
        const rm = String(s || "").match(romanLeadRe);
        return rm ? { num: `r:${rm[1]}`, label: rm[1], text: rm[2].trim() } : null;
      };

      // Continuation of previous footnote on the same page (e.g. broken across columns)
      if (lastFn && lastFn.page === b.page && /^[a-z]/.test(txt) && !parseFootnoteLead(txt) && !parseRomanIfFn(txt)) {
        lastFn.text = `${lastFn.text} ${txt}`.trim();
        lastFn.extraIds.push(b.id);
        hiddenIds.add(b.id);
        continue;
      }

      let lead = parseFootnoteLead(txt) || parseRomanIfFn(txt);
      if (isExplicitSupPara && (!lead || !lead.num || /^[=<>+\-×÷\d]/.test(lead.text))) {
        collectInlineKeys(b);
        lastFn = null;
        continue;
      }
      // Handle MinerU page_footnote whose leading ① was dropped when next block on same page is ②
      if (!lead && b.type === "quote") {
        const next = blocks[i + 1];
        const nextTxt = next ? (next.type === "quote" ? stripQuotePrefix(next.text) : String(next.text || "").trim()) : "";
        const nextLead =
          next && (next.type === "quote" || next.type === "footnote") && next.page === b.page
            ? parseFootnoteLead(nextTxt)
            : null;
        if (nextLead && nextLead.num === "2" && nextLead.label === "②") {
          lead = { num: "1", label: "①", text: txt };
        }
      }
      if (!lead && b.type === "footnote") {
        lead = { num: "", label: "注", text: txt };
      }
      if (!lead) {
        collectInlineKeys(b);
        lastFn = null;
        continue;
      }

      hiddenIds.add(b.id);
      lastFn = pushEntry(b.id, b.page, lead);
    }

    const inlineByPage = new Set();
    for (const rec of inlineByBlock) {
      if (hiddenIds.has(rec.id)) continue;
      for (const k of rec.keys) inlineByPage.add(k);
    }

    // Distinguish per-page restarting numbering from endnote/continuous numbering
    // whose >20 circled digits may be OCR-truncated to duplicate ②/③/④/⑤/⑲/⑳.
    const hasNum1Restart = (pagesByNum.get("1")?.size || 0) >= 2;
    let hasNumericRestart = false;
    let hasHighNum = false;
    for (const [n, pages] of pagesByNum.entries()) {
      if (!/^\d+$/.test(n)) continue;
      if (parseInt(n, 10) >= 11) hasHighNum = true;
      if (pages.size >= 2) hasNumericRestart = true;
    }
    const isPerPage = hasNum1Restart || (hasNumericRestart && !hasHighNum);

    return { byId, byPage, byGlobal, hiddenIds, list, isPerPage, inlineByPage };
  }

  function lookupFootnote(fnMap, page, rawLabel) {
    if (!fnMap) return null;
    const cleaned = String(rawLabel || "").replace(/\\/g, "").trim();
    let num;
    if (CIRCLED_DIGITS.includes(cleaned)) {
      num = circledToNum(cleaned);
    } else if (cleaned === "＊" || cleaned === "∗" || cleaned === "\uf02a") {
      num = "*";
    } else if (/^(?:i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xvi{0,3}|xix|xx)$/.test(cleaned)) {
      num = `r:${cleaned}`;
    } else {
      num = cleaned;
    }
    if (!num) return null;
    const p = Number(page) || 0;
    if (p > 0) {
      const exact = fnMap.byPage.get(`${p}:${num}`);
      if (exact) return exact;
    }
    if (fnMap.isPerPage) {
      // For per-page restarting numbering, only allow cross-page continuation to p+1
      // when p+1 carries that footnote number and p+1 body has no inline marker of its own.
      if (p > 0) {
        const nextKey = `${p + 1}:${num}`;
        const nextEntry = fnMap.byPage.get(nextKey);
        if (nextEntry && !(fnMap.inlineByPage && fnMap.inlineByPage.has(nextKey))) {
          return nextEntry;
        }
      }
      return null;
    }
    return fnMap.byGlobal.get(num) || null;
  }

  function createFnButton(label, entry) {
    const sup = document.createElement("sup");
    sup.className = "cc-fn-sup";
    if (entry) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cc-fn-ref";
      btn.dataset.fnId = entry.id;
      btn.textContent = label;
      const plainTip = String(entry.text || "").replace(/<[^>]+>/g, "");
      btn.title = plainTip.slice(0, 90) + (plainTip.length > 90 ? "…" : "");
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openFootnotePopover(btn, entry);
      });
      sup.appendChild(btn);
    } else {
      sup.textContent = label;
    }
    return sup;
  }

  function enhanceFootnotesInEl(root, page, fnMap) {
    if (!root || !fnMap) return;
    const buildFnSupGroup = (raw) => {
      const cleaned = String(raw || "").replace(/\\/g, "").trim();
      if (!cleaned) return null;
      if (/^(?:\d{1,3}|[①-⑳]|[*＊∗\uf02a†‡])$/.test(cleaned)) {
        const entry = lookupFootnote(fnMap, page, cleaned);
        if (!entry) return null;
        return createFnButton(cleaned, entry);
      }
      // Multi-footnote superscript group like "5,6" or "5, 6" or "5–7"
      if (/^\d{1,3}(?:\s*[,，、\-–—]\s*\d{1,3})+$/.test(cleaned)) {
        const sup = document.createElement("sup");
        sup.className = "cc-fn-sup";
        const parts = cleaned.split(/(\s*[,，、\-–—]\s*)/);
        let anyHit = false;
        for (const p of parts) {
          if (/^\s*[,，、\-–—]\s*$/.test(p)) {
            sup.appendChild(document.createTextNode(p));
            continue;
          }
          const entry = lookupFootnote(fnMap, page, p);
          if (entry) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "cc-fn-ref";
            btn.dataset.fnId = entry.id;
            btn.textContent = p;
            const plainTip = String(entry.text || "").replace(/<[^>]+>/g, "");
            btn.title = plainTip.slice(0, 90) + (plainTip.length > 90 ? "…" : "");
            btn.addEventListener("click", (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              openFootnotePopover(btn, entry);
            });
            sup.appendChild(btn);
            anyHit = true;
          } else {
            sup.appendChild(document.createTextNode(p));
          }
        }
        return anyHit ? sup : null;
      }
      return null;
    };

    // 1. Replace MinerU LaTeX superscript spans like <span class="cc-math-inline"><sup>3</sup></span> or <sup>5,6</sup>
    root.querySelectorAll("span.cc-math-inline").forEach((sp) => {
      if (sp.children.length !== 1 || sp.firstElementChild.tagName !== "SUP") return;
      const raw = sp.textContent.replace(/\\/g, "").trim();
      const built = buildFnSupGroup(raw);
      if (built) sp.replaceWith(built);
      else if (/^(?:\d{1,3}|[①-⑳]|[*＊†])$/.test(raw)) {
        const plainSup = document.createElement("sup");
        plainSup.textContent = raw;
        sp.replaceWith(plainSup);
      }
    });

    // 1b. Replace real HTML <sup>...</sup> footnote markers (single or comma/range groups)
    root.querySelectorAll("sup").forEach((supEl) => {
      if (supEl.classList.contains("cc-fn-sup") || supEl.classList.contains("cc-num-ref-sup")) return;
      if (supEl.closest("code, pre, a, button, .cc-math-inline, .cc-math-block")) return;
      const raw = supEl.textContent.replace(/\\/g, "").trim();
      const built = buildFnSupGroup(raw);
      if (built) supEl.replaceWith(built);
    });

    // 2. Replace circled digits (①..⑳), Unicode superscript digits (¹..⁹⁰), paired caret roman numerals (^i^..^xx^), and escaped <sup>...</sup> in text nodes
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let n;
    while ((n = walker.nextNode())) {
      const p = n.parentElement;
      if (!p || p.closest("code, pre, a, button, .cc-fn-sup")) continue;
      if (/[①-⑳¹²³⁴⁵⁶⁷⁸⁹⁰]|<sup>\s*(?:[①-⑳]|\d{1,3}(?:\s*[,，、\-–—]\s*\d{1,3})*|[*＊†])\s*<\/sup>|\^(?:i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xvi{0,3}|xix|xx)\^/i.test(n.nodeValue)) {
        textNodes.push(n);
      }
    }
    const tokenRe = /<sup>\s*([①-⑳]|\d{1,3}(?:\s*[,，、\-–—]\s*\d{1,3})*|[*＊†])\s*<\/sup>|([①-⑳])|([¹²³⁴⁵⁶⁷⁸⁹⁰]{1,3})|\^(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xvi{0,3}|xix|xx)\^/gi;
    for (const tn of textNodes) {
      const src = tn.nodeValue;
      tokenRe.lastIndex = 0;
      let m;
      let lastIdx = 0;
      const frag = document.createDocumentFragment();
      let changed = false;
      while ((m = tokenRe.exec(src)) !== null) {
        if (m[4]) {
          // Only match lowercase paired-caret roman numerals backed by an existing footnote entry
          if (m[4] !== m[4].toLowerCase()) continue;
          const entry = lookupFootnote(fnMap, page, m[4]);
          if (!entry) continue;
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
          frag.appendChild(createFnButton(m[4], entry));
          changed = true;
          lastIdx = tokenRe.lastIndex;
          continue;
        }
        const lbl = m[1] || m[2] || m[3];
        if (m[3]) {
          // Guard against math/unit exponents like m², km², R², χ², 10⁶
          const before = src.slice(Math.max(0, m.index - 8), m.index);
          if (/(?:^|[\s(（\[])(?:\d+(?:\.\d+)?|m|cm|mm|km|ft|in|R|r|χ|t|F|p)$/i.test(before)) {
            continue;
          }
          const numStr = unicodeSupToNum(m[3]);
          const numVal = parseInt(numStr, 10);
          const entry = numVal >= 1 && numVal <= 250 ? lookupFootnote(fnMap, page, numStr) : null;
          if (!entry) continue;
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
          frag.appendChild(createFnButton(numStr, entry));
          changed = true;
          lastIdx = tokenRe.lastIndex;
          continue;
        }
        const built = buildFnSupGroup(lbl);
        if (built) {
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
          frag.appendChild(built);
          changed = true;
          lastIdx = tokenRe.lastIndex;
        } else if (m[1]) {
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
          const sup = document.createElement("sup");
          sup.textContent = lbl;
          frag.appendChild(sup);
          changed = true;
          lastIdx = tokenRe.lastIndex;
        }
      }
      if (!changed) continue;
      if (lastIdx < src.length) frag.appendChild(document.createTextNode(src.slice(lastIdx)));
      tn.replaceWith(frag);
    }

    // 3. In headings, convert trailing footnote asterisk (* / ＊ / ∗ / PUA \uf02a) into a clean clickable superscript
    if (root.closest && root.closest(".cc-block-heading")) {
      root.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((h) => {
        const last = h.lastChild;
        if (!last || last.nodeType !== Node.TEXT_NODE) return;
        const m = last.nodeValue.match(/^(.*?)([*＊∗\uf02a])\s*$/);
        if (!m) return;
        last.nodeValue = m[1];
        const entry = lookupFootnote(fnMap, page, "*");
        if (entry) {
          h.appendChild(createFnButton("*", entry));
        } else {
          const sup = document.createElement("sup");
          sup.className = "cc-fn-sup";
          sup.textContent = "*";
          h.appendChild(sup);
        }
      });
    }
  }

  function closeFootnotePopover() {
    const pop = $("fn-popover");
    if (pop) pop.hidden = true;
  }

  function getFootnoteTranslationText(fn) {
    if (!fn || shouldSkipTranslation(state.doc)) return "";
    const ids = [fn.id, ...(fn.extraIds || [])];
    const parts = [];
    for (const rawId of ids) {
      if (!rawId) continue;
      let tr = state.translations[rawId];
      if (!tr && String(rawId).includes("::")) {
        const [baseId, idxStr] = String(rawId).split("::");
        const baseTr = state.translations[baseId];
        if (baseTr) {
          const lines = String(baseTr)
            .split(/\n+/)
            .map((s) => s.trim())
            .filter(Boolean);
          const idx = parseInt(idxStr, 10);
          if (!Number.isNaN(idx) && lines[idx]) tr = lines[idx];
        }
      }
      if (!tr || !String(tr).trim()) continue;
      const pLead = parseFootnoteLead(String(tr).trim());
      if (pLead && pLead.num && fn.num && pLead.num === fn.num) parts.push(pLead.text);
      else parts.push(String(tr).trim());
    }
    return parts.join("\n\n");
  }

  function updateFootnoteRowTranslation(blockId) {
    if (!blockId || !state.footnoteMap || !Array.isArray(state.footnoteMap.list)) return;
    const baseId = String(blockId).split("::")[0];
    document.querySelectorAll(".cc-fn-row").forEach((row) => {
      const bases = (row.dataset.fnBaseIds || "").split(",").filter(Boolean);
      if (!bases.includes(baseId)) return;
      const fn = state.footnoteMap.byId && state.footnoteMap.byId.get(row.dataset.fnId);
      if (!fn) return;
      const txtEl = row.querySelector(".cc-fn-text");
      if (!txtEl) return;
      const trText = getFootnoteTranslationText(fn);
      row.classList.toggle("has-tr", Boolean(trText));
      let trEl = txtEl.querySelector(".cc-fn-tr");
      if (trText) {
        if (!trEl) {
          trEl = document.createElement("div");
          trEl.className = "cc-fn-tr";
          txtEl.appendChild(trEl);
        }
        trEl.innerHTML = renderMdSafe(trText);
      } else if (trEl) {
        trEl.remove();
      }
    });
  }

  function openFootnotePopover(anchor, entry) {
    const pop = $("fn-popover");
    if (!pop || !entry) return;
    $("fn-pop-title").textContent = entry.label === "注" ? "注释" : `注释 ${entry.label}`;
    const pgBtn = $("fn-pop-page");
    if (pgBtn) {
      if (entry.page) {
        pgBtn.hidden = false;
        pgBtn.textContent = `p.${entry.page}`;
        pgBtn.onclick = () => state.bridge?.jumpToPDF?.(entry.page);
      } else {
        pgBtn.hidden = true;
      }
    }
    const body = $("fn-pop-body");
    body.textContent = "";
    const srcDiv = document.createElement("div");
    srcDiv.className = "zr-fn-pop-src";
    srcDiv.innerHTML = renderMdSafe(entry.text);
    body.appendChild(srcDiv);
    const trText = getFootnoteTranslationText(entry);
    body.classList.toggle("has-tr", Boolean(trText));
    if (trText) {
      const trDiv = document.createElement("div");
      trDiv.className = "zr-fn-pop-tr";
      trDiv.innerHTML = renderMdSafe(trText);
      body.appendChild(trDiv);
    }

    pop.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const popW = Math.min(380, window.innerWidth - 24);
    pop.style.width = `${popW}px`;
    const popH = pop.offsetHeight || 140;
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left - popW / 2 + rect.width / 2));
    const showBelow = rect.bottom + 8 + popH < window.innerHeight - 12 || rect.top - popH - 8 < 52;
    const top = showBelow
      ? Math.min(window.innerHeight - popH - 12, rect.bottom + 8)
      : Math.max(52, rect.top - popH - 8);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  /* ================= Reference Map & Jump/Return (Numeric + Author-Year) ================= */

  function extractLeadingRefNums(rawText) {
    const nums = [];
    let rest = String(rawText || "")
      .replace(/<[^>]+>/g, "")
      .replace(/\\([*_&#%$~[\]+])/g, "$1")
      .trim();
    // Case 1: one or more consecutive [N] / ［N］ / [N,M] / [N-M] tokens (e.g. "[4][11][12][13][14][15][16]Perri 6...")
    const bracketLeadRe = /^[\[［]\s*(\d{1,3}(?:\s*[,，、;；\-–—~～]\s*\d{1,3})*)\s*[\]］]\s*/;
    let sawBracket = false;
    while (true) {
      const m = rest.match(bracketLeadRe);
      if (!m) break;
      sawBracket = true;
      for (const part of m[1].split(/[,，、;；]/)) {
        const rm = part.trim().match(/^(\d{1,3})\s*[-–—~～]\s*(\d{1,3})$/);
        if (rm) {
          const a = parseInt(rm[1], 10);
          const b = parseInt(rm[2], 10);
          if (a >= 1 && b >= a && b - a <= 40) {
            for (let x = a; x <= b; x++) nums.push(x);
          }
        } else {
          const v = parseInt(part.trim(), 10);
          if (v >= 1 && v <= 999) nums.push(v);
        }
      }
      rest = rest.slice(m[0].length);
    }
    if (sawBracket) return { nums, rest };

    // Case 2: "15. Author..." / "15．Author..." / "15、Author..." / "(15) Author..."
    const numLead = rest.match(/^(?:\(\s*(\d{1,3})\s*\)|（\s*(\d{1,3})\s*）|(\d{1,3})\s*[.．、])\s*/);
    if (numLead) {
      const v = parseInt(numLead[1] || numLead[2] || numLead[3], 10);
      if (v >= 1 && v <= 999) {
        nums.push(v);
        rest = rest.slice(numLead[0].length);
      }
    }
    return { nums, rest };
  }

  function foldLatin(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/ø/g, "o")
      .replace(/ł/g, "l")
      .replace(/ß/g, "ss")
      .replace(/æ/g, "ae")
      .replace(/œ/g, "oe")
      .replace(/\u0131/g, "i")
      .replace(/\u0130/g, "i")
      .replace(/[\u2018\u2019\u02bc]/g, "'")
      .replace(/[\u2010\u2011\u2012\u2013]/g, "-")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function buildReferenceMap(blocks) {
    const byYear = new Map();
    const byNum = new Map();
    const byId = new Map();
    let prevEntry = null;

    const addYearKey = (yr, entry) => {
      if (!yr) return;
      const key = String(yr).toLowerCase().slice(0, 4) === yr.toLowerCase() || /^(?:forthcoming|in press|n\.d\.)$/.test(yr)
        ? yr.toLowerCase()
        : yr.slice(0, 4);
      if (!byYear.has(key)) byYear.set(key, []);
      const arr = byYear.get(key);
      if (!arr.includes(entry)) arr.push(entry);
    };

    for (const b of blocks || []) {
      if (!b || b.type !== "reference") continue;
      const txt = String(b.text || "")
        .replace(/<((?:https?|ftp):\/\/[^>\s]+)>/gi, "$1")
        .replace(/<[^>]+>/g, "")
        .replace(/\\([*_&#%$~[\]+])/g, "$1")
        .trim();
      if (!txt) continue;

      // Always index numeric reference markers first (even if year is missing/damaged)
      const { nums, rest: strippedText } = extractLeadingRefNums(txt);
      const baseEntry = { id: b.id, text: txt, nums };
      byId.set(b.id, baseEntry);
      for (const num of nums) {
        // Prefer the first matching line (e.g. Chinese line before duplicate English translation line in 93LRUT7Y)
        if (!byNum.has(num)) byNum.set(num, baseEntry);
      }

      const head = strippedText.slice(0, 160);
      const isDitto = /^(?:——|—{1,3}|–{1,3}|-{1,3}|_+|\.)[.,，．\s]*(?=(?:18|19|20)\d{2}(?:[a-z]\b|\D|$)|[A-Z\u00C0-\u024F_])/.test(head);

      // Prefer explicit dual-year patterns first
      const dualBracketRe = /[\[(]((?:18|19|20)\d{2})\s*(?:\(((?:18|19|20)\d{2})([a-z])?\)|\s+(?:and|&)\s+((?:18|19|20)\d{2}))[\])](?:\s*((?:18|19|20)\d{2})([a-z])?)?/i;
      const dualCommaRe = /\(\s*((?:18|19|20)\d{2})([a-z])?\s*[,，]\s*((?:18|19|20)\d{2})([a-z])?\s*\)/;
      const dualAdjacentRe = /[\[(]((?:18|19|20)\d{2})[\])]\s*((?:18|19|20)\d{2})([a-z])?(?=[\s.,:;)）;；]|$)/;
      const dualTrailRe = /\b((?:18|19|20)\d{2})([a-z])?\s*[\[(]((?:18|19|20)\d{2})[\])]/;
      const dualSlashRe = /\b((?:18|19|20)\d{2})\/((?:18|19|20)\d{2})([a-z])?\b/;
      const specialStatusRe = /(?:^|[\s.,;:(（\[])(forthcoming|in\s+press|n\.\s*d\.)(?=$|[\s.,;:.)）\]])/i;
      const nonAccessText = strippedText.replace(
        /\[(?:last\s+)?accessed[^\]]*\]|\b(?:last\s+)?(?:accessed|retrieved)(?:\s+on|\s+from)?\b[^.;\[\]]{0,45}/gi,
        (m) => " ".repeat(m.length),
      );
      const nonAccessHead = nonAccessText.slice(0, 160);

      let yearBase = "";
      let yearFull = "";
      let extraYears = [];
      let ymIdx = -1;

      const dbm = nonAccessHead.match(dualBracketRe);
      const dcm = !dbm ? nonAccessHead.match(dualCommaRe) : null;
      const dam = !dbm && !dcm ? nonAccessHead.match(dualAdjacentRe) : null;
      const dtm = !dbm && !dcm && !dam ? nonAccessHead.match(dualTrailRe) : null;
      const dsm = !dbm && !dcm && !dam && !dtm ? nonAccessHead.match(dualSlashRe) : null;

      if (dbm) {
        ymIdx = dbm.index;
        if (dbm[2]) {
          // [1911 (1934)]
          yearBase = dbm[2];
          yearFull = (dbm[2] + (dbm[3] || "")).toLowerCase();
          extraYears = [dbm[1]];
        } else if (dbm[5]) {
          // [1835 and 1840] 1945
          yearBase = dbm[5];
          yearFull = (dbm[5] + (dbm[6] || "")).toLowerCase();
          extraYears = [dbm[1], dbm[4]].filter(Boolean);
        } else {
          yearBase = dbm[1];
          yearFull = dbm[1];
        }
      } else if (dcm) {
        // (1975, 1909)
        ymIdx = dcm.index;
        yearBase = dcm[1];
        yearFull = (dcm[1] + (dcm[2] || "")).toLowerCase();
        extraYears = [dcm[3]];
      } else if (dam) {
        ymIdx = dam.index;
        yearBase = dam[2];
        yearFull = (dam[2] + (dam[3] || "")).toLowerCase();
        extraYears = [dam[1]];
      } else if (dtm) {
        ymIdx = dtm.index;
        yearBase = dtm[1];
        yearFull = (dtm[1] + (dtm[2] || "")).toLowerCase();
        extraYears = [dtm[3]];
      } else if (dsm) {
        ymIdx = dsm.index;
        yearBase = dsm[2];
        yearFull = (dsm[2] + (dsm[3] || "")).toLowerCase();
        extraYears = [dsm[1]];
      } else {
        // Check explicit "Forthcoming." / "In press." / "n.d." right after author list (NOT author initials like "De Graaf, N. D.,")
        const hasRealNonAccessYear = /\b(?:18|19|20)\d{2}\b(?!s\b)/.test(nonAccessText);
        const statusPre = nonAccessHead.match(/^([^"“]{2,140}?)[.,\s]+(forthcoming|in\s+press|n\.d\.|n\.\s+d\.)(?=$|[\s.,;:.)）\]])/i);
        const looksLikeInitials = statusPre && /^N\.\s*D\.$/i.test(statusPre[2]) && statusPre[2] === "N. D." && /^\s*,\s*[A-Z]/.test(nonAccessHead.slice(statusPre[0].length));
        if (
          statusPre &&
          !looksLikeInitials &&
          (!hasRealNonAccessYear || /^(?:forthcoming|in\s+press)$/i.test(statusPre[2].replace(/\s+/g, " "))) &&
          !/\b(?:18|19|20)\d{2}\b(?!s\b)/.test(statusPre[1])
        ) {
          const stNorm = statusPre[2].toLowerCase().replace(/\s+/g, " ");
          yearBase = stNorm === "n. d." ? "n.d." : stNorm;
          yearFull = yearBase;
          ymIdx = statusPre[1].length;
        } else {
          // Prefer standalone publication year (skip decades like "2000s", ranges like "1940—2018", journal issues like "375(2095)", IDs like "12077", and access dates)
          const yearTokenRe = /(?:^|[\s,，、.．。!！?？(（\[【;；:：《》“”‘’"'—–－载])((?:18|19|20)\d{2})([a-z])?(?=$|[\s,，、.．。!！?？)）\]】\]:：;；\-–—－(（/年月《「『【“”‘’"'])/g;
          const collectYears = (src) => {
            const cands = [];
            let m;
            yearTokenRe.lastIndex = 0;
            while ((m = yearTokenRe.exec(src)) !== null) {
              const yrStart = m.index + m[0].indexOf(m[1]);
              const yrEnd = yrStart + m[1].length + (m[2] ? 1 : 0);
              const before = src.slice(Math.max(0, yrStart - 12), yrStart);
              const after = src.slice(yrEnd, yrEnd + 20);
              // Skip decades (2000s), multi-digit IDs (No. 12077), and journal issue numbers like 375(2095)
              if (/^s\b/.test(after)) continue;
              if (/\d$/.test(before) || /^\d/.test(after)) continue;
              if (/\d\(\s*$/.test(before) && /^\s*\)/.test(after)) continue;
              // Do NOT treat ISO dates (YYYY-MM or YYYY-MM-DD) as year ranges!
              const isIsoDate = /^[–—\-]\d{2}(?:[–—\-]\d{2})?\b/.test(after);
              const isRange =
                !isIsoDate &&
                (/^[\s]*[–—\-]\s*(?:18|19|20)?\d{2}\b/.test(after) || /(?:18|19|20)\d{2}\s*[–—\-]\s*$/.test(before));
              const inParens =
                /[(\[]\s*$/.test(before) &&
                /^\s*(?:[)\]]|-\d{2}(?:-\d{2})?\s*[)\]]|,\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|[A-Z][a-z]+|\d{4}))/i.test(after);
              const afterDotOrComma = /[.,，．]\s*$/.test(before);
              cands.push({ yr: m[1], suf: m[2] || "", idx: yrStart, isRange, inParens, afterDotOrComma });
            }
            if (cands.length === 0) {
              const cjkYrRe = /[\u4e00-\u9fff]((?:18|19|20)\d{2})(?=年)/g;
              let cm;
              while ((cm = cjkYrRe.exec(src)) !== null) {
                cands.push({ yr: cm[1], suf: "", idx: cm.index + 1, isRange: false, inParens: false, afterDotOrComma: false });
              }
            }
            return cands;
          };
          const headCands = collectYears(nonAccessHead).filter((c) => !c.isRange);
          // Prefer earliest high-confidence publication year (inParens or afterDotOrComma) before later title/survey years
          const bestHead =
            headCands.find((c) => c.inParens || c.afterDotOrComma) ||
            headCands[0] ||
            null;
          let picked = bestHead;
          if (!picked) {
            const fullCands = collectYears(nonAccessText).filter((c) => !c.isRange);
            picked =
              fullCands.find((c) => c.inParens || c.afterDotOrComma) ||
              fullCands[0] ||
              null;
          }
          if (picked) {
            yearBase = picked.yr;
            yearFull = (picked.yr + picked.suf).toLowerCase();
            ymIdx = picked.idx;
          } else {
            const sm = nonAccessText.match(specialStatusRe);
            if (sm) {
              const stNorm = sm[1].toLowerCase().replace(/\s+/g, " ");
              yearBase = stNorm === "n. d." ? "n.d." : stNorm;
              yearFull = yearBase;
              ymIdx = sm.index;
            }
          }
        }
      }
      if (!yearBase) continue;

      const authorSliceEnd = Math.min(140, ymIdx > 0 ? ymIdx : 140);
      let authorPart = strippedText.slice(0, authorSliceEnd).replace(/[\s([（,，.]+$/, "").trim();
      let authorLower = foldLatin(authorPart);
      let firstSurname = "";
      let firstInitial = "";
      if (isDitto && prevEntry) {
        authorPart = prevEntry.authorPart;
        authorLower = prevEntry.authorLower;
        firstSurname = prevEntry.firstSurname;
        firstInitial = prevEntry.firstInitial;
      } else {
        const dotOrg = authorLower.match(/^([a-z]\.(?:[a-z]\.)+)/);
        const leadInit = !dotOrg ? authorLower.match(/^(?:[a-z]\.\s*)+([a-z\u0400-\u04ff][a-z\u0400-\u04ff'-]+)/) : null;
        const partSur = !dotOrg && !leadInit
          ? authorLower.match(/^((?:van\s+de(?:r|n)?|de\s+los|de\s+la|van|von|vom|de|del|della|la|le|di|du|da|al)\s+[a-z][a-z'-]+)/)
          : null;
        const fm = !dotOrg && !leadInit && !partSur ? authorLower.match(/^([a-z\u0400-\u04ff][a-z\u0400-\u04ff'-]+)\s*,\s*([a-z\u0400-\u04ff])/) : null;
        const fm2 = !dotOrg && !leadInit && !partSur && !fm ? authorLower.match(/^([a-z\u0400-\u04ff][a-z\u0400-\u04ff'-]+)/) : null;
        if (dotOrg) {
          firstSurname = dotOrg[1].replace(/[.\s]+/g, "");
        } else if (leadInit) {
          firstSurname = leadInit[1];
          const im = authorLower.match(/^([a-z])\./);
          if (im) firstInitial = im[1];
        } else if (partSur) {
          firstSurname = partSur[1];
        } else if (fm) {
          firstSurname = fm[1];
          firstInitial = fm[2];
        } else if (fm2) {
          firstSurname = fm2[1];
        }
      }
      const entry = Object.assign(baseEntry, {
        yearBase,
        yearFull,
        authorPart,
        authorLower,
        firstSurname,
        firstInitial,
      });
      prevEntry = entry;
      addYearKey(yearBase, entry);
      for (const ey of extraYears) addYearKey(ey, entry);
    }
    return { byYear, byNum, byId };
  }

  function getAcronym(phrase) {
    const words = String(phrase || "")
      .replace(/[()（）]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !/^(?:of|the|and|for|in|on|at|to)$/i.test(w));
    return words.length >= 2 ? words.map((w) => w[0].toLowerCase()).join("") : "";
  }

  function scoreCandidate(c, cleanAuthor, yearFull, hasCjk, parts, parsed) {
    const escRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let score = c.yearFull === yearFull ? 5 : 0;

    if (hasCjk) {
      const normRefAuth = c.authorPart.replace(/[·．]/g, ". ").replace(/\s+/g, " ");
      const normRefText = c.text.slice(0, 140).replace(/[·．]/g, ". ").replace(/\s+/g, " ");
      const names = cleanAuthor
        .replace(/等$/, "")
        .split(/[、,，\s和与及]+/)
        .filter((x) => x.length >= 2);
      const normFull = cleanAuthor.replace(/等$/, "").replace(/[·．]/g, ". ").replace(/\s+/g, " ").trim();
      if (normFull.length >= 3 && (normRefAuth.includes(normFull) || normRefText.includes(normFull))) {
        return score + (normRefAuth.startsWith(normFull) ? 16 : 14);
      }
      let matched = 0;
      for (const nm of names) {
        const nNorm = nm.replace(/[·．]/g, ". ");
        if (normRefAuth.includes(nNorm) || normRefText.includes(nNorm)) {
          score += matched === 0 ? 10 : 6;
          matched++;
        }
      }
      return matched > 0 ? score : 0;
    }

    // 1. Multi-word organization substring match (tolerant to dots/spaces, leading "the", and "and" <-> "&")
    const cleanLower = foldLatin(cleanAuthor);
    const cleanOrgNorm = cleanLower.replace(/^the\s+/, "").replace(/\s+and\s+/g, " & ").replace(/\./g, "").replace(/\s+/g, " ").trim();
    const refOrgNorm = c.authorLower.replace(/^the\s+/, "").replace(/\s+and\s+/g, " & ").replace(/\./g, "").replace(/\s+/g, " ").trim();
    const cleanCompact = cleanLower.replace(/[.\s]+/g, "");
    const refAuthCompact = c.authorLower.replace(/[.\s]+/g, "");
    if (cleanLower.length >= 4 && cleanLower.includes(" ") && c.authorLower.includes(cleanLower)) {
      return score + 14;
    }
    if (cleanOrgNorm.length >= 6 && cleanOrgNorm.includes(" ") && refOrgNorm.includes(cleanOrgNorm)) {
      return score + 14;
    }
    if (cleanCompact.length >= 7 && refAuthCompact.startsWith(cleanCompact)) {
      return score + 14;
    }

    // Do not let a multi-word organization name (e.g. "Union Taxi Cooperative") fall through
    // to single-word personal surname matching (which would mislink to "Taxi and Limousine Commission").
    if (
      cleanLower.includes(" ") &&
      /\b(?:cooperative|commission|corporation|company|association|institute|union|bank|office|bureau|department|ministry|foundation|council|committee|board|consortium|organization|organisation|federation|center|centre|university|agency|authority|fund)\b/.test(
        cleanLower,
      )
    ) {
      return 0;
    }

    // 2. Organization acronym match (e.g. "CLB" -> "China Labour Bulletin", "EU-OSHA", "WCWA")
    if (/^[A-Z]{2,8}(?:-[A-Z]{2,8})?$/.test(cleanAuthor)) {
      const ac = cleanAuthor.toLowerCase();
      if (new RegExp(`(?:^|[^a-z0-9])${escRe(ac)}(?:$|[^a-z0-9])`, "i").test(c.authorLower)) return score + 14;
      if (getAcronym(c.authorPart) === ac.replace(/-/g, "")) return score + 12;
    }

    // 3. Standard author surname / initial / full first name / particle surname / domain org / co-author matching
    if (!parsed.length) return 0;
    const first = parsed[0];
    const firstDomainBase = first.surname.replace(/\.(?:com|org|net|gov|edu|co\.uk|uk|de|fr|io|coop)$/i, "");
    const hasSurnameMatch = (term) => {
      if (!term) return false;
      const ft = foldLatin(term);
      const re = new RegExp(`(?:^|[^a-z0-9\u0400-\u04ff])${escRe(ft)}(?:$|[^a-z0-9\u0400-\u04ff])`, "i");
      return re.test(c.authorLower);
    };
    if (
      c.firstSurname === first.surname ||
      (firstDomainBase !== first.surname && c.firstSurname === firstDomainBase) ||
      (first.surname.includes(" ") && hasSurnameMatch(first.surname))
    ) {
      score += 10;
      if (first.initial && c.firstInitial === first.initial) score += 4;
      else if (first.initial && c.firstInitial && c.firstInitial !== first.initial && !first.firstName) score -= 8;
    } else if (hasSurnameMatch(first.surname) || (firstDomainBase !== first.surname && hasSurnameMatch(firstDomainBase))) {
      score += first.firstName ? 8 : 4;
    } else if (first.altSurname && hasSurnameMatch(first.altSurname)) {
      score += 8;
    } else {
      return 0;
    }
    for (let k = 1; k < parsed.length; k++) {
      if (hasSurnameMatch(parsed[k].surname) || (parsed[k].altSurname && hasSurnameMatch(parsed[k].altSurname))) {
        score += 6;
      }
    }
    return score;
  }

  function lookupReference(refMap, rawAuthorPart, rawYear) {
    if (!refMap || !rawYear) return null;
    const rawYearNorm = String(rawYear).trim().toLowerCase().replace(/\s+/g, " ");
    const isSpecialYear = /^(?:forthcoming|in press|n\.?\s*d\.?)$/.test(rawYearNorm);
    const yearFull = isSpecialYear ? (rawYearNorm === "n. d." || rawYearNorm === "nd" ? "n.d." : rawYearNorm) : rawYearNorm;
    const yearBase = isSpecialYear ? yearFull : yearFull.slice(0, 4);

    let cleanAuthor = String(rawAuthorPart || "").replace(/\s+/g, " ").trim();
    // Strip trailing original-edition year like "Max Weber [1921]" or "Weber (1921)"
    cleanAuthor = cleanAuthor.replace(/\s*[\[(](?:18|19|20)\d{2}[\])]\s*$/, "").trim();
    const leadSignalRe =
      /^(?:(?:see(?:\s+also)?|cf\.?|e\.g\.?|i\.e\.?|also|and|or|further|strikingly|including|as(?:\s+in)?|for\s+example|for\s+a\s+review(?:\s*,?\s*see)?|for\s+details(?:\s*,?\s*see)?|collected\s+in\s+directories\s+of|directories\s+of|cited\s+in|reviewed\s+in|discussed\s+in|described(?:\s+more\s+fully)?\s+in|an\s+exception\s+is|compare|contra|following|adapted\s+from|similarly|however|thus|hence|therefore|moreover|furthermore|instead|indeed|actually|finally|specifically|notably|interestingly|importantly|surprisingly|conversely|meanwhile|nevertheless|nonetheless|consequently|accordingly|otherwise|likewise)[,，:\s]+|(?:参见|参照|参考|根据|依据|按照|正如|如同|另见|引自|详见|例如|比如|例见|即如|类似|收录于|以及)[,，:\s]*|(?:见|如|按|而|但|且|或)(?:[,，:\s]+|(?=[A-Z\u00C0-\u024F])))/i;
    let prevA = "";
    while (cleanAuthor !== prevA) {
      prevA = cleanAuthor;
      cleanAuthor = cleanAuthor.replace(leadSignalRe, "").trim();
    }
    // If a Chinese clause precedes a Latin author name (e.g. "跨国模式见 Acemoglu and Restrepo",
    // "遵循 Belloni et al.", "转引自 Curtis", "一个例外是 Aveni"), strip the leading Chinese prefix
    if (/^[\u3400-\u9fff，,、：:\s]+(?=[A-Z\u00C0-\u024F])/.test(cleanAuthor)) {
      cleanAuthor = cleanAuthor.replace(/^[\u3400-\u9fff，,、：:\s]+/, "").trim();
    }
    cleanAuthor = cleanAuthor.replace(/(?:'s|’s|s['’])$/i, (m) => (m.toLowerCase().startsWith("s") ? "s" : "")).trim();
    if (!cleanAuthor || cleanAuthor.length > 120) return null;

    const parseAuthorCandidates = (authorStr) => {
      const strippedEtAl = authorStr.replace(/\bet\.?\s+al\.?(?:['’]s?)?/gi, "").replace(/\s*(?:等人|等)\s*$/g, "");
      const hasLatin = /[A-Za-z\u00C0-\u024F\u0400-\u04ff]{2,}/.test(strippedEtAl);
      const isCjk = /[\u3400-\u9fff]/.test(authorStr) && !hasLatin;
      const pts = isCjk
        ? []
        : strippedEtAl
            .split(/\s+(?:and|or)\s+|\s*(?:&|＆|和|与|及|或|[,，、])\s*/i)
            .map((s) => s.replace(/(?:'s|’s)$/i, "").trim())
            .filter(Boolean);
      const particleRe = /\b((?:van\s+de(?:r|n)?|de\s+los|de\s+la|van|von|vom|de|del|della|la|le|di|du|da|al)\s+[A-Z\u00C0-\u024F][A-Za-z\u00C0-\u024F'\u2019-]+)$/i;
      const prs = pts
        .map((p) => {
          // Only collapse line-break hyphens followed by whitespace; preserve hyphenated surnames like Ben-Ner, EU-OSHA
          const pClean = p.replace(/([a-z\u00C0-\u024F])-\s+([a-z\u00C0-\u024F])/gi, "$1$2").trim();
          const pm = pClean.match(particleRe);
          if (pm) return { initial: "", surname: foldLatin(pm[1]), altSurname: foldLatin(pm[1].split(/\s+/).pop()) };
          const dom = pClean.match(/^([A-Za-z0-9][A-Za-z0-9-]*(?:\.[a-z]{2,})+)$/i);
          if (dom) return { initial: "", surname: foldLatin(dom[1]) };
          const initFirst = pClean.match(/^([A-Z\u00C0-\u024F])\.\s*(?:[A-Z\u00C0-\u024F]\.\s*)?([A-Za-z\u00C0-\u024F\u0400-\u04ff][A-Za-z\u00C0-\u024F\u0400-\u04ff'\u2019-]+)$/);
          if (initFirst) return { initial: foldLatin(initFirst[1]), surname: foldLatin(initFirst[2]) };
          const plain = pClean.match(/^([A-Za-z\u00C0-\u024F\u0400-\u04ff][A-Za-z\u00C0-\u024F\u0400-\u04ff'\u2019-]+)(?:\s+([A-Z\u00C0-\u024F])\.?)?$/);
          if (plain) return { initial: plain[2] ? foldLatin(plain[2]) : "", surname: foldLatin(plain[1]) };
          const fullName = pClean.match(/([A-Z\u00C0-\u024F][A-Za-z\u00C0-\u024F'\u2019-]+)(?:\s+[A-Z\u00C0-\u024F]\.?)?\s+([A-Z\u00C0-\u024F][A-Za-z\u00C0-\u024F'\u2019-]+)$/);
          if (fullName) {
            return {
              initial: foldLatin(fullName[1])[0],
              firstName: foldLatin(fullName[1]),
              surname: foldLatin(fullName[2]),
              altSurname: foldLatin(fullName[1]),
            };
          }
          return null;
        })
        .filter(Boolean);
      return { hasCjk: isCjk, parts: pts, parsed: prs };
    };

    const { hasCjk, parts, parsed } = parseAuthorCandidates(cleanAuthor);

    // Exact-year pass first
    const exactCandidates = refMap.byYear.get(yearBase) || [];
    let best = null;
    let bestScore = 0;
    for (const c of exactCandidates) {
      const s = scoreCandidate(c, cleanAuthor, yearFull, hasCjk, parts, parsed);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    if (best && bestScore >= 10) return best;

    // Clause-embedded author fallback (e.g. "These data are described more fully in Park et al.")
    if (!hasCjk && /\s/.test(cleanAuthor)) {
      const clauseRe = /\b(?:see|in|by|of|is|are|from|following|cf\.?|e\.g\.?,?)\s+(?=[A-Z\u00C0-\u024F])/gi;
      let lastEnd = -1;
      let cm;
      while ((cm = clauseRe.exec(cleanAuthor)) !== null) {
        lastEnd = clauseRe.lastIndex;
      }
      if (lastEnd > 0 && lastEnd < cleanAuthor.length) {
        const tailAuthor = cleanAuthor.slice(lastEnd).trim();
        const tp = parseAuthorCandidates(tailAuthor);
        let tailBest = null;
        let tailBestScore = 0;
        for (const c of exactCandidates) {
          const s = scoreCandidate(c, tailAuthor, yearFull, tp.hasCjk, tp.parts, tp.parsed);
          if (s > tailBestScore) {
            tailBestScore = s;
            tailBest = c;
          }
        }
        if (tailBest && tailBestScore >= 10) return tailBest;
      }
    }

    // Safe ±1 year fallback (handles online-first vs print-issue drift like Fu, 2016 -> Fu, D. (2017))
    // For multi-author citations, require higher confidence (score >= 14, i.e. first + co-author match) and unique hit.
    if (!isSpecialYear && (parsed.length >= 1 || hasCjk || /^[A-Z]{2,8}(?:-[A-Z]{2,8})?$/.test(cleanAuthor))) {
      const minScore = parsed.length >= 2 ? 14 : 10;
      const yrNum = parseInt(yearBase, 10);
      const nearHits = [];
      for (const delta of [-1, 1]) {
        const nearList = refMap.byYear.get(String(yrNum + delta)) || [];
        for (const c of nearList) {
          const s = scoreCandidate(c, cleanAuthor, yearFull, hasCjk, parts, parsed);
          if (s >= minScore) nearHits.push(c);
        }
      }
      if (nearHits.length === 1) {
        return Object.assign({}, nearHits[0], { approximate: true, citedYear: yearBase });
      }
    }
    return null;
  }

  function clearRefTargetHighlight() {
    document.querySelectorAll(".cc-block.ref-target-active").forEach((el) => {
      el.classList.remove("ref-target-active");
    });
    document.querySelectorAll(".cc-ref-back-btn").forEach((el) => el.remove());
  }

  function returnToRefOrigin() {
    const origin = state.refJumpOrigin;
    if (!origin) return;
    state.refJumpOrigin = null;
    clearRefTargetHighlight();
    const pill = $("ref-return-pill");
    if (pill) pill.hidden = true;
    const main = $("reader-main");
    const targetEl = origin.blockId ? document.getElementById(`blk-${origin.blockId}`) : null;
    if (main && typeof origin.scrollTop === "number") {
      main.scrollTo({ top: origin.scrollTop, behavior: "smooth" });
    } else if (targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (targetEl) {
      targetEl.classList.remove("flash-highlight");
      void targetEl.offsetWidth;
      targetEl.classList.add("flash-highlight");
      setTimeout(() => targetEl.classList.remove("flash-highlight"), 5000);
    }
  }

  function jumpToReferenceBlock(refId, originBlockId) {
    const refEl = document.getElementById(`blk-${refId}`);
    if (!refEl) return;
    const main = $("reader-main");
    // Clicking the same active link again jumps right back to origin!
    if (
      state.refJumpOrigin &&
      state.refJumpOrigin.refId === refId &&
      state.refJumpOrigin.blockId === originBlockId
    ) {
      returnToRefOrigin();
      return;
    }
    state.refJumpOrigin = {
      blockId: originBlockId,
      refId,
      scrollTop: main ? main.scrollTop : 0,
    };
    clearRefTargetHighlight();
    refEl.classList.add("ref-target-active");
    refEl.classList.remove("flash-highlight");
    void refEl.offsetWidth;
    refEl.classList.add("flash-highlight");
    setTimeout(() => refEl.classList.remove("flash-highlight"), 5000);

    const actions = refEl.querySelector(".cc-block-actions");
    if (actions && !actions.querySelector(".cc-ref-back-btn")) {
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "cc-mini-btn cc-ref-back-btn";
      backBtn.textContent = "↩ 返回";
      backBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        returnToRefOrigin();
      });
      actions.insertBefore(backBtn, actions.firstChild);
    }

    if (!refEl.dataset.backBound) {
      refEl.dataset.backBound = "1";
      refEl.addEventListener("click", () => {
        if (!refEl.classList.contains("ref-target-active")) return;
        const sel = window.getSelection();
        if (sel && sel.toString().trim().length > 0) return;
        returnToRefOrigin();
      });
    }

    const pill = $("ref-return-pill");
    if (pill) pill.hidden = false;
    refEl.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Use inline <span role="button"> instead of <button> so Gecko allows wrapping mid-citation in justified text
  function createInlineRefEl(className, label, refEntry, blockId, titleText) {
    const el = document.createElement("span");
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.className = className;
    el.dataset.refId = refEntry.id;
    el.dataset.originId = blockId;
    el.textContent = label;
    el.title = titleText;
    el.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      jumpToReferenceBlock(refEntry.id, blockId);
    });
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        ev.stopPropagation();
        jumpToReferenceBlock(refEntry.id, blockId);
      }
    });
    return el;
  }

  function enhanceNumericRefsInEl(root, blockId, refMap) {
    if (!root || !refMap || !refMap.byNum || refMap.byNum.size === 0) return;

    const makeNumBtn = (label, refEntry, isSup = false) =>
      createInlineRefEl(
        "cc-author-ref cc-num-ref" + (isSup ? " cc-num-ref-inline-sup" : ""),
        label,
        refEntry,
        blockId,
        `${refEntry.text.slice(0, 140)}${refEntry.text.length > 140 ? "…" : ""}（点击跳转，再点返回）`,
      );

    const buildBracketFrag = (openB, inner, closeB, isSup) => {
      // Single numeric citation like [15] -> make the entire "[15]" one crisp button
      const single = inner.trim().match(/^(\d{1,3})$/);
      if (single) {
        const hit = refMap.byNum.get(parseInt(single[1], 10));
        if (!hit) return null;
        return { frag: makeNumBtn(`${openB}${inner.trim()}${closeB}`, hit, isSup), any: true };
      }
      // List/range citation like [8,12-13] or [1-3, 5] -> link each number individually while preserving punctuation
      const frag = document.createDocumentFragment();
      frag.appendChild(document.createTextNode(openB));
      let any = false;
      const tokens = inner.split(/(\s*[,，、;；\-–—~～]\s*)/);
      for (const tok of tokens) {
        if (/^\s*[,，、;；\-–—~～]\s*$/.test(tok)) {
          frag.appendChild(document.createTextNode(tok));
          continue;
        }
        const m = tok.match(/^(\s*)(\d{1,3})(\s*)$/);
        if (m) {
          const hit = refMap.byNum.get(parseInt(m[2], 10));
          if (hit) {
            if (m[1]) frag.appendChild(document.createTextNode(m[1]));
            frag.appendChild(makeNumBtn(m[2], hit, isSup));
            if (m[3]) frag.appendChild(document.createTextNode(m[3]));
            any = true;
            continue;
          }
        }
        frag.appendChild(document.createTextNode(tok));
      }
      frag.appendChild(document.createTextNode(closeB));
      return any ? { frag, any: true } : null;
    };

    const bracketBodyRe = /^([\[［])\s*(\d{1,3}(?:\s*[,，、;；\-–—~～]\s*\d{1,3})*)\s*([\]］])$/;
    const multiBracketBodyRe = /^(?:\s*(?:[\[［]\s*\d{1,3}(?:\s*[,，、;；\-–—~～]\s*\d{1,3})*\s*[\]］]|[\d\-–—~～,，、;；\s]+))+$/;
    const singleBracketGlobalRe = /([\[［])\s*(\d{1,3}(?:\s*[,，、;；\-–—~～]\s*\d{1,3})*)\s*([\]］])/g;

    const buildMultiBracketSup = (rawText) => {
      if (!multiBracketBodyRe.test(rawText)) return null;
      const sup = document.createElement("sup");
      sup.className = "cc-fn-sup cc-num-ref-sup";
      let any = false;
      let last = 0;
      singleBracketGlobalRe.lastIndex = 0;
      let gm;
      while ((gm = singleBracketGlobalRe.exec(rawText)) !== null) {
        if (gm.index > last) sup.appendChild(document.createTextNode(rawText.slice(last, gm.index)));
        const built = buildBracketFrag(gm[1], gm[2], gm[3], true);
        if (built) {
          sup.appendChild(built.frag);
          any = true;
        } else {
          sup.appendChild(document.createTextNode(gm[0]));
        }
        last = singleBracketGlobalRe.lastIndex;
      }
      if (last < rawText.length) sup.appendChild(document.createTextNode(rawText.slice(last)));
      return any ? sup : null;
    };

    // 1. Handle MinerU superscript math spans like <span class="cc-math-inline"><sup>[8,12-13]</sup></span> or <sup>[3][4]</sup>
    root.querySelectorAll("span.cc-math-inline").forEach((sp) => {
      if (sp.children.length !== 1 || sp.firstElementChild.tagName !== "SUP") return;
      const raw = sp.textContent.replace(/\\/g, "").trim();
      const sup = buildMultiBracketSup(raw);
      if (!sup) return;
      sp.replaceWith(sup);
    });

    // 1b. Handle real HTML <sup>[8,12-13]</sup> / <sup>[15]</sup> / <sup>[3][4]</sup> numeric citation elements
    root.querySelectorAll("sup").forEach((supEl) => {
      if (supEl.classList.contains("cc-fn-sup") || supEl.classList.contains("cc-num-ref-sup")) return;
      if (supEl.closest("code, pre, a, button, .cc-math-inline, .cc-math-block")) return;
      const raw = supEl.textContent.replace(/\\/g, "").trim();
      const sup = buildMultiBracketSup(raw);
      if (!sup) return;
      supEl.replaceWith(sup);
    });

    // 2. Handle plain text [15], ［15］, [8,12-13], [4][11][12], and literal <sup>[15]</sup>
    // Skip .cc-math-inline / .cc-math-block so math intervals like $[0,1]$ are never mislinked as ref [1]!
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let n;
    while ((n = walker.nextNode())) {
      const p = n.parentElement;
      if (!p || p.closest("code, pre, a, button, .cc-fn-sup, .cc-author-ref, .cc-num-ref-sup, .cc-math-inline, .cc-math-block")) continue;
      if (/[\[［]\s*\d{1,3}(?:\s*[,，、;；\-–—~～]\s*\d{1,3})*\s*[\]］]/.test(n.nodeValue)) {
        textNodes.push(n);
      }
    }
    const tokenRe = /<sup>\s*([\[［])\s*(\d{1,3}(?:\s*[,，、;；\-–—~～]\s*\d{1,3})*)\s*([\]］])\s*<\/sup>|([\[［])\s*(\d{1,3}(?:\s*[,，、;；\-–—~～]\s*\d{1,3})*)\s*([\]］])/gi;
    for (const tn of textNodes) {
      const src = tn.nodeValue;
      tokenRe.lastIndex = 0;
      let m;
      let lastIdx = 0;
      let changed = false;
      const frag = document.createDocumentFragment();
      while ((m = tokenRe.exec(src)) !== null) {
        const isSup = Boolean(m[1]);
        const openB = m[1] || m[4];
        const inner = m[2] || m[5];
        const closeB = m[3] || m[6];
        const built = buildBracketFrag(openB, inner, closeB, true);
        if (!built) continue;
        if (m.index > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
        const sup = document.createElement("sup");
        sup.className = "cc-fn-sup cc-num-ref-sup";
        sup.appendChild(built.frag);
        frag.appendChild(sup);
        lastIdx = tokenRe.lastIndex;
        changed = true;
      }
      if (!changed) continue;
      if (lastIdx < src.length) frag.appendChild(document.createTextNode(src.slice(lastIdx)));
      tn.replaceWith(frag);
    }
  }

  function enhanceAuthorYearRefsInEl(root, blockId, refMap, opts = null) {
    if (!root || !refMap || !refMap.byYear || refMap.byYear.size === 0) return;
    const yrPat = "(?:(?:18|19|20)\\d{2}[a-z]?|forthcoming|in\\s+press|n\\.\\s*d\\.)";
    const hasYearLikeRe = new RegExp(`\\b${yrPat}`, "i");
    const preCheckRe = /[（(\[][^（）()]{0,520}(?:(?:18|19|20)\d{2}[a-z]?|forthcoming|in\s+press|n\.\s*d\.)[^（）()]{0,80}[）)\]]/i;
    const findUnclosedOpenIdx = (s) => {
      const stack = [];
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === "(" || ch === "（") stack.push(i);
        else if ((ch === ")" || ch === "）") && stack.length > 0) stack.pop();
      }
      return stack.length > 0 ? stack[stack.length - 1] : -1;
    };
    const findOrphanCloseIdx = (s) => {
      let depth = 0;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === "(" || ch === "（") depth++;
        else if (ch === ")" || ch === "）") {
          if (depth === 0) return i;
          depth--;
        }
      }
      return -1;
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let n;
    while ((n = walker.nextNode())) {
      const p = n.parentElement;
      if (!p || p.closest("code, pre, a, button, .cc-fn-sup, .cc-author-ref, .cc-math-block")) continue;
      const val = n.nodeValue || "";
      if (preCheckRe.test(val) || (hasYearLikeRe.test(val) && /[（()）]/.test(val))) {
        textNodes.push(n);
      }
    }

    const parenRe = /([（(])([^（）()]{1,520})([）)])|(\[)((?:18|19|20)\d{2}[a-z]?(?:\s*\/\s*(?:18|19|20)\d{2}[a-z]?)?|forthcoming|in\s+press|n\.\s*d\.)(\])/gi;
    const mkRefBtn = (label, refEntry) => {
      const prefix = refEntry.approximate
        ? `原文标 ${refEntry.citedYear}，参考文献为 ${refEntry.yearBase}（疑为首发/刊期年份差）：`
        : "";
      return createInlineRefEl(
        "cc-author-ref" + (refEntry.approximate ? " cc-author-ref-approx" : ""),
        label,
        refEntry,
        blockId,
        `${prefix}${refEntry.text.slice(0, 140)}${refEntry.text.length > 140 ? "…" : ""}（点击跳转，再点返回）`,
      );
    };

    let localPrevUnclosed = Boolean(opts && opts.prevUnclosedParen);
    const extractNarrativeAuthor = (beforeText) => {
      const nonAuthorLeadWordRe =
        /^(?:similarly|however|thus|hence|therefore|moreover|furthermore|further|instead|indeed|actually|finally|first|second|third|specifically|notably|interestingly|importantly|surprisingly|conversely|meanwhile|nevertheless|nonetheless|consequently|accordingly|otherwise|likewise|overall|again|alternatively|crucially|particularly|especially|typically|generally|usually|often|sometimes|occasionally|recently|previously|earlier|later|next|then|now|here|there|still|yet|also|even|only|just|although|though|whereas|while|because|since|unless|until|relatedly|strikingly|remarkably|notwithstanding|additionally|accordingly|evidently|apparently|arguably|unsurprisingly|fortuitously|fortunately|unfortunately|ironically|curiously|interestingly|example|instance|addition|contrast|fact|summary|short|conclusion|parallel|particular|general|turn|essence|practice|theory|reality|principle|retrospect|contrast|germany|china|america|france|japan|europe|australia|canada|britain|england|sweden|norway|denmark|finland|netherlands|italy|spain|india|brazil|russia|korea|singapore|taiwan|usa|uk|french|german|british|american|chinese|japanese|european|australian|united\s+states|barnes\s*&\s*noble|deliveroo)$/i;
      let tail = String(beforeText || "").slice(-140);
      // Strip trailing reporting clauses (", who write") & possessives ("'s", "’s", "s’")
      tail = tail
        .replace(/,\s*who\s+(?:write|writes|wrote|argue|argues|argued|note|notes|noted|find|finds|found|show|shows|shown|observe|observes|observed|suggest|suggests|report|reports|estimate|estimates|point\s+out|claim|claims)\s*$/i, "")
        .replace(/(?:'s|’s)\s*$/i, "")
        .replace(/s['’]\s*$/i, "s")
        .replace(/\s+$/, "");

      // English (including Chinese-translated connectors like "Edelman 和 Luca", "Dawes、McTavish 和 Shaklee",
      // "Berger 与 Luckman", "Margaret Stark 等人", "et. al", and full/particle names)
      const capToken = "(?:[A-Z\\u00C0-\\u024F]\\.\\s*|[A-Z\\u00C0-\\u024F][A-Za-z\\u00C0-\\u024F'\\u2019-]+|(?:van\\s+de(?:r|n)?|de\\s+los|de\\s+la|van|von|vom|de|del|della|la|le|di|du|da)\\s+[A-Z\\u00C0-\\u024F][A-Za-z\\u00C0-\\u024F'\\u2019-]+)";
      const nameSeq = `${capToken}(?:\\s+${capToken}){0,2}`;
      const orgRe = tail.match(
        /((?:[A-Z][A-Za-z'&-]+\s+){1,6}(?:of|for|in|the|on)?\s*(?:[A-Z][A-Za-z'&-]+\s*){1,3})$/,
      );
      const en = tail.match(
        new RegExp(
          `(?:^|[^\\w\\u00C0-\\u024F'\\u2019-])(${nameSeq}(?:\\s*(?:and|&|＆|和|与|及|,|、)\\s*${nameSeq}){0,4}(?:\\s*(?:et\\.?\\s+al\\.?|等人|等))?)\\s*$`,
          "i",
        ),
      );
      if (en) {
        let cand = en[1].trim();
        const tokens = cand.split(/\s+/);
        let start = 0;
        for (let i = 0; i < tokens.length; i++) {
          const w = tokens[i];
          const isCap = /^[A-Z\u00C0-\u024F]/.test(w);
          const isConnOrPart = /^(?:van|von|vom|de|del|della|la|le|di|du|da|and|&|＆|和|与|及|et\.?|al\.?|等人|等)$/i.test(w);
          if (!isCap && !isConnOrPart && !/^[A-Z\u00C0-\u024F].*[、,]$/.test(w)) start = i + 1;
        }
        cand = tokens.slice(start).join(" ").trim();
        // Strip leading transition adverbs / conjunctions / places separated by commas (tightened against greedy capture)
        let prevCand = "";
        while (cand !== prevCand) {
          prevCand = cand;
          cand = cand
            .replace(/^(?:for\s+(?:example|instance|details|[A-Z][a-z]+)|in\s+(?:addition|contrast|fact|summary|short|conclusion|particular|general|turn|essence|practice|theory|reality|principle|retrospect)|on\s+the\s+other\s+hand|by\s+contrast|for\s+[A-Z][a-z]+),\s+/i, "")
            .replace(/^(?:See|As|In|By|For|From|Like|With|And|But|While|Since|Also|After|Cf\.?|MIT|Harvard|Stanford|Yale|Oxford|Cambridge|Nobel|Professor|Prof\.?|Dr\.?|Although|Though|Whereas|Because|Unless|Until|Further|Strikingly|Relatedly)\s+/i, "")
            .replace(/^([A-Za-z\u00C0-\u024F\s&]+),\s+(?=(?:and\s+|&\s*)?[A-Z\u00C0-\u024F])/i, (m, prefix) => {
              const pTrim = prefix.trim();
              if (nonAuthorLeadWordRe.test(pTrim)) return "";
              // Multi-place / transition prefix ending in "and <Place>," before a single author ("United States, Germany and Sweden, Thelen")
              const words = pTrim.split(/[\s,]+/).filter(Boolean);
              if (words.length >= 2 && words.every((w) => /^(?:and|or|&|of|the|in)$/i.test(w) || nonAuthorLeadWordRe.test(w))) return "";
              // Single adverb ending in "-ly" followed by comma + author clause ("Relatedly, Acquisti and Gross")
              if (/ly$/i.test(pTrim) && pTrim.length >= 5) return "";
              // Trailing comma right before "and/&, Author" when prefix is a non-surname word ("French, and Young")
              return m;
            })
            .replace(/^(?:and|or|&)\s+/i, "")
            .trim();
        }
        // Strip leading bare CJK connectors attached to English names (e.g. "以及 Younkin 和 Kuppuswamy")
        cand = cand.replace(/^(?:以及|参照|参考|根据|依据|按照|正如|如同|例如|比如|参见|类似|而|但|且|如|见|据|按|像|和|与|及)+\s*/, "").trim();
        if (cand && /[A-Z\u00C0-\u024F]/.test(cand)) return cand;
      }
      if (orgRe && /(?:Federation|Association|Institute|Ministry|Bank|Union|Commission|Report|Organization|Organisation|Bureau|Department|Committee|Council)\b/.test(orgRe[1])) {
        return orgRe[1].trim();
      }
      // Chinese: "边燕杰", "边燕杰、张文宏", "陈云松等" (capture up to 7 chars before stripping leading verbs/conjunctions)
      const zh = tail.match(/([\u4e00-\u9fff]{2,7}(?:[、和与及][\u4e00-\u9fff]{2,4}){0,3}(?:等人|等)?)\s*$/);
      if (zh) {
        return zh[1]
          .replace(/^(?:本研究|本文|我们|学者|教授|博士|研究|正如|如同|参考|参照|依据|按照|例如|比如|参见|类似|同时|此外|而且|并且|因此|所以|然而|但是|以及|还有|据|按|根据|如|见|像|在|由|从|对|而|但|且)+/, "")
          .trim();
      }
      return "";
    };

    const splitCitationSegments = (innerText) => {
      // Split into alternating [{isSep:false, text}, {isSep:true, text}, ...] while preserving exact connectors
      const splitRe = new RegExp(
        `((?:18|19|20)\\d{2}[a-z]?(?:\\s*[:：]\\s*(?:pp?\\.?\\s*)?[\\d\\-–—ivxlcIVXLC]+)?|forthcoming|in\\s+press|n\\.\\s*d\\.)(\\s*[;；]\\s*|\\s*亦见\\s*|\\s*(?:[,，]?\\s*(?:and|or|&|＆|和|与|及|或)|、)\\s+(?=(?!(?:Ch(?:ap)?|Sec|Fig|Table|Vol|No|Ed|Panel|Appendix|Part|Eq(?:uation)?|Note|Model|And|Or|Cf|pp?\\.\\s*\\d|p\\.\\s*\\d|chapter|第|表)\\b)[A-Z\\u00C0-\\u024F\\u3400-\\u9fff])|\\s*,\\s*(?=(?!(?:Ch(?:ap)?|Sec|Fig|Table|Vol|No|Ed|Panel|Appendix|Part|Eq(?:uation)?|Note|Model|And|Or|Cf|pp?\\.\\s*\\d|p\\.\\s*\\d|chapter|the\\s+same|especially|esp\\.?|for\\s+(?:a|an|details|examples?|review|overview|further|this|discussion)|reviewed\\s+above|italics|original|compiled|cited|第|表|和第|以及第)\\b)[A-Z\\u00C0-\\u024F\\u3400-\\u9fff])|\\s+(?=[\\u4e00-\\u9fff]{2,5}(?:等|[\\s,，、]|(?:18|19|20)\\d{2})))`,
        "gi",
      );
      const rawTokens = [];
      let cur = 0;
      let sm;
      splitRe.lastIndex = 0;
      while ((sm = splitRe.exec(innerText)) !== null) {
        const sepStart = sm.index + sm[1].length;
        const sepEnd = sm.index + sm[0].length;
        const sepText = innerText.slice(sepStart, sepEnd);
        // Do not split if this separator is a bare ";" handled below—both work identically as sep
        if (sepStart > cur) rawTokens.push({ isSep: false, text: innerText.slice(cur, sepStart) });
        if (sepText) {
          const isPlainComma = /^\s*,\s*$/.test(sepText);
          rawTokens.push({ isSep: true, text: isPlainComma ? "\u0001" : sepText });
        }
        cur = sepEnd;
      }
      if (cur < innerText.length) rawTokens.push({ isSep: false, text: innerText.slice(cur) });

      // Further split remaining plain chunks on ";" / "；"
      const finalTokens = [];
      for (const tok of rawTokens) {
        if (tok.isSep) {
          finalTokens.push(tok);
          continue;
        }
        const parts = tok.text.split(/([;；])/);
        for (const p of parts) {
          if (!p) continue;
          finalTokens.push({ isSep: p === ";" || p === "；", text: p });
        }
      }
      return finalTokens;
    };

    const zhTrailRe =
      /\s*((?:的名录中|中引用的文献|所引用的著作|所讨论的|所述|的综述|的方法衡量|所言|原文强调|中的记录|中综述|构建并使用|定义的[^，；。）)]*|等人?|[,，]?\s*(?:尤其是?|特别是?)?第\s*\d+\s*[页章](?:和第\s*\d+\s*[页章])?|[,，]?\s*表\s*\d+(?:[-–]\d+)?[，,\s]*第\s*\d+\s*页))\s*$/;
    const enTrailRe =
      /(?:[,，;:]?\s+(?:for\s+(?:a\s+)?(?:reviews?|details|examples?|overview|summary|further\s+discussion|discussions?\s+of\s+[^;)]{1,40}|a\s+notable\s+exception|an\s+extended\s+discussion|this\s+argument|a\s+more\s+detailed\s+[^;)]{1,40})|reviewed\s+above|italics\s+in\s+original|original\s+emphasis|especially\s+pp?\.\s*[\d\-–—ivxlcIVXLC]+|chapters?\s+\d+(?:\s*(?:and|-|–)\s*\d+)?|ch\.\s*\d+))\s*\.?$/i;

    const linkCitationInner = (inner, openP, closeP) => {
      const tokens = splitCitationSegments(inner);
      let parenChanged = false;
      let lastAuthor = "";
      let lastYearBase = "";
      const segFrag = document.createDocumentFragment();
      if (openP) segFrag.appendChild(document.createTextNode(openP));

      for (let si = 0; si < tokens.length; si++) {
        const tok = tokens[si];
        const seg = tok.text;
        if (tok.isSep) {
          segFrag.appendChild(document.createTextNode(seg === "\u0001" ? ", " : seg));
          continue;
        }
        const leadWs = (seg.match(/^\s*/) || [""])[0];
        const trailWs = (seg.match(/\s*$/) || [""])[0];
        let trimmed = seg.trim();

        // Glued 8-digit years (e.g. "彭泗清 20002003" -> "2000" & "2003")
        const gluedYrs = trimmed.match(/^(.+?)[,，\s]*((?:18|19|20)\d{2})((?:18|19|20)\d{2})$/);
        if (gluedYrs) {
          const aText = gluedYrs[1].trim();
          const h1 = lookupReference(refMap, aText, gluedYrs[2]);
          const h2 = lookupReference(refMap, aText, gluedYrs[3]);
          if (h1 || h2) {
            if (leadWs) segFrag.appendChild(document.createTextNode(leadWs));
            segFrag.appendChild(document.createTextNode(aText + " "));
            segFrag.appendChild(h1 ? mkRefBtn(gluedYrs[2], h1) : document.createTextNode(gluedYrs[2]));
            segFrag.appendChild(h2 ? mkRefBtn(gluedYrs[3], h2) : document.createTextNode(gluedYrs[3]));
            if (trailWs) segFrag.appendChild(document.createTextNode(trailWs));
            lastAuthor = aText;
            lastYearBase = gluedYrs[3];
            parenChanged = true;
            continue;
          }
        }

        // Strip trailing Chinese/English explanatory clauses before matching year (restored outside button as trailPlain)
        let strippedTrail = "";
        let ztm;
        while ((ztm = trimmed.match(zhTrailRe)) !== null && ztm[1]) {
          strippedTrail = ztm[0] + strippedTrail;
          trimmed = trimmed.slice(0, ztm.index).trim();
        }
        const etm = !strippedTrail ? trimmed.match(enTrailRe) : null;
        if (etm) {
          strippedTrail = etm[0];
          trimmed = trimmed.slice(0, etm.index).trim();
        }

        // Match "Author, 1993" / "Author 1970, 1971, 1976" / "Kuran，1991、1995、1997" / "Author, 2016a,b" / "边燕杰，2004"
        const multiCm = trimmed.match(
          /^([^,，\d]+?)([,，\s]+)((?:18|19|20)\d{2}[a-z]?(?:\s*[,，、]\s*(?:(?:18|19|20)\d{2}[a-z]?|[a-z]))+)$/i,
        );
        const locatorRe =
          "(?:\\s*[:：,，]\\s*(?:(?:pp?\\.?|chaps?\\.?|ch\\.?|secs?\\.?|figs?\\.?|tables?\\.?|esp\\.?|vol\\.?|no\\.?|n\\.?|第)\\s*)?[\\d\\-–—\\s,，a-zA-Z.页章表]+)?\\.?$";
        const cm = !multiCm
          ? trimmed.match(
              new RegExp(
                `^(.+?)[,，\\s]+(?:[\\[(](?:18|19|20)\\d{2}[\\])]\\s+)?((?:18|19|20)\\d{2}[a-z]?(?:\\s*(?:\\/|\\s*[\\[(])\\s*(?:18|19|20)\\d{2}[a-z]?\\s*[\\])]?)?|forthcoming|in\\s+press|n\\.\\s*d\\.)${locatorRe}`,
                "i",
              ),
            ) || trimmed.match(/^([\u4e00-\u9fff]{2,6}等?)\s*((?:18|19|20)\d{2}[a-z]?)$/)
          : null;
        const yrOnly =
          !multiCm && !cm
            ? trimmed.match(/^((?:18|19|20)\d{2}[a-z]?|forthcoming|in\s+press|n\.\s*d\.)(?:\s*[:：,，]\s*(?:pp?\.\s*|第\s*)?[\d\-–—\s,，ivxlcIVXLC页章]+)?$/i)
            : null;
        const letterOnly = !multiCm && !cm && !yrOnly && lastYearBase ? trimmed.match(/^([a-z])$/i) : null;

        if (multiCm) {
          const aText = multiCm[1].trim();
          const aSep = multiCm[2];
          const yrs = multiCm[3].split(/(\s*[,，、]\s*)/);
          const mkBtn = (label, refEntry) =>
            createInlineRefEl(
              "cc-author-ref" + (refEntry.approximate ? " cc-author-ref-approx" : ""),
              label,
              refEntry,
              blockId,
              `${refEntry.text.slice(0, 140)}${refEntry.text.length > 140 ? "…" : ""}（点击跳转，再点返回）`,
            );
          let anyHit = false;
          let localYearBase = "";
          const tempFrag = document.createDocumentFragment();
          if (leadWs) tempFrag.appendChild(document.createTextNode(leadWs));
          tempFrag.appendChild(document.createTextNode(aText + aSep));
          for (const part of yrs) {
            if (/^\s*[,，、]\s*$/.test(part)) {
              tempFrag.appendChild(document.createTextNode(part));
              continue;
            }
            const pTrim = part.trim();
            const yrQuery = /^\d{4}/.test(pTrim) ? pTrim : localYearBase ? localYearBase + pTrim : "";
            const hit = yrQuery ? lookupReference(refMap, aText, yrQuery) : null;
            if (hit) {
              if (/^\d{4}/.test(pTrim)) localYearBase = pTrim.slice(0, 4);
              tempFrag.appendChild(mkBtn(pTrim, hit));
              anyHit = true;
              lastAuthor = aText;
              lastYearBase = localYearBase;
            } else {
              tempFrag.appendChild(document.createTextNode(part));
            }
          }
          if (strippedTrail) tempFrag.appendChild(document.createTextNode(strippedTrail));
          if (trailWs) tempFrag.appendChild(document.createTextNode(trailWs));
          if (anyHit) {
            segFrag.appendChild(tempFrag);
            parenChanged = true;
          } else {
            segFrag.appendChild(document.createTextNode(seg));
          }
          continue;
        }

        let entry = null;
        if (cm) {
          const yrTok = cm[2];
          if (yrTok.includes("/")) {
            const [y1, y2] = yrTok.split("/").map((x) => x.trim());
            entry = lookupReference(refMap, cm[1], y2) || lookupReference(refMap, cm[1], y1);
            if (entry) lastYearBase = y2.slice(0, 4);
          } else {
            entry = lookupReference(refMap, cm[1], yrTok);
            if (entry && /^\d{4}/.test(yrTok)) lastYearBase = yrTok.slice(0, 4);
          }
          if (entry) lastAuthor = cm[1];
        } else if (yrOnly && lastAuthor) {
          entry = lookupReference(refMap, lastAuthor, yrOnly[1]);
          if (entry && /^\d{4}/.test(yrOnly[1])) lastYearBase = yrOnly[1].slice(0, 4);
        } else if (letterOnly && lastAuthor && lastYearBase) {
          entry = lookupReference(refMap, lastAuthor, lastYearBase + letterOnly[1]);
        }

        if (entry) {
          if (leadWs) segFrag.appendChild(document.createTextNode(leadWs));
          const prefix = entry.approximate
            ? `原文标 ${entry.citedYear}，参考文献为 ${entry.yearBase}（疑为首发/刊期年份差）：`
            : "";
          let leadPlain = "";
          let btnLabel = trimmed;
          let trailPlain = strippedTrail;
          if (cm && btnLabel.endsWith(".")) {
            btnLabel = btnLabel.slice(0, -1);
            trailPlain = "." + trailPlain;
          }
          const sigMatch =
            cm &&
            btnLabel.match(
              /^((?:(?:see(?:\s+also)?|cf\.?|e\.g\.?|i\.e\.?|also|and|or|further|strikingly|including|as(?:\s+in)?|for\s+example|for\s+a\s+review(?:\s*,?\s*see)?|for\s+details(?:\s*,?\s*see)?|collected\s+in\s+directories\s+of|directories\s+of|cited\s+in|reviewed\s+in|discussed\s+in|described(?:\s+more\s+fully)?\s+in|an\s+exception\s+is|compare|contra|following|adapted\s+from)[,，:\s]+|(?:参见|另见|引自|详见|例如|比如|例见|即如|收录于|根据|依据|以及)[,，:\s]*|(?:见|如|按|或)[,，:\s]+)+)(.+)$/i,
            );
          if (sigMatch && sigMatch[2]) {
            leadPlain = sigMatch[1];
            btnLabel = sigMatch[2];
          } else if (cm && /^[\u3400-\u9fff，,、：:\s]+(?=[A-Z\u00C0-\u024F])/.test(btnLabel)) {
            const zhLead = btnLabel.match(/^([\u3400-\u9fff，,、：:\s]+)(?=[A-Z\u00C0-\u024F])/);
            if (zhLead) {
              leadPlain = zhLead[1];
              btnLabel = btnLabel.slice(leadPlain.length);
            }
          } else if (
            cm &&
            !/[\u3400-\u9fff]/.test(btnLabel) &&
            !/^(?:(?:U\.?\s*S\.?|U\.?\s*K\.?)\s+)?(?:The\s+)?[A-Z][A-Za-z.&'-]*(?:\s+(?:of|for|the|and|on|[A-Z][A-Za-z.&'-]*)){0,6}\s+(?:Department|Ministry|Bureau|Office|Commission|Bank|Association|Institute|University|Organization|Organisation|Federation|Council|Committee|Board|Agency|Authority|Fund|Consortium)\b/.test(btnLabel)
          ) {
            const clauseRe = /\b(?:see|in|by|of|is|are|from|following|cf\.?|e\.g\.?,?)\s+(?=[A-Z\u00C0-\u024F])/gi;
            let lastEnd = -1;
            let clm;
            while ((clm = clauseRe.exec(btnLabel)) !== null) {
              lastEnd = clauseRe.lastIndex;
            }
            if (lastEnd > 0 && lastEnd < btnLabel.length) {
              leadPlain = btnLabel.slice(0, lastEnd);
              btnLabel = btnLabel.slice(lastEnd);
            }
          }
          if (leadPlain) segFrag.appendChild(document.createTextNode(leadPlain));
          const btn = createInlineRefEl(
            "cc-author-ref" + (entry.approximate ? " cc-author-ref-approx" : ""),
            btnLabel,
            entry,
            blockId,
            `${prefix}${entry.text.slice(0, 140)}${entry.text.length > 140 ? "…" : ""}（点击跳转，再点返回）`,
          );
          segFrag.appendChild(btn);
          if (trailPlain) segFrag.appendChild(document.createTextNode(trailPlain));
          if (trailWs) segFrag.appendChild(document.createTextNode(trailWs));
          parenChanged = true;
        } else {
          segFrag.appendChild(document.createTextNode(seg));
        }
      }
      if (!parenChanged) return null;
      if (closeP) segFrag.appendChild(document.createTextNode(closeP));
      return segFrag;
    };

    for (const tn of textNodes) {
      const src = tn.nodeValue;
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let nodeChanged = false;

      // 1. Orphan closing citation half at the start of a node when the previous block/paragraph left an unclosed "(" / "（"
      const orphanCloseIdx = localPrevUnclosed ? findOrphanCloseIdx(src) : -1;
      if (orphanCloseIdx > 0 && orphanCloseIdx <= 520) {
        const headInner = src.slice(0, orphanCloseIdx);
        if (hasYearLikeRe.test(headInner)) {
          const headFrag = linkCitationInner(headInner, "", src[orphanCloseIdx]);
          if (headFrag) {
            frag.appendChild(headFrag);
            lastIdx = orphanCloseIdx + 1;
            nodeChanged = true;
          }
        }
      }

      // 2. Normal paired parens (...) / （...） / narrative [YYYY]
      parenRe.lastIndex = lastIdx;
      let m;
      while ((m = parenRe.exec(src)) !== null) {
        const openP = m[1] || m[4];
        const inner = m[2] !== undefined ? m[2] : m[5];
        const closeP = m[3] || m[6];
        if (!hasYearLikeRe.test(inner)) continue;

        // Square brackets are only allowed for narrative bracketed years like "Gawer and Cusumano [2002]"
        const innerTrim = inner.trim();
        const isNarrativeYearExpr =
          /^(?:(?:18|19|20)\d{2}[a-z]?(?:\s*\/\s*(?:18|19|20)\d{2}[a-z]?)?|forthcoming|in\s+press|n\.\s*d\.)(?:\s*[:：,，;；]\s*(?:(?:pp?\.\s*|ch(?:ap)?\.?\s*|第\s*)?[\d\-–—ivxlcIVXLC]+(?:\s*(?:页|章)(?:和第\s*\d+\s*(?:页|章))?)?|(?:18|19|20)\d{2}[a-z]?|[a-z](?=\s*(?:[,，;；]|$))))*$/i.test(
            innerTrim,
          );
        if (openP === "[" && !isNarrativeYearExpr) continue;

        // Narrative citation: Author Name (1983) / Author (2017, 2018, 2019) / Author [2002] / 边燕杰（2004） / 李骏(2016;2018) / (1916/1944)
        if (isNarrativeYearExpr) {
          const narrAuthor = extractNarrativeAuthor(src.slice(0, m.index));
          if (narrAuthor) {
            const parts = inner.split(/(\s*[,，;；]\s*)/);
            const nFrag = document.createDocumentFragment();
            let anyHit = false;
            let lastNarrYearBase = "";
            nFrag.appendChild(document.createTextNode(openP));
            for (const part of parts) {
              if (/^\s*[,，;；]\s*$/.test(part)) {
                nFrag.appendChild(document.createTextNode(part));
                continue;
              }
              const pTrim = part.trim();
              const slashYm = pTrim.match(/^((?:18|19|20)\d{2}[a-z]?)\s*\/\s*((?:18|19|20)\d{2}[a-z]?)$/);
              const ym = !slashYm ? pTrim.match(/^((?:18|19|20)\d{2}[a-z]?|forthcoming|in\s+press|n\.\s*d\.)(?:\s*[:：].*)?$/i) : null;
              const compactLetter = !slashYm && !ym && lastNarrYearBase ? pTrim.match(/^([a-z])$/i) : null;
              let hit = null;
              if (slashYm) {
                hit = lookupReference(refMap, narrAuthor, slashYm[2]) || lookupReference(refMap, narrAuthor, slashYm[1]);
                if (hit) lastNarrYearBase = slashYm[2].slice(0, 4);
              } else if (ym) {
                hit = lookupReference(refMap, narrAuthor, ym[1]);
                if (hit && /^\d{4}/.test(ym[1])) lastNarrYearBase = ym[1].slice(0, 4);
              } else if (compactLetter) {
                hit = lookupReference(refMap, narrAuthor, lastNarrYearBase + compactLetter[1]);
              }
              if (hit) {
                const lead = (part.match(/^\s*/) || [""])[0];
                const trail = (part.match(/\s*$/) || [""])[0];
                if (lead) nFrag.appendChild(document.createTextNode(lead));
                nFrag.appendChild(mkRefBtn(pTrim, hit));
                if (trail) nFrag.appendChild(document.createTextNode(trail));
                anyHit = true;
              } else {
                nFrag.appendChild(document.createTextNode(part));
              }
            }
            if (anyHit) {
              if (m.index > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
              nFrag.appendChild(document.createTextNode(closeP));
              frag.appendChild(nFrag);
              lastIdx = parenRe.lastIndex;
              nodeChanged = true;
              continue;
            }
          }
        }
        if (openP === "[") continue;

        const segFrag = linkCitationInner(inner, openP, closeP);
        if (segFrag) {
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
          frag.appendChild(segFrag);
          lastIdx = parenRe.lastIndex;
          nodeChanged = true;
        }
      }

      // 3. Unclosed opening citation half at the end of a node (e.g. "(Gandini, 2019; ...; Thelen, 2019;")
      const unclosedOpenIdx = findUnclosedOpenIdx(src);
      let endsWithUnclosedCit = false;
      if (unclosedOpenIdx >= lastIdx && src.length - unclosedOpenIdx <= 520) {
        const tailInner = src.slice(unclosedOpenIdx + 1);
        if (hasYearLikeRe.test(tailInner)) {
          endsWithUnclosedCit = true;
          const tailFrag = linkCitationInner(tailInner, src[unclosedOpenIdx], "");
          if (tailFrag) {
            if (unclosedOpenIdx > lastIdx) frag.appendChild(document.createTextNode(src.slice(lastIdx, unclosedOpenIdx)));
            frag.appendChild(tailFrag);
            lastIdx = src.length;
            nodeChanged = true;
          }
        }
      }
      localPrevUnclosed = endsWithUnclosedCit;

      if (!nodeChanged) continue;
      if (lastIdx < src.length) frag.appendChild(document.createTextNode(src.slice(lastIdx)));
      tn.replaceWith(frag);
    }
  }

  function updateBlockTranslation(blockId) {
    updateFootnoteRowTranslation(blockId);
    updateOutlineItemTranslation(blockId);
    const card = document.getElementById(`blk-${blockId}`);
    if (!card) return;
    const dst = card.querySelector(".cc-col-dst");
    if (!dst) return;
    const blocks = (state.doc && state.doc.blocks) || [];
    const hasTrailingUnclosedCit = (rawText) => {
      const s = String(rawText || "");
      const stack = [];
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === "(" || ch === "（") stack.push(i);
        else if ((ch === ")" || ch === "）") && stack.length > 0) stack.pop();
      }
      if (!stack.length) return false;
      const tail = s.slice(stack[stack.length - 1] + 1);
      return tail.length <= 520 && /(?:18|19|20)\d{2}/.test(tail);
    };

    const prevNonHiddenText = (idx, isTr) => {
      for (let j = idx - 1; j >= 0; j--) {
        const pb = blocks[j];
        if (!pb || state.footnoteMap.hiddenIds.has(pb.id) || pb.type === "footnote") continue;
        return isTr ? state.translations[pb.id] || "" : pb.md || pb.text || "";
      }
      return "";
    };

    const findBlockIdx = (id) => blocks.findIndex((x) => x && x.id === id);

    const bIdx = findBlockIdx(blockId);
    const prevTrUnclosed = bIdx > 0 && hasTrailingUnclosedCit(prevNonHiddenText(bIdx, true));
    const tr = state.translations[blockId];
    if (tr && String(tr).trim()) {
      dst.classList.remove("is-empty");
      dst.innerHTML = renderMdSafe(tr);
      const b = bIdx >= 0 ? blocks[bIdx] : null;
      enhanceFootnotesInEl(dst, b ? b.page : 1, state.footnoteMap);
      if (b && b.type !== "reference") {
        enhanceNumericRefsInEl(dst, blockId, state.referenceMap);
        enhanceAuthorYearRefsInEl(dst, blockId, state.referenceMap, { prevUnclosedParen: prevTrUnclosed });
      }
      bindPageRefs(dst);
    } else {
      dst.classList.add("is-empty");
      dst.textContent = "尚未翻译 · 点击「翻译全文」或右上角「重译」";
    }
    const bRef = bIdx >= 0 ? blocks[bIdx] : null;
    if (bRef) renderBlockAnnotations(card, bRef);
  }

  function renderBlocks() {
    const wrap = $("blocks-container");
    wrap.textContent = "";
    closeFootnotePopover();
    state.refJumpOrigin = null;
    const retPill = $("ref-return-pill");
    if (retPill) retPill.hidden = true;
    const blocks = state.doc?.blocks || [];
    state.footnoteMap = buildFootnoteMap(blocks);
    state.referenceMap = buildReferenceMap(blocks);

    const typeLabels = {
      heading: "标题",
      paragraph: "段落",
      table: "表格",
      list: "列表",
      figure: "图表",
      quote: "引用",
      footnote: "注释",
      reference: "参考文献",
      code: "代码",
    };

    const hasTrailingUnclosedCit = (rawText) => {
      const s = String(rawText || "");
      const stack = [];
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === "(" || ch === "（") stack.push(i);
        else if ((ch === ")" || ch === "）") && stack.length > 0) stack.pop();
      }
      if (!stack.length) return false;
      const tail = s.slice(stack[stack.length - 1] + 1);
      return tail.length <= 520 && /(?:18|19|20)\d{2}/.test(tail);
    };
    let prevSrcUnclosed = false;
    let prevDstUnclosed = false;

    for (const b of blocks) {
      if (state.footnoteMap.hiddenIds.has(b.id)) continue;
      const card = document.createElement("article");
      card.id = `blk-${b.id}`;
      card.className = `cc-block cc-block-${b.type || "paragraph"}`;
      card.dataset.blockId = b.id;

      const head = document.createElement("div");
      head.className = "cc-block-head";

      const left = document.createElement("div");
      left.className = "cc-block-left";
      const pageBtn = document.createElement("button");
      pageBtn.type = "button";
      pageBtn.className = "cc-page-ref";
      pageBtn.dataset.page = String(b.page);
      pageBtn.title = `点击跳回 PDF 第 ${b.page} 页`;
      pageBtn.textContent = `p.${b.page}`;
      left.appendChild(pageBtn);

      const tag = document.createElement("span");
      tag.className = "cc-blk-tag";
      tag.textContent = typeLabels[b.type] || "";
      left.appendChild(tag);
      head.appendChild(left);

      const actions = document.createElement("div");
      actions.className = "cc-block-actions";
      const mkAct = (label, fn) => {
        const ab = document.createElement("button");
        ab.type = "button";
        ab.className = "cc-mini-btn";
        ab.textContent = label;
        ab.addEventListener("click", (ev) => {
          ev.stopPropagation();
          fn(ab);
        });
        return ab;
      };

      const skipDoc = shouldSkipTranslation(state.doc);
      const noTrBlock = b.type === "figure" || b.type === "reference" || b.type === "code";
      const skipTr = noTrBlock || skipDoc;
      if (skipTr) card.classList.add("cc-block-single");
      if (!noTrBlock) {
        actions.appendChild(
          mkAct("解释", () => {
            const qp = getQuickPromptById("explain", "解释");
            openExplainForBlock(b, qp.prompt, qp.label);
          }),
        );
        actions.appendChild(
          mkAct("通俗", () => {
            const qp = getQuickPromptById("plain", "通俗");
            openExplainForBlock(b, qp.prompt, qp.label);
          }),
        );
        if (!skipDoc) {
          actions.appendChild(
            mkAct("重译", async (ab) => {
              ab.disabled = true;
              ab.textContent = "翻译中…";
              try {
                const tr = await state.bridge.retranslateBlock(b.id);
                state.translations[b.id] = tr;
                updateBlockTranslation(b.id);
                updateMetaBar();
                showToast(`已重译 p.${b.page} 段落`);
              } catch (e) {
                showToast(`重译失败：${e.message || e}`, 4000);
              } finally {
                ab.disabled = false;
                ab.textContent = "重译";
              }
            }),
          );
        }
        actions.appendChild(mkAct("追问", () => openAgentForBlock(b)));
      } else if (b.type === "reference") {
        actions.appendChild(mkAct("追问", () => openAgentForBlock(b)));
      }
      head.appendChild(actions);
      card.appendChild(head);

      const grid = document.createElement("div");
      grid.className = "cc-block-grid";

      const srcCol = document.createElement("div");
      srcCol.className = "cc-col cc-col-src";
      {
        const sampleTxt = String(b.text || "");
        const latinCnt = (sampleTxt.match(/[A-Za-z]/g) || []).length;
        const cjkCnt = (sampleTxt.match(/[\u3400-\u9fff]/g) || []).length;
        srcCol.lang = latinCnt > cjkCnt ? "en" : "zh-CN";
      }
      srcCol.innerHTML = renderMdSafe(b.md || b.text);
      enhanceFootnotesInEl(srcCol, b.page, state.footnoteMap);
      if (b.type !== "reference") {
        enhanceNumericRefsInEl(srcCol, b.id, state.referenceMap);
        enhanceAuthorYearRefsInEl(srcCol, b.id, state.referenceMap, { prevUnclosedParen: prevSrcUnclosed });
        if (b.type !== "footnote") prevSrcUnclosed = hasTrailingUnclosedCit(b.md || b.text);
      } else {
        prevSrcUnclosed = false;
      }
      grid.appendChild(srcCol);

      if (!skipTr) {
        const dstCol = document.createElement("div");
        dstCol.className = "cc-col cc-col-dst";
        const tr = state.translations[b.id];
        if (tr && String(tr).trim()) {
          dstCol.innerHTML = renderMdSafe(tr);
          enhanceFootnotesInEl(dstCol, b.page, state.footnoteMap);
          if (b.type !== "reference") {
            enhanceNumericRefsInEl(dstCol, b.id, state.referenceMap);
            enhanceAuthorYearRefsInEl(dstCol, b.id, state.referenceMap, { prevUnclosedParen: prevDstUnclosed });
            if (b.type !== "footnote") prevDstUnclosed = hasTrailingUnclosedCit(tr);
          } else {
            prevDstUnclosed = false;
          }
        } else {
          if (b.type !== "footnote") prevDstUnclosed = false;
          dstCol.classList.add("is-empty");
          dstCol.textContent = "尚未翻译 · 点击「翻译全文」或右上角「重译」";
        }
        grid.appendChild(dstCol);
      }

      card.appendChild(grid);
      renderBlockAnnotations(card, b);
      wrap.appendChild(card);
    }

    if (state.footnoteMap && state.footnoteMap.list.length > 0) {
      const det = document.createElement("details");
      det.className = "cc-fn-appendix";
      const sum = document.createElement("summary");
      sum.textContent = `注释与脚注（${state.footnoteMap.list.length}）`;
      det.appendChild(sum);
      const listEl = document.createElement("div");
      listEl.className = "cc-fn-appendix-list";
      for (const fn of state.footnoteMap.list) {
        const row = document.createElement("div");
        const trText = getFootnoteTranslationText(fn);
        row.className = "cc-fn-row" + (trText ? " has-tr" : "");
        row.dataset.fnId = fn.id;
        row.dataset.fnBaseIds = [fn.id, ...(fn.extraIds || [])]
          .map((id) => String(id).split("::")[0])
          .filter((v, i, a) => v && a.indexOf(v) === i)
          .join(",");
        const badge = document.createElement("span");
        badge.className = "cc-fn-badge";
        badge.textContent = fn.label;
        const txt = document.createElement("div");
        txt.className = "cc-fn-text";
        const srcEl = document.createElement("div");
        srcEl.className = "cc-fn-src";
        srcEl.innerHTML = renderMdSafe(fn.text);
        txt.appendChild(srcEl);
        if (trText) {
          const trEl = document.createElement("div");
          trEl.className = "cc-fn-tr";
          trEl.innerHTML = renderMdSafe(trText);
          txt.appendChild(trEl);
        }
        const pg = document.createElement("button");
        pg.type = "button";
        pg.className = "cc-page-ref";
        pg.dataset.page = String(fn.page || 1);
        pg.textContent = `p.${fn.page || 1}`;
        row.appendChild(badge);
        row.appendChild(txt);
        row.appendChild(pg);
        listEl.appendChild(row);
      }
      det.appendChild(listEl);
      wrap.appendChild(det);
    }

    bindPageRefs(wrap);
    renderOutline();
    updateMetaBar();
    if (state.searchQuery) {
      applySearchFilter(state.searchQuery, { preserveIndex: true });
    } else {
      updateBottomNavUI();
    }
  }

  function clearSearchHighlights() {
    const container = $("blocks-container");
    if (!container) return;
    container.querySelectorAll("mark.cc-search-hl").forEach((m) => {
      const parent = m.parentNode;
      if (!parent) return;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
      parent.normalize();
    });
    container.querySelectorAll(".cc-block.match-hidden").forEach((c) => c.classList.remove("match-hidden"));
  }

  function isColVisibleForSearch(card, col) {
    if (!col) return false;
    const isDst = col.classList.contains("cc-col-dst");
    if (state.viewMode === "source" && isDst) return false;
    if (state.viewMode === "target" && !isDst && !(card && card.classList.contains("blk-src-only"))) return false;
    return true;
  }

  function highlightSearchInCol(col, queryLower, queryLen, meta, out) {
    if (!col || !queryLower || !queryLen) return;
    const nodes = [];
    const walker = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const p = n.parentElement;
      if (!p || p.closest("button, .cc-fn-sup, mark.cc-search-hl, script, style")) continue;
      if (n.nodeValue && n.nodeValue.length) nodes.push(n);
    }
    for (const tn of nodes) {
      const orig = tn.nodeValue || "";
      const lower = orig.toLowerCase();
      if (!lower.includes(queryLower)) continue;
      const frag = document.createDocumentFragment();
      let cursor = 0;
      let idx;
      while ((idx = lower.indexOf(queryLower, cursor)) !== -1) {
        if (idx > cursor) {
          frag.appendChild(document.createTextNode(orig.slice(cursor, idx)));
        }
        const matchText = orig.slice(idx, idx + queryLen);
        const mark = document.createElement("mark");
        mark.className = "cc-search-hl";
        mark.textContent = matchText;
        frag.appendChild(mark);
        const bStart = Math.max(0, idx - 18);
        const aEnd = Math.min(orig.length, idx + queryLen + 26);
        out.push({
          el: mark,
          blockId: meta.blockId,
          page: meta.page,
          isTr: meta.isTr,
          snippetBefore: (bStart > 0 ? "…" : "") + orig.slice(bStart, idx).replace(/\s+/g, " "),
          snippetMatch: matchText,
          snippetAfter: orig.slice(idx + queryLen, aEnd).replace(/\s+/g, " ") + (aEnd < orig.length ? "…" : ""),
        });
        cursor = idx + queryLen;
      }
      if (cursor < orig.length) {
        frag.appendChild(document.createTextNode(orig.slice(cursor)));
      }
      if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
    }
  }

  function renderSearchResults() {
    const hasQuery = Boolean(state.searchQuery);
    const clearBtn = $("btn-search-clear");
    const navInline = $("search-nav-inline");
    const resBox = $("search-results");
    const olHead = $("outline-heading");
    const olList = $("outline-list");
    if (clearBtn) clearBtn.hidden = !hasQuery;
    if (navInline) navInline.hidden = !hasQuery;
    if (resBox) resBox.hidden = !hasQuery;
    if (olHead) olHead.hidden = hasQuery;
    if (olList) olList.hidden = hasQuery;
    if (!hasQuery || !resBox) return;

    resBox.textContent = "";
    if (!state.searchMatches.length) {
      const empty = document.createElement("div");
      empty.className = "zr-search-empty";
      empty.textContent = "未找到匹配项";
      resBox.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    state.searchMatches.forEach((m, i) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "zr-search-item" + (i === state.searchIndex ? " active" : "");
      item.dataset.matchIdx = String(i);

      const meta = document.createElement("div");
      meta.className = "zr-search-item-meta";
      const badge = document.createElement("span");
      badge.className = "zr-search-badge";
      badge.textContent = m.isTr ? "译" : "原";
      const pg = document.createElement("span");
      pg.textContent = `p.${m.page || 1}`;
      meta.appendChild(badge);
      meta.appendChild(pg);

      const snip = document.createElement("div");
      snip.className = "zr-search-snip";
      if (m.snippetBefore) snip.appendChild(document.createTextNode(m.snippetBefore));
      const mk = document.createElement("mark");
      mk.textContent = m.snippetMatch;
      snip.appendChild(mk);
      if (m.snippetAfter) snip.appendChild(document.createTextNode(m.snippetAfter));

      item.appendChild(meta);
      item.appendChild(snip);
      item.addEventListener("click", () => jumpToSearchMatch(i, { smooth: true }));
      frag.appendChild(item);
    });
    resBox.appendChild(frag);
  }

  function getDocumentPages() {
    const seen = new Set();
    const pages = [];
    const cards = document.querySelectorAll("#blocks-container .cc-block");
    for (const card of cards) {
      const pb = card.querySelector(".cc-page-ref");
      const pg = pb && pb.dataset && parseInt(pb.dataset.page, 10);
      if (pg > 0 && !seen.has(pg)) {
        seen.add(pg);
        pages.push(pg);
      }
    }
    pages.sort((a, b) => a - b);
    return pages.length ? pages : [1];
  }

  function updateBottomNavUI() {
    const bar = $("reader-bottom-nav");
    const counter = $("nav-counter");
    const clrBtn = $("btn-nav-clear-search");
    const bFirst = $("btn-nav-first");
    const bPrev = $("btn-nav-prev");
    const bNext = $("btn-nav-next");
    const bLast = $("btn-nav-last");
    if (!bar || !counter) return;

    if (state.searchQuery) {
      const total = state.searchMatches.length;
      bar.classList.add("searching");
      if (clrBtn) clrBtn.hidden = false;
      counter.textContent = total ? `${state.searchIndex + 1} / ${total}` : "0 / 0";
      const none = total === 0;
      if (bFirst) { bFirst.disabled = none; bFirst.title = "首个匹配"; }
      if (bPrev) { bPrev.disabled = none; bPrev.title = "上一个匹配 (Shift+Enter)"; }
      if (bNext) { bNext.disabled = none; bNext.title = "下一个匹配 (Enter)"; }
      if (bLast) { bLast.disabled = none; bLast.title = "末个匹配"; }
      return;
    }

    bar.classList.remove("searching");
    if (clrBtn) clrBtn.hidden = true;
    const main = $("reader-main");
    const pages = getDocumentPages();
    const curPage = getCurrentVisiblePage();
    const maxPage = pages[pages.length - 1] || 1;
    counter.textContent = maxPage > 1 ? `p.${curPage} / ${maxPage}` : `p.${curPage}`;
    const atTop = !main || main.scrollTop <= 8;
    const atBottom = !main || main.scrollTop + main.clientHeight >= main.scrollHeight - 8;
    if (bFirst) { bFirst.disabled = atTop; bFirst.title = "回到最前"; }
    if (bPrev) { bPrev.disabled = atTop; bPrev.title = "后退 / 上一页"; }
    if (bNext) { bNext.disabled = atBottom; bNext.title = "前进 / 下一页"; }
    if (bLast) { bLast.disabled = atBottom; bLast.title = "跳到最后"; }
  }

  function updateSearchNavUI() {
    const countEl = $("search-count");
    const total = state.searchMatches.length;
    if (countEl) {
      countEl.textContent = total ? `${state.searchIndex + 1} / ${total}` : "0 项";
    }
    for (const id of ["btn-search-first", "btn-search-prev", "btn-search-next", "btn-search-last"]) {
      const btn = $(id);
      if (btn) btn.disabled = total === 0;
    }
    document.querySelectorAll("#search-results .zr-search-item").forEach((el, i) => {
      el.classList.toggle("active", i === state.searchIndex);
    });
    updateBottomNavUI();
  }

  function jumpToSearchMatch(idx, { smooth = true, scroll = true } = {}) {
    const total = state.searchMatches.length;
    if (!total) {
      state.searchIndex = -1;
      updateSearchNavUI();
      return;
    }
    const next = ((idx % total) + total) % total;
    document.querySelectorAll("mark.cc-search-hl.active").forEach((m) => m.classList.remove("active"));
    state.searchIndex = next;
    const entry = state.searchMatches[next];
    if (entry && entry.el) {
      entry.el.classList.add("active");
      if (scroll && typeof entry.el.scrollIntoView === "function") {
        entry.el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "center" });
      }
    }
    updateSearchNavUI();
    const activeItem = document.querySelector(`#search-results .zr-search-item[data-match-idx="${next}"]`);
    if (activeItem && typeof activeItem.scrollIntoView === "function") {
      activeItem.scrollIntoView({ block: "nearest" });
    }
  }

  function applySearchFilter(q, { preserveIndex = false } = {}) {
    clearSearchHighlights();
    const query = String(q || "").trim();
    state.searchQuery = query;
    state.searchMatches = [];
    if (!query) {
      state.searchIndex = -1;
      renderSearchResults();
      updateSearchNavUI();
      return;
    }

    const qLower = query.toLowerCase();
    const cards = document.querySelectorAll("#blocks-container .cc-block");
    for (const card of cards) {
      const blockId = (card.dataset && card.dataset.blockId) || "";
      const pb = card.querySelector(".cc-page-ref");
      const page = (pb && pb.dataset && parseInt(pb.dataset.page, 10)) || 1;
      const srcCol = card.querySelector(".cc-col-src");
      const dstCol = card.querySelector(".cc-col-dst");
      if (isColVisibleForSearch(card, srcCol)) {
        highlightSearchInCol(srcCol, qLower, query.length, { blockId, page, isTr: false }, state.searchMatches);
      }
      if (isColVisibleForSearch(card, dstCol)) {
        highlightSearchInCol(dstCol, qLower, query.length, { blockId, page, isTr: true }, state.searchMatches);
      }
    }

    if (state.searchMatches.length > 0) {
      const targetIdx = preserveIndex
        ? Math.min(Math.max(0, state.searchIndex), state.searchMatches.length - 1)
        : 0;
      state.searchIndex = targetIdx;
      renderSearchResults();
      jumpToSearchMatch(targetIdx, { smooth: true, scroll: !preserveIndex });
    } else {
      state.searchIndex = -1;
      renderSearchResults();
      updateSearchNavUI();
    }
  }

  function clearSearch() {
    const inp = $("search-input");
    if (inp) inp.value = "";
    applySearchFilter("");
  }

  function jumpToDocumentEdgeOrPage(action) {
    if (state.searchQuery) {
      if (action === "first") jumpToSearchMatch(0);
      else if (action === "prev") jumpToSearchMatch(state.searchIndex - 1);
      else if (action === "next") jumpToSearchMatch(state.searchIndex + 1);
      else if (action === "last") jumpToSearchMatch(state.searchMatches.length - 1);
      return;
    }
    const main = $("reader-main");
    if (!main) return;
    if (action === "first") {
      main.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (action === "last") {
      main.scrollTo({ top: main.scrollHeight, behavior: "smooth" });
      return;
    }
    const pages = getDocumentPages();
    if (pages.length <= 1) {
      const delta = (action === "next" ? 1 : -1) * Math.max(240, Math.round(main.clientHeight * 0.8));
      main.scrollBy({ top: delta, behavior: "smooth" });
      return;
    }
    const cur = getCurrentVisiblePage();
    let idx = pages.indexOf(cur);
    if (idx === -1) idx = 0;
    const nextIdx = action === "next" ? Math.min(pages.length - 1, idx + 1) : Math.max(0, idx - 1);
    const targetPage = pages[nextIdx];
    const refBtn = document.querySelector(`#blocks-container .cc-block .cc-page-ref[data-page="${targetPage}"]`);
    const card = refBtn && refBtn.closest(".cc-block");
    if (card && nextIdx !== idx) {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      const delta = (action === "next" ? 1 : -1) * Math.max(240, Math.round(main.clientHeight * 0.8));
      main.scrollBy({ top: delta, behavior: "smooth" });
    }
  }

  /* ================= Independent Agent-Zotero Companion Sidebar ================= */

  function highlightActiveBlock(block) {
    document.querySelectorAll(".cc-block.active-block").forEach((el) => el.classList.remove("active-block"));
    if (block) {
      const card = document.getElementById(`blk-${block.id}`);
      if (card) card.classList.add("active-block");
    }
  }

  function highlightTextInEl(root, snippet, color, annKey) {
    if (!root) return false;
    const raw = String(snippet || "").replace(/\s+/g, " ").trim();
    if (raw.length < 4) return false;

    const collectNodes = () => {
      const nodes = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const p = n.parentElement;
        if (!p || p.closest("button, code, pre, mark.cc-pdf-hl, .cc-fn-sup, .cc-math-inline, .cc-math-block")) continue;
        if (n.nodeValue) nodes.push(n);
      }
      return nodes;
    };

    const wrapAcrossNodes = (startNode, startOff, endNode, endOff) => {
      const nodes = collectNodes();
      let inRange = false;
      let wrapped = false;
      for (const tn of nodes) {
        const isStart = tn === startNode;
        const isEnd = tn === endNode;
        if (isStart) inRange = true;
        if (!inRange) continue;
        const s = isStart ? startOff : 0;
        const e = isEnd ? endOff : tn.nodeValue.length;
        if (e > s) {
          const range = document.createRange();
          range.setStart(tn, s);
          range.setEnd(tn, e);
          const mark = document.createElement("mark");
          mark.className = "cc-pdf-hl";
          mark.dataset.annKey = annKey || "";
          mark.style.setProperty("--hl-color", color || "#ffd400");
          try {
            range.surroundContents(mark);
            wrapped = true;
          } catch (err) {}
        }
        if (isEnd) break;
      }
      return wrapped;
    };

    const nodes = collectNodes();
    if (!nodes.length) return false;

    // Build whitespace-stripped map (matches full sentences across inline <span> citation links)
    const buildMap = (stripRe) => {
      let flat = "";
      const map = [];
      for (const tn of nodes) {
        const val = tn.nodeValue || "";
        for (let i = 0; i < val.length; i++) {
          const ch = val[i];
          if (stripRe.test(ch)) continue;
          flat += ch.toLowerCase();
          map.push({ node: tn, offset: i });
        }
      }
      return { flat, map };
    };

    const tryMatch = (stripRe, target) => {
      const { flat, map } = buildMap(stripRe);
      if (!flat || !target) return false;
      const pos = flat.indexOf(target);
      if (pos === -1) return false;
      const s = map[pos];
      const e = map[pos + target.length - 1];
      return wrapAcrossNodes(s.node, s.offset, e.node, e.offset + 1);
    };

    // 1. Full snippet match ignoring whitespace & soft hyphens
    const wsRe = /[\s\u00ad]/;
    const fullWs = raw.replace(/[\s\u00ad]+/g, "").toLowerCase();
    if (fullWs.length >= 4 && tryMatch(wsRe, fullWs)) return true;

    // 2. Full snippet match ignoring punctuation/hyphens (handles line-wrap hyphens & quotes)
    const normRe = /[^a-z0-9\u3400-\u9fff]/i;
    const fullNorm = raw.replace(/[^a-z0-9\u3400-\u9fff]+/gi, "").toLowerCase();
    if (fullNorm.length >= 4 && tryMatch(normRe, fullNorm)) return true;

    // 3. Fallback prefix lengths only if full sentence didn't match (e.g. OCR drift)
    for (const len of [120, 60, 32, 16]) {
      if (fullWs.length > len && tryMatch(wsRe, fullWs.slice(0, len))) return true;
    }
    return false;
  }

  function clearBlockHighlights(card) {
    if (!card) return;
    card.querySelectorAll("mark.cc-pdf-hl").forEach((m) => {
      const parent = m.parentNode;
      if (!parent) return;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
      parent.normalize();
    });
  }

  let openEditNoteForAnn = null;

  function renderBlockAnnotations(card, block) {
    if (!card || !block) return;
    const oldNotes = card.querySelector(".cc-block-notes");
    if (oldNotes) oldNotes.remove();
    clearBlockHighlights(card);

    const anns = (state.annotations || []).filter((a) => a && a.blockId === block.id);
    if (!anns.length) return;

    const srcCol = card.querySelector(".cc-col-src");
    const dstCol = card.querySelector(".cc-col-dst");
    const wrap = document.createElement("div");
    wrap.className = "cc-block-notes";

    for (const ann of anns) {
      const srcHl = ann.highlightText || ann.text;
      if (srcCol && srcHl) highlightTextInEl(srcCol, srcHl, ann.color, ann.key);
      if (dstCol && ann.translatedQuote) highlightTextInEl(dstCol, ann.translatedQuote, ann.color, ann.key);

      const noteCard = document.createElement("div");
      noteCard.className = "cc-note-card";
      noteCard.dataset.annKey = ann.key;
      noteCard.style.setProperty("--note-color", ann.color || "#ffd400");

      const head = document.createElement("div");
      head.className = "cc-note-card-head";
      const dot = document.createElement("span");
      dot.className = "cc-note-dot";
      dot.style.background = ann.color || "#ffd400";
      head.appendChild(dot);

      const lbl = document.createElement("span");
      lbl.className = "cc-note-card-label";
      lbl.textContent = ann.type === "highlight" ? "PDF 高亮" : "PDF 笔记";
      head.appendChild(lbl);

      const spacer = document.createElement("span");
      spacer.style.flex = "1";
      head.appendChild(spacer);

      const pgBtn = document.createElement("button");
      pgBtn.type = "button";
      pgBtn.className = "cc-page-ref";
      pgBtn.dataset.page = String(ann.page || block.page || 1);
      pgBtn.textContent = `p.${ann.page || block.page || 1}`;
      pgBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        state.bridge?.jumpToPDF?.(ann.page || block.page || 1);
      });
      head.appendChild(pgBtn);

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "cc-mini-btn";
      editBtn.textContent = "编辑";
      editBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (typeof openEditNoteForAnn === "function") openEditNoteForAnn(ann, noteCard);
      });
      head.appendChild(editBtn);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "cc-mini-btn";
      delBtn.textContent = "删除";
      delBtn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        if (!state.bridge || typeof state.bridge.deletePDFAnnotation !== "function") return;
        delBtn.disabled = true;
        try {
          const res = await state.bridge.deletePDFAnnotation({ key: ann.key });
          if (res && Array.isArray(res.annotations)) {
            state.annotations = res.annotations;
            refreshAllBlockAnnotations();
          }
          showToast("已删除 PDF 批注");
        } catch (e) {
          delBtn.disabled = false;
          showToast(`删除失败：${e.message || e}`, 3500);
        }
      });
      head.appendChild(delBtn);

      noteCard.appendChild(head);

      const quoteDisplay = ann.translatedQuote || ann.text || "";
      if (quoteDisplay && quoteDisplay.trim() !== String(ann.comment || "").trim()) {
        const qEl = document.createElement("div");
        qEl.className = "cc-note-card-quote";
        qEl.textContent = quoteDisplay.slice(0, 180) + (quoteDisplay.length > 180 ? "…" : "");
        noteCard.appendChild(qEl);
      }

      if (ann.comment && String(ann.comment).trim()) {
        const bodyEl = document.createElement("div");
        bodyEl.className = "cc-note-card-body";
        bodyEl.innerHTML = renderMdSafe(ann.comment);
        noteCard.appendChild(bodyEl);
      }

      wrap.appendChild(noteCard);
    }

    card.appendChild(wrap);
  }

  function refreshAllBlockAnnotations() {
    for (const b of state.doc?.blocks || []) {
      const card = document.getElementById(`blk-${b.id}`);
      if (card) renderBlockAnnotations(card, b);
    }
  }

  function clearJumpHighlights() {
    if (state.jumpHighlightTimer) {
      clearTimeout(state.jumpHighlightTimer);
      state.jumpHighlightTimer = null;
    }
    document.querySelectorAll("mark.cc-jump-hl").forEach((m) => {
      const parent = m.parentNode;
      if (!parent) return;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
      parent.normalize();
    });
    document.querySelectorAll(".cc-block.flash-highlight").forEach((el) => el.classList.remove("flash-highlight"));
  }

  function highlightJumpSnippetInCol(col, rawQuote) {
    if (!col || !rawQuote || rawQuote.length < 4) return null;

    const collectTextNodes = () => {
      const nodes = [];
      const walker = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const p = n.parentElement;
        if (!p || p.closest("button, mark.cc-jump-hl, .cc-fn-sup")) continue;
        if (n.nodeValue) nodes.push(n);
      }
      return nodes;
    };

    const wrapRange = (startNode, startOff, endNode, endOff) => {
      try {
        const range = document.createRange();
        range.setStart(startNode, startOff);
        range.setEnd(endNode, endOff);
        if (startNode === endNode) {
          const mark = document.createElement("mark");
          mark.className = "cc-jump-hl";
          range.surroundContents(mark);
          return mark;
        }
        const nodes = collectTextNodes();
        let inRange = false;
        let firstMark = null;
        for (const tn of nodes) {
          const isStart = tn === startNode;
          const isEnd = tn === endNode;
          if (isStart) inRange = true;
          if (!inRange) continue;
          const s = isStart ? startOff : 0;
          const e = isEnd ? endOff : tn.nodeValue.length;
          if (e > s) {
            const sub = document.createRange();
            sub.setStart(tn, s);
            sub.setEnd(tn, e);
            const mark = document.createElement("mark");
            mark.className = "cc-jump-hl";
            try {
              sub.surroundContents(mark);
              if (!firstMark) firstMark = mark;
            } catch (_) {}
          }
          if (isEnd) break;
        }
        return firstMark;
      } catch (e) {
        return null;
      }
    };

    const buildMap = (stripRe) => {
      const map = [];
      let flat = "";
      for (const tn of collectTextNodes()) {
        const val = tn.nodeValue || "";
        for (let i = 0; i < val.length; i++) {
          const ch = val[i];
          if (stripRe.test(ch)) continue;
          flat += ch.toLowerCase();
          map.push({ node: tn, offset: i });
        }
      }
      return { flat, map };
    };

    const tryMatch = (stripRe, target) => {
      if (!target || target.length < 4) return null;
      const { flat, map } = buildMap(stripRe);
      if (!flat) return null;
      const pos = flat.indexOf(target);
      if (pos === -1) return null;
      const start = map[pos];
      const end = map[pos + target.length - 1];
      return wrapRange(start.node, start.offset, end.node, end.offset + 1);
    };

    // 1. Full quote match across ALL text nodes ignoring whitespace & soft hyphens
    const wsRe = /[\s\u00ad]/;
    const fullWs = rawQuote.replace(/[\s\u00ad]+/g, "").toLowerCase();
    const mWs = tryMatch(wsRe, fullWs);
    if (mWs) return mWs;

    // 2. Full quote match across ALL text nodes ignoring punctuation/hyphens
    //    (handles fullwidth/halfwidth parens like （Hamilton 1964） vs (Hamilton 1964) & inline spans)
    const normRe = /[^a-z0-9\u3400-\u9fff]/i;
    const fullNorm = rawQuote.replace(/[^a-z0-9\u3400-\u9fff]+/gi, "").toLowerCase();
    const mNorm = tryMatch(normRe, fullNorm);
    if (mNorm) return mNorm;

    // 3. Fallback prefix matching ONLY if the full selection cannot be matched
    for (const len of [120, 60, 32, 16, 10]) {
      if (fullWs.length > len) {
        const mf = tryMatch(wsRe, fullWs.slice(0, len));
        if (mf) return mf;
      }
      if (fullNorm.length > len) {
        const mn = tryMatch(normRe, fullNorm.slice(0, len));
        if (mn) return mn;
      }
    }
    return null;
  }

  function highlightJumpSnippet(card, quote) {
    const raw = String(quote || "").replace(/\s+/g, " ").trim();
    if (!card || raw.length < 4) return null;
    for (const sel of [".cc-col-src", ".cc-col-dst"]) {
      const col = card.querySelector(sel);
      if (!col) continue;
      const mark = highlightJumpSnippetInCol(col, raw);
      if (mark) return mark;
    }
    return null;
  }

  function focusBlockInReader(blockId, page = null, quote = "") {
    let card = blockId ? document.getElementById(`blk-${blockId}`) : null;
    const cleanQuote = String(quote || "").replace(/\s+/g, " ").trim();
    if (!card && cleanQuote.length >= 4 && Array.isArray(state.doc?.blocks)) {
      const normQ = cleanQuote.replace(/\s+/g, "").toLowerCase();
      const probe = normQ.slice(0, Math.min(36, normQ.length));
      const pool = page
        ? state.doc.blocks.filter((b) => b && b.page === page).concat(state.doc.blocks.filter((b) => b && b.page !== page))
        : state.doc.blocks;
      for (const b of pool) {
        if (!b) continue;
        const srcN = String(b.text || "").replace(/\s+/g, "").toLowerCase();
        const dstN = String((state.translations && state.translations[b.id]) || "").replace(/\s+/g, "").toLowerCase();
        if (srcN.includes(probe) || dstN.includes(probe)) {
          const cand = document.getElementById(`blk-${b.id}`);
          if (cand) {
            card = cand;
            break;
          }
        }
      }
    }
    if (!card && page) {
      const refBtn = document.querySelector(`.cc-block .cc-page-ref[data-page="${page}"]`);
      if (refBtn) card = refBtn.closest(".cc-block");
    }
    if (!card) return false;
    clearJumpHighlights();
    card.classList.remove("match-hidden");
    const mark = cleanQuote ? highlightJumpSnippet(card, cleanQuote) : null;
    // Force reflow so repeated clicks re-trigger highlight animation
    void card.offsetWidth;
    card.classList.add("flash-highlight");
    (mark || card).scrollIntoView({ behavior: "smooth", block: "center" });
    state.jumpHighlightTimer = setTimeout(() => {
      clearJumpHighlights();
    }, 5000);
    return true;
  }

  function openAgentForBlock(block = null) {
    highlightActiveBlock(block);
    if (state.bridge && typeof state.bridge.openAgentPanel === "function") {
      state.bridge.openAgentPanel({
        toggle: false,
        quote: block ? String(block.text || "").trim() : "",
        page: block ? block.page : null,
        blockId: block ? block.id : "",
      });
    }
  }

  function getQuickPromptById(id, fallbackLabel = "") {
    const found = (state.quickPrompts || []).find((q) => q && q.id === id && String(q.prompt || "").trim());
    if (found) return { label: found.label || fallbackLabel, prompt: found.prompt };
    const fallbacks = {
      explain: "解释",
      plain: "通俗",
      translate: "精翻",
      critique: "追问",
    };
    return { label: fallbackLabel || fallbacks[id] || id, prompt: "" };
  }

  function openExplainForBlock(block, prompt, titleHint = "解释") {
    highlightActiveBlock(block);
    if (state.bridge && typeof state.bridge.askInAgent === "function") {
      state.bridge.askInAgent({
        question: prompt,
        quote: block ? block.text : "",
        page: block ? block.page : null,
        blockId: block ? block.id : "",
        titleHint,
        displayLabel: titleHint,
        isBuiltinPrompt: true,
      });
    }
  }

  /* ================= Glossary Modal ================= */

  function renderGlossaryRows() {
    const tbody = $("glossary-tbody");
    tbody.textContent = "";
    for (let i = 0; i < state.glossary.length; i++) {
      const g = state.glossary[i];
      const tr = document.createElement("tr");
      const mkCell = (field) => {
        const td = document.createElement("td");
        const inp = document.createElement("input");
        inp.value = g[field] || "";
        inp.addEventListener("input", () => {
          state.glossary[i][field] = inp.value;
        });
        td.appendChild(inp);
        return td;
      };
      tr.appendChild(mkCell("term"));
      tr.appendChild(mkCell("translation"));
      tr.appendChild(mkCell("note"));
      const tdDel = document.createElement("td");
      const del = document.createElement("button");
      del.className = "cc-icon-btn";
      del.textContent = "✕";
      del.addEventListener("click", () => {
        state.glossary.splice(i, 1);
        renderGlossaryRows();
      });
      tdDel.appendChild(del);
      tr.appendChild(tdDel);
      tbody.appendChild(tr);
    }
  }

  /* ================= Translation Runner ================= */

  async function startTranslateAll(force = false) {
    if (shouldSkipTranslation(state.doc)) {
      showToast("当前目标语言为中文，中文文献仅显示原文无需翻译");
      return;
    }
    if (state.translating || !state.bridge) return;
    state.translating = true;
    $("btn-translate").hidden = true;
    $("btn-stop-translate").hidden = false;
    $("progress-wrap").hidden = false;
    $("progress-text").textContent = "准备翻译…";
    try {
      const res = await state.bridge.translateAll({ force });
      if (res && res.translations) {
        state.translations = Object.assign({}, res.translations);
        updateMetaBar();
        const { done, total, missing } = countTranslationProgress(state.doc, state.translations);
        showToast(missing > 0 ? `翻译已更新：${done}/${total} 段（仍有 ${missing} 段待补译）` : `翻译完成：${done}/${total} 段`);
      }
    } catch (e) {
      if (e && e.name === "AbortError") {
        showToast("已暂停翻译（进度已自动缓存，下次可继续）");
      } else {
        showToast(`翻译出错：${e.message || e}`, 4500);
      }
    } finally {
      state.translating = false;
      $("btn-translate").hidden = false;
      $("btn-stop-translate").hidden = true;
      $("progress-wrap").hidden = true;
      $("progress-text").textContent = "";
      updateMetaBar();
    }
  }

  /* ================= Event Bridge from Host ================= */

  window.onCLICompanionEvent = function (type, payload) {
    if (type === "theme-changed") {
      applyTheme(payload && payload.theme);
      return;
    }
    if (type === "status") {
      const txt = String(payload?.text || "").trim();
      if ($("loading-state") && !$("loading-state").hidden && txt) {
        $("loading-text").textContent = txt;
      }
      clearTimeout(state.statusHideTimer);
      if (!txt || /^已就绪$/.test(txt)) {
        if (!state.translating) {
          $("progress-wrap").hidden = true;
          $("progress-text").textContent = "";
        }
        return;
      }
      const isDoneNotice = /完成|已保存|已修复|已恢复|已提取/.test(txt);
      if (isDoneNotice && state.translating) {
        showToast(txt, 3000);
        return;
      }
      $("progress-wrap").hidden = false;
      $("progress-text").textContent = txt;
      if (isDoneNotice) {
        state.statusHideTimer = setTimeout(() => {
          if (!state.translating && $("progress-text").textContent === txt) {
            $("progress-wrap").hidden = true;
            $("progress-text").textContent = "";
          }
        }, 3000);
      }
      return;
    }
    if (type === "glossary" && Array.isArray(payload)) {
      state.glossary = payload;
      showToast(`已自动提取 ${payload.length} 条专业术语`);
      return;
    }
    if (type === "focus-block" && payload) {
      focusBlockInReader(payload.blockId || "", payload.page || null, payload.quote || "");
      return;
    }
    if (type === "panel-resize-begin") {
      const reduceMotion =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      state.pendingResizeFlip = reduceMotion ? null : captureViewportColRects();
      return;
    }
    if (type === "panel-resize-commit") {
      const snap = state.pendingResizeFlip;
      state.pendingResizeFlip = null;
      if (snap) playViewportColFlip(snap, (payload && Number(payload.duration)) || 320);
      return;
    }
    if (type === "doc-ready" && payload && Array.isArray(payload.blocks)) {
      state.doc = payload;
      $("loading-state").hidden = true;
      if (!state.translating) {
        $("progress-wrap").hidden = true;
        $("progress-text").textContent = "";
      }
      renderBlocks();
      if (state.bridge && typeof state.bridge.refreshAnnotations === "function") {
        state.bridge
          .refreshAnnotations()
          .then((anns) => {
            if (Array.isArray(anns)) {
              state.annotations = anns;
              refreshAllBlockAnnotations();
            }
          })
          .catch(() => {});
      }
      return;
    }
    if (type === "translate-done" && payload && payload.translations) {
      state.translations = Object.assign({}, payload.translations);
      state.translating = false;
      $("btn-translate").hidden = false;
      $("btn-stop-translate").hidden = true;
      $("progress-wrap").hidden = true;
      $("progress-text").textContent = "";
      renderOutline();
      updateMetaBar();
      return;
    }
    if (type === "translate-aborted") {
      state.translating = false;
      $("btn-translate").hidden = false;
      $("btn-stop-translate").hidden = true;
      $("progress-wrap").hidden = true;
      $("progress-text").textContent = "";
      updateMetaBar();
      return;
    }
    if (type === "translate-error") {
      state.translating = false;
      $("btn-translate").hidden = false;
      $("btn-stop-translate").hidden = true;
      $("progress-wrap").hidden = true;
      $("progress-text").textContent = "";
      updateMetaBar();
      if (payload && payload.message) showToast(`翻译出错：${payload.message}`, 4500);
      return;
    }
    if (type === "translate-progress") {
      const { done = 0, total = 0, phase } = payload || {};
      const pct = total ? Math.round((done / total) * 100) : 0;
      if (phase === "done") {
        $("progress-wrap").hidden = true;
        $("progress-text").textContent = "";
        return;
      }
      $("progress-wrap").hidden = false;
      $("progress-bar").style.setProperty("--pct", `${pct}%`);
      if (!state.translating) {
        state.translating = true;
        $("btn-translate").hidden = true;
        $("btn-stop-translate").hidden = false;
      }
      $("progress-text").textContent = `已完成 ${done}/${total} 段 (${pct}%)`;
      return;
    }
    if (type === "prompts-updated" && payload && Array.isArray(payload.quickPrompts)) {
      state.quickPrompts = payload.quickPrompts;
      return;
    }
    if (type === "annotations-updated") {
      state.annotations = Array.isArray(payload) ? payload : [];
      refreshAllBlockAnnotations();
      return;
    }
    if (type === "target-lang-changed" && payload) {
      state.prefs.targetLang = payload.targetLang || "简体中文";
      state.translations = payload.translations || {};
      state.glossary = payload.glossary || [];
      if (Array.isArray(payload.quickPrompts)) state.quickPrompts = payload.quickPrompts;
      state.translating = false;
      $("btn-stop-translate").hidden = true;
      $("progress-wrap").hidden = true;
      $("progress-text").textContent = "";
      if (shouldSkipTranslation(state.doc)) {
        applyViewMode("source", false);
      } else {
        applyViewMode(state.prefs.defaultViewMode || "stacked", false);
      }
      renderBlocks();
      showToast(`目标语言已切换为 ${state.prefs.targetLang}`);
      return;
    }
    if (type === "backend-changed" && payload && payload.backend) {
      state.prefs.cliBackend = payload.backend;
      const sel = $("sel-backend");
      if (sel) {
        const exists = Array.from(sel.options).some((o) => o.value === payload.backend);
        if (!exists) {
          const opt = document.createElement("option");
          opt.value = payload.backend;
          opt.textContent = payload.backend === "custom" ? "自定义" : payload.backend;
          sel.appendChild(opt);
        }
        sel.value = payload.backend;
      }
      return;
    }
    if (type === "translate-update" && payload) {
      for (const [id, tr] of Object.entries(payload)) {
        state.translations[id] = tr;
        updateBlockTranslation(id);
      }
      updateMetaBar();
      return;
    }
  };

  function captureViewportColRects() {
    const main = $("reader-main");
    if (!main) return null;
    const mainRect = main.getBoundingClientRect();
    const padY = 400;
    const map = new Map();
    let anchorBlock = null;
    let anchorOffset = 0;
    document.querySelectorAll(".cc-block").forEach((blk) => {
      const r = blk.getBoundingClientRect();
      if (r.height <= 0) return;
      if (!anchorBlock && r.bottom > mainRect.top + 32) {
        anchorBlock = blk;
        anchorOffset = r.top - mainRect.top;
      }
      if (r.bottom < mainRect.top - padY || r.top > mainRect.bottom + padY) return;
      blk.querySelectorAll(".cc-col-src, .cc-col-dst").forEach((col) => {
        const cr = col.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) map.set(col, cr);
      });
    });
    return { map, anchorBlock, anchorOffset };
  }

  function playViewportColFlip(snap, durMs = 300) {
    const main = $("reader-main");
    if (!main || !snap || !snap.map || !snap.map.size) return;
    const mySeq = ++state.modeAnimSeq;
    clearModeAnimStyles();
    if (snap.anchorBlock) {
      const mainRect = main.getBoundingClientRect();
      const afterRect = snap.anchorBlock.getBoundingClientRect();
      if (afterRect.height > 0) {
        main.scrollTop += Math.round(afterRect.top - (mainRect.top + snap.anchorOffset));
      }
    }
    const animated = [];
    for (const [col, first] of snap.map.entries()) {
      const last = col.getBoundingClientRect();
      if (last.width <= 0 || last.height <= 0) continue;
      const dx = Math.max(-600, Math.min(600, first.left - last.left));
      const dy = Math.max(-400, Math.min(400, first.top - last.top));
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      col.dataset.flipActive = "1";
      col.style.transition = "none";
      col.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      col.style.willChange = "transform";
      animated.push(col);
    }
    if (!animated.length) return;
    void main.offsetHeight;
    requestAnimationFrame(() => {
      if (mySeq !== state.modeAnimSeq) return;
      for (const col of animated) {
        col.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        col.style.transform = "translate3d(0, 0, 0)";
      }
      state.modeAnimTimer = setTimeout(() => {
        if (mySeq !== state.modeAnimSeq) return;
        clearModeAnimStyles();
      }, durMs + 40);
    });
  }

  function toggleOutlinePane() {
    const pane = $("outline-pane");
    const main = $("reader-main");
    if (!pane) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!main || reduceMotion) {
      pane.classList.toggle("collapsed");
      return;
    }

    const resetPane = () => {
      pane.style.transition = "";
      pane.style.transform = "";
      pane.style.opacity = "";
      pane.style.willChange = "";
      pane.style.position = "";
      pane.style.top = "";
      pane.style.left = "";
      pane.style.width = "";
      pane.style.height = "";
      pane.style.zIndex = "";
      pane.style.pointerEvents = "";
    };

    if (state.outlineAnimTimer) {
      clearTimeout(state.outlineAnimTimer);
      state.outlineAnimTimer = null;
    }
    const myOutlineSeq = ++state.outlineAnimSeq;
    clearModeAnimStyles();
    resetPane();

    if (pane.classList.contains("collapsed")) {
      // Open: single layout pass + GPU slide-in + FLIP glide on visible cols
      const snap = captureViewportColRects();
      pane.style.transition = "none";
      pane.style.opacity = "0";
      pane.style.transform = "translate3d(-100%, 0, 0)";
      pane.style.willChange = "transform, opacity";
      pane.classList.remove("collapsed");
      void pane.offsetWidth;
      requestAnimationFrame(() => {
        if (myOutlineSeq !== state.outlineAnimSeq) return;
        pane.style.transition =
          "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)";
        pane.style.transform = "translate3d(0, 0, 0)";
        pane.style.opacity = "1";
        state.outlineAnimTimer = setTimeout(() => {
          state.outlineAnimTimer = null;
          if (myOutlineSeq !== state.outlineAnimSeq) return;
          resetPane();
        }, 350);
      });
      if (snap) playViewportColFlip(snap, 320);
    } else {
      // Close: float pane out of flex flow immediately so main expands simultaneously with ZERO blank gap
      const snap = captureViewportColRects();
      const pr = pane.getBoundingClientRect();
      pane.style.transition = "none";
      pane.style.position = "fixed";
      pane.style.top = `${Math.round(pr.top)}px`;
      pane.style.left = `${Math.round(pr.left)}px`;
      pane.style.width = `${Math.round(pr.width)}px`;
      pane.style.height = `${Math.round(pr.height)}px`;
      pane.style.zIndex = "30";
      pane.style.pointerEvents = "none";
      pane.style.opacity = "1";
      pane.style.transform = "translate3d(0, 0, 0)";
      pane.style.willChange = "transform, opacity";
      void pane.offsetWidth;
      if (snap) playViewportColFlip(snap, 280);
      requestAnimationFrame(() => {
        if (myOutlineSeq !== state.outlineAnimSeq) return;
        pane.style.transition =
          "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        pane.style.transform = "translate3d(-100%, 0, 0)";
        pane.style.opacity = "0";
        state.outlineAnimTimer = setTimeout(() => {
          state.outlineAnimTimer = null;
          if (myOutlineSeq !== state.outlineAnimSeq) return;
          pane.classList.add("collapsed");
          resetPane();
        }, 290);
      });
    }
  }

  function bindUIEvents() {
    $("fn-pop-close")?.addEventListener("click", closeFootnotePopover);
    $("ref-return-pill")?.addEventListener("click", returnToRefOrigin);
    document.addEventListener("click", (ev) => {
      const pop = $("fn-popover");
      if (!pop || pop.hidden) return;
      if (pop.contains(ev.target) || ev.target.closest(".cc-fn-ref")) return;
      closeFootnotePopover();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeFootnotePopover();
      if (ev.altKey && ev.key === "ArrowLeft" && state.refJumpOrigin) {
        ev.preventDefault();
        returnToRefOrigin();
      }
    });

    $("btn-outline").addEventListener("click", () => {
      toggleOutlinePane();
    });

    document.querySelectorAll(".zr-seg button[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => applyViewMode(btn.dataset.mode, true, true));
    });
    window.addEventListener("resize", () => syncSegThumb(false));

    $("btn-open-pdf")?.addEventListener("click", () => {
      state.bridge?.jumpToPDF?.(getCurrentVisiblePage());
    });

    $("sel-backend").addEventListener("change", (ev) => {
      const val = ev.target.value;
      state.prefs.cliBackend = val;
      if (state.bridge) state.bridge.setPref("cliBackend", val);
      showToast(`已切换 CLI：${val}`);
    });

    $("btn-translate").addEventListener("click", () => startTranslateAll(false));
    $("btn-stop-translate").addEventListener("click", () => {
      if (state.bridge) state.bridge.cancelTask("translate");
    });

    $("btn-agent").addEventListener("click", () => {
      if (state.bridge && typeof state.bridge.openAgentPanel === "function") {
        state.bridge.openAgentPanel({ toggle: true });
      }
    });

    $("btn-glossary").addEventListener("click", () => {
      const colTr = $("gloss-col-tr");
      if (colTr) colTr.textContent = shouldSkipTranslation(state.doc) ? "英文/对应" : "译法";
      renderGlossaryRows();
      $("glossary-modal").hidden = false;
    });
    $("btn-close-glossary").addEventListener("click", () => {
      $("glossary-modal").hidden = true;
    });
    $("btn-add-term").addEventListener("click", () => {
      state.glossary.push({ term: "", translation: "", note: "" });
      renderGlossaryRows();
    });
    $("btn-extract-glossary").addEventListener("click", async () => {
      $("glossary-status").textContent = "正在抽取术语…";
      try {
        const list = await state.bridge.extractGlossary();
        state.glossary = list;
        renderGlossaryRows();
        $("glossary-status").textContent = `已抽取 ${list.length} 条`;
      } catch (e) {
        $("glossary-status").textContent = `抽取失败：${e.message || e}`;
      }
    });
    $("btn-save-glossary").addEventListener("click", async () => {
      const clean = state.glossary.filter((g) => g.term.trim() && g.translation.trim());
      state.glossary = await state.bridge.saveGlossary(clean);
      $("glossary-modal").hidden = true;
      showToast(`已保存 ${state.glossary.length} 条术语`);
    });

    // More & Appearance popovers
    const moreMenu = $("menu-more");
    const appMenu = $("menu-appearance");
    $("btn-more").addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (appMenu) appMenu.hidden = true;
      moreMenu.hidden = !moreMenu.hidden;
    });
    $("btn-appearance")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (moreMenu) moreMenu.hidden = true;
      appMenu.hidden = !appMenu.hidden;
    });
    appMenu?.addEventListener("click", (ev) => ev.stopPropagation());
    document.addEventListener("click", () => {
      moreMenu.hidden = true;
      if (appMenu) appMenu.hidden = true;
    });

    document.querySelectorAll("[data-theme-pick]").forEach((b) => {
      b.addEventListener("click", () => applyTheme(b.dataset.themePick));
    });
    document.querySelectorAll("[data-font-pick]").forEach((b) => {
      b.addEventListener("click", () => applyFontFamily(b.dataset.fontPick));
    });
    document.querySelectorAll("[data-align-pick]").forEach((b) => {
      b.addEventListener("click", () => applyAlign(b.dataset.alignPick));
    });

    $("mi-export-html").addEventListener("click", async () => {
      try {
        await state.bridge.exportHTML();
        showToast("已导出双语 HTML 子附件");
      } catch (e) {
        showToast(`导出失败：${e.message || e}`, 4000);
      }
    });
    $("mi-export-md").addEventListener("click", async () => {
      try {
        await state.bridge.exportMD();
        showToast("已导出双语 Markdown 子附件");
      } catch (e) {
        showToast(`导出失败：${e.message || e}`, 4000);
      }
    });
    $("mi-reparse").addEventListener("click", () => loadOrParsePDF(true, false));
    $("mi-reparse-img").addEventListener("click", () => loadOrParsePDF(true, true));
    $("mi-retranslate").addEventListener("click", () => startTranslateAll(true));
    $("mi-prefs").addEventListener("click", () => state.bridge.openPrefs());

    $("btn-font-dec").addEventListener("click", () => applyFontSize(state.fontSize - 1));
    $("btn-font-inc").addEventListener("click", () => applyFontSize(state.fontSize + 1));

    // Wide-range appearance sliders & presets
    document.querySelectorAll("[data-width-preset]").forEach((b) => {
      b.addEventListener("click", () => applyContentWidth(Number(b.dataset.widthPreset)));
    });
    $("range-width")?.addEventListener("input", (ev) => applyContentWidth(ev.target.value));
    $("range-pad-x")?.addEventListener("input", (ev) => applySidePadding(ev.target.value));
    $("range-font-size")?.addEventListener("input", (ev) => applyFontSize(ev.target.value));
    $("range-tr-scale")?.addEventListener("input", (ev) => applyTrScale(ev.target.value));
    $("range-line-height")?.addEventListener("input", (ev) => applyLineHeight(ev.target.value));
    $("range-para-gap")?.addEventListener("input", (ev) => applyParaSpacing(ev.target.value));
    $("range-stack-gap")?.addEventListener("input", (ev) => applyStackGap(ev.target.value));
    $("range-col-gap")?.addEventListener("input", (ev) => applyColGap(ev.target.value));
    $("range-drawer-w")?.addEventListener("input", (ev) => applyDrawerWidth(ev.target.value));
    $("btn-reset-appearance")?.addEventListener("click", () => {
      applyAllAppearance(APPEARANCE_DEFAULTS, true);
      showToast("已恢复默认排版");
    });

    $("search-input").addEventListener("input", (ev) => applySearchFilter(ev.target.value));
    $("search-input").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        if (state.searchMatches.length) {
          jumpToSearchMatch(state.searchIndex + (ev.shiftKey ? -1 : 1));
        }
      } else if (ev.key === "Escape") {
        if (state.searchQuery) {
          ev.preventDefault();
          clearSearch();
        }
      }
    });
    $("btn-search-clear")?.addEventListener("click", clearSearch);
    $("btn-nav-clear-search")?.addEventListener("click", clearSearch);
    $("btn-search-first")?.addEventListener("click", () => jumpToSearchMatch(0));
    $("btn-search-prev")?.addEventListener("click", () => jumpToSearchMatch(state.searchIndex - 1));
    $("btn-search-next")?.addEventListener("click", () => jumpToSearchMatch(state.searchIndex + 1));
    $("btn-search-last")?.addEventListener("click", () => jumpToSearchMatch(state.searchMatches.length - 1));
    $("btn-nav-first")?.addEventListener("click", () => jumpToDocumentEdgeOrPage("first"));
    $("btn-nav-prev")?.addEventListener("click", () => jumpToDocumentEdgeOrPage("prev"));
    $("btn-nav-next")?.addEventListener("click", () => jumpToDocumentEdgeOrPage("next"));
    $("btn-nav-last")?.addEventListener("click", () => jumpToDocumentEdgeOrPage("last"));
    $("reader-main")?.addEventListener(
      "scroll",
      () => {
        if (state.bottomNavScrollRaf) return;
        state.bottomNavScrollRaf = window.requestAnimationFrame(() => {
          state.bottomNavScrollRaf = 0;
          updateBottomNavUI();
        });
      },
      { passive: true },
    );
    window.addEventListener("keydown", (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key && ev.key.toLowerCase() === "f") {
        ev.preventDefault();
        const pane = $("outline-pane");
        if (pane && pane.classList.contains("collapsed")) {
          $("btn-outline")?.click();
        }
        const inp = $("search-input");
        if (inp) {
          setTimeout(() => {
            inp.focus();
            inp.select();
          }, 40);
        }
      }
    });

    $("btn-close-warn")?.addEventListener("click", () => {
      $("warn-banner").hidden = true;
    });

    // Selection floating pill inside reader -> routes to independent Agent-Zotero sidebar
    const pill = $("selection-pill");
    $("reader-main").addEventListener("mouseup", () => {
      setTimeout(() => {
        const sel = window.getSelection();
        const txt = sel ? sel.toString().trim() : "";
        if (!txt || txt.length < 2) {
          pill.hidden = true;
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        const anchorEl = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
        const blkEl = anchorEl && anchorEl.closest ? anchorEl.closest(".cc-block") : null;
        const blkId = (blkEl && blkEl.dataset && blkEl.dataset.blockId) || "";
        const pgBtn = blkEl ? blkEl.querySelector(".cc-page-ref") : null;
        const pg = (pgBtn && pgBtn.dataset && parseInt(pgBtn.dataset.page, 10)) || "";
        const isTr = Boolean(anchorEl && anchorEl.closest && anchorEl.closest(".cc-col-dst"));
        pill.dataset.text = txt;
        pill.dataset.blockId = blkId;
        pill.dataset.page = String(pg || "");
        pill.dataset.isTranslation = isTr ? "1" : "";
        pill.hidden = false;
        const pw = pill.offsetWidth || 276;
        pill.style.left = `${Math.max(10, Math.min(window.innerWidth - pw - 10, rect.left + rect.width / 2 - pw / 2))}px`;
        pill.style.top = `${Math.max(54, rect.top - 38)}px`;
      }, 10);
    });
    const bindSelPrompt = (btnId, quickId, fallbackLabel) => {
      const btn = $(btnId);
      if (!btn) return;
      btn.addEventListener("click", () => {
        const txt = pill.dataset.text || "";
        const blockId = pill.dataset.blockId || "";
        const page = pill.dataset.page ? parseInt(pill.dataset.page, 10) : null;
        pill.hidden = true;
        if (!txt || !state.bridge || typeof state.bridge.askInAgent !== "function") return;
        const qp = getQuickPromptById(quickId, fallbackLabel);
        state.bridge.askInAgent({
          question: qp.prompt,
          quote: txt,
          blockId,
          page,
          titleHint: qp.label,
          displayLabel: qp.label,
          isBuiltinPrompt: true,
          quickId,
        });
      });
    };
    bindSelPrompt("btn-sel-explain", "explain", "解释");
    bindSelPrompt("btn-sel-plain", "plain", "通俗");
    bindSelPrompt("btn-sel-translate", "translate", "精翻");
    bindSelPrompt("btn-sel-critique", "critique", "追问");
    $("btn-sel-quote")?.addEventListener("click", () => {
      const txt = pill.dataset.text || "";
      const blockId = pill.dataset.blockId || "";
      const page = pill.dataset.page ? parseInt(pill.dataset.page, 10) : null;
      pill.hidden = true;
      if (!txt || !state.bridge || typeof state.bridge.openAgentPanel !== "function") return;
      state.bridge.openAgentPanel({
        toggle: false,
        quote: txt,
        blockId,
        page,
      });
    });

    // PDF Note Composer Popover
    const notePop = $("note-popover");
    const noteQuoteEl = $("note-pop-quote");
    const notePageEl = $("note-pop-page");
    const noteInputEl = $("note-pop-input");
    const noteSaveBtn = $("note-pop-save");
    let noteDraft = { editKey: "", quote: "", blockId: "", page: 1, color: "#ffd400", isTranslation: false };

    const closeNotePopover = () => {
      if (notePop) notePop.hidden = true;
      noteDraft.editKey = "";
    };

    const positionNotePopover = (rect) => {
      const popW = notePop.offsetWidth || 400;
      const popH = notePop.offsetHeight || 220;
      const left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left + rect.width / 2 - popW / 2));
      const top =
        rect.bottom + 10 + popH < window.innerHeight - 12
          ? rect.bottom + 10
          : Math.max(48, rect.top - popH - 10);
      notePop.style.left = `${left}px`;
      notePop.style.top = `${top}px`;
    };

    const setNoteColor = (col) => {
      noteDraft.color = col || "#ffd400";
      document.querySelectorAll("#note-color-row .zr-color-dot").forEach((d) => {
        d.classList.toggle("active", d.dataset.noteColor === noteDraft.color);
      });
      if (noteQuoteEl) noteQuoteEl.style.borderLeftColor = noteDraft.color;
    };

    openEditNoteForAnn = (ann, anchorEl) => {
      if (!notePop || !ann) return;
      noteDraft = {
        editKey: ann.key,
        quote: ann.translatedQuote || ann.text || "",
        blockId: ann.blockId || "",
        page: ann.page || 1,
        color: ann.color || "#ffd400",
        isTranslation: Boolean(ann.translatedQuote),
      };
      if (noteQuoteEl) {
        const qd = noteDraft.quote;
        noteQuoteEl.textContent = qd ? qd.slice(0, 320) + (qd.length > 320 ? "…" : "") : "（页面笔记）";
      }
      if (notePageEl) notePageEl.textContent = `p.${noteDraft.page}`;
      if (noteInputEl) noteInputEl.value = String(ann.comment || "");
      if (noteSaveBtn) noteSaveBtn.textContent = "保存修改";
      setNoteColor(noteDraft.color);
      notePop.hidden = false;
      if (anchorEl && anchorEl.getBoundingClientRect) positionNotePopover(anchorEl.getBoundingClientRect());
      setTimeout(() => noteInputEl?.focus(), 20);
    };

    document.querySelectorAll("#note-color-row .zr-color-dot").forEach((dot) => {
      dot.addEventListener("click", () => setNoteColor(dot.dataset.noteColor));
    });

    $("btn-sel-note")?.addEventListener("click", () => {
      if (!notePop) return;
      const txt = pill.dataset.text || "";
      const blockId = pill.dataset.blockId || "";
      const page = pill.dataset.page ? parseInt(pill.dataset.page, 10) : 1;
      const isTranslation = pill.dataset.isTranslation === "1";
      const pillRect = pill.getBoundingClientRect();
      pill.hidden = true;
      if (!txt) return;
      noteDraft = { editKey: "", quote: txt, blockId, page, color: noteDraft.color || "#ffd400", isTranslation };
      if (noteQuoteEl) noteQuoteEl.textContent = txt.slice(0, 320) + (txt.length > 320 ? "…" : "");
      if (notePageEl) notePageEl.textContent = `p.${page}`;
      if (noteInputEl) noteInputEl.value = "";
      if (noteSaveBtn) noteSaveBtn.textContent = "挂回 PDF";
      setNoteColor(noteDraft.color);
      notePop.hidden = false;
      positionNotePopover(pillRect);
      setTimeout(() => noteInputEl?.focus(), 20);
    });

    $("note-pop-close")?.addEventListener("click", closeNotePopover);
    document.addEventListener("click", (ev) => {
      if (!notePop || notePop.hidden) return;
      if (notePop.contains(ev.target) || ev.target.closest("#btn-sel-note")) return;
      closeNotePopover();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && notePop && !notePop.hidden) closeNotePopover();
    });

    $("note-pop-ask")?.addEventListener("click", () => {
      if (!noteDraft.quote || !state.bridge || typeof state.bridge.openAgentPanel !== "function") return;
      state.bridge.openAgentPanel({
        toggle: false,
        quote: noteDraft.quote,
        blockId: noteDraft.blockId,
        page: noteDraft.page,
      });
    });

    $("note-pop-fill-ai")?.addEventListener("click", async () => {
      if (!state.bridge || typeof state.bridge.getLastAgentReply !== "function") return;
      try {
        const reply = await state.bridge.getLastAgentReply();
        if (!reply) {
          showToast("右侧伴读暂无回复");
          return;
        }
        if (noteInputEl) {
          noteInputEl.value = noteInputEl.value.trim()
            ? `${noteInputEl.value.trim()}\n\n${reply}`
            : reply;
          noteInputEl.focus();
        }
      } catch (e) {
        showToast("读取右侧回复失败");
      }
    });

    const submitNoteToPDF = async () => {
      if (!state.bridge) return;
      const comment = String((noteInputEl && noteInputEl.value) || "").trim();
      const isEdit = Boolean(noteDraft.editKey);
      if (noteSaveBtn) {
        noteSaveBtn.disabled = true;
        noteSaveBtn.textContent = "保存中…";
      }
      try {
        if (isEdit && typeof state.bridge.updatePDFAnnotation === "function") {
          const res = await state.bridge.updatePDFAnnotation({
            key: noteDraft.editKey,
            comment,
            color: noteDraft.color,
          });
          if (res && Array.isArray(res.annotations)) {
            state.annotations = res.annotations;
            refreshAllBlockAnnotations();
          }
          closeNotePopover();
          showToast("已更新 PDF 批注");
        } else if (typeof state.bridge.addPDFAnnotation === "function") {
          const res = await state.bridge.addPDFAnnotation({
            quote: noteDraft.quote,
            isTranslation: noteDraft.isTranslation,
            comment,
            page: noteDraft.page,
            blockId: noteDraft.blockId,
            color: noteDraft.color,
          });
          if (res && Array.isArray(res.annotations)) {
            state.annotations = res.annotations;
            refreshAllBlockAnnotations();
          }
          closeNotePopover();
          showToast(
            res && res.type === "highlight"
              ? `已挂回 PDF 第 ${res.page} 页（高亮批注）`
              : `已挂回 PDF 第 ${(res && res.page) || noteDraft.page} 页（页面批注）`,
          );
        }
      } catch (e) {
        showToast(`挂回 PDF 失败：${e.message || e}`, 4000);
      } finally {
        if (noteSaveBtn) {
          noteSaveBtn.disabled = false;
          noteSaveBtn.textContent = isEdit ? "保存修改" : "挂回 PDF";
        }
      }
    };

    noteSaveBtn?.addEventListener("click", submitNoteToPDF);
    noteInputEl?.addEventListener("keydown", (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
        ev.preventDefault();
        submitNoteToPDF();
      }
    });

    window.addEventListener("message", (ev) => {
      if (ev.data && ev.data.type === "cc-auto-translate") {
        startTranslateAll(false);
      }
    });
  }

  async function loadOrParsePDF(force = false, extractImages = undefined) {
    $("loading-state").hidden = false;
    $("blocks-container").textContent = "";
    $("loading-text").textContent = force
      ? `正在重新解析 PDF（默认 ${state.prefs.pdfParser === "mineru" ? "MinerU" : state.prefs.pdfParser || "PyMuPDF"}）…`
      : `正在解析 PDF（默认 ${state.prefs.pdfParser === "mineru" ? "MinerU" : state.prefs.pdfParser || "PyMuPDF"}）并重排为 Markdown…`;
    try {
      state.doc = await state.bridge.parsePDF({ force, extractImages });
      if (typeof state.bridge.refreshAnnotations === "function") {
        try {
          const anns = await state.bridge.refreshAnnotations();
          if (Array.isArray(anns)) state.annotations = anns;
        } catch (e) {}
      }
      $("loading-state").hidden = true;
      renderBlocks();
      if (state.doc.warnings && state.doc.warnings.length) {
        $("warn-text").textContent = state.doc.warnings.join(" | ");
        $("warn-banner").hidden = false;
      } else {
        $("warn-banner").hidden = true;
      }
      $("progress-wrap").hidden = true;
    } catch (e) {
      $("loading-text").textContent = `解析失败：${e.message || e}`;
    }
  }

  let _started = false;

  window.initCLICompanionReader = async function ({ autoTranslate = false, bridge = null, md = null, theme = "" } = {}) {
    if (_started) return;
    _started = true;

    try {
      state.bridge = bridge || window.CLICompanionBridge;
      state.md = md || window.CLICompanionMarkdown;
      if (!state.bridge) {
        throw new Error("未连接到 Agent-Zotero 桥接对象");
      }
      if (theme) {
        document.documentElement.setAttribute("data-theme", theme);
      }
      if (typeof state.bridge.setEventListener === "function") {
        state.bridge.setEventListener(window.onCLICompanionEvent);
      }
      bindUIEvents();

      const init = await state.bridge.getInitialState();
      state.title = init.title || "未命名文献";
      state.doc = init.doc || null;
      state.translations = init.translations || {};
      state.glossary = init.glossary || [];
      state.annotations = Array.isArray(init.annotations) ? init.annotations : [];
      state.prefs = init.prefs || {};
      state.presets = init.presets || {};
      state.quickPrompts = init.quickPrompts || [];
      state.detected = init.detected || {};

      $("doc-title").textContent = state.title;
      $("doc-title").title = state.title;

      // Populate CLI selector: show installed CLIs + active backend + core trio + custom
      const sel = $("sel-backend");
      sel.textContent = "";
      const coreIds = new Set(["claude", "codex", "agy", state.prefs.cliBackend]);
      for (const preset of Object.values(state.presets)) {
        const found = preset.id === "custom" ? true : Boolean(state.detected[preset.id]);
        if (!found && !coreIds.has(preset.id) && preset.id !== "custom") continue;
        const opt = document.createElement("option");
        opt.value = preset.id;
        opt.textContent = `${found ? "●" : "○"} ${preset.id === "custom" ? "自定义" : preset.id}`;
        if (preset.id === state.prefs.cliBackend) opt.selected = true;
        sel.appendChild(opt);
      }

      applyViewMode(state.prefs.defaultViewMode || "stacked");
      applyAllAppearance(state.prefs, false);
      applyFontFamily(state.prefs.readerFont || "serif");
      const defaultTheme =
        theme ||
        (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "black"
          : "light");
      applyTheme(defaultTheme);
      if (window.matchMedia && typeof window.matchMedia === "function") {
        try {
          const mq = window.matchMedia("(prefers-color-scheme: dark)");
          if (typeof mq.addEventListener === "function") {
            mq.addEventListener("change", (ev) => {
              const host = getHostAPI();
              const next =
                host && typeof host.getReadingTheme === "function"
                  ? host.getReadingTheme()
                  : ev.matches
                  ? "black"
                  : "light";
              applyTheme(next);
            });
          }
        } catch (e) {}
      }

      const wantMineru =
        state.prefs.pdfParser === "mineru" && Boolean(String(state.prefs.mineruApiToken || "").trim());
      const cacheStale = wantMineru && state.doc && state.doc.engine !== "mineru";

      if (state.doc && Array.isArray(state.doc.blocks) && state.doc.blocks.length && !cacheStale) {
        $("loading-state").hidden = true;
        if (shouldSkipTranslation(state.doc)) {
          applyViewMode("source", false);
        }
        renderBlocks();
      } else {
        await loadOrParsePDF(false);
        if (shouldSkipTranslation(state.doc)) {
          applyViewMode("source", false);
          renderBlocks();
        }
      }

      if (init.pendingFocus && (init.pendingFocus.blockId || init.pendingFocus.page || init.pendingFocus.quote)) {
        setTimeout(
          () => focusBlockInReader(init.pendingFocus.blockId || "", init.pendingFocus.page || null, init.pendingFocus.quote || ""),
          60,
        );
      }

      if (shouldSkipTranslation(state.doc)) {
        // Chinese document targeting Chinese: skip translation automatically
      } else if (init.translating) {
        state.translating = true;
        $("btn-translate").hidden = true;
        $("btn-stop-translate").hidden = false;
        if (init.translateProgress) {
          window.onCLICompanionEvent("translate-progress", init.translateProgress);
        } else {
          $("progress-wrap").hidden = false;
          $("progress-text").textContent = "后台正在翻译全文…";
        }
      } else if ((autoTranslate || (state.prefs.autoTranslateOnOpen !== false && !init.translatePaused)) && state.doc) {
        const { missing } = countTranslationProgress(state.doc, state.translations);
        if (missing > 0) {
          startTranslateAll(false);
        }
      }
    } catch (e) {
      $("loading-text").textContent = `初始化失败：${e.message || e}`;
      if ($("warn-text") && $("warn-banner")) {
        $("warn-text").textContent = String(e.message || e);
        $("warn-banner").hidden = false;
      }
    }
  };

  // Pull-based self-bootstrap (immune to Gecko 153 XrayWrapper / iframe load event races)
  function getHostAPI() {
    const candidates = [window.parent, window.top, window.opener];
    for (const w of candidates) {
      try {
        if (w && w.Zotero && w.Zotero.AgentZotero) return w.Zotero.AgentZotero;
      } catch (e) {}
    }
    return null;
  }

  function selfBoot(attempt = 0) {
    if (_started) return;
    if (window.CLICompanionBridge) {
      window.initCLICompanionReader({ bridge: window.CLICompanionBridge, md: window.CLICompanionMarkdown });
      return;
    }
    const host = getHostAPI();
    if (host && typeof host.getReaderBootstrap === "function") {
      try {
        if (typeof host.getReadingTheme === "function") {
          document.documentElement.setAttribute("data-theme", host.getReadingTheme());
        }
        const itemKey = new URLSearchParams(window.location.search).get("itemKey") || "";
        const boot = host.getReaderBootstrap(itemKey);
        if (boot && boot.bridge) {
          window.initCLICompanionReader(boot);
          return;
        }
      } catch (e) {
        $("loading-text").textContent = `读取桥接失败：${e.message || e}`;
        return;
      }
    }
    if (attempt < 30) {
      setTimeout(() => selfBoot(attempt + 1), 100);
    } else {
      $("loading-text").textContent = "无法连接 Agent-Zotero 主进程，请关闭此页后重新点击「全文」。";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => selfBoot(0), { once: true });
  } else {
    selfBoot(0);
  }
})();
