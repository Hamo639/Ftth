"""What changed between two versions of the same drawing, and what of the site work it touches.

    boxes      added · removed · moved to another building · floor changed · type changed · cable length changed
    buildings  added · removed · moved to another X-Box · floors changed

Boxes are matched by "X/name" (H1L2B3 on X5), buildings by their RMS id: the keys the site work is
saved under, so a change on a key that has cores or an installation recorded is marked "affected".
"""
from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook

from .progress_workbook import Progress
from .te_sheet import plain_sheet

KIND_AR = {
    "box_added": "بوكس جديد", "box_removed": "بوكس اتشال", "box_moved": "اتنقل لعمارة تانية", "box_floor": "الدور اتغير",
    "box_type": "النوع اتغير", "box_length": "طول الكابل اتغير",
    "building_added": "عمارة جديدة", "building_removed": "عمارة اتشالت", "building_x": "العمارة اتنقلت لـ X تاني",
    "building_floors": "الأدوار اتغيرت",
}


def _boxes(drawing):
    p = Progress(drawing, {}, {})
    out = {}
    for x, boxes in p.boxes.items():
        for b in boxes:
            out[b["key"]] = {"x": x, "name": b["name"], "building": b["building"], "floor": b["floor"], "kind": b["kind"], "design": b["design"]}
    blds = {}
    for x, rows in p.buildings.items():
        for b in rows:
            blds[b["rmsid"]] = {"x": x, "floors": b["floors"], "name": b["name"]}
    return out, blds


def compare(old, new, cores=None, installs=None) -> dict:
    cores, installs = cores or {}, installs or {}
    ob, obl = _boxes(old)
    nb, nbl = _boxes(new)
    changes = []

    def add(kind, x, key, before, after):
        busy = key in installs if kind.startswith("box") else key in cores
        changes.append({"kind": kind, "label": KIND_AR[kind], "x": x, "key": key, "old": before, "new": after, "affected": bool(busy)})

    for k in sorted(set(ob) | set(nb)):
        a, b = ob.get(k), nb.get(k)
        if a and not b:
            add("box_removed", a["x"], k, f"{a['building']} {a['floor']}".strip(), "")
        elif b and not a:
            add("box_added", b["x"], k, "", f"{b['building']} {b['floor']}".strip())
        else:
            if a["building"] != b["building"]:
                add("box_moved", b["x"], k, a["building"], b["building"])
            if a["floor"] != b["floor"]:
                add("box_floor", b["x"], k, a["floor"], b["floor"])
            if a["kind"] != b["kind"]:
                add("box_type", b["x"], k, a["kind"], b["kind"])
            if a["design"] != b["design"]:
                add("box_length", b["x"], k, a["design"], b["design"])
    for k in sorted(set(obl) | set(nbl)):
        a, b = obl.get(k), nbl.get(k)
        if a and not b:
            add("building_removed", a["x"], k, a["floors"], "")
        elif b and not a:
            add("building_added", b["x"], k, "", b["floors"])
        else:
            if a["x"] != b["x"]:
                add("building_x", b["x"], k, a["x"], b["x"])
            if (a["floors"] or "") != (b["floors"] or ""):
                add("building_floors", b["x"], k, a["floors"], b["floors"])
    count = {}
    for c in changes:
        count[c["kind"]] = count.get(c["kind"], 0) + 1
    xn = lambda x: int(x[1:]) if x[1:].isdigit() else 999
    changes.sort(key=lambda c: (not c["affected"], xn(c["x"] or "X999"), c["key"]))
    return {
        "boxes": {"old": len(ob), "new": len(nb)}, "buildings": {"old": len(obl), "new": len(nbl)},
        "count": count, "affected": sum(c["affected"] for c in changes), "changes": changes,
        "carry": {"boxes": len(set(installs) & set(nb)), "boxes_lost": len(set(installs) - set(nb)),
                  "buildings": len(set(cores) & set(nbl)), "buildings_lost": len(set(cores) - set(nbl))},
    }


def compare_workbook(result: dict, old_name: str, new_name: str) -> bytes:
    wb = Workbook()
    rows = [{"v": [c["x"], c["label"], c["key"], str(c["old"] if c["old"] is not None else ""), str(c["new"] if c["new"] is not None else ""),
                   "فيه شغل متسجل" if c["affected"] else ""],
             "fill": {6: "red"} if c["affected"] else {}, "bold": {3}, "left": {2}} for c in result["changes"]]
    plain_sheet(wb.active, f"{old_name}  ←  {new_name}", ["X", "التغيير", "البوكس / العمارة", "قبل", "بعد", "الشغل"],
                [8, 26, 18, 22, 22, 16], rows)
    wb.active.title = "Changes"
    out = BytesIO()
    wb.save(out)
    return out.getvalue()
