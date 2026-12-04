"""Cores workbook: a Summary sheet, then one sheet per X-Box with one row per building.

    Summary : X-Box | Buildings | Done | Remaining | Cores opened
    X sheet : X-Box | HUB | Boxes | building id | Floors | Cores opened | Notes

Floors and cores are typed in the 'All X-Boxes' sheet only (yellow). The X sheets and the
Summary read from it, so everything follows whatever the field team types there.
"""

import re
from collections import Counter, defaultdict
from io import BytesIO

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from .linking import BuildingLinker
from .models import Drawing
from .zones import build_zones, zone_of

NOTE_TEXT = "اتأكد من الـ building ده"

X_HEADERS = ["X-Box", "HUB", "Boxes", "building id", "Floors", "Cores opened", "Notes"]
ALL_EXTRA_HEADERS = ["Status", "Field notes"]  # only on the All X-Boxes sheet, from the website
ALL_EXTRA_WIDTHS = [16, 42]
STATUS_TEXT = {  # status id from the website -> (text, fill)
    "not_started": ("لسه", "F1F5F9"),
    "in_progress": ("شغالة", "FEF3C7"),
    "done": ("خلصت", "DCFCE7"),
    "duct": ("خلصت بمواسير", "DBEAFE"),
    "blocked": ("مشكلة", "FEE2E2"),
    "no_cores": ("لا يتم فتح كور", "EDE9FE"),
}
NO_CORES_FILL = "EDE9FE"
NO_CORES_TEXT = "0 في Cores opened = لا يتم فتح كور للعمارة دي (مش محسوبة في المتبقي)"


def typed_cores(typed) -> int | None:
    """Cores to write for a building recorded on the website.

    None (blank) = not done yet; 0 = the building gets no cores at all ("no_cores");
    a number = cores opened on a finished building.
    """
    if not isinstance(typed, dict):
        return None
    status = typed.get("status")
    if status == "no_cores":
        return 0
    cores = typed.get("cores")
    finished = status in ("done", "duct") or (status is None and typed.get("opened"))
    if finished and isinstance(cores, (int, float)) and cores > 0:
        return int(cores)
    return None
X_WIDTHS = [9, 12, 42, 15, 9, 13, 30]
SUMMARY_HEADERS = ["X-Box", "Buildings", "Done", "No cores", "Remaining", "Cores opened", "Not a number"]
SUMMARY_WIDTHS = [12, 12, 10, 11, 12, 14, 14]
NOT_NUMBER_TEXT = "اكتب الرقم بالأرقام الإنجليزي (مثلاً 6 مش ٦) ومن غير مسافات"

FONT = "Calibri"
PURPLE, YELLOW, RED = "7030A0", "FFF2CC", "C00000"
HUB_BANDS = ("FCE4D6", "DDEBF7")

HEADER_FONT = Font(name=FONT, bold=True, color="FFFFFF", size=11)
BODY_FONT = Font(name=FONT, size=11)
BOLD_FONT = Font(name=FONT, bold=True, size=11)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def _fill(rgb: str) -> PatternFill:
    return PatternFill("solid", start_color=rgb, end_color=rgb)


def _to_int(value):
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def _natural(text: str):
    """Sort key that puts H2 before H10: (0, number) for digits, (1, text) otherwise."""
    return [(0, int(t)) if t.isdigit() else (1, t) for t in re.split(r"(\d+)", text or "") if t]


def _xbox_order(label: str):
    m = re.fullmatch(r"X(\d+)", label or "")
    return (0, int(m[1])) if m else (1, label or "")


def _header(ws, headers, widths):
    for col, (text, width) in enumerate(zip(headers, widths), start=1):
        cell = ws.cell(row=1, column=col, value=text)
        cell.font, cell.fill, cell.alignment, cell.border = HEADER_FONT, _fill(PURPLE), CENTER, BORDER
        ws.column_dimensions[get_column_letter(col)].width = width
    ws.row_dimensions[1].height = 30


def building_xboxes(drawing: Drawing, linker: BuildingLinker | None = None) -> dict[str, tuple[str, list]]:
    """handle -> (X-Box, its boxes sorted by name) for every building.

    The X-Box of a building is the X-Box most of its boxes belong to; a building with no
    box of its own takes the X-Box area it stands in ("Other" when there is none).
    """
    linker = linker or BuildingLinker(drawing.buildings, drawing.footprints)
    zones = build_zones(drawing)

    boxes = defaultdict(list)
    for d in drawing.devices:
        if d.block != "FAT_8P":
            continue
        building, _dist, _method = linker.find(d.x, d.y)
        if building is not None:
            boxes[building.handle].append(d)

    result = {}
    for b in drawing.buildings:
        own = sorted(boxes.get(b.handle, []), key=lambda d: _natural(d.name or ""))
        if own:
            xbox = Counter(d.xbox for d in own).most_common(1)[0][0] or "Other"
        else:
            xbox = zone_of((b.x, b.y), zones)
            if not xbox.startswith("X"):
                xbox = "Other"
        result[b.handle] = (xbox, own)
    return result


