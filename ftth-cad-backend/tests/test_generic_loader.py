"""The generic loader: drawings that do not use the Asafra block names."""
from collections import Counter
from pathlib import Path

import ezdxf
import pytest

from engine.loader import load
from engine.zones import build_zones, zone_of

AGAMY = Path(__file__).parent.parent / "samples" / "agamy.dxf"


def _block(doc, name, tags):
    blk = doc.blocks.new(name)
    blk.add_circle((0, 0), 0.5)
    for i, tag in enumerate(tags):
        blk.add_attdef(tag, (0, -i * 0.3), dxfattribs={"height": 0.2})


def _draw_area(msp, dx, dy, with_buildings):
    """One X-Box area with a hub, a closure, two FATs (and buildings), shifted by dx, dy."""
    def add(block, layer, x, y, **values):
        msp.add_blockref(block, (x + dx, y + dy), dxfattribs={"layer": layer}).add_auto_attribs(values)

    msp.add_lwpolyline([(0 + dx, 0 + dy), (100 + dx, 0 + dy), (100 + dx, 100 + dy), (0 + dx, 100 + dy)],
                       close=True, dxfattribs={"layer": "DU boundary"})
    add("X-BOX", "HW-X-BOX", 50, 50, **{"3NAME": "X7", "DISTANCE": "188"})
    add("HUB-BOX", "HW-Hubbox", 20, 20, **{"3NAME": "H1", "TYPE": "X7", "DISTANCE": "100"})
    add("Branch BOX", "Full FastConnect closure\\U+FF0850\\U+FF1A50\\U+FF09", 22, 20,
        **{"1NAME": "X7", "2NAME": "H1L1C1", "ADDRESS": "50:50", "DISTANCE": "20"})
    add("sub box1", "HW-QuickODN-FAT(8C Subbox)", 25, 22,
        **{"SUB": "SUB", "ADDRESS": "GF", "DISTANCE": "50", "2NAME": "H1L1B1", "1NAME": "X7"})
    add("*U10", "HW-QuickODN-FAT(16C Endbox)", 30, 22,
        **{"ADDRESS": "4F", "DISTANCE": "30", "2NAME": "H1L1B2", "1NAME": "X7"})
    if with_buildings:
        msp.add_lwpolyline([(20 + dx, 18 + dy), (35 + dx, 18 + dy), (35 + dx, 30 + dy), (20 + dx, 30 + dy)],
                           close=True, dxfattribs={"layer": "Basemap"})
        msp.add_text("A-H_B0001", dxfattribs={"layer": "Building ID", "insert": (27 + dx, 26 + dy)})
        msp.add_text("5F_12", dxfattribs={"layer": "users", "insert": (27 + dx, 26 + dy)})


@pytest.fixture
def generic_dxf(tmp_path):
    doc = ezdxf.new("R2004")
    _block(doc, "X-BOX", ["3NAME", "DISTANCE"])
    _block(doc, "HUB-BOX", ["3NAME", "TYPE", "DISTANCE"])
    _block(doc, "Branch BOX", ["1NAME", "2NAME", "ADDRESS", "DISTANCE"])
    _block(doc, "sub box1", ["SUB", "ADDRESS", "DISTANCE", "2NAME", "1NAME"])
    _block(doc, "*U10", ["ADDRESS", "DISTANCE", "2NAME", "1NAME"])
    msp = doc.modelspace()
    _draw_area(msp, 0, 0, with_buildings=True)           # the main map
    _draw_area(msp, 5000, 3000, with_buildings=True)     # a print-sheet copy far away
    path = tmp_path / "generic.dxf"
    doc.saveas(path)
    return str(path)


def test_generic_drawing_is_understood(generic_dxf):
    drawing = load(generic_dxf)
    assert drawing.profile == "generic"
    assert Counter(d.block for d in drawing.devices) == {
        "X_BOX_8P": 1, "HUB_BOX_4P": 1, "Branch_box": 1, "FAT_8P": 2}
    assert drawing.meta["copies_dropped"] == 5


def test_generic_attributes_are_normalized(generic_dxf):
    devices = {d.name: d for d in load(generic_dxf).devices}
    sub, end = devices["H1L1B1"].attribs, devices["H1L1B2"].attribs
    assert (sub["XBOXNAME"], sub["BOX_LOCATION"], sub["PORTNUMS"], sub["DEVICETYPE"]) == ("X7", "GF", "8", "SUB")
    assert (end["PORTNUMS"], end["DEVICETYPE"], end["CABLE_LENGTH"]) == ("16", "END", "30")
    assert devices["H1L1C1"].attribs["PRODUCTSPECIFICATION"] == "Branch(5:5)"
    assert devices["H1"].xbox == "X7"


