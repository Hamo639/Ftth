"""Bill of materials straight from the design drawing, per X-Box and in total.

  Boxes  : one line per product code: FAT by ports, Sub/End box and split (70:30 / 50:50),
           closures by split, hubs, X-Box cabinets
  Cables : the pre-connectorised (FastConnect) cables, counted by length. Every box carries
           CABLE_LENGTH = the standard cable length chosen for it (>= its DISTANCE):
             hub          <- QLC 4-core cable from the X-Box
             closure, FAT <- single-core cable
  Feeder : feeder cable (ADSS / ABF) in metres, one line per cable layer (FC72, FC48, ...), and
           feeder splice closures (any closure symbol on the map that is not a FastConnect box)
  Drawn  : length of the other drawn cable lines, for reference (no slack, no risers)

Every box is counted in the X-Box written on it in the drawing (XBOXNAME), wherever it stands;
an X-Box cabinet is counted under its own name (NAME = "X6"), which is what the drawing shows.
"""

import math
import re
from collections import Counter, defaultdict
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .loader import load
from .models import Drawing
from .zones import build_zones, zone_of

OTHER = "Other"
CABLE_NAMES = {
    "feeder": "Feeder cable (ADSS / ABF)",
    "qlc": "QLC 4-core cable",
    "single": "Single-core cable",
    "drop": "Drop cable",
    "duct": "Duct",
}
BOX_ORDER = ["X_BOX_8P", "HUB_BOX_4P", "Branch_box", "FAT_8P"]
SPLIT_BY_TYPE = {"S-37": "70:30", "S-55": "50:50"}
FEED_CABLE = {  # the cable that comes INTO each box, and its order in the list
    "HUB_BOX_4P": ("QLC 4-core FastConnect cable", 0),
    "Branch_box": ("Single-core FastConnect cable", 1),
    "FAT_8P": ("Single-core FastConnect cable", 1),
}


def _split(text: str) -> str | None:
    """'8port_70_30_Subbox' -> '70:30', 'Branch(7:3)' -> '70:30', 'Branch(5:5)' -> '50:50'."""
    m = re.search(r"(\d0)[_:](\d0)", text) or re.search(r"\((\d):(\d)\)", text)
    if not m:
        return None
    a, b = m[1], m[2]
    return f"{a}:{b}" if len(a) == 2 else f"{a}0:{b}0"


def product(d) -> str:
    """One BOM line per real product: what the store keeper has to hand out."""
    spec = d.attribs.get("PRODUCTSPECIFICATION", "") or ""
    if d.block == "X_BOX_8P":
        return "X-Box cabinet (8 port)"
    if d.block == "HUB_BOX_4P":
        return "Hub box (4 port)"
    if d.block == "Branch_box":
        split = _split(spec) or _split(d.layer) or _split(d.attribs.get("ADDRESS", "") or "")
        return f"Closure {split}" if split else "Closure"
    ports = str(d.attribs.get("PORTNUMS") or "8").strip()
    kind = (d.attribs.get("DEVICETYPE") or "").upper()
    is_end = kind == "END" or spec.upper().endswith("END")
    if is_end:
        return f"FAT {ports} port · End box (1:{ports})"
    split = SPLIT_BY_TYPE.get(kind) or _split(spec)
    return f"FAT {ports} port · Sub box" + (f" {split}" if split else "")


def _x_order(label: str):
    m = re.fullmatch(r"X(\d+)", label)
    return (0, int(m[1]), "") if m else (1, 0, label)


def _length(points) -> float:
    return sum(math.dist(points[i], points[i + 1]) for i in range(len(points) - 1))


def _number(value) -> float:
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return 0.0


def owner_xbox(d) -> str:
    """The X-Box a box is counted in: the one written on it; a cabinet goes by its own name."""
    if d.block == "X_BOX_8P" and re.fullmatch(r"X\d+", d.name or ""):
        return d.name
    return d.xbox if d.xbox and d.xbox.startswith("X") else OTHER


