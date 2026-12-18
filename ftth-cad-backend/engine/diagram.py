"""The splitting diagram that LLD drawings carry next to the map.

Every box of the map is drawn again there as a small symbol with its own name, type and
cable length (SFCFIBER) — made by the design tool, not copied by hand. Comparing the two
is an independent check of what the engine read from the map.
"""

import re
from collections import Counter

FAT_END, FAT_SUB = "ENDBOX_8_PRE", "SUBBOX_8_PRE"
CLOSURES = {"BranchBox_5050_PRE": "5:5", "BranchBox_3070_PRE": "7:3"}
HUB, XBOX, MPO = "HUBBOX", "XBOX_24C", "CableLength_PRE"
SUB_RATIO = {"S-37": "70_30", "S-55": "50_50"}


def _num(text):
    m = re.match(r"\s*(\d+(?:\.\d+)?)", str(text or ""))
    return str(int(float(m[1]))) if m else ""


def read_diagram(msp, decode=lambda s: s) -> dict | None:
    rows, hubs, xboxes, mpo = [], 0, 0, Counter()
    for e in msp.query("INSERT"):
        name = e.dxf.name
        if name not in (FAT_END, FAT_SUB, HUB, XBOX, MPO) and name not in CLOSURES:
            continue
        a = {x.dxf.tag: decode(x.dxf.text).strip() for x in e.attribs}
        if name == HUB:
            hubs += 1
        elif name == XBOX:
            xboxes += 1
        elif name == MPO:
            mpo[_num(a.get("DISTANCE"))] += 1
        else:
            if name == FAT_END:
                kind = "FAT END"
            elif name == FAT_SUB:
                kind = f"FAT SUB {SUB_RATIO.get(a.get('TYPE', ''), a.get('TYPE', '?'))}"
            else:
                kind = f"Closure {CLOSURES[name]}"
            rows.append((kind, a.get("1NAME", ""), _num(a.get("SFCFIBER")), _num(a.get("DISTANCE"))))
    if not rows and not hubs:
        return None
    return {"boxes": rows, "hubs": hubs, "xboxes": xboxes, "hub_distances": dict(mpo)}


def map_kind(d) -> str | None:
    spec = d.attribs.get("PRODUCTSPECIFICATION", "")
    if d.block == "FAT_8P":
        if "END" in spec.upper():
            return "FAT END"
        return "FAT SUB " + ("50_50" if "50_50" in spec else "70_30" if "70_30" in spec else "?")
    if d.block == "Branch_box":
        return "Closure " + ("7:3" if "7:3" in spec or "3070" in d.layer else "5:5")
    return None


def compare(drawing) -> dict | None:
    """Differences between the map (as read) and the diagram; None when there is no diagram."""
    diagram = drawing.meta.get("diagram")
    if not diagram:
        return None
    on_map = Counter()
    for d in drawing.devices:
        kind = map_kind(d)
        if kind:
            on_map[(kind, d.name or "", _num(d.attribs.get("CABLE_LENGTH")), _num(d.attribs.get("DISTANCE")))] += 1
    in_diagram = Counter(tuple(r) for r in diagram["boxes"])
    fmt = lambda k, n: f"{k[0]} {k[1]} · cable {k[2] or '—'} m · distance {k[3] or '—'} m" + (f" ×{n}" if n > 1 else "")  # noqa: E731
    issues = [f"map only: {fmt(k, n)}" for k, n in sorted((on_map - in_diagram).items())]
    issues += [f"diagram only: {fmt(k, n)}" for k, n in sorted((in_diagram - on_map).items())]

    hubs = [d for d in drawing.devices if d.block == "HUB_BOX_4P"]
    xboxes = {d.name for d in drawing.devices if d.block == "X_BOX_8P"}
    if len(hubs) != diagram["hubs"]:
        issues.append(f"hubs: {len(hubs)} on map, {diagram['hubs']} in diagram")
    if diagram["xboxes"] and len(xboxes) != diagram["xboxes"]:
        issues.append(f"X-Boxes: {len(xboxes)} on map, {diagram['xboxes']} in diagram")
    if diagram["hub_distances"]:
        hub_d = Counter(_num(d.attribs.get("DISTANCE")) for d in hubs)
        diff = (hub_d - Counter(diagram["hub_distances"])) + (Counter(diagram["hub_distances"]) - hub_d)
        if diff:
            issues.append(f"hub cable distances differ for {sum(diff.values())} hub(s)")
    return {"boxes_compared": sum(in_diagram.values()), "matched": sum((on_map & in_diagram).values()),
            "hubs": diagram["hubs"], "issues": issues}
