from collections import Counter

from .bom import build_bom
from .data_check import build_check
from .fixes import apply_fixes, fixable
from .loader import load
from .map_data import build_map
from .rules import RULES

MAX_FIX_ROUNDS = 5


def run_rules(drawing) -> list:
    return [issue for rule in RULES for issue in rule(drawing)]


def summarize(issues) -> dict:
    return {
        "issues": len(issues),
        "by_severity": dict(Counter(i.severity for i in issues)),
        "by_rule": dict(Counter(i.rule for i in issues)),
    }


def project_fixes(drawing, issues):
    """Apply safe fixes round by round until nothing changes.

    Returns (fixed_drawing, remaining_issues, patches_per_round, applied_fixes).
    """
    current, rounds, applied = drawing, [], []
    for round_no in range(1, MAX_FIX_ROUNDS + 1):
        candidates = fixable(issues)
        current, patched = apply_fixes(current, issues)
        if patched == 0:
            break
        rounds.append(patched)
        applied += [
            {"round": round_no, "rule": i.rule, "handles": i.handles,
             "fix": i.fix, "message": i.message}
            for i in candidates
        ]
        issues = run_rules(current)
    return current, issues, rounds, applied


def load_fixed(path: str):
    """The drawing with the safe automatic fixes applied (wrong X-Box names corrected, ...).

    Everything the field team uses (map, materials, sheets, simple drawing) is built from this,
    so a box with the wrong X-Box written on it is counted where it really belongs.
    """
    drawing = load(path)
    fixed, *_ = project_fixes(drawing, run_rules(drawing))
    return fixed


def build_report(path: str) -> dict:
    drawing = load(path)
    issues = run_rules(drawing)
    fixed, remaining, rounds, applied = project_fixes(drawing, issues)
    return {
        "source": path,
        "summary": {
            "devices": len(drawing.devices),
            "buildings": len(drawing.buildings),
            **summarize(issues),
        },
        "issues": [i.to_dict() for i in issues],
        "after_fixes": {
            "rounds": rounds,
            "fixes": applied,
            **summarize(remaining),
        },
        "map": build_map(fixed),
        "bom": build_bom(drawing),  # as written in the drawing
        "check": build_check(drawing),
    }
