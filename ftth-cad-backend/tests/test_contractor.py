import json
from io import BytesIO

import openpyxl
from fastapi.testclient import TestClient

from app import app
from engine.contractor_workbook import contractor_workbook
from engine.field_import import read_field_excel
from tests.test_generic_loader import generic_dxf  # noqa: F401  (pytest fixture)
from tests.test_progress import _drawing


def test_contractor_one_x():
    installs = {"X1/H1L1B1": {"status": "installed", "cableStatus": "installed", "cableActual": 35},
                "X1/H1L1B2": {"status": "problem", "cableStatus": "problem", "note": "door locked"}}
    cores = {"A-1": {"status": "done", "cores": 6}, "B-2": {"status": "blocked", "issues": ["مقفولة"], "note": "مسافر"}}
    wb = openpyxl.load_workbook(BytesIO(contractor_workbook(_drawing(), cores, installs, {}, ["X1"], "t")))
    assert wb.sheetnames == ["الملخص", "العماير", "البوكسات والكابلات", "المشاكل"]
    assert wb["الملخص"].sheet_view.rightToLeft
    values = [[c.value for c in r] for r in wb["الملخص"].iter_rows()]
    row = next(r for r in values if r[0] == "X1")
    assert row[1:4] == [2, 1, 0] and row[5] == 6          # buildings, cores done, no cores, cores opened
    assert row[6:8] == [2, 1] and row[9] == 1             # boxes, boxes in, cables in
    assert row[11:14] == [20, 35, 15]                     # drawing m of installed cables, actual m, difference
    assert row[15:17] == [1, 1]                           # box/cable problems, blocked buildings
    boxes = [[c.value for c in r] for r in wb["البوكسات والكابلات"].iter_rows(min_row=5)]
    assert boxes[0][1] == "H1L1B1" and boxes[0][6] == "اتركب" and boxes[0][7:10] == [20, 35, 15]
    problems = [[c.value for c in r] for r in wb["المشاكل"].iter_rows(min_row=5)]
    kinds = sorted(p[1] for p in problems)
    assert kinds == ["بوكس", "عمارة", "كابل"]
    assert any("مقفولة" in (p[4] or "") and "مسافر" in p[4] for p in problems)


def test_contractor_endpoint(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-contractor", files={"file": ("g.dxf", f, "application/octet-stream")},
                        data={"installs": json.dumps({"X1/x": {"status": "installed"}}), "xbox": ""})
    assert r.status_code == 200, r.text
    assert "_all_X_contractor.xlsx" in r.headers["content-disposition"]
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
