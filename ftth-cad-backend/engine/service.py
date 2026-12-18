"""Which boxes serve which building, from two independent sources in the drawing.

1. Footprint: the building outline (basemap) the box is drawn on — see linking.py.
2. FAT boundary: the designer draws one closed outline around each group of FATs and the
   buildings that group serves (layer "FAT boundary"). It is the design tool's own answer.

A box is confirmed when both agree. A building with no box of its own is served by the
boxes inside its FAT boundary — not simply by the nearest box, which can belong to another
leg or even another hub.
"""

import re
from collections import Counter, defaultdict

import numpy as np
from matplotlib.path import Path

from .linking import BuildingLinker
from .zones import build_zones, zone_of

OK = "✓ footprint + FAT boundary"


def _natural(text: str):
    return [(0, int(t)) if t.isdigit() else (1, t) for t in re.split(r"(\d+)", text or "") if t]


class _Areas:
    def __init__(self, polygons):
        self.items = []
        for pts in polygons or []:
            a = np.asarray(pts, dtype=float)
            if len(a) >= 3:
                self.items.append((a.min(axis=0), a.max(axis=0), Path(a)))

    def at(self, x, y) -> list[int]:
        return [i for i, (lo, hi, path) in enumerate(self.items)
                if lo[0] <= x <= hi[0] and lo[1] <= y <= hi[1] and path.contains_point((x, y))]


class ServiceMap:
    def __init__(self, drawing, linker: BuildingLinker | None = None):
        self.drawing = drawing
        self.linker = linker or BuildingLinker(drawing.buildings, drawing.footprints)
        self.areas = _Areas(drawing.meta.get("fat_boundaries"))
        self.has_areas = bool(self.areas.items)
        self.fats = [d for d in drawing.devices if d.block == "FAT_8P"]
        self.by_handle = {b.handle: b for b in drawing.buildings}

        area_buildings = defaultdict(list)
        self.building_area = {}
        for b in drawing.buildings:
            hits = self.areas.at(b.x, b.y)
            self.building_area[b.handle] = hits
            for i in hits:
                area_buildings[i].append(b)
        area_fats = defaultdict(list)

        self.on = {}        # fat handle -> building it is drawn on (or None)
        self.link = {}      # fat handle -> (method, distance)
        self.check = {}     # fat handle -> text: OK or what is wrong
        self.own = defaultdict(list)  # building handle -> its own FATs
        for d in self.fats:
            building, dist, method = self.linker.find(d.x, d.y)
            self.on[d.handle], self.link[d.handle] = building, (method, dist)
            if building is not None:
                self.own[building.handle].append(d)
            hits = self.areas.at(d.x, d.y)
            for i in hits:
                area_fats[i].append(d)
            if not self.has_areas:
                self.check[d.handle] = "footprint" if method == "footprint" else (
                    f"nearest building {dist:.0f} m" if building else "no building")
            elif building is None:
                self.check[d.handle] = "⚠ no building near this box"
            elif not hits:
                self.check[d.handle] = "⚠ box outside every FAT boundary"
            elif not any(building.handle in {b.handle for b in area_buildings[i]} for i in hits):
                served = sorted({b.attribs.get("RMSID", "") for i in hits for b in area_buildings[i]})
                self.check[d.handle] = f"⚠ its FAT boundary holds {', '.join(served) or 'no building'}"
            elif method != "footprint":
                self.check[d.handle] = f"✓ FAT boundary (box {dist:.0f} m from the outline)"
            else:
                self.check[d.handle] = OK

        # who serves each building
        self.served_by = {}     # building handle -> list of FATs
        self.served_how = {}    # building handle -> "own boxes" / "FAT boundary" / "nearest box" / "none"
        for b in drawing.buildings:
            own = sorted(self.own.get(b.handle, []), key=lambda d: _natural(d.name))
            if own:
                self.served_by[b.handle], self.served_how[b.handle] = own, "own boxes"
                continue
            group = sorted({d.handle: d for i in self.building_area[b.handle] for d in area_fats[i]}.values(),
                           key=lambda d: (_natural(d.xbox or ""), _natural(d.name)))
            if group:
                self.served_by[b.handle], self.served_how[b.handle] = group, "FAT boundary"
                continue
            near = min(self.fats, key=lambda d: (d.x - b.x) ** 2 + (d.y - b.y) ** 2) if self.fats else None
            if near is not None and np.hypot(near.x - b.x, near.y - b.y) <= 60:
                self.served_by[b.handle], self.served_how[b.handle] = [near], "nearest box"
            else:
                self.served_by[b.handle], self.served_how[b.handle] = [], "none"

        # the other buildings fed from the same FAT boundary
        self.neighbours = {}
        for b in drawing.buildings:
            others = {o.attribs.get("RMSID", "") for i in self.building_area[b.handle]
                      for o in area_buildings[i] if o.handle != b.handle}
            self.neighbours[b.handle] = sorted(others)

        zones = build_zones(drawing)
        self.xbox = {}
        for b in drawing.buildings:
            boxes = self.served_by[b.handle]
            if boxes:
                self.xbox[b.handle] = Counter(d.xbox for d in boxes).most_common(1)[0][0] or "Other"
            else:
                zone = zone_of((b.x, b.y), zones)
                self.xbox[b.handle] = zone if zone.startswith("X") else "Other"

    def problems(self) -> list[str]:
        out = [f"{d.xbox}/{d.name}: {self.check[d.handle]}" for d in self.fats
               if self.check[d.handle].startswith("⚠")]
        for b in self.drawing.buildings:
            if self.served_how[b.handle] in ("nearest box", "none"):
                boxes = ", ".join(f"{d.xbox}/{d.name}" for d in self.served_by[b.handle]) or "—"
                out.append(f"{b.attribs.get('RMSID', '')}: no box on it and no FAT boundary "
                           f"({self.served_how[b.handle]}: {boxes})")
        return sorted(out, key=_natural)
