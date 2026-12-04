"""Pretest of the X-Boxes: one power reading per fiber, 5 or more passes.

Each X-Box is fed by 24 fibers: 16 in use and 8 spare. Port p feeds hubs 2p-1 and 2p;
each hub takes two fibers, the first for links 1-2 and the second for links 3-4.
So fiber f feeds hub ceil(f/2); fibers 17-24 are spare. A hub not drawn needs no reading.
"""

import math
import re
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .models import Drawing

PASS_MIN = 5.0
FIBERS = 24
USED_FIBERS = 16


def fiber_plan(fiber: int) -> dict:
    if fiber > USED_FIBERS:
        return {"spare": True, "port": None, "hub": None, "links": ""}
    hub = math.ceil(fiber / 2)
    return {"spare": False, "port": math.ceil(hub / 2), "hub": hub, "links": "L1-L2" if fiber % 2 else "L3-L4"}


def _x_order(label: str):
    m = re.fullmatch(r"X(\d+)", label)
    return (0, int(m[1])) if m else (1, 0)


def xbox_plans(drawing: Drawing) -> list[dict]:
    """[{xbox, hubs: [1, 2, ...], required: [fibers]}] in X-Box order."""
    hubs: dict[str, set] = {}
    for d in drawing.devices:
        if d.block == "X_BOX_8P" and re.fullmatch(r"X\d+", d.name or ""):
            hubs.setdefault(d.name, set())
    for d in drawing.devices:
        m = re.fullmatch(r"H(\d+)", d.name or "", re.IGNORECASE)
        if d.block == "HUB_BOX_4P" and m and d.xbox:
            hubs.setdefault(d.xbox, set()).add(int(m[1]))
    plans = []
    for x in sorted(hubs, key=_x_order):
        drawn = sorted(hubs[x])
        required = [f for h in drawn if h <= 8 for f in (2 * h - 1, 2 * h)]
        plans.append({"xbox": x, "hubs": drawn, "required": required})
    return plans


def _power(value):
    """Reading as typed on the site: number, or text with Arabic digits / comma."""
    if value is None or value == "":
        return None
    if isinstance(value, dict):
        value = value.get("power")
        if value is None:
            return None
    text = str(value).strip().translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫,", "0123456789.."))
    try:
        return float(text)
    except ValueError:
        return None


def summarize(plan: dict, readings: dict) -> dict:
    got = {int(f): _power(v) for f, v in (readings or {}).items() if str(f).isdigit()}
    got = {f: p for f, p in got.items() if p is not None and 1 <= f <= FIBERS}
    tested = sum(1 for f in plan["required"] if f in got)
    failed = sorted(f for f, p in got.items() if p < PASS_MIN)
    passed = sum(1 for p in got.values() if p >= PASS_MIN)
    if failed:
        state = "Has fails"
    elif tested == 0:
        state = "Not tested"
    elif tested >= len(plan["required"]):
        state = "Passed"
    else:
        state = "Incomplete"
    return {"tested": tested, "need": len(plan["required"]), "passed": passed, "failed": failed,
            "state": state, "readings": got}


GREEN, RED, AMBER, GREY = "D1FAE5", "FEE2E2", "FEF3C7", "F1F5F9"
STATE_FILL = {"Passed": GREEN, "Has fails": RED, "Incomplete": AMBER, "Not tested": GREY}
STATE_AR = {"Passed": "ناجح", "Has fails": "فيه ساقط", "Incomplete": "ناقص", "Not tested": "لسه"}


def _fill(color):
    return PatternFill("solid", start_color=color, end_color=color)


def _header(ws, headers, widths):
    thin = Side(style="thin", color="CBD5E1")
    for c, (h, w) in enumerate(zip(headers, widths), start=1):
        cell = ws.cell(row=1, column=c, value=h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = _fill("1E3A8A")
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = Border(bottom=thin)
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}1"


def pretest_workbook(plans: list[dict], readings: dict, title: str = "") -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    _header(ws, ["X-Box", "Hubs in drawing", "Fibers needed", "Tested", "Passed readings", "Failed readings",
                 "Result", "النتيجة", "Failed fibers"], [10, 30, 13, 10, 14, 14, 13, 12, 30])
    detail = wb.create_sheet("Readings")
    _header(detail, ["X-Box", "Fiber", "Port", "Hub", "Links", "Power", "Result", "Needed"],
            [10, 8, 8, 8, 10, 10, 10, 10])

    r2 = 2
    totals = [0, 0, 0, 0]
    for r, plan in enumerate(plans, start=2):
        s = summarize(plan, (readings or {}).get(plan["xbox"], {}))
        row = [plan["xbox"], ", ".join(f"H{h}" for h in plan["hubs"]) or "—", s["need"], s["tested"],
               s["passed"], len(s["failed"]), s["state"], STATE_AR[s["state"]],
               ", ".join(f"F{f}" for f in s["failed"])]
        for c, v in enumerate(row, start=1):
            ws.cell(row=r, column=c, value=v)
        for i, v in enumerate(row[2:6]):
            totals[i] += v
        for c in (7, 8):
            ws.cell(row=r, column=c).fill = _fill(STATE_FILL[s["state"]])
        for f in range(1, FIBERS + 1):
            fp = fiber_plan(f)
            p = s["readings"].get(f)
            needed = f in plan["required"]
            values = [plan["xbox"], f"F{f}", f"P{fp['port']}" if fp["port"] else "Spare",
                      f"H{fp['hub']}" if fp["hub"] else "", fp["links"], p,
                      "" if p is None else ("Pass" if p >= PASS_MIN else "Fail"),
                      "Yes" if needed else ("Spare" if fp["spare"] else "Hub not drawn")]
            for c, v in enumerate(values, start=1):
                detail.cell(row=r2, column=c, value=v)
            if p is not None:
                detail.cell(row=r2, column=7).fill = _fill(GREEN if p >= PASS_MIN else RED)
            elif needed:
                detail.cell(row=r2, column=6).fill = _fill(AMBER)
            if not needed:
                for c in range(1, 9):
                    detail.cell(row=r2, column=c).font = Font(color="94A3B8")
            r2 += 1

    last = len(plans) + 1
    ws.cell(row=last + 1, column=1, value="Total").font = Font(bold=True)
    for c, v in zip(range(3, 7), totals):   # plain numbers: phone viewers do not compute formulas
        ws.cell(row=last + 1, column=c, value=v).font = Font(bold=True)
    ws.cell(row=last + 3, column=1, value=f"Pass = reading ≥ {PASS_MIN:g}. {title}").font = Font(italic=True, color="64748B")
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_pretest_excel(path: str, readings: dict, title: str = "") -> bytes:
    from .report import load_fixed

    return pretest_workbook(xbox_plans(load_fixed(path)), readings, title)
