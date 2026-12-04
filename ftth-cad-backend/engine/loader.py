import re

import ezdxf

from .cables import other_symbol, read_cables
from .models import Boundary, Building, Device, Drawing

NOT_MATERIAL_BLOCKS = {"EMPTY", "MDU"}  # empty plots and buildings: never counted as materials

NETWORK_BLOCKS = {"X_BOX_8P", "HUB_BOX_4P", "Branch_box", "FAT_8P"}
BUILDING_BLOCK = "MDU"
BOUNDARY_LAYER = "DU boundary"
FOOTPRINT_LAYER = "basemap"
UNICODE_ESC = re.compile(r"\\U\+([0-9A-Fa-f]{4})")


def decode(text: str) -> str:
    return UNICODE_ESC.sub(lambda m: chr(int(m.group(1), 16)), text)


def normalize_tag(tag: str) -> str:
    return tag.strip().rstrip(".")


def read_attribs(insert) -> dict:
    return {
        normalize_tag(a.dxf.tag): decode(a.dxf.text.strip())
        for a in insert.attribs
    }


def read_xdata(entity) -> dict:
    if not entity.xdata:
        return {}
    result = {}
    for appid in entity.xdata.data:
        values = [decode(str(tag.value)) for tag in entity.get_xdata(appid)]
        result[appid] = values[0] if len(values) == 1 else values
    return result


def load(path: str) -> Drawing:
    doc = ezdxf.readfile(path)
    msp = doc.modelspace()

    block_names = {e.dxf.name for e in msp.query("INSERT")}
    if BUILDING_BLOCK not in block_names or not (block_names & NETWORK_BLOCKS):
        from .generic_loader import load_generic
        return load_generic(doc)
    devices, buildings, others = [], [], []

    for e in msp.query("INSERT"):
        p = e.dxf.insert
        common = dict(handle=e.dxf.handle, layer=e.dxf.layer, x=p.x, y=p.y,
                      attribs=read_attribs(e))
        if e.dxf.name in NETWORK_BLOCKS:
            devices.append(Device(block=e.dxf.name, **common))
        elif e.dxf.name == BUILDING_BLOCK:
            buildings.append(Building(xdata=read_xdata(e), **common))
        elif e.dxf.name.upper() not in NOT_MATERIAL_BLOCKS:
            others.append(other_symbol(e, decode))

    boundaries = [
        Boundary(handle=e.dxf.handle, layer=e.dxf.layer,
                 points=[(x, y) for x, y in e.get_points("xy")])
        for e in msp.query(f'LWPOLYLINE[layer=="{BOUNDARY_LAYER}"]')
    ]

    footprints = [
        [(x, y) for x, y in e.get_points("xy")]
        for e in msp.query(f'LWPOLYLINE[layer=="{FOOTPRINT_LAYER}"]')
    ]

    layers: list[str] = []
    cables = read_cables(msp, decode, layers=layers)
    return Drawing(devices=devices, buildings=buildings, boundaries=boundaries,
                   footprints=footprints, cables=cables, cable_layers=layers,
                   meta={"other_symbols": others, "only_in_copies": []})
