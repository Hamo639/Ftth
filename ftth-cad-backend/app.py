import json
import os
import tempfile
import zlib
from pathlib import Path
from urllib.parse import quote

import ezdxf
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from engine.bom import build_bom_excel
from engine.offline_html import build_offline_html
from engine.pretest import build_pretest_excel
from engine.materials_tracker import build_tracker_excel
from engine.progress_workbook import build_progress_excel
from engine.contractor_workbook import build_contractor_excel
from engine.materials_workbook import build_materials_excel
from engine.simple_workbook import build_simple_materials
from engine.te_sheet import build_te_excel
from engine.pro_sheets import KINDS, build_pro_excel
from engine.field_import import NotFieldExcel, read_field_excel
from engine.cores_workbook import build_cores_excel
from engine.excel_export import build_excel
from engine.report import build_report
from engine.simple_dxf import build_simple_dxf

MAX_BYTES = 300 * 1024 * 1024  # 300 MB of DXF (the site sends it gzipped, ~10x smaller)
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# Which websites may call this engine. Local dev by default; add the Vercel address with
#   ALLOWED_ORIGINS=https://your-app.vercel.app   (comma-separated for more than one)
# Preview deployments (https://<anything>.vercel.app) are allowed with ALLOW_VERCEL_PREVIEWS=1.
ALLOWED_ORIGINS = ["http://localhost:3000"] + [
    o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()
]
VERCEL_PREVIEWS = r"https://[a-z0-9-]+\.vercel\.app" if os.environ.get("ALLOW_VERCEL_PREVIEWS") == "1" else None

app = FastAPI(title="FTTH CAD Engine")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=VERCEL_PREVIEWS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


def read_upload(file: UploadFile) -> bytes:
    if not file.filename or not file.filename.lower().endswith(".dxf"):
        raise HTTPException(status_code=400, detail="Only .dxf files are accepted")
    content = file.file.read(MAX_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="File is empty")
    if content[:2] == b"\x1f\x8b":  # gzipped by the website before upload
        content = _gunzip(content)
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File is too large (over 300 MB)")
    return content


def _gunzip(data: bytes) -> bytes:
    """Unzip with a size cap, so a tiny bomb cannot fill the memory."""
    try:
        z = zlib.decompressobj(16 + zlib.MAX_WBITS)
        out = z.decompress(data, MAX_BYTES + 1)
    except zlib.error:
        raise HTTPException(status_code=400, detail="The compressed file is damaged")
    if len(out) > MAX_BYTES or z.unconsumed_tail:
        raise HTTPException(status_code=413, detail="File is too large (over 300 MB)")
    return out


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


def _parse_installs(installs: str | None) -> dict:
    try:
        value = json.loads(installs) if installs else {}
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="installs must be JSON")
    if not isinstance(value, dict):
        raise HTTPException(status_code=400, detail="installs must be an object keyed by box (X34/H2L1B3)")
    return value


@app.post("/export-progress")
def export_progress(file: UploadFile = File(...), cores: str = Form("{}"), installs: str = Form("{}")):
    """Site progress: cores + boxes & cables installed, per X-Box, per building and per box."""
    typed, done = _parse_cores(cores) or {}, _parse_installs(installs)
    data = run_on_dxf(read_upload(file), lambda path: build_progress_excel(
        path, typed, done, title=Path(file.filename).stem))
    name = f"{Path(file.filename).stem}_site_progress.xlsx"
    return Response(
        content=data,
        media_type=XLSX_MIME,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


@app.post("/export-sheet")
def export_sheet(file: UploadFile = File(...), kind: str = Form("combined"), style: str = Form("simple"),
                 xbox: str = Form(""), cores: str = Form("{}"), installs: str = Form("{}"), pretest: str = Form("{}")):
    """The site sheets: cores | cables | combined | materials, simple or detailed, one X or all."""
    if kind not in KINDS:
        raise HTTPException(status_code=400, detail=f"kind must be one of {', '.join(KINDS)}")
    style = "detailed" if style == "detailed" else "simple"
    typed, done, readings = _parse_cores(cores) or {}, _parse_installs(installs), _parse_pretest(pretest)
    xs = [x.strip() for x in xbox.split(",") if x.strip()]

    def build(path):
        try:
            return build_pro_excel(path, kind, style, typed, done, readings, xs, title=Path(file.filename).stem)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"{xbox or 'X'}: {e}") from e

    data = run_on_dxf(read_upload(file), build)
    label = {"cores": "Cores", "cables": "Cables", "combined": "Cores_Cables", "materials": "Materials"}[kind]
    name = f"{Path(file.filename).stem}_{'_'.join(xs) or 'All_X'}_{label}_{style.title()}.xlsx"
    return Response(content=data, media_type=XLSX_MIME,
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})


