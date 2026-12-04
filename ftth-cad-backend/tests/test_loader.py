from collections import Counter

from engine.loader import decode, normalize_tag


def test_decode_unicode_escapes():
    assert decode(r"\U+0634\U+0627\U+0631\U+0639 11") == "شارع 11"


def test_decode_leaves_plain_text():
    assert decode("Gate 10") == "Gate 10"


def test_normalize_tag_strips_trailing_dot_only():
    assert normalize_tag("RAISER.") == "RAISER"
    assert normalize_tag("NO.COMMERCIAL.") == "NO.COMMERCIAL"


def test_counts(drawing):
    assert len(drawing.devices) == 2560
    assert len(drawing.buildings) == 1001
    assert len(drawing.boundaries) == 24


def test_devices_by_block(drawing):
    assert Counter(d.block for d in drawing.devices) == {
        "FAT_8P": 2220,
        "HUB_BOX_4P": 158,
        "Branch_box": 158,
        "X_BOX_8P": 24,
    }


def test_attrib_tags_are_normalized(drawing):
    assert all(not tag.endswith(".") for b in drawing.buildings for tag in b.attribs)


def test_every_building_has_xdata(drawing):
    assert all(len(b.xdata) == 39 for b in drawing.buildings)


def test_addresses_are_decoded(drawing):
    assert not any("\\U+" in b.attribs.get("ADDRESS", "") for b in drawing.buildings)
