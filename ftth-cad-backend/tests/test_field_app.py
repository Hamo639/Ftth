import json

from engine.field_app import build_field_app, split_template, HERE


def test_field_app_files(tmp_path):
    version = build_field_app(tmp_path)
    names = {p.name for p in tmp_path.iterdir()}
    assert {"index.html", "app.js", "sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png"} <= names
    page = (tmp_path / "index.html").read_text(encoding="utf-8")
    js = (tmp_path / "app.js").read_text(encoding="utf-8")
    sw = (tmp_path / "sw.js").read_text(encoding="utf-8")
    assert 'rel="manifest"' in page and version in page and version in sw
    assert "ftth-data" not in js and "const D = window.FTTH;" in js
    assert "__DATA__" not in page and "__TITLE__" not in page
    m = json.loads((tmp_path / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert m["scope"] == "/field/" and m["display"] == "standalone" and m["share_target"]["action"] == "/field/share"
    # the same version for the same template
    assert build_field_app(tmp_path) == version


def test_template_splits():
    page, js = split_template((HERE / "offline_template.html").read_text(encoding="utf-8"))
    assert "__BOOT__" in page and "<canvas" in page and "function drawNow" in js and "mergeState" in js
