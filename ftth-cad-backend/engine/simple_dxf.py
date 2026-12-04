"""A clean, coloured field copy of the design drawing.

  * every X-Box area, lightly tinted and outlined in its own colour, with its name;
  * every building in the colour of its X-Box, with its building id and floors;
  * every box (FAT, closure, hub, X-Box cabinet) with its own symbol and name;
  * the cables, one colour per kind.

Each X-Box gets its own layers ("X7 - Area", "X7 - Buildings", "X7 - Building IDs"), and
boxes, box names and cables have layers of their own, so anything can be switched off.
No transparency is used: phone CAD viewers ignore it.
"""

import colorsys
import re
from collections import Counter
from io import StringIO
from pathlib import Path as FilePath

from matplotlib.path import Path

import ezdxf
import numpy as np
from ezdxf.enums import TextEntityAlignment

from .cores_workbook import building_xboxes
from .linking import BuildingLinker
from .models import Drawing
from .zones import build_zones

OTHER = "Other"
GREY = (150, 150, 150)
NO_FOOTPRINT_SIZE = 8.0  # metres: square drawn for a building without an outline
AREA_WHITE = 0.90      # X-Box area fill: almost white, a hint of its colour
BUILDING_WHITE = 0.74  # building fill: light X-Box colour, dark text reads well on it
OUTLINE_DARK = 0.25    # building outline: the X-Box colour, a bit darker
TEXT_RGB = (30, 36, 48)  # dark slate
# Phone viewers swap Arial for wider fonts, so text is sized for a wide font and kept small.
CHAR_WIDTH = 0.85      # character width / height of a wide font
TAG_HEIGHT = 1.0       # building id height on its tag; smaller only when the building is tiny
TAG_MIN = 0.45

CABLES = {  # kind: (colour, lineweight, linetype, label)
    "feeder": ((219, 39, 119), 50, "Continuous", "Feeder (ADSS / ABF)"),
    "qlc": ((217, 119, 6), 35, "Continuous", "QLC 4-core"),
    "single": ((8, 145, 178), 13, "Continuous", "Single-core"),
    "drop": ((101, 163, 13), 13, "DASHED", "Drop"),
    "duct": ((100, 116, 139), 18, "DASHED", "Duct"),
}
BOX_LAYERS = {"FAT_8P": "Boxes - FAT", "Branch_box": "Boxes - Closure",
              "HUB_BOX_4P": "Boxes - Hub", "X_BOX_8P": "Boxes - X-Box"}


def _x_order(label: str):
    m = re.fullmatch(r"X(\d+)", label)
    return (0, int(m[1]), "") if m else (1, 0, label)


def xbox_colors(labels) -> dict[str, tuple[int, int, int]]:
    """Distinct colours, X-Boxes in number order, spread by the golden angle (same as the website)."""
    colors = {}
    ordered = sorted({l for l in labels if l != OTHER}, key=_x_order)
    for i, label in enumerate(ordered):
        hue = (i * 137.508) % 360 / 360
        r, g, b = colorsys.hls_to_rgb(hue, 0.50, 0.58)  # calm, not neon
        colors[label] = (round(r * 255), round(g * 255), round(b * 255))
    colors[OTHER] = GREY
    return colors


def _layer_names(label: str) -> tuple[str, str, str]:
    safe = re.sub(r'[<>/\\":;?*|=`]', "_", label)
    return f"{safe} - Area", f"{safe} - Buildings", f"{safe} - Building IDs"


def _area(pts: np.ndarray) -> float:
    x, y = pts[:, 0], pts[:, 1]
    return abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2


def _centroid(pts: np.ndarray) -> tuple[float, float]:
    x, y = pts[:, 0], pts[:, 1]
    cross = x * np.roll(y, -1) - np.roll(x, -1) * y
    a = cross.sum() / 2
    if abs(a) < 1e-9:
        return float(x.mean()), float(y.mean())
    return float(((x + np.roll(x, -1)) * cross).sum() / (6 * a)), float(((y + np.roll(y, -1)) * cross).sum() / (6 * a))


def tint(rgb, white: float) -> tuple[int, int, int]:
    """Mix a colour with white (0 = colour, 1 = white).

    Used instead of transparency: phone CAD viewers ignore transparency and draw a hatch
    solid, which hid the buildings. A pre-mixed light colour looks the same everywhere.
    """
    return tuple(round(c + (255 - c) * white) for c in rgb)


def shade(rgb, black: float) -> tuple[int, int, int]:
    """Mix a colour with black (0 = colour, 1 = black)."""
    return tuple(round(c * (1 - black)) for c in rgb)


def _filled_outline(msp, pts, layer: str, fill_rgb, line_rgb, lineweight: int):
    hatch = msp.add_hatch(dxfattribs={"layer": layer, "true_color": ezdxf.rgb2int(fill_rgb)})
    hatch.paths.add_polyline_path(pts, is_closed=True)
    msp.add_lwpolyline(pts, close=True, dxfattribs={"layer": layer, "true_color": ezdxf.rgb2int(line_rgb),
                                                     "lineweight": lineweight})


def common_prefix(ids) -> str:
    """'A-H_' when (nearly) every building id starts with it; shown once in the legend instead."""
    heads = Counter(i.rsplit("_", 1)[0] + "_" for i in ids if "_" in i)
    if not heads:
        return ""
    head, n = heads.most_common(1)[0]
    return head if n >= 0.9 * len(ids) else ""


def _square(x, y, half, angle=0.0):
    corners = np.array([(-half, -half), (half, -half), (half, half), (-half, half)])
    if angle:
        a = np.radians(angle)
        corners = corners @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
    return (corners + (x, y)).tolist()


def _triangle(x, y, size):
    return [(x - size, y - size * 0.8), (x + size, y - size * 0.8), (x, y + size)]


def tag_spot(pts: np.ndarray, obstacles: np.ndarray):
    """The emptiest point inside a building: far from its walls and from the boxes in it.

    Returns (point, free radius to the walls). Boxes and their names sit where the designer
    put them, so the id tag goes where it covers none of them.
    """
    lo, hi = pts.min(axis=0), pts.max(axis=0)
    step = max(float(min(hi - lo)) / 8, 0.5)
    xs, ys = np.arange(lo[0] + step / 2, hi[0], step), np.arange(lo[1] + step / 2, hi[1], step)
    grid = np.array(np.meshgrid(xs, ys)).reshape(2, -1).T
    if len(grid) > 400:
        grid = grid[np.linspace(0, len(grid) - 1, 400).astype(int)]
    inside = grid[Path(pts).contains_points(grid)] if len(grid) else grid
    if not len(inside):
        c = np.array(_centroid(pts))
        return c, 0.5

    a, b = pts, np.roll(pts, -1, axis=0)  # wall segments
    ab = b - a
    t = np.clip(((inside[:, None, :] - a) * ab).sum(-1) / np.maximum((ab * ab).sum(-1), 1e-9), 0, 1)
    wall = np.linalg.norm(inside[:, None, :] - (a + t[..., None] * ab), axis=-1).min(axis=1)
    if len(obstacles):
        # a box name runs to the right of its dot, so keep clear of that whole strip
        dx = inside[:, None, 0] - obstacles[:, 0]
        dy = inside[:, None, 1] - obstacles[:, 1]
        along = np.clip(dx, 0, 4.5)
        boxes = np.hypot(dx - along, dy).min(axis=1)
    else:
        boxes = np.full(len(inside), 50.0)
    centre = np.array(_centroid(pts))
    score = np.minimum(wall * 1.6, boxes) - 0.04 * np.linalg.norm(inside - centre, axis=1)
    i = int(np.argmax(score))
    return inside[i], float(wall[i])


