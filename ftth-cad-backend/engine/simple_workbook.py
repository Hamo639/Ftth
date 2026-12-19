"""Easy-to-read versions of the X report and the materials sheet.

Big numbers on top, one calm table under them: a row per building (no box rows), soft colours,
striped rows, large text. The detailed versions (contractor_workbook / materials_workbook) keep
every box and every column; these keep what you read at a glance.

    report     one X: one sheet  ·  all X: a summary sheet + one sheet per X
    materials  one X: one sheet  ·  all X: a summary sheet + one sheet per X
"""
from __future__ import annotations

from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .contractor_workbook import DONE, Contractor
from .materials_workbook import _word, _x_order, collect

FONT = "Calibri"
INK, SOFT_INK, MUTED, NAVY = "1F2937", "475569", "94A3B8", "1E3A8A"
STRIPE, HEAD = "F8FAFC", "EEF2F7"
LINE = Side(style="thin", color="E2E8F0")
ROW = Border(bottom=LINE)
# soft background + dark text of the same colour: readable, never loud
TONE = {
    "green": ("DCFCE7", "166534"), "amber": ("FEF3C7", "92400E"), "red": ("FEE2E2", "991B1B"),
    "grey": ("F1F5F9", "475569"), "blue": ("DBEAFE", "1E40AF"), "violet": ("EDE9FE", "5B21B6"),
}
CORE_TONE = {"done": ("خلصت ✓", "green"), "duct": ("خلصت بمواسير ✓", "blue"), "in_progress": ("شغالة", "amber"),
             "blocked": ("مشكلة", "red"), "no_cores": ("لا يتم فتح كور", "violet"), "not_started": ("لسه", "grey")}


def _font(bold=False, color=INK, size=12, italic=False):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic)


def _fill(c):
    return PatternFill("solid", start_color=c, end_color=c)


def _sheet(wb, title, widths, first=False):
    ws = wb.active if first else wb.create_sheet()
    ws.title = title[:31]
    ws.sheet_view.rightToLeft = True
    ws.sheet_view.showGridLines = False
    ws.sheet_view.zoomScale = 110
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    return ws


def _title(ws, text, sub, width):
    ws.cell(row=1, column=1, value=text).font = _font(True, NAVY, 20)
    ws.cell(row=2, column=1, value=sub).font = _font(color=MUTED, size=11)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=width)
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=width)
    ws.row_dimensions[1].height = 34
    ws.row_dimensions[2].height = 20


def _cards(ws, row, cards):
    """Big numbers: [(label, value, sub, tone)], each card two columns wide."""
    for k, (label, value, sub, tone) in enumerate(cards):
        c = 1 + 2 * k
        bg, fg = TONE[tone] if tone else ("F8FAFC", NAVY)
        for r in (row, row + 1, row + 2):
            for cc in (c, c + 1):
                ws.cell(row=r, column=cc).fill = _fill(bg)
            ws.merge_cells(start_row=r, start_column=c, end_row=r, end_column=c + 1)
        ws.cell(row=row, column=c, value=label).font = _font(True, SOFT_INK, 11)
        ws.cell(row=row + 1, column=c, value=value).font = _font(True, fg, 22)
        ws.cell(row=row + 2, column=c, value=sub).font = _font(color=SOFT_INK, size=11)
        for r in (row, row + 1, row + 2):
            ws.cell(row=r, column=c).alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[row].height = 22
    ws.row_dimensions[row + 1].height = 34
    ws.row_dimensions[row + 2].height = 22


def _header(ws, row, names):
    for c, n in enumerate(names, start=1):
        cell = ws.cell(row=row, column=c, value=n)
        cell.font = _font(True, SOFT_INK, 12)
        cell.fill = _fill(HEAD)
        cell.border = Border(bottom=Side(style="medium", color="CBD5E1"))
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[row].height = 30
    ws.freeze_panes = ws.cell(row=row + 1, column=1)
    ws.print_title_rows = f"{row}:{row}"


