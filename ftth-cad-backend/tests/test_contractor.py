import json
from io import BytesIO

import openpyxl
from fastapi.testclient import TestClient

from app import app
from engine.contractor_workbook import contractor_workbook
from engine.field_import import read_field_excel
from tests.test_generic_loader import generic_dxf  # noqa: F401  (pytest fixture)
from tests.test_progress import _drawing


def test_contractor_one_sheet():
    installs = {"X1/H1L1B1": {"status": "installed", "cableStatus": "installed", "cableActual": 35},
                "X1/H1L1B2": {"status": "problem", "cableStatus": "problem", "note": "door locked"}}
    cores = {"A-1": {"status": "done", "cores": 6}, "B-2": {"status": "blocked", "issues": ["مقفولة"], "note": "مسافر"}}
    wb = openpyxl.load_workbook(BytesIO(contractor_workbook(_drawing(), cores, installs, {}, ["X1"], "t")))
    assert wb.sheetnames == ["X1"]
    ws = wb.active
    assert ws.sheet_view.rightToLeft
    rows = [[c.value for c in r] for r in ws.iter_rows()]
    total = next(r for r in rows if r[0] == "X1")
    assert total[1] == 2 and total[2].startswith("1 / 2") and total[3] == 6     # buildings, cores done, cores opened
    assert total[4].startswith("1 / 2") and total[5].startswith("1 / 2")        # boxes in, cables in
    assert total[6:9] == [20, 35, 15]                                          # drawing m, actual m, difference
    a = next(i for i, r in enumerate(rows) if r[0] == "A-1")
    assert rows[a][3] == "خلصت" and rows[a][4] == 6
    box = rows[a + 1]
    assert box[0].strip() == "H1L1B1" and box[5:10] == ["اتركب", "اتركب", 20, 35, 15]
    bad = rows[a + 2]
    assert bad[0].strip() == "H1L1B2" and bad[5] == "مشكلة" and bad[10] == "door locked"
    p = next(i for i, r in enumerate(rows) if r[0] and str(r[0]).startswith("المشاكل المفتوحة"))
    kinds = sorted(r[2] for r in rows[p + 2:] if r[2] in ("بوكس", "كابل", "عمارة"))
    assert kinds == ["بوكس", "عمارة", "كابل"]
    assert any(r[10] and "مقفولة" in r[10] and "مسافر" in r[10] for r in rows[p + 2:])


def test_contractor_endpoint(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-contractor", files={"file": ("g.dxf", f, "application/octet-stream")},
                        data={"installs": json.dumps({"X1/x": {"status": "installed"}}), "xbox": ""})
    assert r.status_code == 200, r.text
    assert "_all_X_report.xlsx" in r.headers["content-disposition"]
    with open(generic_dxf, "rb") as f:
        bad = client.post("/export-contractor", files={"file": ("g.dxf", f, "application/octet-stream")}, data={"xbox": "X99"})
    assert bad.status_code == 400


def _phone_excel():
    wb = openpyxl.Workbook()
    wb.active.title = "X5"
    ws = wb.create_sheet("_sync")
    for row in [["kind", "key", "a", "b", "c", "d", "updated"],
                ["meta", "k1", "Asafra.dxf", "2026-12-19T10:00:00Z", 1, "X5", ""],
                ["b", "A-1", "done", 6, "", "تمام", "2026-12-19T09:00:00Z"],
                ["b", "A-2", "weird", "", "", "", ""],
                ["i", "X5/H1L1B1", "installed", "installed", 27, "", "2026-12-19T09:30:00Z"],
                ["i", "X5/H1L1B2", "problem", "", "", "مكسور", "2026-12-19T09:31:00Z"],
                ["p", "X5", 1, 6.5, "", "", ""], ["p", "X5", 30, 6.5, "", "", ""]]:
        ws.append(row)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def test_read_phone_excel():
    r = read_field_excel(_phone_excel())
    assert r["title"] == "Asafra.dxf" and r["xs"] == ["X5"]
    assert r["buildings"] == {"A-1": {"status": "done", "cores": 6, "floors": None, "note": "تمام", "updated": "2026-12-19T09:00:00Z"}}
    assert r["installs"]["X5/H1L1B1"]["cableActual"] == 27 and r["installs"]["X5/H1L1B2"]["status"] == "problem"
    assert r["pretest"] == {"X5": {"1": 6.5}} and r["skipped"] == 2


def test_import_endpoint():
    client = TestClient(app)
    r = client.post("/import-field", files={"file": ("x.xlsx", _phone_excel(), "application/octet-stream")})
    assert r.status_code == 200 and r.json()["installs"]
    bad = client.post("/import-field", files={"file": ("x.xlsx", b"not excel", "application/octet-stream")})
    assert bad.status_code == 400


def test_materials_per_x():
    from engine.materials_workbook import materials_workbook
    installs = {"X1/H1L1B1": {"status": "installed", "cableStatus": "installed", "cableActual": 35},
                "X1/H1L1B2": {"status": "problem"}}
    wb = openpyxl.load_workbook(BytesIO(materials_workbook(_drawing(), installs, ["X1"], "t")))
    assert wb.sheetnames == ["X1"] and wb["X1"].sheet_view.rightToLeft
    rows = {r[1]: r for r in ([c.value for c in row] for row in wb["X1"].iter_rows(min_row=9)) if r[1]}
    sub = next(v for k, v in rows.items() if "Sub box" in k)
    end = next(v for k, v in rows.items() if "End box" in k)
    assert sub[3:7] == [1, 1, None, 0] and sub[8] == "تم ✓"
    assert end[3:7] == [1, 0, 1, 1] and end[8].startswith("لسه")
    cable20 = rows["Single-core FastConnect cable · 20 m"]
    assert cable20[3:5] == [1, 1]


