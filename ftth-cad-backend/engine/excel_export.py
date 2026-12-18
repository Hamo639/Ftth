"""Field workbook: one sheet per X-Box in the team's template layout,
plus Summary, Buildings, Issues and README sheets."""

import re
from datetime import date
from io import BytesIO

import numpy as np
from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from .diagram import map_kind
from .linking import MAX_DISTANCE as MAX_BUILDING_DISTANCE, BuildingLinker
from .models import Drawing
from .service import OK as LINK_OK, ServiceMap
from .topology import build_tree
from .zones import build_zones, zone_of

FAT_KINDS = [("FAT END", "End 1:8"), ("FAT SUB 50_50", "Sub 50:50"), ("FAT SUB 70_30", "Sub 70:30")]
KIND_SHORT = dict(FAT_KINDS)


def fat_kind(dev) -> str:
    """'End 1:8' / 'Sub 50:50' / 'Sub 70:30' from PRODUCTSPECIFICATION (as checked against the diagram)."""
    return KIND_SHORT.get(map_kind(dev) or "", "?")


def box_kind(dev) -> str:
    """Short kind of any box: End 1:8, Sub 50:50, Sub 70:30, Closure 5:5, Closure 7:3, Hub, X-Box."""
    if dev.block == "FAT_8P":
        return fat_kind(dev)
    if dev.block == "Branch_box":
        return map_kind(dev) or "Closure"
    return {"HUB_BOX_4P": "Hub", "X_BOX_8P": "X-Box"}.get(dev.block, dev.block)


# Column headers copied exactly from the team's template (typos included), plus Notes.
FAT_HEADERS = ["HUB", "FAT Name", "building id ", "Desgin no. of floors", "FAT Type",
               "actual no. of floors", "no. of core ", "desgin cables", "actual cables",
               "building cores (total)", "check", "Notes"]
FAT_WIDTHS = [9, 12, 14, 22, 36, 20, 13, 15, 15, 20, 30, 55]
FLOOR_COL, CORE_COL, BUILDING_COL, TOTAL_COL, CHECK_COL = 6, 7, 3, 10, 11
CHECK_TEXT = "تأكد من هذا الـ building id"  # cores opened >= floors

# Buildings sheet, grouped: identity | design data | network | field work
BUILDING_COLUMNS = [
    ("X-Box", 9, "id"), ("RMSID", 11, "id"), ("Name", 16, "id"), ("Address", 38, "id"),
    ("Type", 12, "design"), ("Status", 8, "design"), ("Floors", 8, "design"),
    ("Units / floor", 9, "design"), ("Households", 11, "design"), ("Commercial", 11, "design"),
    ("Extra users", 9, "design"), ("PON users", 10, "design"),
    ("FATs on building", 10, "network"), ("FAT ports", 9, "network"), ("FAT names", 34, "network"),
    ("Cores opened", 10, "field"), ("Free ports", 9, "field"), ("Check", 26, "field"),
    ("Notes", 50, "field"),
]
BUILDING_HEADERS = [c[0] for c in BUILDING_COLUMNS]
BUILDING_WIDTHS = [c[1] for c in BUILDING_COLUMNS]
GROUP_FILLS = {"id": "7030A0", "design": "305496", "network": "00796B", "field": "C55A11"}

LINK_HEADERS = ["X-Box", "HUB", "Link", "Box", "Box type", "Box floor", "building id",
                "Building name", "Address", "Floors", "Households", "Commercial",
                "PON users", "Relation", "Cable (m)", "Link check", "Box kind"]
LINK_WIDTHS = [9, 8, 8, 12, 30, 10, 12, 18, 32, 8, 11, 11, 10, 60, 10, 30, 11]
LINK_COLORED_COLS = 6

SUMMARY_HEADERS = ["X-Box", "Hubs", "Closures", "FATs", "Buildings", "PON users",
                   "FAT ports", "Utilization", "Cores opened"]

FONT_NAME = "Calibri"
PURPLE = "7030A0"
HUB_BANDS = ("ED7D31", "5B9BD5")  # orange / blue, alternating hub by hub like the template
HEADER_FILL_COLS = 16              # rows 1-2 are purple across A:P in the template
COLORED_COLS = 5                   # only A:E carry the hub colour; the field columns stay white

HEADER_FONT = Font(name=FONT_NAME, bold=True, color="FFFFFF", size=11)
BODY_FONT = Font(name=FONT_NAME, bold=True, color="000000", size=11)
PLAIN_FONT = Font(name=FONT_NAME, size=11)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
GROUP_SIDE = Side(style="medium", color="000000")
ARABIC = Alignment(horizontal="right", vertical="center", readingOrder=2)
CHECK_FONT = Font(name=FONT_NAME, bold=True, color="FFFFFF", size=11)
CHECK_FILL = PatternFill("solid", start_color="C00000", end_color="C00000")


def _fill(rgb: str) -> PatternFill:
    return PatternFill("solid", start_color=rgb, end_color=rgb)


def _to_int(value):
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return value or None


def _xbox_order(label: str):
    m = re.fullmatch(r"X(\d+)", label or "")
    return (0, int(m[1])) if m else (1, label or "")


def fat_type(dev) -> str:
    """Map a DXF device to the product names used in the template."""
    spec = dev.attribs.get("PRODUCTSPECIFICATION", "")
    if dev.block == "HUB_BOX_4P":
        return "HW-Hubbox"
    if dev.block == "X_BOX_8P":
        return "HW-Xbox"
    if dev.block == "Branch_box":
        ratio = "50：50" if "5:5" in spec else "30：70" if "7:3" in spec else spec
        return f"Full FastConnect closure（{ratio}）"
    if dev.block == "FAT_8P":
        ports = dev.attribs.get("PORTNUMS") or "8"
        is_end = dev.attribs.get("DEVICETYPE") == "END" or spec.upper().endswith("END")
        if is_end:
            return f"HW-QuickODN-FAT({ports}C Endbox)"
        ratio = " 50:50" if "50_50" in spec else " 70:30" if "70_30" in spec else ""
        return f"HW-QuickODN-FAT({ports}C Subbox{ratio})"
    return spec or dev.block


