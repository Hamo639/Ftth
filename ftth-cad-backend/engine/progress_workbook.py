"""Site progress workbook: cores + every box and cable installed, per X-Box and per building.

Inputs are the drawing (what has to be built) and what the team recorded on the website:
cores per building, and per box whether the box and the cable that feeds it are installed,
with the real cable length when it differs from the design.

Sheets
  Summary    one row per X-Box: buildings, cores, boxes, cables, metres, % done
  X1, X2 ... one sheet per X-Box: a header row per building (cores, floors, boxes) and a row
             per box under it (type, floor, box installed, cable design / actual / difference)
  Buildings  every building on one sheet, filterable
  Boxes      every box on one sheet, filterable

Values are written as plain numbers (no formulas), so the file reads the same on a phone.
"""

import re
from collections import defaultdict
from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.formatting.rule import DataBarRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .cores_workbook import STATUS_TEXT
from .excel_export import _device_rows, box_kind
from .linking import BuildingLinker
from .service import ServiceMap
from .topology import build_tree

FONT = "Arial"
NAVY, PURPLE = "1E3A8A", "7030A0"
GREEN, RED, AMBER, GREY = "C6EFCE", "FFC7CE", "FFEB9C", "F2F2F2"
BUILDING_FILL = "DDEBF7"
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
INSTALL_AR = {"installed": ("اتركب", GREEN), "problem": ("مشكلة", RED), None: ("لسه", GREY)}

X_HEADERS = ["building id", "Box", "Floor", "Type", "Box", "Cable design (m)", "Cable actual (m)",
             "Difference (m)", "Cable", "Cores status", "Cores", "Floors", "Notes"]
X_AR = ["رقم العمارة", "البوكس", "الدور", "النوع", "البوكس اتركب؟", "الكابل في الرسمة", "الكابل الفعلي",
        "الفرق", "الكابل اتركب؟", "حالة الكور", "الكور", "الأدوار", "ملاحظات"]
X_WIDTHS = [14, 11, 7, 12, 11, 11, 11, 10, 11, 14, 8, 8, 44]


def _f(bold=False, color="000000", size=10, italic=False):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic)


def _fill(color):
    return PatternFill("solid", start_color=color, end_color=color)


def _natural(text):
    return [(0, int(t)) if t.isdigit() else (1, t) for t in re.split(r"(\d+)", text or "") if t]


def _num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _metres(value):
    n = _num(value)
    return None if n is None else (int(n) if n == int(n) else round(n, 1))


def _cores(entry: dict | None):
    """(status id, cores) from what the website recorded for a building."""
    if not isinstance(entry, dict):
        return "not_started", None
    status = entry.get("status") or ("done" if entry.get("opened") else "not_started")
    cores = entry.get("cores")
    return status, (int(cores) if isinstance(cores, (int, float)) else None)


def _install(entry: dict | None) -> dict:
    e = entry if isinstance(entry, dict) else {}
    status = e.get("status") if e.get("status") in ("installed", "problem") else None
    cable = e.get("cableStatus", e.get("cable_status"))
    cable = cable if cable in ("installed", "problem") else None
    actual = _num(e.get("cableActual", e.get("cable_actual")))
    return {"status": status, "cable": cable, "actual": actual, "note": str(e.get("note") or "").strip()}


