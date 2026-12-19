"""Contractor sheet: what was built on one X-Box (or all), ready to hand to the contractor.

One sheet, top to bottom:
    totals per X-Box: buildings with cores opened, cores count, boxes and cables installed,
        cable metres actual vs drawing, what is left, problems, pretest
    X by X, building by building (blue row: cores, boxes / cables, metres) with its boxes under it
        (box installed?, cable installed?, drawing vs actual length, note)
    the open problems, with the reason written on site
    the pretest readings (when any were recorded)

Right-to-left in Arabic, plain values (no formulas), print setup on A4.
A cable marked installed with no length typed is counted at its drawing length (shown in grey).
"""
from __future__ import annotations

from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.formatting.rule import DataBarRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .cores_workbook import STATUS_TEXT
from .pretest import FIBERS, PASS_MIN, STATE_AR, fiber_plan, summarize, xbox_plans
from .progress_workbook import Progress, _natural

FONT = "Arial"
NAVY, INK, MUTED = "1E3A8A", "0F172A", "64748B"
GREEN, RED, AMBER, GREY, BLUE = "DCFCE7", "FEE2E2", "FEF3C7", "F1F5F9", "DBEAFE"
THIN = Side(style="thin", color="CBD5E1")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
DONE = ("done", "duct")
BOX_AR = {"installed": ("اتركب", GREEN), "problem": ("مشكلة", RED), None: ("لسه", GREY)}
CABLE_AR = {"installed": ("اتركب", GREEN), "problem": ("مشكلة", RED), None: ("لسه", GREY)}


def _font(bold=False, color=INK, size=10, italic=False):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic)


def _fill(color):
    return PatternFill("solid", start_color=color, end_color=color)


def _sheet(wb, title, first=False):
    ws = wb.active if first else wb.create_sheet()
    ws.title = title
    ws.sheet_view.rightToLeft = True
    ws.sheet_view.showGridLines = False
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    return ws


def _title(ws, text, sub, width):
    ws.cell(row=1, column=1, value=text).font = _font(True, NAVY, 16)
    ws.cell(row=2, column=1, value=sub).font = _font(color=MUTED, italic=True)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=width)
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=width)


def _header(ws, row, cols):
    for c, (name, width) in enumerate(cols, start=1):
        cell = ws.cell(row=row, column=c, value=name)
        cell.font = _font(True, "FFFFFF")
        cell.fill = _fill(NAVY)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
        ws.column_dimensions[get_column_letter(c)].width = width
    ws.row_dimensions[row].height = 34
    ws.freeze_panes = ws.cell(row=row + 1, column=1)
    ws.print_title_rows = f"{row}:{row}"


def _put(ws, r, c, v, fill=None, bold=False, color=INK, align="center", fmt=None, italic=False):
    cell = ws.cell(row=r, column=c, value=v)
    cell.font = _font(bold, color, italic=italic)
    cell.border = BORDER
    cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=align == "right")
    if fill:
        cell.fill = _fill(fill)
    if fmt:
        cell.number_format = fmt
    return cell


def _pct(a, b):
    return round(a / b, 4) if b else 0


def _bar(ws, ref):
    ws.conditional_formatting.add(ref, DataBarRule(start_type="num", start_value=0, end_type="num", end_value=1,
                                                   color="22C55E", showValue=True))


class Contractor:
    """The numbers of the contractor sheet for the chosen X-Boxes."""

    def __init__(self, drawing, cores, installs, pretest, xs):
        self.p = Progress(drawing, cores, installs)
        self.cores = cores or {}
        wanted = [x for x in (xs or []) if x]
        self.labels = [x for x in self.p.labels if not wanted or x in wanted]
        plans = {pl["xbox"]: pl for pl in xbox_plans(drawing)}
        self.pretest = {x: summarize(plans[x], (pretest or {}).get(x) or {}) for x in self.labels if x in plans}
        self.plans = plans

    def issues(self, rmsid):
        e = self.cores.get(rmsid)
        return [str(i) for i in (e.get("issues") or []) if i] if isinstance(e, dict) else []

    def row(self, x):
        s = self.p.stats(x)
        boxes = self.p.boxes.get(x, [])
        cabled = [b for b in boxes if b["cable"] == "installed"]
        blocked = sum(b["status"] == "blocked" for b in self.p.buildings.get(x, []))
        t = self.pretest.get(x)
        return {
            **s,
            "need_cores": s["buildings"] - s["no_cores"],
            "typed_m": sum(b["actual"] or 0 for b in cabled if b["actual"] is not None),
            "diff_m": sum(b["diff"] or 0 for b in cabled if b["diff"] is not None),
            "left_m": s["design_m"] - s["design_m_done"],
            "blocked": blocked,
            "pretest": STATE_AR.get(t["state"], "") if t else "—",
            "pretest_fill": {"Passed": GREEN, "Has fails": RED, "Incomplete": AMBER}.get(t["state"], GREY) if t else None,
        }


