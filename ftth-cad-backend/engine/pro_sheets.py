"""Site sheets, left to right, in one clean design.

Four sheets, each in two styles:

    kind       simple                                   detailed
    cores      a row per building: status, cores        + floors design / actual, PON, boxes, issues, dates
    cables     a row per box (the team's TE format):    + box / cable status, difference, distance,
               design vs actual cable                     building, updated
    combined   a row per building: cores + boxes        building rows with their boxes under them,
               + cables at a glance                       problems, pretest
    materials  needed / installed / missing             + product code, problems, received from store,
                                                          still with the contractor, cable metres

One X: one sheet. All X: an Overview sheet, then one sheet per X.
Design: a title block, KPI cards, one table with a dark header, striped rows, soft status pills,
generous row height, no grid lines, frozen header, filter, landscape print on A4.
"""
from __future__ import annotations

import re
from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.formatting.rule import DataBarRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .contractor_workbook import DONE, Contractor
from .materials_workbook import _word, _x_order, collect
from .pretest import FIBERS, PASS_MIN, fiber_plan
from .te_sheet import CORE_FILL, CORE_TEXT, plain_sheet, te_type, write_x

FONT = "Calibri"
INK, INK2, MUTED, FAINT = "0F172A", "334155", "64748B", "94A3B8"
HEAD, ACCENT, LINE, ZEBRA, GROUP, CARD = "1E293B", "2563EB", "E2E8F0", "F8FAFC", "EEF4FF", "F8FAFC"
TONES = {  # soft background, dark text, accent line
    "green": ("DCFCE7", "166534", "16A34A"), "amber": ("FEF3C7", "92400E", "F59E0B"),
    "red": ("FEE2E2", "991B1B", "DC2626"), "grey": ("F1F5F9", "475569", "94A3B8"),
    "blue": ("DBEAFE", "1E40AF", "2563EB"), "violet": ("EDE9FE", "5B21B6", "7C3AED"),
}
CORE = {"done": ("Done", "green"), "duct": ("Done (ducts)", "blue"), "in_progress": ("In progress", "amber"),
        "blocked": ("Problem", "red"), "no_cores": ("No cores", "violet"), "not_started": ("Not started", "grey")}
INSTALL = {"installed": ("Installed", "green"), "problem": ("Problem", "red"), None: ("Pending", "grey")}
PRETEST_EN = {"ناجح": "Passed", "فيه ساقط": "Has fails", "ناقص": "Incomplete", "لسه": "Not tested"}
THIN = Side(style="thin", color=LINE)
WHITE = Side(style="thick", color="FFFFFF")


def _font(bold=False, color=INK, size=11, italic=False):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic)


def _fill(c):
    return PatternFill("solid", start_color=c, end_color=c)


def frac_tone(done, total):
    if not total:
        return "grey"
    return "green" if done >= total else "amber" if done else "grey"


def pct(a, b):
    return round(a / b, 4) if b else 0