class BuildingIndex:
    """Nearest-building lookup with numpy (fast enough for thousands of points)."""

    def __init__(self, buildings):
        self.buildings = buildings
        self.xy = np.array([[b.x, b.y] for b in buildings]) if buildings else np.empty((0, 2))

    def nearest(self, x: float, y: float):
        if not len(self.xy):
            return None, None
        dist = np.hypot(self.xy[:, 0] - x, self.xy[:, 1] - y)
        i = int(dist.argmin())
        return self.buildings[i], float(dist[i])


def _device_rows(xb):
    """Hub row, then for each leg: closures, then boxes, in number order."""
    for h in sorted(xb.hubs):
        hub = xb.hubs[h]
        for d in hub.devices:
            yield h, d
        for l in sorted(hub.legs):
            leg = hub.legs[l]
            for n in sorted(leg.closures):
                for d in leg.closures[n]:
                    yield h, d
            for n in sorted(leg.boxes):
                for d in leg.boxes[n]:
                    yield h, d


def _style_header(ws, headers, widths, height=37):
    for col, (text, width) in enumerate(zip(headers, widths), start=1):
        cell = ws.cell(row=1, column=col, value=text)
        cell.font, cell.fill, cell.alignment, cell.border = HEADER_FONT, _fill(PURPLE), CENTER, BORDER
        ws.column_dimensions[get_column_letter(col)].width = width
    ws.row_dimensions[1].height = height


def _link_note(method, dist):
    if method == "label":
        return f"building estimated from the nearest label ({dist:.0f} m) - no footprint found"
    if method is None:
        return f"no building within {MAX_BUILDING_DISTANCE:.0f} m"
    return None


CORES_SHEET = "Cores"
# Cores sheet: one block per building. Field data is typed here only, once per building.
C_X, C_BUILDING, C_NAME, C_DESIGN_FLOORS = 1, 2, 3, 4
C_ACTUAL_FLOORS, C_B_CORES, C_B_PORTS, C_B_FREE, C_CHECK = 5, 6, 7, 8, 9
C_HUB, C_LINK, C_BOX, C_BOX_FLOOR, C_TYPE, C_PORTS = 10, 11, 12, 13, 14, 15
CORES_COLUMNS = [
    ("X-Box", 8), ("building id", 13), ("Building name", 16), ("Design floors", 9),
    ("Actual floors", 9), ("Cores opened", 10), ("Building ports", 10), ("Free ports", 9),
    ("Check", 28), ("HUB", 7), ("Link", 7), ("Box", 11), ("Box floor", 8), ("Box type", 30),
    ("Ports", 7),
]
INPUT_COLS = (C_ACTUAL_FLOORS, C_B_CORES)
INPUT_FILL = "FFF2CC"
ZERO_AS_BLANK = "0;-0;;@"


def _col(n: int) -> str:
    return get_column_letter(n)


