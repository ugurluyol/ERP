from __future__ import annotations

import io
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fpdf import FPDF
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


def _safe_sheet_name(name: str, used: set[str]) -> str:
    clean = "".join(ch for ch in name if ch not in r"[]:*?/\\").strip()[:31] or "Hesabat"
    candidate = clean
    idx = 2
    while candidate in used:
        suffix = f"_{idx}"
        candidate = f"{clean[: 31 - len(suffix)]}{suffix}"
        idx += 1
    used.add(candidate)
    return candidate


# ============================================================================
# 1. MULTI-SHEET BRANDED EXCEL EXPORTER (U YOL Brand Book v1.0)
# ============================================================================
def build_selective_excel(
    report_title: str,
    sections: list[dict[str, Any]],
    generated_by: str = "U YOL ERP · Statistika Servisi",
) -> tuple[bytes, int]:
    """
    Generates a styled multi-sheet Excel workbook containing ONLY the user-selected
    datasets and columns.
    Returns (xlsx_bytes, total_rows_exported).
    """
    wb = Workbook()
    dark_fill = PatternFill(start_color="1E1E1E", end_color="1E1E1E", fill_type="solid")
    lime_fill = PatternFill(start_color="DDF32C", end_color="DDF32C", fill_type="solid")
    zebra_fill = PatternFill(start_color="F6F6FA", end_color="F6F6FA", fill_type="solid")
    white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")

    title_font = Font(name="Calibri", size=13, bold=True, color="FFFFFF")
    subtitle_font = Font(name="Calibri", size=10, bold=True, color="1E1E1E")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    body_font = Font(name="Calibri", size=10, color="222222")

    thin_side = Side(border_style="thin", color="E2E2E8")
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    used_names: set[str] = set()
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    total_rows = 0

    # Summary Cover Sheet
    summary_ws = wb.active
    summary_ws.title = _safe_sheet_name("Mundericat", used_names)
    summary_ws["A1"] = f"U YOL ERP — {report_title}"
    summary_ws["A1"].font = title_font
    summary_ws["A1"].fill = dark_fill
    summary_ws.merge_cells("A1:D1")
    summary_ws.row_dimensions[1].height = 28

    summary_ws["A2"] = f"Hazırlanma tarixi: {now_str}  |  Mənbə: {generated_by}"
    summary_ws["A2"].font = subtitle_font
    summary_ws["A2"].fill = lime_fill
    summary_ws.merge_cells("A2:D2")
    summary_ws.row_dimensions[2].height = 22

    for col_idx, header in enumerate(["№", "Seçilmiş Bölmə / Cədvəl", "Seçilmiş Sütunlar", "Sətir Sayı"], start=1):
        c = summary_ws.cell(row=4, column=col_idx, value=header)
        c.font = header_font
        c.fill = dark_fill
        c.alignment = Alignment(horizontal="left", vertical="center")
        c.border = cell_border
    summary_ws.row_dimensions[4].height = 24

    for idx, sec in enumerate(sections, start=1):
        rows = sec["rows"]
        cols = sec["columns"]
        total_rows += len(rows)

        # Add entry to cover sheet
        r_idx = 4 + idx
        vals = [idx, sec["label"], ", ".join(c["label"] for c in cols), len(rows)]
        for c_i, v in enumerate(vals, start=1):
            cell = summary_ws.cell(row=r_idx, column=c_i, value=v)
            cell.font = body_font
            cell.fill = zebra_fill if idx % 2 == 0 else white_fill
            cell.border = cell_border

        # Create dedicated sheet for this selected dataset
        ws = wb.create_sheet(title=_safe_sheet_name(sec.get("sheet_name") or sec["label"], used_names))
        col_count = max(len(cols), 1)
        last_col_letter = get_column_letter(col_count)

        ws["A1"] = f"U YOL · {sec['label']}"
        ws["A1"].font = title_font
        ws["A1"].fill = dark_fill
        if col_count > 1:
            ws.merge_cells(f"A1:{last_col_letter}1")
        ws.row_dimensions[1].height = 26

        ws["A2"] = f"{report_title}  ·  {len(rows)} qeyd  ·  {now_str}"
        ws["A2"].font = subtitle_font
        ws["A2"].fill = lime_fill
        if col_count > 1:
            ws.merge_cells(f"A2:{last_col_letter}2")
        ws.row_dimensions[2].height = 20

        # Column Headers
        for c_i, col in enumerate(cols, start=1):
            hc = ws.cell(row=4, column=c_i, value=col["label"])
            hc.font = header_font
            hc.fill = dark_fill
            hc.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
            hc.border = cell_border
        ws.row_dimensions[4].height = 24

        # Data Rows
        for r_offset, row_obj in enumerate(rows, start=1):
            row_num = 4 + r_offset
            fill = zebra_fill if r_offset % 2 == 0 else white_fill
            for c_i, col in enumerate(cols, start=1):
                val = row_obj.get(col["key"], "")
                cell = ws.cell(row=row_num, column=c_i, value=val)
                cell.font = body_font
                cell.fill = fill
                cell.border = cell_border
                if isinstance(val, (int, float)):
                    cell.alignment = Alignment(horizontal="right", vertical="center")
                else:
                    cell.alignment = Alignment(horizontal="left", vertical="center")

        # Auto-fit columns
        for c_i, col in enumerate(cols, start=1):
            letter = get_column_letter(c_i)
            max_len = len(str(col["label"]))
            for row_obj in rows[:200]:
                max_len = max(max_len, len(str(row_obj.get(col["key"], ""))))
            ws.column_dimensions[letter].width = min(max(max_len + 4, 14), 42)
        ws.freeze_panes = "A5"

    # Auto-fit cover sheet
    summary_ws.column_dimensions["A"].width = 6
    summary_ws.column_dimensions["B"].width = 38
    summary_ws.column_dimensions["C"].width = 62
    summary_ws.column_dimensions["D"].width = 14

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue(), total_rows


