"""FTTH CAD engine - one command line for everything.

    python ftth.py report samples\\alasafra.dxf     JSON report  -> output/<name>_report.json
    python ftth.py excel  samples\\alasafra.dxf     field sheets -> output/<name>_field.xlsx
    python ftth.py fixes  samples\\alasafra.dxf     before / after automatic fixes
    python ftth.py cables samples\\alasafra.dxf     what each cable layer connects
    python ftth.py inspect samples\\other.dxf      what a new drawing contains (blocks, layers, tags)
    python ftth.py linkcheck samples\\alasafra.dxf truth.xlsx   box -> building methods vs a checked sheet
"""
import argparse
import json
from collections import Counter
from pathlib import Path

from engine.excel_export import build_excel
from engine.loader import load
from engine.report import build_report, project_fixes, run_rules

OUTPUT = Path("output")


def output_path(dxf: str, suffix: str, explicit: str | None) -> Path:
    path = Path(explicit) if explicit else OUTPUT / f"{Path(dxf).stem}{suffix}"
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def cmd_report(args) -> None:
    report = build_report(args.dxf)
    path = output_path(args.dxf, "_report.json", args.out)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))
    after = report["after_fixes"]
    print(f"after {sum(after['rounds'])} automatic fixes: {after['issues']} issues {after['by_severity']}")
    print(f"saved: {path}")


def cmd_excel(args) -> None:
    path = output_path(args.dxf, "_field.xlsx", args.out)
    path.write_bytes(build_excel(args.dxf, source_name=Path(args.dxf).name))
    print(f"saved: {path}")


def cmd_cores(args) -> None:
    from engine.cores_workbook import build_cores_excel

    path = output_path(args.dxf, "_cores.xlsx", args.out)
    path.write_bytes(build_cores_excel(args.dxf))
    print(f"saved: {path}")


def cmd_dxf(args) -> None:
    from engine.simple_dxf import build_simple_dxf

    path = output_path(args.dxf, "_simple.dxf", args.out)
    path.write_bytes(build_simple_dxf(args.dxf))
    print(f"saved: {path}")


def cmd_offline(args) -> None:
    from engine.offline_html import build_offline_html

    path = output_path(args.dxf, "_offline.html", args.out)
    path.write_text(build_offline_html(args.dxf), encoding="utf-8")
    print(f"saved: {path}  (copy it to the phone and open it in Chrome)")


def cmd_fixes(args) -> None:
    drawing = load(args.dxf)
    before = run_rules(drawing)
    _fixed, after, rounds, applied = project_fixes(drawing, before)

    print(f"rounds: {rounds}   fixes applied: {len(applied)}\n")
    b, a = Counter(i.rule for i in before), Counter(i.rule for i in after)
    print(f"{'rule':<32} {'before':>7} {'after':>7}")
    for rule in sorted(set(b) | set(a), key=lambda r: -b[r]):
        print(f"{rule:<32} {b[rule]:>7} {a[rule]:>7}")
    print(f"{'TOTAL':<32} {len(before):>7} {len(after):>7}")

    review = [i for i in after if i.severity == "error"]
    if review:
        print("\nstill needs review:")
        for i in review:
            print(f"  {i.message}")


def cmd_inspect(args) -> None:
    import ezdxf

    from engine.loader import BOUNDARY_LAYER, BUILDING_BLOCK, FOOTPRINT_LAYER, NETWORK_BLOCKS

    doc = ezdxf.readfile(args.dxf)
    msp = doc.modelspace()
    print(f"DXF version: {doc.dxfversion} ({doc.acad_release})   units: {doc.header.get('$INSUNITS')}")

    entities = Counter(e.dxftype() for e in msp)
    print(f"\nmodelspace entities: {sum(entities.values())}  {dict(entities.most_common(8))}")

    layers = Counter(e.dxf.layer for e in msp)
    print(f"\nlayers with entities ({len(layers)}):")
    for layer, n in layers.most_common(30):
        print(f"  {layer:<35} {n}")

    inserts = Counter(e.dxf.name for e in msp.query("INSERT"))
    tags: dict[str, Counter] = {}
    for e in msp.query("INSERT"):
        tags.setdefault(e.dxf.name, Counter()).update(a.dxf.tag for a in e.attribs)
    print(f"\nblock inserts ({len(inserts)} block names):")
    for name, n in inserts.most_common(30):
        known = "  <- engine knows this" if name in NETWORK_BLOCKS or name == BUILDING_BLOCK else ""
        sample = ", ".join(t for t, _ in tags.get(name, Counter()).most_common(6))
        print(f"  {name:<30} {n:>6}{known}")
        if sample:
            print(f"      tags: {sample}")

    print("\nwhat the engine expects:")
    print(f"  device blocks : {sorted(NETWORK_BLOCKS)}")
    print(f"  building block: {BUILDING_BLOCK}")
    print(f"  layers        : '{BOUNDARY_LAYER}' (X-Box areas), '{FOOTPRINT_LAYER}' (building outlines)")
    missing = [b for b in sorted(NETWORK_BLOCKS | {BUILDING_BLOCK}) if b not in inserts]
    missing += [f"layer '{l}'" for l in (BOUNDARY_LAYER, FOOTPRINT_LAYER) if l not in layers]
    print(f"  missing in this drawing: {missing or 'nothing'}")


