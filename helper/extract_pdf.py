#!/usr/bin/env python3
"""
Agent-Zotero — Local PDF to Structured Markdown / Blocks Extractor.

Uses PyMuPDF (fitz) to convert academic PDFs (including two-column layouts)
into structured blocks with page anchors, heading hierarchy, hyphenation repair,
running header/footer removal, Markdown pipe tables, and optional figure export.

Usage:
  python3 extract_pdf.py --pdf /path/to/paper.pdf [--out /path/to/doc.json]
                         [--max-pages 0] [--extract-images] [--image-dir DIR]
"""

import argparse
import collections
import json
import os
import re
import sys
from typing import Any, Dict, List, Optional, Tuple


CJK_RE = re.compile(r"[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]")
LIST_RE = re.compile(r"^(?:[-*•▪◦‣–]\s+|\d{1,2}[.)、]\s+|[（(]\d{1,2}[)）]\s+)")
HEADING_NUM_RE = re.compile(
    r"^(?:"
    r"abstract|summary|introduction|background|literature\s+review|theory|theoretical\s+framework|"
    r"data\s+and\s+methods?|methodology|methods?|research\s+design|empirical\s+strategy|"
    r"results?|findings?|discussion|robustness(?:\s+checks?)?|conclusion[s]?|limitations?|"
    r"references|bibliography|acknowledg(?:e)?ments?|appendix(?:\s+[a-z0-9]+)?|"
    r"\d+(?:\.\d+){0,2}\.?\s+[A-Z\u4e00-\u9fff]|"
    r"[IVX]+\.\s+[A-Z]|"
    r"[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|第[一二三四五六七八九十\d]+[章节部分]"
    r")",
    re.IGNORECASE,
)


def normalize_margin_line(text: str) -> str:
    s = re.sub(r"\s+", " ", text).strip().lower()
    s = re.sub(r"\b\d+\b", "#", s)
    return s


def is_cjk_char(ch: str) -> bool:
    return bool(ch) and bool(CJK_RE.match(ch))


def join_lines(lines: List[str]) -> str:
    out = ""
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if not out:
            out = line
            continue
        # Fix hyphenated word breaks across lines (Latin words)
        if (
            out.endswith("-")
            and len(out) >= 2
            and out[-2].isalpha()
            and line[0].islower()
            and not out.endswith("--")
        ):
            out = out[:-1] + line
        elif is_cjk_char(out[-1]) and is_cjk_char(line[0]):
            out += line
        elif is_cjk_char(out[-1]) or is_cjk_char(line[0]):
            # Avoid injecting extraneous spaces around CJK punctuation
            if out[-1] in "，。；：、！？）】》”’" or line[0] in "，。；：、！？（【《“‘":
                out += line
            else:
                out += " " + line
        else:
            out += " " + line
    # Normalize odd ligatures and multiple spaces
    out = (
        out.replace("\ufb01", "fi")
        .replace("\ufb02", "fl")
        .replace("\ufb00", "ff")
        .replace("\ufb03", "ffi")
        .replace("\ufb04", "ffl")
        .replace("\u00a0", " ")
    )
    out = re.sub(r"[ \t]{2,}", " ", out).strip()
    return out


def rect_overlap_ratio(a: Tuple[float, float, float, float], b: Tuple[float, float, float, float]) -> float:
    x0 = max(a[0], b[0])
    y0 = max(a[1], b[1])
    x1 = min(a[2], b[2])
    y1 = min(a[3], b[3])
    if x1 <= x0 or y1 <= y0:
        return 0.0
    inter = (x1 - x0) * (y1 - y0)
    area_a = max(1e-6, (a[2] - a[0]) * (a[3] - a[1]))
    return inter / area_a


def table_to_markdown(rows: List[List[Any]]) -> str:
    cleaned: List[List[str]] = []
    max_cols = 0
    for row in rows:
        if not row:
            continue
        cells = []
        non_empty = 0
        for c in row:
            txt = "" if c is None else str(c)
            txt = re.sub(r"\s+", " ", txt).strip().replace("|", "\\|")
            if txt:
                non_empty += 1
            cells.append(txt)
        if non_empty == 0:
            continue
        max_cols = max(max_cols, len(cells))
        cleaned.append(cells)
    if len(cleaned) < 2 or max_cols < 2:
        return ""
    norm = [r + [""] * (max_cols - len(r)) for r in cleaned]
    header = "| " + " | ".join(norm[0]) + " |"
    sep = "| " + " | ".join(["---"] * max_cols) + " |"
    body = ["| " + " | ".join(r) + " |" for r in norm[1:]]
    return "\n".join([header, sep] + body)


