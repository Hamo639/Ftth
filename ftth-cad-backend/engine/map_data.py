from .excel_export import box_kind, fat_type
from .linking import BuildingLinker
from .models import Drawing
from .service import ServiceMap
from .zones import build_zones, zone_of

DEFAULT_UTM_ZONE = 36  # Egypt (Alexandria) drawings use UTM zone 36N


def _r(value: float, digits: int = 2) -> float:
    return round(value, digits)


def _utm_zone(drawing: Drawing) -> int:
    """Read the zone from a building that carries a longitude, else use the default."""
    for b in drawing.buildings:
        try:
            lon = float(b.attribs.get("LONGITUDE", ""))
        except ValueError:
            continue
        if -180 <= lon <= 180:
            return int((lon + 180) // 6) + 1
    return DEFAULT_UTM_ZONE


def build_map(drawing: Drawing) -> dict:
    zones = build_zones(drawing)
    linker = BuildingLinker(drawing.buildings, drawing.footprints)
    service = ServiceMap(drawing, linker)  # X-Box of each building = X-Box of the boxes that serve it

    zone_items = [
        {"label": label, "points": [[_r(x), _r(y)] for x, y in poly.vertices]}
        for label, poly in zones
    ]

    buildings = []
    for b in drawing.buildings:
        a = b.attribs
        buildings.append({
            "handle": b.handle,
            "rmsid": a.get("RMSID", ""),
            "name": a.get("NAME", ""),
            "address": a.get("ADDRESS", ""),
            "xbox": service.xbox.get(b.handle) or zone_of((b.x, b.y), zones),
            "served_by": ([f"{d.xbox}/{d.name}" for d in service.served_by.get(b.handle, [])]
                          if service.served_how.get(b.handle) in ("FAT boundary", "nearest box") else []),
            "x": _r(b.x),
            "y": _r(b.y),
            "type": a.get("BUILDINGTYPE", ""),
            "floors": a.get("NUMBEROFFLOORS", ""),
            "units_per_floor": a.get("UNITPERFLOOR", ""),
            "households": a.get("TOTALHOUSEHOLD", ""),
            "commercial": a.get("NO.COMMERCIAL", ""),
            "pon_users": a.get("NUMBEROFPONUSERS", ""),
        })

    devices = []
    for d in drawing.devices:
        building, _dist, _method = linker.find(d.x, d.y)
        ports = d.attribs.get("PORTNUMS", "")
        devices.append({
            "handle": d.handle,
            "block": d.block,
            "layer": d.layer,
            "name": d.name or "",
            "xbox": d.xbox or "",
            "x": _r(d.x),
            "y": _r(d.y),
            "type": fat_type(d),
            "floor": d.attribs.get("BOX_LOCATION", ""),
            "ports": int(ports) if str(ports).isdigit() else (8 if d.block == "FAT_8P" else 0),
            "cable_length": d.attribs.get("CABLE_LENGTH", ""),
            "kind": box_kind(d),
            "building": building.handle if building is not None else "",
        })

    footprints = [[[_r(x, 1), _r(y, 1)] for x, y in pts] for pts in drawing.footprints]
    # outlines that hold a building: walls a walking route has to go around
    obstacles = [[[_r(float(x), 1), _r(float(y), 1)] for x, y in pts] for _path, pts, _owner in linker.polys]
    outline_owner = [owner.handle for _path, _pts, owner in linker.polys]  # building of each obstacle outline
    cables = [{"kind": kind, "points": [[_r(x, 1), _r(y, 1)] for x, y in pts]}
              for kind, pts in drawing.cables]

    xs = [p[0] for z in zone_items for p in z["points"]] + [i["x"] for i in buildings + devices]
    ys = [p[1] for z in zone_items for p in z["points"]] + [i["y"] for i in buildings + devices]

    return {
        "bounds": {"min_x": min(xs), "min_y": min(ys), "max_x": max(xs), "max_y": max(ys)},
        "crs": {"type": "utm", "zone": _utm_zone(drawing), "north": True},
        "zones": zone_items,
        "buildings": buildings,
        "devices": devices,
        "footprints": footprints,
        "obstacles": obstacles,
        "outline_owner": outline_owner,
        "cables": cables,
    }
