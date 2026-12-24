from tests.test_generic_loader import generic_dxf  # noqa: F401  (pytest fixture)
from fastapi.testclient import TestClient

from app import app

client = TestClient(app)


def post_file(name: str, content: bytes, path: str = "/analyze"):
    return client.post(path, files={"file": (name, content, "application/octet-stream")})


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_rejects_non_dxf_extension():
    assert post_file("note.txt", b"hello").status_code == 400


def test_rejects_empty_file():
    assert post_file("empty.dxf", b"").status_code == 400


def test_rejects_corrupted_dxf():
    assert post_file("fake.dxf", b"hello").status_code == 422


def test_export_rejects_corrupted_dxf():
    assert post_file("fake.dxf", b"hello", path="/export").status_code == 422


def test_analyze_real_file(sample_path, report):
    with open(sample_path, "rb") as f:
        r = client.post("/analyze", files={"file": ("alasafra.dxf", f, "application/octet-stream")})
    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "alasafra.dxf"
    assert body["summary"] == report["summary"]
    assert body["after_fixes"]["issues"] == report["after_fixes"]["issues"]


def test_export_real_file(sample_path):
    with open(sample_path, "rb") as f:
        r = client.post("/export", files={"file": ("alasafra.dxf", f, "application/octet-stream")})
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert "alasafra_field.xlsx" in r.headers["content-disposition"]
    assert r.content[:2] == b"PK"  # every .xlsx is a zip file


def test_offline_html_is_one_self_contained_file(generic_dxf):
    from engine.offline_html import build_offline_html

    html = build_offline_html(str(generic_dxf), cores={"A-H_B0001": {"status": "done", "cores": 4}})
    assert html.startswith("<!DOCTYPE html>")
    assert "__DATA__" not in html and "__TITLE__" not in html
    # works with no internet: nothing is loaded from the web (the xlsx namespaces and the
    # WhatsApp share link are plain text, not downloads)
    import re
    assert not re.search(r'(src|href)="https?://', html) and "@import" not in html
    # the only network calls are the optional auto-sync to the user's own Supabase (cfg.url)
    calls = re.findall(r"fetch\(([^,)]*)", html)
    assert calls and all("cfg.url" in c or c.strip() in ("url", "u") for c in calls), calls
    assert '"A-H_B0001"' in html and '"seed":{"A-H_B0001"' in html
