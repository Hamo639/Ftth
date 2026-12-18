"""Load FTTH drawings that do not use the Asafra block names.

Instead of fixed block names, devices are recognised by what every DQODN drawing shares:
  * device names follow the SOP pattern  X12 / H3 / H3L2B4 / H3L2C1
  * the role (X-Box, Hub, closure, FAT) is written in the block or layer name
Buildings may be MDU blocks, or a building-id TEXT with a "floors_users" TEXT on top of it.

Many drawings also contain copies of the map for print sheets (overview maps, one sheet
per X-Box, schematic diagrams). Only the main map is kept: the largest cluster of
X-Box areas (DU boundaries) that touch each other.
"""

import re
from collections import defaultdict

import numpy as np
from matplotlib.path import Path

from .cables import other_symbol, read_cables
from .diagram import read_diagram
from .models import Boundary, Building, Device, Drawing

UNICODE_ESC = re.compile(r"\\U\+([0-9A-Fa-f]{4})")
XBOX_RE = re.compile(r"^X\d+$")
NAME_RE = re.compile(r"^(H\d+(?:L\d+[BC]\d+)?)")
FLOOR_RE = re.compile(r"^(GF|GC|OD|RF|B\d*|\d+F)$", re.IGNORECASE)
RATIO_RE = re.compile(r"(\d{1,2})\s*[:：]\s*(\d{1,2})")
USERS_RE = re.compile(r"^(\d+)\s*F\s*[_\-/ ]\s*(\d+)$", re.IGNORECASE)   # 10F_30, 10F-30, 10F/30
USERS_RADIUS = 4.0       # metres: a floors_users text this close to a building id belongs to it

XBOX_TAGS = ("XBOXNAME", "1NAME", "TYPE")
NAME_TAGS = ("NAME", "2NAME", "3NAME", "1NAME", "BOXNAME")
FLOOR_TAGS = ("BOX_LOCATION", "ADDRESS")
LENGTH_TAGS = ("CABLE_LENGTH", "DISTANCE")

NEIGHBOURS = 3           # how many nearby X-Box areas to look at when picking the main copy
REGION_MARGIN = 100.0    # metres around the main map that still counts as "on the map"


def decode(text: str) -> str:
    return UNICODE_ESC.sub(lambda m: chr(int(m.group(1), 16)), text or "")


def _role(block: str, layer: str, name: str) -> str | None:
    text = f"{block} {layer}".lower()
    if "closure" in text or "branch" in text:
        return "closure"
    if "hub" in text:
        return "hub"
    if "x-box" in text or "xbox" in text or "x_box" in text:
        return "xbox"
    if "fat" in text or "sub box" in text or "subbox" in text or "endbox" in text:
        return "fat"
    if re.fullmatch(r"H\d+L\d+B\d+", name):
        return "fat"
    if re.fullmatch(r"H\d+L\d+C\d+", name):
        return "closure"
    if re.fullmatch(r"H\d+", name):
        return "hub"
    return None


CANONICAL_BLOCK = {"xbox": "X_BOX_8P", "hub": "HUB_BOX_4P", "closure": "Branch_box", "fat": "FAT_8P"}


def _first(attribs: dict, tags, pattern):
    for tag in tags:
        value = attribs.get(tag, "").strip()
        if value and pattern.match(value):
            return value
    for value in attribs.values():
        value = value.strip()
        if value and pattern.match(value):
            return value
    return None