def sort_blocks_reading_order(
    blocks: List[Dict[str, Any]], page_width: float
) -> List[Dict[str, Any]]:
    """
    Detect single-column vs two-column bands on a page and sort blocks in natural
    reading order: full-width spanning blocks break the page into vertical bands;
    within each band, left column precedes right column.
    """
    if len(blocks) <= 2:
        return sorted(blocks, key=lambda b: (b["bbox"][1], b["bbox"][0]))

    mid = page_width / 2.0
    left_count = 0
    right_count = 0
    for b in blocks:
        x0, _, x1, _ = b["bbox"]
        w = x1 - x0
        if w < page_width * 0.48:
            if x1 <= mid + page_width * 0.04:
                left_count += 1
            elif x0 >= mid - page_width * 0.04:
                right_count += 1

    is_two_col = left_count >= 2 and right_count >= 2
    if not is_two_col:
        return sorted(blocks, key=lambda b: (round(b["bbox"][1] / 6.0), b["bbox"][0]))

    # Partition into vertical segments separated by wide spanning blocks
    wide_blocks = []
    narrow_blocks = []
    for b in blocks:
        x0, _, x1, _ = b["bbox"]
        w = x1 - x0
        crosses_mid = x0 < mid - page_width * 0.08 and x1 > mid + page_width * 0.08
        if w >= page_width * 0.56 or (crosses_mid and w >= page_width * 0.42):
            wide_blocks.append(b)
        else:
            narrow_blocks.append(b)

    wide_blocks.sort(key=lambda b: (b["bbox"][1], b["bbox"][0]))

    def order_narrow(group: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        left, right = [], []
        for b in group:
            cx = (b["bbox"][0] + b["bbox"][2]) / 2.0
            if cx <= mid:
                left.append(b)
            else:
                right.append(b)
        left.sort(key=lambda b: (b["bbox"][1], b["bbox"][0]))
        right.sort(key=lambda b: (b["bbox"][1], b["bbox"][0]))
        return left + right

    ordered: List[Dict[str, Any]] = []
    prev_y = -1e9
    for wb in wide_blocks:
        top_y = wb["bbox"][1]
        band = [nb for nb in narrow_blocks if prev_y <= nb["bbox"][1] < top_y]
        ordered.extend(order_narrow(band))
        ordered.append(wb)
        prev_y = wb["bbox"][3] - 4.0
        narrow_blocks = [nb for nb in narrow_blocks if nb not in band]

    ordered.extend(order_narrow(narrow_blocks))
    return ordered


def classify_heading(
    text: str,
    max_font: float,
    avg_font: float,
    is_bold: bool,
    body_font: float,
    page: int,
    block_idx_in_doc: int,
) -> Optional[int]:
    t = text.strip()
    if not t or len(t) > 160:
        return None
    if t.endswith(("。", ".", "；", ";", ",", "，")) and not re.match(r"^(?:Table|Figure|Fig\.)\s+\d", t):
        # Likely a sentence rather than a heading unless clearly huge title on page 1
        if not (page == 1 and avg_font >= body_font * 1.45):
            return None

    ratio = avg_font / max(body_font, 1.0)
    if page == 1 and block_idx_in_doc <= 4 and (ratio >= 1.32 or (max_font >= body_font * 1.38 and len(t) <= 180)):
        return 1
    if ratio >= 1.35:
        return 1 if page == 1 and block_idx_in_doc <= 6 else 2
    if ratio >= 1.15 and len(t) <= 120:
        return 2
    if is_bold and len(t) <= 95 and (ratio >= 1.02 or HEADING_NUM_RE.match(t)):
        return 2 if HEADING_NUM_RE.match(t) and re.match(r"^\d+\.\s|^[一二三四五六七八九十]+、|^[A-Za-z]+$", t) else 3
    if len(t) <= 72 and HEADING_NUM_RE.match(t) and ratio >= 0.98 and not LIST_RE.match(t):
        if re.match(r"^\d+\.\d+\.\d+", t):
            return 3
        if re.match(r"^\d+\.\d+", t):
            return 3
        return 2
    return None


def should_merge_with_prev(prev: Dict[str, Any], cur: Dict[str, Any], body_font: float) -> bool:
    if prev["type"] != "paragraph" or cur["type"] != "paragraph":
        return False
    # Allow cross-page or same-column sentence continuation
    pt = prev["text"].rstrip()
    ct = cur["text"].lstrip()
    if not pt or not ct:
        return False
    if LIST_RE.match(ct):
        return False
    # Strong sentence terminators usually end a paragraph
    if pt.endswith((".", "!", "?", "。", "！", "？", "”", "’", '"', ")")):
        if cur["page"] == prev["page"]:
            return False
        # Cross-page: only merge if next page starts lowercase
        if not ct[0].islower():
            return False
    # If previous line ended without terminator and next starts lowercase or comma/CJK continuation
    if cur["page"] == prev["page"]:
        same_col = abs(prev["x0"] - cur["x0"]) < 36.0
        vertical_close = 0 <= (cur["y0"] - prev["y1"]) <= body_font * 2.2
        if same_col and vertical_close:
            return True
    else:
        if cur["page"] == prev["page"] + 1 and (ct[0].islower() or pt.endswith(("-", ",", "，", "、", ";", "；"))):
            return True
    return False


def extract_pdf(
    pdf_path: str,
    max_pages: int = 0,
    extract_images: bool = False,
    image_dir: Optional[str] = None,
) -> Dict[str, Any]:
    import fitz  # PyMuPDF

    if not os.path.isfile(pdf_path):
        raise FileNotFoundError(f"PDF not found: {pdf_path}")

    doc = fitz.open(pdf_path)
    total_pages = len(doc)
    page_limit = min(total_pages, max_pages) if max_pages and max_pages > 0 else total_pages

    # Pass 1: estimate body font size and detect running headers/footers
    font_weights: Dict[float, int] = collections.Counter()
    margin_counter: Dict[str, int] = collections.Counter()
    page_dicts: List[Dict[str, Any]] = []

    for i in range(page_limit):
        page = doc[i]
        pdict = page.get_text("dict")
        page_dicts.append(pdict)
        ph = page.rect.height
        seen_on_page = set()
        for blk in pdict.get("blocks", []):
            if blk.get("type") != 0:
                continue
            y0, y1 = blk["bbox"][1], blk["bbox"][3]
            texts = []
            for line in blk.get("lines", []):
                ltxt = ""
                for sp in line.get("spans", []):
                    t = sp.get("text", "")
                    if t.strip():
                        size = round(float(sp.get("size", 10.0)), 1)
                        font_weights[size] += len(t.strip())
                    ltxt += t
                if ltxt.strip():
                    texts.append(ltxt)
            joined = join_lines(texts)
            if not joined:
                continue
            if y1 <= ph * 0.085 or y0 >= ph * 0.915:
                norm = normalize_margin_line(joined)
                if 1 <= len(norm) <= 120:
                    seen_on_page.add(norm)
        for norm in seen_on_page:
            margin_counter[norm] += 1

    body_font = font_weights.most_common(1)[0][0] if font_weights else 10.5
    min_repeat = max(3, int(page_limit * 0.30))
    running_margins = {
        k for k, v in margin_counter.items() if page_limit >= 4 and v >= min_repeat
    }

    if extract_images and image_dir:
        os.makedirs(image_dir, exist_ok=True)

    raw_blocks: List[Dict[str, Any]] = []
    has_tables = False
    img_count = 0

    for i in range(page_limit):
        page = doc[i]
        pnum = i + 1
        pw, ph = page.rect.width, page.rect.height
        pdict = page_dicts[i]

        # Extract tables first so we can skip overlapping text blocks
        table_rects: List[Tuple[float, float, float, float]] = []
        page_items: List[Dict[str, Any]] = []
        if hasattr(page, "find_tables"):
            try:
                tabs = page.find_tables()
                for t in getattr(tabs, "tables", []) or []:
                    tb = tuple(t.bbox)
                    rows = t.extract()
                    md_table = table_to_markdown(rows)
                    if md_table:
                        has_tables = True
                        table_rects.append(tb)
                        page_items.append(
                            {
                                "kind": "table",
                                "bbox": tb,
                                "page": pnum,
                                "md": md_table,
                                "text": md_table,
                            }
                        )
            except Exception:
                pass

        # Text blocks
        for blk in pdict.get("blocks", []):
            if blk.get("type") != 0:
                continue
            bbox = tuple(blk["bbox"])
            if any(rect_overlap_ratio(bbox, tr) > 0.55 for tr in table_rects):
                continue

            lines_text = []
            weighted_size = 0.0
            total_chars = 0
            bold_chars = 0
            max_font = 0.0
            for line in blk.get("lines", []):
                ltxt = ""
                for sp in line.get("spans", []):
                    t = sp.get("text", "")
                    ltxt += t
                    stripped = t.strip()
                    if stripped:
                        sz = float(sp.get("size", body_font))
                        flags = int(sp.get("flags", 0))
                        font_name = str(sp.get("font", "")).lower()
                        is_sp_bold = bool(flags & 16) or "bold" in font_name or "heavy" in font_name or "black" in font_name
                        n = len(stripped)
                        weighted_size += sz * n
                        total_chars += n
                        if is_sp_bold:
                            bold_chars += n
                        if sz > max_font:
                            max_font = sz
                if ltxt.strip():
                    lines_text.append(ltxt)

            text = join_lines(lines_text)
            if not text:
                continue

            # Drop standalone page numbers and detected running headers/footers
            if bbox[3] <= ph * 0.085 or bbox[1] >= ph * 0.915:
                norm = normalize_margin_line(text)
                if norm in running_margins or re.fullmatch(r"[\d\s\-–—/]+", text):
                    continue

            avg_font = weighted_size / total_chars if total_chars else body_font
            is_bold = total_chars > 0 and (bold_chars / total_chars) >= 0.72

            page_items.append(
                {
                    "kind": "text",
                    "bbox": bbox,
                    "page": pnum,
                    "text": text,
                    "avg_font": avg_font,
                    "max_font": max_font,
                    "is_bold": is_bold,
                }
            )

        # Optional image export
        if extract_images and image_dir:
            seen_xrefs = set()
            for img_info in page.get_images(full=True):
                xref = img_info[0]
                if xref in seen_xrefs:
                    continue
                seen_xrefs.add(xref)
                try:
                    rects = page.get_image_rects(xref)
                    if not rects:
                        continue
                    r = rects[0]
                    if r.width < 80 or r.height < 60:
                        continue
                    base = doc.extract_image(xref)
                    if not base or not base.get("image"):
                        continue
                    ext = base.get("ext", "png").lower()
                    if ext not in ("png", "jpg", "jpeg", "webp"):
                        ext = "png"
                    img_count += 1
                    fname = f"p{pnum}_fig{img_count}.{ext}"
                    fpath = os.path.join(image_dir, fname)
                    with open(fpath, "wb") as fp:
                        fp.write(base["image"])
                    page_items.append(
                        {
                            "kind": "figure",
                            "bbox": (r.x0, r.y0, r.x1, r.y1),
                            "page": pnum,
                            "imagePath": fpath,
                            "text": f"Figure (p.{pnum})",
                            "md": f"![Figure p.{pnum}](file://{fpath})",
                        }
                    )
                except Exception:
                    continue

        ordered = sort_blocks_reading_order(page_items, pw)
        for it in ordered:
            if it["kind"] == "table":
                raw_blocks.append(
                    {
                        "type": "table",
                        "page": pnum,
                        "text": it["text"],
                        "md": it["md"],
                        "x0": it["bbox"][0],
                        "y0": it["bbox"][1],
                        "y1": it["bbox"][3],
                    }
                )
            elif it["kind"] == "figure":
                raw_blocks.append(
                    {
                        "type": "figure",
                        "page": pnum,
                        "text": it["text"],
                        "md": it["md"],
                        "imagePath": it["imagePath"],
                        "x0": it["bbox"][0],
                        "y0": it["bbox"][1],
                        "y1": it["bbox"][3],
                    }
                )
            else:
                level = classify_heading(
                    it["text"],
                    it["max_font"],
                    it["avg_font"],
                    it["is_bold"],
                    body_font,
                    pnum,
                    len(raw_blocks),
                )
                if level is not None:
                    hashes = "#" * min(3, max(1, level))
                    raw_blocks.append(
                        {
                            "type": "heading",
                            "level": min(3, max(1, level)),
                            "page": pnum,
                            "text": it["text"],
                            "md": f"{hashes} {it['text']}",
                            "x0": it["bbox"][0],
                            "y0": it["bbox"][1],
                            "y1": it["bbox"][3],
                        }
                    )
                elif LIST_RE.match(it["text"]):
                    raw_blocks.append(
                        {
                            "type": "list",
                            "page": pnum,
                            "text": it["text"],
                            "md": re.sub(r"^[•▪◦‣–]\s+", "- ", it["text"]),
                            "x0": it["bbox"][0],
                            "y0": it["bbox"][1],
                            "y1": it["bbox"][3],
                        }
                    )
                else:
                    raw_blocks.append(
                        {
                            "type": "paragraph",
                            "page": pnum,
                            "text": it["text"],
                            "md": it["text"],
                            "x0": it["bbox"][0],
                            "y0": it["bbox"][1],
                            "y1": it["bbox"][3],
                        }
                    )

    doc.close()

    # Pass 2: merge split paragraphs & assign section labels + stable IDs
    merged: List[Dict[str, Any]] = []
    current_section = ""
    for b in raw_blocks:
        if merged and should_merge_with_prev(merged[-1], b, body_font):
            prev = merged[-1]
            prev["text"] = join_lines([prev["text"], b["text"]])
            prev["md"] = prev["text"]
            prev["y1"] = b["y1"]
            continue
        if b["type"] == "heading":
            current_section = b["text"]
        entry: Dict[str, Any] = {
            "id": f"b{len(merged) + 1:04d}",
            "page": b["page"],
            "type": b["type"],
            "text": b["text"],
            "md": b["md"],
            "section": current_section,
        }
        if "level" in b:
            entry["level"] = b["level"]
        if "imagePath" in b:
            entry["imagePath"] = b["imagePath"]
        # Store coordinates briefly only during merging
        entry["_x0"] = b["x0"]
        entry["_y0"] = b["y0"]
        entry["_y1"] = b["y1"]
        entry["x0"] = b["x0"]
        entry["y0"] = b["y0"]
        entry["y1"] = b["y1"]
        merged.append(entry)

    # Strip internal layout helper keys before serialization
    clean_blocks: List[Dict[str, Any]] = []
    for m in merged:
        cb: Dict[str, Any] = {
            "id": m["id"],
            "page": m["page"],
            "type": m["type"],
            "text": m["text"],
            "md": m["md"],
        }
        if m.get("section"):
            cb["section"] = m["section"]
        if "level" in m:
            cb["level"] = m["level"]
        if "imagePath" in m:
            cb["imagePath"] = m["imagePath"]
        clean_blocks.append(cb)

    title_guess = ""
    for cb in clean_blocks[:8]:
        if cb["type"] == "heading" and cb.get("level") == 1:
            title_guess = cb["text"]
            break

    md_parts = []
    for cb in clean_blocks:
        md_parts.append(f"<!-- p.{cb['page']} -->\n{cb['md']}")

    return {
        "engine": "pymupdf",
        "pages": page_limit,
        "totalPages": total_pages,
        "bodyFont": round(body_font, 2),
        "hasTables": has_tables,
        "figureCount": img_count,
        "titleGuess": title_guess,
        "blocks": clean_blocks,
        "markdown": "\n\n".join(md_parts),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract structured Markdown blocks from PDF")
    parser.add_argument("--pdf", required=True, help="Path to PDF file")
    parser.add_argument("--out", default="", help="Optional output JSON file")
    parser.add_argument("--max-pages", type=int, default=0, help="Max pages to parse (0=all)")
    parser.add_argument("--extract-images", action="store_true", help="Export embedded figures")
    parser.add_argument("--image-dir", default="", help="Directory for extracted images")
    args = parser.parse_args()

    result = extract_pdf(
        pdf_path=args.pdf,
        max_pages=args.max_pages,
        extract_images=args.extract_images,
        image_dir=args.image_dir or None,
    )
    payload = json.dumps(result, ensure_ascii=False)
    if args.out:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as fp:
            fp.write(payload)
    else:
        sys.stdout.write(payload)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