class Progress:
    """Everything the sheets need, computed once."""

    def __init__(self, drawing, cores: dict | None, installs: dict | None):
        self.drawing = drawing
        linker = BuildingLinker(drawing.buildings, drawing.footprints)
        self.service = ServiceMap(drawing, linker)
        cores, installs = cores or {}, installs or {}
        tree, _unparsed = build_tree(drawing)
        self.labels = sorted((k for k in tree if k), key=_natural)

        # boxes in network order, X-Box by X-Box
        self.boxes = defaultdict(list)  # label -> [box dict]
        seen = set()
        for label in self.labels:
            for _h, dev in _device_rows(tree[label]):
                if dev.block == "X_BOX_8P" or dev.handle in seen:
                    continue
                seen.add(dev.handle)
                self.boxes[label].append(self._box(dev, linker, installs))
        for dev in drawing.devices:  # anything the tree could not place
            if dev.block != "X_BOX_8P" and dev.handle not in seen:
                label = dev.xbox or "Other"
                if label not in self.labels:
                    self.labels.append(label)
                self.boxes[label].append(self._box(dev, linker, installs))

        # buildings, under the X-Box of the boxes that serve them
        self.buildings = defaultdict(list)  # label -> [building dict]
        for b in drawing.buildings:
            rmsid = b.attribs.get("RMSID", "")
            status, n = _cores(cores.get(rmsid))
            own = [x for x in self.all_boxes() if x["building_handle"] == b.handle and x["block"] == "FAT_8P"]
            served = self.service.served_by.get(b.handle, [])
            self.buildings[self.service.xbox[b.handle]].append({
                "handle": b.handle, "rmsid": rmsid, "name": b.attribs.get("NAME", ""),
                "floors": _metres(b.attribs.get("NUMBEROFFLOORS")) or b.attribs.get("NUMBEROFFLOORS", ""),
                "pon": _metres(b.attribs.get("NUMBEROFPONUSERS")),
                "status": status, "cores": n, "note": str((cores.get(rmsid) or {}).get("note") or "").strip()
                if isinstance(cores.get(rmsid), dict) else "",
                "own": own,
                "served_by": [] if own else [f"{d.xbox}/{d.name}" for d in served],
            })
        for label in list(self.buildings):
            if label not in self.labels:
                self.labels.append(label)
        for label in self.labels:
            self.buildings[label].sort(key=lambda b: (_natural(b["own"][0]["name"]) if b["own"] else [(2, "")],
                                                      b["rmsid"]))

    def _box(self, dev, linker, installs):
        key = f"{dev.xbox}/{dev.name}"
        building, _dist, _method = linker.find(dev.x, dev.y)
        i = _install(installs.get(key))
        design = _metres(dev.attribs.get("CABLE_LENGTH"))
        used = i["actual"] if i["actual"] is not None else design
        return {
            "key": key, "xbox": dev.xbox, "name": dev.name, "block": dev.block, "kind": box_kind(dev),
            "floor": dev.attribs.get("BOX_LOCATION", ""), "design": design,
            "actual": _metres(i["actual"]), "used": _metres(used),
            "diff": _metres(i["actual"] - design) if i["actual"] is not None and design is not None else None,
            "status": i["status"], "cable": i["cable"], "note": i["note"],
            "building": building.attribs.get("RMSID", "") if building is not None else "",
            "building_handle": building.handle if building is not None else "",
            "check": self.service.check.get(dev.handle, ""),
        }

    def all_boxes(self):
        return [b for label in self.labels for b in self.boxes.get(label, [])]

    def stats(self, label):
        boxes, blds = self.boxes.get(label, []), self.buildings.get(label, [])
        cabled = [b for b in boxes if b["cable"] == "installed"]
        done = [b for b in blds if b["status"] in ("done", "duct")]
        return {
            "buildings": len(blds),
            "cores_done": len(done),
            "no_cores": sum(b["status"] == "no_cores" for b in blds),
            "cores": sum(b["cores"] or 0 for b in done),
            "boxes": len(boxes),
            "boxes_in": sum(b["status"] == "installed" for b in boxes),
            "cables_in": len(cabled),
            "problems": sum(b["status"] == "problem" or b["cable"] == "problem" for b in boxes),
            "design_m": sum(b["design"] or 0 for b in boxes),
            "actual_m": sum(b["used"] or 0 for b in cabled),
            "design_m_done": sum(b["design"] or 0 for b in cabled),
        }


def _header(ws, row, headers, widths, ar=None, color=NAVY):
    for c, (h, w) in enumerate(zip(headers, widths), start=1):
        cell = ws.cell(row=row, column=c, value=f"{h}\n{ar[c - 1]}" if ar else h)
        cell.font = _f(bold=True, color="FFFFFF")
        cell.fill = _fill(color)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.row_dimensions[row].height = 44