def _write_cores_sheet(ws, tree, labels, linker, cores_input=None):
    """One block per building (and X-Box): its boxes, and the cores opened in the whole building."""
    for col, (text, width) in enumerate(CORES_COLUMNS, start=1):
        cell = ws.cell(row=1, column=col, value=text)
        cell.font, cell.alignment, cell.border = HEADER_FONT, CENTER, BORDER
        cell.fill = _fill("C55A11" if col in INPUT_COLS else PURPLE)
        ws.column_dimensions[_col(col)].width = width
    ws.row_dimensions[1].height = 32

    rows = []
    for label in labels:
        for h, hub in tree[label].hubs.items():
            for l, leg in hub.legs.items():
                for n, devs in leg.boxes.items():
                    for dev in devs:
                        building, _d, _m = linker.find(dev.x, dev.y)
                        rows.append((label, building, h, l, n, dev))
    rows.sort(key=lambda r: (_xbox_order(r[0]),
                             (r[1] is None, r[1].attribs.get("RMSID", "") if r[1] else ""),
                             r[2], r[3], r[4]))

    first = 2
    last = first + len(rows) - 1
    groups, start = [], 0
    for i in range(1, len(rows) + 1):
        if i == len(rows) or (rows[i][0], rows[i][1]) != (rows[start][0], rows[start][1]):
            groups.append((start, i - 1))
            start = i

    bands = (_fill("FFFFFF"), _fill("F2F2F2"))
    for g, (a, b) in enumerate(groups):
        top, bottom = first + a, first + b
        band = bands[g % 2]
        for i in range(a, b + 1):
            r = first + i
            label, building, h, l, n, dev = rows[i]
            attrs = building.attribs if building else {}
            ports = _to_int(dev.attribs.get("PORTNUMS"))
            values = {
                C_X: label, C_BUILDING: attrs.get("RMSID"), C_NAME: attrs.get("NAME"),
                C_DESIGN_FLOORS: _to_int(attrs.get("NUMBEROFFLOORS")),
                C_HUB: f"H{h}", C_LINK: f"L{l}", C_BOX: dev.name,
                C_BOX_FLOOR: dev.attribs.get("BOX_LOCATION") or None, C_TYPE: fat_type(dev),
                C_PORTS: ports if isinstance(ports, int) else 8,
            }
            for col in range(1, len(CORES_COLUMNS) + 1):
                cell = ws.cell(row=r, column=col, value=values.get(col))
                cell.font, cell.border = PLAIN_FONT, BORDER
                cell.alignment = ARABIC if col == C_NAME else CENTER
                cell.fill = _fill(INPUT_FILL) if col in INPUT_COLS else band
            ws.cell(row=r, column=C_BOX).font = BODY_FONT

        typed = (cores_input or {}).get(rows[a][1].attribs.get("RMSID")) if rows[a][1] is not None else None
        if isinstance(typed, dict):
            from .cores_workbook import typed_cores

            value = typed_cores(typed)  # blank = not done, 0 = no cores for this building
            if value is not None:
                ws.cell(row=top, column=C_B_CORES, value=value)
            if isinstance(typed.get("floors"), (int, float)) and typed["floors"] > 0:
                ws.cell(row=top, column=C_ACTUAL_FLOORS, value=int(typed["floors"]))
        if rows[a][1] is not None:
            cores, ports_cell = f"{_col(C_B_CORES)}{top}", f"{_col(C_B_PORTS)}{top}"
            floors = (f"IF({_col(C_ACTUAL_FLOORS)}{top}>0,{_col(C_ACTUAL_FLOORS)}{top},"
                      f"{_col(C_DESIGN_FLOORS)}{top})")
            ws.cell(row=top, column=C_B_PORTS, value=f"=SUM({_col(C_PORTS)}{top}:{_col(C_PORTS)}{bottom})")
            ws.cell(row=top, column=C_B_FREE, value=f"={ports_cell}-{cores}")
            ws.cell(row=top, column=C_CHECK,
                    value=f'=IF(AND({cores}>0,{floors}>0,{cores}>={floors}),"{CHECK_TEXT}","")')
        # X-Box, building id and the box columns stay on every row (filters and lookups);
        # the once-per-building cells are merged.
        for col in (C_ACTUAL_FLOORS, C_B_CORES, C_B_PORTS, C_B_FREE, C_CHECK):
            ws.cell(row=top, column=col).font = BODY_FONT
            if bottom > top:
                ws.merge_cells(start_row=top, start_column=col, end_row=bottom, end_column=col)
        for r in range(top, bottom + 1):
            for col in range(1, len(CORES_COLUMNS) + 1):
                cell = ws.cell(row=r, column=col)
                cell.border = Border(
                    left=GROUP_SIDE if col == 1 else cell.border.left,
                    right=GROUP_SIDE if col == len(CORES_COLUMNS) else cell.border.right,
                    top=GROUP_SIDE if r == top else cell.border.top,
                    bottom=GROUP_SIDE if r == bottom else cell.border.bottom,
                )

    if rows:
        c, p = _col(C_B_CORES), _col(C_B_PORTS)
        rule = DataValidation(
            type="custom", allow_blank=True,
            formula1=f"AND(ISNUMBER({c}{first}),{c}{first}>=0,{c}{first}<={p}{first})",
            showErrorMessage=True, errorTitle="Cores opened",
            error="اكتب رقم من 0 لحد عدد بورتات العمارة")
        ws.add_data_validation(rule)
        rule.add(f"{c}{first}:{c}{last}")
        check = _col(C_CHECK)
        ws.conditional_formatting.add(f"{check}{first}:{check}{last}",
                                      FormulaRule(formula=[f"LEN({check}{first})>0"],
                                                  fill=CHECK_FILL, font=CHECK_FONT))
        free = _col(C_B_FREE)
        ws.conditional_formatting.add(f"{free}{first}:{free}{last}",
                                      CellIsRule(operator="lessThan", formula=["0"], fill=_fill("F8CBAD")))
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:{_col(len(CORES_COLUMNS))}{max(last, 1)}"
    return len(rows)


def _write_xbox_sheet(ws, label, xb, linker, notes, service=None):
    for col, (text, width) in enumerate(zip(FAT_HEADERS, FAT_WIDTHS), start=1):
        ws.cell(row=1, column=col, value=text)
        ws.column_dimensions[get_column_letter(col)].width = width
    for r in (1, 2):
        ws.row_dimensions[r].height = 37
        for col in range(1, HEADER_FILL_COLS + 1):
            cell = ws.cell(row=r, column=col)
            cell.font, cell.fill, cell.alignment = HEADER_FONT, _fill(PURPLE), CENTER
    ws.cell(row=2, column=5, value=f"البيانات الخاصه ب {label}")

    rows = []
    hub_order = {h: i for i, h in enumerate(sorted(xb.hubs))}
    for h, dev in _device_rows(xb):
        building, dist, method = linker.find(dev.x, dev.y)
        row_notes = list(notes.get(dev.handle, []))
        if service is not None and service.check.get(dev.handle, LINK_OK).startswith("⚠"):
            row_notes.append(f"building id: {service.check[dev.handle]}")
        building_id = building.attribs.get("RMSID") if building is not None else None
        if _link_note(method, dist):
            row_notes.append(_link_note(method, dist))
        rows.append((h, dev, building_id, row_notes))

    first, last = 3, 3 + len(rows) - 1
    cs = f"'{CORES_SHEET}'!"
    for r, (h, dev, building_id, row_notes) in enumerate(rows, start=first):
        is_fat = dev.block == "FAT_8P"
        actual = (f"=IFERROR(INDEX({cs}${_col(C_ACTUAL_FLOORS)}:${_col(C_ACTUAL_FLOORS)},"
                  f"MATCH(C{r},{cs}${_col(C_BUILDING)}:${_col(C_BUILDING)},0)),0)") if building_id else None
        cores = None  # cores are typed per building in the Cores sheet
        values = [f"H{h}", dev.name, building_id, dev.attribs.get("BOX_LOCATION") or None,
                  fat_type(dev), actual, cores, _to_int(dev.attribs.get("CABLE_LENGTH")), None,
                  None, None, "; ".join(row_notes) or None]
        band = _fill(HUB_BANDS[hub_order[h] % 2])
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col, value=value)
            if col == len(FAT_HEADERS):
                cell.font, cell.alignment = PLAIN_FONT, LEFT
            else:
                cell.font, cell.alignment = BODY_FONT, CENTER
            if col in (FLOOR_COL, CORE_COL):
                cell.number_format = ZERO_AS_BLANK  # filled from the Cores sheet
            if col <= COLORED_COLS:
                cell.fill = band
            elif col == CORE_COL and not is_fat:
                cell.fill = _fill("D9D9D9")  # cores belong to FAT rows only

    _group_buildings(ws, [row[2] for row in rows], first, last, label)
    check = get_column_letter(CHECK_COL)
    ws.conditional_formatting.add(
        f"{check}{first}:{check}{max(last, first)}",
        FormulaRule(formula=[f"LEN({check}{first})>0"], fill=CHECK_FILL, font=CHECK_FONT))
    ws.freeze_panes = "A3"
    ws.print_title_rows = "1:2"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    return len(rows)