def test_generic_buildings_from_text(generic_dxf):
    drawing = load(generic_dxf)
    assert len(drawing.buildings) == 1
    b = drawing.buildings[0].attribs
    assert (b["RMSID"], b["NUMBEROFFLOORS"], b["NUMBEROFPONUSERS"]) == ("A-H_B0001", "5", "12")
    zones = build_zones(drawing)
    assert zone_of((drawing.buildings[0].x, drawing.buildings[0].y), zones) == "X7"


def test_agamy_drawing():
    if not AGAMY.exists():
        pytest.skip(f"sample file not found: {AGAMY}")
    drawing = load(str(AGAMY))
    assert drawing.profile == "generic"
    assert Counter(d.block for d in drawing.devices) == {
        "FAT_8P": 2722, "Branch_box": 327, "HUB_BOX_4P": 227, "X_BOX_8P": 31}
    assert len({d.xbox for d in drawing.devices}) == 31
    assert len(drawing.buildings) == 2047


def test_typed_cores_prefill_the_cores_sheet(generic_dxf):
    from io import BytesIO

    import openpyxl

    from engine.excel_export import C_ACTUAL_FLOORS, C_B_CORES, C_BUILDING, build_excel

    data = build_excel(generic_dxf, cores_input={"A-H_B0001": {"opened": True, "cores": 5, "floors": 4}})
    ws = openpyxl.load_workbook(BytesIO(data))["Cores"]
    row = next(r for r in range(2, ws.max_row + 1) if ws.cell(r, C_BUILDING).value == "A-H_B0001")
    assert ws.cell(row, C_B_CORES).value == 5
    assert ws.cell(row, C_ACTUAL_FLOORS).value == 4


def test_cores_workbook_layout(generic_dxf):
    from io import BytesIO

    import openpyxl

    from engine.cores_workbook import ALL_EXTRA_HEADERS, X_HEADERS, build_cores_excel

    data = build_cores_excel(generic_dxf, {"A-H_B0001": {"opened": True, "status": "duct", "cores": 5, "floors": 4,
                                                         "issues": [], "note": "كابل جديد"}})
    wb = openpyxl.load_workbook(BytesIO(data))
    assert wb.sheetnames == ["Summary", "All X-Boxes", "X7"]
    ws = wb["All X-Boxes"]
    assert [c.value for c in ws[1]] == X_HEADERS + ALL_EXTRA_HEADERS
    assert [c.value for c in wb["X7"][1]] == X_HEADERS
    row = [c.value for c in ws[2]]
    assert row[:6] == ["X7", "H1", "H1L1B1, H1L1B2", "A-H_B0001", 4, 5]
    assert row[6].startswith("=IF(")
    assert row[7:] == ["خلصت بمواسير", "كابل جديد"]
    assert wb["X7"]["F2"].value.startswith("=IF('All X-Boxes'!F2")


def test_floor_texts_matched_to_the_nearest_building_id():
    from engine.generic_loader import match_floor_texts

    ids = [(0, 0, 0.3), (10, 0, 0.3), (50, 50, 0.3)]
    texts = [
        (0.15, 0.0, True),    # a few cm off the first id
        (10.0, 3.5, True),    # 3.5 m from the second id, still its own
        (9.0, 0.5, False),    # closer to the second id, but on another layer
        (80, 80, True),       # far from everything: nobody's
    ]
    pairs = match_floor_texts(ids, texts)
    assert pairs[0] == 0
    assert pairs[1] in (1, 2) and 2 not in pairs     # third id has nothing near it
    assert len(set(pairs.values())) == len(pairs)    # one text per building


def test_floors_found_next_to_building_ids(tmp_path):
    from engine.generic_loader import _buildings_from_text

    doc = ezdxf.new("R2004")
    msp = doc.modelspace()
    msp.add_text("A-H_B0001", dxfattribs={"layer": "Building ID", "insert": (0, 0), "height": 0.3})
    msp.add_text("2F_4", dxfattribs={"layer": "users", "insert": (0.15, 0), "height": 0.3})
    msp.add_text("A-H_B0002", dxfattribs={"layer": "Building ID", "insert": (12, 0), "height": 0.3})
    msp.add_text("10F_30", dxfattribs={"layer": "1111", "insert": (12.4, 0.3), "height": 0.3})
    found = {b.attribs["RMSID"]: (b.attribs.get("NUMBEROFFLOORS"), b.attribs.get("NUMBEROFPONUSERS"))
             for b in _buildings_from_text(msp, None)}
    assert found == {"A-H_B0001": ("2", "4"), "A-H_B0002": ("10", "30")}