def build_simple_dxf_doc(drawing: Drawing, title: str = ""):
    linker = BuildingLinker(drawing.buildings, drawing.footprints)
    owners = building_xboxes(drawing, linker)
    zones = [(label if label.startswith("X") else OTHER, poly) for label, poly in build_zones(drawing)]
    colors = xbox_colors([l for l, _ in zones] + [x for x, _ in owners.values()]
                         + [d.xbox for d in drawing.devices if d.xbox])
    ids = [b.attribs.get("RMSID", "") for b in drawing.buildings]
    prefix = common_prefix([i for i in ids if i])

    doc = ezdxf.new("R2018", setup=True)
    doc.header["$INSUNITS"] = 6  # metres
    doc.header["$LTSCALE"] = 2.0
    doc.styles.add("FTTH", font="arial.ttf")
    doc.styles.add("FTTH_BOLD", font="arialbd.ttf")
    for label, rgb in colors.items():
        area, outline, id_layer = _layer_names(label)
        for name, weight in ((area, 50), (outline, 18), (id_layer, 13)):
            layer = doc.layers.add(name)
            layer.rgb = rgb
            layer.dxf.lineweight = weight
    for kind, (rgb, weight, linetype, _label) in CABLES.items():
        doc.layers.add(f"Cables - {kind}", true_color=ezdxf.rgb2int(rgb), linetype=linetype).dxf.lineweight = weight
    for name in [*BOX_LAYERS.values(), "Box names", "Legend"]:
        doc.layers.add(name).rgb = TEXT_RGB
    msp = doc.modelspace()
    text_color = ezdxf.rgb2int(TEXT_RGB)
    white = (255, 255, 255)

    # 1. X-Box areas: near-white tint, coloured border
    names, x_area = {}, Counter()
    for label, poly in zones:
        pts = np.asarray(poly.vertices, dtype=float)
        if len(pts) < 3:
            continue
        rgb = colors[label]
        _filled_outline(msp, pts.tolist(), _layer_names(label)[0], tint(rgb, AREA_WHITE), rgb, 50)
        x_area[label] += _area(pts)
        if label != OTHER and (label not in names or _area(pts) > _area(names[label][0])):
            names[label] = (pts, _layer_names(label)[0])

    # 2. buildings: light fill, thin darker outline (their id tags come last)
    outlines = {}
    for _path, pts, owner in linker.polys:
        best = outlines.get(owner.handle)
        if best is None or _area(pts) > _area(best):
            outlines[owner.handle] = pts
    per_x = Counter()
    labels = []
    dev_xy = np.array([(d.x, d.y) for d in drawing.devices if d.block in BOX_LAYERS]).reshape(-1, 2)
    for b in drawing.buildings:
        xbox = owners[b.handle][0]
        per_x[xbox] += 1
        _area_layer, outline_layer, id_layer = _layer_names(xbox)
        rgb = colors.get(xbox, GREY)
        pts = outlines.get(b.handle)
        if pts is None:
            pts = np.array(_square(b.x, b.y, NO_FOOTPRINT_SIZE / 2))
        _filled_outline(msp, pts.tolist(), outline_layer, tint(rgb, BUILDING_WHITE), shade(rgb, OUTLINE_DARK), 18)

        rmsid = b.attribs.get("RMSID", "") or "?"
        short_id = rmsid[len(prefix):] if prefix and rmsid.startswith(prefix) else rmsid
        floors = str(b.attribs.get("NUMBEROFFLOORS", "")).strip()
        near = dev_xy[(dev_xy[:, 0] >= pts[:, 0].min() - 5) & (dev_xy[:, 0] <= pts[:, 0].max() + 1)
                      & (dev_xy[:, 1] >= pts[:, 1].min() - 1) & (dev_xy[:, 1] <= pts[:, 1].max() + 1)]
        spot, free = tag_spot(pts, near)
        labels.append((short_id, floors, spot, free, rgb, id_layer))

    # 3. cables, above the buildings
    for kind, pts in drawing.cables:
        if kind in CABLES and len(pts) > 1:
            msp.add_lwpolyline(pts, dxfattribs={"layer": f"Cables - {kind}", "color": 256, "linetype": "BYLAYER"})

    # 4. boxes: FAT = circle, closure = triangle, hub = square, X-Box = big square
    name_attrs = {"layer": "Box names", "style": "FTTH"}
    for d in sorted(drawing.devices, key=lambda d: list(BOX_LAYERS).index(d.block) if d.block in BOX_LAYERS else 0):
        layer = BOX_LAYERS.get(d.block)
        if layer is None:
            continue
        rgb = colors.get(d.xbox or "", GREY)
        dark = shade(rgb, 0.45)
        name = d.name or ""
        if d.block == "FAT_8P":
            hatch = msp.add_hatch(dxfattribs={"layer": layer, "true_color": ezdxf.rgb2int(dark)})
            hatch.paths.add_edge_path().add_arc((d.x, d.y), 0.55, 0, 360)
            msp.add_circle((d.x, d.y), 0.55, dxfattribs={"layer": layer, "true_color": ezdxf.rgb2int(white)})
            floor = d.attribs.get("BOX_LOCATION", "")
            text, height = (f"{name} {floor}".strip(), 0.6)
        elif d.block == "Branch_box":
            _filled_outline(msp, _triangle(d.x, d.y, 0.8), layer, (245, 158, 11), shade((245, 158, 11), 0.5), 13)
            text, height = name, 0.6
        elif d.block == "HUB_BOX_4P":
            _filled_outline(msp, _square(d.x, d.y, 0.9), layer, dark, white, 18)
            text, height = name, 0.9
        else:
            _filled_outline(msp, _square(d.x, d.y, 1.8), layer, white, dark, 50)
            msp.add_text("X", height=1.6, dxfattribs={"layer": layer, "style": "FTTH_BOLD",
                                                       "true_color": ezdxf.rgb2int(dark)}).set_placement(
                (d.x, d.y), align=TextEntityAlignment.MIDDLE_CENTER)
            continue
        if name:
            msp.add_text(text, height=height, dxfattribs={**name_attrs, "true_color": ezdxf.rgb2int(dark),
                                                           "style": "FTTH_BOLD" if d.block == "HUB_BOX_4P" else "FTTH"}
                         ).set_placement((d.x + height * 1.4, d.y), align=TextEntityAlignment.MIDDLE_LEFT)

    # 5. one X-Box name per X-Box, on a white background
    for label, (pts, layer) in names.items():
        height = float(np.clip(np.sqrt(x_area[label]) / 9, 6, 28))
        text = msp.add_mtext(label, dxfattribs={"layer": layer, "style": "FTTH_BOLD", "char_height": height,
                                                "true_color": ezdxf.rgb2int(shade(colors[label], 0.3))})
        text.set_location(_centroid(pts), attachment_point=5)
        text.set_bg_color(white, scale=1.25)

    # 6. building id tags, on top of everything: white card, coloured border, id + floors
    for short_id, floors, (x, y), free, rgb, id_layer in labels:
        lines = max(len(short_id), len(floors) + 1)
        height = float(np.clip(min(TAG_HEIGHT, 2 * free / (CHAR_WIDTH * lines + 0.8)), TAG_MIN, TAG_HEIGHT))
        half_w = (CHAR_WIDTH * height * len(short_id)) / 2 + height * 0.45
        half_h = height * (1.35 if floors else 0.8)
        card = [(x - half_w, y - half_h), (x + half_w, y - half_h), (x + half_w, y + half_h), (x - half_w, y + half_h)]
        _filled_outline(msp, card, id_layer, white, shade(rgb, 0.35), 13)
        attrs = {"layer": id_layer, "style": "FTTH_BOLD", "true_color": text_color}
        if floors:
            msp.add_text(short_id, height=height, dxfattribs=attrs).set_placement(
                (x, y + height * 0.5), align=TextEntityAlignment.MIDDLE_CENTER)
            msp.add_text(f"{floors}F", height=height * 0.8,
                         dxfattribs={**attrs, "style": "FTTH", "true_color": ezdxf.rgb2int(shade(rgb, 0.45))}
                         ).set_placement((x, y - height * 0.62), align=TextEntityAlignment.MIDDLE_CENTER)
        else:
            msp.add_text(short_id, height=height, dxfattribs=attrs).set_placement(
                (x, y), align=TextEntityAlignment.MIDDLE_CENTER)

    # 7. legend on a white card to the right
    all_pts = np.vstack([np.asarray(p.vertices) for _l, p in zones] + [np.array([[b.x, b.y]]) for b in drawing.buildings])
    lo, hi = all_pts.min(axis=0), all_pts.max(axis=0)
    size = float(hi[1] - lo[1]) / 60
    x0, y = float(hi[0]) + size * 4, float(hi[1])
    legend = {"layer": "Legend", "style": "FTTH", "true_color": text_color}
    symbols = [("FAT (box name + floor)", "fat"), ("Closure", "closure"), ("Hub", "hub"), ("X-Box cabinet", "xbox")]
    cable_rows = [k for k in CABLES if any(kind == k for kind, _ in drawing.cables)]
    rows = len(per_x) + len(symbols) + len(cable_rows)
    card_top, card_bottom = y + size * 2.2, y - size * (8.5 + 1.7 * rows)
    _filled_outline(msp, [(x0 - size * 1.5, card_bottom), (x0 + size * 22, card_bottom),
                          (x0 + size * 22, card_top), (x0 - size * 1.5, card_top)],
                    "Legend", white, (203, 213, 225), 18)
    msp.add_text(title or "FTTH drawing", height=size * 1.4,
                 dxfattribs={**legend, "style": "FTTH_BOLD"}).set_placement((x0, y))
    y -= size * 2
    msp.add_text(f"{len(drawing.buildings):,} buildings" + (f"  -  ids start with {prefix}" if prefix else ""),
                 height=size * 0.8, dxfattribs=legend).set_placement((x0, y))
    y -= size * 2.4
    for label in sorted(per_x, key=_x_order):
        rgb = colors.get(label, GREY)
        _filled_outline(msp, [(x0, y), (x0 + size * 1.6, y), (x0 + size * 1.6, y + size * 1.1), (x0, y + size * 1.1)],
                        "Legend", tint(rgb, BUILDING_WHITE), shade(rgb, OUTLINE_DARK), 18)
        msp.add_text(label, height=size, dxfattribs={**legend, "style": "FTTH_BOLD"}).set_placement((x0 + size * 2.3, y))
        count = per_x[label]
        msp.add_text(f"{count} building" + ("" if count == 1 else "s"), height=size * 0.8,
                     dxfattribs=legend).set_placement((x0 + size * 6.5, y + size * 0.1))
        y -= size * 1.7
    y -= size * 0.8
    for text, kind in symbols:
        cx, cy = x0 + size * 0.8, y + size * 0.55
        if kind == "fat":
            msp.add_circle((cx, cy), size * 0.45, dxfattribs={"layer": "Legend", "true_color": text_color})
            h = msp.add_hatch(dxfattribs={"layer": "Legend", "true_color": text_color})
            h.paths.add_edge_path().add_arc((cx, cy), size * 0.45, 0, 360)
        elif kind == "closure":
            _filled_outline(msp, _triangle(cx, cy, size * 0.55), "Legend", (245, 158, 11), shade((245, 158, 11), 0.5), 13)
        elif kind == "hub":
            _filled_outline(msp, _square(cx, cy, size * 0.5), "Legend", TEXT_RGB, white, 13)
        else:
            _filled_outline(msp, _square(cx, cy, size * 0.6), "Legend", white, TEXT_RGB, 35)
        msp.add_text(text, height=size * 0.85, dxfattribs=legend).set_placement((x0 + size * 2.3, y + size * 0.1))
        y -= size * 1.7
    for kind in cable_rows:
        rgb, weight, linetype, text = CABLES[kind]
        msp.add_lwpolyline([(x0, y + size * 0.55), (x0 + size * 1.6, y + size * 0.55)],
                           dxfattribs={"layer": "Legend", "true_color": ezdxf.rgb2int(rgb), "lineweight": max(weight, 35)})
        msp.add_text(text, height=size * 0.85, dxfattribs=legend).set_placement((x0 + size * 2.3, y + size * 0.1))
        y -= size * 1.7

    width = float(hi[0] - lo[0]) + size * 26
    doc.set_modelspace_vport(height=max(float(hi[1] - lo[1]), width * 0.6) * 1.08 or 100,
                             center=((float(lo[0]) + float(hi[0]) + size * 22) / 2, float(lo[1] + hi[1]) / 2))
    return doc


def build_simple_dxf(path: str) -> bytes:
    """Read a design DXF and return the coloured field drawing as bytes."""
    from .report import load_fixed

    doc = build_simple_dxf_doc(load_fixed(path), title=FilePath(path).stem)
    stream = StringIO()
    doc.write(stream)
    return stream.getvalue().encode("utf-8")
