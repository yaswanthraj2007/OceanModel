"""One uploaded data set: opens the NetCDF files and answers questions about them.

The browser gets a thinned grid for the 3D model. Everything a user reads as an exact
number (a profile, the file's maximum current) comes from the full-resolution files.
"""
from pathlib import Path
from threading import Lock

import numpy as np
import xarray as xr

MAX_GRID = 72
SEABED_GRID = 240   # the seabed is sent on a finer grid than the water data
SNAP_CELLS = 3      # how far a click on the shore may move to reach water
VARS = ("thetao", "so", "uo", "vo")
COORDS = {
    "depth": ("depth", "lev", "deptht", "level"),
    "latitude": ("latitude", "lat", "nav_lat"),
    "longitude": ("longitude", "lon", "nav_lon"),
    "time": ("time", "time_counter"),
}
MLD_REFERENCE = 10.0    # metres
MLD_CHANGE = 0.2        # degrees


# ---------- calculations on one profile ----------

def mixed_layer_depth(z: np.ndarray, temp: np.ndarray) -> dict:
    """First depth where temperature differs by 0.2 degrees from its value at 10 m."""
    ok = np.isfinite(temp)
    z, temp = z[ok], temp[ok]
    if not z.size:
        return {"value": None, "reason": "There is no temperature data here."}
    if z[0] > MLD_REFERENCE or z[-1] <= MLD_REFERENCE:
        return {"value": None, "reason": "The data here does not reach across 10 m depth."}
    reference = np.interp(MLD_REFERENCE, z, temp)
    below = z > MLD_REFERENCE
    zz = np.concatenate([[MLD_REFERENCE], z[below]])
    change = np.concatenate([[0.0], np.abs(temp[below] - reference)])
    hit = np.flatnonzero(change >= MLD_CHANGE)
    if not hit.size:
        return {"value": None, "reason": "Temperature stays within 0.2 °C of its 10 m value down to the seabed."}
    i = hit[0]    # the crossing lies between two levels, so interpolate
    share = (MLD_CHANGE - change[i - 1]) / (change[i] - change[i - 1])
    return {"value": float(zz[i - 1] + share * (zz[i] - zz[i - 1])), "reason": None}


def thermocline(z: np.ndarray, temp: np.ndarray) -> dict:
    """Depth of the steepest temperature change, as the middle of the two levels around it."""
    ok = np.isfinite(temp)
    z, temp = z[ok], temp[ok]
    if z.size < 2:
        return {"value": None, "reason": "At least two depths with temperature are needed."}
    slope = np.diff(temp) / np.diff(z)
    i = int(np.abs(slope).argmax())
    if slope[i] == 0:
        return {"value": None, "reason": "Temperature does not change with depth here."}
    return {
        "value": float((z[i] + z[i + 1]) / 2), "top": float(z[i]), "bottom": float(z[i + 1]),
        "gradient": float(slope[i]), "reason": None,
    }


# ---------- helpers ----------

def _numbers(values: np.ndarray, digits: int = 4) -> list:
    """Flat list of rounded numbers, with None where there is no data."""
    flat = np.asarray(values, dtype=np.float64).ravel()
    return [round(v, digits) if ok else None for v, ok in zip(flat.tolist(), np.isfinite(flat).tolist())]


