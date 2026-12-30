import os
import mysql.connector
import xarray as xr
import config

_ds = None


def dataset():
    global _ds
    if _ds is None:
        _ds = xr.open_zarr(config.ZARR_PATH)
    return _ds


def get_layer(layer: int, step: int = 1):
    """Grid of one layer (0 = surface). step=4 keeps every 4th point for plotting."""
    return dataset().isel(depth=layer, latitude=slice(None, None, step),
                          longitude=slice(None, None, step)).load()


def get_profile(lat: float, lon: float):
    """All depths at the grid point nearest to (lat, lon)."""
    return dataset().sel(latitude=lat, longitude=lon, method="nearest").load()


def get_summary(layer: int) -> dict:
    con = mysql.connector.connect(host="localhost", user="root",
                                  password=os.environ["MYSQL_PASSWORD"], database="ocean")
    cur = con.cursor(dictionary=True)
    cur.execute("SELECT * FROM layers WHERE layer = %s", (layer,))
    rows = cur.fetchall()
    con.close()
    return {r["variable"]: {"depth_m": r["depth_m"], "min": r["min_val"],
                            "mean": r["mean_val"], "max": r["max_val"]} for r in rows}