@app.post("/export-materials")
def export_materials(file: UploadFile = File(...), installs: str = Form("{}"), xbox: str = Form(""),
                     style: str = Form("detailed")):
    """Materials per X-Box: required from the drawing, installed from the site ticks, missing."""
    done = _parse_installs(installs)
    xs = [x.strip() for x in xbox.split(",") if x.strip()]

    def build(path):
        try:
            make = build_simple_materials if style == "simple" else build_materials_excel
            return make(path, done, xs, title=Path(file.filename).stem)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"{xbox} is not in this drawing") from e

    data = run_on_dxf(read_upload(file), build)
    name = f"{Path(file.filename).stem}_{'_'.join(xs) or 'all_X'}_materials{'_simple' if style == 'simple' else ''}.xlsx"
    return Response(content=data, media_type=XLSX_MIME,
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})


@app.post("/export-report")
@app.post("/export-contractor")
def export_contractor(file: UploadFile = File(...), cores: str = Form("{}"), installs: str = Form("{}"),
                      pretest: str = Form("{}"), xbox: str = Form(""), style: str = Form("detailed")):
    """Contractor sheet for one X-Box (or all): cores opened, boxes and cables installed with actual
    vs drawing length, problems and pretest."""
    typed, done, readings = _parse_cores(cores) or {}, _parse_installs(installs), _parse_pretest(pretest)
    xs = [x.strip() for x in xbox.split(",") if x.strip()]

    def build(path):
        try:
            if style == "simple":   # the team's X sheet: a row per box, design vs actual cable
                return build_te_excel(path, done, xs)
            return build_contractor_excel(path, typed, done, readings, xs, title=Path(file.filename).stem)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"{xbox} is not in this drawing") from e

    data = run_on_dxf(read_upload(file), build)
    name = f"{Path(file.filename).stem}_{'_'.join(xs) or 'all_X'}_report{'_simple' if style == 'simple' else ''}.xlsx"
    return Response(
        content=data,
        media_type=XLSX_MIME,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )


@app.post("/import-field")
def import_field(file: UploadFile = File(...)):
    """Read the Excel exported from the offline copy / phone app (its hidden _sync sheet)."""
    content = file.file.read(20 * 1024 * 1024 + 1)
    if content[:2] == b"\x1f\x8b":
        content = _gunzip(content)
    if not content or len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Empty or too large (over 20 MB)")
    try:
        return read_field_excel(content)
    except NotFieldExcel as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/export-tracker")
def export_tracker(file: UploadFile = File(...)):
    """Materials tracker: one sheet per X-Box, required vs installed, % done, what is missing."""
    data = run_on_dxf(read_upload(file), lambda path: build_tracker_excel(path, title=Path(file.filename).stem))
    name = f"{Path(file.filename).stem}_materials_tracker.xlsx"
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
def export_offline(file: UploadFile = File(...), cores: str = Form("{}"), pretest: str = Form("{}"),
                   installs: str = Form("{}"), app_url: str = Form("")):
    """One HTML file with the map and field tools, for a phone with no internet."""
    typed = _parse_cores(cores)
    readings = _parse_pretest(pretest)
    done = _parse_installs(installs)
    html = run_on_dxf(read_upload(file), lambda path: build_offline_html(
        path, title=file.filename, cores=typed, pretest=readings, installs=done, app_url=app_url[:300]))
    name = f"{Path(file.filename).stem}_offline.html"
    return Response(
        content=html.encode("utf-8"),
        media_type="text/html; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )
