from dataclasses import replace

from .issues import Issue
from .models import Drawing


def fixable(issues: list[Issue]) -> list[Issue]:
    """Issues whose fix is safe to apply automatically."""
    return [i for i in issues if i.fix and i.data.get("confidence", "high") == "high"]


def apply_fixes(drawing: Drawing, issues: list[Issue]) -> tuple[Drawing, int]:
    """Return a NEW drawing with high-confidence fixes applied in memory."""
    patches: dict[str, dict] = {}
    for issue in fixable(issues):
        for handle in issue.handles:
            patches.setdefault(handle, {})[issue.fix["attrib"]] = issue.fix["value"]

    def patch(device):
        changes = patches.get(device.handle)
        return replace(device, attribs={**device.attribs, **changes}) if changes else device

    fixed = replace(drawing, devices=[patch(d) for d in drawing.devices])
    return fixed, len(patches)