class Page:
    """A sheet laid out top to bottom: title, cards, sections, tables. Column A is a margin."""

    def __init__(self, ws, widths, landscape=True):
        self.ws, self.n, self.r, self.widths = ws, len(widths), 1, list(widths)
        ws.sheet_view.showGridLines = False
        ws.sheet_view.zoomScale = 100
        ws.column_dimensions["A"].width = 2.5
        for i, w in enumerate(widths, start=2):
            ws.column_dimensions[get_column_letter(i)].width = w
        ps = ws.page_setup
        ps.paperSize = ws.PAPERSIZE_A4
        ps.orientation = "landscape" if landscape else "portrait"
        ps.fitToWidth, ps.fitToHeight = 1, 0
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.page_margins.left = ws.page_margins.right = 0.4
        ws.oddFooter.center.text = "&P / &N"
        ws.oddFooter.center.size = 9
        self.last = get_column_letter(self.n + 1)

    def col(self, i):  # 0-based content column -> sheet column number
        return i + 2

    def title(self, text, sub):
        ws = self.ws
        ws.row_dimensions[1].height = 12
        c = ws.cell(row=2, column=2, value=text)
        c.font = _font(True, INK, 22)
        c.alignment = Alignment(vertical="center")
        ws.row_dimensions[2].height = 36
        s = ws.cell(row=3, column=2, value=sub)
        s.font = _font(color=MUTED, size=10)
        ws.row_dimensions[3].height = 18
        for i in range(self.n):
            ws.cell(row=4, column=self.col(i)).border = Border(bottom=Side(style="medium", color=ACCENT))
        ws.row_dimensions[4].height = 6
        self.r = 6

    def cards(self, cards):
        """[(label, value, caption, tone)] laid across the width; each card spans whole columns."""
        ws, n = self.ws, len(cards)
        # split the columns into n cards of about the same width (not the same number of columns)
        cum, acc = [], 0
        for w in self.widths:
            acc += w
            cum.append(acc)
        spans, start = [], 0
        for k in range(n):
            if k == n - 1:
                end = self.n - 1
            else:
                goal = acc * (k + 1) / n
                end = min(range(start, self.n - (n - k - 1)), key=lambda i: abs(cum[i] - goal))
            spans.append((start, end))
            start = end + 1
        r = self.r
        for (a, b), (label, value, caption, tone) in zip(spans, cards):
            accent = TONES[tone][2] if tone else ACCENT
            for rr in (r, r + 1, r + 2):
                for i in range(a, b + 1):
                    cell = ws.cell(row=rr, column=self.col(i))
                    cell.fill = _fill(CARD)
                    cell.border = Border(left=WHITE if i == a else None, right=WHITE if i == b else None,
                                         top=Side(style="thick", color=accent) if rr == r else None)
                if b > a:
                    ws.merge_cells(start_row=rr, start_column=self.col(a), end_row=rr, end_column=self.col(b))
            for rr, v, f in ((r, label, _font(True, MUTED, 9)), (r + 1, value, _font(True, INK, 20)),
                             (r + 2, caption, _font(color=TONES[tone][1] if tone else MUTED, size=10))):
                cell = ws.cell(row=rr, column=self.col(a), value=v)
                cell.font = f
                cell.alignment = Alignment(horizontal="left", vertical="center", indent=1)
        ws.row_dimensions[r].height = 22
        ws.row_dimensions[r + 1].height = 34
        ws.row_dimensions[r + 2].height = 22
        self.r = r + 4

    def section(self, text, sub=""):
        ws = self.ws
        c = ws.cell(row=self.r, column=2, value=text)
        c.font = _font(True, INK, 13)
        c.alignment = Alignment(vertical="bottom")
        if sub:
            s = ws.cell(row=self.r, column=min(self.n + 1, 5), value=sub)
            s.font = _font(color=MUTED, size=10)
            s.alignment = Alignment(horizontal="right" if self.n > 4 else "left", vertical="bottom")
            if self.n > 4:
                ws.merge_cells(start_row=self.r, start_column=5, end_row=self.r, end_column=self.n + 1)
        ws.row_dimensions[self.r].height = 26
        self.r += 1

    def note(self, text):
        c = self.ws.cell(row=self.r, column=2, value=text)
        c.font = _font(color=MUTED, size=9, italic=True)
        self.r += 1

    def gap(self, n=1):
        self.r += n

    def table(self, headers, rows, kinds, freeze=True, filter=True, bar_cols=()):
        """headers: [str]; kinds: per column text | num | m | pct | pill | center | wrap.
        A row is a list of values or {"v", "tone", "bold", "muted"}; {"group": text} is a band row."""
        ws = self.ws
        hr = self.r
        for i, h in enumerate(headers):
            c = ws.cell(row=hr, column=self.col(i), value=h)
            c.font = _font(True, "FFFFFF", 10)
            c.fill = _fill(HEAD)
            c.alignment = Alignment(horizontal="left" if kinds[i] in ("text", "wrap") else "center",
                                    vertical="center", wrap_text=True, indent=1 if kinds[i] in ("text", "wrap") else 0)
        ws.row_dimensions[hr].height = 32
        r, stripe = hr, 0
        for row in rows:
            r += 1
            if isinstance(row, dict) and "group" in row:
                stripe = 0
                for i in range(len(headers)):
                    cell = ws.cell(row=r, column=self.col(i))
                    cell.fill = _fill(GROUP)
                    cell.border = Border(bottom=Side(style="thin", color="C7D2FE"))
                c = ws.cell(row=r, column=2, value=row["group"])
                c.font = _font(True, "1E3A8A", 11)
                c.alignment = Alignment(vertical="center", indent=1)
                ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=len(headers) + 1)
                ws.row_dimensions[r].height = 24
                continue
            stripe += 1
            for i, v in enumerate(row):
                spec = v if isinstance(v, dict) else {"v": v}
                cell = ws.cell(row=r, column=self.col(i), value=spec.get("v"))
                kind = kinds[i]
                tone = spec.get("tone")
                if tone:
                    bg, fg, _ = TONES[tone]
                    cell.fill = _fill(bg)
                    cell.font = _font(True, fg, 10)
                else:
                    if stripe % 2 == 0:
                        cell.fill = _fill(ZEBRA)
                    cell.font = _font(spec.get("bold", False), FAINT if spec.get("muted") else INK2 if kind == "wrap" else INK, 10.5,
                                      italic=spec.get("muted", False))
                cell.border = Border(bottom=THIN)
                if kind in ("num", "m"):
                    cell.number_format = "#,##0"
                elif kind == "pct":
                    cell.number_format = "0%"
                cell.alignment = Alignment(
                    horizontal="left" if kind in ("text", "wrap") else "right" if kind in ("num", "m") else "center",
                    vertical="center", wrap_text=kind == "wrap", indent=1 if kind in ("text", "wrap", "num", "m") else 0)
            ws.row_dimensions[r].height = 21
        last = max(r, hr + 1)
        for i in bar_cols:
            L = get_column_letter(self.col(i))
            ws.conditional_formatting.add(f"{L}{hr + 1}:{L}{last}", DataBarRule(
                start_type="num", start_value=0, end_type="num", end_value=1, color="60A5FA", showValue=True))
        if freeze:
            ws.freeze_panes = ws.cell(row=hr + 1, column=1)
            ws.print_title_rows = f"{hr}:{hr}"
        if filter:
            ws.auto_filter.ref = f"B{hr}:{get_column_letter(len(headers) + 1)}{last}"
        self.r = r + 2
        return hr, r

    def total(self, values, kinds):
        """A bold total line right after a table (call before gap)."""
        r = self.r - 2 + 1  # the row after the last table row
        for i, v in enumerate(values):
            cell = self.ws.cell(row=r, column=self.col(i), value=v)
            cell.font = _font(True, INK, 10.5)
            cell.fill = _fill("E2E8F0")
            cell.border = Border(top=Side(style="thin", color="94A3B8"))
            cell.number_format = "0%" if kinds[i] == "pct" else "#,##0"
            cell.alignment = Alignment(horizontal="right" if kinds[i] in ("num", "m") else "left" if kinds[i] in ("text", "wrap") else "center",
                                       vertical="center", indent=1 if kinds[i] in ("text", "num", "m") else 0)
        self.ws.row_dimensions[r].height = 22
        self.r = r + 2


# --------------------------------------------------------------------------------------------- data
class Site:
    """Everything the sheets read: the drawing, what the website recorded, chosen X-Boxes."""

    def __init__(self, drawing, cores, installs, pretest, xs, title):
        self.c = Contractor(drawing, cores, installs, pretest, xs)
        self.p = self.c.p
        self.labels = [x for x in self.c.labels if re.fullmatch(r"X\d+", x)] or self.c.labels
        self.cores = cores or {}
        self.installs = installs or {}
        self.devs = {f"{d.xbox}/{d.name}": d for d in drawing.devices}
        self.title = title
        self.drawing = drawing
        self.today = date.today().isoformat()

    def entry(self, rmsid):
        e = self.cores.get(rmsid)
        return e if isinstance(e, dict) else {}

    def install(self, key):
        e = self.installs.get(key)
        return e if isinstance(e, dict) else {}

    def sub(self, x):
        return f"{self.title}   ·   {x}   ·   {self.today}"


def _stats(s: Site, x):
    return s.c.row(x)