def _group_buildings(ws, building_ids, first, last, label):
    """Box every run of rows on the same building and show the building's core total once.

    The building id stays written on every row, so filtering by building still works
    (merged cells would hide all rows but the first one from a filter).
    """
    c = get_column_letter(BUILDING_COL)
    g = get_column_letter(CORE_COL)
    f = get_column_letter(FLOOR_COL)
    j = get_column_letter(TOTAL_COL)
    r = 0
    while r < len(building_ids):
        end = r
        while end + 1 < len(building_ids) and building_ids[end + 1] == building_ids[r]:
            end += 1
        top, bottom = first + r, first + end
        if building_ids[r]:
            cs = f"'{CORES_SHEET}'!"
            total = ws.cell(row=top, column=TOTAL_COL,
                            value=(f"=SUMIFS({cs}${_col(C_B_CORES)}:${_col(C_B_CORES)},"
                                   f'{cs}${_col(C_X)}:${_col(C_X)},"{label}",'
                                   f"{cs}${_col(C_BUILDING)}:${_col(C_BUILDING)},{c}{top})"))
            total.font, total.alignment, total.number_format = BODY_FONT, CENTER, "0"
            # floors: what the field team typed, otherwise the design floors from the Buildings sheet
            floors = (f"IF(MAX({f}{top}:{f}{bottom})>0,MAX({f}{top}:{f}{bottom}),"
                      f"IFERROR(INDEX(Buildings!$G:$G,MATCH({c}{top},Buildings!$B:$B,0)),0))")
            check = ws.cell(row=top, column=CHECK_COL,
                            value=f'=IF(AND({j}{top}>0,{floors}>0,{j}{top}>={floors}),"{CHECK_TEXT}","")')
            check.font, check.alignment = BODY_FONT, CENTER
            if bottom > top:
                ws.merge_cells(start_row=top, start_column=TOTAL_COL, end_row=bottom, end_column=TOTAL_COL)
                ws.merge_cells(start_row=top, start_column=CHECK_COL, end_row=bottom, end_column=CHECK_COL)
            for row in range(top, bottom + 1):
                for col in range(1, CHECK_COL + 1):
                    cell = ws.cell(row=row, column=col)
                    cell.border = Border(
                        left=GROUP_SIDE if col == 1 else cell.border.left,
                        right=GROUP_SIDE if col == CHECK_COL else cell.border.right,
                        top=GROUP_SIDE if row == top else cell.border.top,
                        bottom=GROUP_SIDE if row == bottom else cell.border.bottom,
                    )
        r = end + 1


def _box_index(tree, labels):
    """Every FAT with its place in the tree: handle -> (label, hub, leg, box_no, device)."""
    boxes = {}
    for label in labels:
        for h, hub in tree[label].hubs.items():
            for l, leg in hub.legs.items():
                for n, devs in leg.boxes.items():
                    for dev in devs:
                        boxes[dev.handle] = (label, h, l, n, dev)
    return boxes