def _read_device(e):
    attribs = {a.dxf.tag.strip().rstrip("."): decode(a.dxf.text).strip() for a in e.attribs}
    if not attribs:
        return None
    xbox = _first(attribs, XBOX_TAGS, XBOX_RE)
    if not xbox:
        return None  # schematic symbols and feeder closures carry no X-Box name

    raw_name = _first(attribs, NAME_TAGS, NAME_RE)
    name = NAME_RE.match(raw_name)[1] if raw_name else None
    block, layer = e.dxf.name, decode(e.dxf.layer)
    role = _role(block, layer, name or "")
    if role == "xbox" or (role is None and not name):
        role, name = "xbox", xbox
    if role is None or not name:
        return None

    text = f"{block} {layer} {' '.join(attribs.values())}"
    normalized = {"XBOXNAME": xbox, "NAME": name}
    floor = next((attribs[t].strip() for t in FLOOR_TAGS
                  if FLOOR_RE.match(attribs.get(t, "").strip())), None)
    if floor:
        normalized["BOX_LOCATION"] = floor.upper()
    length_tag = next((t for t in LENGTH_TAGS if attribs.get(t, "").strip().isdigit()), None)
    if length_tag:
        normalized["CABLE_LENGTH"] = attribs[length_tag]
        normalized["LENGTH_FROM"] = length_tag

    if role == "fat":
        layer_end = "end" in layer.lower()
        attr = attribs.get("SUB", "").strip().upper()
        is_end = layer_end or attr == "END"
        if attr in ("END", "SUB") and (attr == "END") != layer_end:
            # layer and attribute disagree: settled later by the box's place on its leg
            normalized["END_CONFLICT"] = f"layer={'END' if layer_end else 'SUB'} attr={attr}"
        ports = "16" if re.search(r"16\s*C|16P|FAT_16", text, re.IGNORECASE) else "8"
        normalized.update(PORTNUMS=ports, DEVICETYPE="END" if is_end else "SUB",
                          PRODUCTSPECIFICATION=f"{ports}port_{'END' if is_end else 'Subbox'}")
    elif role == "closure":
        m = RATIO_RE.search(text)
        if m:
            a, b = sorted((int(m[1]), int(m[2])))
            ratio = "5:5" if a == b else "7:3"
            normalized["PRODUCTSPECIFICATION"] = f"Branch({ratio})"
    elif role == "hub":
        normalized["PRODUCTSPECIFICATION"] = "4port_Hubbox"

    p = e.dxf.insert
    return Device(handle=e.dxf.handle, block=CANONICAL_BLOCK[role], layer=layer, x=p.x, y=p.y,
                  attribs={**attribs, **normalized})


def _polygons(msp, layer_test):
    out = []
    for e in msp.query("LWPOLYLINE"):
        if layer_test(decode(e.dxf.layer).lower()):
            pts = [(x, y) for x, y in e.get_points("xy")]
            if len(pts) >= 3:
                out.append((e.dxf.handle, decode(e.dxf.layer), pts))
    return out


def _main_region(boundaries, xboxes):
    """Bounding box of the main map.

    Each X-Box area can appear several times (main map + print sheets). On the main map an
    area sits right next to the areas of other X-Boxes; on a print sheet it stands alone.
    So for every X-Box we keep the copy whose nearest other-X-Box areas are closest.
    """
    labeled = []
    for handle, layer, pts in boundaries:
        path = Path(pts)
        labels = frozenset(d.name for d in xboxes if path.contains_point((d.x, d.y)))
        if labels:
            arr = np.asarray(pts)
            labeled.append((labels, arr.min(axis=0), arr.max(axis=0)))
    if not labeled:
        return None

    def gap(a, b):
        (_, lo1, hi1), (_, lo2, hi2) = a, b
        return max(lo2[0] - hi1[0], lo1[0] - hi2[0], lo2[1] - hi1[1], lo1[1] - hi2[1], 0.0)

    def crowding(i):
        others = sorted(gap(labeled[i], labeled[j]) for j in range(len(labeled))
                        if not labeled[j][0] & labeled[i][0])
        return float(np.mean(others[:NEIGHBOURS])) if others else 0.0

    best: dict[str, tuple[float, int]] = {}
    for i, (labels, _, _) in enumerate(labeled):
        score = crowding(i)
        for label in labels:
            if label not in best or score < best[label][0]:
                best[label] = (score, i)

    chosen = [labeled[i] for i in {i for _, i in best.values()}]
    lo = np.min([c[1] for c in chosen], axis=0) - REGION_MARGIN
    hi = np.max([c[2] for c in chosen], axis=0) + REGION_MARGIN
    return lo, hi


def _inside(region, x, y) -> bool:
    if region is None:
        return True
    lo, hi = region
    return lo[0] <= x <= hi[0] and lo[1] <= y <= hi[1]


def _text_value(e) -> str:
    return decode(e.dxf.text if e.dxftype() == "TEXT" else e.plain_text()).strip()


