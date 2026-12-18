from io import BytesIO

import openpyxl
import pytest

from engine.excel_export import FAT_HEADERS, build_excel

XBOX_SHEETS = [f"X{i}" for i in range(1, 25)]


@pytest.fixture(scope="session")
def workbook(sample_path):
    data = build_excel(sample_path, source_name="alasafra.dxf")
    return openpyxl.load_workbook(BytesIO(data))


def test_sheet_order(workbook):
    assert workbook.sheetnames == ["Cores", "Summary", "Building Cables", "Building Boxes", "Buildings", *XBOX_SHEETS, "Issues", "README"]


def test_headers_match_template(workbook):
    row = [c.value for c in workbook["X8"][1]]
    assert row[: len(FAT_HEADERS)] == FAT_HEADERS
    assert all(v is None for v in row[len(FAT_HEADERS):])  # the rest is purple fill only


def test_every_device_exported_once(workbook):
    rows = [workbook[s].cell(r, 2).value
            for s in XBOX_SHEETS for r in range(3, workbook[s].max_row + 1)]
    assert len(rows) == 2220 + 158 + 158  # FATs + hubs + closures (X-Boxes are not listed)


def test_buildings_sheet_has_every_building(workbook):
    assert workbook["Buildings"].max_row - 1 == 1001


def test_issues_sheet_matches_report(workbook, report):
    assert workbook["Issues"].max_row - 1 == report["summary"]["issues"]


def test_building_boxes_covers_every_box_and_building(workbook):
    ws = workbook["Building Boxes"]
    rows = list(ws.iter_rows(min_row=2, values_only=True))
    box_rows = [r for r in rows if not str(r[13]).startswith("NO box")]
    assert len(box_rows) == 2220
    buildings = {r[6] for r in rows if r[6]}
    all_buildings = {r[1] for r in workbook["Buildings"].iter_rows(min_row=2, values_only=True)}
    assert buildings == all_buildings


def test_cores_sheet_lists_every_fat_once(workbook):
    rows = list(workbook["Cores"].iter_rows(min_row=2, values_only=True))
    assert len(rows) == 2220
    assert len({(r[0], r[11]) for r in rows}) >= 2218  # X-Box + box name (2 known duplicate names)
