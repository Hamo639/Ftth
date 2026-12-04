from dataclasses import dataclass, field


@dataclass
class Device:
    handle: str
    block: str
    layer: str
    x: float
    y: float
    attribs: dict = field(default_factory=dict)

    @property
    def xbox(self) -> str | None:
        return self.attribs.get("XBOXNAME")

    @property
    def name(self) -> str | None:
        return self.attribs.get("NAME")

    @property
    def key(self) -> tuple:
        return (self.xbox, self.name)


@dataclass
class Building:
    handle: str
    layer: str
    x: float
    y: float
    attribs: dict = field(default_factory=dict)
    xdata: dict = field(default_factory=dict)


@dataclass
class Boundary:
    handle: str
    layer: str
    points: list[tuple[float, float]]


@dataclass
class Drawing:
    devices: list[Device]
    buildings: list[Building]
    boundaries: list[Boundary]
    footprints: list[list[tuple[float, float]]] = field(default_factory=list)
    cables: list[tuple[str, list[tuple[float, float]]]] = field(default_factory=list)  # (kind, points)
    profile: str = "asafra"   # which loader understood the drawing
    meta: dict = field(default_factory=dict)
    cable_layers: list[str] = field(default_factory=list)  # layer of each cable, same order as cables
