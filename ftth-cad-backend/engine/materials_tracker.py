"""Materials tracker: one sheet per X-Box with what the drawing needs and what was installed.

The team types the installed quantity in the yellow cells. Each line then says
"done", "1 cable missing" or "1 extra", every X-Box sheet shows how far it is (%), and the
Summary and Totals sheets add everything up. All results are formulas, so the file keeps
working as it is filled in.

Required quantities are the BOM as written on the drawing (each box counted in the X-Box
written on it). Feeder cable and closures belong to the area, not to one X-Box, so they get
their own sheet.
"""

from io import BytesIO

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule, DataBarRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from .bom import build_bom

FONT = "Arial"
NAVY, PURPLE = "1E3A8A", "7030A0"
INPUT_FILL = "FFF2CC"  # cells to type in
GROUP_FILL = {"Boxes": "FCE4D6", "Cables": "DDEBF7", "Feeder": "E2EFDA"}
GREEN, RED, AMBER, GREY = "C6EFCE", "FFC7CE", "FFEB9C", "F2F2F2"
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

# what one piece is called, for "ناقص 2 كابل"
UNIT_WORD = (("Cable", "كابل"), ("cable", "كابل"), ("FAT", "بوكس"), ("Closure", "كلوجر"),
             ("Hub", "هاب"), ("X-Box", "كابينة"))
GROUP_AR = {"Boxes": "بوكسات", "Cables": "كابلات", "Feeder": "فيدر"}

COLS = ["#", "Group\nالنوع", "Item\nالخامة", "Code", "Unit", "Required\nالمطلوب",
        "Installed\nالمركّب", "Counted\nالمحسوب", "Remaining\nالباقي", "Status\nالحالة", "Notes\nملاحظات"]
WIDTHS = [5, 11, 46, 22, 7, 12, 12, 11, 12, 20, 28]
FIRST = 9  # first item row on an X-Box sheet


def _f(bold=False, color="000000", size=10, italic=False):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic)


def _fill(color):
    return PatternFill("solid", start_color=color, end_color=color)


def _word(item: str, unit: str) -> str:
    if unit == "m":
        return "م"
    return next((ar for key, ar in UNIT_WORD if key in item), "قطعة")


def _status(req: str, inst: str, word: str) -> str:
    """'لسه' / 'تم ✓' / 'ناقص 2 كابل' / 'زيادة 1 كابل'"""
    return (f'=IF({inst}="","لسه",IF({inst}>{req},"زيادة "&({inst}-{req})&" {word}",'
            f'IF({inst}={req},"تم ✓","ناقص "&({req}-{inst})&" {word}")))')


def _header_row(ws, row):
    for c, (h, w) in enumerate(zip(COLS, WIDTHS), start=1):
        cell = ws.cell(row=row, column=c, value=h)
        cell.font = _f(bold=True, color="FFFFFF")
        cell.fill = _fill(NAVY)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.row_dimensions[row].height = 30


def _status_colors(ws, rng):
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'LEFT({rng.split(":")[0]},2)="تم"'], fill=_fill(GREEN)))
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'LEFT({rng.split(":")[0]},4)="ناقص"'], fill=_fill(RED)))
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'LEFT({rng.split(":")[0]},5)="زيادة"'], fill=_fill(AMBER)))


def _percent_bar(ws, rng):
    ws.conditional_formatting.add(rng, DataBarRule(start_type="num", start_value=0, end_type="num",
                                                   end_value=1, color="63BE7B", showValue=True))