def _short_date(v):
    return str(v)[:10] if v else ""


# --------------------------------------------------------------------------------------------- cores
def cores_sheet(ws, s: Site, x, detailed):
    st = _stats(s, x)
    blds = s.p.buildings.get(x, [])
    widths = [16, 22, 9, 15, 10, 30] if not detailed else [15, 20, 8, 8, 7, 18, 14, 9, 22, 22, 11, 14]
    pg = Page(ws, widths)
    pg.title(f"{x}  —  Cores", s.sub(x))
    counts = {k: sum(b["status"] == k for b in blds) for k in CORE}
    pg.cards([
        ("BUILDINGS", st["buildings"], f"{counts['no_cores']} with no cores", None),
        ("CORES DONE", f"{st['cores_done']} / {st['need_cores']}", f"{round(100 * pct(st['cores_done'], st['need_cores']))}% done",
         frac_tone(st["cores_done"], st["need_cores"])),
        ("CORES OPENED", st["cores"], f"{counts['in_progress']} in progress", "blue"),
        ("PROBLEMS", counts["blocked"], "buildings", "red" if counts["blocked"] else "green"),
    ])
    if not detailed:
        pg.section("Buildings", f"{len(blds)} buildings")
        rows = []
        for b in blds:
            text, tone = CORE.get(b["status"], (b["status"], "grey"))
            e = s.entry(b["rmsid"])
            notes = " · ".join(filter(None, [", ".join(s.c.issues(b["rmsid"])), b["note"]]))
            rows.append([{"v": b["rmsid"], "bold": True}, b["name"], b["floors"] or None, {"v": text, "tone": tone},
                         b["cores"] if b["status"] in DONE else None, notes])
        pg.table(["Building ID", "Name / address", "Floors", "Status", "Cores", "Notes"], rows,
                 ["text", "text", "center", "pill", "num", "wrap"])
    else:
        pg.section("Status breakdown")
        order = ["done", "duct", "in_progress", "not_started", "no_cores", "blocked"]
        pg.table(["Status", "Buildings", "Share", "Cores"], [[{"v": CORE[k][0], "tone": CORE[k][1]}, counts[k], pct(counts[k], len(blds)),
                                                             sum(b["cores"] or 0 for b in blds if b["status"] == k) or None] for k in order],
                 ["pill", "num", "pct", "num"], freeze=False, filter=False, bar_cols=(2,))
        pg.section("Buildings", "design vs actual floors, boxes on the building, issues and dates")
        rows = []
        for b in blds:
            text, tone = CORE.get(b["status"], (b["status"], "grey"))
            e = s.entry(b["rmsid"])
            own = b["own"]
            rows.append([{"v": b["rmsid"], "bold": True}, b["name"], b["floors"] or None, e.get("floors") or None, b["pon"] or None,
                         ", ".join(d["name"] for d in own) or ("served by " + ", ".join(b["served_by"]) if b["served_by"] else ""),
                         {"v": text, "tone": tone}, b["cores"] if b["status"] in DONE else None,
                         ", ".join(s.c.issues(b["rmsid"])), b["note"], _short_date(e.get("doneAt")), e.get("updatedBy") or ""])
        pg.table(["Building ID", "Name / address", "Floors", "Actual floors", "PON", "Boxes", "Status", "Cores",
                  "Issues", "Notes", "Done on", "Updated by"], rows,
                 ["text", "text", "center", "center", "num", "wrap", "pill", "num", "wrap", "wrap", "center", "text"])


# --------------------------------------------------------------------------------------------- cables
def _actual(b):
    return b["actual"] if b["actual"] is not None else (b["design"] if b["cable"] == "installed" else None)


def cables_sheet(ws, s: Site, x, detailed):
    st = _stats(s, x)
    boxes = s.p.boxes.get(x, [])
    widths = [7, 11, 14, 8, 34, 11, 11, 13, 30] if not detailed else [7, 11, 14, 8, 34, 11, 11, 10, 10, 10, 10, 26, 11]
    pg = Page(ws, widths)
    pg.title(f"{x}  —  Boxes & cables", s.sub(x))
    pg.cards([
        ("BOXES INSTALLED", f"{st['boxes_in']} / {st['boxes']}", f"{round(100 * pct(st['boxes_in'], st['boxes']))}%", frac_tone(st["boxes_in"], st["boxes"])),
        ("CABLES INSTALLED", f"{st['cables_in']} / {st['boxes']}", f"{round(100 * pct(st['cables_in'], st['boxes']))}%", frac_tone(st["cables_in"], st["boxes"])),
        ("CABLE — ACTUAL", f"{st['actual_m']:,} m", f"design {st['design_m_done']:,} m · {st['left_m']:,} m still to lay", "blue"),
        ("PROBLEMS", st["problems"], "boxes / cables", "red" if st["problems"] else "green"),
    ])
    pg.section("Boxes in network order", "hub by hub, the cable feeding each box")
    rows, hub = [], None
    for b in boxes:
        h = (re.match(r"(H\d+)", b["name"]) or [b["name"]])[0]
        if h != hub:
            hub = h
            rows.append({"group": f"{h}"})
        d = s.devs.get(b["key"])
        act = _actual(b)
        diff = (act - b["design"]) if act is not None and b["design"] is not None else None
        notes = " · ".join(filter(None, ["box problem" if b["status"] == "problem" else "",
                                         "cable problem" if b["cable"] == "problem" else "", b["note"]]))
        if b["status"] == "installed" and b["cable"] == "installed":
            state = ("Installed", "green")
        elif b["status"] == "problem" or b["cable"] == "problem":
            state = ("Problem", "red")
        elif b["status"] == "installed" or b["cable"] == "installed":
            state = ("Box only" if b["status"] == "installed" else "Cable only", "amber")
        else:
            state = ("Pending", "grey")
        ptype = te_type(b["kind"], d.attribs.get("PORTNUMS") if d else 8)
        assumed = b["cable"] == "installed" and b["actual"] is None
        if not detailed:
            rows.append([h, {"v": b["name"], "bold": True}, b["building"], b["floor"], ptype, b["design"],
                         {"v": act, "muted": assumed, "tone": "amber" if diff else None}, {"v": state[0], "tone": state[1]}, notes])
        else:
            bt, btn = INSTALL.get(b["status"], INSTALL[None])
            ct, ctn = INSTALL.get(b["cable"], INSTALL[None])
            e = s.install(b["key"])
            rows.append([h, {"v": b["name"], "bold": True}, b["building"], b["floor"], ptype, {"v": bt, "tone": btn}, {"v": ct, "tone": ctn},
                         _num(d.attribs.get("DISTANCE")) if d else None, b["design"], {"v": act, "muted": assumed},
                         {"v": diff or None, "tone": "amber" if diff else None}, notes, _short_date(e.get("updatedAt") or e.get("updated_at"))])
    if not detailed:
        pg.table(["Hub", "FAT name", "Building ID", "Floor", "FAT type", "Design cable (m)", "Actual cable (m)", "Status", "Notes"], rows,
                 ["center", "text", "text", "center", "text", "m", "m", "pill", "wrap"])
        pg.total(["", "", "", "", "Total", st["design_m"], sum(_actual(b) or 0 for b in boxes), "", ""],
                 ["center", "text", "text", "center", "text", "m", "m", "pill", "wrap"])
    else:
        kinds = ["center", "text", "text", "center", "text", "pill", "pill", "m", "m", "m", "m", "wrap", "center"]
        pg.table(["Hub", "FAT name", "Building ID", "Floor", "FAT type", "Box", "Cable", "Distance (m)", "Design cable (m)",
                  "Actual cable (m)", "Difference (m)", "Notes", "Updated"], rows, kinds)
        acts = [_actual(b) for b in boxes]
        pg.total(["", "", "", "", "Total", "", "", None, st["design_m"], sum(a or 0 for a in acts),
                  sum((a - b["design"]) for a, b in zip(acts, boxes) if a is not None and b["design"] is not None) or None, "", ""], kinds)
    pg.note("Actual cable = the length typed on site; a cable ticked installed with no length counts at its design length (grey).")


