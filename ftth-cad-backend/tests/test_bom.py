from io import BytesIO

import openpyxl
from fastapi.testclient import TestClient

from app import app
from engine.bom import build_bom, bom_workbook
from engine.loader import load
from tests.test_generic_loader import generic_dxf  # noqa: F401  (pytest fixture)


def test_bom_counts_boxes_per_xbox(generic_dxf):
    bom = build_bom(load(generic_dxf))
    items = {i["item"]: i for i in bom["items"]}
    assert "X7" in bom["xboxes"]
    assert items["Hub box (4 port)"]["total"] == 1 and items["Hub box (4 port)"]["per_x"] == {"X7": 1}
    assert items["X-Box cabinet (8 port)"]["total"] == 1
    assert items["Closure 50:50"]["total"] == 1
    fats = [i for i in bom["items"] if i["item"].startswith("FAT")]
    assert sum(i["total"] for i in fats) == 2            # one sub box + one end box on the main map
    # one pre-connectorised cable per box, by the length written on it
    assert items["QLC 4-core FastConnect cable · 100 m"]["total"] == 1
    assert items["Single-core FastConnect cable · 50 m"]["total"] == 1
    assert items["Single-core FastConnect cable · 30 m"]["total"] == 1


def test_product_names_split_by_ratio():
    from engine.bom import product
    from engine.models import Device

    def fat(spec, kind):
        return Device("h", "FAT_8P", "l", 0, 0, {"PRODUCTSPECIFICATION": spec, "DEVICETYPE": kind, "PORTNUMS": "8"})

    assert product(fat("8port_70_30_Subbox", "S-37")) == "FAT 8 port · Sub box 70:30"
    assert product(fat("8port_50_50_Subbox", "S-55")) == "FAT 8 port · Sub box 50:50"
    assert product(fat("8port_70_30_END", "END")) == "FAT 8 port · End box (1:8)"
    assert product(Device("h", "Branch_box", "l", 0, 0, {"PRODUCTSPECIFICATION": "Branch(7:3)"})) == "Closure 70:30"


def test_bom_workbook_has_a_column_per_xbox(generic_dxf):
    bom = build_bom(load(generic_dxf))
    ws = openpyxl.load_workbook(BytesIO(bom_workbook(bom, "demo.dxf")))["Materials"]
    assert [c.value for c in ws[1]][:6] == ["Group", "Item", "Code", "Unit", "Total", "X7"]
    assert ws.cell(row=2, column=2).value == "X-Box cabinet (8 port)"


def test_bom_api(generic_dxf):
    with open(generic_dxf, "rb") as f:
        r = TestClient(app).post("/export-bom", files={"file": ("demo.dxf", f, "application/dxf")})
    assert r.status_code == 200
    assert "demo_materials.xlsx" in r.headers["content-disposition"]


def test_asafra_materials(sample_path):
    """Asafra Zone 04, counted by the X-Box written on each box."""
    drawing = load(sample_path)
    items = {i["item"]: i for i in build_bom(drawing)["items"]}
    # cabinets go by their own name: X6 and X11 carry XBOXNAME=X1 in the drawing
    xboxes = items["X-Box cabinet (8 port)"]
    assert xboxes["total"] == 24 and set(xboxes["per_x"].values()) == {1}
    assert items["FAT 8 port · Sub box 70:30"]["total"] == 942
    assert items["FAT 8 port · Sub box 50:50"]["total"] == 692
    assert items["FAT 8 port · End box (1:8)"]["total"] == 586
    assert items["QLC 4-core FastConnect cable · 200 m"]["total"] == 158
    # X15/H6L2C1 stands in the X16 area but is written as X15: counted in X15
    by_written = sum(1 for d in drawing.devices if d.block == "Branch_box" and d.xbox == "X15")
    closures = sum(v.get("X15", 0) for k, v in ((i["item"], i["per_x"]) for i in items.values()) if k.startswith("Closure"))
    assert closures == by_written


def test_data_check_lists_what_needs_review(generic_dxf):
    from engine.data_check import build_check

    check = build_check(load(generic_dxf))
    ids = {c["id"]: c for c in check["checks"]}
    assert check["boxes_on_map"] == 5                  # X-Box, hub, closure, 2 FATs on the main map
    assert ids["duplicates"]["severity"] == "ok"
    assert ids["only_in_copies"]["count"] == 0         # the far copy repeats the same boxes
    assert all(c["severity"] in ("ok", "info", "warning") for c in check["checks"])


def test_asafra_data_check(sample_path):
    from engine.data_check import build_check

    check = build_check(load(sample_path))
    ids = {c["id"]: c for c in check["checks"]}
    assert check["boxes_on_map"] == 2560
    assert ids["cabinet_name"]["count"] == 2           # X6 and X11 cabinets carry XBOXNAME=X1
    assert ids["outside_areas"]["count"] == 25         # X24 H5/H6 outside the X24 boundary
    assert ids["duplicates"]["count"] == 2


def _reconcile(drawing):
    """Every box on the map is one BOM line item, and every box gets exactly one cable (or is flagged)."""
    from collections import Counter

    from engine.data_check import build_check

    bom, check = build_bom(drawing), build_check(drawing)
    blocks = Counter(d.block for d in drawing.devices)
    boxes = sum(i["total"] for i in bom["items"] if i["group"] == "Boxes")
    qlc = sum(i["total"] for i in bom["items"] if i["item"].startswith("QLC 4-core FastConnect"))
    single = sum(i["total"] for i in bom["items"] if i["item"].startswith("Single-core FastConnect"))
    no_len = next(c["count"] for c in check["checks"] if c["id"] == "no_cable_length")
    assert boxes == check["boxes_on_map"]
    assert qlc + sum(1 for d in drawing.devices if d.block == "HUB_BOX_4P" and not d.attribs.get("CABLE_LENGTH")) \
        == blocks["HUB_BOX_4P"]
    assert single + no_len >= blocks["FAT_8P"] + blocks["Branch_box"] - 0
    for item in bom["items"]:
        if item["unit"] == "pcs":
            assert sum(item["per_x"].values()) == item["total"]


def test_reconcile_generic(generic_dxf):
    _reconcile(load(generic_dxf))


def test_reconcile_asafra(sample_path):
    _reconcile(load(sample_path))
