from collections import Counter

from engine.zones import build_zones, zone_of


def test_each_boundary_contains_exactly_one_xbox(drawing):
    labels = sorted(label for label, _ in build_zones(drawing))
    assert labels == sorted(f"X{i}" for i in range(1, 25))


def test_building_assignment(drawing):
    zones = build_zones(drawing)
    result = Counter(zone_of((b.x, b.y), zones) for b in drawing.buildings)

    overlaps = {label: n for label, n in result.items() if label.startswith("OVERLAP")}
    assert sum(overlaps.values()) == 5
    for label in overlaps:
        assert set(label.split(":")[1].split("/")) == {"X14", "X24"}

    assert "UNASSIGNED" not in result
    assigned = sum(n for label, n in result.items() if label.startswith("X"))
    assert assigned == 996
