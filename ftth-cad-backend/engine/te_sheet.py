"""The X sheet in the format the team already uses (X17_TE): one calm table per X-Box.

    HUB | FAT Name | building id | Design no. of floors | FAT Type AS dis | design cables | actual cables | Notes

A row per box in network order (hub, its closures and FATs), the design cable from the drawing and
the actual cable from the site (typed length, or the design length when the cable is ticked
installed without one; empty while not installed), the site notes, and the totals at the bottom.
One sheet per X-Box; one X = one sheet.
"""
from __future__ import annotations

import re
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

from .progress_workbook import Progress

FONT = "Calibri"
HEAD = "BDD6EE"        # the blue of the team's sheet
GROUP = "F3F7FC"       # every other hub, very light
DIFF, BAD = "FFF2CC", "FCE4E4"
INK, MUTED = "1F2937", "6B7280"
THIN = Side(style="thin", color="9DB3D3")
LINE = Side(style="thin", color="E5E7EB")
HEADERS = ["HUB", "FAT Name", "building id", "Design no. of floors", "FAT Type AS dis", "design cables", "actual cables", "Notes"]
WIDTHS = [7, 12, 15, 12, 36, 12, 12, 40]


def te_type(kind: str, ports="8") -> str:
    """Our box kind -> the product name written in the team's sheet."""
    k = (kind or "").lower()
    if k.startswith("hub"):
        return "HW-Hubbox"
    m = re.search(r"(\d):(\d)", k)
    if k.startswith("closure"):
        a, b = (m[1], m[2]) if m else ("5", "5")
        if (a, b) == ("7", "3"):   # Huawei names the 7:3 closure by its block, Branch_3070
            a, b = "3", "7"
        return f"Full FastConnect closure（{a}0：{b}0）"
    n = str(ports or 8).strip() or "8"
    if k.startswith("end"):
        return f"HW-QuickODN-FAT({n}C Endbox)"
    split = re.search(r"(\d+:\d+)", k)
    return f"HW-QuickODN-FAT({n}C Subbox {split[1]})" if split else f"HW-QuickODN-FAT({n}C Subbox)"


def _font(bold=False, color=INK, size=11, italic=False):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic)


def _fill(c):
    return PatternFill("solid", start_color=c, end_color=c)


