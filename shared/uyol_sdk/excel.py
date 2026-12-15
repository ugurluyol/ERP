from __future__ import annotations

import csv
import io
from typing import Any

from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


UYOL_DARK = "1E1E1E"
UYOL_LIME = "DDF32C"
UYOL_BORDER = "E6E6E6"
UYOL_ROW_ALT = "F7F7FA"


def export_rows_to_xlsx(
    sheet_title: str,
    columns: list[dict[str, Any]],
    rows: list[dict[str, Any]],
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title[:31]

    header_fill = PatternFill(start_color=UYOL_DARK, end_color=UYOL_DARK, fill_type="solid")
    header_font = Font(name="Poppins", size=10, bold=True, color="FFFFFF")
    custom_fill = PatternFill(start_color=UYOL_LIME, end_color=UYOL_LIME, fill_type="solid")
    custom_font = Font(name="Poppins", size=10, bold=True, color=UYOL_DARK)

    body_font = Font(name="Poppins", size=10, color="333333")
    alt_fill = PatternFill(start_color=UYOL_ROW_ALT, end_color=UYOL_ROW_ALT, fill_type="solid")
    thin = Side(border_style="thin", color=UYOL_BORDER)
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.row_dimensions[1].height = 28
    for col_idx, col in enumerate(columns, start=1):
        cell = ws.cell(row=1, column=col_idx, value=col["label"])
        is_custom = col.get("is_custom", False) or str(col["key"]).startswith("custom.")
        cell.fill = custom_fill if is_custom else header_fill
        cell.font = custom_font if is_custom else header_font
        cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        cell.border = border

    for r_idx, row in enumerate(rows, start=2):
        ws.row_dimensions[r_idx].height = 22
        for col_idx, col in enumerate(columns, start=1):
            key = col["key"]
            if key.startswith("custom."):
                val = (row.get("custom_fields") or {}).get(key.split(".", 1)[1], "")
            else:
                val = row.get(key, "")
            if isinstance(val, (list, dict)):
                val = str(val)
            cell = ws.cell(row=r_idx, column=col_idx, value=val)
            cell.font = body_font
            cell.border = border
            cell.alignment = Alignment(horizontal="left", vertical="center")
            if r_idx % 2 == 1:
                cell.fill = alt_fill

    for col_idx, col in enumerate(columns, start=1):
        letter = get_column_letter(col_idx)
        max_len = len(str(col["label"]))
        for r_idx in range(2, min(len(rows) + 2, 200)):
            val = ws.cell(row=r_idx, column=col_idx).value
            if val is not None:
                max_len = max(max_len, len(str(val)))
        ws.column_dimensions[letter].width = min(max(max_len + 4, 14), 42)

    ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def parse_spreadsheet_bytes(
    file_bytes: bytes,
    filename: str,
    columns: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    lower = filename.lower()
    if lower.endswith(".csv"):
        text = file_bytes.decode("utf-8-sig", errors="replace")
        reader = list(csv.reader(io.StringIO(text)))
        if not reader:
            return [], [{"row": 1, "message": "CSV faylı boşdur."}]
        raw_headers = [h.strip() for h in reader[0]]
        raw_rows = reader[1:]
    else:
        wb = load_workbook(io.BytesIO(file_bytes), data_only=True)
        ws = wb.active
        all_vals = list(ws.iter_rows(values_only=True))
        if not all_vals:
            return [], [{"row": 1, "message": "Excel faylı boşdur."}]
        raw_headers = [str(h).strip() if h is not None else "" for h in all_vals[0]]
        raw_rows = [list(r) for r in all_vals[1:]]

    lookup: dict[str, str] = {}
    for col in columns:
        lookup[col["key"].strip().lower()] = col["key"]
        lookup[col["label"].strip().lower()] = col["key"]
        if col["key"].startswith("custom."):
            lookup[col["key"].split(".", 1)[1].lower()] = col["key"]

    col_mapping: dict[int, str] = {}
    for idx, h in enumerate(raw_headers):
        norm = h.strip().lower()
        if not norm:
            continue
        if norm in lookup:
            col_mapping[idx] = lookup[norm]
        else:
            safe_key = "".join(ch if ch.isalnum() else "_" for ch in norm).strip("_")
            if safe_key:
                col_mapping[idx] = f"custom.{safe_key}"

    records: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    for values in raw_rows:
        if all(v is None or str(v).strip() == "" for v in values):
            continue
        rec: dict[str, Any] = {"custom_fields": {}}
        for idx, val in enumerate(values):
            if idx not in col_mapping:
                continue
            target = col_mapping[idx]
            cleaned = val.strip() if isinstance(val, str) else val
            if target.startswith("custom."):
                rec["custom_fields"][target.split(".", 1)[1]] = cleaned
            else:
                rec[target] = cleaned
        records.append(rec)

    return records, errors


def xlsx_response(data: bytes, filename: str) -> StreamingResponse:
    return StreamingResponse(
        io.BytesIO(data),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