CABLE_LAYERS = ("QLC", "SFC", "OFC")
DEVICE_SNAP = 2.0     # metres: a cable end this close to a device is "at" the device
BUILDING_SNAP = 15.0  # metres: building points sit inside the footprint, so allow more


def cmd_cables(args) -> None:
    import ezdxf
    import numpy as np

    drawing = load(args.dxf)
    devices = drawing.devices
    dxy = np.array([[d.x, d.y] for d in devices])
    bxy = np.array([[b.x, b.y] for b in drawing.buildings])
    short = {"X_BOX_8P": "XBOX", "HUB_BOX_4P": "HUB", "Branch_box": "CLOSURE", "FAT_8P": "FAT"}

    def end_label(x, y):
        dd = np.hypot(dxy[:, 0] - x, dxy[:, 1] - y)
        i = int(dd.argmin())
        if dd[i] <= DEVICE_SNAP:
            return short.get(devices[i].block, devices[i].block)
        bd = np.hypot(bxy[:, 0] - x, bxy[:, 1] - y).min()
        return "BUILDING" if bd <= BUILDING_SNAP else "nothing"

    msp = ezdxf.readfile(args.dxf).modelspace()
    for layer in CABLE_LAYERS:
        pairs, lengths = Counter(), []
        for e in msp.query(f'LWPOLYLINE LINE[layer=="{layer}"]'):
            if e.dxftype() == "LINE":
                pts = [(e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y)]
            else:
                pts = [(x, y) for x, y in e.get_points("xy")]
            if len(pts) < 2:
                continue
            lengths.append(sum(float(np.hypot(b[0] - a[0], b[1] - a[1])) for a, b in zip(pts, pts[1:])))
            pairs[tuple(sorted((end_label(*pts[0]), end_label(*pts[-1]))))] += 1

        total = sum(pairs.values())
        lengths.sort()
        median = lengths[len(lengths) // 2] if lengths else 0
        print(f"\n=== {layer}: {total} cables, median length {median:.1f} m ===")
        for (a, b), n in pairs.most_common(8):
            print(f"  {a:>9} <-> {b:<9} {n:>5}  ({100 * n / total:.0f}%)")


def _read_truth(path: str):
    """Read a filled sheet in the template layout: {(xbox, box name): building id}."""
    import re

    import openpyxl

    ws = openpyxl.load_workbook(path, data_only=True).worksheets[0]
    m = re.search(r"[xX]\s*(\d+)", str(ws.cell(row=2, column=5).value or ""))
    xbox = f"X{m[1]}" if m else None
    truth = {}
    for row in ws.iter_rows(min_row=3, values_only=True):
        name, building = row[1], row[2]
        if name and building:
            truth[(xbox, str(name).strip())] = str(building).strip()
    return xbox, truth


def cmd_linkcheck(args) -> None:
    import ezdxf
    import numpy as np
    from matplotlib.path import Path as MplPath

    xbox, truth = _read_truth(args.truth)
    drawing = load(args.dxf)
    fixed, *_ = project_fixes(drawing, run_rules(drawing))
    devices = {d.key: d for d in fixed.devices}
    buildings = drawing.buildings
    bxy = np.array([[b.x, b.y] for b in buildings])
    rmsid = [b.attribs.get("RMSID") for b in buildings]
    msp = ezdxf.readfile(args.dxf).modelspace()

    def nearest_building(x, y, limit=1e9):
        d = np.hypot(bxy[:, 0] - x, bxy[:, 1] - y)
        i = int(d.argmin())
        return rmsid[i] if d[i] <= limit else None

    # A) nearest MDU insertion point (what the workbook does today)
    def method_point(dev):
        return nearest_building(dev.x, dev.y)

    # B) building footprint polygon (basemap layer) that holds / is closest to the box
    polys = []
    for e in msp.query('LWPOLYLINE[layer=="basemap"]'):
        pts = np.array([(x, y) for x, y in e.get_points("xy")])
        if len(pts) >= 3:
            polys.append((MplPath(pts), pts, pts.min(axis=0), pts.max(axis=0)))
    owner = {}
    for i, (path, pts, lo, hi) in enumerate(polys):
        inside = [j for j, (x, y) in enumerate(bxy)
                  if lo[0] <= x <= hi[0] and lo[1] <= y <= hi[1] and path.contains_point((x, y))]
        if inside:
            cx, cy = pts.mean(axis=0)
            owner[i] = rmsid[min(inside, key=lambda j: np.hypot(bxy[j, 0] - cx, bxy[j, 1] - cy))]

    def edge_distance(pts, x, y):
        a, b = pts, np.roll(pts, -1, axis=0)
        ab = b - a
        t = np.clip(((x - a[:, 0]) * ab[:, 0] + (y - a[:, 1]) * ab[:, 1]) /
                    np.maximum((ab ** 2).sum(axis=1), 1e-9), 0, 1)
        px, py = a[:, 0] + t * ab[:, 0], a[:, 1] + t * ab[:, 1]
        return float(np.hypot(px - x, py - y).min())

    def method_footprint(dev):
        best, best_d = None, 30.0
        for i, (path, pts, lo, hi) in enumerate(polys):
            if i not in owner or not (lo[0] - 30 <= dev.x <= hi[0] + 30 and lo[1] - 30 <= dev.y <= hi[1] + 30):
                continue
            d = 0.0 if path.contains_point((dev.x, dev.y)) else edge_distance(pts, dev.x, dev.y)
            if d < best_d:
                best, best_d = owner[i], d
        return best

    # C) OFC cable: the cable end near the box, follow it, building at the other end
    ends = []
    for e in msp.query('LWPOLYLINE LINE[layer=="OFC"]'):
        if e.dxftype() == "LINE":
            p0, p1 = (e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y)
        else:
            pts = [(x, y) for x, y in e.get_points("xy")]
            p0, p1 = pts[0], pts[-1]
        ends.append((p0, p1))

    def method_ofc(dev):
        best, best_d = None, 6.0
        for p0, p1 in ends:
            for near, far in ((p0, p1), (p1, p0)):
                d = float(np.hypot(near[0] - dev.x, near[1] - dev.y))
                if d < best_d:
                    best, best_d = far, d
        return nearest_building(*best, limit=20.0) if best else None

    methods = [("A nearest MDU point", method_point), ("B building footprint", method_footprint),
               ("C OFC cable", method_ofc)]
    rows, missing = [], []
    for key, expected in truth.items():
        dev = devices.get(key)
        if dev is None:
            missing.append(key[1])
            continue
        rows.append((key[1], expected, [f(dev) for _, f in methods]))

    print(f"truth sheet: {xbox}, {len(truth)} rows with a building id, "
          f"{len(rows)} found in the drawing, {len(missing)} not found {missing[:8]}")
    for i, (label, _) in enumerate(methods):
        ok = sum(1 for _, exp, got in rows if got[i] == exp)
        print(f"  {label:<22} {ok:>3} / {len(rows)} correct")
    print(f"\n{'box':<10} {'expected':<9} " + " ".join(f"{m[0][0]:<9}" for m in methods))
    for name, exp, got in rows:
        marks = " ".join(f"{(g or '-'):<8}{'.' if g == exp else '!'}" for g in got)
        print(f"{name:<10} {exp:<9} {marks}")


def main() -> None:
    parser = argparse.ArgumentParser(description="FTTH CAD engine")
    sub = parser.add_subparsers(dest="command", required=True)
    for name, func, help_text in [
        ("report", cmd_report, "write the JSON report"),
        ("excel", cmd_excel, "write the field workbook"),
        ("cores", cmd_cores, "write the cores workbook (summary + one sheet per X-Box)"),
        ("dxf", cmd_dxf, "write a simplified coloured DXF (X-Box areas + building ids)"),
        ("offline", cmd_offline, "write one HTML file with the map, for a phone with no internet"),
        ("fixes", cmd_fixes, "show what the automatic fixes change"),
        ("cables", cmd_cables, "show what each cable layer connects"),
        ("inspect", cmd_inspect, "show what a drawing contains"),
        ("linkcheck", cmd_linkcheck, "compare box -> building methods with a checked sheet"),
    ]:
        p = sub.add_parser(name, help=help_text)
        p.add_argument("dxf", help="path to the .dxf file")
        if name == "linkcheck":
            p.add_argument("truth", help="a filled sheet in the template layout (.xlsx)")
        p.add_argument("--out", help="output file (default: output/<name>...)")
        p.set_defaults(func=func)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