def write_x(ws, p: Progress, x: str, ports: dict):
    ws.sheet_view.showGridLines = False
    ws.sheet_view.zoomScale = 110
    for i, w in enumerate(WIDTHS, start=1):
        ws.column_dimensions[chr(64 + i)].width = w
    for c, h in enumerate(HEADERS, start=1):
        cell = ws.cell(row=1, column=c, value=h)
        cell.font = _font(True)
        cell.fill = _fill(HEAD)
        cell.border = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    band = ws.cell(row=2, column=1, value=f"البيانات الخاصه ب {x}")
    for c in range(1, len(HEADERS) + 1):
        ws.cell(row=2, column=c).fill = _fill(HEAD)
    band.font = _font(True)
    band.alignment = Alignment(horizontal="center", vertical="center")
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(HEADERS))
    for r in (1, 2):
        ws.row_dimensions[r].height = 26
    ws.freeze_panes = "A3"
    ws.print_title_rows = "1:2"

    r, hub_no, design_sum, actual_sum = 2, -1, 0, 0
    last_hub = None
    for b in p.boxes.get(x, []):
        hub = (re.match(r"(H\d+)", b["name"]) or [None])[0] or b["name"]
        if hub != last_hub:
            hub_no, last_hub = hub_no + 1, hub
        r += 1
        actual = b["actual"] if b["actual"] is not None else (b["design"] if b["cable"] == "installed" else None)
        notes = []
        if b["status"] == "problem":
            notes.append("البوكس فيه مشكلة")
        if b["cable"] == "problem":
            notes.append("الكابل فيه مشكلة")
        if b["note"]:
            notes.append(b["note"])
        values = [hub, b["name"], b["building"], b["floor"], te_type(b["kind"], ports.get(b["key"])), b["design"], actual,
                  " · ".join(notes) or None]
        shade = GROUP if hub_no % 2 else None
        for c, v in enumerate(values, start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.font = _font(bold=c == 2 and b["name"] == hub)
            cell.alignment = Alignment(horizontal="right" if c == 8 else "center", vertical="center", wrap_text=c == 8)
            cell.border = Border(bottom=LINE)
            fill = shade
            if c == 7 and actual is not None and b["design"] is not None and actual != b["design"]:
                fill = DIFF
            if c == 8 and notes and (b["status"] == "problem" or b["cable"] == "problem"):
                fill = BAD
            if fill:
                cell.fill = _fill(fill)
        ws.row_dimensions[r].height = 22
        design_sum += b["design"] or 0
        actual_sum += actual or 0
    r += 1
    for c, v in ((5, "Total"), (6, design_sum), (7, actual_sum)):
        cell = ws.cell(row=r, column=c, value=v)
        cell.font = _font(True)
        cell.fill = _fill(HEAD)
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = Border(top=THIN, bottom=THIN)
    ws.row_dimensions[r].height = 24
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def te_workbook(drawing, installs=None, xs=None) -> bytes:
    p = Progress(drawing, {}, installs)
    ports = {f"{d.xbox}/{d.name}": d.attribs.get("PORTNUMS") for d in drawing.devices}
    wanted = [x for x in (xs or []) if x]
    labels = [x for x in p.labels if re.fullmatch(r"X\d+", x) and (not wanted or x in wanted)]
    if not labels:
        raise ValueError("no such X-Box in this drawing")
    wb = Workbook()
    for k, x in enumerate(labels):
        ws = wb.active if k == 0 else wb.create_sheet()
        ws.title = x
        write_x(ws, p, x, ports)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_te_excel(path, installs=None, xs=None) -> bytes:
    from .report import load_fixed
    return te_workbook(load_fixed(path), installs, xs)


# ------------------------------------------------------------------------------------------------
# The same plain look for the other simple sheets (cores, cores + cables, materials, summary):
# blue header, "البيانات الخاصه ب X" band, centred values, light line under each row, total line.
CORE_TEXT = {"done": "Done", "duct": "Done (ducts)", "in_progress": "In progress", "blocked": "Problem",
             "no_cores": "No cores", "not_started": "Not started"}
SOFT = {"green": "E2F5E9", "amber": "FFF2CC", "red": "FCE4E4", "blue": "DDEBF7", "violet": "EDE7F6"}
CORE_FILL = {"done": "green", "duct": "blue", "in_progress": "amber", "blocked": "red", "no_cores": "violet"}


def plain_sheet(ws, band, headers, widths, rows, total=None):
    """rows: [{"v": [values], "shade": bool, "fill": {col: tone}, "bold": {cols}, "left": {cols}}]"""
    ws.sheet_view.showGridLines = False
    ws.sheet_view.zoomScale = 110
    n = len(headers)
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[chr(64 + i)].width = w
    for c, h in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=c, value=h)
        cell.font = _font(True)
        cell.fill = _fill(HEAD)
        cell.border = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    cell = ws.cell(row=2, column=1, value=band)
    for c in range(1, n + 1):
        ws.cell(row=2, column=c).fill = _fill(HEAD)
    cell.font = _font(True)
    cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=n)
    ws.row_dimensions[1].height = ws.row_dimensions[2].height = 26
    ws.freeze_panes = "A3"
    ws.print_title_rows = "1:2"
    r = 2
    for row in rows:
        r += 1
        for c, v in enumerate(row["v"], start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.font = _font(bold=c in row.get("bold", ()))
            cell.alignment = Alignment(horizontal="left" if c in row.get("left", ()) else "center", vertical="center",
                                       wrap_text=c in row.get("left", ()), indent=1 if c in row.get("left", ()) else 0)
            cell.border = Border(bottom=LINE)
            tone = row.get("fill", {}).get(c)
            if tone:
                cell.fill = _fill(SOFT[tone])
            elif row.get("shade"):
                cell.fill = _fill(GROUP)
            if isinstance(v, float) and 0 < v <= 1 and c in row.get("pct", ()):
                cell.number_format = "0%"
        ws.row_dimensions[r].height = 22
    if total:
        r += 1
        for c, v in total.items():
            cell = ws.cell(row=r, column=c, value=v)
            cell.font = _font(True)
            cell.fill = _fill(HEAD)
            cell.alignment = Alignment(horizontal="center", vertical="center")
            cell.border = Border(top=THIN, bottom=THIN)
        ws.row_dimensions[r].height = 24
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