def _num(v):
    try:
        n = float(v)
        return int(n) if n == int(n) else n
    except (TypeError, ValueError):
        return None


# --------------------------------------------------------------------------------------------- combined
def combined_sheet(ws, s: Site, x, detailed):
    st = _stats(s, x)
    blds = s.p.buildings.get(x, [])
    widths = [16, 20, 8, 15, 8, 11, 11, 12, 32] if not detailed else [14, 8, 32, 11, 11, 10, 10, 9, 14, 8, 30]
    pg = Page(ws, widths)
    pg.title(f"{x}  —  Cores & cables", s.sub(x))
    probs = st["problems"] + st["blocked"]
    pg.cards([
        ("CORES DONE", f"{st['cores_done']} / {st['need_cores']}", f"{st['cores']} cores opened", frac_tone(st["cores_done"], st["need_cores"])),
        ("BOXES", f"{st['boxes_in']} / {st['boxes']}", f"{round(100 * pct(st['boxes_in'], st['boxes']))}% installed", frac_tone(st["boxes_in"], st["boxes"])),
        ("CABLES", f"{st['cables_in']} / {st['boxes']}", f"{st['actual_m']:,} m actual", frac_tone(st["cables_in"], st["boxes"])),
        ("CABLE LEFT", f"{st['left_m']:,} m", f"of {st['design_m']:,} m in the design", None),
        ("PROBLEMS", probs, f"pretest: {PRETEST_EN.get(s.c.row(x)['pretest'], '—')}", "red" if probs else "green"),
    ])
    if not detailed:
        pg.section("Buildings", "cores, boxes and cables per building")
        rows = []
        for b in blds:
            own = b["own"]
            cab = [d for d in own if d["cable"] == "installed"]
            bin_ = sum(d["status"] == "installed" for d in own)
            text, tone = CORE.get(b["status"], (b["status"], "grey"))
            bad = [d for d in own if d["status"] == "problem" or d["cable"] == "problem"]
            notes = " · ".join(filter(None, [", ".join(s.c.issues(b["rmsid"])), b["note"]] +
                                      [f"{d['name']}: problem" + (f" ({d['note']})" if d["note"] else "") for d in bad]))
            if not own and b["served_by"]:
                notes = " · ".join(filter(None, ["served by " + ", ".join(b["served_by"]), notes]))
            rows.append([{"v": b["rmsid"], "bold": True}, b["name"], b["floors"] or None, {"v": text, "tone": tone},
                         b["cores"] if b["status"] in DONE else None,
                         {"v": f"{bin_} / {len(own)}" if own else "—", "tone": frac_tone(bin_, len(own)) if own else None},
                         {"v": f"{len(cab)} / {len(own)}" if own else "—", "tone": frac_tone(len(cab), len(own)) if own else None},
                         sum(d["used"] or 0 for d in cab) or None, {"v": notes, "tone": "red" if bad or b["status"] == "blocked" else None}])
        pg.table(["Building ID", "Name / address", "Floors", "Cores status", "Cores", "Boxes", "Cables", "Actual cable (m)", "Notes"],
                 rows, ["text", "text", "center", "pill", "num", "center", "center", "m", "wrap"])
        return
    pg.section("Buildings and their boxes", "a band per building, its boxes under it")
    rows, placed = [], set()
    for b in blds:
        own = b["own"]
        placed.update(d["key"] for d in own)
        cab = [d for d in own if d["cable"] == "installed"]
        text, _tone = CORE.get(b["status"], (b["status"], "grey"))
        head = (f"{b['rmsid']}   ·   {b['floors'] or '?'} floors   ·   cores: {text}"
                + (f" ({b['cores']})" if b["status"] in DONE and b["cores"] is not None else "")
                + f"   ·   boxes {sum(d['status'] == 'installed' for d in own)}/{len(own)}   ·   cables {len(cab)}/{len(own)}"
                + (f"   ·   {', '.join(s.c.issues(b['rmsid']))}" if s.c.issues(b["rmsid"]) else "")
                + (f"   ·   {b['note']}" if b["note"] else ""))
        rows.append({"group": head})
        for d in own:
            rows.append(_box_row(s, d))
    rest = [d for d in s.p.boxes.get(x, []) if d["key"] not in placed]
    if rest:
        rows.append({"group": "Hubs, closures and boxes outside buildings"})
        rows += [_box_row(s, d) for d in rest]
    kinds = ["text", "center", "text", "pill", "pill", "m", "m", "m", "pill", "center", "wrap"]
    pg.table(["Box", "Floor", "Type", "Box", "Cable", "Design (m)", "Actual (m)", "Diff (m)", "Building cores", "Cores", "Notes"],
             rows, kinds)
    # problems
    problems = []
    for b in blds:
        if b["status"] == "blocked":
            problems.append(["Building", b["rmsid"], b["rmsid"], " · ".join(filter(None, [", ".join(s.c.issues(b["rmsid"])), b["note"]])) or "—"])
    for d in s.p.boxes.get(x, []):
        for what, bad in (("Box", d["status"] == "problem"), ("Cable", d["cable"] == "problem")):
            if bad:
                problems.append([what, d["name"], d["building"], d["note"] or "—"])
    pg.section("Open problems", f"{len(problems)} open")
    if problems:
        pg.table(["Type", "Item", "Building", "Details"], [[{"v": p[0], "tone": "red"}, {"v": p[1], "bold": True}, p[2], p[3]] for p in problems],
                 ["pill", "text", "text", "wrap"], freeze=False, filter=False)
    else:
        pg.note("No open problems.")
        pg.gap()
    t = s.c.pretest.get(x)
    if t and t["readings"]:
        pg.section("Pretest", f"pass = {PASS_MIN:g} or more")
        need = set(s.c.plans[x]["required"])
        prow = []
        for f in range(1, FIBERS + 1):
            p, v = fiber_plan(f), t["readings"].get(f)
            if v is None and f not in need:
                continue
            res = ("Pass", "green") if v is not None and v >= PASS_MIN else ("Fail", "red") if v is not None else ("Not tested", "grey")
            prow.append([f"F{f}", f"P{p['port']}" if p["port"] else "Spare", f"H{p['hub']}" if p["hub"] else "", p["links"], v, {"v": res[0], "tone": res[1]}])
        pg.table(["Fiber", "Port", "Hub", "Links", "Reading", "Result"], prow, ["center", "center", "center", "center", "num", "pill"],
                 freeze=False, filter=False)