def test_materials_endpoint(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-materials", files={"file": ("g.dxf", f, "application/octet-stream")}, data={"xbox": ""})
    assert r.status_code == 200, r.text
    assert "_materials.xlsx" in r.headers["content-disposition"]


def test_simple_report_and_materials():
    from engine.simple_workbook import simple_materials, simple_report
    installs = {"X1/H1L1B1": {"status": "installed", "cableStatus": "installed", "cableActual": 35},
                "X1/H1L1B2": {"status": "problem", "note": "door locked"}}
    cores = {"A-1": {"status": "done", "cores": 6}}
    wb = openpyxl.load_workbook(BytesIO(simple_report(_drawing(), cores, installs, {}, ["X1"], "t")))
    assert wb.sheetnames == ["X1"]
    rows = [[c.value for c in r] for r in wb["X1"].iter_rows()]
    a = next(r for r in rows if r[0] == "A-1")
    assert a[2] == "خلصت ✓" and a[3] == 6 and a[4] == "1 / 2" and a[5] == "1 / 1" or a[5] == "1 / 2"
    assert "door locked" in (a[7] or "")
    m = openpyxl.load_workbook(BytesIO(simple_materials(_drawing(), installs, ["X1"], "t")))
    items = {r[0]: r for r in ([c.value for c in row] for row in m["X1"].iter_rows(min_row=9)) if r[0]}
    assert any(k.startswith("بوكس Sub") and v[4] == "تم ✓" for k, v in items.items())
    assert any(k.startswith("كابل Single-core") for k in items)


def test_report_style_switch(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-report", files={"file": ("g.dxf", f, "application/octet-stream")}, data={"style": "simple"})
    assert r.status_code == 200, r.text
    assert "_report_simple.xlsx" in r.headers["content-disposition"]


def test_te_sheet_rows():
    from engine.te_sheet import te_type, te_workbook
    assert te_type("Sub 70:30") == "HW-QuickODN-FAT(8C Subbox 70:30)" and te_type("End 1:8") == "HW-QuickODN-FAT(8C Endbox)"
    assert te_type("Closure 7:3") == "Full FastConnect closure（30：70）" and te_type("Hub") == "HW-Hubbox"
    installs = {"X1/H1L1B1": {"status": "installed", "cableStatus": "installed", "cableActual": 35},
                "X1/H1L1B2": {"status": "problem", "note": "door locked"}}
    ws = openpyxl.load_workbook(BytesIO(te_workbook(_drawing(), installs, ["X1"])))["X1"]
    rows = [[c.value for c in r] for r in ws.iter_rows()]
    # the team's X17_TE layout: orange header, filter, column F left empty, no title row
    assert rows[0] == ["HUB", "FAT Name", "building id", "Desgin no. of floors", "FAT Type AS dis", None, "desgin cables",
                       "actual cables", "Notes"]
    assert ws["A1"].fill.fgColor.rgb.endswith("ED7D31") and ws.auto_filter.ref == "A1:I1"
    b1 = next(r for r in rows if r[1] == "H1L1B1")
    assert b1[2] == "A-1" and b1[5] is None and b1[6:8] == [20, 35]
    b2 = next(r for r in rows if r[1] == "H1L1B2")
    assert b2[7] is None and "door locked" in b2[8]
    assert rows[-1][4:8] == ["Total", None, 60, 35]


def test_cores_sheet_in_x6_layout():
    from engine.pro_sheets import pro_workbook
    cores = {"A-1": {"status": "done", "cores": 6, "floors": 7}}
    ws = openpyxl.load_workbook(BytesIO(pro_workbook(_drawing(), "cores", "simple", cores, {}, {}, ["X1"], "t")))["X1"]
    rows = [[c.value for c in r] for r in ws.iter_rows()]
    assert rows[0] == ["X-Box", "HUB", "Boxes", "building id", "Floors from desgin", "actual no. of floors", "Cores opened", "Notes"]
    a1 = next(r for r in rows if r[3] == "A-1")
    assert a1[0] == "X1" and a1[1] == "H1" and "H1L1B1" in a1[2] and a1[5:7] == [7, 6]
    assert rows[-1][5:7] == ["Total", 6]


def test_pro_sheets_all_kinds():
    from engine.pro_sheets import KINDS, pro_workbook
    installs = {"X1/H1L1B1": {"status": "installed", "cableStatus": "installed", "cableActual": 35},
                "X1/H1L1B2": {"status": "problem", "note": "door locked"}}
    cores = {"A-1": {"status": "done", "cores": 6}}
    for kind in KINDS:
        for style in ("simple", "detailed"):
            wb = openpyxl.load_workbook(BytesIO(pro_workbook(_drawing(), kind, style, cores, installs, {}, ["X1"], "t")))
            ws = wb["X1"]
            assert not ws.sheet_view.rightToLeft
            text = " ".join(str(c.value) for r in ws.iter_rows() for c in r if c.value is not None)
            assert "X1" in text + ws.title
            if kind == "cables":
                assert "H1L1B1" in text and "35" in text and "door locked" in text
            if kind == "cores":
                assert "A-1" in text and ("Done" in text if style == "detailed" else "6" in text)


def test_export_sheet_endpoint(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-sheet", files={"file": ("g.dxf", f, "application/octet-stream")},
                        data={"kind": "cables", "style": "detailed"})
    assert r.status_code == 200, r.text
    assert "_Cables_Detailed.xlsx" in r.headers["content-disposition"]
    with open(generic_dxf, "rb") as f:
        bad = client.post("/export-sheet", files={"file": ("g.dxf", f, "application/octet-stream")}, data={"kind": "nope"})
    assert bad.status_code == 400
