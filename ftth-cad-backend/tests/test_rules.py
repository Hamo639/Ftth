from engine.models import Building, Device, Drawing
from engine.rules import duplicate_device_keys, pon_source_conflict


# ---------- Unit tests: tiny hand-made drawings ----------

def make_fat(handle, xbox, name, x=0.0):
    return Device(handle=handle, block="FAT_8P", layer="FAT_8P_E", x=x, y=0,
                  attribs={"XBOXNAME": xbox, "NAME": name})


def make_building(handle, attrib_users, xdata_users):
    return Building(handle=handle, layer="MDU", x=0, y=0,
                    attribs={"RMSID": handle, "NUMBEROFPONUSERS": str(attrib_users)},
                    xdata={"ponusernumber": str(xdata_users)})


def test_duplicate_rule_groups_same_key_only():
    drawing = Drawing(
        devices=[make_fat("A", "X1", "H1L1B1", x=0),
                 make_fat("B", "X1", "H1L1B1", x=50),
                 make_fat("C", "X2", "H1L1B1", x=0)],
        buildings=[], boundaries=[],
    )
    issues = list(duplicate_device_keys(drawing))
    assert len(issues) == 1
    assert sorted(issues[0].handles) == ["A", "B"]
    assert issues[0].severity == "error"


def test_same_symbol_drawn_twice_is_only_a_warning():
    drawing = Drawing(devices=[make_fat("A", "X1", "H1L1B1"), make_fat("B", "X1", "H1L1B1")],
                      buildings=[], boundaries=[])
    issues = list(duplicate_device_keys(drawing))
    assert [(i.rule, i.severity) for i in issues] == [("duplicate_symbol", "warning")]


def test_pon_rule_severity_threshold():
    drawing = Drawing(
        devices=[],
        buildings=[make_building("same", 10, 10),
                   make_building("small", 10, 12),
                   make_building("edge", 10, 15),
                   make_building("big", 10, 20)],
        boundaries=[],
    )
    severities = {i.handles[0]: i.severity for i in pon_source_conflict(drawing)}
    assert severities == {"small": "info", "edge": "info", "big": "warning"}


# ---------- Integration tests: the real drawing ----------

def test_report_totals(report):
    s = report["summary"]
    assert s["issues"] == 988
    assert s["by_severity"] == {"error": 70, "warning": 184, "info": 734}
    assert s["by_rule"] == {
        "duplicate_device_key": 2,
        "device_zone_mismatch": 30,
        "orphan_hub": 1,
        "leg_numbering_gap": 1,
        "leg_ends_with_sub": 179,
        "closure_on_straight_leg": 23,
        "unexpected_leg_pattern": 4,
        "branch_pattern_without_closure": 32,
        "misplaced_closure": 5,
        "missing_split_ratio": 21,
        "pon_source_conflict": 687,
        "empty_building_with_users": 3,
    }


def test_fix_projection(report):
    after = report["after_fixes"]
    # every X-Box mismatch is fixed now, X15/H6L2C1 too (it sits 8 m from X16/H6, 27 m from X15/H6)
    assert after["rounds"] == [56, 1]
    assert len(after["fixes"]) == 57
    assert after["issues"] == 878
    assert after["by_severity"] == {"warning": 157, "info": 721}


def test_duplicates_are_the_known_pairs(report):
    keys = {(i["data"]["xbox"], i["data"]["name"])
            for i in report["issues"] if i["rule"] == "duplicate_device_key"}
    assert keys == {("X1", "H6L1C1"), ("X17", "H1L1C1")}


def test_split_ratio_fix_matches_layer(report):
    expected = {"FAT_8P_3070_S": "7:3", "FAT_8P_5050_S": "5:5"}
    fixes = [i for i in report["issues"] if i["rule"] == "missing_split_ratio"]
    assert fixes
    for issue in fixes:
        assert issue["fix"]["value"] == expected[issue["data"]["layer"]]


def test_known_pon_conflict(report):
    issue = next(i for i in report["issues"]
                 if i["rule"] == "pon_source_conflict" and i["data"]["rmsid"] == "B-0968")
    assert (issue["data"]["attrib"], issue["data"]["xdata"]) == (9, 16)
    assert issue["severity"] == "warning"


def test_map_payload(report):
    m = report["map"]
    assert (len(m["zones"]), len(m["buildings"]), len(m["devices"])) == (24, 1001, 2560)
