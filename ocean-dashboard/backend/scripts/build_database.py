"""Convert the NetCDF files into a Zarr store and a SQLite layer catalog."""
import sqlite3
import sys
from pathlib import Path

import numpy as np
import xarray as xr

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))    # config.py is one folder up
import config

parts = [xr.open_dataset(config.RAW_DIR / f"{n}.nc", chunks={"depth": 1})
         for n in config.DATASETS]
ds = xr.merge(parts, join="exact", compat="override")
ds = ds.isel(time=0)
ds["speed"] = np.hypot(ds.uo, ds.vo)
ds.speed.attrs = {"units": "m s-1", "long_name": "current speed"}

# one layer per chunk, so reading a single depth stays fast
ds = ds.chunk({"depth": 1, "latitude": 256, "longitude": 256})
for v in ds.variables:
    ds[v].encoding.clear()
ds.to_zarr(config.ZARR_PATH, mode="w")

stored = xr.open_zarr(config.ZARR_PATH)
con = sqlite3.connect(config.SQLITE_PATH)
con.execute("DROP TABLE IF EXISTS layers")
con.execute("""CREATE TABLE layers (
    layer INTEGER, depth_m REAL, variable TEXT,
    min REAL, mean REAL, max REAL, PRIMARY KEY (layer, variable))""")

for i, depth in enumerate(stored.depth.values):
    layer = stored.isel(depth=i).load()
    weights = np.cos(np.deg2rad(layer.latitude))   # area-weighted mean
    for v in ["thetao", "so", "uo", "vo", "speed"]:
        a = layer[v]
        if int(a.count()) == 0:                    # layer is entirely seabed
            stats = (None, None, None)
        else:
            stats = (float(a.min()), float(a.weighted(weights).mean()), float(a.max()))
        con.execute("INSERT INTO layers VALUES (?,?,?,?,?,?)",
                    (i, float(depth), v, *stats))
    print(f"layer {i + 1}/{stored.sizes['depth']}  {depth:.1f} m")
con.commit()
con.close()
print("Database ready. Next, if you use MySQL: python load_mysql.py")
