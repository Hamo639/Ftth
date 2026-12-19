"""Contractor sheet: what was built on one X-Box (or all), ready to hand to the contractor.

    Summary   الملخص     totals: buildings with cores opened, cores count, boxes and cables
                          installed, cable metres actual vs drawing, problems, pretest
    Buildings العماير     a row per building: cores, boxes / cables installed, metres, problems
    Boxes     البوكسات    a row per box: box installed?, cable installed?, drawing vs actual length
    Problems  المشاكل     every open problem: building, box or cable, with the reason written on site
    Pretest               the readings of the X-Box fibers (when any were recorded)

Sheets are right-to-left in Arabic, with plain values (no formulas), filters and print setup.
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


SUM_COLS = [("X", 8), ("العماير", 9), ("الكور خلصت", 10), ("لا يتم فتح كور", 10), ("نسبة الكور", 11), ("فتحات الكور", 10),
            ("البوكسات", 9), ("اتركب", 8), ("نسبة البوكسات", 11), ("الكابلات اتركبت", 10), ("نسبة الكابلات", 11),
            ("متر الرسمة للي اتركب", 12), ("المتر الفعلي", 11), ("الفرق (م)", 9), ("المتبقي من الرسمة (م)", 12),
            ("مشاكل بوكس/كابل", 10), ("عماير فيها مشكلة", 10), ("Pretest", 10)]


def _summary(ws, c: Contractor, title, one):
    label = c.labels[0] if one else "كل الـ X"
    _title(ws, f"تقرير المقاول — {label}", f"{title} · {date.today().isoformat()}", len(SUM_COLS))
    r = 4
    if one:  # the X at a glance
        s = c.row(c.labels[0])
        tiles = [
            ("عماير الكور خلصت", f"{s['cores_done']} / {s['need_cores']}", _pct(s["cores_done"], s["need_cores"])),
            ("فتحات الكور (إجمالي)", s["cores"], None),
            ("البوكسات اتركبت", f"{s['boxes_in']} / {s['boxes']}", _pct(s["boxes_in"], s["boxes"])),
            ("الكابلات اتركبت", f"{s['cables_in']} / {s['boxes']}", _pct(s["cables_in"], s["boxes"])),
            ("متر الكابل الفعلي", f"{s['actual_m']:,} م", None),
            ("متر الرسمة لنفس الكابلات", f"{s['design_m_done']:,} م", None),
            ("الفرق (فعلي − رسمة)", f"{s['actual_m'] - s['design_m_done']:+,} م", None),
            ("المتبقي من كابلات الرسمة", f"{s['left_m']:,} م", None),
            ("مشاكل (بوكس / كابل / عمارة)", s["problems"] + s["blocked"], None),
            ("Pretest", s["pretest"], None),
        ]
        for name, value, pct in tiles:
            _put(ws, r, 1, name, GREY, True, align="right")
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=3)
            _put(ws, r, 4, value, bold=True, color="B91C1C" if name.startswith("مشاكل") and value else NAVY)
            ws.merge_cells(start_row=r, start_column=4, end_row=r, end_column=5)
            if pct is not None:
                _put(ws, r, 6, pct, fmt="0%", bold=True)
                _bar(ws, f"F{r}")
            r += 1
        r += 1
    _header(ws, r, SUM_COLS)
    tot = {}
    for x in c.labels:
        r += 1
        s = c.row(x)
        vals = [x, s["buildings"], s["cores_done"], s["no_cores"], _pct(s["cores_done"], s["need_cores"]), s["cores"],
                s["boxes"], s["boxes_in"], _pct(s["boxes_in"], s["boxes"]), s["cables_in"], _pct(s["cables_in"], s["boxes"]),
                s["design_m_done"], s["actual_m"], s["actual_m"] - s["design_m_done"], s["left_m"], s["problems"], s["blocked"],
                s["pretest"]]
        for i, v in enumerate(vals, start=1):
            fill = s["pretest_fill"] if i == 18 else ("FEE2E2" if i in (16, 17) and v else None)
            _put(ws, r, i, v, fill, bold=i == 1, fmt="0%" if i in (5, 9, 11) else "#,##0" if i in (12, 13, 14, 15) else None)
        for k in ("buildings", "cores_done", "no_cores", "cores", "boxes", "boxes_in", "cables_in", "design_m_done",
                  "actual_m", "left_m", "problems", "blocked", "need_cores"):
            tot[k] = tot.get(k, 0) + s[k]
    first = r - len(c.labels) + 1
    for col in "EIK":
        _bar(ws, f"{col}{first}:{col}{r}")
    if len(c.labels) > 1:
        r += 1
        vals = ["الإجمالي", tot["buildings"], tot["cores_done"], tot["no_cores"], _pct(tot["cores_done"], tot["need_cores"]),
                tot["cores"], tot["boxes"], tot["boxes_in"], _pct(tot["boxes_in"], tot["boxes"]), tot["cables_in"],
                _pct(tot["cables_in"], tot["boxes"]), tot["design_m_done"], tot["actual_m"],
                tot["actual_m"] - tot["design_m_done"], tot["left_m"], tot["problems"], tot["blocked"], ""]
        for i, v in enumerate(vals, start=1):
            _put(ws, r, i, v, BLUE, True, fmt="0%" if i in (5, 9, 11) else "#,##0" if i in (12, 13, 14, 15) else None)
    r += 2
    ws.cell(row=r, column=1, value="المتر الفعلي = الطول اللي اتكتب في الموقع؛ لو الكابل اتعلّم «اتركب» من غير طول بيتحسب بطول الرسمة.") \
        .font = _font(color=MUTED, italic=True, size=9)


B_COLS = [("X", 7), ("رقم العمارة", 15), ("الاسم / العنوان", 22), ("الأدوار", 7), ("البوكسات", 8), ("حالة الكور", 14),
          ("فتحات الكور", 9), ("البوكسات اتركبت", 10), ("الكابلات اتركبت", 10), ("كابل الرسمة (م)", 10),
          ("الكابل الفعلي (م)", 10), ("الفرق (م)", 8), ("مشاكل", 8), ("ملاحظات / سبب المشكلة", 40)]


def _buildings(ws, c: Contractor):
    _title(ws, "العماير", "حالة الكور والبوكسات والكابلات لكل عمارة", len(B_COLS))
    _header(ws, 4, B_COLS)
    r = 4
    for x in c.labels:
        for b in c.p.buildings.get(x, []):
            own = b["own"]
            cabled = [d for d in own if d["cable"] == "installed"]
            problems = sum(d["status"] == "problem" or d["cable"] == "problem" for d in own) + (b["status"] == "blocked")
            text, fill = STATUS_TEXT.get(b["status"], (b["status"], None))
            notes = " · ".join(filter(None, [", ".join(c.issues(b["rmsid"])), b["note"]]
                                      + [f"{d['name']}: {d['note']}" for d in own if d["note"]]))
            if not own and b["served_by"]:
                notes = " · ".join(filter(None, ["بتتخدم من " + ", ".join(b["served_by"]), notes]))
            design = sum(d["design"] or 0 for d in own)
            used = sum(d["used"] or 0 for d in cabled)
            r += 1
            vals = [x, b["rmsid"], b["name"], b["floors"], len(own), text, b["cores"] if b["status"] in DONE else None,
                    f"{sum(d['status'] == 'installed' for d in own)} / {len(own)}" if own else "—",
                    f"{len(cabled)} / {len(own)}" if own else "—", design or None, used or None,
                    (used - sum(d["design"] or 0 for d in cabled)) if cabled else None, problems or None, notes]
            for i, v in enumerate(vals, start=1):
                f = fill if i == 6 else RED if i == 13 and v else None
                if i in (8, 9) and own:
                    done = sum((d["status"] if i == 8 else d["cable"]) == "installed" for d in own)
                    f = GREEN if done == len(own) else AMBER if done else None
                _put(ws, r, i, v, f, bold=i == 2, align="right" if i in (3, 14) else "center")
    ws.auto_filter.ref = f"A4:{get_column_letter(len(B_COLS))}{max(r, 5)}"


X_COLS = [("X", 7), ("البوكس", 12), ("العمارة", 15), ("الدور", 7), ("النوع", 14), ("البوكس", 9), ("الكابل", 9),
          ("طول الرسمة (م)", 10), ("الطول الفعلي (م)", 10), ("الفرق (م)", 8), ("ملاحظة", 40)]


def _boxes(ws, c: Contractor):
    _title(ws, "البوكسات والكابلات", "كل بوكس: اتركب؟ والكابل اللي بيغذيه اتركب؟ وطوله في الرسمة والفعلي", len(X_COLS))
    _header(ws, 4, X_COLS)
    r = 4
    for x in c.labels:
        for d in c.p.boxes.get(x, []):
            r += 1
            bt, bf = BOX_AR.get(d["status"], BOX_AR[None])
            ct, cf = CABLE_AR.get(d["cable"], CABLE_AR[None])
            assumed = d["cable"] == "installed" and d["actual"] is None
            vals = [x, d["name"], d["building"], d["floor"], d["kind"], bt, ct, d["design"],
                    d["used"] if d["cable"] == "installed" else d["actual"], d["diff"], d["note"]]
            for i, v in enumerate(vals, start=1):
                f = bf if i == 6 else cf if i == 7 else (AMBER if i == 10 and v else None)
                _put(ws, r, i, v, f, bold=i == 2, align="right" if i == 11 else "center",
                     color=MUTED if i == 9 and assumed else INK, italic=i == 9 and assumed)
    ws.auto_filter.ref = f"A4:{get_column_letter(len(X_COLS))}{max(r, 5)}"


P_COLS = [("X", 7), ("النوع", 10), ("العنصر", 16), ("العمارة", 15), ("التفاصيل / السبب", 60)]


def _problems(ws, c: Contractor):
    _title(ws, "المشاكل", "كل مشكلة مفتوحة على العماير والبوكسات والكابلات", len(P_COLS))
    _header(ws, 4, P_COLS)
    r = 4
    for x in c.labels:
        for b in c.p.buildings.get(x, []):
            if b["status"] == "blocked":
                r += 1
                for i, v in enumerate([x, "عمارة", b["rmsid"], b["rmsid"],
                                       " · ".join(filter(None, [", ".join(c.issues(b["rmsid"])), b["note"]])) or "—"], 1):
                    _put(ws, r, i, v, RED if i == 2 else None, align="right" if i == 5 else "center")
        for d in c.p.boxes.get(x, []):
            for what, bad in (("بوكس", d["status"] == "problem"), ("كابل", d["cable"] == "problem")):
                if bad:
                    r += 1
                    for i, v in enumerate([x, what, d["name"], d["building"], d["note"] or "—"], 1):
                        _put(ws, r, i, v, RED if i == 2 else None, align="right" if i == 5 else "center")
    if r == 4:
        ws.cell(row=5, column=1, value="مفيش مشاكل مفتوحة ✓").font = _font(True, "15803D")
    ws.auto_filter.ref = f"A4:E{max(r, 5)}"


T_COLS = [("X", 7), ("Fiber", 8), ("Port", 7), ("Hub", 7), ("Links", 9), ("القراءة", 9), ("النتيجة", 9), ("مطلوبة؟", 9)]


def _pretest(ws, c: Contractor):
    _title(ws, "Pretest", f"ناجح = {PASS_MIN} أو أكتر", len(T_COLS))
    _header(ws, 4, T_COLS)
    r = 4
    for x, s in c.pretest.items():
        need = set(c.plans[x]["required"])
        for f in range(1, FIBERS + 1):
            p, v = fiber_plan(f), s["readings"].get(f)
            r += 1
            res = "" if v is None else "Pass" if v >= PASS_MIN else "Fail"
            vals = [x, f"F{f}", f"P{p['port']}" if p["port"] else "Spare", f"H{p['hub']}" if p["hub"] else "", p["links"],
                    v, res, "نعم" if f in need else "لا"]
            for i, val in enumerate(vals, 1):
                fill = (GREEN if res == "Pass" else RED) if i == 7 and res else (AMBER if i == 6 and v is None and f in need else None)
                _put(ws, r, i, val, fill, color=MUTED if f not in need else INK)


def contractor_workbook(drawing, cores=None, installs=None, pretest=None, xs=None, title="") -> bytes:
    c = Contractor(drawing, cores, installs, pretest, xs)
    if not c.labels:
        raise ValueError("no such X-Box in this drawing")
    wb = Workbook()
    _summary(_sheet(wb, "الملخص", first=True), c, title, len(c.labels) == 1)
    _buildings(_sheet(wb, "العماير"), c)
    _boxes(_sheet(wb, "البوكسات والكابلات"), c)
    _problems(_sheet(wb, "المشاكل"), c)
    if any(s["tested"] or s["readings"] for s in c.pretest.values()):
        _pretest(_sheet(wb, "Pretest"), c)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_contractor_excel(path: str, cores=None, installs=None, pretest=None, xs=None, title="") -> bytes:
    from .report import load_fixed
    return contractor_workbook(load_fixed(path), cores, installs, pretest, xs, title)