def _box_row(s, d):
    dev = s.devs.get(d["key"])
    bt, btn = INSTALL.get(d["status"], INSTALL[None])
    ct, ctn = INSTALL.get(d["cable"], INSTALL[None])
    act = _actual(d)
    diff = (act - d["design"]) if act is not None and d["design"] is not None else None
    bld = next((b for x in [d["xbox"]] for b in s.p.buildings.get(x, []) if b["handle"] == d["building_handle"]), None)
    core_text, core_tone = CORE.get(bld["status"], ("", "grey")) if bld else ("", None)
    return [{"v": d["name"], "bold": True}, d["floor"], te_type(d["kind"], dev.attribs.get("PORTNUMS") if dev else 8),
            {"v": bt, "tone": btn}, {"v": ct, "tone": ctn}, d["design"], {"v": act, "muted": d["cable"] == "installed" and d["actual"] is None},
            {"v": diff or None, "tone": "amber" if diff else None},
            {"v": core_text, "tone": core_tone} if bld and d["block"] == "FAT_8P" else "",
            bld["cores"] if bld and bld["status"] in DONE and d["block"] == "FAT_8P" else None, d["note"]]


# --------------------------------------------------------------------------------------------- materials
def _item(item: str) -> str:
    low = item.lower()
    if "cable" in low:
        size = item.rsplit("·", 1)[-1].strip()
        return f"{'QLC 4-core' if 'qlc' in low else 'Single-core'} FastConnect cable  ·  {size}"
    return item


def materials_sheet(ws, s: Site, x, detailed, data):
    lines = sorted(data["lines"].values(), key=lambda ln: ln["order"])
    tracked = [ln for ln in lines if ln["tracked"]]
    need, done = sum(ln["need"] for ln in tracked), sum(ln["done"] for ln in tracked)
    nb = sum(ln["need"] for ln in tracked if ln["group"] == "box")
    db = sum(ln["done"] for ln in tracked if ln["group"] == "box")
    nc, dc = need - nb, done - db
    m = data["m"]
    widths = [40, 11, 11, 11, 12, 20] if not detailed else [9, 38, 22, 10, 10, 9, 10, 11, 18, 12, 14]
    pg = Page(ws, widths)
    pg.title(f"{x}  —  Materials", s.sub(x))
    cards = [
        ("PROGRESS", f"{round(100 * pct(done, need))}%", f"{done} of {need} pieces", frac_tone(done, need)),
        ("BOXES", f"{db} / {nb}", f"{nb - db} missing" if nb - db else "complete", frac_tone(db, nb)),
        ("CABLES", f"{dc} / {nc}", (f"{nc - dc} missing · " if nc - dc else "") + f"{m['actual']:,.0f} of {m['design']:,.0f} m", frac_tone(dc, nc)),
    ]
    if detailed:
        cards.append(("CABLE METRES", f"{m['actual']:,.0f} m", f"of {m['design']:,.0f} m in the design", "blue"))
    pg.cards(cards)

    def state(ln):
        left = max(ln["need"] - ln["done"], 0)
        w = {"كابل": "cable", "هاب": "hub", "كلوجر": "closure", "كابينة": "cabinet"}.get(_word(ln["item"]), "box")
        if not left:
            return "Complete", "green"
        plural = (w + ("es" if w == "box" else "s")) if left > 1 else w
        return (f"{left} {plural} missing", "amber") if ln["done"] else ("Not started", "grey")

    if not detailed:
        pg.section("Items", "needed from the drawing · installed on site · missing")
        rows = []
        for ln in tracked:
            t, tone = state(ln)
            rows.append([{"v": _item(ln["item"]), "bold": True}, ln["need"], ln["done"], max(ln["need"] - ln["done"], 0) or None,
                         pct(ln["done"], ln["need"]), {"v": t, "tone": tone}])
        kinds = ["text", "num", "num", "num", "pct", "pill"]
        pg.table(["Item", "Needed", "Installed", "Missing", "Progress", "Status"], rows, kinds, bar_cols=(4,))
        pg.total(["Total", need, done, need - done, pct(done, need), ""], kinds)
        return
    pg.section("Items", "type in “Received” what came from the store; “With contractor” works itself out")
    rows = []
    for ln in lines:
        t, tone = state(ln) if ln["tracked"] else ("—", None)
        rows.append([{"v": "Box" if ln["group"] == "box" else "Cable", "tone": "blue" if ln["group"] == "cable" else "grey"},
                     {"v": _item(ln["item"]), "bold": True}, ", ".join(sorted(ln["code"])), ln["need"],
                     ln["done"] if ln["tracked"] else None, ln["problem"] or None,
                     max(ln["need"] - ln["done"], 0) if ln["tracked"] else None, pct(ln["done"], ln["need"]) if ln["tracked"] else None,
                     {"v": t, "tone": tone}, None, None])
    kinds = ["pill", "text", "text", "num", "num", "num", "num", "pct", "pill", "num", "num"]
    hr, last = pg.table(["Group", "Item", "Product code", "Needed", "Installed", "Problems", "Missing", "Progress", "Status",
                         "Received", "With contractor"], rows, kinds, bar_cols=(7,))
    for r in range(hr + 1, last + 1):
        cell = ws.cell(row=r, column=pg.col(9))
        cell.fill = _fill("FFFBEB")
        ws.cell(row=r, column=pg.col(10), value=f'=IF({get_column_letter(pg.col(9))}{r}="","",{get_column_letter(pg.col(9))}{r}-{get_column_letter(pg.col(4))}{r})')
    pg.total(["", "Total", "", need, done, sum(ln["problem"] for ln in tracked) or None, need - done, pct(done, need), "", None, None], kinds)
    pg.section("Cable metres")
    pg.table(["", "Metres"], [["Design, all cables", round(m["design"])], ["Design, cables installed", round(m["design_done"])],
                              ["Actual, cables installed", round(m["actual"])], ["Difference", round(m["actual"] - m["design_done"])],
                              ["Still to lay (design)", round(m["design"] - m["design_done"])]],
             ["text", "m"], freeze=False, filter=False)


