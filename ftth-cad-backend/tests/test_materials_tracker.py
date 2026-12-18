from io import BytesIO

import openpyxl

from engine.materials_tracker import tracker_workbook

BOM = {
    "xboxes": ["X1", "X2"],
    "items": [
        {"group": "Boxes", "item": "Hub box (4 port)", "code": "4port_Hubbox", "unit": "pcs", "total": 3,
         "per_x": {"X1": 2, "X2": 1}},
        {"group": "Cables", "item": "QLC 4-core FastConnect cable · 70 m", "code": "", "unit": "pcs", "total": 4,
         "per_x": {"X1": 4}},
        {"group": "Feeder", "item": "Feeder cable · 72FC - ADSS", "code": "", "unit": "m", "total": 812.4,
         "per_x": {"X1": 812.4}},
        {"group": "Drawn", "item": "Duct (drawn)", "code": "", "unit": "m", "total": 50, "per_x": {"X1": 50}},
    ],
}


def test_one_sheet_per_xbox_with_formulas():
    wb = openpyxl.load_workbook(BytesIO(tracker_workbook(BOM, "test")))
    assert wb.sheetnames == ["Summary", "Totals", "X1", "X2", "Feeder"]
    x1 = wb["X1"]
    assert [x1.cell(r, 3).value for r in (9, 10)] == ["Hub box (4 port)", "QLC 4-core FastConnect cable · 70 m"]
    assert [x1.cell(r, 6).value for r in (9, 10)] == [2, 4]
    assert x1["G9"].value is None                                     # typed by the team
    assert 'ناقص "&(F10-G10)&" كابل' in x1["J10"].value               # "ناقص 1 كابل"
    assert x1["A5"].value.startswith("=IF(SUM(F9:F10)=0")              # progress %
    assert wb["X2"]["F9"].value == 1
    assert "Duct" not in str([c.value for row in x1.iter_rows() for c in row])  # drawn reference not tracked
    totals = wb["Totals"]
    assert totals["E5"].value == "='X1'!F9+'X2'!F9"
