import io

import ezdxf
import pytest
from fastapi.testclient import TestClient

from app import app
from engine.simple_dxf import build_simple_dxf, common_prefix, tag_spot, xbox_colors
from tests.test_generic_loader import generic_dxf  # noqa: F401  (pytest fixture)


def test_colors_are_distinct_and_other_is_grey():
    colors = xbox_colors(["X10", "X2", "X7", "Other"])
    assert len({colors[x] for x in ("X2", "X7", "X10")}) == 3
    assert colors["Other"] == (150, 150, 150)
    assert xbox_colors(["X2", "X7"])["X2"] == colors["X2"]  # order by number, not by input


@pytest.fixture
def simple_doc(generic_dxf):
    return ezdxf.read(io.StringIO(build_simple_dxf(str(generic_dxf)).decode("utf-8")))


def test_layers_per_xbox(simple_doc):
    names = {layer.dxf.name for layer in simple_doc.layers}
    assert {"X7 - Area", "X7 - Buildings", "X7 - Building IDs"} <= names
    assert simple_doc.audit().has_errors is False


def test_every_building_is_drawn_with_its_id(simple_doc, generic_dxf):
    from engine.loader import load

    drawing = load(str(generic_dxf))
    msp = simple_doc.modelspace()
    texts = {t.dxf.text for t in msp.query("TEXT")}
    for b in drawing.buildings:  # the shared "A-H_" prefix is written once in the legend
        rmsid = b.attribs["RMSID"]
        assert rmsid.split("_")[-1] in texts
    assert any("A-H_" in t for t in texts)
    outlines = [p for p in msp.query("LWPOLYLINE") if p.dxf.layer.endswith("- Buildings")]
    assert len(outlines) == len(drawing.buildings)


def test_api_returns_dxf(generic_dxf):
    client = TestClient(app)
    with open(generic_dxf, "rb") as f:
        r = client.post("/export-dxf", files={"file": ("demo.dxf", f, "application/dxf")})
    assert r.status_code == 200
    assert "demo_simple.dxf" in r.headers["content-disposition"]
    assert r.content.lstrip().startswith(b"0")


def test_common_prefix_only_when_shared():
    assert common_prefix(["A-H_B1", "A-H_B2", "A-H_B3"]) == "A-H_"
    assert common_prefix(["A-H_B1", "Z_9", "Q_1"]) == ""


def test_tag_goes_where_there_are_no_boxes():
    import numpy as np

    building = np.array([(0, 0), (30, 0), (30, 10), (0, 10)], dtype=float)
    boxes_on_the_left = np.array([(2, 5), (5, 3), (5, 7)], dtype=float)
    (x, y), free = tag_spot(building, boxes_on_the_left)
    assert x > 15 and 0 < y < 10 and free > 2   # right half, inside, away from walls
    (cx, _), _ = tag_spot(building, np.empty((0, 2)))
    assert abs(cx - 15) < 4                      # no boxes: near the middle
