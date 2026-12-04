from pathlib import Path

import pytest

from engine.loader import load
from engine.report import build_report

SAMPLE = Path(__file__).parent.parent / "samples" / "alasafra.dxf"


@pytest.fixture(scope="session")
def sample_path() -> str:
    if not SAMPLE.exists():
        pytest.skip(f"sample file not found: {SAMPLE}")
    return str(SAMPLE)


@pytest.fixture(scope="session")
def drawing(sample_path):
    return load(sample_path)


@pytest.fixture(scope="session")
def report(sample_path):
    return build_report(sample_path)