def match_floor_texts(ids: list[tuple[float, float, float]], texts: list[tuple[float, float, bool]],
                      radius: float = USERS_RADIUS) -> dict[int, int]:
    """Pair building ids with nearby floors_users texts: id index -> text index.

    ids:   (x, y, text height) of every building id
    texts: (x, y, on a "user" layer) of every text that looks like "10F_30"
    The texts are not always at exactly the same point as the id (often a few cm off, and
    sometimes on another layer), so the nearest one within the radius is taken; a text on a
    "user" layer wins over one elsewhere, and each text is given to one building only.
    """
    if not ids or not texts:
        return {}
    a = np.array([(x, y) for x, y, _ in ids])
    b = np.array([(x, y) for x, y, _ in texts])
    pairs = []
    for i in range(0, len(a), 500):  # chunks keep memory small on big drawings
        d = np.hypot(a[i:i + 500, None, 0] - b[:, 0], a[i:i + 500, None, 1] - b[:, 1])
        for k, row in enumerate(d):
            limit = max(radius, 10 * ids[i + k][2])
            for j in np.nonzero(row <= limit)[0]:
                penalty = 0.0 if texts[j][2] else 0.5   # prefer the users layer
                pairs.append((row[j] + penalty, i + k, int(j)))
    pairs.sort()
    taken_ids, taken_texts, result = set(), set(), {}
    for _cost, i, j in pairs:
        if i not in taken_ids and j not in taken_texts:
            result[i] = j
            taken_ids.add(i)
            taken_texts.add(j)
    return result


def _footprint_index(footprints):
    """(bounding boxes, paths) so a point can be tested against footprints quickly."""
    arrays = [np.asarray(f) for f in footprints]
    return [(a.min(axis=0), a.max(axis=0), Path(a)) for a in arrays]


def _footprints_at(index, x, y) -> list[int]:
    return [i for i, (lo, hi, path) in enumerate(index)
            if lo[0] <= x <= hi[0] and lo[1] <= y <= hi[1] and path.contains_point((x, y))]


def _buildings_from_text(msp, region, footprints=None, meta=None):
    """Building-id TEXT with a "floors_users" TEXT (e.g. 10F_30) next to it."""
    ids, users, outside_ids = [], [], []
    for e in msp.query("TEXT MTEXT"):
        layer = decode(e.dxf.layer).lower()
        p = e.dxf.insert
        text = _text_value(e)
        is_id = "building" in layer and "id" in layer and e.dxftype() == "TEXT"
        if not _inside(region, p.x, p.y):
            if is_id and text:
                outside_ids.append((text, p.x, p.y))
            continue
        if is_id:
            ids.append((e, text, p.x, p.y))
        else:
            m = USERS_RE.match(text)
            if m:
                users.append((p.x, p.y, "user" in layer, m))

    unique, seen, repeated = [], {}, []
    for e, text, x, y in ids:
        if not text:
            continue
        if text in seen:
            sx, sy = seen[text]
            if np.hypot(sx - x, sy - y) > 3:      # a second label far away: maybe another building
                repeated.append(text)
            continue
        seen[text] = (x, y)
        unique.append((e, text, x, y))

    pairs = match_floor_texts([(x, y, float(e.dxf.get("height", 0.3) or 0.3)) for e, _t, x, y in unique],
                              [(x, y, on_users) for x, y, on_users, _m in users])

    # a building left without floors takes a free floors text drawn inside its own footprint
    if footprints and len(pairs) < len(unique):
        index = _footprint_index(footprints)
        taken = set(pairs.values())
        free_by_fp = defaultdict(list)
        for j, (x, y, _u, _m) in enumerate(users):
            if j not in taken:
                for f in _footprints_at(index, x, y):
                    free_by_fp[f].append(j)
        for i, (_e, _t, x, y) in enumerate(unique):
            if i in pairs:
                continue
            for f in _footprints_at(index, x, y):
                free = [j for j in free_by_fp[f] if j not in taken]
                if len(free) == 1:                 # only when there is no doubt which text it is
                    pairs[i] = free[0]
                    taken.add(free[0])
                    break

    buildings = []
    for i, (e, text, x, y) in enumerate(unique):
        attribs = {"RMSID": text}
        if i in pairs:
            m = users[pairs[i]][3]
            attribs.update(NUMBEROFFLOORS=m[1], NUMBEROFPONUSERS=m[2])
        buildings.append(Building(handle=e.dxf.handle, layer=decode(e.dxf.layer), x=x, y=y, attribs=attribs))

    if meta is not None:
        meta["repeated_ids"] = sorted(set(repeated))
        meta["unpaired_floor_texts"] = len(users) - len(pairs)
        # ids drawn only in a print-sheet copy, inside an X-Box area there: missing from the main map
        main_ids = set(seen)
        areas = [Path(np.asarray(pts)) for _h, _l, pts in _polygons(msp, lambda l: "du boundary" in l)]
        meta["buildings_only_in_copies"] = sorted({t for t, x, y in outside_ids if t not in main_ids
                                                   and any(a.contains_point((x, y)) for a in areas)})
    return buildings


