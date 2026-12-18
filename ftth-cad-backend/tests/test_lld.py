"""LLD drawings: several copies of the map + a splitting diagram; big files arrive gzipped."""
import gzip

import ezdxf
from fastapi.testclient import TestClient

from app import app
from engine.diagram import compare
from engine.loader import load
from engine.models import Device, Drawing


def _square(msp, x0, y0, size=50):
    msp.add_lwpolyline([(x0, y0), (x0 + size, y0), (x0 + size, y0 + size), (x0, y0 + size)],
                       close=True, dxfattribs={"layer": "DU boundary"})


def _box(doc, msp, block, x, y, attribs):
    if block not in doc.blocks:
        blk = doc.blocks.new(block)
        for i, tag in enumerate(attribs):
            blk.add_attdef(tag, (0, -i))
    ins = msp.add_blockref(block, (x, y), dxfattribs={"layer": block})
    ins.add_auto_attribs(attribs)
    return ins


def _lld(tmp_path, copy_differs=False):
    """Main map at x=0 (X-Box + FAT + building), a full copy at x=1000, an X-Box-only copy at x=2000."""
    doc = ezdxf.new("R2010")
    msp = doc.modelspace()
    for x0 in (0, 1000, 2000):
        _square(msp, x0, 0)
        _box(doc, msp, "X_BOX_8P", x0 + 5, 5, {"XBOXNAME": "X1", "NAME": "X1"})
    for x0 in (0, 1000):
        length = "70" if (copy_differs and x0 == 1000) else "50"
        _box(doc, msp, "FAT_8P", x0 + 20, 20, {"XBOXNAME": "X1", "NAME": "H1L1B1", "CABLE_LENGTH": length,
                                               "PRODUCTSPECIFICATION": "8port_70_30_END"})
        _box(doc, msp, "MDU", x0 + 25, 25, {"RMSID": "A-H_B0001", "NUMBEROFFLOORS": "5"})
    path = tmp_path / "lld.dxf"
    doc.saveas(path)
    return str(path)


def test_only_the_main_copy_is_counted(tmp_path):
    d = load(_lld(tmp_path))
    assert sorted(x.block for x in d.devices) == ["FAT_8P", "X_BOX_8P"]
    assert len(d.buildings) == 1
    assert d.meta["copies"] == 3 and d.meta["copies_dropped"] == 3
    assert d.meta["copies_differ"] == [] and d.meta["only_in_copies"] == []


def test_a_copy_with_different_data_is_reported(tmp_path):
    d = load(_lld(tmp_path, copy_differs=True))
    assert d.meta["copies_differ"] == ["X1/H1L1B1 CABLE_LENGTH: 50 ≠ 70"]


def _fat(name, length, spec="8port_70_30_Subbox"):
    return Device(name, "FAT_8P", "FAT", 0, 0, {"XBOXNAME": "X1", "NAME": name, "CABLE_LENGTH": length,
                                                "DISTANCE": "10", "PRODUCTSPECIFICATION": spec})


def test_diagram_mismatch_is_listed():
    drawing = Drawing(devices=[_fat("H1L1B1", "50"), _fat("H1L1B2", "30")], buildings=[], boundaries=[])
    drawing.meta["diagram"] = {"boxes": [("FAT SUB 70_30", "H1L1B1", "50", "10"),
                                         ("FAT SUB 70_30", "H1L1B2", "40", "10")],
                               "hubs": 0, "xboxes": 0, "hub_distances": {}}
    result = compare(drawing)
    assert result["matched"] == 1 and result["boxes_compared"] == 2
    assert result["issues"] == ["map only: FAT SUB 70_30 H1L1B2 · cable 30 m · distance 10 m",
                                "diagram only: FAT SUB 70_30 H1L1B2 · cable 40 m · distance 10 m"]


def test_gzipped_upload_is_unzipped(tmp_path):
    raw = open(_lld(tmp_path), "rb").read()
    client = TestClient(app)
    r = client.post("/analyze", files={"file": ("lld.dxf", gzip.compress(raw), "application/gzip")})
    assert r.status_code == 200, r.text
    assert r.json()["summary"]["devices"] == 2
    bad = client.post("/analyze", files={"file": ("lld.dxf", b"\x1f\x8b broken", "application/gzip")})
    assert bad.status_code == 400
