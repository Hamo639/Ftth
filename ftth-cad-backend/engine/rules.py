import math
import re
from collections import defaultdict

from .issues import Issue
from .models import Drawing
from .topology import build_tree
from .zones import build_zones, zone_of

RATIO_BY_SPEC = {
    "8port_70_30_Subbox": "7:3",
    "8port_50_50_Subbox": "5:5",
}
PON_WARNING_THRESHOLD = 5

LAYER_CODE = {
    "FAT_8P_3070_S": "S37",
    "FAT_8P_5050_S": "S55",
    "FAT_8P_E": "E",
    "Branch_5050": "C55",
    "Branch_3070": "C73",
}
STRAIGHT = ("S37", "S37", "S55", "E")

# A branch box splits a leg into two paths (SOP p.41-42).
BRANCH_PATHS = {
    "C55": (("S55", "E"), ("S55", "E")),
    "C73": (("S37", "S55", "E"), ("E",)),
}


def to_int(value):
    try:
        return int(str(value).strip())
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# Device identity
# ---------------------------------------------------------------------------

STACK_DISTANCE = 0.5  # metres: copies closer than this are the same symbol drawn twice


def _box_signature(d):
    return d.layer, d.attribs.get("BOX_LOCATION"), d.attribs.get("PRODUCTSPECIFICATION")


def _stacked_copies(devs) -> bool:
    """Same spot, same box type, same floor: one symbol drawn twice, not two boxes."""
    first = devs[0]
    return all(abs(d.x - first.x) <= STACK_DISTANCE and abs(d.y - first.y) <= STACK_DISTANCE
               and _box_signature(d) == _box_signature(first) for d in devs[1:])


def duplicate_device_keys(drawing: Drawing):
    groups = defaultdict(list)
    for dev in drawing.devices:
        groups[dev.key].append(dev)
    for (xbox, name), devs in groups.items():
        if len(devs) > 1 and _stacked_copies(devs):
            yield Issue(
                rule="duplicate_symbol",
                severity="warning",
                message=f"{xbox}/{name} is drawn {len(devs)} times on the same spot",
                handles=[d.handle for d in devs],
                data={"xbox": xbox, "name": name},
            )
        elif len(devs) > 1:
            yield Issue(
                rule="duplicate_device_key",
                severity="error",
                message=f"{len(devs)} devices share the name {xbox}/{name}",
                handles=[d.handle for d in devs],
                data={"xbox": xbox, "name": name, "layers": [d.layer for d in devs]},
            )


HUB_EVIDENCE_RATIO = 2.0   # the same-named hub in the area must be at least this many times closer
HUB_EVIDENCE_MAX = 60.0    # ... and within this many metres


def _hub_evidence(d, zone: str, hubs: dict) -> bool:
    """True when the box sits right by the hub of its name in `zone`, and much closer to it
    than to that hub in the X-Box written on the box: e.g. H6L2C1 is 8 m from X16/H6 but
    27 m from X15/H6, so it belongs to X16 whatever its XBOXNAME says."""
    if d.block in ("HUB_BOX_4P", "X_BOX_8P"):
        return False
    m = re.match(r"H\d+", d.name or "")
    near = hubs.get((zone, m[0])) if m else None
    if near is None:
        return False
    here = math.dist((near.x, near.y), (d.x, d.y))
    other = hubs.get((d.xbox, m[0]))
    there = math.dist((other.x, other.y), (d.x, d.y)) if other is not None else math.inf
    return here <= HUB_EVIDENCE_MAX and there >= HUB_EVIDENCE_RATIO * here


def device_zone_mismatch(drawing: Drawing):
    zones = build_zones(drawing)
    hubs = {(h.xbox, h.name): h for h in drawing.devices if h.block == "HUB_BOX_4P"}
    for d in drawing.devices:
        zone = zone_of((d.x, d.y), zones)
        if not zone.startswith("X") or zone == d.xbox:
            continue
        if d.block == "X_BOX_8P" and d.name == d.xbox:
            continue  # an X-Box cabinet may stand at the edge of a neighbouring area
        upstream = d.attribs.get("UPSTREAMDEVICE")
        confidence = "high" if upstream == zone or _hub_evidence(d, zone, hubs) else "low"
        yield Issue(
            rule="device_zone_mismatch",
            severity="error",
            message=f"{d.xbox}/{d.name} ({d.block}) is located inside {zone}",
            handles=[d.handle],
            data={"xbox": d.xbox, "name": d.name, "block": d.block,
                  "located_in": zone, "upstream": upstream, "confidence": confidence},
            fix={"attrib": "XBOXNAME", "value": zone},
        )