def _item_sheet(wb, name: str, title: str, subtitle: str, lines: list[dict]) -> dict:
    """One sheet of tracked lines. Returns where its totals and each item's cells are."""
    ws = wb.create_sheet(name)
    ws.sheet_view.showGridLines = False
    last = FIRST + len(lines) - 1

    ws["A1"] = title
    ws["A1"].font = _f(bold=True, size=16, color=NAVY)
    ws["A2"] = subtitle
    ws["A2"].font = _f(italic=True, color="595959")
    ws["A3"] = "كل بوكس محسوب في المنطقة المكتوبة عليه في الرسمة."
    ws["A3"].font = _f(italic=True, color="595959", size=9)

    # progress block
    labels = [("A4", "Progress  نسبة الإنجاز"), ("D4", "Required  المطلوب"), ("F4", "Installed  المركّب (لحد المطلوب)"),
              ("H4", "Remaining  الباقي"), ("J4", "Lines done  البنود الخالصة")]
    for ref, text in labels:
        ws[ref] = text
        ws[ref].font = _f(bold=True, color="595959", size=9)
    ws["A5"] = f"=IF(SUM(F{FIRST}:F{last})=0,0,SUM(H{FIRST}:H{last})/SUM(F{FIRST}:F{last}))"
    ws["A5"].number_format = "0%"
    ws["A5"].font = _f(bold=True, size=22, color=NAVY)
    ws.merge_cells("A5:C5")
    ws["D5"] = f"=SUM(F{FIRST}:F{last})"
    ws["F5"] = f"=SUM(H{FIRST}:H{last})"
    ws["H5"] = f"=SUM(I{FIRST}:I{last})"
    done = f'(COUNTIF(J{FIRST}:J{last},"تم*")+COUNTIF(J{FIRST}:J{last},"زيادة*"))'  # extra = complete
    ws["J5"] = f'={done}&" / {len(lines)}"'
    for ref in ("D5", "F5", "H5", "J5"):
        ws[ref].font = _f(bold=True, size=14)
        ws[ref].number_format = "#,##0"
    ws["A6"] = f'=IF(H5=0,"✓ كل الخامات اتركبت",IF(F5=0,"لسه ماتركبش حاجة","ناقص "&H5&" قطعة في "&({len(lines)}-{done})&" بند"))'
    ws["A6"].font = _f(bold=True, color="C00000")
    ws.row_dimensions[5].height = 32
    _percent_bar(ws, "A5")

    _header_row(ws, FIRST - 1)
    cells = {}
    for i, line in enumerate(lines):
        r = FIRST + i
        req, inst = f"F{r}", f"G{r}"
        word = _word(line["item"], line["unit"])
        values = [i + 1, GROUP_AR.get(line["group"], line["group"]), line["item"], line["code"], line["unit"],
                  line["qty"], None, f'=IF({inst}="",0,MIN({inst},{req}))', f"={req}-H{r}",
                  _status(req, inst, word), None]
        for c, v in enumerate(values, start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.font = _f()
            cell.border = BORDER
            cell.alignment = Alignment(vertical="center", horizontal="left" if c in (3, 4, 11) else "center",
                                       wrap_text=c == 3)
        ws.cell(row=r, column=2).fill = _fill(GROUP_FILL.get(line["group"], GREY))
        ws.cell(row=r, column=7).fill = _fill(INPUT_FILL)
        ws.cell(row=r, column=11).fill = _fill(INPUT_FILL)
        for c in (6, 7, 8, 9):
            ws.cell(row=r, column=c).number_format = "#,##0.##" if line["unit"] == "m" else "#,##0"
        cells[(line["group"], line["item"])] = (r, line["unit"])

    total = last + 1
    ws.cell(row=total, column=3, value="Total  الإجمالي").font = _f(bold=True)
    for c in (6, 7, 8, 9):
        col = get_column_letter(c)
        cell = ws.cell(row=total, column=c, value=f"=SUM({col}{FIRST}:{col}{last})")
        cell.font = _f(bold=True)
        cell.number_format = "#,##0"
    for c in range(1, 12):
        ws.cell(row=total, column=c).border = Border(top=Side(style="medium", color=NAVY))

    _status_colors(ws, f"J{FIRST}:J{last}")
    ws.conditional_formatting.add(f"I{FIRST}:I{last}", CellIsRule(operator="greaterThan", formula=["0"],
                                                                  font=Font(name=FONT, bold=True, color="C00000")))
    dv = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True,
                        showErrorMessage=True, errorTitle="رقم بس", error="اكتب الكمية المركّبة كرقم (0 أو أكتر).")
    ws.add_data_validation(dv)
    dv.add(f"G{FIRST}:G{last}")

    ws.cell(row=total + 2, column=1,
            value="اكتب الكمية اللي اتركبت في الخانات الصفرا بس (المركّب). مثال: المطلوب 4 كابل واتركب 3 ← الحالة «ناقص 1 كابل».").font = _f(italic=True, color="595959")
    ws.cell(row=total + 3, column=1,
            value="«المحسوب» = المركّب لحد المطلوب بس (الزيادة مش بتعلّي النسبة). النسبة = المحسوب ÷ المطلوب لكل البنود.").font = _f(italic=True, color="595959")

    ws.freeze_panes = f"D{FIRST}"
    ws.auto_filter.ref = f"A{FIRST - 1}:K{last}"
    _fit(ws)
    ws.print_title_rows = f"{FIRST - 1}:{FIRST - 1}"
    return {"sheet": name, "cells": cells, "pct": "A5", "req": "D5", "inst": "F5", "rem": "H5",
            "lines": len(lines), "status": f"J{FIRST}:J{last}"}


def _fit(ws):
    """Print on A4 landscape, one page wide."""
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def _ref(sheet: str, cell: str) -> str:
    return f"'{sheet}'!{cell}"