def test_summary_counts_numbers_typed_as_text(generic_dxf):
    """A number typed as text (Arabic keyboard, pasted) still counts as done, and is flagged."""
    from io import BytesIO

    import openpyxl

    from engine.cores_workbook import SUMMARY_HEADERS, build_cores_excel

    wb = openpyxl.load_workbook(BytesIO(build_cores_excel(generic_dxf)))
    summary = wb["Summary"]
    assert [c.value for c in summary[1]] == SUMMARY_HEADERS
    done, cores, flagged = (summary.cell(row=2, column=c).value for c in (3, 6, 7))
    assert done.startswith("=COUNTIFS(") and '"<>"' in done and ",0)" in done   # anything but empty or 0
    assert cores.startswith("=SUMIF(")
    assert "ISTEXT(" in flagged
    rules = [r.formula[0] for rng in wb["All X-Boxes"].conditional_formatting for r in rng.rules]
    assert any("ISNUMBER(E2)" in f for f in rules)


def test_no_cores_is_zero_and_not_remaining(generic_dxf):
    """A building that gets no cores: 0 in the sheet, its own Summary column, not in Remaining."""
    from io import BytesIO

    import openpyxl

    from engine.cores_workbook import build_cores_excel, typed_cores

    assert typed_cores({"status": "no_cores"}) == 0
    assert typed_cores({"status": "blocked", "cores": 3}) is None     # not finished: left blank
    assert typed_cores({"opened": False}) is None                     # old "not opened" is blank, not 0
    assert typed_cores({"status": "done", "cores": 6}) == 6
    wb = openpyxl.load_workbook(BytesIO(build_cores_excel(generic_dxf, {"A-H_B0001": {"status": "no_cores"}})))
    row = [c.value for c in wb["All X-Boxes"][2]]
    assert row[5] == 0 and row[7] == "لا يتم فتح كور"
    summary = wb["Summary"]
    assert summary.cell(row=1, column=4).value == "No cores"
    assert summary.cell(row=2, column=5).value == "=B2-C2-D2"


def test_floor_text_inside_footprint_is_used_when_far_from_id():
    """The floors text sits 6 m from the id (beyond the radius) but inside the same building."""
    from engine.generic_loader import _buildings_from_text

    doc = ezdxf.new("R2004")
    msp = doc.modelspace()
    msp.add_text("A-H_B0001", dxfattribs={"layer": "Building ID", "insert": (1, 1), "height": 0.3})
    msp.add_text("4F_9", dxfattribs={"layer": "users", "insert": (7, 1), "height": 0.3})
    footprint = [(0, 0), (8, 0), (8, 3), (0, 3)]
    meta = {}
    found = _buildings_from_text(msp, None, [footprint], meta)
    assert (found[0].attribs.get("NUMBEROFFLOORS"), found[0].attribs.get("NUMBEROFPONUSERS")) == ("4", "9")
    assert meta["unpaired_floor_texts"] == 0


def test_repeated_building_id_is_reported():
    from engine.generic_loader import _buildings_from_text

    doc = ezdxf.new("R2004")
    msp = doc.modelspace()
    for x in (0, 20):
        msp.add_text("A-H_B0007", dxfattribs={"layer": "Building ID", "insert": (x, 0), "height": 0.3})
    meta = {}
    assert len(_buildings_from_text(msp, None, [], meta)) == 1
    assert meta["repeated_ids"] == ["A-H_B0007"]


def test_end_sub_conflict_settled_by_place_on_leg():
    from engine.generic_loader import _settle_end_conflicts
    from engine.models import Device

    def fat(name, conflict=False):
        attribs = {"XBOXNAME": "X1", "NAME": name, "PORTNUMS": "8", "DEVICETYPE": "END",
                   "PRODUCTSPECIFICATION": "8port_END"}
        if conflict:
            attribs["END_CONFLICT"] = "layer=END attr=SUB"
        return Device(handle=name, block="FAT_8P", layer="FAT", x=0, y=0, attribs=attribs)

    middle, last = fat("H1L1B2", True), fat("H1L1B3", True)
    _settle_end_conflicts([fat("H1L1B1"), middle, last])
    assert middle.attribs["PRODUCTSPECIFICATION"] == "8port_Subbox"
    assert last.attribs["PRODUCTSPECIFICATION"] == "8port_END"


def test_real_drawings_data_check():
    """Uploaded drawings: the known findings are reported (skipped when the files are absent)."""
    import os

    import pytest

    from engine.data_check import build_check
    from engine.loader import load

    path = "/mnt/user-data/uploads/Abdelfatah.dxf"
    if not os.path.exists(path):
        pytest.skip("drawing not available")
    checks = {c["id"]: c for c in build_check(load(path))["checks"]}
    assert checks["buildings_only_in_copies"]["items"] == ["A-H_B3544", "A-H_B3731", "A-H_B3966"]
    assert checks["end_sub_conflict"]["count"] == 2
    assert checks["no_floors"]["count"] == 0
    assert checks["odd_length"]["count"] == 0