def _line(ws, row, values, tones=None, bold=(), stripe=False, text_cols=()):
    tones = tones or {}
    for c, v in enumerate(values, start=1):
        cell = ws.cell(row=row, column=c, value=v)
        tone = tones.get(c)
        if tone:
            bg, fg = TONE[tone]
            cell.fill = _fill(bg)
            cell.font = _font(True, fg)
        else:
            if stripe:
                cell.fill = _fill(STRIPE)
            cell.font = _font(c in bold, INK if c in bold else SOFT_INK if c in text_cols else INK)
        cell.border = ROW
        cell.alignment = Alignment(horizontal="right" if c in text_cols else "center", vertical="center",
                                   wrap_text=c in text_cols)
    ws.row_dimensions[row].height = 24


def _frac_tone(done, total):
    if not total:
        return None
    return "green" if done >= total else "amber" if done else "grey"


def _pct(a, b):
    return f"{round(100 * a / b)}%" if b else "—"


# ---------------------------------------------------------------- report
REPORT_W = [18, 10, 18, 10, 12, 12, 13, 46]
REPORT_HEAD = ["العمارة", "الأدوار", "الكور", "فتحات الكور", "البوكسات", "الكابلات", "متر الكابل الفعلي", "ملاحظات"]


def _report_x(ws, c: Contractor, x, title):
    s = c.row(x)
    probs = s["problems"] + s["blocked"]
    _title(ws, f"{x} — ملخص الشغل", f"{title} · {date.today().isoformat()}", len(REPORT_W))
    _cards(ws, 4, [
        ("الكور", f"{s['cores_done']} / {s['need_cores']}", f"{_pct(s['cores_done'], s['need_cores'])} · {s['cores']} فتحة", _frac_tone(s["cores_done"], s["need_cores"])),
        ("البوكسات", f"{s['boxes_in']} / {s['boxes']}", _pct(s["boxes_in"], s["boxes"]), _frac_tone(s["boxes_in"], s["boxes"])),
        ("الكابلات", f"{s['cables_in']} / {s['boxes']}", f"{s['actual_m']:,} م فعلي", _frac_tone(s["cables_in"], s["boxes"])),
        ("المشاكل", probs, f"Pretest: {s['pretest']}", "red" if probs else "green"),
    ])
    ws.cell(row=8, column=1, value=f"متر الكابل: {s['actual_m']:,} م فعلي من {s['design_m_done']:,} م في الرسمة للي اتركب "
                                   f"(فرق {s['actual_m'] - s['design_m_done']:+,} م) · المتبقي من الرسمة {s['left_m']:,} م") \
        .font = _font(color=SOFT_INK, size=11)
    ws.merge_cells(start_row=8, start_column=1, end_row=8, end_column=len(REPORT_W))
    r = 10
    _header(ws, r, REPORT_HEAD)
    for k, b in enumerate(c.p.buildings.get(x, [])):
        own = b["own"]
        cabled = [d for d in own if d["cable"] == "installed"]
        boxes_in = sum(d["status"] == "installed" for d in own)
        text, tone = CORE_TONE.get(b["status"], (b["status"], "grey"))
        notes = [", ".join(c.issues(b["rmsid"])), b["note"]]
        notes += [f"{d['name']}: {'البوكس' if d['status'] == 'problem' else 'الكابل'} مشكلة" + (f" ({d['note']})" if d["note"] else "")
                  for d in own if d["status"] == "problem" or d["cable"] == "problem"]
        if not own and b["served_by"]:
            notes.append("بتتخدم من " + ", ".join(b["served_by"]))
        used = sum(d["used"] or 0 for d in cabled)
        r += 1
        has_problem = b["status"] == "blocked" or any(d["status"] == "problem" or d["cable"] == "problem" for d in own)
        _line(ws, r, [b["rmsid"], b["floors"] or "", text, b["cores"] if b["status"] in DONE else "",
                      f"{boxes_in} / {len(own)}" if own else "—", f"{len(cabled)} / {len(own)}" if own else "—",
                      f"{used:,}" if used else "", " · ".join(filter(None, notes))],
              tones={3: tone, 5: _frac_tone(boxes_in, len(own)), 6: _frac_tone(len(cabled), len(own)),
                     **({8: "red"} if has_problem else {})},
              bold=(1,), stripe=k % 2 == 1, text_cols=(8,))
    ws.auto_filter.ref = f"A10:{get_column_letter(len(REPORT_W))}{max(r, 11)}"