# ============================================================================
# 2. BRANDED UNICODE PDF EXPORTER (fpdf2 + Azerbaijani TTF Fonts)
# ============================================================================
def _find_unicode_fonts() -> tuple[str | None, str | None]:
    candidates = [
        (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\arialbd.ttf"),
        (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\segoeuib.ttf"),
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ]
    for reg, bold in candidates:
        if Path(reg).exists():
            return reg, bold if Path(bold).exists() else reg
    return None, None


def _ascii_fallback(text: str) -> str:
    trans = str.maketrans("əğıöşüçƏĞIÖŞÜÇ₼→·", "egiosucEGIOSUCm->.")
    return text.translate(trans).encode("latin-1", "replace").decode("latin-1")


class _UYolReportPDF(FPDF):
    def __init__(self, report_title: str, font_family: str, use_unicode: bool) -> None:
        super().__init__(orientation="L", unit="mm", format="A4")
        self.report_title = report_title
        self.uyol_font = font_family
        self.use_unicode = use_unicode
        self.set_auto_page_break(auto=True, margin=14)

    def _txt(self, text: Any) -> str:
        s = "" if text is None else str(text)
        return s if self.use_unicode else _ascii_fallback(s)

    def header(self) -> None:
        # Dark #1E1E1E top banner
        self.set_fill_color(30, 30, 30)
        self.rect(0, 0, 297, 18, style="F")
        # Accent Lime #DDF32C left bar
        self.set_fill_color(221, 243, 44)
        self.rect(0, 18, 297, 2.2, style="F")

        self.set_xy(10, 4.5)
        self.set_font(self.uyol_font, "B", 12)
        self.set_text_color(221, 243, 44)
        self.cell(34, 9, "U YOL ERP", border=0, align="L")

        self.set_text_color(255, 255, 255)
        self.set_font(self.uyol_font, "B", 11)
        self.cell(175, 9, self._txt(self.report_title), border=0, align="L")

        self.set_font(self.uyol_font, "", 8.5)
        self.set_text_color(205, 205, 205)
        now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        self.cell(0, 9, self._txt(now_str), border=0, align="R")
        self.ln(18)

    def footer(self) -> None:
        self.set_y(-11)
        self.set_font(self.uyol_font, "", 8)
        self.set_text_color(115, 115, 115)
        self.cell(180, 6, self._txt("U YOL Logistics ERP · Statistika & Analitika Servisi (07-analytics)"), border=0, align="L")
        self.cell(0, 6, self._txt(f"Səhifə {self.page_no()}/{{nb}}"), border=0, align="R")


def build_selective_pdf(
    report_title: str,
    sections: list[dict[str, Any]],
) -> tuple[bytes, int]:
    """
    Generates a clean, branded Landscape A4 PDF containing ONLY the user-selected
    datasets and columns, with full Azerbaijani UTF-8 rendering.
    """
    reg_path, bold_path = _find_unicode_fonts()
    use_unicode = reg_path is not None
    font_family = "UYolSans" if use_unicode else "Helvetica"

    pdf = _UYolReportPDF(report_title=report_title, font_family=font_family, use_unicode=use_unicode)
    if use_unicode and reg_path:
        pdf.add_font(font_family, "", reg_path)
        pdf.add_font(font_family, "B", bold_path or reg_path)
    pdf.alias_nb_pages()
    pdf.add_page()

    total_rows = 0
    usable_width = 277.0  # 297mm - 10mm*2 margins

    # Cover Summary Bar
    pdf.set_fill_color(242, 242, 247)
    pdf.set_draw_color(220, 220, 228)
    pdf.set_font(font_family, "B", 9.5)
    pdf.set_text_color(30, 30, 30)
    summary_line = f"Seçilmiş bölmə sayı: {len(sections)}   |   Cəmi sətir: {sum(len(s['rows']) for s in sections)}   |   Format: PDF (A4 Landşaft)"
    pdf.cell(usable_width, 8, pdf._txt(summary_line), border=1, ln=1, fill=True)
    pdf.ln(4)

    for sec_idx, sec in enumerate(sections, start=1):
        cols = sec["columns"]
        rows = sec["rows"]
        total_rows += len(rows)

        if pdf.get_y() > 165:
            pdf.add_page()

        # Section Title Pill
        pdf.set_fill_color(221, 243, 44)
        pdf.set_text_color(30, 30, 30)
        pdf.set_font(font_family, "B", 10.5)
        pdf.cell(usable_width, 7.5, pdf._txt(f"  {sec_idx}. {sec['label']}  ({len(rows)} qeyd)"), border=0, ln=1, fill=True)
        pdf.ln(1.5)

        if not cols:
            continue

        col_w = usable_width / len(cols)
        font_size = 8.0 if len(cols) <= 7 else (7.0 if len(cols) <= 10 else 6.2)

        # Table Header Row
        def _draw_header() -> None:
            pdf.set_fill_color(30, 30, 30)
            pdf.set_text_color(255, 255, 255)
            pdf.set_font(font_family, "B", font_size)
            for col in cols:
                lbl = pdf._txt(col["label"])
                max_chars = max(int(col_w * 0.55), 8)
                if len(lbl) > max_chars:
                    lbl = lbl[: max_chars - 1] + "."
                pdf.cell(col_w, 6.8, f" {lbl}", border=1, align="L", fill=True)
            pdf.ln()

        _draw_header()

        if not rows:
            pdf.set_fill_color(252, 252, 252)
            pdf.set_text_color(100, 100, 100)
            pdf.set_font(font_family, "", 8.5)
            pdf.cell(usable_width, 7, pdf._txt("  Bu bölmə üzrə qeyd tapılmadı."), border=1, ln=1, fill=True)
            pdf.ln(4)
            continue

        pdf.set_font(font_family, "", font_size)
        for r_i, row_obj in enumerate(rows):
            if pdf.get_y() > 186:
                pdf.add_page()
                _draw_header()
                pdf.set_font(font_family, "", font_size)

            if r_i % 2 == 1:
                pdf.set_fill_color(246, 246, 250)
            else:
                pdf.set_fill_color(255, 255, 255)
            pdf.set_text_color(35, 35, 35)
            pdf.set_draw_color(224, 224, 230)

            max_chars = max(int(col_w * 0.58), 8)
            for col in cols:
                raw_val = row_obj.get(col["key"], "")
                if isinstance(raw_val, float):
                    txt_val = f"{raw_val:,.2f}"
                    align = "R"
                elif isinstance(raw_val, int):
                    txt_val = f"{raw_val:,}"
                    align = "R"
                else:
                    txt_val = pdf._txt(raw_val)
                    align = "L"
                if len(txt_val) > max_chars:
                    txt_val = txt_val[: max_chars - 1] + "…"
                pdf.cell(col_w, 6.0, f" {txt_val} ", border=1, align=align, fill=True)
            pdf.ln()

        pdf.ln(5)

    out = pdf.output()
    return bytes(out), total_rows
