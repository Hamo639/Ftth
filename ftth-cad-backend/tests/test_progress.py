import json
from io import BytesIO

import openpyxl
from fastapi.testclient import TestClient

from app import app
from engine.models import Building, Device, Drawing
from engine.progress_workbook import progress_workbook
from tests.test_generic_loader import generic_dxf  # noqa: F401  (pytest fixture)

SQ = lambda x0, y0, s: [(x0, y0), (x0 + s, y0), (x0 + s, y0 + s), (x0, y0 + s)]  # noqa: E731


def _fat(name, x, length, spec="8port_70_30_Subbox"):
    return Device(name, "FAT_8P", "FAT", x, 5, {"XBOXNAME": "X1", "NAME": name, "CABLE_LENGTH": length,
                                                "PRODUCTSPECIFICATION": spec, "BOX_LOCATION": "GF"})


def _drawing():
    a = Building("a", "MDU", 5, 5, {"RMSID": "A-1", "NUMBEROFFLOORS": "4"})
    b = Building("b", "MDU", 25, 5, {"RMSID": "B-2", "NUMBEROFFLOORS": "2"})
    d = Drawing(devices=[_fat("H1L1B1", 6, "20"), _fat("H1L1B2", 7, "40", "8port_70_30_END")],
                buildings=[a, b], boundaries=[], footprints=[SQ(0, 0, 10), SQ(20, 0, 10)])
    d.meta["fat_boundaries"] = [SQ(-1, -1, 33)]
    return d


def test_progress_sheets_and_values():
    installs = {"X1/H1L1B1": {"status": "installed", "cableStatus": "installed", "cableActual": 35},
                "X1/H1L1B2": {"status": "problem", "note": "door locked"}}
    cores = {"A-1": {"status": "done", "cores": 6}}
    wb = openpyxl.load_workbook(BytesIO(progress_workbook(_drawing(), cores, installs, "t")))
    assert wb.sheetnames == ["Summary", "X1", "Buildings", "Boxes"]
    s = [c.value for c in wb["Summary"][6]]
    assert s[:5] == ["X1", 2, 1, 0, 6]          # buildings, cores done, no cores, cores opened
    assert s[6:8] == [2, 1] and s[9] == 1        # boxes, boxes in, cables in
    assert s[11:14] == [60, 35, 1]               # design m, used m (actual 35), problems
    x1 = [[c.value for c in row] for row in wb["X1"].iter_rows(min_row=9)]
    assert x1[0][0] == "A-1" and x1[0][9] == "خلصت" and x1[0][10] == 6
    assert x1[1][1] == "H1L1B1" and x1[1][4] == "اتركب" and x1[1][6] == 35 and x1[1][7] == "+15"
    assert x1[2][1] == "H1L1B2" and x1[2][3] == "End 1:8" and x1[2][4] == "مشكلة" and x1[2][12] == "door locked"
    assert x1[3][0] == "B-2" and "H1L1B1" in x1[3][12]   # no box on it: served from its FAT boundary


def test_export_progress_endpoint(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-progress", files={"file": ("g.dxf", f, "application/octet-stream")},
                        data={"cores": "{}", "installs": json.dumps({"X1/x": {"status": "installed"}})})
    assert r.status_code == 200, r.text
    assert "_site_progress.xlsx" in r.headers["content-disposition"]
    assert openpyxl.load_workbook(BytesIO(r.content)).sheetnames[0] == "Summary"


def test_offline_copy_tracks_installs(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-offline", files={"file": ("g.dxf", f, "application/octet-stream")},
                        data={"cores": "{}", "installs": json.dumps({"X1/B1": {"status": "installed"}})})
    assert r.status_code == 200
    assert "exportProgress" in r.text and '"install_seed":{"X1/B1":{"status":"installed"}}' in r.text