# ---------------------------------------------------------------------------
# Network tree helpers
# ---------------------------------------------------------------------------

def _iter_legs(tree):
    for x, xb in tree.items():
        for h, hub in xb.hubs.items():
            for l, leg in hub.legs.items():
                yield x, h, l, leg


def _leg_signature(leg):
    """Return (seq, closures) or None if the leg is empty or has duplicates."""
    slots = list(leg.boxes.values()) + list(leg.closures.values())
    if not leg.boxes or any(len(s) > 1 for s in slots):
        return None
    seq = tuple(LAYER_CODE.get(leg.boxes[n][0].layer, "?") for n in sorted(leg.boxes))
    closures = [LAYER_CODE.get(leg.closures[n][0].layer, "?") for n in sorted(leg.closures)]
    if "?" in seq or "?" in closures:
        return None  # box types this drawing style does not encode (e.g. no split ratio)
    return seq, closures


def _is_prefix(seq: tuple, full: tuple) -> bool:
    return 0 < len(seq) <= len(full) and seq == full[: len(seq)]


def _branch_fit(seq: tuple, code: str):
    """'full', 'partial' or None: does seq look like the two paths of this branch?"""
    paths = BRANCH_PATHS.get(code)
    if not paths:
        return None
    first, second = paths
    if seq == first + second:
        return "full"
    for cut in range(1, len(seq) + 1):
        a, b = seq[:cut], seq[cut:]
        if _is_prefix(a, first) and (not b or _is_prefix(b, second)):
            return "partial"
    return None


def _classify_leg(seq: tuple, closures: list[str]):
    if not closures:
        if seq == STRAIGHT:
            return None
        if _is_prefix(seq, STRAIGHT):
            return "leg_ends_with_sub", "info"
        if any(_branch_fit(seq, code) == "full" for code in BRANCH_PATHS):
            return "branch_pattern_without_closure", "error"
        return "unexpected_leg_pattern", "warning"

    if len(closures) > 1:
        return "unexpected_leg_pattern", "warning"
    fit = _branch_fit(seq, closures[0])
    if fit == "full":
        return None
    if fit == "partial":
        return "leg_ends_with_sub", "info"
    if _is_prefix(seq, STRAIGHT):
        return "closure_on_straight_leg", "warning"
    return "unexpected_leg_pattern", "warning"


# ---------------------------------------------------------------------------
# Network tree rules
# ---------------------------------------------------------------------------

def orphan_hubs(drawing: Drawing):
    tree, _ = build_tree(drawing)
    for x, xb in tree.items():
        for h, hub in xb.hubs.items():
            if hub.devices:
                continue
            members = [d for leg in hub.legs.values()
                       for group in (leg.boxes, leg.closures)
                       for devs in group.values() for d in devs]
            yield Issue(
                rule="orphan_hub",
                severity="error",
                message=f"{x}/H{h} has {len(members)} device(s) but no HUB box",
                handles=[d.handle for d in members],
                data={"xbox": x, "hub": f"H{h}"},
            )


def _numbering_scheme(tree) -> str:
    """'leg' if box numbers restart at B1 on every leg, 'hub' if they run on across the hub."""
    legs = [leg for _, _, _, leg in _iter_legs(tree) if leg.boxes]
    starting_at_one = sum(1 for leg in legs if min(leg.boxes) == 1)
    return "leg" if legs and starting_at_one / len(legs) >= 0.8 else "hub"


def leg_numbering_gaps(drawing: Drawing):
    tree, _ = build_tree(drawing)
    if _numbering_scheme(tree) == "leg":
        groups = [(x, f"H{h}L{l}", {n: leg.boxes[n] for n in leg.boxes})
                  for x, h, l, leg in _iter_legs(tree)]
    else:
        groups = []
        for x, xb in tree.items():
            for h, hub in xb.hubs.items():
                boxes = {}
                for leg in hub.legs.values():
                    for n, devs in leg.boxes.items():
                        boxes.setdefault(n, []).extend(devs)
                groups.append((x, f"H{h}", boxes))

    for x, where, boxes in groups:
        nums = sorted(boxes)
        if not nums or nums == list(range(1, nums[-1] + 1)):
            continue
        missing = sorted(set(range(1, nums[-1] + 1)) - set(nums))
        yield Issue(
            rule="leg_numbering_gap",
            severity="warning",
            message=f"{x}/{where} is missing " + ", ".join(f"B{n}" for n in missing),
            handles=[d.handle for n in nums for d in boxes[n]],
            data={"xbox": x, "leg": where, "boxes": nums, "missing": missing},
        )