def _buildings_from_blocks(msp, region):
    out = []
    for e in msp.query("INSERT"):
        if e.dxf.name.upper() != "MDU":
            continue
        p = e.dxf.insert
        if _inside(region, p.x, p.y):
            attribs = {a.dxf.tag.strip().rstrip("."): decode(a.dxf.text).strip() for a in e.attribs}
            out.append(Building(handle=e.dxf.handle, layer=e.dxf.layer, x=p.x, y=p.y, attribs=attribs))
    return out


LEG_RE = re.compile(r"^(H\d+L\d+)B(\d+)$", re.IGNORECASE)


def _settle_end_conflicts(devices) -> None:
    """A FAT whose layer says End and attribute says Sub (or the reverse) is decided by
    its place on the leg: the last box of a leg is the End box, any other is a Sub box."""
    legs = defaultdict(list)
    for d in devices:
        m = LEG_RE.match(d.name or "")
        if d.block == "FAT_8P" and m:
            legs[(d.xbox, m[1].upper())].append(int(m[2]))
    for d in devices:
        if "END_CONFLICT" not in d.attribs:
            continue
        m = LEG_RE.match(d.name or "")
        if not m:
            continue  # cannot place it: keep End (layer or attribute said so)
        last = int(m[2]) == max(legs[(d.xbox, m[1].upper())])
        ports = d.attribs["PORTNUMS"]
        d.attribs.update(DEVICETYPE="END" if last else "SUB",
                         PRODUCTSPECIFICATION=f"{ports}port_{'END' if last else 'Subbox'}",
                         END_DECIDED="END (last on leg)" if last else "SUB (not last on leg)")


def load_generic(doc) -> Drawing:
    msp = doc.modelspace()
    candidates = [d for d in (_read_device(e) for e in msp.query("INSERT")) if d is not None]

    boundaries = _polygons(msp, lambda l: "du boundary" in l)
    region = _main_region(boundaries, [d for d in candidates if d.block == "X_BOX_8P"])

    groups = defaultdict(list)
    for d in candidates:
        groups[(d.xbox, d.name, d.block)].append(d)
    devices, dropped, only_in_copies = [], 0, []
    for (xbox, name, block), copies in groups.items():
        on_map = [d for d in copies if _inside(region, d.x, d.y)]
        if on_map:
            devices.extend(on_map)
            dropped += len(copies) - len(on_map)
        else:
            dropped += len(copies)
            only_in_copies.append({"xbox": xbox or "", "name": name or "", "block": block})

    _settle_end_conflicts(devices)

    # everything else drawn on the main map (feeder closures, manholes...): listed, never lost
    kept = {d.handle for d in devices}
    others = [other_symbol(e, decode) for e in msp.query("INSERT")
              if e.dxf.handle not in kept and _inside(region, e.dxf.insert.x, e.dxf.insert.y)
              and e.dxf.name.upper() not in ("MDU", "EMPTY")]

    cable_layers: list[str] = []
    footprints = [pts for _, _, pts in _polygons(msp, lambda l: "basemap" in l or "footprint" in l)
                  if _inside(region, *np.asarray(pts).mean(axis=0))]
    building_meta: dict = {}
    buildings = (_buildings_from_blocks(msp, region)
                 or _buildings_from_text(msp, region, footprints, building_meta))

    return Drawing(
        devices=devices,
        buildings=buildings,
        boundaries=[Boundary(handle=h, layer=l, points=pts) for h, l, pts in boundaries
                    if _inside(region, *np.asarray(pts).mean(axis=0))],
        footprints=footprints,
        cables=read_cables(msp, decode,
                           keep=lambda pts: _inside(region, *np.asarray(pts).mean(axis=0)), layers=cable_layers),
        cable_layers=cable_layers,
        profile="generic",
        meta={"copies_dropped": dropped, "only_in_copies": only_in_copies, "other_symbols": others,
              "diagram": read_diagram(msp, decode),
              "fat_boundaries": [pts for _, _, pts in _polygons(msp, lambda l: l.strip() == "fat boundary")
                                 if _inside(region, *np.asarray(pts).mean(axis=0))],
              **building_meta},
    )
