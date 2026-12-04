import json
import os
import tempfile
from pathlib import Path
from urllib.parse import quote

import ezdxf
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from engine.bom import build_bom_excel
from engine.offline_html import build_offline_html
from engine.pretest import build_pretest_excel
from engine.cores_workbook import build_cores_excel
from engine.excel_export import build_excel
from engine.report import build_report
from engine.simple_dxf import build_simple_dxf

MAX_BYTES = 50 * 1024 * 1024  # 50 MB
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

app = FastAPI(title="FTTH CAD Engine")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


def read_upload(file: UploadFile) -> bytes:
    if not file.filename or not file.filename.lower().endswith(".dxf"):
        raise HTTPException(status_code=400, detail="Only .dxf files are accepted")
    content = file.file.read()
    if not content:
        raise HTTPException(status_code=400, detail="File is empty")
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File is too large")
    return content


def run_on_dxf(content: bytes, func):
    """Write the upload to a temp file, run func(path), always delete the file."""
    with tempfile.NamedTemporaryFile(suffix=".dxf", delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name
    try:
        return func(tmp_path)
    except ezdxf.DXFStructureError:
        raise HTTPException(status_code=422, detail="Invalid or corrupted DXF file")
    except OSError:
        raise HTTPException(status_code=422, detail="File is not a valid DXF file")
    finally:
        os.remove(tmp_path)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyze")
def analyze(file: UploadFile = File(...)):
    report = run_on_dxf(read_upload(file), build_report)
    report["source"] = file.filename
    return report


def _parse_cores(cores: str | None) -> dict | None:
    try:
        cores_input = json.loads(cores) if cores else None
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="cores must be JSON")
    if cores_input is not None and not isinstance(cores_input, dict):
        raise HTTPException(status_code=400, detail="cores must be an object keyed by building id")
    return cores_input


@app.post("/export")
def export(file: UploadFile = File(...), cores: str | None = Form(None)):
    try:
        cores_input = json.loads(cores) if cores else None
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="cores must be JSON")
    if cores_input is not None and not isinstance(cores_input, dict):
        raise HTTPException(status_code=400, detail="cores must be an object keyed by building id")
    data = run_on_dxf(read_upload(file),
                      lambda path: build_excel(path, source_name=file.filename, cores_input=cores_input))
    name = f"{Path(file.filename).stem}_field.xlsx"
    return Response(
        content=data,
        media_type=XLSX_MIME,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


@app.post("/export-cores")
def export_cores(file: UploadFile = File(...), cores: str | None = Form(None)):
    try:
        cores_input = json.loads(cores) if cores else None
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="cores must be JSON")
    if cores_input is not None and not isinstance(cores_input, dict):
        raise HTTPException(status_code=400, detail="cores must be an object keyed by building id")
    data = run_on_dxf(read_upload(file), lambda path: build_cores_excel(path, cores_input))
    name = f"{Path(file.filename).stem}_cores.xlsx"
    return Response(
        content=data,
        media_type=XLSX_MIME,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


@app.post("/export-dxf")
def export_dxf(file: UploadFile = File(...)):
    """Simplified coloured drawing: X-Box areas and buildings with their ids and floors."""
    data = run_on_dxf(read_upload(file), build_simple_dxf)
    name = f"{Path(file.filename).stem}_simple.dxf"
    return Response(
        content=data,
        media_type="application/dxf",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


@app.post("/export-bom")
def export_bom(file: UploadFile = File(...)):
    """Materials (BOM) from the drawing: boxes by type and cable metres, per X-Box."""
    data = run_on_dxf(read_upload(file), lambda path: build_bom_excel(path, title=file.filename))
    name = f"{Path(file.filename).stem}_materials.xlsx"
    return Response(
        content=data,
        media_type=XLSX_MIME,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


def _parse_pretest(pretest: str | None) -> dict:
    try:
        value = json.loads(pretest) if pretest else {}
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="pretest must be JSON")
    if not isinstance(value, dict):
        raise HTTPException(status_code=400, detail="pretest must be an object keyed by X-Box")
    return value


@app.post("/export-pretest")
def export_pretest(file: UploadFile = File(...), pretest: str = Form("{}")):
    """Pretest workbook: summary per X-Box + every fiber with its hub, links, reading and result."""
    readings = _parse_pretest(pretest)
    data = run_on_dxf(read_upload(file), lambda path: build_pretest_excel(path, readings, title=file.filename))
    name = f"{Path(file.filename).stem}_pretest.xlsx"
    return Response(
        content=data,
        media_type=XLSX_MIME,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


@app.post("/export-offline")
def export_offline(file: UploadFile = File(...), cores: str = Form("{}"), pretest: str = Form("{}")):
    """One HTML file with the map and field tools, for a phone with no internet."""
    typed = _parse_cores(cores)
    readings = _parse_pretest(pretest)
    html = run_on_dxf(read_upload(file), lambda path: build_offline_html(
        path, title=file.filename, cores=typed, pretest=readings))
    name = f"{Path(file.filename).stem}_offline.html"
    return Response(
        content=html.encode("utf-8"),
        media_type="text/html; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )
