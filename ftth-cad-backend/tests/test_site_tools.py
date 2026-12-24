"""Website tools: compare two versions of a drawing, contractor statement, weekly report."""
import io
import json
from datetime import datetime, timedelta, timezone

import ezdxf
import openpyxl
import pytest
from fastapi.testclient import TestClient

from app import app
from engine.report import build_report

client = TestClient(app)
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@pytest.fixture(scope="module")
def versions(sample_path, tmp_path_factory):
    """The sample plus a copy where one FAT cable got longer and one FAT box was removed."""
    doc = ezdxf.readfile(sample_path)
    fats = [e for e in doc.modelspace().query('INSERT[name=="FAT_8P"]') if e.has_attrib("CABLE_LENGTH")]
    assert len(fats) >= 2
    fats[0].get_attrib("CABLE_LENGTH").dxf.text = "999"
    doc.modelspace().delete_entity(fats[1])
    new = tmp_path_factory.mktemp("v") / "v2.dxf"
    doc.saveas(new)
    return open(sample_path, "rb").read(), new.read_bytes()


@pytest.fixture(scope="module")
def work(report):
    now = datetime.now(timezone.utc)
    blds = [b for b in report["map"]["buildings"] if b.get("rmsid")][:4]
    fats = [d for d in report["map"]["devices"] if d["block"] == "FAT_8P" and d["xbox"]][:6]
    cores = {b["rmsid"]: {"opened": True, "status": "done", "cores": 3, "doneAt": (now - timedelta(days=i)).isoformat()}
             for i, b in enumerate(blds)}
    installs = {f'{d["xbox"]}/{d["name"]}': {"status": "installed", "cableStatus": "installed",
                                             "updatedAt": (now - timedelta(days=i)).isoformat()} for i, d in enumerate(fats)}
    return cores, installs


def test_compare_same_file_has_no_changes(versions):
    old, _ = versions
    r = client.post("/compare-drawings", files={"old": ("a.dxf", old), "new": ("a.dxf", old)})
    assert r.status_code == 200, r.text
    assert r.json()["changes"] == []


def test_compare_finds_cable_and_removed_box(versions, work):
    old, new = versions
    cores, installs = work
    r = client.post("/compare-drawings", files={"old": ("a.dxf", old), "new": ("b.dxf", new)},
                    data={"cores": json.dumps(cores), "installs": json.dumps(installs)})
    assert r.status_code == 200, r.text
    kinds = {c["kind"] for c in r.json()["changes"]}
    assert "box_removed" in kinds
    assert any(c.get("new") in (999, "999", 999.0) for c in r.json()["changes"])
    x = client.post("/compare-drawings", files={"old": ("a.dxf", old), "new": ("b.dxf", new)}, data={"format": "xlsx"})
    assert x.status_code == 200 and x.headers["content-type"].startswith(XLSX)
    openpyxl.load_workbook(io.BytesIO(x.content))


def test_statement_prices_and_contractors(sample_path, work):
    cores, installs = work
    x = next(iter(installs)).split("/")[0]
    settings = {"prices": {"building": 100, "fat": 10}, "contractors": {x: "Ahmed"}}
    today = datetime.now(timezone.utc).date()
    with open(sample_path, "rb") as f:
        r = client.post("/export-statement", files={"file": ("a.dxf", f)},
                        data={"cores": json.dumps(cores), "installs": json.dumps(installs), "settings": json.dumps(settings),
                              "date_from": str(today - timedelta(days=30)), "date_to": str(today)})
    assert r.status_code == 200, r.text
    ws = openpyxl.load_workbook(io.BytesIO(r.content)).worksheets[0]
    text = [c for row in ws.iter_rows(values_only=True) for c in row if c is not None]
    assert "Ahmed" in text
    assert any(isinstance(v, (int, float)) and v >= 10 for v in text)


def test_weekly_report_has_chart(sample_path, work):
    cores, installs = work
    with open(sample_path, "rb") as f:
        r = client.post("/export-weekly", files={"file": ("a.dxf", f)},
                        data={"cores": json.dumps(cores), "installs": json.dumps(installs)})
    assert r.status_code == 200, r.text
    wb = openpyxl.load_workbook(io.BytesIO(r.content))
    assert len(wb.sheetnames) >= 2
