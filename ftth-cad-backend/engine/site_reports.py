"""Two reports built from the site work: the contractor statement and the weekly report.

Statement (مستخلص): what was received in a period, per contractor (who works on which X), priced
with the unit prices of the drawing. Dates: a building counts on the day its cores were finished,
a box / cable on the day it was last marked installed.

Weekly report: per X-Box where it stands, what was done this week, the pace of the last two weeks
and the finish date at that pace, with a chart of the progress week by week.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from io import BytesIO

from openpyxl import Workbook
from openpyxl.chart import LineChart, Reference

from .pro_sheets import CORE, Page, frac_tone, pct
from .progress_workbook import Progress

DONE = ("done", "duct")
PRICE_ITEMS = [  # key, label, unit
    ("building", "Building with cores finished", "building"),
    ("core", "Core opened", "core"),
    ("fat", "FAT box installed", "box"),
    ("hub", "Hub box installed", "box"),
    ("closure", "Closure installed", "box"),
    ("cable_m", "Cable laid (actual length)", "m"),
]


def _day(v) -> date | None:
    if not v:
        return None
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).date()
    except ValueError:
        try:
            return date.fromisoformat(str(v)[:10])
        except ValueError:
            return None


def _entry(e):
    return e if isinstance(e, dict) else {}


def _inst(e):
    e = _entry(e)
    return (e.get("status"), e.get("cableStatus", e.get("cable_status")), e.get("cableActual", e.get("cable_actual")),
            e.get("updatedAt") or e.get("updated_at"))


def _box_group(block: str) -> str:
    return {"FAT_8P": "fat", "HUB_BOX_4P": "hub", "HUB_4P": "hub", "Branch_box": "closure", "BRANCH_BOX": "closure"}.get(block, "fat")


def _events(p: Progress, cores, installs):
    """Every finished thing with its day: (day, x, item key, what, qty, metres, note)."""
    out = []
    for x, rows in p.buildings.items():
        for b in rows:
            e = _entry(cores.get(b["rmsid"]))
            if e.get("status") in DONE:
                d = _day(e.get("doneAt") or e.get("done_at") or e.get("updated"))
                out.append((d, x, b["rmsid"], "building", 1, None, ""))
                if e.get("cores"):
                    out.append((d, x, b["rmsid"], "core", int(e["cores"]), None, ""))
    for x, boxes in p.boxes.items():
        for b in boxes:
            status, cable, actual, at = _inst(installs.get(b["key"]))
            d = _day(at)
            if status == "installed":
                out.append((d, x, b["key"], _box_group(b["block"]), 1, None, b["building"]))
            if cable == "installed":
                m = float(actual) if actual not in (None, "") else (b["design"] or 0)
                out.append((d, x, b["key"], "cable_m", 0, m, b["building"]))
    return out


# --------------------------------------------------------------------------------------------- statement
def statement_workbook(drawing, cores, installs, settings, date_from="", date_to="", title="") -> bytes:
    p = Progress(drawing, cores, installs)
    prices = {k: float((settings.get("prices") or {}).get(k) or 0) for k, *_ in PRICE_ITEMS}
    who = settings.get("contractors") or {}
    a, b = _day(date_from), _day(date_to)
    events = [e for e in _events(p, cores or {}, installs or {}) if e[0] and (not a or e[0] >= a) and (not b or e[0] <= b)]
    by = defaultdict(list)
    for e in events:
        by[who.get(e[1]) or "No contractor set"].append(e)
    period = f"{a or 'start'}  →  {b or date.today()}"
    wb = Workbook()
    pg = Page(wb.active, [26, 18, 12, 12, 14, 16])
    wb.active.title = "Statement"
    pg.title("Contractor statement", f"{title}   ·   {period}   ·   {date.today()}")
    total_all = 0.0
    names = sorted(by)
    summary = []
    for name in names:
        q = defaultdict(float)
        for _d, _x, _k, what, qty, m, _n in by[name]:
            q[what] += m if what == "cable_m" else qty
        amount = sum(q[k] * prices[k] for k, *_ in PRICE_ITEMS)
        total_all += amount
        summary.append((name, q, amount, sorted({e[1] for e in by[name]})))
    pg.cards([("CONTRACTORS", len(names), "with work in the period", None),
              ("ITEMS", len(events), "received", "blue"),
              ("TOTAL", f"{total_all:,.2f}", "amount", "green" if total_all else "grey")])
    for name, q, amount, xs in summary:
        pg.section(name, "X: " + ", ".join(xs))
        rows = [[label, unit, q[k], prices[k], q[k] * prices[k]] for k, label, unit in PRICE_ITEMS if q[k]]
        kinds = ["text", "center", "num", "num", "num"]
        pg.table(["Item", "Unit", "Quantity", "Unit price", "Amount"], rows, kinds, freeze=False, filter=False)
        pg.total(["Total", "", "", "", amount], kinds)
        for r in range(pg.r - 2 - len(rows), pg.r - 1):
            for col in (5, 6):
                pg.ws.cell(row=r, column=col).number_format = "#,##0.00"
    if not names:
        pg.note("Nothing received in this period.")
    if not any(prices.values()):
        pg.note("No unit prices yet: set them in the website (Download → Statement → prices).")
    # details, one sheet per contractor
    for name in names:
        ws = wb.create_sheet(name[:31])
        dp = Page(ws, [12, 8, 20, 18, 14, 10, 12])
        dp.title(f"{name}  —  details", period)
        label = {k: l for k, l, _u in PRICE_ITEMS}
        rows = [[str(d), x, {"v": k, "bold": True}, n, label[w], qty if w != "cable_m" else None, m] for d, x, k, w, qty, m, n in sorted(by[name])]
        dp.table(["Date", "X", "Item", "Building", "What", "Qty", "Metres"], rows, ["center", "center", "text", "text", "text", "num", "m"])
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


# --------------------------------------------------------------------------------------------- weekly
def weekly_workbook(drawing, cores, installs, pretest, title="") -> bytes:
    cores, installs = cores or {}, installs or {}
    p = Progress(drawing, cores, installs)
    today = date.today()
    week0 = today - timedelta(days=6)
    events = [e for e in _events(p, cores, installs) if e[0]]
    xs = [x for x in p.labels if x.startswith("X")]
    tot = {x: p.stats(x) for x in xs}
    need = {x: tot[x]["buildings"] - tot[x]["no_cores"] for x in xs}

    def count(x, what, since=None, until=None):
        return sum(1 for d, ex, _k, w, _q, _m, _n in events
                   if ex == x and w == what and (since is None or d >= since) and (until is None or d <= until))

    wb = Workbook()
    pg = Page(wb.active, [10, 11, 11, 11, 12, 11, 11, 11, 14, 16])
    wb.active.title = "Weekly report"
    pg.title("Weekly report", f"{title}   ·   week {week0} → {today}")
    wk = {w: sum(count(x, w, week0) for x in xs) for w in ("building", "fat", "cable_m")}
    allc = sum(tot[x]["cores_done"] for x in xs)
    alln = sum(need.values())
    allb = sum(tot[x]["boxes_in"] for x in xs)
    allbx = sum(tot[x]["boxes"] for x in xs)
    probs = sum(tot[x]["problems"] for x in xs) + sum(sum(b["status"] == "blocked" for b in p.buildings.get(x, [])) for x in xs)
    pg.cards([("CORES — THIS WEEK", f"+{wk['building']}", f"{allc:,} / {alln:,} buildings done", "green" if wk["building"] else "grey"),
              ("BOXES — THIS WEEK", f"+{wk['fat']}", f"{allb:,} / {allbx:,} installed", "green" if wk["fat"] else "grey"),
              ("OVERALL", f"{round(100 * pct(allc, alln))}%", "cores done", frac_tone(allc, alln)),
              ("OPEN PROBLEMS", probs, "to solve", "red" if probs else "green")])
    pg.section("Per X-Box", "this week = the last 7 days · pace = buildings a day over the last 14 days")
    rows = []
    for x in xs:
        s = tot[x]
        week = count(x, "building", week0)
        pace = count(x, "building", today - timedelta(days=13)) / 14
        left = need[x] - s["cores_done"]
        finish = "done ✓" if left <= 0 else (str(today + timedelta(days=round(left / pace))) if pace > 0 else "no pace yet")
        rows.append([{"v": x, "bold": True}, need[x], s["cores_done"] - week, {"v": week or None, "tone": "green" if week else None},
                     pct(s["cores_done"], need[x]), count(x, "fat", week0) or None, pct(s["boxes_in"], s["boxes"]),
                     pct(s["cables_in"], s["boxes"]), {"v": finish, "tone": "green" if left <= 0 else None},
                     {"v": (s["problems"] + sum(b["status"] == "blocked" for b in p.buildings.get(x, []))) or None}])
    kinds = ["text", "num", "num", "num", "pct", "num", "pct", "pct", "center", "num"]
    pg.table(["X-Box", "Buildings", "Done before", "Done this week", "Cores %", "Boxes this week", "Boxes %", "Cables %",
              "Finish at this pace", "Problems"], rows, kinds, bar_cols=(4, 6, 7))
    # week by week, for the chart
    ws = wb.create_sheet("Progress by week")
    first = min((e[0] for e in events), default=today)
    start = first - timedelta(days=first.weekday())
    weeks = []
    d = start
    while d <= today:
        weeks.append(d + timedelta(days=6))
        d += timedelta(days=7)
    weeks = weeks[-16:] or [today]
    ws.append(["Week ending", "Cores %", "Boxes %", "Cables %"])
    for end in weeks:
        c = sum(1 for e in events if e[3] == "building" and e[0] <= end)
        bx = sum(1 for e in events if e[3] in ("fat", "hub", "closure") and e[0] <= end)
        cb = sum(1 for e in events if e[3] == "cable_m" and e[0] <= end)
        ws.append([end, round(pct(c, alln), 4), round(pct(bx, allbx), 4), round(pct(cb, allbx), 4)])
    for r in ws.iter_rows(min_row=2):
        r[0].number_format = "dd/mm"
        for c in r[1:]:
            c.number_format = "0%"
    ws.column_dimensions["A"].width = 14
    chart = LineChart()
    chart.title = "Progress week by week"
    chart.y_axis.number_format = "0%"
    chart.y_axis.scaling.min = 0
    chart.y_axis.scaling.max = 1
    chart.height, chart.width = 9, 22
    chart.add_data(Reference(ws, min_col=2, min_row=1, max_col=4, max_row=len(weeks) + 1), titles_from_data=True)
    chart.set_categories(Reference(ws, min_col=1, min_row=2, max_row=len(weeks) + 1))
    for s, color in zip(chart.series, ("16A34A", "2563EB", "F59E0B")):
        s.graphicalProperties.line.solidFill = color
        s.graphicalProperties.line.width = 28000
        s.smooth = False
    pg.section("Progress week by week")
    wb.active.add_chart(chart, f"B{pg.r}")
    out = BytesIO()
    wb.save(out)
    return out.getvalue()
