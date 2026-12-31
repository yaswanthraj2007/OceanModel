"""All settings are here. Change them, then download the files and run scripts/build_database.py."""
from pathlib import Path

ROOT = Path(__file__).parent
RAW_DIR = ROOT / "data" / "raw"                # downloaded NetCDF files
ZARR_PATH = ROOT / "data" / "ocean.zarr"       # gridded values
SQLITE_PATH = ROOT / "data" / "catalog.db"     # one summary row per layer

DATE = "2026-12-01"                            # the single daily snapshot

# Indian Ocean. For the whole globe set REGION = {} (many GB).
REGION = dict(minimum_longitude=30, maximum_longitude=120,
              minimum_latitude=-40, maximum_latitude=30)

# file name -> (Copernicus dataset ID, variables)
DATASETS = {
    "temperature": ("cmems_mod_glo_phy-thetao_anfc_0.083deg_P1D-m", ["thetao"]),
    "salinity":    ("cmems_mod_glo_phy-so_anfc_0.083deg_P1D-m", ["so"]),
    "currents":    ("cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m", ["uo", "vo"]),
}