def build_bom(drawing: Drawing) -> dict:
    zones = build_zones(drawing)
    xboxes = set()
    rows: dict[tuple, dict] = {}
    codes: dict[tuple, Counter] = defaultdict(Counter)

    def add(group: str, item: str, unit: str, order: tuple, x: str, amount: float, code: str = ""):
        key = (group, item)
        row = rows.setdefault(key, {"group": group, "item": item, "unit": unit, "order": order,
                                    "total": 0.0, "per_x": defaultdict(float)})
        row["total"] += amount
        row["per_x"][x] += amount
        if code:
            codes[key][code] += 1
        xboxes.add(x)

    for d in drawing.devices:
        if d.block not in BOX_ORDER:
            continue
        x = owner_xbox(d)
        name = product(d)
        add("Boxes", name, "pcs", (0, BOX_ORDER.index(d.block), name), x, 1,
            d.attribs.get("PRODUCTSPECIFICATION", "") or "")
        length = _number(d.attribs.get("CABLE_LENGTH"))
        if length and d.block in FEED_CABLE:
            cable, order = FEED_CABLE[d.block]
            size = int(length) if length == int(length) else length
            add("Cables", f"{cable} · {size} m", "pcs", (1, order, length), x, 1)
        elif length and d.block == "X_BOX_8P":
            add("Drawn", "X-Box feed (design length on the X-Boxes)", "m", (3, 9, 0), x, length)

    def area(x: float, y: float) -> str:
        label = zone_of((x, y), zones)
        return label if label.startswith("X") else OTHER

    # feeder splice closures (e.g. HW-72C Closure): no X-Box written on them, so by area
    for o in drawing.meta.get("other_symbols", []):
        if "closure" in o["layer"].lower() or "closure" in o["block"].lower():
            add("Feeder", o["layer"] or o["block"], "pcs", (2, 0, o["layer"]), area(o["x"], o["y"]), 1)

    kinds = list(CABLE_NAMES)
    layers = drawing.cable_layers if len(drawing.cable_layers) == len(drawing.cables) else [""] * len(drawing.cables)
    for (kind, points), layer in zip(drawing.cables, layers):
        if kind not in CABLE_NAMES:
            continue
        cx = sum(p[0] for p in points) / len(points)
        cy = sum(p[1] for p in points) / len(points)
        if kind == "feeder":  # ordered by the metre: keep each cable size apart
            add("Feeder", f"Feeder cable · {layer or 'ADSS / ABF'}", "m", (2, 1, layer), area(cx, cy), _length(points))
        else:
            add("Drawn", f"{CABLE_NAMES[kind]} (drawn)", "m", (3, kinds.index(kind), 0), area(cx, cy), _length(points))

    labels = sorted(xboxes, key=_x_order)
    items = []
    for key, row in sorted(rows.items(), key=lambda kv: kv[1]["order"]):
        rnd = (lambda v: int(round(v))) if row["unit"] == "pcs" else (lambda v: round(v, 1))
        items.append({
            "group": row["group"],
            "item": row["item"],
            "code": ", ".join(c for c, _ in codes[key].most_common()),
            "unit": row["unit"],
            "total": rnd(row["total"]),
            "per_x": {x: rnd(row["per_x"][x]) for x in labels if row["per_x"].get(x)},
        })

    return {
        "xboxes": labels,
        "items": items,
    }


HEADER_FILL = PatternFill("solid", start_color="7030A0", end_color="7030A0")
GROUP_FILLS = {"Boxes": "FCE4D6", "Cables": "DDEBF7", "Feeder": "E2EFDA", "Drawn": "F2F2F2"}
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def bom_workbook(bom: dict, title: str = "", check: dict | None = None) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Materials"
    headers = ["Group", "Item", "Code", "Unit", "Total"] + bom["xboxes"]
    for col, text in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col, value=text)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
        ws.column_dimensions[get_column_letter(col)].width = [10, 46, 22, 7, 12][col - 1] if col <= 5 else 9
    for r, item in enumerate(bom["items"], start=2):
        fill = PatternFill("solid", start_color=GROUP_FILLS.get(item["group"], "FFFFFF"),
                           end_color=GROUP_FILLS.get(item["group"], "FFFFFF"))
        values = [item["group"], item["item"], item.get("code") or None, item["unit"], item["total"]] + [
            item["per_x"].get(x) for x in bom["xboxes"]]
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=r, column=col, value=value)
            cell.border = BORDER
            cell.fill = fill
            cell.font = Font(bold=col in (2, 5), color="606060" if col == 3 else None)
            cell.alignment = Alignment(horizontal="left" if col in (2, 3) else "center")
            if col >= 5 and isinstance(value, (int, float)):
                cell.number_format = "#,##0" if item["unit"] == "pcs" else "#,##0.0"
    note_row = len(bom["items"]) + 3
    ws.cell(row=note_row, column=2,
            value="Cables = pre-connectorised cables counted by the standard length written on each box (CABLE_LENGTH). "
                  "Drawn = length of the drawn lines, for reference only.")
    ws.cell(row=note_row, column=2).font = Font(italic=True, color="808080")
    if title:
        ws.cell(row=note_row + 1, column=2, value=f"Drawing: {title}").font = Font(color="808080")
    ws.freeze_panes = "F2"

    if check:
        cs = wb.create_sheet("Data check")
        for col, width in zip("ABCD", (12, 58, 10, 90)):
            cs.column_dimensions[col].width = width
        cs.cell(row=1, column=1, value=f"{check['boxes_on_map']:,} boxes on the main map, all counted in Materials").font = Font(bold=True)
        for col, text in enumerate(["Status", "Check", "Count", "Boxes"], start=1):
            c = cs.cell(row=3, column=col, value=text)
            c.font, c.fill, c.border = Font(bold=True, color="FFFFFF"), HEADER_FILL, BORDER
        colours = {"ok": "E2EFDA", "info": "DDEBF7", "warning": "FCE4D6"}
        for r, item in enumerate(check["checks"], start=4):
            values = [item["severity"].upper(), f"{item['title']}\n{item['title_ar']}", item["count"], ", ".join(item["items"])]
            for col, value in enumerate(values, start=1):
                c = cs.cell(row=r, column=col, value=value)
                c.border = BORDER
                c.alignment = Alignment(vertical="top", wrap_text=True)
                c.fill = PatternFill("solid", start_color=colours[item["severity"]], end_color=colours[item["severity"]])

    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_bom_excel(path: str, title: str = "") -> bytes:
    from .data_check import build_check

    drawing = load(path)
    return bom_workbook(build_bom(drawing), title, build_check(drawing))
