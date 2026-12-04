import pytest

from engine.rules import _branch_fit, _classify_leg, misplaced_closures
from engine.topology import build_tree


@pytest.mark.parametrize("seq, closures, expected", [
    # straight legs
    (("S37", "S37", "S55", "E"), [], None),
    (("S37", "S37", "S55"), [], ("leg_ends_with_sub", "info")),
    (("S37",), [], ("leg_ends_with_sub", "info")),
    # branch shapes without a closure
    (("S55", "E", "S55", "E"), [], ("branch_pattern_without_closure", "error")),
    (("S37", "S55", "E", "E"), [], ("branch_pattern_without_closure", "error")),
    (("S55", "S55"), [], ("unexpected_leg_pattern", "warning")),
    # legs with one closure
    (("S55", "E", "S55", "E"), ["C55"], None),
    (("S37", "S55", "E", "E"), ["C73"], None),
    (("S55", "E", "S55"), ["C55"], ("leg_ends_with_sub", "info")),
    (("S55", "S55"), ["C55"], ("leg_ends_with_sub", "info")),
    (("S37", "S37", "S55", "E"), ["C73"], ("closure_on_straight_leg", "warning")),
    # more than one closure
    (("S55", "E", "S55", "E"), ["C73", "C55"], ("unexpected_leg_pattern", "warning")),
])
def test_classify_leg(seq, closures, expected):
    assert _classify_leg(seq, closures) == expected


@pytest.mark.parametrize("seq, code, expected", [
    (("S55", "E", "S55", "E"), "C55", "full"),
    (("S37", "S55", "E", "E"), "C73", "full"),
    (("S55", "S55"), "C55", "partial"),
    (("S37", "S55", "E"), "C73", "partial"),
    (("S37", "S37", "S55", "E"), "C73", None),
])
def test_branch_fit(seq, code, expected):
    assert _branch_fit(seq, code) == expected


def test_tree_holds_every_device(drawing):
    tree, unparsed = build_tree(drawing)
    legs = [leg for xb in tree.values() for hub in xb.hubs.values() for leg in hub.legs.values()]
    fats = sum(len(devs) for leg in legs for devs in leg.boxes.values())
    closures = sum(len(devs) for leg in legs for devs in leg.closures.values())
    assert (fats, closures, len(unparsed)) == (2220, 158, 0)


def test_misplaced_closures_in_original(drawing):
    renames = {(i.data["xbox"], i.data["name"], i.fix["value"])
               for i in misplaced_closures(drawing)}
    assert renames == {
        ("X1", "H3L2C1", "H3L4C1"),
        ("X1", "H7L2C1", "H7L4C1"),
        ("X2", "H5L2C1", "H5L4C1"),
        ("X3", "H1L2C1", "H1L3C1"),
        ("X3", "H8L2C1", "H8L4C1"),
    }