def _write_building_boxes_sheet(ws, drawing, tree, labels, linker, service):
    """One row per (box, building): which box sits on which building, and its place in the tree."""
    _style_header(ws, LINK_HEADERS, LINK_WIDTHS, height=30)
    boxes = _box_index(tree, labels)
    fat_index = BuildingIndex([entry[4] for entry in boxes.values()])

    rows, covered = [], set()
    for label, h, l, n, dev in boxes.values():
        building, dist, method = linker.find(dev.x, dev.y)
        if method == "footprint":
            covered.add(building.handle)
            rows.append(((label, h, l, n), dev, building, "box on this building", 0))
        elif method == "label":
            covered.add(building.handle)
            rows.append(((label, h, l, n), dev, building, _link_note(method, dist), 0))
        else:
            rows.append(((label, h, l, n), dev, None,
                         f"no building within {MAX_BUILDING_DISTANCE:.0f} m of this box", 1))

    for building in drawing.buildings:
        if building.handle in covered:
            continue
        how, served = service.served_how[building.handle], service.served_by[building.handle]
        served = [d for d in served if d.handle in boxes]
        if not served:
            dev, dist = fat_index.nearest(building.x, building.y)
            if dev is None:
                continue
            served, how = [dev], "nearest box"
        names = ", ".join(f"{d.xbox}/{d.name}" for d in served)
        if how == "FAT boundary":
            on = {service.on[d.handle].attribs.get("RMSID") for d in served if service.on.get(d.handle)}
            relation = (f"NO box on this building - served from its FAT boundary by {names}"
                        + (f" (on {', '.join(sorted(on))})" if on else ""))
        else:
            dev = served[0]
            dist = float(np.hypot(dev.x - building.x, dev.y - building.y))
            relation = (f"NO box on this building and no FAT boundary - nearest box is {dev.xbox}/{dev.name}, "
                        f"{dist:.0f} m away (check the drop cable)")
        label, h, l, n, _ = boxes[served[0].handle]
        rows.append(((label, h, l, n), served[0], building, relation, 2))

    rows.sort(key=lambda r: (_xbox_order(r[0][0]), r[0][1], r[0][2], r[0][3], r[4],
                             (r[2].attribs.get("RMSID", "") if r[2] else "")))

    hub_band = {}
    for r, (place, dev, building, relation, kind) in enumerate(rows, start=2):
        label, h, l, n = place
        a = building.attribs if building else {}
        values = [label, f"H{h}", f"L{l}", dev.name, fat_type(dev),
                  dev.attribs.get("BOX_LOCATION") or None,
                  a.get("RMSID"), a.get("NAME"), a.get("ADDRESS"),
                  _to_int(a.get("NUMBEROFFLOORS")), _to_int(a.get("TOTALHOUSEHOLD")),
                  _to_int(a.get("NO.COMMERCIAL")), _to_int(a.get("NUMBEROFPONUSERS")), relation,
                  _to_int(dev.attribs.get("CABLE_LENGTH")) if kind != 2 else None,
                  service.check.get(dev.handle) if kind != 2 else service.served_how.get(building.handle),
                  fat_kind(dev) if kind != 2 else None]
        band = _fill(HUB_BANDS[hub_band.setdefault((label, h), len(hub_band)) % 2])
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col, value=value)
            cell.font = BODY_FONT if col <= LINK_COLORED_COLS else PLAIN_FONT
            cell.alignment = ARABIC if col in (8, 9) else LEFT if col in (14, 16) else CENTER
            if col <= LINK_COLORED_COLS:
                cell.fill = band
            elif kind == 2:
                cell.fill = _fill("FFE699")

    ws.freeze_panes = "E2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(LINK_HEADERS))}{len(rows) + 1}"
    return len(rows)


def _write_buildings_sheet(ws, drawing, zones, linker, fat_devices, notes, labels, service=None):
    _style_header(ws, BUILDING_HEADERS, BUILDING_WIDTHS, height=30)
    for col, (_, _, group) in enumerate(BUILDING_COLUMNS, start=1):
        ws.cell(row=1, column=col).fill = _fill(GROUP_FILLS[group])

    fats_by_building: dict[str, list[str]] = {}
    ports_by_building: dict[str, int] = {}
    for dev in fat_devices:
        building, _dist, _method = linker.find(dev.x, dev.y)
        if building is not None:
            fats_by_building.setdefault(building.handle, []).append(dev.name)
            ports = _to_int(dev.attribs.get("PORTNUMS"))
            ports_by_building[building.handle] = (ports_by_building.get(building.handle, 0)
                                                  + (ports if isinstance(ports, int) else 8))

    cs = f"'{CORES_SHEET}'!"

    def cores_formula(r):
        return f"=SUMIF({cs}${_col(C_BUILDING)}:${_col(C_BUILDING)},B{r},{cs}${_col(C_B_CORES)}:${_col(C_B_CORES)})"

    def check_formula(r):
        actual = (f"IFERROR(INDEX({cs}${_col(C_ACTUAL_FLOORS)}:${_col(C_ACTUAL_FLOORS)},"
                  f"MATCH(B{r},{cs}${_col(C_BUILDING)}:${_col(C_BUILDING)},0)),0)")
        floors = f"IF({actual}>0,{actual},G{r})"
        return f'=IF(AND(P{r}>0,{floors}>0,P{r}>={floors}),"{CHECK_TEXT}","")'

    rows = []
    for b in drawing.buildings:
        a = b.attribs
        zone = zone_of((b.x, b.y), zones)
        xbox = service.xbox[b.handle] if service is not None else zone
        row_notes = list(notes.get(b.handle, []))
        if service is not None and zone != xbox:
            row_notes.append(f"stands in {zone.replace('OVERLAP:', 'the overlap of ')}; its boxes are {xbox}")
        elif xbox.startswith("OVERLAP"):
            row_notes.append("inside two X-Box boundaries")
        if service is not None and service.served_how[b.handle] == "FAT boundary":
            row_notes.append("no box on it - served by " + ", ".join(
                f"{d.xbox}/{d.name}" for d in service.served_by[b.handle]))
        rows.append((xbox, a.get("RMSID", ""), b, row_notes))
    rows.sort(key=lambda r: (_xbox_order(r[0]), r[1]))

    for r, (xbox, rmsid, b, row_notes) in enumerate(rows, start=2):
        a = b.attribs
        fats = sorted(fats_by_building.get(b.handle, []))
        values = [xbox, rmsid, a.get("NAME"), a.get("ADDRESS"), a.get("BUILDINGTYPE"),
                  a.get("BUILDINGSTATUS"), _to_int(a.get("NUMBEROFFLOORS")),
                  _to_int(a.get("UNITPERFLOOR")), _to_int(a.get("TOTALHOUSEHOLD")),
                  _to_int(a.get("NO.COMMERCIAL")), _to_int(a.get("EXTRAUSER")),
                  _to_int(a.get("NUMBEROFPONUSERS")), len(fats), ports_by_building.get(b.handle, 0),
                  ", ".join(fats) or None,
                  cores_formula(r), f"=N{r}-P{r}",
                  check_formula(r),
                  "; ".join(row_notes) or None]
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col, value=value)
            cell.font, cell.border = PLAIN_FONT, BORDER
            cell.alignment = ARABIC if col in (3, 4) else LEFT if col in (15, 19) else CENTER

    last = len(rows) + 1
    ws.conditional_formatting.add(f"R2:R{last}",
                                  FormulaRule(formula=["LEN(R2)>0"], fill=CHECK_FILL, font=CHECK_FONT))
    ws.conditional_formatting.add(f"Q2:Q{last}", CellIsRule(operator="lessThan", formula=["0"],
                                                            fill=_fill("F8CBAD")))
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(BUILDING_HEADERS))}{last}"
    return len(rows)