def _window_mean(values: np.ndarray, rows: np.ndarray, cols: np.ndarray, half: int) -> np.ndarray:
    """Mean of `values` in a square window around every (row, col) pair."""
    total = np.pad(values.astype(np.float64), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    r0, r1 = np.maximum(rows - half, 0), np.minimum(rows + half + 1, values.shape[0])
    c0, c1 = np.maximum(cols - half, 0), np.minimum(cols + half + 1, values.shape[1])
    area = (r1 - r0)[:, None] * (c1 - c0)[None, :]
    box = total[np.ix_(r1, c1)] - total[np.ix_(r0, c1)] - total[np.ix_(r1, c0)] + total[np.ix_(r0, c0)]
    return box / area


def _standard_names(ds: xr.Dataset) -> xr.Dataset:
    """Give the coordinates one set of names, with latitude and longitude increasing."""
    rename = {}
    for name, options in COORDS.items():
        found = next((o for o in options if o in ds.dims), None)
        if found and found != name:
            rename[found] = name
    ds = ds.rename(rename)
    for dim in ("latitude", "longitude", "depth"):
        if dim not in ds.dims or dim not in ds.coords:
            raise ValueError(f"no {dim} coordinate was found")
    if ds.sizes["depth"] and float(ds.depth.min()) < 0:    # some files count depth as negative height
        ds = ds.assign_coords(depth=np.abs(ds.depth.values))
    for dim in ("latitude", "longitude", "depth"):
        if ds.sizes[dim] > 1 and ds[dim].values[0] > ds[dim].values[-1]:
            ds = ds.isel({dim: slice(None, None, -1)})
    return ds


def _dates(ds: xr.Dataset) -> list:
    if "time" not in ds.coords:
        return []
    values = np.atleast_1d(ds.time.values)
    if np.issubdtype(values.dtype, np.datetime64):
        return [str(t) for t in np.datetime_as_string(values, unit="m")]
    # numbers without a readable time unit are not dates
    return [t.isoformat()[:16] for t in values if hasattr(t, "isoformat")]


class OceanData:
    def __init__(self, files: list):
        """`files` is a list of (slot, original file name, path)."""
        self._lock = Lock()    # the files must not be closed while being read
        self._open = []
        self.closed = False
        try:
            parts, self.dates_by_file = [], []
            for slot, name, path in files:
                try:
                    raw = xr.open_dataset(path)
                    self._open.append(raw)
                    ds = _standard_names(raw)
                except Exception as exc:
                    raise ValueError(f"{name} could not be read: {exc}") from exc
                self.dates_by_file.append(_dates(ds))
                if "time" in ds.dims:
                    ds = ds.isel(time=0)
                keep = [v for v in VARS if v in ds and {"depth", "latitude", "longitude"} <= set(ds[v].dims)]
                parts.append(ds[keep].drop_vars("time", errors="ignore"))
            self.ds = xr.merge(parts, join="inner", compat="override")
            self.available = [v for v in VARS if v in self.ds]
            if not self.available:
                raise ValueError(f"none of the variables {', '.join(VARS)} were found in these files")
            if not all(self.ds.sizes.values()):
                raise ValueError("the files do not cover the same area and depths")
            self.ds = self.ds.transpose("depth", "latitude", "longitude")
            self.files = [{"slot": s, "name": n} for s, n, _ in files]
            self.source = {k: str(raw.attrs[k]) for k in ("title", "institution", "source") if k in raw.attrs}
            self.depths = self.ds.depth.values.astype(np.float64)
            self.lats = self.ds.latitude.values.astype(np.float64)
            self.lons = self.ds.longitude.values.astype(np.float64)
            self._scan()
        except Exception:
            self.close()
            raise

    def close(self):
        with self._lock:
            self.closed = True
            for ds in self._open:
                ds.close()

    def _layer(self, name: str, i: int) -> np.ndarray:
        return self.ds[name].isel(depth=i).values

    def _scan(self):
        """Go through every cell once: water column height and strongest current."""
        mask_var = self.available[0]
        has_current = "uo" in self.available and "vo" in self.available
        # number of levels with water, counted down from the surface; 0 is land
        self.wet_levels = np.zeros(self.ds[mask_var].shape[1:], dtype=np.int32)
        fastest = None
        for i in range(len(self.depths)):    # one layer at a time keeps memory use low
            wet = np.isfinite(self._layer(mask_var, i)) & (self.wet_levels == i)
            if not wet.any():
                break
            self.wet_levels += wet
            if has_current:
                speed = np.hypot(self._layer("uo", i), self._layer("vo", i))
                speed = np.where(np.isfinite(speed), speed, -1.0)
                k = int(speed.argmax())
                if speed.flat[k] >= 0 and (fastest is None or speed.flat[k] > fastest["value"]):
                    y, x = divmod(k, speed.shape[1])
                    fastest = {"value": float(speed.flat[k]), "depth": float(self.depths[i]),
                               "lat": float(self.lats[y]), "lon": float(self.lons[x])}
        if not self.wet_levels.any():
            raise ValueError("there is no water data at the surface")
        self.max_speed = fastest
        k = int(self.wet_levels.argmax())
        y, x = divmod(k, self.wet_levels.shape[1])
        self.max_depth = {"value": float(self.depths[self.wet_levels.flat[k] - 1]),
                          "lat": float(self.lats[y]), "lon": float(self.lons[x])}

    def _seabed(self, step: int) -> dict:
        """Seabed depth and land fraction, averaged from every cell of the full-resolution grid.

        The seabed is where the water column stops; a column with no surface value is land.
        Averaging (instead of picking every n-th cell) is what keeps the seabed free of spikes.
        The result spans the same area as the thinned water grid.
        """
        depths = self.depths
        # The floor lies between the last wet level and the next one.
        floors = np.concatenate([[0.0], (depths[:-1] + depths[1:]) / 2, depths[-1:]])
        floor = floors[self.wet_levels]
        water = (self.wet_levels > 0).astype(np.float64)

        n_lat, n_lon = water.shape
        last_row, last_col = ((n_lat - 1) // step) * step, ((n_lon - 1) // step) * step
        spacing = max(1.0, max(last_row, last_col) / (SEABED_GRID - 1))
        rows = np.linspace(0, last_row, round(last_row / spacing) + 1).round().astype(int)
        cols = np.linspace(0, last_col, round(last_col / spacing) + 1).round().astype(int)
        half = int(round(spacing * 0.75)) if spacing > 1 else 0

        wet_share = _window_mean(water, rows, cols, half)
        depth_sum = _window_mean(floor * water, rows, cols, half)
        depth = np.divide(depth_sum, wet_share, out=np.zeros_like(depth_sum), where=wet_share > 1e-9)
        return {
            "nx": len(cols),
            "ny": len(rows),
            "depth": depth.round(1).ravel().tolist(),            # metres, 0 where there is only land
            "land": (1 - wet_share).clip(0, 1).round(3).ravel().tolist(),   # 0 = water, 1 = land
        }

    def overview(self) -> dict:
        """The thinned grid for the 3D model, plus facts about the whole file."""
        step = max(1, max(len(self.lats), len(self.lons)) // MAX_GRID)
        sub = self.ds.isel(latitude=slice(None, None, step), longitude=slice(None, None, step))
        if min(sub.sizes["latitude"], sub.sizes["longitude"]) < 2:
            raise ValueError("the area is too narrow to draw as a 3D model")
        sub = sub.load()
        vars_out = {}
        for v in self.available:
            data = sub[v].values
            finite = data[np.isfinite(data)]
            vars_out[v] = {
                "min": float(finite.min()) if finite.size else 0.0,
                "max": float(finite.max()) if finite.size else 1.0,
                "layers": [_numbers(layer) for layer in data],
            }
        dates = self.dates_by_file
        return {
            "nx": sub.sizes["longitude"],
            "ny": sub.sizes["latitude"],
            "depths": self.depths.tolist(),
            "lats": sub.latitude.values.astype(float).tolist(),
            "lons": sub.longitude.values.astype(float).tolist(),
            "vars": vars_out,
            "seabed": self._seabed(step),
            "files": self.files,
            "source": self.source,
            "dates": dates[0] if dates else [],
            "datesDiffer": any(d != dates[0] for d in dates),
            "bounds": {"south": float(self.lats[0]), "north": float(self.lats[-1]),
                       "west": float(self.lons[0]), "east": float(self.lons[-1])},
            "maxSpeed": self.max_speed,
            "maxDepth": self.max_depth,
        }

    def _nearest_water(self, y: int, x: int):
        """This cell, or the closest water cell a few steps away (for clicks on the shore)."""
        if self.wet_levels[y, x]:
            return y, x
        y0, x0 = max(0, y - SNAP_CELLS), max(0, x - SNAP_CELLS)
        near = np.argwhere(self.wet_levels[y0:y + SNAP_CELLS + 1, x0:x + SNAP_CELLS + 1] > 0) + (y0, x0)
        if not len(near):
            return None
        return tuple(int(v) for v in near[((near - (y, x)) ** 2).sum(1).argmin()])

    def point(self, lat: float, lon: float) -> dict:
        """Full-resolution profiles at the grid cell nearest to a position."""
        cell = self._nearest_water(int(np.abs(self.lats - lat).argmin()), int(np.abs(self.lons - lon).argmin()))
        if cell is None:
            raise LookupError("There is no water at this position.")
        y, x = cell
        with self._lock:
            if self.closed:
                raise KeyError("closed")
            column = {v: self.ds[v][:, y, x].values.astype(np.float64) for v in self.available}
        if "uo" in column and "vo" in column:
            column["speed"] = np.hypot(column["uo"], column["vo"])
        temp = column.get("thetao")
        missing = {"value": None, "reason": "Not available in this file"}
        return {
            "lat": float(self.lats[y]),
            "lon": float(self.lons[x]),
            "values": {v: _numbers(c) for v, c in column.items()},
            "deepest": float(self.depths[self.wet_levels[y, x] - 1]),
            "mixedLayer": missing if temp is None else mixed_layer_depth(self.depths, temp),
            "thermocline": missing if temp is None else thermocline(self.depths, temp),
        }

    def temperature_at(self, lat: float, lon: float, depth: float) -> dict:
        """Temperature at an exact depth, on a straight line between the two nearest levels of the grid cell."""
        p = self.point(lat, lon)
        temps = p["values"].get("thetao")
        if temps is None:
            raise LookupError("There is no temperature in this file.")
        pairs = [(d, t) for d, t in zip(self.depths, temps) if t is not None]
        value = None    # below the deepest level with water
        if pairs and depth <= pairs[-1][0]:
            value = round(float(np.interp(depth, *zip(*pairs))), 4)
        dates = self.dates_by_file[0]
        return {"lat": p["lat"], "lon": p["lon"], "depth": depth, "temperature": value,
                "data_date": dates[0][:10] if dates else ""}
