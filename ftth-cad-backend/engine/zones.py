from collections import Counter

from matplotlib.path import Path

from .models import Drawing

MAJORITY = 0.6  # share of devices that must agree on an X-Box name
MIN_VOTES = 3   # fewer devices than this is not enough to name an area


def build_zones(drawing: Drawing) -> list[tuple[str, Path]]:
    """Label every boundary polygon with its X-Box.

    An area is named after the X-Box that most of the devices inside it belong to. Only when
    there are too few devices to decide does the X-Box symbol inside the area name it.
    (An X-Box cabinet is sometimes placed at the edge of a neighbouring area, so its symbol
    alone can name the wrong area; some drawings also split an X-Box into one area per hub.)
    """
    xboxes = [d for d in drawing.devices if d.block == "X_BOX_8P"]
    others = [d for d in drawing.devices if d.block != "X_BOX_8P" and d.xbox]
    zones = []
    for b in drawing.boundaries:
        poly = Path(b.points)
        inside = [x.name for x in xboxes if poly.contains_point((x.x, x.y))]
        votes = Counter(d.xbox for d in others if poly.contains_point((d.x, d.y)))
        top = votes.most_common(1)
        if top and top[0][1] >= MIN_VOTES and top[0][1] >= MAJORITY * sum(votes.values()):
            label = top[0][0]
        elif len(inside) == 1:
            label = inside[0]
        else:
            label = f"?{b.handle}"
        zones.append((label, poly))
    return zones


def zone_of(point: tuple[float, float], zones) -> str:
    hits = list(dict.fromkeys(label for label, poly in zones
                              if not label.startswith("?") and poly.contains_point(point)))
    if len(hits) == 1:
        return hits[0]
    return "UNASSIGNED" if not hits else "OVERLAP:" + "/".join(hits)
