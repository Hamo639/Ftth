import re
from dataclasses import dataclass, field

from .models import Device, Drawing

XBOX_RE = re.compile(r"^X(\d+)$")
HUB_RE = re.compile(r"^H(\d+)$")
LEG_ITEM_RE = re.compile(r"^H(\d+)L(\d+)(?:(B)(\d+)|(C)(\d*))$")  # LLD names its closure "H3L1C" (no number)


@dataclass
class Leg:
    boxes: dict[int, list[Device]] = field(default_factory=dict)     # B1, B2, ...
    closures: dict[int, list[Device]] = field(default_factory=dict)  # C1, C2, ...


@dataclass
class Hub:
    devices: list[Device] = field(default_factory=list)
    legs: dict[int, Leg] = field(default_factory=dict)


@dataclass
class XBox:
    devices: list[Device] = field(default_factory=list)
    hubs: dict[int, Hub] = field(default_factory=dict)


def build_tree(drawing: Drawing) -> tuple[dict[str, XBox], list[Device]]:
    tree: dict[str, XBox] = {}
    unparsed: list[Device] = []

    for d in drawing.devices:
        xbox = tree.setdefault(d.xbox, XBox())
        name = d.name or ""

        if XBOX_RE.match(name):
            xbox.devices.append(d)
        elif m := HUB_RE.match(name):
            xbox.hubs.setdefault(int(m[1]), Hub()).devices.append(d)
        elif m := LEG_ITEM_RE.match(name):
            hub_no, leg_no = int(m[1]), int(m[2])
            kind, n = ("B", int(m[4])) if m[3] else ("C", int(m[6] or 1))
            leg = xbox.hubs.setdefault(hub_no, Hub()).legs.setdefault(leg_no, Leg())
            target = leg.boxes if kind == "B" else leg.closures
            target.setdefault(n, []).append(d)
        else:
            unparsed.append(d)

    return tree, unparsed