COLS = [("العمارة / البوكس", 17), ("الاسم / الدور", 16), ("النوع", 13), ("حالة الكور", 14), ("فتحات الكور", 9),
        ("البوكس", 10), ("الكابل", 10), ("كابل الرسمة (م)", 11), ("الكابل الفعلي (م)", 11), ("الفرق (م)", 9),
        ("ملاحظات / المشاكل", 46)]
W = len(COLS)
DARK, BUILDING = "334155", "E0ECFB"


def _row(ws, r, values, fill=None, bold=False, height=None):
    for i, v in enumerate(values, start=1):
        _put(ws, r, i, v, fill, bold, align="right" if i in (2, 11) else "center")
    if height:
        ws.row_dimensions[r].height = height


def _band(ws, r, text, fill=DARK, color="FFFFFF", size=11):
    """A full-width line: X title, group title, section title."""
    for c in range(1, W + 1):
        cell = ws.cell(row=r, column=c)
        cell.fill = _fill(fill)
        cell.border = BORDER
    cell = ws.cell(row=r, column=1, value=text)
    cell.font = _font(True, color, size)
    cell.alignment = Alignment(horizontal="right", vertical="center")
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=W)
    ws.row_dimensions[r].height = 22


def _head(ws, r, names):
    for c, name in enumerate(names, start=1):
        cell = ws.cell(row=r, column=c, value=name)
        cell.font = _font(True, "FFFFFF")
        cell.fill = _fill(NAVY)
        cell.border = BORDER
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[r].height = 32


def _box_line(ws, r, d):
    bt, bf = BOX_AR.get(d["status"], BOX_AR[None])
    ct, cf = CABLE_AR.get(d["cable"], CABLE_AR[None])
    assumed = d["cable"] == "installed" and d["actual"] is None
    actual = d["used"] if d["cable"] == "installed" else d["actual"]
    vals = ["   " + d["name"], d["floor"], d["kind"], None, None, bt, ct, d["design"], actual, d["diff"], d["note"]]
    for i, v in enumerate(vals, start=1):
        fill = bf if i == 6 else cf if i == 7 else AMBER if i == 10 and v else None
        _put(ws, r, i, v, fill, align="right" if i in (1, 2, 11) else "center",
             color=MUTED if i == 9 and assumed else INK, italic=i == 9 and assumed)


