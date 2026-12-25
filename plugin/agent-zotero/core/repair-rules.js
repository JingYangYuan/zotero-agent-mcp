/* Agent-Zotero — Reusable Deterministic Repair Rules Registry
 * Every verified parser/format fixer discovered in real academic PDFs is preserved here
 * as a named, versioned, single-source-of-truth rule so fixes compound over time.
 *
 * Companion catalog & promotion workflow: ../../REPAIR_PLAYBOOK.md
 * Live AI-discovered repair log: <Zotero Profile>/agent-zotero-cache/_repair-history.jsonl
 */

(function (global) {
  "use strict";

  const PUBLISHER_SUP_CLUSTER_RE = /(?:<sup>[^<]{0,60}<\/sup>\s*){4,}/gi;
  const PUBLISHER_SUP_HINT_RE =
    /\.sgm\b|taylor\s*(?:and|&)\s*francis|10\.\d{4,}\/|\(p\s*r?\s*i\s*n?\s*t\)|\(on\s*l?\s*ine\)|academy\s+of\s+manage|wiley|springer|sagepub|emerald/i;

  const CNKI_WATERMARK_RE =
    /(?:\(C\)|©)\s*199\d[-–—. ]*202\d\s*China Academic Journal Electronic Publishing House[\s\S]*$/i;

  const PUBLISHER_DOWNLOAD_WATERMARK_RE =
    /(?:This\s+content\s+downloaded\s+from\s+\S+\s+on\b|All\s+use\s+subject\s+to\s+[^\n]{0,100}Terms\s+and\s+Conditions\b|Downloaded\s+from\s+(?:https?:\/\/)?\S+\s+(?:by|at|on|Access\s+provided)\b|Downloaded\s+by\s+\[?[^\n]{2,80}\]?\s+at\s+\d{1,2}:\d{2}\b|Wiley\s+Online\s+Library\s+on\s+\[|Link\s+to\s+this\s+article:\s*https?:\/\/journals\.cambridge\.org\/|Submit\s+your\s+(?:next\s+)?manuscript\s+(?:at|to)\b[^\n]{0,100}springeropen(?:\.com|\s+journal)|^Stable\s+URL:\s*https?:\/\/(?:www\.)?jstor\.org\/|Your\s+use\s+of\s+the\s+JSTOR\s+archive\s+indicates\s+your\s+acceptance|JSTOR\s+is\s+a\s+not-for-profit\s+service\s+that\s+helps\s+scholars|©\s*20\d\d\s+JPMorgan\s+Chase\s*&\s*Co\.\s+All\s+rights\s+reserved|^中国知网\s*https?:\/\/(?:www\.)?cnki\.net\b|^世界经济\s*\\?\*\s*20\d\d年第\d+期(?:\s*[·•]\s*\d+)?$|^THE\s+AUSTRALIAN\s+JOURNAL\s+OF\s+CHINESE\s+AFFAIRS,\s*NO\.?\s*\d+\b)/i;

  const CNKI_PAGE_JUMP_RE =
    /^[（(【\[〔]?\s*(?:下转|上接|转第|接第)\s*第?\s*\d{1,4}\s*页\s*[）)】\]〕]?$/;

  function isNoiseFurnitureLine(raw) {
    const t = String(raw || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!t) return false;
    if (CNKI_PAGE_JUMP_RE.test(t)) return true;
    if (t.length < 360 && (CNKI_WATERMARK_RE.test(t) || PUBLISHER_DOWNLOAD_WATERMARK_RE.test(t))) {
      return true;
    }
    return false;
  }

  const REF_SUBHEADING_RE = /^(?:中文文献|英文文献|外文文献|中文|英文|chinese|english|chinese\s+references|english\s+references)\s*[:：]?$/i;
  const REF_TAIL_STOP_RE =
    /^(?:appendix|附录|acknowledg(?:e)?ments?|致谢|notes?|注释|bio\b|biographical(?:\s+note)?|authors?[’']?\s+biograph(?:y|ies)|about\s+the\s+author|author\s+(?:note|bio|affiliation)|funding|declaration|conflict\s+of\s+interest|correspond(?:ing|ence)|作者简介|作者单位|基金项目|通信作者|通讯作者|(?:本文)?责任编辑|(?:本文)?校对|收稿日期|修回日期|网络首发)/i;

  function normalizeHeadingText(raw) {
    let s = String(raw || "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/<[^>]+>/g, "")
      .replace(/[\u3000\u00a0]/g, " ")
      .replace(/\*\*|__|[*_~`\\]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    // Collapse inter-character spaces between CJK characters (e.g. "参 考 文 献" -> "参考文献")
    let prev = "";
    while (s !== prev) {
      prev = s;
      s = s.replace(/([\u3400-\u9fff])\s+([\u3400-\u9fff])/g, "$1$2");
    }
    return s
      .replace(/^(?:\d+(?:\.\d+)*[.、．]?\s*|[IVXLCDM]+[.、．]\s*|[一二三四五六七八九十百]+[、.．]\s*|\([一二三四五六七八九十\d]+\)\s*|（[一二三四五六七八九十\d]+）\s*)/i, "")
      .replace(/^[\[【（(]\s*/, "")
      .replace(/\s*[\]】）)]\s*[:：*＊]*$/, "")
      .replace(/[\s:：*＊·—–-]+$/, "")
      .trim();
  }

  function isReferenceHeading(raw) {
    const norm = normalizeHeadingText(raw);
    if (!norm || norm.length > 60) return false;
    if (/^(?:主要)?(?:参考文献|引用文献|参考书目|文献目录|注释与参考文献)(?:\s*[\/|｜(（]?\s*(?:selected\s+)?(?:references?|bibliography|works\s+cited|literature\s+cited|notes\s+and\s+references)\s*[)）]?)?$/i.test(norm)) {
      return true;
    }
    if (/^(?:selected\s+)?(?:references?|bibliography|works\s+cited|literature\s+cited|references\s+and\s+notes)$/i.test(norm)) {
      return true;
    }
    if (/^список\s+(?:источников|литературы)(?:\s+и\s+литературы)?$/i.test(norm)) {
      return true;
    }
    return false;
  }

  function isNotesHeading(raw) {
    const norm = normalizeHeadingText(raw);
    if (!norm || norm.length > 30) return false;
    return /^(?:注释|尾注|注解|注脚|endnotes?|notes?|footnotes?)$/i.test(norm);
  }

  function isReferenceBoilerplateSubheading(raw) {
    const t = String(raw || "").replace(/^#{1,6}\s+/, "").replace(/<[^>]+>/g, "").trim();
    if (!t || t.length > 140) return false;
    return /^All\s+[A-Za-z][A-Za-z0-9\s&-]{0,40}\s+publications\s+are\s+available\s+at\b/i.test(t);
  }

  const CIRCLED_OPTION_WORDS_RE =
    /^[①-⑳]\s*(?:是|否|男|女|同意|不同意|有|无|非常同意|基本同意|比较同意|不太同意|很不同意|不了解|不知道|其他|以上都是|以上都不是)(?:\s|$)/;

  function isCircledFootnoteLine(raw, options = {}) {
    const t = String(raw || "")
      .replace(/^>\s*/, "")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (!t) return false;
    // Exclude questionnaire choice lists (e.g. "① 是 ② 否", or >=2 non-adjacent circled options with no sentence-ending punctuation)
    if (CIRCLED_OPTION_WORDS_RE.test(t)) return false;
    if (!/[。；！？\n]/.test(t) && /(?<=^|[①-⑳])\s*[^①-⑳]+/.test(t) && (t.match(/(?:^|[^①-⑳])[①-⑳]/g) || []).length >= 2) {
      return false;
    }
    if (/^[①-⑳]\s*[^。\n；！？]{1,32}\s+[②-⑳]\s*[^。\n；！？]{1,32}(?:\s|$)/.test(t)) return false;
    if (/^[①-⑳]\s*\S/.test(t)) return true;
    // Over-20 circled-digit OCR splits (e.g. "②1 Don Tapscott...", "④6 ...", "⑪⑭参见...") only in notes/continuous footnote context
    if (options.inNotesSection || options.inFootnoteRun) {
      if (/^[①-⑳]{1,2}\d{0,2}\s*\S/.test(t)) return true;
    }
    return false;
  }

  function isFootnoteQuoteLine(raw) {
    const t = String(raw || "").replace(/^>\s*/, "").trim();
    if (!t) return false;
    if (isCircledFootnoteLine(t)) return true;
    // Star/dagger footnote (e.g. "\* 本文系...", "\* I would like to thank...")
    if (/^(?:\\?\*|∗|†|‡)\s*[A-Z\u3400-\u9fff]/.test(t)) return true;
    // Numbered English footnote (e.g. "1 Liu Binyan...", "92 David Ost...") — exclude years >= 251
    const nm = t.match(/^(\d{1,3})\s+[A-Z]/);
    if (nm) {
      const n = parseInt(nm[1], 10);
      if (n >= 1 && n <= 250) return true;
    }
    return false;
  }

  function isBioOrMetaLine(raw) {
    const t = String(raw || "").replace(/<[^>]+>/g, "").trim();
    if (!t) return false;
    return /^(?:DOI\s*[:：]\s*10\.\d{4,}\/|数据来源\s*[:：]|资料来源\s*[:：]|【?责任编辑[:：]|作者简介[:：]|[\u3400-\u9fff]{2,4}\s*[（(](?:通讯作者|通信作者)[)）][，,]|[\u3400-\u9fff]{2,4}[，,][\u3400-\u9fff]{2,}(?:大学|学院|研究院|研究所).*(?:电子邮箱|E-?mail|教授|副教授|研究员|博士|硕士|研究生))/.test(t);
  }

  function isReferenceSubheading(raw) {
    return REF_SUBHEADING_RE.test(normalizeHeadingText(raw));
  }

  function isReferenceStopMarker(raw) {
    const t = String(raw || "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/<[^>]+>/g, "")
      .replace(/^[\s（(【\[〔「『]+/, "")
      .trim();
    if (!t) return false;
    if (REF_TAIL_STOP_RE.test(t)) return true;
    if (/^(?:The\s+)?(?:table|figure)\s+(?:presents|shows|reports|summarizes|plots|displays|contains|provides)\b/i.test(t)) {
      return true;
    }
    if (/^(?:Notes?\s+to\s+(?:Table|Figure)|Table\s+Notes?)\b/i.test(t)) {
      return true;
    }
    if (/^Publisher['’]s\s+note\s+Springer\s+Nature\b/i.test(t)) return true;
    // Journal table-of-contents lines with dot leaders and trailing page number
    if (/(?:…\s*){3,}|\.{6,}/.test(t) && /\(\s*\d{1,4}\s*\)\s*$/.test(t)) return true;
    return false;
  }

  function matchInlineRefStart(line) {
    const clean = String(line || "").replace(/<[^>]+>/g, "").replace(/^\*\*|\*\*$/g, "").trim();
    if (!clean) return null;
    // Case 1: ALL-CAPS "REFERENCES Abraham, M., ..." glued onto the first entry
    const en = clean.match(/^(REFERENCES|BIBLIOGRAPHY|WORKS\s+CITED|LITERATURE\s+CITED)\s+([A-Z][A-Za-zÀ-ÿ'`-]+(?:,\s+[A-Z]|\s+[A-Z]\.|\s+&\s+).*)$/);
    if (en) return en[2].trim();
    // Case 2: "参考文献：..." or "参 考 文 献: ..." glued onto the first entry
    const zh = clean.match(/^(?:主\s*要\s*)?参\s*考\s*文\s*献\s*[:：]\s*(.{6,})$/);
    if (zh) return zh[1].trim();
    return null;
  }

  const LATEX_COMBINING = {
    "`": "\u0300",
    "'": "\u0301",
    "^": "\u0302",
    '"': "\u0308",
    "~": "\u0303",
  };

  const EN_FF_LIGATURE_RE =
    /\b(?:efects?|efectiv\w*|diferen(?:t|tly|ce|ces|tial|tiate|tiated)|dificult(?:y|ies)?|ofic(?:e|es|ial|ials|ially|er|ers)|eforts?|eficienc(?:y|ies)|eficient(?:ly)?|afect(?:s|ed|ing)?|sufer(?:s|ed|ing|ings)?|ofers?|ofered|ofering|coeficients?|afiliat(?:e|ed|es|ion|ions)|suficient(?:ly)?|insuficient(?:ly)?|difus(?:e|ion|ed)|bufers?)\b/gi;

  const EN_FF_REPLACE_MAP = {
    efect: "effect",
    efects: "effects",
    efective: "effective",
    efectively: "effectively",
    efectiveness: "effectiveness",
    diferent: "different",
    diferently: "differently",
    diference: "difference",
    diferences: "differences",
    diferential: "differential",
    diferentiate: "differentiate",
    diferentiated: "differentiated",
    dificult: "difficult",
    dificulty: "difficulty",
    dificulties: "difficulties",
    ofice: "office",
    ofices: "offices",
    oficial: "official",
    oficials: "officials",
    oficially: "officially",
    oficer: "officer",
    oficers: "officers",
    efort: "effort",
    eforts: "efforts",
    eficiency: "efficiency",
    eficiencies: "efficiencies",
    eficient: "efficient",
    eficiently: "efficiently",
    afect: "affect",
    afects: "affects",
    afected: "affected",
    afecting: "affecting",
    sufer: "suffer",
    sufered: "suffered",
    sufering: "suffering",
    suferings: "sufferings",
    ofer: "offer",
    ofers: "offers",
    ofered: "offered",
    ofering: "offering",
    coeficient: "coefficient",
    coeficients: "coefficients",
    afiliate: "affiliate",
    afiliated: "affiliated",
    afiliates: "affiliates",
    afiliation: "affiliation",
    afiliations: "affiliations",
    suficient: "sufficient",
    suficiently: "sufficiently",
    insuficient: "insufficient",
    insuficiently: "insufficiently",
    difuse: "diffuse",
    difusion: "diffusion",
    difused: "diffused",
    bufer: "buffer",
    bufers: "buffers",
  };

  function matchCase(orig, replacement) {
    if (orig === orig.toUpperCase() && orig.length > 1) return replacement.toUpperCase();
    if (orig[0] === orig[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1);
    return replacement;
  }

  const TEXT_RULES = [
    {
      id: "R001_strip_publisher_sup_margin",
      addedIn: "0.3.33",
      category: "watermark",
      title: "剥离连续 <sup> 包裹的出版商边栏/SGML/DOI 水印",
      apply(s) {
        return s.replace(PUBLISHER_SUP_CLUSTER_RE, (cluster) => {
          const plain = cluster.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          return PUBLISHER_SUP_HINT_RE.test(plain) ? " " : cluster;
        });
      },
    },
    {
      id: "R002_strip_control_chars",
      addedIn: "0.3.21",
      category: "encoding",
      title: "清除老式字体映射损坏产生的控制字符（如 \\x02 / \\x07 / \\x82）",
      apply(s) {
        return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "");
      },
    },
    {
      id: "R003_unwrap_bogus_sub_sup_punct",
      addedIn: "0.3.21",
      category: "markup",
      title: "拆解误裹纯标点/引号/圈码的 <sub>/<sup> 伪标签",
      apply(s) {
        return s
          .replace(/<sub>\s*([：:，,。.;；、（）()—–\-+×=！？?!“”‘’"'①②③④⑤⑥⑦⑧⑨⑩*＊∗\uf02a†‡])\s*<\/sub>/gi, (_, ch) =>
            ch === "\uf02a" ? "*" : ch,
          )
          .replace(/<sup>\s*([：:，,。.;；、（）()—–\-+×=！？?!“”‘’"'①②③④⑤⑥⑦⑧⑨⑩*＊∗\uf02a†‡])\s*<\/sup>/gi, (_, ch) =>
            ch === "\uf02a" ? "*" : ch,
          );
      },
    },
    {
      id: "R004_simplify_latex_circled_fn",
      addedIn: "0.3.21",
      category: "markup",
      title: "将 LaTeX 圈码脚注 $^{①}$ 还原为 ①",
      apply(s) {
        return s.replace(/\$\^\{([①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳*＊]+)\}\$/g, "$1");
      },
    },
    {
      id: "R005_normalize_latex_diacritics",
      addedIn: "0.3.28",
      category: "latex",
      title: "还原前缀与 MinerU 后缀 LaTeX 重音符（如 vis-a\\`-vis → vis-à-vis、\\'e → é）",
      apply(s) {
        if (!s.includes("\\")) return s;
        return s
          .replace(/\\([`'^"~])\{([a-zA-Z])\}/g, (_, acc, ch) => (ch + LATEX_COMBINING[acc]).normalize("NFC"))
          .replace(/\\c\{([cCsStT])\}/g, (_, ch) => (ch + "\u0327").normalize("NFC"))
          .replace(/\\([`'^"~])([a-zA-Z])/g, (_, acc, ch) => (ch + LATEX_COMBINING[acc]).normalize("NFC"))
          .replace(/([a-zA-Z])\\([`'^"~])(?![a-zA-Z])/g, (_, ch, acc) => (ch + LATEX_COMBINING[acc]).normalize("NFC"));
      },
    },
    {
      id: "R006_unescape_non_emphasis_md",
      addedIn: "0.3.23",
      category: "escape",
      title: "去除 \\% / \\$ / \\& / \\# / \\_ 多余反斜杠（\\* 留给渲染层安全还原避免误斜体）",
      apply(s) {
        return s.replace(/\\([%$&#_])/g, "$1");
      },
    },
    {
      id: "R007_normalize_fullwidth_alnum",
      addedIn: "0.3.21",
      category: "encoding",
      title: "将全角数字/字母归一化为半角（如 ２００９ → 2009、ＪＳＮＥＴ → JSNET）",
      apply(s) {
        return s.replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (ch) =>
          String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
        );
      },
    },
    {
      id: "R008_unwrap_prose_sub_sup_runs",
      addedIn: "0.3.35",
      category: "markup",
      title: "拆解倾斜/基线抖动 PDF 产生的连续正文 <sub>/<sup> 伪标签（如 <sub>Prev</sub>i<sub>ous</sub> → Previous）",
      apply(s) {
        // Trigger only on prose strings with >=3 alphabetic <sub>/<sup> tags and no math formula markers
        if (s.includes("$") || /\\(?:frac|sum|int|alpha|beta|sigma|theta)/.test(s)) return s;
        const alphaTags = s.match(/<su[bp]>[A-Za-z][A-Za-z\s:,'-]*<\/su[bp]>/gi) || [];
        if (alphaTags.length < 3) return s;
        return s.replace(/<\/?su[bp]>/gi, "");
      },
    },
    {
      id: "R009_unwrap_word_sub_sup",
      addedIn: "0.3.43",
      category: "markup",
      title: "拆解误裹完整英文单词（≥4 字母）或词内断字（如 P<sub>ress</sub>）的 <sub>/<sup> 伪标签",
      apply(s) {
        if (s.includes("$") || /\\(?:frac|sum|int|alpha|beta|sigma|theta)/.test(s)) return s;
        return s
          .replace(/(^|[\s(（])<su[bp]>([A-Za-z]{4,}[.,:;!?]?)<\/su[bp]>/gi, "$1$2")
          .replace(/([A-Za-z])<su[bp]>([a-z]{3,}[.,:;!?]?)<\/su[bp]>/gi, "$1$2");
      },
    },
    {
      id: "R010_normalize_nbsp_and_pua",
      addedIn: "0.99.0",
      category: "encoding",
      title: "归一化不换行空格（\\u00a0）与常见私有区符号（\\uf02a / \\uf0b7 / \\uf02d）",
      apply(s) {
        return s
          .replace(/\u00a0/g, " ")
          .replace(/\uf02a/g, "*")
          .replace(/\uf0b7/g, "•")
          .replace(/\uf02d/g, "-");
      },
    },
    {
      id: "R011_decode_stray_html_entities",
      addedIn: "0.99.0",
      category: "markup",
      title: "还原正文中残留的 HTML 实体（&quot; / &apos; / &#39; / &nbsp;）",
      apply(s) {
        if (/<table[\s>]/i.test(s)) return s;
        return s
          .replace(/&quot;/gi, '"')
          .replace(/&apos;|&#39;/gi, "'")
          .replace(/&nbsp;/gi, " ");
      },
    },
    {
      id: "R012_clean_cjk_punct_spacing",
      addedIn: "0.99.0",
      category: "spacing",
      title: "清理括号内多余空格、中文标点前空格、英文缩写后全角句逗号及中文冒号空格",
      apply(s) {
        if (s.includes("$$") || s.includes("```")) return s;
        return s
          .replace(/\(\s+([^\s)])/g, "($1")
          .replace(/([^\s(])\s+\)/g, "$1)")
          .replace(/([^\s])\s+([，。；：、！？])/g, "$1$2")
          .replace(/([A-Za-z])[．。]\s*[，,]/g, "$1., ")
          .replace(/([\u3400-\u9fff]):\s+([\u3400-\u9fff])/g, "$1：$2");
      },
    },
    {
      id: "R013_fix_en_ff_ligature_drops",
      addedIn: "0.99.0",
      category: "encoding",
      title: "修复英文 PDF 常见的 ff 连字丢失（如 efects → effects、diferent → different）",
      apply(s) {
        return s.replace(EN_FF_LIGATURE_RE, (m) => {
          const rep = EN_FF_REPLACE_MAP[m.toLowerCase()];
          return rep ? matchCase(m, rep) : m;
        });
      },
    },
    {
      id: "R014_unescape_tilde",
      addedIn: "0.99.0",
      category: "escape",
      title: "还原 MinerU 误转义的波浪号（如 \\~157,000 → ~157,000、20%\\~30% → 20%~30%）",
      apply(s) {
        if (!s.includes("\\~") || s.includes("$$")) return s;
        return s.replace(/\\~/g, "~");
      },
    },
    {
      id: "R015_unwrap_latex_percent",
      addedIn: "0.99.0",
      category: "latex",
      title: "还原被 LaTeX 数学模式误裹的百分比（如 $14%$ / $10\\%$ → 14% / 10%）",
      apply(s) {
        if (!s.includes("$") || !s.includes("%") || s.includes("$$")) return s;
        return s.replace(/(?<!\$)\$\s*(\d+(?:\.\d+)?)\s*\\?%\s*\$(?!\$)/g, "$1%");
      },
    },
    {
      id: "R016_unescape_md_hyphen_bullet",
      addedIn: "0.99.0",
      category: "escape",
      title: "还原行首被误转义的列表短横线（如 \\- Item → - Item）",
      apply(s) {
        if (!s.includes("\\-")) return s;
        return s.replace(/(^|\n)([ \t]*)\\-[ \t]+/g, "$1$2- ");
      },
    },
    {
      id: "R017_unwrap_bogus_sub_splits",
      addedIn: "0.99.1",
      category: "markup",
      title: "剥离脏 <sub> 标点与词中切分（如 <sub>．</sub>、Euro<sub>p</sub>ean、Democrac<sub>y</sub>），保留化学式与数学下标",
      apply(s) {
        if (!/<sub[\s>]/i.test(s)) return s;
        // Always safe to unwrap fullwidth/ASCII punctuation inside <sub>
        let out = s.replace(
          /<sub>\s*([．＝：:，,。.;；、（）()—–\-+×=！？?!“”‘’"'①-⑳*＊∗\uf02a†‡])\s*<\/sub>/gi,
          "$1",
        );
        // Guard math formulas from word-split unwrapping
        if (out.includes("$") || /\\(?:frac|sum|int|alpha|beta|sigma|theta)/.test(out)) {
          return out;
        }
        // Word-internal Latin split: Euro<sub>p</sub>ean, a<sub>J</sub>ob, Exa<sub>gg</sub>erated
        out = out.replace(/([A-Za-z])<sub>([A-Za-z]{1,3})<\/sub>([A-Za-z])/g, "$1$2$3");
        // Word-trailing short lowercase split after >=3 letters: Democrac<sub>y</sub> (keeps v<sub>l</sub>, x<sub>i</sub>, CO<sub>2</sub>)
        out = out.replace(/([A-Za-z]{3,})<sub>([a-z]{1,2})<\/sub>(?=[\s,.;:!?)）\]”’，。；：！？．]|$)/g, "$1$2");
        // Word-leading split before >=2 letters: （<sub>J</sub>SNET）, <sub>p</sub>ress
        out = out.replace(/(^|[\s(（\[“‘])<sub>([A-Za-z]{1,3})<\/sub>([A-Za-z]{2,})/g, "$1$2$3");
        // Citation page marker: <sub>pp</sub>
        out = out.replace(/<sub>(pp?\.?)<\/sub>(?=[\s\d.,;:)，。；：．]|$)/gi, "$1");
        return out;
      },
    },
    {
      id: "R018_unescape_star_outside_math",
      addedIn: "0.99.1",
      category: "escape",
      title: "清理非数学语境下的多余 \\* 转义（避开 LaTeX $$...$$ / $...$ 及 \\\\ 换行）",
      apply(s) {
        if (!s.includes("\\*")) return s;
        const parts = s.split(/(\$\$[\s\S]*?\$\$|(?<!\$)\$(?!\$)[^$\n]+?(?<!\$)\$(?!\$))/g);
        for (let i = 0; i < parts.length; i += 2) {
          parts[i] = parts[i].replace(/(?<!\\)\\\*/g, "*");
        }
        return parts.join("");
      },
    },
    {
      id: "R019_normalize_extra_pua",
      addedIn: "0.99.1",
      category: "encoding",
      title: "归一化额外私有区符号（\\uf6d9 → ©、\\uf075 → •）",
      apply(s) {
        return s.replace(/\uf6d9/g, "©").replace(/\uf075/g, "•");
      },
    },
    {
      id: "R020_cjk_open_quote_and_broken_it_math",
      addedIn: "0.99.1",
      category: "spacing",
      title: "清理中文字符与中文开引号之间的异常空格，并修复破损公式 $i \\ t$ → $it$",
      apply(s) {
        if (s.includes("```")) return s;
        let out = s.replace(/\$i\s*\\\s*t\$/g, "$it$");
        if (!out.includes("$$")) {
          out = out.replace(/([\u3400-\u9fff])[ \t]+(“)/g, "$1$2");
        }
        return out;
      },
    },
    {
      id: "R021_strip_trailing_cnki_watermark",
      addedIn: "0.99.1",
      category: "watermark",
      title: "剥离正文末尾粘连的 CNKI 水印后缀（保留真实正文；纯水印行交由整块过滤删除）",
      apply(s) {
        if (!/cnki\.net/i.test(s)) return s;
        const stripped = s.replace(/\s*中国知网\s*https?:\/\/(?:www\.)?cnki\.net[^\n]*$/i, "");
        if (stripped !== s && stripped.trim().length >= 8) {
          return stripped.trimEnd();
        }
        return s;
      },
    },
  ];

  const CORRUPTION_DETECTORS = [
    {
      id: "D001_publisher_sgm_sup",
      title: "检测到 .sgm 或连续 6 个以上 <sup> 边栏水印垃圾",
      test(body) {
        return /\.sgm\b/i.test(body) || /(?:<sup>[^<]{0,60}<\/sup>\s*){6,}/i.test(body);
      },
    },
    {
      id: "D002_control_chars",
      title: "检测到 >=2 个 PDF 底层字体损坏控制字符",
      test(body) {
        return (body.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g) || []).length >= 2;
      },
    },
    {
      id: "D003_bogus_sub_sup_punct",
      title: "检测到 >=8 处 <sub>/<sup> 误裹标点、引号或星号",
      test(body) {
        return (body.match(/<su[bp]>\s*[：:，,。.;；“”‘’"'！？?!\uf02a]\s*<\/su[bp]>/gi) || []).length >= 8;
      },
    },
    {
      id: "D004_missing_year_digits",
      title: "检测到中文年份数字被吞（如「中国 年五城市」「理解 年代以前」）",
      test(body) {
        return /(?:中国|本文|天津|北京|上海|对|于|自|从|在|用|到|理解)\s+年(?:代|五|前|后|以来|中|的|就业|调查)/.test(body);
      },
    },
    {
      id: "D005_cjk_punct_collapse",
      title: "检测到中文正文标点密度异常崩塌（<1.5%）",
      test(body) {
        const cjk = (body.match(/[\u3400-\u9fff]/g) || []).length;
        if (cjk < 1200) return false;
        const cnPunct = (body.match(/[，。；：、]/g) || []).length;
        return cnPunct / cjk < 0.015;
      },
    },
    {
      id: "D006_prose_sub_sup_runs",
      title: "检测到连续正文英文字母被 <sub>/<sup> 伪标签拆分",
      test(body) {
        return /(?:<su[bp]>[A-Za-z]{2,}<\/su[bp]>[^<]{0,6}){3,}/i.test(body);
      },
    },
    {
      id: "D007_cjk_interchar_space_spike",
      title: "检测到中文正文异常字间空格激增（疑为顿号/句号/分号被字体层吞掉）",
      test(body) {
        const cjk = (body.match(/[\u3400-\u9fff]/g) || []).length;
        if (cjk < 800) return false;
        const cjkSp = (body.match(/[\u3400-\u9fff][ \t]+[\u3400-\u9fff]/g) || []).length;
        return cjkSp >= 30 && cjkSp / cjk >= 0.006;
      },
    },
    {
      id: "D008_cjk_period_collapse",
      title: "检测到中文句号密度异常崩塌（即使逗号尚存，句号/逗号比或句号密度过低）",
      test(body) {
        const cjk = (body.match(/[\u3400-\u9fff]/g) || []).length;
        if (cjk < 1200) return false;
        const periods = (body.match(/。/g) || []).length;
        const commas = (body.match(/，/g) || []).length;
        return periods / cjk < 0.008 || (commas >= 80 && periods / commas < 0.14);
      },
    },
    {
      id: "D009_en_ff_ligature_drop",
      title: "检测到 >=5 处英文 ff 连字丢失（建议开启 OCR 重解析）",
      test(body) {
        return (body.match(EN_FF_LIGATURE_RE) || []).length >= 5;
      },
    },
  ];

  function applyTextRules(input) {
    let s = String(input ?? "");
    if (!s) return s;
    for (const rule of TEXT_RULES) {
      s = rule.apply(s);
    }
    return s;
  }

  function detectCorruption(body) {
    const src = String(body || "");
    if (!src) return { corrupted: false, hitIds: [] };
    const hitIds = [];
    for (const det of CORRUPTION_DETECTORS) {
      if (det.test(src)) hitIds.push(det.id);
    }
    return { corrupted: hitIds.length > 0, hitIds };
  }

  function getRuleCatalog() {
    return {
      textRules: TEXT_RULES.map(({ id, addedIn, category, title }) => ({ id, addedIn, category, title })),
      corruptionDetectors: CORRUPTION_DETECTORS.map(({ id, title }) => ({ id, title })),
    };
  }

  const exported = {
    TEXT_RULES,
    CORRUPTION_DETECTORS,
    WATERMARK_PATTERNS: {
      cnkiCopyright: CNKI_WATERMARK_RE,
      publisherDownload: PUBLISHER_DOWNLOAD_WATERMARK_RE,
      cnkiPageJump: CNKI_PAGE_JUMP_RE,
      publisherSupCluster: PUBLISHER_SUP_CLUSTER_RE,
      publisherSupHint: PUBLISHER_SUP_HINT_RE,
    },
    applyTextRules,
    detectCorruption,
    isNoiseFurnitureLine,
    normalizeHeadingText,
    isReferenceHeading,
    isNotesHeading,
    isReferenceSubheading,
    isReferenceBoilerplateSubheading,
    isReferenceStopMarker,
    isCircledFootnoteLine,
    isFootnoteQuoteLine,
    isBioOrMetaLine,
    matchInlineRefStart,
    getRuleCatalog,
  };

  global.AgentZoteroRepairRules = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof _globalThis !== "undefined" ? _globalThis : globalThis);