def building_rows(drawing: Drawing) -> dict[str, list[dict]]:
    """One row per building, grouped by X-Box.

    The X-Box of a building is the X-Box most of its boxes belong to; a building with no
    box of its own takes the X-Box area it stands in.
    """
    owners = building_xboxes(drawing)
    grouped = defaultdict(list)
    for b in drawing.buildings:
        xbox, own = owners[b.handle]
        hubs = sorted({re.match(r"H\d+", d.name or "")[0] for d in own if re.match(r"H\d+", d.name or "")},
                      key=_natural)
        grouped[xbox].append({
            "building": b.attribs.get("RMSID", ""),
            "floors": _to_int(b.attribs.get("NUMBEROFFLOORS")),
            "hubs": ", ".join(hubs),
            "boxes": ", ".join(d.name for d in own),
            "sort": (_natural(hubs[0]) if hubs else [(2, "")], _natural(own[0].name) if own else [(2, "")]),
        })

    for rows in grouped.values():
        rows.sort(key=lambda r: (r["sort"], _natural(r["building"])))
    return dict(sorted(grouped.items(), key=lambda kv: _xbox_order(kv[0])))


ALL_SHEET = "All X-Boxes"
ALL_REF = f"'{ALL_SHEET}'!"
INPUT_HEADER = "C55A11"  # orange header = typed here


def _typed_values(row: dict, cores_input: dict):
    typed = cores_input.get(row["building"])
    typed = typed if isinstance(typed, dict) else None
    cores = typed_cores(typed)
    floors = row["floors"]
    if typed and isinstance(typed.get("floors"), (int, float)) and typed["floors"] > 0:
        floors = int(typed["floors"])
    return floors, cores


def _field_status(row: dict, cores_input: dict):
    """(status text, fill colour, field notes) recorded on the website for this building."""
    typed = cores_input.get(row["building"])
    if not isinstance(typed, dict):
        return None, None, None
    status = typed.get("status") or ("done" if typed.get("opened") else None)
    text, fill = STATUS_TEXT.get(status, (None, None))
    issues = [str(i) for i in typed.get("issues") or [] if i]
    note = str(typed.get("note") or "").strip()
    notes = " — ".join(part for part in ("، ".join(issues), note) if part) or None
    return text, fill, notes


def _note(r: int) -> str:
    f, e = f"IFERROR(F{r}*1,0)", f"IFERROR(E{r}*1,0)"  # a number typed as text still counts
    return f'=IF(AND({f}>0,{e}>0,{f}>={e}),"{NOTE_TEXT}","")'


def _finish(ws, last: int):
    if last >= 2:
        ws.conditional_formatting.add(
            f"G2:G{last}",
            FormulaRule(formula=["LEN(G2)>0"], fill=_fill(RED), font=Font(name=FONT, bold=True, color="FFFFFF")))
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:G{max(last, 1)}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_title_rows = "1:1"


def _style_row(ws, r: int, values: list, band, input_cols=()):
    for col, value in enumerate(values, start=1):
        cell = ws.cell(row=r, column=col, value=value)
        cell.border = BORDER
        cell.font = BOLD_FONT if col in (1, 4) else BODY_FONT
        cell.alignment = LEFT if col == 3 else CENTER
        cell.fill = _fill(YELLOW) if col in input_cols else band


def _write_all_sheet(ws, grouped: dict[str, list[dict]], cores_input: dict) -> dict[tuple[str, int], int]:
    """The ONE sheet where floors and cores are typed. Returns (X-Box, index) -> row here."""
    _header(ws, X_HEADERS + ALL_EXTRA_HEADERS, X_WIDTHS + ALL_EXTRA_WIDTHS)
    for col in (5, 6):
        ws.cell(row=1, column=col).fill = _fill(INPUT_HEADER)
    where, r = {}, 2
    for n, (label, rows) in enumerate(grouped.items()):
        band = _fill(HUB_BANDS[n % 2])
        for i, row in enumerate(rows):
            floors, cores = _typed_values(row, cores_input)
            status, status_fill, field_notes = _field_status(row, cores_input)
            _style_row(ws, r, [label, row["hubs"] or None, row["boxes"] or None, row["building"],
                               floors, cores, _note(r), status, field_notes], band, input_cols=(5, 6))
            ws.cell(row=r, column=9).alignment = LEFT
            if status_fill:
                ws.cell(row=r, column=8).fill = _fill(status_fill)
            where[(label, i)] = r
            r += 1
    last = r - 1
    if last >= 2:
        rule = DataValidation(type="whole", operator="greaterThanOrEqual", formula1="0", allow_blank=True,
                              showErrorMessage=True, errorTitle="رقم غير صحيح",
                              error="اكتب رقم صحيح من 0 وطالع")
        ws.add_data_validation(rule)
        rule.add(f"E2:F{last}")
        ws.conditional_formatting.add(
            f"E2:F{last}",
            FormulaRule(formula=['AND(E2<>"",NOT(ISNUMBER(E2)))'], fill=_fill(RED),
                        font=Font(name=FONT, bold=True, color="FFFFFF")))
        ws.conditional_formatting.add(
            f"F2:F{last}", FormulaRule(formula=['AND(F2<>"",F2=0)'], fill=_fill(NO_CORES_FILL),
                                       font=Font(name=FONT, bold=True, color="5B21B6")))
    _finish(ws, last)
    return where


