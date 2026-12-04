import json
from io import BytesIO

import openpyxl
from fastapi.testclient import TestClient

from app import app
from engine.models import Device, Drawing
from engine.pretest import fiber_plan, pretest_workbook, summarize, xbox_plans
from tests.test_generic_loader import generic_dxf  # noqa: F401  (pytest fixture)


def test_fiber_plan_two_fibers_per_hub_two_hubs_per_port():
    assert fiber_plan(1) == {"spare": False, "port": 1, "hub": 1, "links": "L1-L2"}
    assert fiber_plan(2) == {"spare": False, "port": 1, "hub": 1, "links": "L3-L4"}
    assert fiber_plan(4)["hub"] == 2 and fiber_plan(4)["port"] == 1
    assert fiber_plan(5)["port"] == 2 and fiber_plan(5)["hub"] == 3
    assert fiber_plan(16) == {"spare": False, "port": 4, "hub": 8, "links": "L3-L4"}
    assert all(fiber_plan(f)["spare"] for f in range(17, 25))


def _drawing(hubs):
    devs = [Device("x", "X_BOX_8P", "X", 0, 0, {"XBOXNAME": "X7", "NAME": "X7"})]
    devs += [Device(f"h{h}", "HUB_BOX_4P", "H", 0, 0, {"XBOXNAME": "X7", "NAME": f"H{h}"}) for h in hubs]
    return Drawing(devices=devs, buildings=[], boundaries=[])


def test_only_drawn_hubs_need_readings():
    (plan,) = xbox_plans(_drawing([1, 2, 3]))
    assert plan["hubs"] == [1, 2, 3] and plan["required"] == [1, 2, 3, 4, 5, 6]


def test_summary_states_and_arabic_digits():
    (plan,) = xbox_plans(_drawing([1]))
    assert summarize(plan, {})["state"] == "Not tested"
    assert summarize(plan, {"1": 5})["state"] == "Incomplete"
    assert summarize(plan, {"1": 5, "2": "٥٫٢"})["state"] == "Passed"       # 5 is a pass
    s = summarize(plan, {"1": 6, "2": 4.9, "20": 3})                          # a failed spare counts too
    assert s["state"] == "Has fails" and s["failed"] == [2, 20]


def test_workbook_lists_every_fiber():
    plans = xbox_plans(_drawing([1, 2]))
    wb = openpyxl.load_workbook(BytesIO(pretest_workbook(plans, {"X7": {"1": 5.5, "3": 4}})))
    rows = list(wb["Readings"].iter_rows(min_row=2, values_only=True))
    assert len(rows) == 24
    assert rows[0][:7] == ("X7", "F1", "P1", "H1", "L1-L2", 5.5, "Pass")
    assert rows[2][6] == "Fail" and rows[4][7] == "Hub not drawn" and rows[20][7] == "Spare"
    assert wb["Summary"]["G2"].value == "Has fails"


def test_export_pretest_endpoint(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-pretest", files={"file": ("g.dxf", f, "application/octet-stream")},
                        data={"pretest": json.dumps({"X1": {"1": 6}})})
    assert r.status_code == 200, r.text
    assert "_pretest.xlsx" in r.headers["content-disposition"]
    assert openpyxl.load_workbook(BytesIO(r.content)).sheetnames == ["Summary", "Readings"]


def test_offline_copy_has_pretest(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-offline", files={"file": ("g.dxf", f, "application/octet-stream")},
                        data={"cores": "{}", "pretest": json.dumps({"X1": {"2": 5.5}})})
    assert r.status_code == 200
    html = r.text
    assert "pretestList" in html and "exportPretest" in html and '"pretest_seed":{"X1":{"2":5.5}}' in html
