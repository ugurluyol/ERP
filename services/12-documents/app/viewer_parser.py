from __future__ import annotations

import csv
import io
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

TEXT_EXTENSIONS = {
    ".txt",
    ".md",
    ".markdown",
    ".json",
    ".xml",
    ".log",
    ".yaml",
    ".yml",
    ".ini",
    ".env",
    ".sql",
    ".html",
    ".htm",
    ".css",
    ".js",
    ".ts",
    ".py",
}


def _extract_docx(file_path: Path) -> dict[str, Any]:
    paragraphs: list[str] = []
    tables: list[list[list[str]]] = []
    try:
        with zipfile.ZipFile(file_path, "r") as zf:
            xml_bytes = zf.read("word/document.xml")
        root = ET.fromstring(xml_bytes)
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        body = root.find("w:body", ns)
        if body is not None:
            for child in body:
                tag = child.tag.rsplit("}", 1)[-1]
                if tag == "p":
                    texts = [t.text or "" for t in child.findall(".//w:t", ns)]
                    line = "".join(texts).strip()
                    if line:
                        paragraphs.append(line)
                elif tag == "tbl":
                    tbl_rows: list[list[str]] = []
                    for tr in child.findall("w:tr", ns):
                        row_cells: list[str] = []
                        for tc in tr.findall("w:tc", ns):
                            ct = "".join(t.text or "" for t in tc.findall(".//w:t", ns)).strip()
                            row_cells.append(ct)
                        if any(row_cells):
                            tbl_rows.append(row_cells)
                    if tbl_rows:
                        tables.append(tbl_rows)
    except Exception as exc:
        return {"mode": "binary", "editable": False, "error": f"DOCX oxunmadı: {str(exc)[:140]}"}
    return {
        "mode": "docx",
        "editable": False,
        "paragraphs": paragraphs[:500],
        "tables": tables[:20],
    }


def _extract_xlsx(file_path: Path) -> dict[str, Any]:
    sheets: list[dict[str, Any]] = []
    try:
        with zipfile.ZipFile(file_path, "r") as zf:
            shared_strings: list[str] = []
            if "xl/sharedStrings.xml" in zf.namelist():
                ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                for si in ss_root.iter():
                    if si.tag.endswith("}si") or si.tag == "si":
                        txt = "".join(t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t")
                        shared_strings.append(txt)

            sheet_files = sorted(
                n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
            )
            for idx, sname in enumerate(sheet_files[:5]):
                s_root = ET.fromstring(zf.read(sname))
                rows: list[list[str]] = []
                for row_el in s_root.iter():
                    if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                        continue
                    cur_row: list[str] = []
                    for cell in row_el:
                        if not (cell.tag.endswith("}c") or cell.tag == "c"):
                            continue
                        ctype = cell.attrib.get("t", "")
                        val_text = ""
                        for sub in cell:
                            stag = sub.tag.rsplit("}", 1)[-1]
                            if stag == "v" and sub.text is not None:
                                if ctype == "s":
                                    try:
                                        val_text = shared_strings[int(sub.text)]
                                    except Exception:
                                        val_text = sub.text
                                else:
                                    val_text = sub.text
                            elif stag == "is":
                                val_text = "".join(
                                    t.text or "" for t in sub.iter() if t.tag.endswith("}t") or t.tag == "t"
                                )
                        cur_row.append(val_text)
                    if any(v.strip() for v in cur_row):
                        rows.append(cur_row[:40])
                    if len(rows) >= 200:
                        break
                sheets.append({"name": f"Vərəq {idx + 1}", "rows": rows})
    except Exception as exc:
        return {"mode": "binary", "editable": False, "error": f"XLSX oxunmadı: {str(exc)[:140]}"}
    return {"mode": "xlsx", "editable": False, "sheets": sheets}


def render_document_preview_payload(
    *,
    file_path: Path,
    filename: str,
    content_type: str,
    preview_url: str,
) -> dict[str, Any]:
    """Builds a structured in-browser viewer payload so users never need to download to read or edit."""
    ext = Path(filename or "").suffix.lower()
    ct = (content_type or "").lower()

    if ct == "application/pdf" or ext == ".pdf":
        return {"mode": "pdf", "editable": False, "preview_url": preview_url}
    if ct.startswith("image/") or ext in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".bmp"):
        return {"mode": "image", "editable": False, "preview_url": preview_url}
    if ct.startswith("audio/") or ext in (".ogg", ".mp3", ".wav", ".m4a", ".aac"):
        return {"mode": "audio", "editable": False, "preview_url": preview_url}
    if ct.startswith("video/") or ext in (".mp4", ".webm", ".mov"):
        return {"mode": "video", "editable": False, "preview_url": preview_url}

    if ext == ".csv" or ct == "text/csv":
        raw = file_path.read_bytes()[:1_000_000]
        text = raw.decode("utf-8", errors="replace")
        rows: list[list[str]] = []
        try:
            reader = csv.reader(io.StringIO(text))
            for idx, r in enumerate(reader):
                rows.append(r[:40])
                if idx >= 250:
                    break
        except Exception:
            rows = []
        return {
            "mode": "csv",
            "editable": True,
            "text": text,
            "headers": rows[0] if rows else [],
            "rows": rows[1:] if len(rows) > 1 else [],
        }

    if ext in TEXT_EXTENSIONS or ct.startswith("text/") or ct in ("application/json", "application/xml"):
        raw = file_path.read_bytes()[:1_000_000]
        text = raw.decode("utf-8", errors="replace")
        return {"mode": "text", "editable": True, "text": text}

    if ext == ".docx" or "wordprocessingml" in ct:
        return _extract_docx(file_path)

    if ext == ".xlsx" or "spreadsheetml" in ct:
        return _extract_xlsx(file_path)

    return {"mode": "binary", "editable": False, "preview_url": preview_url}