# --------------------------------------------------------------------------------------------- overview
def overview_sheet(ws, s: Site, kind, data=None):
    pg = Page(ws, [10, 12, 12, 11, 12, 12, 11, 12, 12, 11, 14])
    name = {"cores": "Cores", "cables": "Boxes & cables", "combined": "Cores & cables", "materials": "Materials"}[kind]
    pg.title(f"All X-Boxes  —  {name}", f"{s.title}   ·   {len(s.labels)} X-Boxes   ·   {s.today}")
    tot = {k: 0 for k in ("buildings", "cores_done", "need_cores", "cores", "boxes", "boxes_in", "cables_in", "design_m",
                          "design_m_done", "actual_m", "problems", "blocked")}
    rows_s = [(x, s.c.row(x)) for x in s.labels]
    for _x, r in rows_s:
        for k in tot:
            tot[k] += r[k]
    if kind == "materials":
        mrows = []
        for x in s.labels:
            tr = [ln for ln in data[x]["lines"].values() if ln["tracked"]]
            n, d = sum(ln["need"] for ln in tr), sum(ln["done"] for ln in tr)
            mrows.append((x, n, d, data[x]["m"]))
        N, Dn = sum(r[1] for r in mrows), sum(r[2] for r in mrows)
        pg.cards([("PROGRESS", f"{round(100 * pct(Dn, N))}%", f"{Dn:,} of {N:,} pieces", frac_tone(Dn, N)),
                  ("MISSING", f"{N - Dn:,}", "pieces to install", "amber" if N - Dn else "green"),
                  ("CABLE ACTUAL", f"{sum(r[3]['actual'] for r in mrows):,.0f} m", f"of {sum(r[3]['design'] for r in mrows):,.0f} m design", "blue")])
        pg.section("Per X-Box")
        kinds = ["text", "num", "num", "num", "pct", "pill", "m", "m"]
        pg.table(["X-Box", "Pieces needed", "Installed", "Missing", "Progress", "Status", "Cable design (m)", "Cable actual (m)"],
                 [[{"v": x, "bold": True}, n, d, n - d or None, pct(d, n),
                   {"v": "Complete" if d >= n else "In progress" if d else "Not started", "tone": frac_tone(d, n)},
                   round(mm["design"]), round(mm["actual"])] for x, n, d, mm in mrows], kinds, bar_cols=(4,))
        pg.total(["Total", N, Dn, N - Dn, pct(Dn, N), "", round(sum(r[3]["design"] for r in mrows)), round(sum(r[3]["actual"] for r in mrows))], kinds)
        return
    probs = tot["problems"] + tot["blocked"]
    pg.cards([
        ("CORES DONE", f"{tot['cores_done']:,} / {tot['need_cores']:,}", f"{tot['cores']:,} cores opened", frac_tone(tot["cores_done"], tot["need_cores"])),
        ("BOXES", f"{tot['boxes_in']:,} / {tot['boxes']:,}", f"{round(100 * pct(tot['boxes_in'], tot['boxes']))}% installed", frac_tone(tot["boxes_in"], tot["boxes"])),
        ("CABLES", f"{tot['cables_in']:,} / {tot['boxes']:,}", f"{tot['actual_m']:,} m actual", frac_tone(tot["cables_in"], tot["boxes"])),
        ("PROBLEMS", probs, "open", "red" if probs else "green"),
    ])
    pg.section("Per X-Box", "open the X sheet for the details")
    if kind == "cores":
        kinds = ["text", "num", "num", "num", "pct", "num", "num"]
        pg.table(["X-Box", "Buildings", "Cores done", "No cores", "Progress", "Cores opened", "Problems"],
                 [[{"v": x, "bold": True}, r["buildings"], r["cores_done"], r["no_cores"], pct(r["cores_done"], r["need_cores"]), r["cores"],
                   {"v": r["blocked"] or None, "tone": "red" if r["blocked"] else None}] for x, r in rows_s], kinds, bar_cols=(4,))
        pg.total(["Total", tot["buildings"], tot["cores_done"], sum(r["no_cores"] for _, r in rows_s), pct(tot["cores_done"], tot["need_cores"]),
                  tot["cores"], tot["blocked"] or None], kinds)
    elif kind == "cables":
        kinds = ["text", "num", "num", "pct", "num", "pct", "m", "m", "m", "num"]
        pg.table(["X-Box", "Boxes", "Boxes in", "Boxes %", "Cables in", "Cables %", "Design (m)", "Actual (m)", "Left (m)", "Problems"],
                 [[{"v": x, "bold": True}, r["boxes"], r["boxes_in"], pct(r["boxes_in"], r["boxes"]), r["cables_in"], pct(r["cables_in"], r["boxes"]),
                   r["design_m"], r["actual_m"], r["left_m"], {"v": r["problems"] or None, "tone": "red" if r["problems"] else None}]
                  for x, r in rows_s], kinds, bar_cols=(3, 5))
        pg.total(["Total", tot["boxes"], tot["boxes_in"], pct(tot["boxes_in"], tot["boxes"]), tot["cables_in"], pct(tot["cables_in"], tot["boxes"]),
                  tot["design_m"], tot["actual_m"], tot["design_m"] - tot["design_m_done"], tot["problems"] or None], kinds)
    else:
        kinds = ["text", "num", "pct", "num", "pct", "pct", "m", "m", "num", "pill"]
        pg.table(["X-Box", "Buildings", "Cores %", "Cores opened", "Boxes %", "Cables %", "Design (m)", "Actual (m)", "Problems", "Pretest"],
                 [[{"v": x, "bold": True}, r["buildings"], pct(r["cores_done"], r["need_cores"]), r["cores"], pct(r["boxes_in"], r["boxes"]),
                   pct(r["cables_in"], r["boxes"]), r["design_m"], r["actual_m"],
                   {"v": (r["problems"] + r["blocked"]) or None, "tone": "red" if r["problems"] + r["blocked"] else None},
                   {"v": PRETEST_EN.get(r["pretest"], "—"), "tone": {"ناجح": "green", "فيه ساقط": "red", "ناقص": "amber"}.get(r["pretest"], "grey")}]
                  for x, r in rows_s], kinds, bar_cols=(2, 4, 5))
        pg.total(["Total", tot["buildings"], pct(tot["cores_done"], tot["need_cores"]), tot["cores"], pct(tot["boxes_in"], tot["boxes"]),
                  pct(tot["cables_in"], tot["boxes"]), tot["design_m"], tot["actual_m"], probs or None, ""], kinds)