def simple_report(drawing, cores=None, installs=None, pretest=None, xs=None, title="") -> bytes:
    c = Contractor(drawing, cores, installs, pretest, xs)
    if not c.labels:
        raise ValueError("no such X-Box in this drawing")
    wb = Workbook()
    if len(c.labels) == 1:
        _report_x(_sheet(wb, c.labels[0], REPORT_W, first=True), c, c.labels[0], title)
    else:
        widths = [12, 16, 12, 16, 16, 16, 12, 16]
        ws = _sheet(wb, "الملخص", widths, first=True)
        _title(ws, "كل الـ X — ملخص الشغل", f"{title} · {date.today().isoformat()}", len(widths))
        tot = {k: 0 for k in ("cores_done", "need_cores", "boxes_in", "boxes", "cables_in", "actual_m", "problems", "blocked")}
        for x in c.labels:
            for k in tot:
                tot[k] += c.row(x)[k]
        _cards(ws, 4, [
            ("الكور", f"{tot['cores_done']} / {tot['need_cores']}", _pct(tot["cores_done"], tot["need_cores"]), _frac_tone(tot["cores_done"], tot["need_cores"])),
            ("البوكسات", f"{tot['boxes_in']} / {tot['boxes']}", _pct(tot["boxes_in"], tot["boxes"]), _frac_tone(tot["boxes_in"], tot["boxes"])),
            ("الكابلات", f"{tot['cables_in']} / {tot['boxes']}", f"{tot['actual_m']:,} م فعلي", _frac_tone(tot["cables_in"], tot["boxes"])),
            ("المشاكل", tot["problems"] + tot["blocked"], "", "red" if tot["problems"] + tot["blocked"] else "green"),
        ])
        r = 9
        _header(ws, r, ["X", "الكور", "نسبة الكور", "البوكسات", "الكابلات", "متر الكابل الفعلي", "المشاكل", "Pretest"])
        for k, x in enumerate(c.labels):
            s = c.row(x)
            p = s["problems"] + s["blocked"]
            r += 1
            _line(ws, r, [x, f"{s['cores_done']} / {s['need_cores']}", _pct(s["cores_done"], s["need_cores"]),
                          f"{s['boxes_in']} / {s['boxes']}", f"{s['cables_in']} / {s['boxes']}", f"{s['actual_m']:,}", p or "", s["pretest"]],
                  tones={2: _frac_tone(s["cores_done"], s["need_cores"]), 4: _frac_tone(s["boxes_in"], s["boxes"]),
                         5: _frac_tone(s["cables_in"], s["boxes"]), **({7: "red"} if p else {})},
                  bold=(1,), stripe=k % 2 == 1)
        for x in c.labels:
            _report_x(_sheet(wb, x, REPORT_W), c, x, title)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


# ---------------------------------------------------------------- materials
MAT_W = [36, 12, 12, 12, 22]


def _item_ar(item: str) -> str:
    """'FAT 8 port · Sub box 70:30' -> 'بوكس Sub 70:30', 'Single-core FastConnect cable · 20 m' -> 'كابل 20 م'."""
    low = item.lower()
    if "cable" in low:
        size = item.rsplit("·", 1)[-1].replace("m", "").strip()
        return f"كابل {'QLC 4 core' if 'qlc' in low else 'Single-core'} · {size} م"
    if low.startswith("fat"):
        return "بوكس " + item.split("·", 1)[-1].replace("Sub box", "Sub").replace("End box", "End").strip()
    if low.startswith("hub"):
        return "هاب"
    if low.startswith("closure"):
        return "كلوجر " + item.split(" ", 1)[-1] if " " in item else "كلوجر"
    if low.startswith("x-box"):
        return "كابينة X-Box"
    return item


