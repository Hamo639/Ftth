"""Cable lines on the drawing, sorted into a few kinds for the map."""

import re


def cable_kind(layer: str) -> str | None:
    """'feeder' | 'qlc' | 'single' | 'drop' | 'duct' | None (not a cable layer)."""
    name = layer.lower()
    if "duct" in name or "e_duc" in name:
        return "duct"
    if name == "qlc" or name == "fc4" or "4 core" in name:
        return "qlc"
    if name == "sfc" or "1 core" in name or "single" in name:
        return "single"
    if name == "ofc" or "drop" in name:
        return "drop"
    if "adss" in name or "abf" in name or re.fullmatch(r"fc\d+", name) or re.search(r"\d+\s*fo\b", name):
        return "feeder"
    return None


def read_cables(msp, decode, keep=lambda points: True, layers: list | None = None):
    """(kind, points) of every cable line; the layer names go into `layers` (same order) if given."""
    cables = []
    for e in msp.query("LWPOLYLINE LINE"):
        layer = decode(e.dxf.layer)
        kind = cable_kind(layer)
        if kind is None:
            continue
        if e.dxftype() == "LINE":
            points = [(e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y)]
        else:
            points = [(x, y) for x, y in e.get_points("xy")]
        if len(points) >= 2 and keep(points):
            cables.append((kind, points))
            if layers is not None:
                layers.append(layer)
    return cables


def other_symbol(e, decode) -> dict:
    """A block on the map that is neither a network box nor a building (feeder closure, manhole...)."""
    label = ""
    for a in getattr(e, "attribs", []):
        text = decode(a.dxf.text).strip()
        if text:
            label = text
            break
    p = e.dxf.insert
    return {"handle": e.dxf.handle, "block": e.dxf.name, "layer": decode(e.dxf.layer),
            "label": label, "x": p.x, "y": p.y}