def _cell(ws, r, c, v, bold=False, fill=None, align="center", fmt=None, color="000000"):
    cell = ws.cell(row=r, column=c, value=v)
    cell.font = _f(bold=bold, color=color)
    cell.border = BORDER
    cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=align == "left")
    if fill:
        cell.fill = _fill(fill)
    if fmt:
        cell.number_format = fmt
    return cell


def _pct(a, b):
    return (a / b) if b else 0


def _fit(ws):
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def _write_x(ws, label, p: Progress, title):
    st = p.stats(label)
    ws.sheet_view.showGridLines = False
    ws["A1"] = f"{label} — Site progress  متابعة {label}"
    ws["A1"].font = _f(bold=True, size=16, color=NAVY)
    ws["A2"] = title
    ws["A2"].font = _f(italic=True, color="595959")
    tiles = [("Buildings  عماير", st["buildings"], None),
             ("Cores done  الكور", f"{st['cores_done']} / {st['buildings'] - st['no_cores']}",
              _pct(st["cores_done"], st["buildings"] - st["no_cores"])),
             ("Boxes  البوكسات", f"{st['boxes_in']} / {st['boxes']}", _pct(st["boxes_in"], st["boxes"])),
             ("Cables  الكابلات", f"{st['cables_in']} / {st['boxes']}", _pct(st["cables_in"], st["boxes"])),
             ("Cable m  متر كابل", f"{st['actual_m']:,} / {st['design_m']:,}", None),
             ("Problems  مشاكل", st["problems"], None)]
    for i, (name, value, pct) in enumerate(tiles):
        col = 1 + i * 2
        ws.cell(row=4, column=col, value=name).font = _f(bold=True, color="595959", size=9)
        cell = ws.cell(row=5, column=col, value=value)
        cell.font = _f(bold=True, size=14, color="C00000" if name.startswith("Problems") and value else NAVY)
        if pct is not None:
            c = ws.cell(row=6, column=col, value=pct)
            c.number_format = "0%"
            c.font = _f(bold=True, color="595959")
            ws.conditional_formatting.add(c.coordinate, DataBarRule(start_type="num", start_value=0, end_type="num",
                                                                     end_value=1, color="63BE7B", showValue=True))
    first = 8
    _header(ws, first, X_HEADERS, X_WIDTHS, X_AR)
    r = first + 1
    placed = set()
    for b in p.buildings.get(label, []):
        text, fill = STATUS_TEXT.get(b["status"], (b["status"], GREY))
        boxes_in = sum(x["status"] == "installed" for x in b["own"])
        cables_in = sum(x["cable"] == "installed" for x in b["own"])
        parts = [b["name"]] if b["name"] else []
        if b["served_by"]:
            parts.append("مفيش بوكس عليها - بتتخدم من " + ", ".join(b["served_by"]))
        if b["note"]:
            parts.append(b["note"])
        note = " · ".join(parts)
        values = [b["rmsid"], f"{len(b['own'])} box" if b["own"] else "—", None, None,
                  f"{boxes_in}/{len(b['own'])}" if b["own"] else None,
                  sum(x["design"] or 0 for x in b["own"]) or None,
                  sum(x["used"] or 0 for x in b["own"] if x["cable"] == "installed") or None, None,
                  f"{cables_in}/{len(b['own'])}" if b["own"] else None, text, b["cores"], b["floors"], note or None]
        for c, v in enumerate(values, start=1):
            _cell(ws, r, c, v, bold=c in (1, 2, 5, 9), fill=BUILDING_FILL, align="left" if c == 13 else "center")
        ws.cell(row=r, column=10).fill = _fill(fill)
        r += 1
        for x in b["own"]:
            placed.add(x["key"])
            r = _box_row(ws, r, x)
    rest = [x for x in p.boxes.get(label, []) if x["key"] not in placed]
    if rest:
        ws.cell(row=r, column=1, value="Hubs, closures and boxes not on a building  هابات وكلوجرات").font = _f(
            bold=True, color=PURPLE)
        r += 1
        for x in rest:
            r = _box_row(ws, r, x, show_building=True)
    ws.freeze_panes = f"C{first + 1}"
    ws.auto_filter.ref = f"A{first}:M{max(r - 1, first)}"
    _fit(ws)
    ws.print_title_rows = f"{first}:{first}"


