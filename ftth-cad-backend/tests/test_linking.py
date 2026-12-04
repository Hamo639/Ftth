import re
from pathlib import Path

import openpyxl
import pytest

from engine.linking import BuildingLinker
from engine.models import Building

TRUTH = Path(__file__).parent.parent / "samples" / "x8_truth.xlsx"


def test_box_inside_footprint_belongs_to_its_owner():
    a = Building(handle="a", layer="MDU", x=5, y=5, attribs={"RMSID": "A"})
    b = Building(handle="b", layer="MDU", x=25, y=5, attribs={"RMSID": "B"})
    square_a = [(0, 0), (10, 0), (10, 10), (0, 10)]
    square_b = [(20, 0), (30, 0), (30, 10), (20, 10)]
    linker = BuildingLinker([a, b], [square_a, square_b])

    # closer to B's label point, but inside A's footprint
    assert linker.find(9.5, 5)[0].attribs["RMSID"] == "A"
    # outside both footprints, closest edge is B
    assert linker.find(18, 5)[0].attribs["RMSID"] == "B"
    # far from everything
    assert linker.find(500, 500) == (None, None, None)


def test_hand_checked_x8_sheet(drawing):
    if not TRUTH.exists():
        pytest.skip(f"truth sheet not found: {TRUTH}")
    ws = openpyxl.load_workbook(TRUTH, data_only=True).worksheets[0]
    xbox = "X" + re.search(r"(\d+)", str(ws.cell(row=2, column=5).value))[1]
    truth = {str(r[1]).strip(): str(r[2]).strip()
             for r in ws.iter_rows(min_row=3, values_only=True) if r[1] and r[2]}

    from engine.fixes import apply_fixes
    from engine.report import run_rules
    fixed, _ = apply_fixes(drawing, run_rules(drawing))
    devices = {d.name: d for d in fixed.devices if d.xbox == xbox}
    linker = BuildingLinker(drawing.buildings, drawing.footprints)

    wrong = {name: (expected, linker.find(devices[name].x, devices[name].y)[0])
             for name, expected in truth.items()}
    wrong = {k: (e, b.attribs.get("RMSID") if b else None) for k, (e, b) in wrong.items()
             if not b or b.attribs.get("RMSID") != e}
    assert not wrong
