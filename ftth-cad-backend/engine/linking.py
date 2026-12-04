"""Which building does a box belong to?

Each building footprint polygon (the "basemap" layer) is owned by the MDU block whose
insertion point lies inside it. A box belongs to the footprint that contains it, or
else to the footprint whose edge is closest, within MAX_DISTANCE.

Checked against a hand-filled X8 sheet: footprints 26/26 correct, while the nearest
MDU insertion point (the label position) was only 21/26.
"""

import numpy as np
from matplotlib.path import Path

MAX_DISTANCE = 30.0  # metres


def _edge_distance(pts: np.ndarray, x: float, y: float) -> float:
    a, b = pts, np.roll(pts, -1, axis=0)
    ab = b - a
    t = np.clip(((x - a[:, 0]) * ab[:, 0] + (y - a[:, 1]) * ab[:, 1])
                / np.maximum((ab ** 2).sum(axis=1), 1e-9), 0, 1)
    return float(np.hypot(a[:, 0] + t * ab[:, 0] - x, a[:, 1] + t * ab[:, 1] - y).min())


class BuildingLinker:
    def __init__(self, buildings, footprints, max_distance: float = MAX_DISTANCE):
        self.max_distance = max_distance
        self.buildings = buildings
        self.bxy = np.array([[b.x, b.y] for b in buildings]) if buildings else np.empty((0, 2))
        self.polys = []  # (path, points, owning building)

        for points in footprints:
            pts = np.asarray(points, dtype=float)
            if len(pts) < 3 or not len(self.bxy):
                continue
            lo, hi = pts.min(axis=0), pts.max(axis=0)
            candidates = np.nonzero((self.bxy[:, 0] >= lo[0]) & (self.bxy[:, 0] <= hi[0])
                                    & (self.bxy[:, 1] >= lo[1]) & (self.bxy[:, 1] <= hi[1]))[0]
            path = Path(pts)
            inside = [int(j) for j in candidates if path.contains_point(tuple(self.bxy[j]))]
            if not inside:
                continue
            cx, cy = pts.mean(axis=0)
            owner = min(inside, key=lambda j: np.hypot(self.bxy[j, 0] - cx, self.bxy[j, 1] - cy))
            self.polys.append((path, pts, buildings[owner]))

        self.lo = np.array([p[1].min(axis=0) for p in self.polys]) if self.polys else np.empty((0, 2))
        self.hi = np.array([p[1].max(axis=0) for p in self.polys]) if self.polys else np.empty((0, 2))

    def find(self, x: float, y: float):
        """Return (building, distance_m, method) - method is 'footprint', 'label' or None."""
        d = self.max_distance
        if len(self.polys):
            near = np.nonzero((self.lo[:, 0] - d <= x) & (self.hi[:, 0] + d >= x)
                              & (self.lo[:, 1] - d <= y) & (self.hi[:, 1] + d >= y))[0]
            best, best_d = None, d
            for i in near:
                path, pts, owner = self.polys[i]
                dist = 0.0 if path.contains_point((x, y)) else _edge_distance(pts, x, y)
                if dist < best_d:
                    best, best_d = owner, dist
            if best is not None:
                return best, best_d, "footprint"

        if len(self.bxy):
            dist = np.hypot(self.bxy[:, 0] - x, self.bxy[:, 1] - y)
            i = int(dist.argmin())
            if dist[i] <= d:
                return self.buildings[i], float(dist[i]), "label"
        return None, None, None