def _box_row(ws, r, x, show_building=False):
    box_text, box_fill = INSTALL_AR[x["status"]]
    cable_text, cable_fill = INSTALL_AR[x["cable"]]
    notes = [x["note"]] if x["note"] else []
    if x["check"].startswith("⚠"):
        notes.append(f"building id: {x['check']}")
    values = [x["building"] if show_building else None, x["name"], x["floor"] or None, x["kind"], box_text,
              x["design"], x["actual"], x["diff"], cable_text, None, None, None, " · ".join(notes) or None]
    for c, v in enumerate(values, start=1):
        _cell(ws, r, c, v, align="left" if c == 13 else "center",
              color="808080" if c == 1 else "000000")
    ws.cell(row=r, column=5).fill = _fill(box_fill)
    ws.cell(row=r, column=9).fill = _fill(cable_fill)
    if x["diff"]:
        ws.cell(row=r, column=8).fill = _fill(AMBER)
        ws.cell(row=r, column=8).value = f"+{x['diff']}" if x["diff"] > 0 else x["diff"]
    return r + 1


SUMMARY_HEADERS = ["X-Box", "Buildings", "Cores done", "No cores", "Cores opened", "Cores %",
                   "Boxes", "Boxes in", "Boxes %", "Cables in", "Cables %", "Cable design (m)",
                   "Cable used (m)", "Problems", "State"]
SUMMARY_AR = ["المنطقة", "عماير", "كور خلصت", "مفيش كور", "كور اتفتحت", "نسبة الكور", "بوكسات",
              "اتركب", "نسبة البوكسات", "كابلات اتركبت", "نسبة الكابلات", "متر في الرسمة", "متر اتركب",
              "مشاكل", "الحالة"]
SUMMARY_WIDTHS = [10, 10, 10, 9, 11, 12, 9, 9, 12, 10, 12, 13, 12, 9, 12]


def _write_summary(ws, p: Progress, title):
    ws.sheet_view.showGridLines = False
    ws["A1"] = "Site progress  متابعة الشغل"
    ws["A1"].font = _f(bold=True, size=18, color=NAVY)
    ws["A2"] = f"{title} · {date.today().isoformat()}"
    ws["A2"].font = _f(italic=True, color="595959")
    ws["A3"] = "الكور من صفحة Cores، والبوكسات والكابلات من اللي اتسجل على كل بوكس في الموقع."
    ws["A3"].font = _f(italic=True, color="595959")
    ws["A3"].alignment = Alignment(horizontal="left")
    top = 5
    _header(ws, top, SUMMARY_HEADERS, SUMMARY_WIDTHS, SUMMARY_AR)
    tot = defaultdict(int)
    r = top + 1
    for label in p.labels:
        s = p.stats(label)
        if not s["boxes"] and not s["buildings"]:
            continue
        for k, v in s.items():
            tot[k] += v
        r = _summary_row(ws, r, label, s)
    _summary_row(ws, r, "Total", tot, bold=True)
    for col in ("F", "I", "K"):
        ws.conditional_formatting.add(f"{col}{top + 1}:{col}{r}", DataBarRule(
            start_type="num", start_value=0, end_type="num", end_value=1, color="63BE7B", showValue=True))
    ws.freeze_panes = f"B{top + 1}"
    _fit(ws)