CABLE_SHEET_FIXED = ["X-Box", "building id", "Name", "Floors", "PON users", "Boxes on building",
                     "End 1:8", "Sub 50:50", "Sub 70:30",
                     "Boxes (floor · type)", "FAT ports", "Cable per box"]
CABLE_SHEET_TAIL = ["Cable pieces", "Cable total (m)", "No box on it - served by",
                    "Same FAT boundary", "Link check"]


def _write_building_cables_sheet(ws, drawing, service, labels):
    """One row per building: its boxes, the FastConnect cable of each box, totals per length.

    The cable of a box is its CABLE_LENGTH: the pre-connectorised single-core cable that feeds
    it. A building with no box of its own gets no cable here; the boxes that serve it are named
    (from its FAT boundary) and their cables are counted on the building they are mounted on.
    """
    lengths = sorted({v for d in service.fats
                      if isinstance(v := _to_int(d.attribs.get("CABLE_LENGTH")), int)})
    headers = CABLE_SHEET_FIXED + [f"{n} m" for n in lengths] + CABLE_SHEET_TAIL
    widths = [9, 12, 14, 7, 9, 9, 8, 8, 8, 46, 8, 40] + [6] * len(lengths) + [24, 10, 34, 28, 26]
    _style_header(ws, headers, widths, height=34)
    for col, color in ((7, "C00000"), (8, "2F5597"), (9, "548235")):
        ws.cell(row=1, column=col).fill = _fill(color)
    first_len = len(CABLE_SHEET_FIXED) + 1
    for i in range(len(lengths)):
        ws.cell(row=1, column=first_len + i).fill = _fill("00796B")

    order = {label: i for i, label in enumerate(labels)}
    rows = []
    for b in drawing.buildings:
        own = service.own.get(b.handle, [])
        own = sorted(own, key=lambda d: [(0, int(t)) if t.isdigit() else (1, t)
                                         for t in re.split(r"(\d+)", d.name or "") if t])
        xbox = service.xbox[b.handle]
        first = own[0].name if own else (service.served_by[b.handle][0].name if service.served_by[b.handle] else "~")
        key = (order.get(xbox, 999), [(0, int(t)) if t.isdigit() else (1, t)
                                      for t in re.split(r"(\d+)", first) if t], b.attribs.get("RMSID", ""))
        rows.append((key, b, own))
    rows.sort(key=lambda r: r[0])

    totals = [0] * len(lengths)
    total_m = 0
    for r, (_key, b, own) in enumerate(rows, start=2):
        a = b.attribs
        cable = {d.handle: _to_int(d.attribs.get("CABLE_LENGTH")) for d in own}
        per_len = [sum(1 for d in own if cable[d.handle] == n) for n in lengths]
        for i, v in enumerate(per_len):
            totals[i] += v
        metres = sum(v for v in cable.values() if isinstance(v, int))
        total_m += metres
        pieces = ", ".join(f"{c}×{n} m" for n, c in zip(lengths, per_len) if c)
        served = ""
        if service.served_how[b.handle] in ("FAT boundary", "nearest box", "none"):
            boxes = service.served_by[b.handle]
            served = ", ".join(f"{d.xbox}/{d.name}" for d in boxes)
            hosts = sorted({service.on[d.handle].attribs.get("RMSID") for d in boxes if service.on.get(d.handle)})
            if hosts:
                served += f" (on {', '.join(hosts)})"
            if service.served_how[b.handle] != "FAT boundary":
                served = (f"⚠ nearest box {served}" if served else "⚠ no box found")
        checks = {service.check[d.handle] for d in own}
        check = (next((c for c in checks if c.startswith("⚠")), None) or (LINK_OK if own else "")) if checks else (
            "from FAT boundary" if service.served_how[b.handle] == "FAT boundary" else "")
        values = ([service.xbox[b.handle], a.get("RMSID"), a.get("NAME"), _to_int(a.get("NUMBEROFFLOORS")),
                   _to_int(a.get("NUMBEROFPONUSERS")), len(own),
                   *[sum(1 for d in own if fat_kind(d) == short) or None for _k, short in FAT_KINDS],
                   ", ".join(f"{d.name} ({d.attribs.get('BOX_LOCATION') or '?'} · {fat_kind(d)})" for d in own) or None,
                   sum(_to_int(d.attribs.get("PORTNUMS")) or 8 for d in own) or None,
                   " · ".join(f"{d.name} {cable[d.handle]} m" for d in own) or None]
                  + [v or None for v in per_len]
                  + [pieces or None, metres or None, served or None,
                     ", ".join(service.neighbours[b.handle]) or None, check or None])
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col, value=value)
            cell.font, cell.border = PLAIN_FONT, BORDER
            cell.alignment = ARABIC if col == 3 else LEFT if col in (10, 12) or col >= first_len + len(lengths) else CENTER
        if not own:
            for col in range(1, len(values) + 1):
                ws.cell(row=r, column=col).fill = _fill("FFE699")

    last = len(rows) + 1
    tot = last + 1
    ws.cell(row=tot, column=2, value="Total").font = BODY_FONT
    for col in (6, 7, 8, 9, 11):
        letter = get_column_letter(col)
        ws.cell(row=tot, column=col, value=f"=SUM({letter}2:{letter}{last})").font = BODY_FONT
    for i in range(len(lengths)):
        col = get_column_letter(first_len + i)
        ws.cell(row=tot, column=first_len + i, value=f"=SUM({col}2:{col}{last})").font = BODY_FONT
    mcol = get_column_letter(first_len + len(lengths) + 1)
    ws.cell(row=tot, column=first_len + len(lengths) + 1, value=f"=SUM({mcol}2:{mcol}{last})").font = BODY_FONT
    for col in range(1, len(headers) + 1):
        ws.cell(row=tot, column=col).border = Border(top=GROUP_SIDE)
    ws.cell(row=tot + 2, column=1, value=(
        "Cable per box = CABLE_LENGTH of the box (the FastConnect single-core cable that feeds it). "
        "Yellow rows: no box on the building; it is served by the boxes named, counted on their own building.")
    ).font = Font(name=FONT_NAME, italic=True, color="595959")
    ws.conditional_formatting.add(f"{get_column_letter(len(headers))}2:{get_column_letter(len(headers))}{last}",
                                  FormulaRule(formula=[f'LEFT({get_column_letter(len(headers))}2,1)="⚠"'],
                                              fill=CHECK_FILL, font=CHECK_FONT))
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{last}"
    return {"rows": len(rows), "pieces": dict(zip(lengths, totals)), "metres": total_m}