# --------------------------------------------------------------------------------------------- simple
# The simple sheets keep the look of the team's own X17_TE sheet: one plain table, blue header.
def _hub_rows(s: Site, x):
    """(hub, box, shade) in network order, every other hub shaded."""
    out, hub, k = [], None, -1
    for b in s.p.boxes.get(x, []):
        h = (re.match(r"(H\d+)", b["name"]) or [b["name"]])[0]
        if h != hub:
            hub, k = h, k + 1
        out.append((h, b, k % 2 == 1))
    return out


def _box_notes(b):
    return " · ".join(filter(None, ["البوكس فيه مشكلة" if b["status"] == "problem" else "",
                                    "الكابل فيه مشكلة" if b["cable"] == "problem" else "", b["note"]])) or None


def simple_cores(ws, s: Site, x):
    rows = []
    for k, b in enumerate(s.p.buildings.get(x, [])):
        notes = " · ".join(filter(None, [", ".join(s.c.issues(b["rmsid"])), b["note"]]))
        rows.append({"v": [b["rmsid"], b["name"] or None, b["floors"] or None, CORE_TEXT.get(b["status"], b["status"]),
                           b["cores"] if b["status"] in DONE else None, len(b["own"]) or None, notes or None],
                     "fill": {4: CORE_FILL.get(b["status"])} if CORE_FILL.get(b["status"]) else {}, "left": {7}, "bold": {1}})
    st = _stats(s, x)
    plain_sheet(ws, f"البيانات الخاصه ب {x}", ["building id", "Name", "no. of floors", "Status", "Cores", "Boxes", "Notes"],
                [15, 18, 12, 15, 10, 9, 36], rows, {3: "Total", 4: f"{st['cores_done']} / {st['need_cores']} done", 5: st["cores"]})


def simple_combined(ws, s: Site, x, ports):
    bld = {b["handle"]: b for b in s.p.buildings.get(x, [])}
    rows = []
    for h, b, shade in _hub_rows(s, x):
        owner = bld.get(b["building_handle"]) if b["block"] == "FAT_8P" else None
        act = _actual(b)
        fill = {}
        if act is not None and b["design"] is not None and act != b["design"]:
            fill[7] = "amber"
        if b["status"] == "problem" or b["cable"] == "problem":
            fill[10] = "red"
        if owner and CORE_FILL.get(owner["status"]):
            fill[8] = CORE_FILL[owner["status"]]
        rows.append({"v": [h, b["name"], b["building"], b["floor"], te_type(b["kind"], ports.get(b["key"])), b["design"], act,
                           CORE_TEXT.get(owner["status"]) if owner else None,
                           owner["cores"] if owner and owner["status"] in DONE else None, _box_notes(b)],
                     "shade": shade, "fill": fill, "left": {10}, "bold": {2} if b["name"] == h else set()})
    boxes = s.p.boxes.get(x, [])
    plain_sheet(ws, f"البيانات الخاصه ب {x}",
                ["HUB", "FAT Name", "building id", "Design no. of floors", "FAT Type AS dis", "design cables", "actual cables",
                 "building cores", "cores", "Notes"],
                [7, 12, 15, 12, 36, 12, 12, 14, 8, 34], rows,
                {5: "Total", 6: sum(b["design"] or 0 for b in boxes), 7: sum(_actual(b) or 0 for b in boxes)})


