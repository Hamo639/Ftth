"""Materials sheet per X-Box: what the drawing needs, what is installed on site, what is missing.

Required comes from the drawing (boxes by product, FastConnect cables by length). Installed comes
from what the team ticked on the website / phone (box installed, cable installed), so nothing has
to be typed twice. One column is left to fill by hand: what was received from the store, and the
sheet works out what the contractor still holds.

    one X      one sheet
    all X      Summary sheet (per X: pieces needed / installed / %, state) + one sheet per X + Feeder
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.formatting.rule import DataBarRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .bom import BOX_ORDER, FEED_CABLE, _number, build_bom, owner_xbox, product

FONT = "Arial"
NAVY, INK, MUTED = "1E3A8A", "0F172A", "64748B"
GREEN, RED, AMBER, GREY, BLUE, INPUT = "DCFCE7", "FEE2E2", "FEF3C7", "F1F5F9", "DBEAFE", "FFFBEB"
THIN = Side(style="thin", color="CBD5E1")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
GROUP_AR = {"box": "بوكسات", "cable": "كابلات"}


def _font(bold=False, color=INK, size=10, italic=False):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic)


def _fill(c):
    return PatternFill("solid", start_color=c, end_color=c)


def _put(ws, r, c, v, fill=None, bold=False, color=INK, align="center", fmt=None):
    cell = ws.cell(row=r, column=c, value=v)
    cell.font = _font(bold, color)
    cell.border = BORDER
    cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=align == "right")
    if fill:
        cell.fill = _fill(fill)
    if fmt:
        cell.number_format = fmt
    return cell


def _sheet(wb, title, first=False):
    ws = wb.active if first else wb.create_sheet()
    ws.title = title[:31]
    ws.sheet_view.rightToLeft = True
    ws.sheet_view.showGridLines = False
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    return ws


def _x_order(label):
    m = re.fullmatch(r"X(\d+)", label or "")
    return (0, int(m[1])) if m else (1, label or "")


def _word(item: str) -> str:
    low = item.lower()
    if "cable" in low:
        return "كابل"
    if low.startswith("hub"):
        return "هاب"
    if low.startswith("closure"):
        return "كلوجر"
    if low.startswith("x-box"):
        return "كابينة"
    return "بوكس"


def _install(e):
    e = e if isinstance(e, dict) else {}
    cable = e.get("cableStatus", e.get("cable_status"))
    actual = e.get("cableActual", e.get("cable_actual"))
    try:
        actual = float(actual) if actual not in (None, "") else None
    except (TypeError, ValueError):
        actual = None
    return e.get("status"), cable, actual


def collect(drawing, installs) -> dict:
    """{x: {"lines": {(group, item): {...}}, "m": {...}}} from the drawing and what was installed."""
    installs = installs or {}
    out = defaultdict(lambda: {"lines": {}, "m": {"design": 0.0, "design_done": 0.0, "actual": 0.0}})
    for d in drawing.devices:
        if d.block not in BOX_ORDER:
            continue
        x = owner_xbox(d)
        status, cable, actual = _install(installs.get(f"{d.xbox}/{d.name}"))
        tracked = d.block != "X_BOX_8P"   # the cabinet is not ticked on site

        def line(group, item, order, code=""):
            ln = out[x]["lines"].setdefault((group, item), {"group": group, "item": item, "order": order, "code": set(),
                                                             "need": 0, "done": 0, "problem": 0, "tracked": tracked})
            if code:
                ln["code"].add(code)
            return ln

        name = product(d)
        ln = line("box", name, (0, BOX_ORDER.index(d.block), name), d.attribs.get("PRODUCTSPECIFICATION", "") or "")
        ln["need"] += 1
        ln["done"] += status == "installed"
        ln["problem"] += status == "problem"
        length = _number(d.attribs.get("CABLE_LENGTH"))
        if length and d.block in FEED_CABLE:
            cname, order = FEED_CABLE[d.block]
            size = int(length) if length == int(length) else length
            ln = line("cable", f"{cname} · {size} m", (1, order, length))
            ln["need"] += 1
            ln["done"] += cable == "installed"
            ln["problem"] += cable == "problem"
            m = out[x]["m"]
            m["design"] += length
            if cable == "installed":
                m["design_done"] += length
                m["actual"] += actual if actual is not None else length
    return out


COLS = [("النوع", 9), ("الصنف", 34), ("الكود", 18), ("المطلوب (الرسمة)", 11), ("اتركب", 9), ("مشاكل", 8),
        ("الباقي يتركب", 10), ("الإنجاز", 11), ("الحالة", 18), ("المستلم من المخزن", 12), ("مع المقاول (مستلم − مركب)", 14)]


def _status(need, done, word):
    left = need - done
    if need and left <= 0:
        return "تم ✓", GREEN
    if done == 0:
        return f"لسه ({need} {word})", GREY
    return f"ناقص {left} {word}", AMBER


def _x_sheet(ws, x, data, title):
    for i, (_n, w) in enumerate(COLS, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.cell(row=1, column=1, value=f"ماتريال {x} — المطلوب والمركّب والناقص").font = _font(True, NAVY, 16)
    ws.cell(row=2, column=1, value=f"{title} · {date.today().isoformat()} · «اتركب» من اللي اتعلّم في الموقع، "
                                   "و«المستلم من المخزن» بتكتبه بإيدك").font = _font(color=MUTED, italic=True)
    lines = sorted(data["lines"].values(), key=lambda ln: ln["order"])
    tracked = [ln for ln in lines if ln["tracked"]]
    need = sum(ln["need"] for ln in tracked)
    done = sum(ln["done"] for ln in tracked)
    m = data["m"]
    tiles = [("الإنجاز (قطع)", f"{done} / {need}", done / need if need else 0),
             ("بوكسات", f"{sum(ln['done'] for ln in tracked if ln['group'] == 'box')} / {sum(ln['need'] for ln in tracked if ln['group'] == 'box')}", None),
             ("كابلات", f"{sum(ln['done'] for ln in tracked if ln['group'] == 'cable')} / {sum(ln['need'] for ln in tracked if ln['group'] == 'cable')}", None),
             ("متر كابل الرسمة", f"{m['design']:,.0f} م", None),
             ("المتر الفعلي المركّب", f"{m['actual']:,.0f} م (رسمة {m['design_done']:,.0f})", None)]
    for k, (name, value, pct) in enumerate(tiles):
        col = 1 + k * 2
        ws.cell(row=4, column=col, value=name).font = _font(True, MUTED, 9)
        ws.cell(row=5, column=col, value=value).font = _font(True, NAVY, 13)
        if pct is not None:
            c = ws.cell(row=6, column=col, value=round(pct, 4))
            c.number_format = "0%"
            c.font = _font(True)
            ws.conditional_formatting.add(c.coordinate, DataBarRule(start_type="num", start_value=0, end_type="num",
                                                                     end_value=1, color="22C55E", showValue=True))
    top = 8
    for c, (n, _w) in enumerate(COLS, start=1):
        cell = ws.cell(row=top, column=c, value=n)
        cell.font = _font(True, "FFFFFF")
        cell.fill = _fill(NAVY)
        cell.border = BORDER
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[top].height = 34
    ws.freeze_panes = ws.cell(row=top + 1, column=1)
    r = top
    for ln in lines:
        r += 1
        word = _word(ln["item"])
        if ln["tracked"]:
            text, fill = _status(ln["need"], ln["done"], word)
            vals = [GROUP_AR[ln["group"]], ln["item"], ", ".join(sorted(ln["code"])), ln["need"], ln["done"],
                    ln["problem"] or None, max(ln["need"] - ln["done"], 0), ln["done"] / ln["need"] if ln["need"] else 0, text]
        else:
            fill = None
            vals = [GROUP_AR[ln["group"]], ln["item"], ", ".join(sorted(ln["code"])), ln["need"], "—", None, None, None, "—"]
        for i, v in enumerate(vals, start=1):
            _put(ws, r, i, v, fill if i == 9 else RED if i == 6 and v else BLUE if ln["group"] == "cable" and i == 1 else None,
                 bold=i in (4, 5), align="right" if i in (2, 9) else "center", fmt="0%" if i == 8 else None)
        _put(ws, r, 10, None, INPUT)
        _put(ws, r, 11, f'=IF(J{r}="","",J{r}-E{r})' if ln["tracked"] else None)
    ws.conditional_formatting.add(f"H{top + 1}:H{r}", DataBarRule(start_type="num", start_value=0, end_type="num",
                                                                   end_value=1, color="22C55E", showValue=True))
    ws.auto_filter.ref = f"A{top}:{get_column_letter(len(COLS))}{r}"
    return need, done


def materials_workbook(drawing, installs=None, xs=None, title="") -> bytes:
    data = collect(drawing, installs)
    labels = sorted((x for x in data if x.startswith("X")), key=_x_order)
    wanted = [x for x in (xs or []) if x]
    if wanted:
        labels = [x for x in labels if x in wanted]
        if not labels:
            raise ValueError("no such X-Box in this drawing")
    wb = Workbook()
    if len(labels) == 1:
        _x_sheet(_sheet(wb, labels[0], first=True), labels[0], data[labels[0]], title)
    else:
        summary = _sheet(wb, "الملخص", first=True)
        rows = [(x, *_x_sheet(_sheet(wb, x), x, data[x], title)) for x in labels]
        ws = summary
        ws.cell(row=1, column=1, value="ماتريال كل الـ X — المطلوب والمركّب").font = _font(True, NAVY, 16)
        ws.cell(row=2, column=1, value=f"{title} · {date.today().isoformat()}").font = _font(color=MUTED, italic=True)
        cols = [("X", 9), ("القطع المطلوبة", 13), ("اتركب", 10), ("الباقي", 10), ("الإنجاز", 14), ("الحالة", 18),
                ("متر الرسمة", 12), ("المتر الفعلي المركّب", 14)]
        for c, (n, w) in enumerate(cols, start=1):
            cell = ws.cell(row=4, column=c, value=n)
            cell.font = _font(True, "FFFFFF")
            cell.fill = _fill(NAVY)
            cell.border = BORDER
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            ws.column_dimensions[get_column_letter(c)].width = w
        r = 4
        tn = td = 0
        for x, need, done in rows:
            r += 1
            text, fill = _status(need, done, "قطعة")
            m = data[x]["m"]
            for i, v in enumerate([x, need, done, need - done, done / need if need else 0, text, round(m["design"]), round(m["actual"])], 1):
                _put(ws, r, i, v, fill if i == 6 else None, bold=i == 1, fmt="0%" if i == 5 else "#,##0" if i in (7, 8) else None)
            tn, td = tn + need, td + done
        r += 1
        for i, v in enumerate(["الإجمالي", tn, td, tn - td, td / tn if tn else 0, "", round(sum(data[x]["m"]["design"] for x in labels)),
                               round(sum(data[x]["m"]["actual"] for x in labels))], 1):
            _put(ws, r, i, v, BLUE, True, fmt="0%" if i == 5 else "#,##0" if i in (7, 8) else None)
        ws.conditional_formatting.add(f"E5:E{r}", DataBarRule(start_type="num", start_value=0, end_type="num",
                                                               end_value=1, color="22C55E", showValue=True))
        # feeder: from the drawing only (not ticked on site)
        feeder = [i for i in build_bom(drawing)["items"] if i["group"] == "Feeder"]
        if feeder:
            fs = _sheet(wb, "Feeder")
            fs.cell(row=1, column=1, value="الفيدر — من الرسمة").font = _font(True, NAVY, 16)
            for c, (n, w) in enumerate([("الصنف", 40), ("الوحدة", 8), ("الإجمالي", 12)] + [(x, 9) for x in labels], start=1):
                cell = fs.cell(row=3, column=c, value=n)
                cell.font = _font(True, "FFFFFF")
                cell.fill = _fill(NAVY)
                cell.border = BORDER
                fs.column_dimensions[get_column_letter(c)].width = w
            for k, it in enumerate(feeder, start=4):
                for i, v in enumerate([it["item"], it["unit"], it["total"]] + [it["per_x"].get(x) for x in labels], start=1):
                    _put(fs, k, i, v, align="right" if i == 1 else "center", fmt="#,##0.0" if it["unit"] == "m" and i > 2 else None)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_materials_excel(path: str, installs=None, xs=None, title="") -> bytes:
    from .report import load_fixed
    return materials_workbook(load_fixed(path), installs, xs, title)
