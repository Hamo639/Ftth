from engine.models import Building, Device, Drawing
from engine.service import OK, ServiceMap

SQ = lambda x0, y0, s: [(x0, y0), (x0 + s, y0), (x0 + s, y0 + s), (x0, y0 + s)]  # noqa: E731


def _fat(name, x, y):
    return Device(name, "FAT_8P", "FAT", x, y, {"XBOXNAME": "X1", "NAME": name, "CABLE_LENGTH": "20"})


def _drawing():
    # building A (box on it) and B (no box) share one FAT boundary; building C has its own boundary,
    # and a box of another leg (H2L1B1) is the nearest box to B.
    a = Building("a", "MDU", 5, 5, {"RMSID": "A"})
    b = Building("b", "MDU", 25, 5, {"RMSID": "B"})
    c = Building("c", "MDU", 45, 5, {"RMSID": "C"})
    fats = [_fat("H1L1B1", 6, 6), _fat("H1L1B2", 7, 7), _fat("H2L1B1", 41, 6)]
    d = Drawing(devices=fats, buildings=[a, b, c], boundaries=[],
                footprints=[SQ(0, 0, 10), SQ(20, 0, 10), SQ(40, 0, 10)])
    d.meta["fat_boundaries"] = [SQ(-1, -1, 33), SQ(38, -1, 13)]
    return d


def test_building_without_box_is_served_by_its_fat_boundary_not_the_nearest_box():
    s = ServiceMap(_drawing())
    b = next(x for x in s.drawing.buildings if x.attribs["RMSID"] == "B")
    assert s.served_how[b.handle] == "FAT boundary"
    assert [d.name for d in s.served_by[b.handle]] == ["H1L1B1", "H1L1B2"]
    assert s.neighbours[b.handle] == ["A"]
    assert all(v == OK for v in s.check.values())
    assert s.problems() == []


def test_box_whose_boundary_holds_another_building_is_flagged():
    d = _drawing()
    d.meta["fat_boundaries"] = [SQ(19, -1, 12), SQ(38, -1, 13), SQ(5.5, 5.5, 2)]  # A boxes: boundary without A
    s = ServiceMap(d)
    assert s.check[d.devices[0].handle].startswith("⚠")