def simple_materials(ws, s: Site, x, data):
    rows = []
    for k, ln in enumerate(sorted((ln for ln in data["lines"].values() if ln["tracked"]), key=lambda ln: ln["order"])):
        left = max(ln["need"] - ln["done"], 0)
        word = {"كابل": "cable", "هاب": "hub", "كلوجر": "closure"}.get(_word(ln["item"]), "box")
        plural = (word + ("es" if word == "box" else "s")) if left > 1 else word
        status, tone = ("Complete", "green") if not left else (f"{left} {plural} missing", "amber") if ln["done"] else ("Not started", None)
        rows.append({"v": [_item(ln["item"]), ln["need"], ln["done"], left or None, status], "fill": {5: tone} if tone else {}, "left": {1}})
    tr = [ln for ln in data["lines"].values() if ln["tracked"]]
    need, done = sum(ln["need"] for ln in tr), sum(ln["done"] for ln in tr)
    plain_sheet(ws, f"البيانات الخاصه ب {x}", ["Item", "Required", "Installed", "Missing", "Status"], [44, 12, 12, 12, 22],
                rows, {1: "Total", 2: need, 3: done, 4: need - done})


def simple_summary(ws, s: Site, kind, data):
    if kind == "materials":
        rows = []
        for x in s.labels:
            tr = [ln for ln in data[x]["lines"].values() if ln["tracked"]]
            n, d = sum(ln["need"] for ln in tr), sum(ln["done"] for ln in tr)
            rows.append({"v": [x, n, d, n - d or None, f"{round(100 * pct(d, n))}%"], "bold": {1},
                         "fill": {5: "green" if d >= n else "amber" if d else None} if d else {}})
        plain_sheet(ws, "كل الـ X", ["X", "Required", "Installed", "Missing", "Done"], [10, 12, 12, 12, 10], rows)
        return
    rows, t = [], {k: 0 for k in ("buildings", "cores_done", "cores", "boxes", "boxes_in", "cables_in", "design_m", "actual_m")}
    probs_all = 0
    for x in s.labels:
        r = s.c.row(x)
        probs = r["problems"] + r["blocked"]
        probs_all += probs
        for k in t:
            t[k] += r[k]
        if kind == "cores":
            v = [x, r["buildings"], f"{r['cores_done']} / {r['need_cores']}", r["cores"], r["blocked"] or None]
        elif kind == "cables":
            v = [x, r["boxes"], r["boxes_in"], r["cables_in"], r["design_m"], r["actual_m"], r["problems"] or None]
        else:
            v = [x, r["buildings"], f"{r['cores_done']} / {r['need_cores']}", r["cores"], f"{r['boxes_in']} / {r['boxes']}",
                 f"{r['cables_in']} / {r['boxes']}", r["design_m"], r["actual_m"], probs or None]
        rows.append({"v": v, "bold": {1}, "fill": {len(v): "red"} if v[-1] else {}})
    if kind == "cores":
        plain_sheet(ws, "كل الـ X", ["X", "Buildings", "Cores done", "Cores", "Problems"], [10, 12, 14, 10, 11], rows,
                    {1: "Total", 2: t["buildings"], 4: t["cores"]})
    elif kind == "cables":
        plain_sheet(ws, "كل الـ X", ["X", "Boxes", "Boxes installed", "Cables installed", "design cables", "actual cables", "Problems"],
                    [10, 10, 14, 14, 13, 13, 11], rows, {1: "Total", 2: t["boxes"], 3: t["boxes_in"], 4: t["cables_in"],
                                                         5: t["design_m"], 6: t["actual_m"]})
    else:
        plain_sheet(ws, "كل الـ X", ["X", "Buildings", "Cores done", "Cores", "Boxes", "Cables", "design cables", "actual cables", "Problems"],
                    [10, 11, 13, 9, 12, 12, 13, 13, 11], rows, {1: "Total", 2: t["buildings"], 4: t["cores"],
                                                               7: t["design_m"], 8: t["actual_m"], 9: probs_all or None})


# --------------------------------------------------------------------------------------------- workbook
KINDS = ("cores", "cables", "combined", "materials")


def pro_workbook(drawing, kind, style="simple", cores=None, installs=None, pretest=None, xs=None, title="") -> bytes:
    if kind not in KINDS:
        raise ValueError(f"unknown sheet {kind}")
    s = Site(drawing, cores, installs, pretest, xs, title)
    data = collect(drawing, installs) if kind == "materials" else None
    labels = s.labels
    if kind == "materials":
        labels = [x for x in labels if x in data] or sorted((x for x in data if x.startswith("X")), key=_x_order)
    if xs and not [x for x in labels if x in xs]:
        raise ValueError("no such X-Box in this drawing")
    if not labels:
        raise ValueError("no X-Box in this drawing")
    detailed = style == "detailed"
    wb = Workbook()
    first = True
    ports = {f"{d.xbox}/{d.name}": d.attribs.get("PORTNUMS") for d in drawing.devices}
    if not detailed:   # the plain look of the team's sheet
        if len(labels) > 1:
            simple_summary(wb.active, s, kind, data)
            wb.active.title = "Summary"
            first = False
        for x in labels:
            ws = wb.active if first else wb.create_sheet()
            first = False
            ws.title = x[:31]
            if kind == "cables":
                write_x(ws, s.p, x, ports)
            elif kind == "cores":
                simple_cores(ws, s, x)
            elif kind == "combined":
                simple_combined(ws, s, x, ports)
            else:
                simple_materials(ws, s, x, data[x])
        out = BytesIO()
        wb.save(out)
        return out.getvalue()
    if len(labels) > 1:
        overview_sheet(wb.active, s, kind, data)
        wb.active.title = "Overview"
        first = False
    for x in labels:
        ws = wb.active if first else wb.create_sheet()
        first = False
        ws.title = x[:31]
        if kind == "cores":
            cores_sheet(ws, s, x, detailed)
        elif kind == "cables":
            cables_sheet(ws, s, x, detailed)
        elif kind == "combined":
            combined_sheet(ws, s, x, detailed)
        else:
            materials_sheet(ws, s, x, detailed, data[x])
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_pro_excel(path, kind, style="simple", cores=None, installs=None, pretest=None, xs=None, title="") -> bytes:
    from .report import load_fixed
    return pro_workbook(load_fixed(path), kind, style, cores, installs, pretest, xs, title)