def _write_x_sheet(ws, label: str, rows: list[dict], where: dict):
    """Read-only view of one X-Box: floors and cores come from the All X-Boxes sheet."""
    _header(ws, X_HEADERS, X_WIDTHS)
    hub_band, bands = {}, 0
    for i, row in enumerate(rows):
        r, src = i + 2, where[(label, i)]
        key = row["hubs"].split(",")[0] if row["hubs"] else ""
        if key not in hub_band:
            hub_band[key] = bands
            bands += 1
        values = [label, row["hubs"] or None, row["boxes"] or None, row["building"],
                  f'=IF({ALL_REF}E{src}="","",{ALL_REF}E{src})',
                  f'=IF({ALL_REF}F{src}="","",{ALL_REF}F{src})', _note(r)]
        _style_row(ws, r, values, _fill(HUB_BANDS[hub_band[key] % 2]))
    _finish(ws, 1 + len(rows))


def _write_summary(ws, labels: list[str], last_row: int):
    """Counts per X-Box from the All X-Boxes sheet.

    Done = buildings with something other than 0 in "Cores opened" (a number typed as text,
    e.g. with the Arabic keyboard, still counts as done). Such cells are counted in
    "Not a number" and shown red on the All X-Boxes sheet, because SUM cannot add them.
    """
    _header(ws, SUMMARY_HEADERS, SUMMARY_WIDTHS)
    a = ALL_REF
    n = max(last_row, 2)
    r = 2
    for label in labels:
        values = [label,
                  f"=COUNTIF({a}$A:$A,A{r})",
                  f'=COUNTIFS({a}$A:$A,A{r},{a}$F:$F,"<>")-COUNTIFS({a}$A:$A,A{r},{a}$F:$F,0)',
                  f"=COUNTIFS({a}$A:$A,A{r},{a}$F:$F,0)",
                  f"=B{r}-C{r}-D{r}",
                  f"=SUMIF({a}$A:$A,A{r},{a}$F:$F)",
                  f"=SUMPRODUCT(({a}$A$2:$A${n}=A{r})*ISTEXT({a}$E$2:$F${n}))"]
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col, value=value)
            cell.font = BOLD_FONT if col == 1 else BODY_FONT
            cell.alignment, cell.border = CENTER, BORDER
            if col > 1:
                cell.number_format = "#,##0"
        r += 1
    last = r - 1
    for col, value in enumerate(["TOTAL"] + [f"=SUM({c}2:{c}{last})" for c in "BCDEFG"], start=1):
        cell = ws.cell(row=r, column=col, value=value)
        cell.font, cell.alignment, cell.border = BOLD_FONT, CENTER, BORDER
        cell.fill = _fill("E7E6E6")
        if col > 1:
            cell.number_format = "#,##0"
    ws.conditional_formatting.add(
        f"G2:G{r}", FormulaRule(formula=["G2>0"], fill=_fill(RED), font=Font(name=FONT, bold=True, color="FFFFFF")))
    ws.cell(row=r + 2, column=1, value=NO_CORES_TEXT).font = Font(name=FONT, italic=True, color="5B21B6")
    ws.cell(row=r + 3, column=1, value=f"Not a number > 0: {NOT_NUMBER_TEXT}").font = Font(name=FONT, italic=True, color="C00000")
    ws.freeze_panes = "A2"

def write_cores_workbook(drawing: Drawing, cores_input: dict | None = None) -> bytes:
    cores_input = cores_input or {}
    grouped = building_rows(drawing)

    wb = Workbook()
    summary = wb.active
    summary.title = "Summary"
    all_ws = wb.create_sheet(ALL_SHEET)
    where = _write_all_sheet(all_ws, grouped, cores_input)
    for label, rows in grouped.items():
        _write_x_sheet(wb.create_sheet(label[:31]), label, rows, where)
    _write_summary(summary, list(grouped), all_ws.max_row)
    wb.active = wb.sheetnames.index(ALL_SHEET)

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def build_cores_excel(path: str, cores_input: dict | None = None) -> bytes:
    """Load a DXF, apply the safe automatic fixes, and return the cores workbook."""
    from .loader import load
    from .report import project_fixes, run_rules

    drawing = load(path)
    fixed, *_ = project_fixes(drawing, run_rules(drawing))
    return write_cores_workbook(fixed, cores_input)
