"""Data check: everything in the drawing that could make the materials wrong, listed for review.

Nothing here changes the counts. The BOM counts the drawing as written; this report shows
every place where the drawing contradicts itself or leaves something out, so a person can
check it before ordering. It also proves nothing on the main map was skipped.
"""

import re
from collections import Counter, defaultdict

from .bom import FEED_CABLE, owner_xbox, product
from .diagram import compare
from .models import Drawing
from .zones import build_zones, zone_of

STANDARD_LENGTHS = {5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120, 150, 180, 200, 250, 300, 400, 500}
LIST_LIMIT = 200  # names listed per check (the count is always complete)


def _key(d) -> str:
    return f"{d.xbox or '?'}/{d.name or d.handle}"


def _number(value):
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def _check(cid: str, severity: str, title: str, title_ar: str, items: list[str], note_ar: str = "") -> dict:
    return {
        "id": cid,
        "severity": severity if items else "ok",
        "title": title,
        "title_ar": title_ar,
        "note_ar": note_ar,
        "count": len(items),
        "items": items[:LIST_LIMIT],
    }


def build_check(drawing: Drawing) -> dict:
    zones = build_zones(drawing)
    boxes = [d for d in drawing.devices if d.block in ("X_BOX_8P", "HUB_BOX_4P", "Branch_box", "FAT_8P")]
    checks = []

    # 1. boxes that exist only in a print-sheet copy, never on the main map: not counted
    only = [f"{c['xbox']}/{c['name']}" for c in drawing.meta.get("only_in_copies", [])]
    checks.append(_check(
        "only_in_copies", "warning",
        "Boxes found only in print-sheet copies (not on the main map, not counted)",
        "بوكسات موجودة في نسخ الطباعة بس، مش على الخريطة الأساسية",
        sorted(only),
        "مش متحسبة في الخامات. اتأكد هل هي متركبة فعلاً واتنست من الخريطة الأساسية ولا اتشالت من التصميم."))

    # 2. the same X-Box + name drawn twice on the main map: both counted
    seen = Counter((d.block, d.xbox, d.name) for d in boxes)
    dups = sorted(f"{x}/{n} ×{c}" for (b, x, n), c in seen.items() if c > 1)
    checks.append(_check(
        "duplicates", "warning", "Same name drawn more than once (each one is counted)",
        "نفس الاسم مرسوم أكتر من مرة", dups,
        "كل واحد فيهم اتحسب كبوكس لوحده. لو هو بوكس واحد مرسوم مرتين، الخامات هتزيد."))

    # 3. FastConnect boxes without a cable length: their cable is not in the BOM
    no_len = sorted(_key(d) for d in boxes if d.block in FEED_CABLE and not _number(d.attribs.get("CABLE_LENGTH")))
    checks.append(_check(
        "no_cable_length", "warning", "Boxes without a cable length (their cable is not counted)",
        "بوكسات من غير طول كابل", no_len,
        "الكابل اللي داخل البوكس ده مش متحسب في الكابلات."))

    # 4. cable length shorter than the route distance
    short = []
    for d in boxes:
        length, dist = _number(d.attribs.get("CABLE_LENGTH")), _number(d.attribs.get("DISTANCE"))
        if length and dist and length < dist:
            short.append(f"{_key(d)} ({int(length)} m < {int(dist)} m)")
    checks.append(_check(
        "short_cable", "warning", "Cable length shorter than the route distance",
        "طول الكابل أقل من المسافة", sorted(short), "الكابل المكتوب مش هيوصل للبوكس."))

    # 5. box type not readable
    unknown = sorted(_key(d) for d in boxes
                     if (d.block == "FAT_8P" and not str(d.attribs.get("PORTNUMS") or "").strip())
                     or (d.block == "Branch_box" and product(d) == "Closure"))
    checks.append(_check(
        "unknown_type", "warning", "Boxes whose type / split is not written in the drawing",
        "بوكسات نوعها أو نسبتها مش مكتوبة", unknown, "اتحسبت بنوع عام. حدد النوع قبل الطلب."))

    # 5b. FAT whose layer and attribute disagree on End / Sub
    conflict = sorted(f"{_key(d)} ({d.attribs['END_CONFLICT']} → {d.attribs.get('END_DECIDED', 'END')})"
                      for d in boxes if d.attribs.get("END_CONFLICT"))
    checks.append(_check(
        "end_sub_conflict", "warning", "FAT boxes whose layer and attribute disagree on End / Sub",
        "FAT الطبقة بتاعته بتقول End والمكتوب جواه Sub (أو العكس)", conflict,
        "اتحسب حسب مكانه على الـ leg: آخر بوكس = End، غير كده = Sub. راجعه في الديزاين قبل الطلب."))

    # 5c. cable length read from DISTANCE because the drawing has no CABLE_LENGTH
    from_dist = [d for d in boxes if d.block in FEED_CABLE and d.attribs.get("LENGTH_FROM") == "DISTANCE"]
    checks.append(_check(
        "length_from_distance", "info", "Cable length taken from DISTANCE (no CABLE_LENGTH in the drawing)",
        "طول الكابل مأخوذ من DISTANCE لأن الرسمة مفيهاش CABLE_LENGTH",
        [f"{len(from_dist)} boxes (FAT + closures)"] if from_dist else [],
        "في الرسومات دي DISTANCE مكتوب بأطوال الكابلات القياسية (5، 15، 20 … 300 م)، فالحصر اتعمل عليه."))

    # 5d. lengths that are not a standard FastConnect length (the piece to order is unclear)
    odd = sorted(f"{_key(d)} ({d.attribs['CABLE_LENGTH']} m)" for d in from_dist
                 if _number(d.attribs.get("CABLE_LENGTH")) not in STANDARD_LENGTHS)
    checks.append(_check(
        "odd_length", "warning", "Cable lengths that are not a standard FastConnect length",
        "أطوال كابل مش من الأطوال القياسية", odd, "اتحسبت بالطول المكتوب. اتأكد من الطول المطلوب."))

    # 6. FAT sub boxes whose split ratio the drawing does not give (info: one line in the BOM)
    no_ratio = [d for d in boxes if d.block == "FAT_8P" and product(d).endswith("Sub box")]
    checks.append(_check(
        "sub_ratio", "info", "Sub boxes without a split ratio (70:30 / 50:50) in the drawing",
        "Sub box من غير نسبة تقسيم في الرسمة",
        sorted(_key(d) for d in no_ratio),
        "الرسمة مش كاتبة النسبة، فاتحسبوا سطر واحد. لو بتطلبهم بنسب مختلفة، قسّمهم من الديزاين."))

    # 7. X-Box cabinet whose XBOXNAME differs from its own name: counted by name
    cab = sorted(f"{d.name} (XBOXNAME = {d.xbox})" for d in boxes
                 if d.block == "X_BOX_8P" and re.fullmatch(r"X\d+", d.name or "") and d.xbox != d.name)
    checks.append(_check(
        "cabinet_name", "info", "X-Box cabinets with another X-Box in XBOXNAME (counted by their name)",
        "كابينة X-Box مكتوب جواها X تانية", cab, "اتحسبت على اسمها."))

    # 8. box written in one X-Box but drawn inside another X-Box's area: counted as written
    elsewhere = []
    for d in boxes:
        if d.block == "X_BOX_8P":
            continue
        z = zone_of((d.x, d.y), zones)
        if z.startswith("X") and d.xbox and z != d.xbox:
            elsewhere.append(f"{_key(d)} → inside {z}")
    checks.append(_check(
        "written_vs_area", "info", "Boxes written for one X-Box but drawn in another's area (counted as written)",
        "بوكسات مكتوب عليها X ومرسومة في منطقة X تانية", sorted(elsewhere), "اتحسبت على الـ X المكتوب عليها."))

    # 9. boxes outside every X-Box area
    outside = sorted(_key(d) for d in boxes if d.block != "X_BOX_8P" and zone_of((d.x, d.y), zones) == "UNASSIGNED")
    checks.append(_check(
        "outside_areas", "info", "Boxes outside every X-Box area (counted in the X-Box written on them)",
        "بوكسات برّه حدود كل الـ X", outside, "اتحسبت على الـ X المكتوب عليها. حدود المنطقة محتاجة تتعدل في الرسمة."))

    # 10. other symbols on the map that are not counted
    symbols = Counter(o["layer"] or o["block"] for o in drawing.meta.get("other_symbols", [])
                      if "closure" not in o["layer"].lower() and "closure" not in o["block"].lower())
    checks.append(_check(
        "other_symbols", "info", "Other symbols on the map, not counted as materials",
        "رموز تانية على الخريطة مش متحسبة خامات",
        [f"{name} ×{n}" for name, n in symbols.most_common()],
        "زي غرف التفتيش الموجودة. لو حاجة منهم خامات جديدة، قولّي."))

    # 10b. LLD: the copies of the map must agree with the main one
    checks.append(_check(
        "copies_differ", "warning", "Same box with different data in another copy of the map",
        "نفس البوكس مكتوب ببيانات مختلفة في نسخة تانية من الخريطة",
        drawing.meta.get("copies_differ", []),
        "الحصر اتعمل من الخريطة الأساسية. راجع أنهي نسخة صح."))

    # 10c. LLD: every box against the splitting diagram drawn by the design tool
    diag = compare(drawing)
    if diag is not None:
        checks.append(_check(
            "diagram_match", "warning",
            f"Map vs splitting diagram ({diag['matched']}/{diag['boxes_compared']} boxes identical)",
            f"مطابقة الخريطة مع الدياجرام: {diag['matched']} من {diag['boxes_compared']} بوكس متطابق في النوع والاسم وطول الكابل",
            diag["issues"],
            "كل FAT وكلوجر اتقارن بالنوع والاسم وطول الكابل والمسافة، والهابات بالعدد ومسافة الـ MPO."))

    # 10d. which box serves which building: footprint vs the designer's FAT boundaries
    if drawing.meta.get("fat_boundaries"):
        from .service import ServiceMap
        checks.append(_check(
            "box_building_link", "warning", "Box / building link: footprint and FAT boundary disagree",
            "ربط البوكس بالعمارة: حدود العمارة وحدود الـ FAT مش متفقين",
            ServiceMap(drawing).problems(),
            "كل FAT اتقارن مكانه على العمارة بحدود الـ FAT اللي رسمها الديزاينر. العمارة اللي مفيهاش بوكس بتتخدم من بوكسات حدود الـ FAT بتاعتها."))

    # 11. buildings: ids missing from the main map, repeated ids, buildings without floors
    checks.append(_check(
        "buildings_only_in_copies", "warning",
        "Buildings inside an X-Box area in a print-sheet copy but missing from the main map",
        "عماير موجودة في نسخة الطباعة جوه منطقة X ومش موجودة على الخريطة الأساسية",
        drawing.meta.get("buildings_only_in_copies", []),
        "مش متحسبة في عدد العماير. غالباً الـ Building ID اتمسح من الخريطة الأساسية."))
    checks.append(_check(
        "repeated_ids", "warning", "Same building id written on two places of the main map",
        "نفس رقم العمارة مكتوب في مكانين", drawing.meta.get("repeated_ids", []),
        "اتحسبت عمارة واحدة. لو هما عمارتين، واحدة فيهم رقمها غلط."))
    no_floor = sorted(b.attribs.get("RMSID") or b.handle for b in drawing.buildings
                      if not str(b.attribs.get("NUMBEROFFLOORS") or "").strip())
    checks.append(_check(
        "no_floors", "warning", "Buildings without a floors number",
        "عماير مفيش عدد أدوار مكتوب جنبها", no_floor,
        "مفيش نص زي 5F_12 جنبها ولا جوه حدود العمارة."))

    # summary: every box on the main map is in the BOM
    per_block = Counter(d.block for d in boxes)
    per_x = defaultdict(int)
    for d in boxes:
        per_x[owner_xbox(d)] += 1
    feeder_closures = sum(1 for o in drawing.meta.get("other_symbols", [])
                          if "closure" in o["layer"].lower() or "closure" in o["block"].lower())
    return {
        "boxes_on_map": len(boxes),
        "by_type": {"X-Box": per_block["X_BOX_8P"], "Hub": per_block["HUB_BOX_4P"],
                    "Closure": per_block["Branch_box"], "FAT": per_block["FAT_8P"],
                    "Feeder closure": feeder_closures},
        "warnings": sum(c["count"] for c in checks if c["severity"] == "warning"),
        "checks": checks,
    }
