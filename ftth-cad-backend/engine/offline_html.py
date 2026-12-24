"""One self-contained HTML file per drawing, for a phone with no internet and no server.

Map (X-Box or status colours), search, building and box details, status / cores / notes,
box faults that blink, GPS distance and direction, CSV export, X-Box pretest with an Excel file,
box & cable installation (colours the boxes) with a site-progress Excel file. What is typed is kept in the
phone browser (localStorage) under the drawing's own key, so two drawings never mix.
"""

import colorsys
import hashlib
import json
import re
from pathlib import Path

from .report import load_fixed
from .map_data import build_map
from .pretest import summarize, xbox_plans

BLOCK_CODE = {"X_BOX_8P": "X", "HUB_BOX_4P": "H", "Branch_box": "C", "FAT_8P": "F"}


def _x_order(label: str):
    m = re.fullmatch(r"X(\d+)", label)
    return (0, int(m[1]), "") if m else (1, 0, label)


def _colors(labels) -> dict[str, str]:
    """Same colours as the website: golden-angle hues in X-Box number order."""
    out = {}
    for i, label in enumerate(sorted({l for l in labels if l.startswith("X")}, key=_x_order)):
        r, g, b = colorsys.hls_to_rgb(((i * 137.508) % 360) / 360, 0.45, 0.72)
        out[label] = f"#{round(r * 255):02x}{round(g * 255):02x}{round(b * 255):02x}"
    return out


def offline_data(drawing, title: str) -> dict:
    """The map in a compact form: coordinates in decimetres from the drawing's corner."""
    m = build_map(drawing)
    ox, oy = float(m["bounds"]["min_x"]), float(m["bounds"]["min_y"])

    def p(x, y):
        return [round((float(x) - ox) * 10), round((float(y) - oy) * 10)]

    def poly(points):
        return [c for x, y in points for c in p(x, y)]

    owners = m.get("outline_owner") or []
    labels = [z["label"] for z in m["zones"]] + [b["xbox"] for b in m["buildings"]]
    return {
        "title": title,
        "origin": [ox, oy],
        "size": [round((float(m["bounds"]["max_x"]) - ox) * 10), round((float(m["bounds"]["max_y"]) - oy) * 10)],
        "zone": m["crs"]["zone"] if m.get("crs") else 36,
        "north": m["crs"].get("north", True) if m.get("crs") else True,
        "colors": _colors(labels),
        "zones": [[z["label"], poly(z["points"])] for z in m["zones"] if z["label"].startswith("X")],
        "outlines": [[owners[i] if i < len(owners) else "", poly(pts)] for i, pts in enumerate(m["obstacles"])],
        "footprints": [poly(pts) for pts in m["footprints"]] if not owners else [],
        "buildings": [[b["handle"], b["rmsid"], b["xbox"], *p(b["x"], b["y"]), b["floors"], b["pon_users"],
                       b["name"] or b["address"]] for b in m["buildings"]],
        "devices": [[d["handle"], BLOCK_CODE.get(d["block"], "?"), d["name"], d["xbox"], *p(d["x"], d["y"]),
                     d["floor"], d["ports"], d["building"] or "", d["cable_length"], d.get("kind", "")]
                    for d in m["devices"]],
    }


def build_offline_html(path: str, title: str = "", cores: dict | None = None, pretest: dict | None = None,
                       installs: dict | None = None, app_url: str = "", sync: dict | None = None) -> str:
    drawing = load_fixed(path)
    title = title or Path(path).name
    data = offline_data(drawing, title)
    data["key"] = hashlib.sha1(json.dumps(data["buildings"][:50]).encode()).hexdigest()[:12]
    data["seed"] = {k: v for k, v in (cores or {}).items() if isinstance(v, dict)}  # what the website had
    data["pretest"] = {p["xbox"]: p["hubs"] for p in xbox_plans(drawing)}       # hubs drawn per X-Box
    data["pretest_seed"] = {x: {str(f): p for f, p in summarize({"required": []}, r)["readings"].items()}
                            for x, r in (pretest or {}).items() if isinstance(r, dict)}
    data["install_seed"] = {k: v for k, v in (installs or {}).items() if isinstance(v, dict)}  # boxes & cables
    if app_url.startswith("https://"):
        data["app_url"] = app_url  # the installable phone app on the website
    # the phone app syncs with the website: its Supabase project (public URL + publishable key only)
    # and the id of this drawing there. Never a secret key.
    if sync and str(sync.get("url", "")).startswith("https://") and sync.get("key"):
        key = str(sync["key"])
        if "service_role" not in key and not key.startswith("sb_secret"):
            data["sync"] = {"url": str(sync["url"])[:200], "key": key[:400]}
    if sync and re.fullmatch(r"[0-9a-f-]{36}", str(sync.get("drawing_id", ""))):
        data["drawing_id"] = sync["drawing_id"]
    payload = json.dumps(data, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/")
    template = (Path(__file__).parent / "offline_template.html").read_text(encoding="utf-8")
    return template.replace("__TITLE__", title.replace("<", "")).replace("__DATA__", payload)