def _summary_row(ws, r, label, s, bold=False):
    cores_base = s["buildings"] - s["no_cores"]
    done = (s["cores_done"] >= cores_base and s["boxes_in"] >= s["boxes"] and s["cables_in"] >= s["boxes"])
    started = s["cores_done"] or s["boxes_in"] or s["cables_in"]
    state = "خلصت ✓" if done else "شغالة" if started else "لسه"
    values = [label, s["buildings"], s["cores_done"], s["no_cores"], s["cores"], _pct(s["cores_done"], cores_base),
              s["boxes"], s["boxes_in"], _pct(s["boxes_in"], s["boxes"]), s["cables_in"],
              _pct(s["cables_in"], s["boxes"]), s["design_m"], s["actual_m"], s["problems"], state]
    for c, v in enumerate(values, start=1):
        cell = _cell(ws, r, c, v, bold=bold or c == 1, fmt="0%" if c in (6, 9, 11) else "#,##0" if c in (12, 13) else None)
        if bold:
            cell.border = Border(top=Side(style="medium", color=NAVY), left=THIN, right=THIN, bottom=THIN)
    if label != "Total":
        ws.cell(row=r, column=1).hyperlink = f"#'{label}'!A1"
        ws.cell(row=r, column=1).font = Font(name=FONT, bold=True, color="0563C1", underline="single")
    ws.cell(row=r, column=15).fill = _fill(GREEN if state.startswith("خلصت") else AMBER if state == "شغالة" else GREY)
    if s["problems"]:
        ws.cell(row=r, column=14).fill = _fill(RED)
    return r + 1


def _write_buildings(ws, p: Progress):
    heads = ["X-Box", "building id", "Name", "Floors", "PON users", "Cores status", "Cores", "Boxes on it",
             "Boxes in", "Cables in", "Cable used (m)", "Served by (no box on it)", "Note"]
    widths = [9, 14, 14, 8, 9, 14, 8, 10, 9, 9, 12, 36, 30]
    _header(ws, 1, heads, widths, color=PURPLE)
    r = 2
    for label in p.labels:
        for b in p.buildings.get(label, []):
            text, fill = STATUS_TEXT.get(b["status"], (b["status"], GREY))
            own = b["own"]
            values = [label, b["rmsid"], b["name"] or None, b["floors"], b["pon"], text, b["cores"], len(own),
                      sum(x["status"] == "installed" for x in own), sum(x["cable"] == "installed" for x in own),
                      sum(x["used"] or 0 for x in own if x["cable"] == "installed") or None,
                      ", ".join(b["served_by"]) or None, b["note"] or None]
            for c, v in enumerate(values, start=1):
                _cell(ws, r, c, v, align="left" if c in (12, 13) else "center")
            ws.cell(row=r, column=6).fill = _fill(fill)
            r += 1
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:M{r - 1}"


def _write_boxes(ws, p: Progress):
    heads = ["X-Box", "Box", "building id", "Floor", "Type", "Box", "Cable design (m)", "Cable actual (m)",
             "Difference (m)", "Cable", "Note", "Link check"]
    widths = [9, 11, 14, 7, 12, 10, 11, 11, 10, 10, 30, 28]
    _header(ws, 1, heads, widths, color=PURPLE)
    r = 2
    for x in p.all_boxes():
        box_text, box_fill = INSTALL_AR[x["status"]]
        cable_text, cable_fill = INSTALL_AR[x["cable"]]
        values = [x["xbox"], x["name"], x["building"] or None, x["floor"] or None, x["kind"], box_text, x["design"],
                  x["actual"], x["diff"], cable_text, x["note"] or None, x["check"] or None]
        for c, v in enumerate(values, start=1):
            _cell(ws, r, c, v, align="left" if c in (11, 12) else "center")
        ws.cell(row=r, column=6).fill = _fill(box_fill)
        ws.cell(row=r, column=10).fill = _fill(cable_fill)
        r += 1
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:L{r - 1}"


def progress_workbook(drawing, cores=None, installs=None, title="") -> bytes:
    p = Progress(drawing, cores, installs)
    wb = Workbook()
    _write_summary(wb.active, p, title)
    wb.active.title = "Summary"
    for label in p.labels:
        if p.boxes.get(label) or p.buildings.get(label):
            _write_x(wb.create_sheet(label[:31]), label, p, title)
    _write_buildings(wb.create_sheet("Buildings"), p)
    _write_boxes(wb.create_sheet("Boxes"), p)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_progress_excel(path: str, cores=None, installs=None, title="") -> bytes:
    from .report import load_fixed

    return progress_workbook(load_fixed(path), cores, installs, title)