def leg_patterns(drawing: Drawing):
    tree, _ = build_tree(drawing)
    for x, h, l, leg in _iter_legs(tree):
        signature = _leg_signature(leg)
        if signature is None:
            continue  # empty legs and duplicates are reported by other rules
        seq, closures = signature
        result = _classify_leg(seq, closures)
        if result is None:
            continue
        rule, severity = result
        suffix = f" with {', '.join(closures)}" if closures else ""
        yield Issue(
            rule=rule,
            severity=severity,
            message=f"{x}/H{h}L{l}: {' > '.join(seq)}{suffix}",
            handles=[d.handle for group in (leg.boxes, leg.closures)
                     for devs in group.values() for d in devs],
            data={"xbox": x, "leg": f"H{h}L{l}", "pattern": list(seq), "closures": closures},
        )


def misplaced_closures(drawing: Drawing):
    tree, _ = build_tree(drawing)
    for x, xb in tree.items():
        for h, hub in xb.hubs.items():
            sources, targets = [], []
            for l, leg in hub.legs.items():
                signature = _leg_signature(leg)
                if signature is None:
                    continue
                seq, closures = signature
                if (len(closures) == 1 and _branch_fit(seq, closures[0]) is None
                        and _is_prefix(seq, STRAIGHT)):
                    n = next(iter(leg.closures))
                    sources.append((l, leg.closures[n][0], n, closures[0]))
                if not closures:
                    for code in BRANCH_PATHS:
                        if _branch_fit(seq, code) == "full":
                            targets.append((l, code))

            for l_from, dev, n, code in sources:
                matches = [l_to for l_to, c in targets if c == code]
                if len(matches) != 1:
                    continue
                l_to = matches[0]
                yield Issue(
                    rule="misplaced_closure",
                    severity="error",
                    message=(f"{x}/{dev.name} ({code}) sits on straight leg L{l_from}; "
                             f"L{l_to} has a {code} branch pattern without a closure"),
                    handles=[dev.handle],
                    data={"xbox": x, "name": dev.name, "from_leg": f"H{h}L{l_from}",
                          "to_leg": f"H{h}L{l_to}", "confidence": "high"},
                    fix={"attrib": "NAME", "value": f"H{h}L{l_to}C{n}"},
                )


# ---------------------------------------------------------------------------
# Device attributes
# ---------------------------------------------------------------------------

def missing_split_ratio(drawing: Drawing):
    for dev in drawing.devices:
        if dev.block != "FAT_8P" or dev.attribs.get("SPLITRATIO"):
            continue
        spec = dev.attribs.get("PRODUCTSPECIFICATION")
        if spec in RATIO_BY_SPEC:
            yield Issue(
                rule="missing_split_ratio",
                severity="info",
                message=f"{dev.xbox}/{dev.name} has no SPLITRATIO",
                handles=[dev.handle],
                data={"spec": spec, "layer": dev.layer},
                fix={"attrib": "SPLITRATIO", "value": RATIO_BY_SPEC[spec]},
            )


# ---------------------------------------------------------------------------
# Buildings
# ---------------------------------------------------------------------------

def pon_source_conflict(drawing: Drawing):
    for b in drawing.buildings:
        a = to_int(b.attribs.get("NUMBEROFPONUSERS"))
        x = to_int(b.xdata.get("ponusernumber"))
        if a is None or x is None or a == x:
            continue
        rmsid = b.attribs.get("RMSID")
        yield Issue(
            rule="pon_source_conflict",
            severity="warning" if abs(x - a) > PON_WARNING_THRESHOLD else "info",
            message=f"{rmsid}: PON users attrib={a} xdata={x}",
            handles=[b.handle],
            data={"rmsid": rmsid, "attrib": a, "xdata": x, "diff": x - a},
        )


def empty_building_with_users(drawing: Drawing):
    for b in drawing.buildings:
        users = to_int(b.attribs.get("NUMBEROFPONUSERS")) or 0
        if b.attribs.get("BUILDINGTYPE") == "Empty" and users > 0:
            rmsid = b.attribs.get("RMSID")
            yield Issue(
                rule="empty_building_with_users",
                severity="warning",
                message=f"{rmsid} is marked Empty but has {users} PON users",
                handles=[b.handle],
                data={"rmsid": rmsid, "users": users},
            )


RULES = [
    duplicate_device_keys,
    device_zone_mismatch,
    orphan_hubs,
    leg_numbering_gaps,
    leg_patterns,
    misplaced_closures,
    missing_split_ratio,
    pon_source_conflict,
    empty_building_with_users,
]