def _mat_x(ws, x, data, title):
    lines = sorted((ln for ln in data["lines"].values() if ln["tracked"]), key=lambda ln: ln["order"])
    need = sum(ln["need"] for ln in lines)
    done = sum(ln["done"] for ln in lines)
    boxes = [ln for ln in lines if ln["group"] == "box"]
    cables = [ln for ln in lines if ln["group"] == "cable"]
    _title(ws, f"{x} — الماتريال", f"{title} · {date.today().isoformat()} · اللي اتركب من تعليمات الموقع", len(MAT_W))
    nb, db = sum(ln["need"] for ln in boxes), sum(ln["done"] for ln in boxes)
    nc, dc = sum(ln["need"] for ln in cables), sum(ln["done"] for ln in cables)
    _cards(ws, 4, [("الإنجاز", _pct(done, need), f"{done} من {need} قطعة", _frac_tone(done, need)),
                   ("البوكسات", f"{db} / {nb}", f"ناقص {nb - db}" if nb - db else "تم ✓", _frac_tone(db, nb))])
    r = 8
    _header(ws, r, ["الصنف", "المطلوب", "اتركب", "الناقص", "الحالة"])
    for k, ln in enumerate(lines):
        left = max(ln["need"] - ln["done"], 0)
        word = _word(ln["item"])
        state, tone = ("تم ✓", "green") if not left else (f"ناقص {left} {word}", "amber") if ln["done"] else (f"لسه", "grey")
        if ln["problem"]:
            state += f" · {ln['problem']} مشكلة"
            tone = "red"
        r += 1
        _line(ws, r, [_item_ar(ln["item"]), ln["need"], ln["done"], left or "", state], tones={5: tone},
              bold=(1, 2), stripe=k % 2 == 1, text_cols=(1,))
    r += 2
    ws.cell(row=r, column=1, value=f"الكابلات: {dc} من {nc} قطعة · متر الرسمة {data['m']['design']:,.0f} م · "
                                   f"المتر الفعلي المركّب {data['m']['actual']:,.0f} م").font = _font(color=SOFT_INK, size=11)


def simple_materials(drawing, installs=None, xs=None, title="") -> bytes:
    data = collect(drawing, installs)
    labels = sorted((x for x in data if x.startswith("X")), key=_x_order)
    wanted = [x for x in (xs or []) if x]
    if wanted:
        labels = [x for x in labels if x in wanted]
        if not labels:
            raise ValueError("no such X-Box in this drawing")
    wb = Workbook()
    if len(labels) == 1:
        _mat_x(_sheet(wb, labels[0], MAT_W, first=True), labels[0], data[labels[0]], title)
    else:
        widths = [12, 16, 14, 14, 22]
        ws = _sheet(wb, "الملخص", widths, first=True)
        _title(ws, "كل الـ X — الماتريال", f"{title} · {date.today().isoformat()}", len(widths))
        r = 4
        _header(ws, r, ["X", "القطع المطلوبة", "اتركب", "الإنجاز", "الحالة"])
        for k, x in enumerate(labels):
            lines = [ln for ln in data[x]["lines"].values() if ln["tracked"]]
            need, done = sum(ln["need"] for ln in lines), sum(ln["done"] for ln in lines)
            tone = _frac_tone(done, need) or "grey"
            r += 1
            _line(ws, r, [x, need, done, _pct(done, need),
                          "تم ✓" if done >= need else f"ناقص {need - done} قطعة" if done else "لسه"],
                  tones={5: tone}, bold=(1,), stripe=k % 2 == 1)
        for x in labels:
            _mat_x(_sheet(wb, x, MAT_W), x, data[x], title)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_simple_report(path, cores=None, installs=None, pretest=None, xs=None, title=""):
    from .report import load_fixed
    return simple_report(load_fixed(path), cores, installs, pretest, xs, title)


def build_simple_materials(path, installs=None, xs=None, title=""):
    from .report import load_fixed
    return simple_materials(load_fixed(path), installs, xs, title)
