"""FastAPI server: takes NetCDF uploads, returns 3D ocean layers and full-detail profiles."""
import math
import shutil
import tempfile
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Lock

from fastapi import FastAPI, File, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import history
from ocean_data import OceanData

# The latest upload stays on disk while the server runs, so that points can be read in full detail.
STORE = Path(tempfile.gettempdir()) / "pelagios-uploads"

_current: dict = {"id": None, "data": None, "dir": None}
_swap = Lock()


def _replace_current(new_id=None, data=None, folder=None):
    with _swap:
        old = dict(_current)
        _current.update(id=new_id, data=data, dir=folder)
    if old["data"]:
        old["data"].close()    # Windows cannot delete files that are still open
    if old["dir"]:
        shutil.rmtree(old["dir"], ignore_errors=True)


@asynccontextmanager
async def lifespan(_app):
    shutil.rmtree(STORE, ignore_errors=True)    # left over from a run that did not end cleanly
    yield
    _replace_current()


app = FastAPI(title="PELAGIOS Ocean API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],    # other sites must not read the history
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"status": "ok"}


# Plain `def` endpoints run in worker threads, so a large file does not block the server.
@app.post("/api/upload")
def upload_and_build(
    temperature: UploadFile = File(...),
    salinity: UploadFile = File(...),
    currents: UploadFile = File(...),
):
    data_id = uuid.uuid4().hex
    folder = STORE / data_id
    folder.mkdir(parents=True)
    data = None
    try:
        files = []
        for slot, upload in (("temperature", temperature), ("salinity", salinity), ("currents", currents)):
            path = folder / f"{slot}.nc"
            with path.open("wb") as f:
                shutil.copyfileobj(upload.file, f, 1024 * 1024)
            files.append((slot, upload.filename or path.name, path))
        data = OceanData(files)
        result = {"id": data_id, **data.overview()}
    except Exception as exc:
        if data:
            data.close()
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(status_code=400, detail=f"Failed to process NetCDF files: {exc}") from exc
    _replace_current(data_id, data, folder)
    return result


GONE = "The server no longer has this file. Please upload it again."


def _read(data_id: str, read):
    """Run read(data) on the current upload, and turn its problems into HTTP errors."""
    with _swap:
        data = _current["data"] if _current["id"] == data_id else None
    if data is None:
        raise HTTPException(status_code=410, detail=GONE)
    try:
        return read(data)
    except KeyError as exc:    # replaced by a newer upload in the meantime
        raise HTTPException(status_code=410, detail=GONE) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/data/{data_id}/point")
def point(data_id: str, lat: float, lon: float):
    """Values at every depth for the grid cell nearest to a position."""
    if not (math.isfinite(lat) and math.isfinite(lon)):
        raise HTTPException(status_code=422, detail="Latitude and longitude must be numbers.")
    return _read(data_id, lambda data: data.point(lat, lon))


class Place(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-360, le=360)


class Comparison(BaseModel):
    data_id: str
    depth: float = Field(ge=0, le=12000)
    places: list[Place] = Field(min_length=1, max_length=6)


def _history(use, *args):
    try:
        return use(*args)
    except history.HistoryUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/temperature/history")
def save_comparison(c: Comparison):
    """Store the temperature of every compared place. The values are read from the file here, not sent by the page."""
    found = _read(c.data_id, lambda data: [data.temperature_at(p.lat, p.lon, c.depth) for p in c.places])
    return {"saved": _history(history.save, found)}


@app.get("/api/temperature/history")
def list_history():
    found, total = _history(history.rows, 500)
    keys = ("sno", "date", "coordinates", "depth", "temperature", "dataDate")
    return {"total": total, "rows": [dict(zip(keys, row)) for row in found]}


@app.get("/api/temperature/history.csv")
def history_csv():
    return Response(history.as_csv(_history(history.rows)[0]), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="temperature-history.csv"'})


@app.get("/api/temperature/history.xlsx")
def history_xlsx():
    return Response(history.as_xlsx(_history(history.rows)[0]),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="temperature-history.xlsx"'})


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="127.0.0.1", port=8000, reload=True)