def _write_summary_sheet(ws, labels):
    _style_header(ws, SUMMARY_HEADERS, [14, 9, 10, 9, 11, 11, 11, 12, 13], height=30)
    r = 2
    for label in labels:
        sheet = f"'{label}'!$E:$E"
        formulas = [
            label,
            f'=COUNTIF({sheet},"HW-Hubbox")',
            f'=COUNTIF({sheet},"Full FastConnect*")',
            f'=COUNTIF({sheet},"HW-QuickODN-FAT*")',
            f"=COUNTIF(Buildings!$A:$A,A{r})",
            f"=SUMIF(Buildings!$A:$A,A{r},Buildings!$L:$L)",
            f'=COUNTIF({sheet},"HW-QuickODN-FAT(8C*")*8+COUNTIF({sheet},"HW-QuickODN-FAT(16C*")*16',
            f"=IF(G{r}=0,0,F{r}/G{r})",
            f"=SUMIF('{CORES_SHEET}'!$A:$A,A{r},'{CORES_SHEET}'!${_col(C_B_CORES)}:${_col(C_B_CORES)})",
        ]
        _write_summary_row(ws, r, formulas)
        r += 1

    overlap = r
    _write_summary_row(ws, r, [
        "Overlap / unassigned", None, None, None,
        '=COUNTIF(Buildings!$A:$A,"OVERLAP*")+COUNTIF(Buildings!$A:$A,"UNASSIGNED")',
        '=SUMIF(Buildings!$A:$A,"OVERLAP*",Buildings!$L:$L)'
        '+SUMIF(Buildings!$A:$A,"UNASSIGNED",Buildings!$L:$L)',
        None, None, None,
    ])
    r += 1

    total = [f"=SUM({get_column_letter(c)}2:{get_column_letter(c)}{overlap})" for c in range(2, 8)]
    _write_summary_row(ws, r, ["TOTAL", *total, f"=IF(G{r}=0,0,F{r}/G{r})", f"=SUM(I2:I{overlap})"],
                       bold=True)
    util = f"H2:H{r}"
    ws.conditional_formatting.add(util, CellIsRule(operator="greaterThan", formula=["0.95"], fill=_fill("F8CBAD")))
    ws.conditional_formatting.add(util, CellIsRule(operator="between", formula=["0.85", "0.95"], fill=_fill("FFE699")))
    ws.conditional_formatting.add(util, CellIsRule(operator="lessThan", formula=["0.85"], fill=_fill("C6EFCE")))
    ws.freeze_panes = "B2"


def _write_summary_row(ws, r, values, bold=False):
    for col, value in enumerate(values, start=1):
        cell = ws.cell(row=r, column=col, value=value)
        cell.font = BODY_FONT if bold or col == 1 else PLAIN_FONT
        cell.alignment, cell.border = CENTER, BORDER
        if col == 8:
            cell.number_format = "0.0%"
        elif col > 1:
            cell.number_format = "#,##0"


def _write_issues_sheet(ws, issues):
    headers = ["Rule", "Severity", "Message", "Handles", "Suggested fix", "Confidence"]
    _style_header(ws, headers, [30, 10, 70, 22, 30, 12], height=30)
    sev_fill = {"error": "F8CBAD", "warning": "FFE699", "info": "DDEBF7"}
    for r, issue in enumerate(issues, start=2):
        fix = issue.get("fix")
        values = [issue["rule"], issue["severity"], issue["message"], ", ".join(issue["handles"]),
                  f"{fix['attrib']} = {fix['value']}" if fix else None,
                  issue.get("data", {}).get("confidence")]
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col, value=value)
            cell.font, cell.border = PLAIN_FONT, BORDER
            cell.alignment = LEFT if col in (3, 4, 5) else CENTER
        ws.cell(row=r, column=2).fill = _fill(sev_fill.get(issue["severity"], "FFFFFF"))
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:F{len(issues) + 1}"


def _write_readme_sheet(ws, source_name):
    lines = [
        ("FTTH field workbook", True),
        (f"Source drawing: {source_name}", False),
        (f"Generated: {date.today().isoformat()}", False),
        ("", False),
        ("How to fill in", True),
        ("Type field data in the Cores sheet only (orange headers, yellow cells), once per building: "
         "'Cores opened' in the whole building and, if it differs from the design, 'Actual floors'.", False),
        ("Everything else updates by itself: the X-Box sheets show the cores and floors of each box, "
         "the Buildings sheet adds the cores of every box on the building, the Summary adds them per X-Box.", False),
        ("Cores opened cannot be more than the ports of the building's boxes; Free ports turn red below zero.", False),
        ("check: turns red with 'تأكد من هذا الـ building id' when the cores opened on a building reach its "
         "number of floors (the actual floors you typed, otherwise the design floors).", False),
        ("Buildings sheet header colours: purple = identity, blue = design data from the drawing, "
         "green = network, orange = field work.", False),
        ("Every other column comes from the DXF drawing and should not be edited by hand.", False),
        ("", False),
        ("Where each column comes from", True),
        ("HUB / FAT Name: the device NAME attribute; rows are grouped hub by hub, leg by leg.", False),
        ("building id: the building whose footprint (basemap layer) contains the box, or whose outline is "
         f"closest within {MAX_BUILDING_DISTANCE:.0f} m. It is then checked against the designer's FAT boundary "
         "(the outline drawn around each group of FATs and the buildings they serve): 'Link check' says "
         "'✓ footprint + FAT boundary' when both agree and starts with ⚠ when they do not.", False),
        ("Desgin no. of floors: the box BOX_LOCATION attribute (GF, 3F, OD = outdoor, ...).", False),
        ("FAT Type: mapped from the box type in the drawing (block, layer and attributes) to the product names "
         "of the template.", False),
        ("desgin cables: the CABLE_LENGTH attribute of the box, in metres.", False),
        ("Notes: automatic corrections applied before export, and problems that still need review.", False),
        ("", False),
        ("Building Boxes sheet", True),
        ("One row per box and the building it is mounted on, in network order: X-Box > HUB > Link > Box.", False),
        ("Buildings with no box of their own are highlighted in yellow and listed under the boxes of their "
         "FAT boundary - the boxes the designer drew to serve them - not simply the nearest box. Only when a "
         "building has no FAT boundary is the nearest box used, and the row says so.", False),
        ("", False),
        ("Building Cables sheet", True),
        ("One row per building: how many boxes are on it, their names and floors, the FastConnect cable of each "
         "box (CABLE_LENGTH), how many pieces of each length, and the metres in total. The Total row adds up to "
         "the single-core FAT cables of the materials list.", False),
        ("", False),
        ("Automatic corrections", True),
        ("Devices are listed under their corrected X-Box and name. Only high-confidence fixes are applied; "
         "each one is written in the Notes column. The Issues sheet lists every finding in the original drawing.", False),
    ]
    ws.column_dimensions["A"].width = 120
    for r, (text, bold) in enumerate(lines, start=1):
        cell = ws.cell(row=r, column=1, value=text or None)
        cell.font = Font(name=FONT_NAME, bold=bold, size=12 if bold else 11)
        cell.alignment = Alignment(wrap_text=True, vertical="top")


def write_workbook(drawing: Drawing, notes: dict | None = None,
                   issues: list[dict] | None = None, source_name: str = "",
                   cores_input: dict | None = None) -> bytes:
    notes = notes or {}
    zones = build_zones(drawing)
    tree, _ = build_tree(drawing)
    linker = BuildingLinker(drawing.buildings, drawing.footprints)
    service = ServiceMap(drawing, linker)
    labels = sorted((k for k in tree if k), key=_xbox_order)

    wb = Workbook()
    cores_ws = wb.active
    cores_ws.title = CORES_SHEET
    summary = wb.create_sheet("Summary")
    cables_ws = wb.create_sheet("Building Cables")
    links_ws = wb.create_sheet("Building Boxes")
    buildings_ws = wb.create_sheet("Buildings")

    for label in labels:
        _write_xbox_sheet(wb.create_sheet(label[:31]), label, tree[label], linker, notes, service)

    fat_devices = [d for d in drawing.devices if d.block == "FAT_8P"]
    _write_cores_sheet(cores_ws, tree, labels, linker, cores_input)
    _write_building_cables_sheet(cables_ws, drawing, service, labels)
    _write_building_boxes_sheet(links_ws, drawing, tree, labels, linker, service)
    _write_buildings_sheet(buildings_ws, drawing, zones, linker, fat_devices, notes, labels, service)
    _write_summary_sheet(summary, labels)
    if issues is not None:
        _write_issues_sheet(wb.create_sheet("Issues"), issues)
    _write_readme_sheet(wb.create_sheet("README"), source_name)

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def build_excel(path: str, source_name: str = "", cores_input: dict | None = None) -> bytes:
    """Load a DXF, apply high-confidence fixes, and return the field workbook bytes."""
    from .loader import load
    from .report import project_fixes, run_rules

    original = load(path)
    issues = run_rules(original)
    fixed, remaining, _rounds, applied = project_fixes(original, issues)

    by_handle = {d.handle: d for d in original.devices}
    notes: dict[str, list[str]] = {}
    for fix in applied:
        attrib, value = fix["fix"]["attrib"], fix["fix"]["value"]
        for handle in fix["handles"]:
            device = by_handle.get(handle)
            old = device.attribs.get(attrib) if device else None
            notes.setdefault(handle, []).append(f"auto-fix {attrib}: {old or '(empty)'} → {value}")
    for issue in remaining:
        if issue.severity == "info" or issue.rule == "pon_source_conflict":
            continue
        for handle in issue.handles:
            notes.setdefault(handle, []).append(f"REVIEW: {issue.message}")
    for issue in remaining:
        if issue.rule == "pon_source_conflict" and issue.severity == "warning":
            notes.setdefault(issue.handles[0], []).append(
                f"PON users: drawing {issue.data['attrib']}, survey data {issue.data['xdata']}")

    return write_workbook(fixed, notes=notes, issues=[i.to_dict() for i in issues],
                          source_name=source_name or path, cores_input=cores_input)
