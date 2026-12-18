import re

import ezdxf

from .cables import other_symbol, read_cables
from .diagram import read_diagram
from .models import Boundary, Building, Device, Drawing

NOT_MATERIAL_BLOCKS = {"EMPTY", "MDU"}  # empty plots and buildings: never counted as materials

NETWORK_BLOCKS = {"X_BOX_8P", "HUB_BOX_4P", "Branch_box", "FAT_8P"}
BUILDING_BLOCK = "MDU"
BOUNDARY_LAYER = "DU boundary"
FOOTPRINT_LAYER = "basemap"
UNICODE_ESC = re.compile(r"\\U\+([0-9A-Fa-f]{4})")


def decode(text: str) -> str:
    return UNICODE_ESC.sub(lambda m: chr(int(m.group(1), 16)), text)


def normalize_tag(tag: str) -> str:
    return tag.strip().rstrip(".")


def read_attribs(insert) -> dict:
    return {
        normalize_tag(a.dxf.tag): decode(a.dxf.text.strip())
        for a in insert.attribs
    }


def read_xdata(entity) -> dict:
    if not entity.xdata:
        return {}
    result = {}
    for appid in entity.xdata.data:
        values = [decode(str(tag.value)) for tag in entity.get_xdata(appid)]
        result[appid] = values[0] if len(values) == 1 else values
    return result


FAT_AREA_LAYER = "fat boundary"
COPY_GAP = 100.0      # X-Box areas closer than this belong to the same copy of the map
COPY_MARGIN = 100.0   # metres around the main copy that still count as "on the map"
COMPARED_TAGS = ("PRODUCTSPECIFICATION", "CABLE_LENGTH", "DISTANCE", "PORTNUMS", "DEVICETYPE", "FEED_CABLE")


def _map_copies(boundaries) -> list[tuple[tuple, tuple]]:
    """Bounding boxes of the copies of the map: X-Box areas that touch each other form one copy."""
    boxes = []
    for b in boundaries:
        if b.points:
            xs, ys = zip(*b.points)
            boxes.append([min(xs), min(ys), max(xs), max(ys)])
    parent = list(range(len(boxes)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            a, b = boxes[i], boxes[j]
            gap = max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3], 0.0)
            if gap < COPY_GAP:
                parent[root(i)] = root(j)
    groups: dict[int, list] = {}
    for i, b in enumerate(boxes):
        groups.setdefault(root(i), []).append(b)
    return [((min(b[0] for b in g) - COPY_MARGIN, min(b[1] for b in g) - COPY_MARGIN),
             (max(b[2] for b in g) + COPY_MARGIN, max(b[3] for b in g) + COPY_MARGIN))
            for g in groups.values()]


def _inside(region, x, y) -> bool:
    (x0, y0), (x1, y1) = region
    return x0 <= x <= x1 and y0 <= y <= y1


def _keep_main_copy(devices, buildings, boundaries, footprints, cables, layers, others,
                    fat_areas=None) -> dict | None:
    """LLD drawings carry the same map several times side by side (map, cable view, feeder view,
    diagram). Keep the copy with the most boxes: that is the complete one. Returns what was dropped,
    or None when the drawing has a single map."""
    copies = _map_copies(boundaries)
    if len(copies) < 2:
        return None
    count = [sum(_inside(c, d.x, d.y) for d in devices) for c in copies]
    main = copies[count.index(max(count))]
    on = lambda x, y: _inside(main, x, y)  # noqa: E731

    kept = [d for d in devices if on(d.x, d.y)]
    dropped = [d for d in devices if not on(d.x, d.y)]
    by_key = {(d.block, d.xbox, d.name): d for d in kept}
    only_in_copies, differs = [], set()
    for d in dropped:
        twin = by_key.get((d.block, d.xbox, d.name))
        if twin is None:
            only_in_copies.append({"xbox": d.xbox or "", "name": d.name or "", "block": d.block})
            continue
        for tag in COMPARED_TAGS:
            if (d.attribs.get(tag) or "") != (twin.attribs.get(tag) or "") and d.attribs.get(tag):
                differs.add(f"{d.xbox}/{d.name} {tag}: {twin.attribs.get(tag) or '—'} ≠ {d.attribs.get(tag)}")

    devices[:] = kept
    buildings[:] = [b for b in buildings if on(b.x, b.y)]
    boundaries[:] = [b for b in boundaries if on(*_centre(b.points))]
    footprints[:] = [f for f in footprints if f and on(*_centre(f))]
    pairs = [(c, l) for c, l in zip(cables, layers) if any(on(x, y) for x, y in c[1])]
    cables[:] = [c for c, _ in pairs]
    layers[:] = [l for _, l in pairs]
    others[:] = [o for o in others if on(o["x"], o["y"])]
    if fat_areas is not None:
        fat_areas[:] = [f for f in fat_areas if on(*_centre(f))]
    return {"copies": len(copies), "copies_dropped": len(dropped),
            "only_in_copies": only_in_copies, "copies_differ": sorted(differs)}


def _centre(points):
    xs, ys = zip(*points)
    return sum(xs) / len(xs), sum(ys) / len(ys)


def load(path: str) -> Drawing:
    doc = ezdxf.readfile(path)
    msp = doc.modelspace()

    block_names = {e.dxf.name for e in msp.query("INSERT")}
    if BUILDING_BLOCK not in block_names or not (block_names & NETWORK_BLOCKS):
        from .generic_loader import load_generic
        return load_generic(doc)
    devices, buildings, others = [], [], []

    for e in msp.query("INSERT"):
        p = e.dxf.insert
        common = dict(handle=e.dxf.handle, layer=e.dxf.layer, x=p.x, y=p.y,
                      attribs=read_attribs(e))
        if e.dxf.name in NETWORK_BLOCKS:
            devices.append(Device(block=e.dxf.name, **common))
        elif e.dxf.name == BUILDING_BLOCK:
            buildings.append(Building(xdata=read_xdata(e), **common))
        elif e.dxf.name.upper() not in NOT_MATERIAL_BLOCKS:
            others.append(other_symbol(e, decode))

    boundaries = [
        Boundary(handle=e.dxf.handle, layer=e.dxf.layer,
                 points=[(x, y) for x, y in e.get_points("xy")])
        for e in msp.query(f'LWPOLYLINE[layer=="{BOUNDARY_LAYER}"]')
    ]

    footprints = [
        [(x, y) for x, y in e.get_points("xy")]
        for e in msp.query(f'LWPOLYLINE[layer=="{FOOTPRINT_LAYER}"]')
    ]

    # the designer's FAT boundaries: each one holds a group of FATs and the buildings they serve
    fat_areas = [
        [(x, y) for x, y in e.get_points("xy")]
        for e in msp.query("LWPOLYLINE")
        if e.dxf.layer.strip().lower() == FAT_AREA_LAYER and len(e) >= 3
    ]

    layers: list[str] = []
    cables = read_cables(msp, decode, layers=layers)
    meta = {"other_symbols": others, "only_in_copies": [], "copies_differ": [],
            "diagram": read_diagram(msp, decode), "fat_boundaries": fat_areas}
    copies = _keep_main_copy(devices, buildings, boundaries, footprints, cables, layers, others, fat_areas)
    if copies:
        meta.update(copies)
    return Drawing(devices=devices, buildings=buildings, boundaries=boundaries,
                   footprints=footprints, cables=cables, cable_layers=layers, meta=meta)
