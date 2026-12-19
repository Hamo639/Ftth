"""Read back the Excel made by the offline page / phone app, so the website can take its data.

The offline export carries a hidden sheet "_sync" with one row per thing recorded on site:

    kind  key            a            b               c              d      updated
    meta  <drawing key>  <title>      <exported at>   1              X5     (xs exported)
    b     A-AS_B0517     done         6               7              note   2026-12-19T...   building: status, cores, floors
    i     X5/H1L1B1      installed    installed       25             note   2026-12-19T...   box: box, cable, actual m
    p     X5             3            6.2                                                    pretest: fiber, power
"""
from __future__ import annotations

from io import BytesIO

from openpyxl import load_workbook

BUILDING_STATUSES = {"not_started", "in_progress", "done", "duct", "no_cores", "blocked"}
INSTALL = {"installed", "problem"}


class NotFieldExcel(ValueError):
    pass


def _num(v):
    if v is None or v == "":
        return None
    try:
        n = float(str(v).strip().translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫,", "0123456789..")))
    except ValueError:
        return None
    return int(n) if n == int(n) else round(n, 2)


def _text(v):
    return "" if v is None else str(v).strip()


def read_field_excel(data: bytes) -> dict:
    try:
        wb = load_workbook(BytesIO(data), read_only=True, data_only=True)
    except Exception as e:  # not an xlsx at all
        raise NotFieldExcel("The file is not an Excel workbook") from e
    if "_sync" not in wb.sheetnames:
        raise NotFieldExcel("This Excel was not made by the offline copy / field app (no _sync sheet)")
    out = {"drawing_key": "", "title": "", "exported": "", "xs": [], "buildings": {}, "installs": {}, "pretest": {},
           "skipped": 0}
    for row in wb["_sync"].iter_rows(min_row=2, values_only=True):
        row = list(row) + [None] * 7
        kind, key, a, b, c, d, t = (row[i] for i in range(7))
        kind, key, t = _text(kind), _text(key), _text(t)
        if kind == "meta":
            out.update(drawing_key=key, title=_text(a), exported=_text(b), xs=[x for x in _text(d).split(",") if x])
        elif kind == "b" and key:
            status = _text(a)
            if status not in BUILDING_STATUSES:
                out["skipped"] += 1
                continue
            cores = _num(b)
            out["buildings"][key] = {"status": status, "cores": int(cores) if cores is not None else None,
                                     "floors": _num(c), "note": _text(d), "updated": t}
        elif kind == "i" and key:
            box, cable = _text(a), _text(b)
            out["installs"][key] = {"status": box if box in INSTALL else None, "cableStatus": cable if cable in INSTALL else None,
                                    "cableActual": _num(c), "note": _text(d), "updatedAt": t}
        elif kind == "p" and key:
            fiber, power = _num(a), _num(b)
            if isinstance(fiber, int) and 1 <= fiber <= 24 and power is not None:
                out["pretest"].setdefault(key, {})[str(fiber)] = power
            else:
                out["skipped"] += 1
    wb.close()
    return out
