/* Agent-Zotero — Offline XSS-Safe Markdown, JSON & LaTeX Renderer
 * Supports headings, paragraphs, bold/italic/strike, inline & fenced code,
 * syntax-highlighted collapsible JSON cards (with object-array table preview),
 * offline rich LaTeX math (fractions, sub/sup, accents, Greek/stats symbols,
 * $...$, $$...$$, \(...\), \[...\], ```latex blocks + collapsible source),
 * GFM pipe tables, blockquotes, ul/ol lists, horizontal rules, links,
 * safe images, and universal superscript [1] paragraph citation hyperlinks.
 */

(function (global) {
  "use strict";

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeUrl(url) {
    const u = String(url || "").trim();
    if (!u) return "";
    if (/^(https?:|file:|data:image\/|chrome:|#)/i.test(u)) {
      return escapeHtml(u);
    }
    return "";
  }

  /* ================= Rich Offline LaTeX Renderer ================= */

  function readBracedGroup(src, startIdx) {
    if (src[startIdx] !== "{") return null;
    let depth = 0;
    for (let i = startIdx; i < src.length; i++) {
      if (src[i] === "\\" && i + 1 < src.length) {
        i++;
        continue;
      }
      if (src[i] === "{") depth++;
      else if (src[i] === "}") {
        depth--;
        if (depth === 0) {
          return { content: src.slice(startIdx + 1, i), end: i + 1 };
        }
      }
    }
    return null;
  }

  const MATH_BB_MAP = {
    A: "𝔸", B: "𝔹", C: "ℂ", D: "𝔻", E: "𝔼", F: "𝔽", G: "𝔾", H: "ℍ", I: "𝕀", J: "𝕁", K: "𝕂", L: "𝕃", M: "𝕄",
    N: "ℕ", O: "𝕆", P: "ℙ", Q: "ℚ", R: "ℝ", S: "𝕊", T: "𝕋", U: "𝕌", V: "𝕍", W: "𝕎", X: "𝕏", Y: "𝕐", Z: "ℤ",
  };
  const MATH_CAL_MAP = {
    A: "𝒜", B: "ℬ", C: "𝒞", D: "𝒟", E: "ℰ", F: "ℱ", G: "𝒢", H: "ℋ", I: "ℐ", J: "𝒥", K: "𝒦", L: "ℒ", M: "ℳ",
    N: "𝒩", O: "𝒪", P: "𝒫", Q: "𝒬", R: "ℛ", S: "𝒮", T: "𝒯", U: "𝒰", V: "𝒱", W: "𝒲", X: "𝒳", Y: "𝒴", Z: "𝒵",
  };

  const LATEX_SYMBOLS = [
    ["\\varepsilon", "ε"], ["\\varphi", "φ"], ["\\vartheta", "θ"], ["\\varrho", "ρ"],
    ["\\alpha", "α"], ["\\beta", "β"], ["\\gamma", "γ"], ["\\delta", "δ"],
    ["\\epsilon", "ε"], ["\\zeta", "ζ"], ["\\eta", "η"], ["\\theta", "θ"],
    ["\\iota", "ι"], ["\\kappa", "κ"], ["\\lambda", "λ"], ["\\mu", "μ"],
    ["\\nu", "ν"], ["\\xi", "ξ"], ["\\pi", "π"], ["\\rho", "ρ"],
    ["\\sigma", "σ"], ["\\tau", "τ"], ["\\upsilon", "υ"], ["\\phi", "φ"],
    ["\\chi", "χ"], ["\\psi", "ψ"], ["\\omega", "ω"],
    ["\\Gamma", "Γ"], ["\\Delta", "Δ"], ["\\Theta", "Θ"], ["\\Lambda", "Λ"],
    ["\\Xi", "Ξ"], ["\\Pi", "Π"], ["\\Sigma", "Σ"], ["\\Phi", "Φ"],
    ["\\Psi", "Ψ"], ["\\Omega", "Ω"],
    ["\\ell", "ℓ"], ["\\prime", "′"], ["\\ast", "∗"], ["\\star", "⋆"],
    ["\\dagger", "†"], ["\\dag", "†"], ["\\ddagger", "‡"], ["\\ddag", "‡"],
    ["\\infty", "∞"], ["\\partial", "∂"], ["\\nabla", "∇"],
    ["\\sum", "∑"], ["\\prod", "∏"], ["\\int", "∫"], ["\\oint", "∮"],
    ["\\leqslant", "≤"], ["\\geqslant", "≥"],
    ["\\leq", "≤"], ["\\le", "≤"], ["\\geq", "≥"], ["\\ge", "≥"],
    ["\\neq", "≠"], ["\\ne", "≠"], ["\\approx", "≈"], ["\\equiv", "≡"],
    ["\\sim", "∼"], ["\\simeq", "≃"], ["\\propto", "∝"], ["\\perp", "⊥"],
    ["\\parallel", "∥"], ["\\times", "×"], ["\\cdot", "·"], ["\\div", "÷"],
    ["\\pm", "±"], ["\\mp", "∓"], ["\\circ", "∘"], ["\\oplus", "⊕"], ["\\otimes", "⊗"],
    ["\\Rightarrow", "⇒"], ["\\Leftarrow", "⇐"], ["\\Leftrightarrow", "⇔"],
    ["\\Longrightarrow", "⟹"], ["\\Longleftarrow", "⟸"], ["\\Longleftrightarrow", "⟺"],
    ["\\longrightarrow", "⟶"], ["\\longleftarrow", "⟵"], ["\\longleftrightarrow", "⟷"],
    ["\\rightarrow", "→"], ["\\leftarrow", "←"], ["\\leftrightarrow", "↔"],
    ["\\uparrow", "↑"], ["\\downarrow", "↓"], ["\\updownarrow", "↕"],
    ["\\nearrow", "↗"], ["\\searrow", "↘"],
    ["\\implies", "⇒"], ["\\impliedby", "⇐"], ["\\iff", "⇔"], ["\\gets", "←"],
    ["\\mapsto", "↦"], ["\\to", "→"],
    ["\\notin", "∉"], ["\\in", "∈"], ["\\subseteq", "⊆"], ["\\subset", "⊂"],
    ["\\supseteq", "⊇"], ["\\supset", "⊃"], ["\\cup", "∪"], ["\\cap", "∩"],
    ["\\setminus", "∖"], ["\\varnothing", "∅"], ["\\emptyset", "∅"],
    ["\\cong", "≅"], ["\\asymp", "≍"], ["\\doteq", "≐"], ["\\ll", "≪"], ["\\gg", "≫"],
    ["\\preceq", "⪯"], ["\\succeq", "⪰"], ["\\prec", "≺"], ["\\succ", "≻"],
    ["\\vdash", "⊢"], ["\\models", "⊨"], ["\\bot", "⊥"], ["\\top", "⊤"],
    ["\\mid", "∣"], ["\\nmid", "∤"], ["\\bullet", "•"], ["\\diamond", "◇"],
    ["\\triangle", "△"], ["\\angle", "∠"],
    ["\\forall", "∀"], ["\\exists", "∃"], ["\\neg", "¬"],
    ["\\wedge", "∧"], ["\\vee", "∨"], ["\\langle", "⟨"], ["\\rangle", "⟩"],
    ["\\cdots", "⋯"], ["\\ldots", "…"], ["\\vdots", "⋮"], ["\\ddots", "⋱"], ["\\dots", "…"],
    ["\\qquad", "  "], ["\\quad", " "], ["\\,", " "], ["\\;", " "], ["\\:", " "], ["\\!", ""],
    ["\\textstyle", ""], ["\\displaystyle", ""], ["\\scriptstyle", ""],
    ["\\limits", ""], ["\\nolimits", ""],
    ["\\left", ""], ["\\right", ""],
    ["\\biggl", ""], ["\\biggr", ""], ["\\Biggl", ""], ["\\Biggr", ""], ["\\bigg", ""], ["\\Bigg", ""],
    ["\\bigl", ""], ["\\bigr", ""], ["\\Bigl", ""], ["\\Bigr", ""], ["\\big", ""], ["\\Big", ""],
    ["\\ln", '<span class="cc-math-rm">ln</span>'],
    ["\\log", '<span class="cc-math-rm">log</span>'],
    ["\\exp", '<span class="cc-math-rm">exp</span>'],
    ["\\min", '<span class="cc-math-rm">min</span>'],
    ["\\max", '<span class="cc-math-rm">max</span>'],
    ["\\sup", '<span class="cc-math-rm">sup</span>'],
    ["\\inf", '<span class="cc-math-rm">inf</span>'],
    ["\\lim", '<span class="cc-math-rm">lim</span>'],
    ["\\arg", '<span class="cc-math-rm">arg</span>'],
    ["\\det", '<span class="cc-math-rm">det</span>'],
    ["\\sin", '<span class="cc-math-rm">sin</span>'],
    ["\\cos", '<span class="cc-math-rm">cos</span>'],
    ["\\tan", '<span class="cc-math-rm">tan</span>'],
    ["\\Pr", '<span class="cc-math-rm">Pr</span>'],
    ["\\Var", '<span class="cc-math-rm">Var</span>'],
    ["\\Cov", '<span class="cc-math-rm">Cov</span>'],
    ["\\sb", "_"],
    ["\\%", "%"], ["\\_", "_"], ["\\{", "{"], ["\\}", "}"], ["\\$", "$"],
    ["\\\\", "<br />"],
  ];

  function readLatexEnv(src, startIdx) {
    const open = src.slice(startIdx).match(/^\\begin\s*\{(array|aligned|align\*?|gathered|cases)\}(?:\s*\{([^}]*)\})?/);
    if (!open) return null;
    const envName = open[1];
    const colSpec = (open[2] || "").replace(/\s+/g, "").toLowerCase();
    const escName = envName.replace(/\*/g, "\\*");
    const tokenRe = new RegExp(`\\\\(begin|end)\\s*\\{${escName}\\}`, "g");
    tokenRe.lastIndex = startIdx + open[0].length;
    let depth = 1;
    let m;
    while ((m = tokenRe.exec(src)) !== null) {
      if (m[1] === "begin") depth++;
      else depth--;
      if (depth === 0) {
        return {
          envName,
          colSpec,
          body: src.slice(startIdx + open[0].length, m.index).trim(),
          end: tokenRe.lastIndex,
        };
      }
    }
    return null;
  }

  function renderLatexEnvHtml(env, inline = false) {
    const rows = env.body.split(/\\\\(?:\s*\[[^\]]*\])?/).map((r) => r.trim()).filter(Boolean);
    const trs = rows
      .map((row) => {
        const cells = row.split(/(?<!\\)&/);
        const tds = cells
          .map((cell, ci) => {
            const al = env.colSpec[ci] === "r" ? "right" : env.colSpec[ci] === "c" ? "center" : "left";
            return `<td style="text-align:${al}">${renderMathText(cell)}</td>`;
          })
          .join("");
        return `<tr>${tds}</tr>`;
      })
      .join("");
    const cls =
      (env.envName === "cases" ? "cc-math-array cc-math-cases" : "cc-math-array") +
      (inline ? " cc-math-inline-array" : "");
    return `<table class="${cls}"><tbody>${trs}</tbody></table>`;
  }

  function renderMathText(raw) {
    let input = String(raw ?? "").trim();
    // Unwrap outer equation/align wrappers when present
    input = input.replace(/^\\begin\{(?:equation|eqnarray|displaymath)\*?\}|\s*\\end\{(?:equation|eqnarray|displaymath)\*?\}$/g, "").trim();

    // Handle LaTeX alignment/array environments ONLY when the single balanced env spans the whole expression
    const wholeEnv = readLatexEnv(input, 0);
    if (wholeEnv && wholeEnv.end === input.length) {
      return renderLatexEnvHtml(wholeEnv, false);
    }

    // Extract trailing \tag{...} cleanly (e.g. \tag{A8} -> right-aligned (A8))
    let eqTag = "";
    input = input.replace(/\\tag\s*\*?\s*\{([^}]*)\}\s*$/g, (_, t) => {
      eqTag = t.trim();
      return "";
    }).trim();

    let out = "";
    let i = 0;

    while (i < input.length) {
      // Inline balanced \begin{array}...\end{array} embedded inside a larger math expression
      if (input.startsWith("\\begin", i)) {
        const subEnv = readLatexEnv(input, i);
        if (subEnv) {
          out += renderLatexEnvHtml(subEnv, true);
          i = subEnv.end;
          continue;
        }
      }

      // Handle \frac {a} {b}, \dfrac {a} {b}, \tfrac {a} {b} (ALLOW whitespace before both braces!)
      const fracMatch = input.slice(i).match(/^\\[dt]?frac\s*\{/);
      if (fracMatch) {
        const num = readBracedGroup(input, i + fracMatch[0].length - 1);
        if (num) {
          const wsSkip = input.slice(num.end).match(/^\s*/)[0].length;
          const den = readBracedGroup(input, num.end + wsSkip);
          if (den) {
            out += `<span class="cc-frac"><span class="cc-num">${renderMathText(num.content)}</span><span class="cc-den">${renderMathText(den.content)}</span></span>`;
            i = den.end;
            continue;
          }
        }
      }

      // Handle \binom {n} {k}, \tbinom, \dbinom
      const binomMatch = input.slice(i).match(/^\\[dt]?binom\s*\{/);
      if (binomMatch) {
        const num = readBracedGroup(input, i + binomMatch[0].length - 1);
        if (num) {
          const wsSkip = input.slice(num.end).match(/^\s*/)[0].length;
          const den = readBracedGroup(input, num.end + wsSkip);
          if (den) {
            out += `(<span class="cc-frac cc-binom"><span class="cc-num">${renderMathText(num.content)}</span><span class="cc-den">${renderMathText(den.content)}</span></span>)`;
            i = den.end;
            continue;
          }
        }
      }

      // Handle \sqrt {x} and \sqrt[n]{x} (ALLOW whitespace!)
      const sqrtMatch = input.slice(i).match(/^\\sqrt(?:\s*\[([^\]]*)\])?\s*\{/);
      if (sqrtMatch) {
        const grp = readBracedGroup(input, i + sqrtMatch[0].length - 1);
        if (grp) {
          const deg = sqrtMatch[1] ? `<sup>${escapeHtml(sqrtMatch[1].trim())}</sup>` : "";
          out += `<span class="cc-sqrt">${deg}√(${renderMathText(grp.content)})</span>`;
          i = grp.end;
          continue;
        }
      }

      // Handle \underset {a} {b} / \overset {a} {b}
      const stackMatch = input.slice(i).match(/^\\(underset|overset)\s*\{/);
      if (stackMatch) {
        const arg1 = readBracedGroup(input, i + stackMatch[0].length - 1);
        if (arg1) {
          const wsSkip = input.slice(arg1.end).match(/^\s*/)[0].length;
          const arg2 = readBracedGroup(input, arg1.end + wsSkip);
          if (arg2) {
            const sub = renderMathText(arg1.content);
            const main = renderMathText(arg2.content);
            out += stackMatch[1] === "underset" ? `${main}<sub>${sub}</sub>` : `${main}<sup>${sub}</sup>`;
            i = arg2.end;
            continue;
          }
        }
      }

      // Handle font/accent/style commands (ALLOW whitespace before {!)
      const cmdMatch = input
        .slice(i)
        .match(/^\\(text|textrm|mathrm|operatorname|mathbf|boldsymbol|mathit|mathcal|cal|mathbb|mathfrak|overline|bar|hat|widehat|tilde|widetilde|vec|dot|underline|tag)\s*\{/);
      if (cmdMatch) {
        const cmd = cmdMatch[1];
        const grp = readBracedGroup(input, i + cmdMatch[0].length - 1);
        if (grp) {
          if (cmd === "tag") {
            out += `<span class="cc-math-tag">(${escapeHtml(grp.content.trim())})</span>`;
          } else if (cmd === "mathcal" || cmd === "cal") {
            const txt = grp.content.trim();
            const mapped = [...txt].map((ch) => MATH_CAL_MAP[ch] || ch).join("");
            out += `<span class="cc-math-cal">${/[a-zA-Z]/.test(txt) && mapped === txt ? escapeHtml(txt) : escapeHtml(mapped)}</span>`;
          } else if (cmd === "mathbb") {
            const txt = grp.content.trim();
            const mapped = [...txt].map((ch) => MATH_BB_MAP[ch] || ch).join("");
            out += `<span class="cc-math-rm">${escapeHtml(mapped)}</span>`;
          } else if (cmd === "mathfrak") {
            out += `<span class="cc-math-cal">${renderMathText(grp.content)}</span>`;
          } else if (cmd === "overline" || cmd === "bar") {
            out += `<span class="cc-overline">${renderMathText(grp.content)}</span>`;
          } else if (cmd === "underline") {
            out += `<span class="cc-underline">${renderMathText(grp.content)}</span>`;
          } else if (cmd === "text" || cmd === "textrm" || cmd === "mathrm" || cmd === "operatorname") {
            // If inner content has math operators (^, _, \), recursively render; otherwise normalize spacing
            if (/[\\^_]/.test(grp.content)) {
              out += `<span class="cc-math-rm">${renderMathText(grp.content)}</span>`;
            } else {
              const normText = grp.content.replace(/\s+/g, " ").replace(/\s*-\s*/g, "-").trim();
              out += `<span class="cc-math-rm">${escapeHtml(normText)}</span>`;
            }
          } else if (cmd === "mathbf" || cmd === "boldsymbol") {
            out += `<strong class="cc-math-bf">${renderMathText(grp.content)}</strong>`;
          } else if (cmd === "mathit") {
            out += `<em>${renderMathText(grp.content)}</em>`;
          } else {
            const marks = { hat: "\u0302", widehat: "\u0302", tilde: "\u0303", widetilde: "\u0303", vec: "\u20d7", dot: "\u0307" };
            const inner = renderMathText(grp.content);
            const plainInner = inner.replace(/<[^>]+>/g, "");
            out += plainInner.length === 1 ? `${inner}${marks[cmd]}` : `<span class="cc-accent-${cmd === "tilde" || cmd === "widetilde" ? "tilde" : "hat"}">${inner}</span>`;
          }
          i = grp.end;
          continue;
        }
      }

      // Legacy TeX 2.09 \cal X and unbraced \widehat X / \widetilde X
      const calLegacy = input.slice(i).match(/^\\cal\s+([A-Za-z])/);
      if (calLegacy) {
        const ch = calLegacy[1];
        out += `<span class="cc-math-cal">${escapeHtml(MATH_CAL_MAP[ch] || ch)}</span>`;
        i += calLegacy[0].length;
        continue;
      }
      const accLegacy = input.slice(i).match(/^\\(widehat|hat|widetilde|tilde|bar|overline|vec|dot)\s*(\\[a-zA-Z]+|[A-Za-z])/);
      if (accLegacy) {
        const cmd = accLegacy[1];
        const inner = renderMathText(accLegacy[2]);
        if (cmd === "bar" || cmd === "overline") {
          out += `<span class="cc-overline">${inner}</span>`;
        } else {
          const marks = { hat: "\u0302", widehat: "\u0302", tilde: "\u0303", widetilde: "\u0303", vec: "\u20d7", dot: "\u0307" };
          out += `${inner}${marks[cmd] || "\u0302"}`;
        }
        i += accLegacy[0].length;
        continue;
      }

      // Bare LaTeX grouping braces { ... } (literal braces are escaped as \{ \})
      if (input[i] === "{") {
        const grp = readBracedGroup(input, i);
        if (grp) {
          out += renderMathText(grp.content);
          i = grp.end;
          continue;
        }
      }
      if (input[i] === "}") {
        i++;
        continue;
      }

      // Handle _ { ... } / _{...} / _x and ^ { ... } / ^{...} / ^x (ALLOW whitespace between _/^ and { or token!)
      if ((input[i] === "_" || input[i] === "^") && i + 1 < input.length) {
        const tag = input[i] === "_" ? "sub" : "sup";
        // Trim stray space inserted by MinerU right before _ or ^ (e.g. "X _ {ci}" -> "X<sub>ci</sub>")
        out = out.replace(/ +$/, "");
        let j = i + 1;
        while (j < input.length && /\s/.test(input[j])) j++;
        if (j < input.length && input[j] === "{") {
          const grp = readBracedGroup(input, j);
          if (grp) {
            out += `<${tag}>${renderMathText(grp.content)}</${tag}>`;
            i = grp.end;
            continue;
          }
        } else if (j < input.length) {
          // Single symbol or \command right after _ or ^ (e.g. X_\alpha)
          const cm = input.slice(j).match(/^\\[a-zA-Z]+/);
          if (cm) {
            out += `<${tag}>${renderMathText(cm[0])}</${tag}>`;
            i = j + cm[0].length;
            continue;
          }
          out += `<${tag}>${escapeHtml(input[j])}</${tag}>`;
          i = j + 1;
          continue;
        }
      }

      // Handle known LaTeX symbols
      let matchedSym = false;
      if (input[i] === "\\") {
        for (const [k, v] of LATEX_SYMBOLS) {
          if (input.startsWith(k, i)) {
            const nextCh = input[i + k.length];
            if (/[a-zA-Z]/.test(k[k.length - 1]) && nextCh && /[a-zA-Z]/.test(nextCh)) {
              continue;
            }
            out += v;
            i += k.length;
            matchedSym = true;
            break;
          }
        }
        if (matchedSym) continue;
      }

      // Collapse runs of spaces in math output before a subscript/superscript cleanly
      out += escapeHtml(input[i]);
      i++;
    }
    if (eqTag) {
      return `<span class="cc-math-row"><span class="cc-math-body">${out}</span><span class="cc-math-tag">(${escapeHtml(eqTag)})</span></span>`;
    }
    return out;
  }

  function renderDisplayMathBlock(rawExpr) {
    const clean = String(rawExpr ?? "").trim();
    const rendered = renderMathText(clean);
    const hasLatexCmd = /\\[a-zA-Z]+|[_^{}]/.test(clean);
    if (!hasLatexCmd) {
      return `<div class="cc-math-block" title="${escapeHtml(clean)}">${rendered}</div>`;
    }
    return (
      `<div class="cc-math-wrap">` +
      `<div class="cc-math-block" title="${escapeHtml(clean)}">${rendered}</div>` +
      `<details class="cc-fold cc-latex-fold"><summary>LaTeX 源码</summary>` +
      `<pre class="cc-code-block" data-lang="latex"><code>${escapeHtml(clean)}</code></pre>` +
      `</details></div>`
    );
  }

  /* ================= Syntax-Highlighted & Collapsible JSON ================= */

  function highlightJsonHtml(jsonStr) {
    const escaped = escapeHtml(jsonStr);
    return escaped.replace(
      /(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
      (match, strTok, colon, kw) => {
        if (strTok) {
          if (colon) return `<span class="cc-j-key">${strTok}</span>${colon}`;
          return `<span class="cc-j-str">${strTok}</span>`;
        }
        if (kw) {
          return `<span class="cc-j-${kw === "null" ? "null" : "bool"}">${kw}</span>`;
        }
        return `<span class="cc-j-num">${match}</span>`;
      },
    );
  }

  function summarizeJson(data) {
    if (Array.isArray(data)) {
      return `JSON 数组 · ${data.length} 项`;
    }
    if (data && typeof data === "object") {
      const keys = Object.keys(data);
      const preview = keys.slice(0, 4).join(", ") + (keys.length > 4 ? ", …" : "");
      return `JSON 对象 · ${keys.length} 个字段${preview ? ` {${preview}}` : ""}`;
    }
    return `JSON · ${typeof data}`;
  }

  function tryRenderJsonTable(data) {
    if (!Array.isArray(data) || !data.length || data.length > 200) return "";
    if (!data.every((it) => it && typeof it === "object" && !Array.isArray(it))) return "";
    const keys = [];
    const seen = new Set();
    for (const row of data) {
      for (const k of Object.keys(row)) {
        if (!seen.has(k)) {
          seen.add(k);
          keys.push(k);
        }
      }
    }
    if (!keys.length || keys.length > 8) return "";
    const thead = `<thead><tr>${keys.map((k) => `<th>${escapeHtml(k)}</th>`).join("")}</tr></thead>`;
    const tbody = `<tbody>${data
      .map((row) => {
        return `<tr>${keys
          .map((k) => {
            const v = row[k];
            const txt =
              v === null || v === undefined
                ? ""
                : typeof v === "object"
                ? JSON.stringify(v)
                : String(v);
            return `<td>${escapeHtml(txt)}</td>`;
          })
          .join("")}</tr>`;
      })
      .join("")}</tbody>`;
    return `<div class="cc-table-wrap cc-json-table"><table>${thead}${tbody}</table></div>`;
  }

  function renderJsonBlock(rawText) {
    const trimmed = String(rawText ?? "").trim();
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      const lineCount = trimmed.split("\n").length;
      if (lineCount > 6) {
        return `<details class="cc-fold cc-code-fold"><summary>JSON 代码 · ${lineCount} 行</summary><pre class="cc-code-block" data-lang="json"><code>${escapeHtml(trimmed)}</code></pre></details>`;
      }
      return `<pre class="cc-code-block" data-lang="json"><code>${escapeHtml(trimmed)}</code></pre>`;
    }

    const pretty = JSON.stringify(parsed, null, 2);
    const lines = pretty.split("\n").length;
    const summary = escapeHtml(summarizeJson(parsed));
    const tableHtml = tryRenderJsonTable(parsed);
    const codeHtml = `<pre class="cc-code-block cc-json-code" data-lang="json"><code>${highlightJsonHtml(pretty)}</code></pre>`;

    if (tableHtml) {
      const openAttr = Array.isArray(parsed) && parsed.length <= 12 ? " open" : "";
      return (
        `<details class="cc-fold cc-json-fold"${openAttr}>` +
        `<summary>${summary}（点击展开/收起表格）</summary>` +
        tableHtml +
        `<details class="cc-fold cc-json-raw"><summary>查看 JSON 源码（${lines} 行）</summary>${codeHtml}</details>` +
        `</details>`
      );
    }

    const openAttr = lines <= 5 && pretty.length <= 200 ? " open" : "";
    return (
      `<details class="cc-fold cc-json-fold"${openAttr}>` +
      `<summary>${summary} · ${lines} 行</summary>` +
      codeHtml +
      `</details>`
    );
  }

  /* ================= Inline & Block Markdown ================= */

  /* ================= Universal Superscript Paragraph Citations ================= */

  function buildCiteIndex(doc) {
    const blocks = {};
    const pageToBlock = {};
    const order = [];
    for (const b of (doc && doc.blocks) || []) {
      if (!b || !b.id) continue;
      const preview = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 140);
      blocks[b.id] = { page: b.page || 1, type: b.type || "paragraph", preview };
      order.push(b.id);
      if (b.page && !pageToBlock[b.page] && b.type !== "figure") {
        pageToBlock[b.page] = b.id;
      }
    }
    return {
      blocks,
      pageToBlock,
      order,
      totalPages: (doc && (doc.totalPages || doc.pages)) || 0,
    };
  }

  function createCitationState(options = {}) {
    const ci = options.citeIndex || null;
    return {
      citeIndex: ci,
      citeMode: options.citeMode === "none" ? "none" : options.citeMode === "page" ? "page" : "sup",
      allowBlockCites:
        options.allowBlockCites !== undefined
          ? Boolean(options.allowBlockCites)
          : !(ci && ci.isVirtualScope),
      map: new Map(),
      list: [],
    };
  }

  function normalizeBlockId(rawId, citeIndex) {
    const cleaned = String(rawId || "").trim().replace(/^#/, "").toLowerCase();
    const m = cleaned.match(/^b(\d{1,5})$/);
    if (!m) return "";
    const exact = `b${m[1]}`;
    const padded = `b${m[1].padStart(4, "0")}`;
    const blocks = citeIndex && citeIndex.blocks;
    if (blocks && Object.keys(blocks).length > 0) {
      if (blocks[exact]) return exact;
      if (blocks[padded]) return padded;
      return "";
    }
    return padded;
  }

  function resolveSingleCiteToken(rawTok, citeIndex, allowBlockCites = true) {
    const t = String(rawTok || "").trim();
    if (!t) return null;
    // Cross-paper Zotero item citation: item:ABCD1234 / key:ABCD1234 / zotero:ABCD1234
    const im = t.match(/^(?:item|key|zotero)\s*[:：]\s*([A-Za-z0-9]{8})$/i);
    if (im) {
      const key = im[1].toUpperCase();
      const itemInfo = citeIndex && citeIndex.items && citeIndex.items[key];
      return {
        key: `item:${key}`,
        itemKey: key,
        blockId: "",
        page: 0,
        preview: itemInfo && itemInfo.title ? String(itemInfo.title) : "",
      };
    }
    if (!allowBlockCites || (citeIndex && citeIndex.isVirtualScope)) {
      return null;
    }
    // Block anchor: b0003 / #b0003
    if (/^#?b\d{1,5}$/i.test(t)) {
      const id = normalizeBlockId(t, citeIndex);
      if (!id) return null;
      const info = (citeIndex && citeIndex.blocks && citeIndex.blocks[id]) || null;
      return {
        key: `blk:${id}`,
        blockId: id,
        page: info ? info.page : 0,
        preview: info ? info.preview : "",
      };
    }
    // Legacy page citation fallback: p.3 / p. 3 / p3
    const pm = t.match(/^p\.?\s*(\d{1,4})$/i);
    if (pm) {
      const pageNum = parseInt(pm[1], 10);
      if (!pageNum || pageNum <= 0) return null;
      const blocks = citeIndex && citeIndex.blocks;
      const p2b = citeIndex && citeIndex.pageToBlock;
      if (p2b && p2b[pageNum]) {
        const id = p2b[pageNum];
        const info = (blocks && blocks[id]) || null;
        return {
          key: `blk:${id}`,
          blockId: id,
          page: pageNum,
          preview: info ? info.preview : "",
        };
      }
      // If citeIndex is loaded with totalPages and pageNum is completely out of range (e.g. journal page 340),
      // map gracefully without printing dead page numbers or empty parens.
      if (citeIndex && citeIndex.totalPages > 0 && pageNum > citeIndex.totalPages) {
        return null;
      }
      return {
        key: `page:${pageNum}`,
        blockId: "",
        page: pageNum,
        preview: "",
      };
    }
    return null;
  }

  function registerCiteTarget(target, state) {
    if (!target || !state) return null;
    if (state.map.has(target.key)) {
      return state.map.get(target.key);
    }
    const entry = Object.assign({ num: state.list.length + 1 }, target);
    state.map.set(target.key, entry);
    state.list.push(entry);
    return entry;
  }

  // Parse a citation expression inner text (e.g. "b0003, b0005", "b0003–b0005", "p.1, 2", "pp. 3-5")
  // Returns { matched: boolean, segments: Array<{ entry, sepBefore }> }
  function parseCiteExpression(rawInner, citeIndex, allowBlockCites = true) {
    let s = String(rawInner || "").trim();
    if (!s) return { matched: false, items: [] };
    // Unwrap nested single brackets inside parenthesized expressions
    s = s.replace(/\[\[?\s*([^[\]]+?)\s*\]?\]/g, "$1").replace(/【\s*([^【】]+?)\s*】/g, "$1");
    // Normalize pp. 3-5 -> p.3-p.5, and "p. 3, 5" -> "p.3, p.5"
    const pMulti = s.match(/^pp?\.\s*(\d{1,4}(?:\s*(?:[-–—~,，、;；]|and)\s*\d{1,4})*)$/i);
    if (pMulti) {
      s = pMulti[1].replace(/\d{1,4}/g, (d) => `p.${d}`);
    }
    const tokRe = /((?:item|key|zotero)\s*[:：]\s*[A-Za-z0-9]{8}|#?b\d{3,5}|p\.?\s*\d{1,4})/gi;
    const leftover = s
      .replace(tokRe, "")
      .replace(/[\s,，、;；–—\-~和与及\[\]【】]/g, "");
    if (leftover.length > 0) return { matched: false, items: [] };

    const items = [];
    let lastEnd = 0;
    let m;
    tokRe.lastIndex = 0;
    while ((m = tokRe.exec(s)) !== null) {
      const sep = s.slice(lastEnd, m.index);
      const isRange = /[–—\-~]/.test(sep) && items.length > 0;
      const target = resolveSingleCiteToken(m[1], citeIndex, allowBlockCites);
      if (target) {
        items.push({ target, isRange });
      }
      lastEnd = m.index + m[0].length;
    }
    return { matched: true, items };
  }

  function renderCiteSup(items, state, asText = false) {
    const entries = [];
    for (const it of items) {
      const entry = registerCiteTarget(it.target, state);
      if (!entry) continue;
      // Avoid repeating the same number back-to-back in a single group unless it's distinct
      if (entries.length && entries[entries.length - 1].entry.key === entry.key) continue;
      entries.push({ entry, isRange: it.isRange && entries.length > 0 });
    }
    if (!entries.length) return "";
    if (asText) {
      return entries
        .map((it) => `${it.isRange ? "–" : ""}[${it.entry.num}]`)
        .join("");
    }
    const inner = entries
      .map(({ entry, isRange }) => {
        if (entry.itemKey) {
          const title = entry.preview
            ? `打开引用文献 PDF：${entry.preview}`
            : `打开引用文献 PDF（${entry.itemKey}）`;
          return `${isRange ? '<span class="az-cite-sep">–</span>' : ""}<a href="#item-${escapeHtml(entry.itemKey)}" class="az-cite-ref az-cite-item" data-item-key="${escapeHtml(entry.itemKey)}" data-cite-num="${entry.num}" title="${escapeHtml(title)}">[${entry.num}]</a>`;
        }
        const href = entry.blockId ? `#blk-${escapeHtml(entry.blockId)}` : `#page-${entry.page}`;
        const dataBlk = entry.blockId ? ` data-block-id="${escapeHtml(entry.blockId)}"` : "";
        const dataPage = entry.page ? ` data-page="${entry.page}"` : "";
        const title = entry.preview
          ? `跳转至全文对应段落：${entry.preview}`
          : "跳转至全文对应段落";
        return `${isRange ? '<span class="az-cite-sep">–</span>' : ""}<a href="${href}" class="az-cite-ref"${dataBlk}${dataPage} data-cite-num="${entry.num}" title="${escapeHtml(title)}">[${entry.num}]</a>`;
      })
      .join("");
    return `<sup class="az-cite-sup">${inner}</sup>`;
  }

  function applyCitations(s, state, asText = false) {
    if (!state || state.citeMode === "none") return s;
    if (state.citeMode === "page") {
      return s.replace(/\[p\.?\s*(\d+)\]/gi, (_, p) => {
        const pageNum = parseInt(p, 10);
        return `<button type="button" class="cc-page-ref" data-page="${pageNum}" title="跳回 PDF 第 ${pageNum} 页">p.${pageNum}</button>`;
      });
    }

    const citeIndex = state.citeIndex;
    const allowBlockCites = state.allowBlockCites !== false;
    // 1. Parenthesized citation-only lists like （[b0003], [b0005]） / （[item:ABCD1234]） / ([p.1]–[p.3])
    s = s.replace(/([（(])([^（）()\n]{1,120}?)([）)])/g, (full, openP, inner, closeP) => {
      if (!((openP === "（" && closeP === "）") || (openP === "(" && closeP === ")"))) {
        return full;
      }
      if (!/(?:(?:item|key|zotero)\s*[:：]\s*[A-Za-z0-9]{8}|#?b\d{3,5}|pp?\.?\s*\d{1,4})/i.test(inner)) {
        return full;
      }
      const parsed = parseCiteExpression(inner, citeIndex, allowBlockCites);
      if (!parsed.matched) return full;
      return renderCiteSup(parsed.items, state, asText);
    });

    // 2. Double-bracket / lenticular / single-bracket citation lists & ranges
    s = s.replace(/\[\[\s*([^[\]\n]{1,96}?)\s*\]\]/g, (full, inner) => {
      const parsed = parseCiteExpression(inner, citeIndex, allowBlockCites);
      return parsed.matched ? renderCiteSup(parsed.items, state, asText) : full;
    });
    s = s.replace(/【\s*([^【】\n]{1,96}?)\s*】/g, (full, inner) => {
      const parsed = parseCiteExpression(inner, citeIndex, allowBlockCites);
      return parsed.matched ? renderCiteSup(parsed.items, state, asText) : full;
    });
    s = s.replace(/\[([^[\]\n]{1,96}?)\]/g, (full, inner) => {
      if (!/(?:^|[\s,，、;；–—\-~])(?:(?:item|key|zotero)\s*[:：]\s*[A-Za-z0-9]{8}|#?b\d{3,5}|pp?\.?\s*\d{1,4})/i.test(inner)) {
        return full;
      }
      const parsed = parseCiteExpression(inner, citeIndex, allowBlockCites);
      return parsed.matched ? renderCiteSup(parsed.items, state, asText) : full;
    });

    if (!asText) {
      // 3. Merge adjacent superscript groups produced by [b0003][b0005] or [b0003], [b0005]
      let prev;
      do {
        prev = s;
        s = s.replace(
          /<\/sup>(?:\s*[,，、;；]\s*)?<sup class="az-cite-sup">/g,
          "",
        );
        s = s.replace(
          /<\/sup>\s*([–—\-])\s*<sup class="az-cite-sup">/g,
          '<span class="az-cite-sep">–</span>',
        );
      } while (s !== prev);
    }
    return s;
  }

  function formatCitationsAsText(text, citeIndex = null) {
    const state = createCitationState({ citeIndex, citeMode: "sup" });
    const formatted = applyCitations(String(text ?? ""), state, true);
    return { text: formatted, citations: state.list };
  }

  const LATEX_COMBINING = {
    "`": "\u0300",
    "'": "\u0301",
    "^": "\u0302",
    '"': "\u0308",
    "~": "\u0303",
  };

  function normalizeLatexAccents(str) {
    let s = String(str ?? "");
    if (!s.includes("\\")) return s;
    const combine = (ch, acc) => (ch + (LATEX_COMBINING[acc] || "")).normalize("NFC");
    // Prefix: \`{a}, \'e, \"u, \^o, \~n, \c{c}
    s = s.replace(/\\([`'^"~])\{([a-zA-Z])\}/g, (_, acc, ch) => combine(ch, acc));
    s = s.replace(/\\c\{([cCsStT])\}/g, (_, ch) => (ch + "\u0327").normalize("NFC"));
    s = s.replace(/\\([`'^"~])([a-zA-Z])/g, (_, acc, ch) => combine(ch, acc));
    // Postfix emitted by MinerU: vis-a\`-vis -> vis-à-vis
    s = s.replace(/([a-zA-Z])\\([`'^"~])(?![a-zA-Z])/g, (_, ch, acc) => combine(ch, acc));
    return s;
  }

  function renderInline(text, citeState = null) {
    const tokens = [];
    const stash = (html) => {
      const idx = tokens.length;
      tokens.push(html);
      return `\u0000T${idx}\u0000`;
    };

    let s = String(text ?? "");

    // Protect inline code first
    s = s.replace(/`([^`\n]+)`/g, (_, code) =>
      stash(`<code>${escapeHtml(code)}</code>`),
    );

    // Protect inline math \( ... \)
    s = s.replace(/\\\(([^]+?)\\\)/g, (_, expr) =>
      stash(`<span class="cc-math-inline" title="${escapeHtml(expr.trim())}">${renderMathText(expr)}</span>`),
    );

    // Protect mid-line display math $$...$$ before single-dollar pass
    s = s.replace(/\$\$([^$\n]+?)\$\$/g, (_, expr) =>
      stash(`<span class="cc-math-inline" title="${escapeHtml(expr.trim())}">${renderMathText(expr)}</span>`),
    );

    // Protect inline math $...$ (avoid currency like $100)
    s = s.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (m, expr) => {
      if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) return m;
      return stash(`<span class="cc-math-inline" title="${escapeHtml(expr)}">${renderMathText(expr)}</span>`);
    });

    // Conservative pass for space-padded unambiguous math (e.g. "$ X $", "$ \beta_1 $")
    s = s.replace(/\$\s*([^$\n]{1,120}?)\s*\$/g, (m, expr) => {
      const t = expr.trim();
      if (!t || /^\d+(?:[.,]\d+)?$/.test(t)) return m;
      if (!(/[\\^_{}]/.test(t) || /^[A-Za-z]$/.test(t))) return m;
      return stash(`<span class="cc-math-inline" title="${escapeHtml(t)}">${renderMathText(t)}</span>`);
    });

    // Normalize stray LaTeX diacritics emitted by MinerU (e.g. vis-a\`-vis -> vis-à-vis, \'e -> é)
    s = normalizeLatexAccents(s);

    // Unescape Markdown backslash escapes emitted by MinerU (e.g. \*, \*\*\*, \%, \$, \_, \&, \#)
    s = s.replace(/\\([*_&#%$~[\]+])/g, (_, ch) => stash(escapeHtml(ch)));

    // Protect images ![alt](url)
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
      const safe = sanitizeUrl(url);
      if (!safe) return escapeHtml(alt);
      return stash(`<img class="cc-md-img" src="${safe}" alt="${escapeHtml(alt)}" loading="lazy" />`);
    });

    // Protect links [label](url)
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
      const safe = sanitizeUrl(url);
      if (!safe) return escapeHtml(label);
      return stash(`<a href="${safe}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`);
    });

    // Strictly allowlisted attribute-free safe inline HTML tags (blocks XSS like <script>, <b onclick=...>)
    s = s.replace(/<br\s*\/?>/gi, () => stash("<br />"));
    s = s.replace(/<(\/?)(b|strong|i|em|u|s|del|code|sup|sub|mark|small)>/gi, (_, close, tag) =>
      stash(`<${close}${tag.toLowerCase()}>`),
    );

    // Escape remaining HTML safely
    s = escapeHtml(s);

    // Bold / Italic / Strikethrough
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_\n]+?)__/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
    s = s.replace(/~~([^~\n]+?)~~/g, "<del>$1</del>");

    // Universal superscript citation hyperlinks (works for any CLI agent)
    const activeState = citeState || createCitationState({});
    s = applyCitations(s, activeState, false);

    // Restore stashed tokens
    return s.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || "");
  }

  function decodeBasicEntities(str) {
    return String(str ?? "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => {
        const cp = parseInt(n, 10);
        return cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : "";
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
        const cp = parseInt(h, 16);
        return cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : "";
      })
      .replace(/&amp;/gi, "&");
  }

  // Strictly allowlisted HTML table sanitizer (table/thead/tbody/tfoot/tr/th/td/br + safe inline tags, numeric rowspan/colspan only)
  function sanitizeHtmlTable(rawHtml, citeState = null) {
    const allowed = new Set([
      "table", "thead", "tbody", "tfoot", "tr", "th", "td", "br",
      "b", "strong", "i", "em", "u", "s", "del", "code", "sup", "sub", "mark", "small",
    ]);
    const tokRe = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
    let out = "";
    let lastIdx = 0;
    let m;
    let skipDepth = 0;
    const skipTags = new Set(["script", "style"]);

    const renderTableText = (chunk) => {
      const decoded = decodeBasicEntities(chunk);
      let res = "";
      if (!decoded.includes("$") && !decoded.includes("\\(")) {
        res = escapeHtml(decoded);
      } else {
        // Safely render inline LaTeX math inside table cells ($...$ and \(...\)) without risking *** italic collisions
        let p = 0;
        const mathRe = /\\\(([^)\n]{1,240}?)\\\)|\$([^\s$\n][^$\n]{0,238}?[^\s$\n]|[^\s$\n])\$/g;
        let mm;
        while ((mm = mathRe.exec(decoded)) !== null) {
          if (mm.index > p) res += escapeHtml(decoded.slice(p, mm.index));
          const expr = mm[1] !== undefined ? mm[1] : mm[2];
          res += `<span class="cc-math-inline" title="${escapeHtml(expr)}">${renderMathText(expr)}</span>`;
          p = mathRe.lastIndex;
        }
        if (p < decoded.length) res += escapeHtml(decoded.slice(p));
      }
      return citeState ? applyCitations(res, citeState, false) : res;
    };

    while ((m = tokRe.exec(rawHtml)) !== null) {
      if (skipDepth === 0 && m.index > lastIdx) {
        out += renderTableText(rawHtml.slice(lastIdx, m.index));
      }
      lastIdx = tokRe.lastIndex;
      if (!m[1]) continue; // comment
      const fullTok = m[0];
      const tag = m[1].toLowerCase();
      const isClose = fullTok.startsWith("</");
      const attrStr = m[2] || "";

      if (skipTags.has(tag)) {
        if (isClose) skipDepth = Math.max(0, skipDepth - 1);
        else if (!/\/\s*>$/.test(fullTok)) skipDepth++;
        continue;
      }
      if (skipDepth > 0) continue;
      if (!allowed.has(tag)) continue;

      if (tag === "br") {
        out += "<br />";
        continue;
      }
      if (isClose) {
        out += `</${tag}>`;
        continue;
      }
      let safeAttrs = "";
      if (tag === "td" || tag === "th") {
        const rs = attrStr.match(/\browspan\s*=\s*["']?(\d{1,2})["']?/i);
        const cs = attrStr.match(/\bcolspan\s*=\s*["']?(\d{1,2})["']?/i);
        if (rs) safeAttrs += ` rowspan="${Math.max(1, Math.min(50, parseInt(rs[1], 10)))}"`;
        if (cs) safeAttrs += ` colspan="${Math.max(1, Math.min(50, parseInt(cs[1], 10)))}"`;
      }
      out += `<${tag}${safeAttrs}>`;
    }
    if (skipDepth === 0 && lastIdx < rawHtml.length) {
      out += escapeHtml(decodeBasicEntities(rawHtml.slice(lastIdx)));
    }
    if (!/<table\b/i.test(out)) return escapeHtml(rawHtml);
    return `<div class="cc-table-wrap">${out}</div>`;
  }

  function isTableSep(line) {
    return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim());
  }

  function splitTableRow(line) {
    let t = line.trim();
    if (t.startsWith("|")) t = t.slice(1);
    if (t.endsWith("|")) t = t.slice(0, -1);
    return t.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, "|").trim());
  }

  function looksLikeJsonStart(trimmed) {
    return trimmed.startsWith("{") || trimmed.startsWith("[");
  }

  function tryConsumeStandaloneJson(lines, startIdx) {
    const buf = [];
    let j = startIdx;
    let depth = 0;
    let inStr = false;
    let esc = false;
    let started = false;
    while (j < lines.length) {
      const ln = lines[j];
      buf.push(ln);
      for (let c = 0; c < ln.length; c++) {
        const ch = ln[c];
        if (esc) {
          esc = false;
          continue;
        }
        if (inStr) {
          if (ch === "\\") esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') {
          inStr = true;
          continue;
        }
        if (ch === "{" || ch === "[") {
          depth++;
          started = true;
        } else if (ch === "}" || ch === "]") {
          depth--;
        }
      }
      j++;
      if (started && depth === 0) break;
      if (depth < 0) return null;
      if (!lines[j] || lines[j].trim() === "") {
        // Keep consuming if still inside JSON
        if (depth <= 0) break;
      }
    }
    if (!started || depth !== 0) return null;
    const candidate = buf.join("\n").trim();
    if (candidate.length < 2) return null;
    try {
      const parsed = JSON.parse(candidate);
      if (parsed !== null && typeof parsed === "object") {
        return { raw: candidate, nextIdx: j };
      }
    } catch (e) {}
    return null;
  }

  const ORDERED_LIST_RE = /^([1-9]\d{0,2})[.)]\s+(.*)$/;

  function renderMarkdownInternal(input, citeState) {
    const src = String(input ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!src.trim()) return "";

    const lines = src.split("\n");
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Skip HTML comment page markers
      if (/^<!--[\s\S]*?-->$/.test(trimmed)) {
        i++;
        continue;
      }

      // Fenced code block (with dedicated JSON & LaTeX render + collapse!)
      const fence = trimmed.match(/^```([a-zA-Z0-9_-]*)/);
      if (fence) {
        const langRaw = (fence[1] || "").toLowerCase();
        const lang = escapeHtml(langRaw);
        const buf = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          buf.push(lines[i]);
          i++;
        }
        i++; // consume closing fence
        const body = buf.join("\n");
        if (langRaw === "json") {
          html.push(renderJsonBlock(body));
        } else if (langRaw === "latex" || langRaw === "tex" || langRaw === "math") {
          html.push(renderDisplayMathBlock(body));
        } else if (!langRaw && looksLikeJsonStart(body.trim())) {
          try {
            const p = JSON.parse(body.trim());
            if (p && typeof p === "object") {
              html.push(renderJsonBlock(body));
              continue;
            }
          } catch (e) {}
          html.push(`<pre class="cc-code-block"><code>${escapeHtml(body)}</code></pre>`);
        } else if (buf.length > 14) {
          html.push(
            `<details class="cc-fold cc-code-fold"><summary>${lang || "代码"} · ${buf.length} 行</summary>` +
            `<pre class="cc-code-block"${lang ? ` data-lang="${lang}"` : ""}><code>${escapeHtml(body)}</code></pre></details>`,
          );
        } else {
          html.push(
            `<pre class="cc-code-block"${lang ? ` data-lang="${lang}"` : ""}><code>${escapeHtml(body)}</code></pre>`,
          );
        }
        continue;
      }

      // Display math $$...$$ (supports trailing prose on the closing line, e.g. "$$ where $\sigma > 0$")
      if (trimmed.startsWith("$$")) {
        const closeSame = trimmed.indexOf("$$", 2);
        if (closeSame !== -1) {
          html.push(renderDisplayMathBlock(trimmed.slice(2, closeSame)));
          const tail = trimmed.slice(closeSame + 2).trim();
          if (tail) {
            lines[i] = tail;
          } else {
            i++;
          }
          continue;
        }
        const buf = [trimmed.slice(2)];
        i++;
        let tail = "";
        while (i < lines.length) {
          const closePos = lines[i].indexOf("$$");
          if (closePos !== -1) {
            buf.push(lines[i].slice(0, closePos));
            tail = lines[i].slice(closePos + 2).trim();
            if (tail) {
              lines[i] = tail;
            } else {
              i++;
            }
            break;
          }
          buf.push(lines[i]);
          i++;
        }
        html.push(renderDisplayMathBlock(buf.join("\n")));
        continue;
      }

      // Display math \[ ... \] (supports trailing prose on the closing line)
      if (trimmed.startsWith("\\[")) {
        const closeSame = trimmed.indexOf("\\]", 2);
        if (closeSame !== -1) {
          html.push(renderDisplayMathBlock(trimmed.slice(2, closeSame)));
          const tail = trimmed.slice(closeSame + 2).trim();
          if (tail) {
            lines[i] = tail;
          } else {
            i++;
          }
          continue;
        }
        const buf = [trimmed.slice(2)];
        i++;
        while (i < lines.length) {
          const closePos = lines[i].indexOf("\\]");
          if (closePos !== -1) {
            buf.push(lines[i].slice(0, closePos));
            const tail = lines[i].slice(closePos + 2).trim();
            if (tail) {
              lines[i] = tail;
            } else {
              i++;
            }
            break;
          }
          buf.push(lines[i]);
          i++;
        }
        html.push(renderDisplayMathBlock(buf.join("\n")));
        continue;
      }

      // Un-fenced standalone JSON object or array
      if (looksLikeJsonStart(trimmed)) {
        const consumed = tryConsumeStandaloneJson(lines, i);
        if (consumed) {
          html.push(renderJsonBlock(consumed.raw));
          i = consumed.nextIdx;
          continue;
        }
      }

      // Horizontal rule
      if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
        html.push("<hr />");
        i++;
        continue;
      }

      // Heading
      const hMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
      if (hMatch) {
        const lvl = hMatch[1].length;
        html.push(`<h${lvl}>${renderInline(hMatch[2], citeState)}</h${lvl}>`);
        i++;
        continue;
      }

      // Raw HTML <table> (e.g. MinerU complex tables with rowspan/colspan)
      if (/^<table[\s>]/i.test(trimmed)) {
        const buf = [line];
        if (!/<\/table>/i.test(line)) {
          i++;
          while (i < lines.length) {
            buf.push(lines[i]);
            if (/<\/table>/i.test(lines[i])) {
              i++;
              break;
            }
            i++;
          }
        } else {
          i++;
        }
        html.push(sanitizeHtmlTable(buf.join("\n"), citeState));
        continue;
      }

      // GFM Pipe Table
      if (trimmed.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const headers = splitTableRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
          rows.push(splitTableRow(lines[i]));
          i++;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h, citeState)}</th>`).join("")}</tr></thead>`;
        const tbody = `<tbody>${rows
          .map(
            (r) =>
              `<tr>${headers
                .map((_, ci) => `<td>${renderInline(r[ci] ?? "", citeState)}</td>`)
                .join("")}</tr>`,
          )
          .join("")}</tbody>`;
        html.push(`<div class="cc-table-wrap"><table>${thead}${tbody}</table></div>`);
        continue;
      }

      // Blockquote
      if (trimmed.startsWith(">")) {
        const buf = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          buf.push(lines[i].trim().replace(/^>\s?/, ""));
          i++;
        }
        html.push(`<blockquote>${renderMarkdownInternal(buf.join("\n"), citeState)}</blockquote>`);
        continue;
      }

      // Unordered list
      if (/^[-*+]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          items.push(`<li>${renderInline(lines[i].trim().replace(/^[-*+]\s+/, ""), citeState)}</li>`);
          i++;
        }
        html.push(`<ul>${items.join("")}</ul>`);
        continue;
      }

      // Ordered list (preserve explicit start number & non-consecutive item values; exclude 0. and 4-digit years)
      const olFirst = trimmed.match(ORDERED_LIST_RE);
      if (olFirst) {
        const firstNum = parseInt(olFirst[1], 10);
        const items = [];
        let expected = firstNum;
        while (i < lines.length) {
          const om = lines[i].trim().match(ORDERED_LIST_RE);
          if (!om) break;
          const num = parseInt(om[1], 10);
          const valAttr = num !== expected ? ` value="${num}"` : "";
          items.push(`<li${valAttr}>${renderInline(om[2], citeState)}</li>`);
          expected = num + 1;
          i++;
        }
        const startAttr = firstNum !== 1 ? ` start="${firstNum}"` : "";
        html.push(`<ol${startAttr}>${items.join("")}</ol>`);
        continue;
      }

      // Standalone image line (render inline LaTeX/Markdown in figcaption)
      const imgOnly = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (imgOnly) {
        const safe = sanitizeUrl(imgOnly[2]);
        if (safe) {
          html.push(`<figure class="cc-figure"><img src="${safe}" alt="${escapeHtml(imgOnly[1])}" />${imgOnly[1] ? `<figcaption>${renderInline(imgOnly[1], citeState)}</figcaption>` : ""}</figure>`);
          i++;
          continue;
        }
      }

      // Paragraph (accumulate until blank line or block starter)
      const pBuf = [trimmed];
      i++;
      while (i < lines.length) {
        const next = lines[i].trim();
        if (
          !next ||
          next.startsWith("```") ||
          next.startsWith("$$") ||
          next.startsWith("\\[") ||
          next.startsWith(">") ||
          looksLikeJsonStart(next) ||
          /^#{1,6}\s+/.test(next) ||
          /^[-*+]\s+/.test(next) ||
          ORDERED_LIST_RE.test(next) ||
          /^(?:---|\*\*\*|___)\s*$/.test(next) ||
          (next.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1]))
        ) {
          break;
        }
        pBuf.push(next);
        i++;
      }
      html.push(`<p>${renderInline(pBuf.join(" "), citeState)}</p>`);
    }

    return html.join("\n");
  }

  function renderMarkdown(input, options = {}) {
    const citeState = createCitationState(options);
    return renderMarkdownInternal(input, citeState);
  }

  function renderMarkdownWithCitations(input, options = {}) {
    const citeState = createCitationState(options);
    const html = renderMarkdownInternal(input, citeState);
    return { html, citations: citeState.list };
  }

  const exported = {
    escapeHtml,
    sanitizeUrl,
    buildCiteIndex,
    formatCitationsAsText,
    renderMathText,
    renderInline,
    renderMarkdown,
    renderMarkdownWithCitations,
  };
  global.CLICompanionMarkdown = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