def _write(ws, c: "Contractor", labels, heading, title, totals_only=False):
    """Totals for labels, then (unless totals_only) X by X, building by building with its boxes
    under it, then the open problems and the pretest readings."""
    one = len(labels) == 1
    for i, (_name, width) in enumerate(COLS, start=1):
        ws.column_dimensions[get_column_letter(i)].width = width
    _title(ws, heading, f"{title} · {date.today().isoformat()}", W)

    # ---- totals
    r = 4
    _band(ws, r, "الملخص", NAVY)
    r += 1
    _head(ws, r, ["X", "العماير", "الكور خلصت", "فتحات الكور", "البوكسات اتركبت", "الكابلات اتركبت",
                  "متر الرسمة (للي اتركب)", "المتر الفعلي", "الفرق (م)", "المتبقي من الرسمة (م)", "مشاكل · Pretest"])
    tot = {k: 0 for k in ("buildings", "cores_done", "need_cores", "cores", "boxes", "boxes_in", "cables_in",
                          "design_m_done", "actual_m", "left_m", "problems", "blocked")}
    first_sum = r + 1
    for x in labels:
        s = c.row(x)
        r += 1
        probs = s["problems"] + s["blocked"]
        vals = [x, s["buildings"], f"{s['cores_done']} / {s['need_cores']}  ({_pct(s['cores_done'], s['need_cores']):.0%})",
                s["cores"], f"{s['boxes_in']} / {s['boxes']}  ({_pct(s['boxes_in'], s['boxes']):.0%})",
                f"{s['cables_in']} / {s['boxes']}  ({_pct(s['cables_in'], s['boxes']):.0%})",
                s["design_m_done"], s["actual_m"], s["actual_m"] - s["design_m_done"], s["left_m"],
                f"{probs} مشكلة · Pretest {s['pretest']}" if probs else f"Pretest {s['pretest']}"]
        for i, v in enumerate(vals, start=1):
            fill = (RED if probs else s["pretest_fill"]) if i == 11 else None
            _put(ws, r, i, v, fill, bold=i == 1, fmt="#,##0" if i in (7, 8, 9, 10) else None,
                 align="right" if i == 11 else "center")
        for k in tot:
            tot[k] += s[k]
    if not one:
        r += 1
        vals = ["الإجمالي", tot["buildings"], f"{tot['cores_done']} / {tot['need_cores']}  ({_pct(tot['cores_done'], tot['need_cores']):.0%})",
                tot["cores"], f"{tot['boxes_in']} / {tot['boxes']}  ({_pct(tot['boxes_in'], tot['boxes']):.0%})",
                f"{tot['cables_in']} / {tot['boxes']}  ({_pct(tot['cables_in'], tot['boxes']):.0%})",
                tot["design_m_done"], tot["actual_m"], tot["actual_m"] - tot["design_m_done"], tot["left_m"],
                f"{tot['problems'] + tot['blocked']} مشكلة"]
        for i, v in enumerate(vals, start=1):
            _put(ws, r, i, v, BLUE, True, fmt="#,##0" if i in (7, 8, 9, 10) else None, align="right" if i == 11 else "center")
    del first_sum

    if totals_only:
        return

    # ---- the work, X by X
    r += 2
    _head(ws, r, [n for n, _w in COLS])
    ws.print_title_rows = f"{r}:{r}"
    for x in labels:
        s = c.row(x)
        r += 1
        _band(ws, r, f"{x}  ·  {s['buildings']} عمارة  ·  الكور {s['cores_done']}/{s['need_cores']}  ·  "
                     f"بوكسات {s['boxes_in']}/{s['boxes']}  ·  كابلات {s['cables_in']}/{s['boxes']}  ·  "
                     f"فعلي {s['actual_m']:,} م من {s['design_m_done']:,} م رسمة", size=12)
        placed = set()
        for b in c.p.buildings.get(x, []):
            own = b["own"]
            placed.update(d["key"] for d in own)
            cabled = [d for d in own if d["cable"] == "installed"]
            text, sfill = STATUS_TEXT.get(b["status"], (b["status"], None))
            notes = " · ".join(filter(None, [", ".join(c.issues(b["rmsid"])), b["note"]]))
            if not own and b["served_by"]:
                notes = " · ".join(filter(None, ["بتتخدم من " + ", ".join(b["served_by"]), notes]))
            boxes_in = sum(d["status"] == "installed" for d in own)
            design = sum(d["design"] or 0 for d in own)
            used = sum(d["used"] or 0 for d in cabled)
            r += 1
            vals = [b["rmsid"], b["name"], " · ".join(filter(None, [f"{b['floors']} أدوار" if b["floors"] else "", f"PON {b['pon']}" if b["pon"] else ""])), text,
                    b["cores"] if b["status"] in DONE else None,
                    f"{boxes_in} / {len(own)}" if own else "—", f"{len(cabled)} / {len(own)}" if own else "—",
                    design or None, used or None, (used - sum(d["design"] or 0 for d in cabled)) if cabled else None, notes]
            for i, v in enumerate(vals, start=1):
                fill = sfill if i == 4 else RED if i == 11 and b["status"] == "blocked" else BUILDING
                if i in (6, 7) and own:
                    n = boxes_in if i == 6 else len(cabled)
                    fill = GREEN if n == len(own) else AMBER if n else BUILDING
                _put(ws, r, i, v, fill, bold=i in (1, 5), align="right" if i in (1, 2, 11) else "center")
            for d in own:
                r += 1
                _box_line(ws, r, d)
        rest = [d for d in c.p.boxes.get(x, []) if d["key"] not in placed]
        if rest:
            r += 1
            _band(ws, r, "هابات وكلوجرات وبوكسات برا العماير", GREY, INK, 10)
            for d in rest:
                r += 1
                _box_line(ws, r, d)
                if d["building"]:
                    ws.cell(row=r, column=2, value=f"{d['floor']} · {d['building']}" if d["floor"] else d["building"])

    # ---- open problems
    problems = []
    for x in labels:
        for b in c.p.buildings.get(x, []):
            if b["status"] == "blocked":
                problems.append([b["rmsid"], x, "عمارة", " · ".join(filter(None, [", ".join(c.issues(b["rmsid"])), b["note"]])) or "—"])
        for d in c.p.boxes.get(x, []):
            for what, bad in (("بوكس", d["status"] == "problem"), ("كابل", d["cable"] == "problem")):
                if bad:
                    problems.append([d["name"], f"{x} · {d['building']}" if d["building"] else x, what, d["note"] or "—"])
    r += 2
    _band(ws, r, f"المشاكل المفتوحة ({len(problems)})", "B91C1C")
    if problems:
        r += 1
        _head(ws, r, ["العنصر", "X · العمارة", "النوع", "", "", "", "", "", "", "", "التفاصيل / السبب"])
        for item, where, what, why in problems:
            r += 1
            _row(ws, r, [item, where, what, None, None, None, None, None, None, None, why])
            ws.cell(row=r, column=3).fill = _fill(RED)
    else:
        r += 1
        ws.cell(row=r, column=1, value="مفيش مشاكل مفتوحة ✓").font = _font(True, "15803D")

    # ---- pretest
    tested = {x: t for x, t in c.pretest.items() if t["readings"]}
    if tested:
        r += 2
        _band(ws, r, f"Pretest  (ناجح = {PASS_MIN:g} أو أكتر)", NAVY)
        r += 1
        _head(ws, r, ["X · Fiber", "Port · Hub", "Links", "القراءة", "النتيجة", "", "", "", "", "", ""])
        for x, t in tested.items():
            for f in range(1, FIBERS + 1):
                p, v = fiber_plan(f), t["readings"].get(f)
                if v is None and f not in c.plans[x]["required"]:
                    continue
                r += 1
                res = "" if v is None else "Pass" if v >= PASS_MIN else "Fail"
                _row(ws, r, [f"{x} · F{f}", f"P{p['port']} · H{p['hub']}" if p["port"] else "Spare", p["links"], v,
                             res or "لسه", None, None, None, None, None, None])
                ws.cell(row=r, column=5).fill = _fill(GREEN if res == "Pass" else RED if res else AMBER)

    r += 2
    ws.cell(row=r, column=1, value="المتر الفعلي = الطول اللي اتكتب في الموقع؛ الكابل اللي اتعلّم «اتركب» من غير طول "
                                   "بيتحسب بطول الرسمة (مكتوب رمادي مايل).").font = _font(color=MUTED, italic=True, size=9)


def contractor_workbook(drawing, cores=None, installs=None, pretest=None, xs=None, title="") -> bytes:
    """One X: one sheet with everything. Several / all X: a totals sheet, then one full sheet per X."""
    c = Contractor(drawing, cores, installs, pretest, xs)
    if not c.labels:
        raise ValueError("no such X-Box in this drawing")
    wb = Workbook()
    if len(c.labels) == 1:
        x = c.labels[0]
        _write(_sheet(wb, x, first=True), c, [x], f"تقرير {x} — الكور والبوكسات والكابلات", title)
    else:
        _write(_sheet(wb, "الملخص", first=True), c, c.labels, "تقرير كل الـ X — الملخص", title, totals_only=True)
        for x in c.labels:
            _write(_sheet(wb, x[:31]), c, [x], f"تقرير {x} — الكور والبوكسات والكابلات", title)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_contractor_excel(path: str, cores=None, installs=None, pretest=None, xs=None, title="") -> bytes:
    from .report import load_fixed
    return contractor_workbook(load_fixed(path), cores, installs, pretest, xs, title)
