from dataclasses import asdict, dataclass, field


@dataclass
class Issue:
    rule: str
    severity: str  # "error" | "warning" | "info"
    message: str
    handles: list[str]
    data: dict = field(default_factory=dict)
    fix: dict | None = None

    def to_dict(self) -> dict:
        return asdict(self)