def tracker_workbook(bom: dict, title: str = "") -> bytes:
    wb = Workbook()
    summary = wb.active
    summary.title = "Summary"

    xboxes = [x for x in bom["xboxes"] if x.startswith("X")]
    tracked = [i for i in bom["items"] if i["group"] in ("Boxes", "Cables")]
    feeder = [i for i in bom["items"] if i["group"] == "Feeder"]

    sheets = []
    for x in xboxes:
        lines = [{"group": i["group"], "item": i["item"], "code": i["code"], "unit": i["unit"], "qty": i["per_x"][x]}
                 for i in tracked if i["per_x"].get(x)]
        if lines:
            n_fat = sum(l["qty"] for l in lines if l["item"].startswith("FAT"))
            sheets.append((x, _item_sheet(wb, x, f"{x} — Materials  خامات {x}",
                                          f"{title} · {n_fat} FAT", lines)))
    feeder_sheet = None
    if feeder:
        lines = [{"group": i["group"], "item": i["item"], "code": i["code"], "unit": i["unit"],
                  "qty": round(i["total"], 1) if i["unit"] == "m" else i["total"]} for i in feeder]
        feeder_sheet = _item_sheet(wb, "Feeder", "Feeder — Materials  خامات الفيدر",
                                   f"{title} · Feeder cable in metres, closures in pieces", lines)

    # ---------- Summary ----------
    ws = summary
    ws.sheet_view.showGridLines = False
    ws["A1"] = "Materials tracker  متابعة الخامات"
    ws["A1"].font = _f(bold=True, size=18, color=NAVY)
    ws["A2"] = title
    ws["A2"].font = _f(italic=True, color="595959")
    ws["A3"] = "المطلوب من الرسمة، والمركّب بيتكتب في الشيت بتاع كل منطقة."
    ws["A3"].font = _f(italic=True, color="595959")
    ws["A4"] = "Overall progress  الإنجاز الكلي"
    ws["A4"].font = _f(bold=True, color="595959", size=9)
    heads = ["X-Box", "Lines\nالبنود", "Lines done\nالخالصة", "Required\nالمطلوب", "Installed\nالمركّب",
             "Remaining\nالباقي", "Progress\nالإنجاز", "State\nالحالة"]
    widths = [12, 10, 11, 12, 12, 12, 16, 16]
    top = 8
    for c, (h, w) in enumerate(zip(heads, widths), start=1):
        cell = ws.cell(row=top, column=c, value=h)
        cell.font = _f(bold=True, color="FFFFFF")
        cell.fill = _fill(NAVY)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.row_dimensions[top].height = 30
    all_sheets = sheets + ([("Feeder", feeder_sheet)] if feeder_sheet else [])
    for k, (label, s) in enumerate(all_sheets):
        r = top + 1 + k
        n = s["sheet"]
        st = _ref(n, s["status"])
        values = [label, s["lines"], f'=COUNTIF({st},"تم*")+COUNTIF({st},"زيادة*")',
                  f"={_ref(n, s['req'])}", f"={_ref(n, s['inst'])}", f"={_ref(n, s['rem'])}",
                  f"={_ref(n, s['pct'])}",
                  f'=IF(G{r}>=1,"خلصت ✓",IF(E{r}=0,"لسه","شغالة"))']
        for c, v in enumerate(values, start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.font = _f(bold=c == 1)
            cell.border = BORDER
            cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=1).hyperlink = f"#'{n}'!A1"
        ws.cell(row=r, column=1).font = Font(name=FONT, bold=True, color="0563C1", underline="single")
        ws.cell(row=r, column=7).number_format = "0%"
        for c in (4, 5, 6):
            ws.cell(row=r, column=c).number_format = "#,##0"
    last = top + len(all_sheets)
    x_last = top + len(sheets)  # the overall % covers X-Boxes and feeder alike, by quantity of pieces
    tot = last + 1
    ws.cell(row=tot, column=1, value="Total").font = _f(bold=True)
    for c in (2, 3, 4, 5, 6):
        col = get_column_letter(c)
        ws.cell(row=tot, column=c, value=f"=SUM({col}{top + 1}:{col}{x_last})").font = _f(bold=True)
        ws.cell(row=tot, column=c).number_format = "#,##0"
    ws.cell(row=tot, column=7, value=f"=IF(D{tot}=0,0,(D{tot}-F{tot})/D{tot})").number_format = "0.0%"
    ws.cell(row=tot, column=7).font = _f(bold=True)
    for c in range(1, 9):
        ws.cell(row=tot, column=c).border = Border(top=Side(style="medium", color=NAVY))
    ws.cell(row=tot + 1, column=1, value="الإجمالي من غير الفيدر، لأن الفيدر بالمتر وليه نسبته في سطره.").font = _f(italic=True, color="595959", size=9)

    ws["A5"] = f"=G{tot}"
    ws["A5"].number_format = "0.0%"
    ws["A5"].font = _f(bold=True, size=26, color=NAVY)
    ws.merge_cells("A5:C5")
    ws["D4"] = "X-Boxes done  مناطق خلصت"
    ws["D4"].font = _f(bold=True, color="595959", size=9)
    ws["D5"] = f'=COUNTIF(H{top + 1}:H{x_last},"خلصت*")&" / {len(sheets)}"'
    ws["D5"].font = _f(bold=True, size=16)
    ws.merge_cells("D5:E5")
    ws["G4"] = "Pieces missing  قطع ناقصة"
    ws["G4"].font = _f(bold=True, color="595959", size=9)
    ws["G5"] = f"=F{tot}"
    ws["G5"].font = _f(bold=True, size=16, color="C00000")
    ws["G5"].number_format = "#,##0"
    ws["G5"].alignment = Alignment(horizontal="left")
    ws.row_dimensions[5].height = 36
    _percent_bar(ws, f"G{top + 1}:G{last}")
    _percent_bar(ws, "A5")
    rng = f"H{top + 1}:H{last}"
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'LEFT(H{top + 1},4)="خلصت"'], fill=_fill(GREEN)))
    ws.conditional_formatting.add(rng, FormulaRule(formula=[f'H{top + 1}="شغالة"'], fill=_fill(AMBER)))
    ws.freeze_panes = f"B{top + 1}"
    _fit(ws)

    # ---------- Totals by material ----------
    tt = wb.create_sheet("Totals", 1)
    tt.sheet_view.showGridLines = False
    tt["A1"] = "Totals by material  إجمالي كل خامة"
    tt["A1"].font = _f(bold=True, size=16, color=NAVY)
    tt["A2"] = "المركّب بيتجمع لوحده من شيتات المناطق."
    tt["A2"].font = _f(italic=True, color="595959")
    th = ["Group\nالنوع", "Item\nالخامة", "Code", "Unit", "Required\nالمطلوب", "Installed\nالمركّب",
          "Remaining\nالباقي", "Progress\nالإنجاز", "Status\nالحالة"]
    tw = [11, 46, 22, 7, 12, 12, 12, 14, 20]
    for c, (h, w) in enumerate(zip(th, tw), start=1):
        cell = tt.cell(row=4, column=c, value=h)
        cell.font = _f(bold=True, color="FFFFFF")
        cell.fill = _fill(PURPLE)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
        tt.column_dimensions[get_column_letter(c)].width = w
    tt.row_dimensions[4].height = 30
    r = 5
    for item in tracked + feeder:
        key = (item["group"], item["item"])
        refs = [s for _, s in all_sheets if key in s["cells"]]
        req = "+".join(_ref(s["sheet"], f"F{s['cells'][key][0]}") for s in refs) or "0"
        inst = "+".join(f"N({_ref(s['sheet'], 'G' + str(s['cells'][key][0]))})" for s in refs) or "0"
        counted = "+".join(_ref(s["sheet"], f"H{s['cells'][key][0]}") for s in refs) or "0"
        word = _word(item["item"], item["unit"])
        values = [GROUP_AR.get(item["group"], item["group"]), item["item"], item["code"], item["unit"],
                  f"={req}", f"={inst}", f"=E{r}-({counted})", f"=IF(E{r}=0,0,({counted})/E{r})",
                  f'=IF(G{r}=0,"تم ✓",IF(F{r}=0,"لسه","ناقص "&G{r}&" {word}"))']
        for c, v in enumerate(values, start=1):
            cell = tt.cell(row=r, column=c, value=v)
            cell.font = _f()
            cell.border = BORDER
            cell.alignment = Alignment(vertical="center", horizontal="left" if c in (2, 3) else "center", wrap_text=c == 2)
        tt.cell(row=r, column=1).fill = _fill(GROUP_FILL.get(item["group"], GREY))
        tt.cell(row=r, column=8).number_format = "0%"
        for c in (5, 6, 7):
            tt.cell(row=r, column=c).number_format = "#,##0.##" if item["unit"] == "m" else "#,##0"
        r += 1
    if r > 5:
        _percent_bar(tt, f"H5:H{r - 1}")
        _status_colors(tt, f"I5:I{r - 1}")
    tt.freeze_panes = "C5"
    _fit(tt)

    # Arabic notes are right-to-left: anchor them left, or they spill off the page to the left
    for sheet in wb.worksheets:
        for row in sheet.iter_rows():
            for cell in row:
                v = cell.value
                if isinstance(v, str) and not cell.alignment.horizontal and any("\u0600" <= ch <= "\u06ff" for ch in v):
                    cell.alignment = Alignment(horizontal="left", vertical=cell.alignment.vertical)

    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_tracker_excel(path: str, title: str = "") -> bytes:
    from .loader import load

    return tracker_workbook(build_bom(load(path)), title)
