"""The simple sheets, in the exact layouts the team already uses.

Installs (X17_TE):  HUB | FAT Name | building id | Desgin no. of floors | FAT Type AS dis | (empty) | desgin cables | actual cables | Notes
Cores (X6):         X-Box | HUB | Boxes | building id | Floors from desgin | actual no. of floors | Cores opened | Notes

Header in the team's orange, everything else plain and centred, a filter on the header row, totals at
the bottom. The column positions match the team's files (the empty column too), so rows can be pasted
straight into them. One sheet per X-Box.
"""
from __future__ import annotations

import re
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

from .progress_workbook import Progress

FONT = "Calibri"
HEAD = "ED7D31"        # the orange header of the team's sheets
GROUP = "F3F7FC"       # (kept for callers; the simple sheets are not shaded)
DIFF, BAD = "FFF2CC", "FCE4E4"
INK, MUTED = "1F2937", "6B7280"
THIN = Side(style="thin", color="000000")
LINE = Side(style="thin", color="E5E7EB")
HEADERS = ["HUB", "FAT Name", "building id", "Desgin no. of floors", "FAT Type AS dis", "", "desgin cables", "actual cables", "Notes"]
WIDTHS = [11.3, 12.2, 14.8, 23.2, 40.3, 8.8, 18.8, 14.6, 36]
CORE_HEADERS = ["X-Box", "HUB", "Boxes", "building id", "Floors from desgin", "actual no. of floors", "Cores opened", "Notes"]
CORE_WIDTHS = [7.5, 8, 40, 14, 17, 18, 13, 36]
RED = "C00000"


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


def _hub(name):
    return (re.match(r"(H\d+)", name or "") or [None])[0] or name


def table(ws, headers, widths, rows, total=None, notes_col=None):
    """The team's plain table. rows: [{"v": [...], "red": bool, "bold": {cols}, "fill": {col: tone}}]"""
    ws.sheet_view.zoomScale = 110
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[_col(i)].width = w
    for c, h in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=c, value=h or None)
        cell.font = _font(True, color="000000")
        cell.fill = _fill(HEAD)
        cell.border = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 24
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{_col(len(headers))}1"
    ws.print_title_rows = "1:1"
    r = 1
    for row in rows:
        r += 1
        for c, v in enumerate(row["v"], start=1):
            cell = ws.cell(row=r, column=c, value=v)
            is_note = c == notes_col
            cell.font = _font(bold=c in row.get("bold", ()), color=RED if is_note and row.get("red") else INK)
            cell.alignment = Alignment(horizontal="right" if is_note else "center", vertical="center", wrap_text=is_note)
            cell.border = Border(bottom=LINE)
            tone = row.get("fill", {}).get(c)
            if tone:
                cell.fill = _fill(SOFT[tone])
        ws.row_dimensions[r].height = 22
    if total:
        r += 1
        for c, v in total.items():
            cell = ws.cell(row=r, column=c, value=v)
            cell.font = _font(True, color="000000")
            cell.fill = _fill(HEAD)
            cell.alignment = Alignment(horizontal="center", vertical="center")
            cell.border = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
        ws.row_dimensions[r].height = 24
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def _col(i):
    return chr(64 + i)


def box_notes(b):
    notes = []
    if b["status"] == "problem":
        notes.append("البوكس فيه مشكلة")
    if b["cable"] == "problem":
        notes.append("الكابل فيه مشكلة")
    if b["note"]:
        notes.append(b["note"])
    return " · ".join(notes) or None


def write_x(ws, p: Progress, x: str, ports: dict):
    """Installs of one X in the X17_TE layout."""
    rows, design_sum, actual_sum = [], 0, 0
    for b in p.boxes.get(x, []):
        hub = _hub(b["name"])
        actual = b["actual"] if b["actual"] is not None else (b["design"] if b["cable"] == "installed" else None)
        rows.append({"v": [hub, b["name"], b["building"], b["floor"], te_type(b["kind"], ports.get(b["key"])), None,
                           b["design"], actual, box_notes(b)],
                     "red": b["status"] == "problem" or b["cable"] == "problem",
                     "bold": {2} if b["name"] == hub else set()})
        design_sum += b["design"] or 0
        actual_sum += actual or 0
    table(ws, HEADERS, WIDTHS, rows, {5: "Total", 7: design_sum, 8: actual_sum}, notes_col=9)


CORE_NOTE = {"blocked": "مشكلة", "duct": "مواسير", "no_cores": "مفيش كور"}


def write_cores(ws, p: Progress, x: str, entry=lambda rmsid: None):
    """Cores of one X in the X6 layout: a row per building with the boxes on it."""
    rows, done = [], 0
    for b in p.buildings.get(x, []):
        own = sorted(b["own"], key=lambda d: _natural(d["name"]))
        hubs = list(dict.fromkeys(_hub(d["name"]) for d in own))
        opened = b["cores"] if b["status"] in ("done", "duct", "no_cores") else None
        if b["status"] == "no_cores":
            opened = 0
        e = entry(b["rmsid"]) or {}
        issues = [str(i) for i in (e.get("issues") or []) if i] if b["status"] == "blocked" else []
        notes = [CORE_NOTE.get(b["status"], ""), "، ".join(issues), b["note"] or ""]
        if b["served_by"]:
            notes.append("بتتخدم من " + ", ".join(b["served_by"]))
        done += opened or 0
        rows.append({"v": [x, ", ".join(hubs) or None, ", ".join(d["name"] for d in own) or None, b["rmsid"],
                           b["floors"] or None, e.get("floors") if e.get("floors") is not None else e.get("actual_floors"), opened, " · ".join(filter(None, notes)) or None],
                     "red": b["status"] == "blocked"})
    table(ws, CORE_HEADERS, CORE_WIDTHS, rows, {6: "Total", 7: done}, notes_col=8)


def _natural(name):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", name or "")]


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
    """Other simple sheets in the same look as the team's (band is kept for callers, not drawn)."""
    for row in rows:
        row.setdefault("red", row.get("fill", {}).get(len(headers)) == "red")
    notes = next((i + 1 for i, h in enumerate(headers) if h in ("Notes", "الشغل")), None)
    clean = [{**row, "fill": {c: t for c, t in row.get("fill", {}).items() if c != notes}} for row in rows]
    table(ws, headers, widths, clean, total, notes_col=notes)
