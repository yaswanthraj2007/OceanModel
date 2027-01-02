# PELAGIOS – Ocean Layers Dashboard

An interactive 3D viewer for ocean model data. Upload three NetCDF files and explore temperature,
salinity and currents at any depth, from the surface to the seabed, in the browser.

## The problem

Ocean models describe the sea in three dimensions, but their output is hard to look at:

- **The files are large and specialised.** One daily snapshot of the Indian Ocean region used here is
  about 1.3 GB of NetCDF, a format that ordinary tools do not open.
- **Most views are flat.** A map shows one depth at a time, which hides how the layers of the ocean
  sit on top of each other and above the seabed.
- **Useful quantities need calculation.** Mixed layer depth, thermocline depth and current speed are not
  in the downloaded files, so getting them usually means writing code.

## The solution

PELAGIOS turns those files into a 3D block of ocean that anyone can explore without writing code:

- A **3D model** with land, seabed, water and a movable data layer at any depth
- **Temperature, salinity and current** views, with animated streaks showing the direction and speed of flow
- **Summary cards** for surface temperature, mixed layer, thermocline, strongest current and greatest depth
- A **selected-point panel** with values through the full water column
- **Search by latitude, longitude and depth**, a locator map and flat maps of each variable
- A **Temperature page** that compares up to six places by depth, with graphs to download and a history in MySQL

## How it works

```
 3 NetCDF files        FastAPI + xarray                      React + Three.js
┌──────────────┐      ┌────────────────────────────┐      ┌───────────────────────┐
│ temperature  │      │ 1. Check and align grids   │      │ 3D block, data layer  │
│ salinity     │ ───► │ 2. Find seabed and maxima  │ ───► │ Cards, flat maps      │
│ currents     │      │ 3. Thin the grid           │ JSON │ Locator map, search   │
└──────────────┘      └────────────────────────────┘      └───────────┬───────────┘
                                    ▲                                 │
                                    └──── click a point: full-detail ─┘
                                          profile at that position
```

1. **Upload.** The browser sends the three files to the backend, which keeps them in a temporary folder.
2. **Align.** `xarray` opens them, gives the coordinates common names and merges them onto the grid they share.
3. **Scan.** Every cell is read once, one depth at a time to limit memory use. This finds where the water
   stops (the seabed), the strongest current and the deepest point.
4. **Thin.** A smaller grid is sent to the browser, because the full one is too large to draw smoothly.
5. **Draw.** Three.js builds the land, seabed, water and data layer, with custom shaders for the water and
   ground textures and trees made in Blender.
6. **Inspect.** Selecting a point asks the backend for the profile at that position from the full-detail
   files, along with its mixed layer and thermocline depth.

## Tech stack

| Part | Technology | Used for |
|---|---|---|
| Backend | Python 3.11+, FastAPI, Uvicorn | API and file uploads |
| Data processing | xarray, NumPy, netCDF4 | Reading NetCDF files, calculations |
| Frontend | React 19, Vite | User interface and build |
| 3D graphics | Three.js, GLSL shaders | Ocean model and water effects |
| 3D assets | Blender | Ground textures and tree models |
| Styling | Tailwind CSS, shadcn/ui, Motion | Layout, components, animation |
| Graphs | Recharts | Temperature profiles and comparisons |
| History | MySQL 8 | Saved temperature comparisons (optional) |
| State | Zustand | Shared point, depth and variable |
| Optional offline scripts | Zarr, Dask, SQLite, MySQL | Local database; not used by the web app |

## Where the data comes from

All data comes from the **[Copernicus Marine Service](https://marine.copernicus.eu)**, product
**Global Ocean Physics Analysis and Forecast**
([`GLOBAL_ANALYSISFORECAST_PHY_001_024`](https://data.marine.copernicus.eu/product/GLOBAL_ANALYSISFORECAST_PHY_001_024/description)),
produced by Mercator Ocean International. These are **model results, not direct measurements**.

| Upload slot | Dataset ID | Variables |
|---|---|---|
| Temperature | `cmems_mod_glo_phy-thetao_anfc_0.083deg_P1D-m` | `thetao` (°C) |
| Salinity | `cmems_mod_glo_phy-so_anfc_0.083deg_P1D-m` | `so` (PSU) |
| Current flow | `cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m` | `uo`, `vo` (m/s, eastward and northward) |

The files used during development cover:

| | |
|---|---|
| Area | Indian Ocean and surroundings: 60° S to 31° N, 20° E to 146.9° E |
| Resolution | 1/12° (about 9 km at the equator), 1093 × 1524 cells |
| Depth | 50 levels, 0.5 m to 5,728 m |
| Time | Daily mean for 21 December 2026, downloaded on 12 December 2026, so it is a forecast |

**The data files are not in this repository** because of their size. Download them as described below.

## Quick start (Windows)

You need Python 3.11 or newer and a recent Node.js (developed with Node 26).

**1. Install (first time only)**, from the project root:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r ocean-dashboard\backend\requirements.txt
cd ocean-dashboard\frontend
npm install --legacy-peer-deps
```

**2. Get the data (first time only).** Create a free account at https://data.marine.copernicus.eu, then
run these from the project root:

```powershell
.venv\Scripts\copernicusmarine login
.venv\Scripts\copernicusmarine subset -i cmems_mod_glo_phy-thetao_anfc_0.083deg_P1D-m -v thetao -x 20 -X 147 -y -60 -Y 31 -t 2026-12-21 -T 2026-12-21 -o sample_data -f temperature.nc
.venv\Scripts\copernicusmarine subset -i cmems_mod_glo_phy-so_anfc_0.083deg_P1D-m -v so -x 20 -X 147 -y -60 -Y 31 -t 2026-12-21 -T 2026-12-21 -o sample_data -f salinity.nc
.venv\Scripts\copernicusmarine subset -i cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m -v uo -v vo -x 20 -X 147 -y -60 -Y 31 -t 2026-12-21 -T 2026-12-21 -o sample_data -f currents.nc
```

Change `-t` and `-T` for another date, or use a smaller area for a faster download. All three files must
cover the same area and date. You can also download them from the website.

**3. Set up the comparison history (optional, first time only).** Everything except the history on the
Temperature page works without it. Install MySQL 8, then from the project root:

```powershell
Copy-Item ocean-dashboard\backend\.env.example ocean-dashboard\backend\.env
notepad ocean-dashboard\backend\.env
```

Fill in `MYSQL_PASSWORD` and save. The app creates the `ocean` database and the `temperature_history` table
by itself. The backend does not need a restart after you change this file.

**4. Start the backend** in one terminal, from the project root:

```powershell
cd ocean-dashboard\backend
..\..\.venv\Scripts\python server.py
```

**5. Start the frontend** in a second terminal, from the project root:

```powershell
cd ocean-dashboard\frontend
npm run dev
```

**6. Open http://localhost:5173** and add one file to each upload slot: temperature, salinity and current flow.

The backend runs on http://127.0.0.1:8000. The frontend forwards `/api` requests to it.

The three files may miss a variable or a date; whatever needs it then shows "Not available in this file".

## Using the dashboard

- The selected **point, depth and variable** are shared by the model, cards, side panel and flat maps.
- **Drag** to rotate, **Ctrl + scroll** or **+ / −** to zoom (in full screen, scrolling alone zooms),
  **Reset** to return to the first view.
- **Layers panel:** jump to a depth zone, or pick an exact depth with the slider. **Hide** folds it away.
- **Temp / Salinity / Current:** choose what the glowing layer shows. In Current mode, streaks
  move with the water; the bright end leads and longer streaks mean faster flow.
- **Search boxes** above the model: type a latitude, longitude and depth and press **Find data**. The
  nearest model grid cell and depth level are selected, with their distance from what you typed. Values are
  never estimated between grid cells. `-14.5`, `14.5 S` and `14,5 S` all work.
- **Click the glowing layer** to select a point. A click on the shore moves to water up to 3 cells away.

### Temperature page

- **Add a place:** fill in N or S, E or W, and a depth. The nearest water cell in the file is used, and the
  list shows how far it is from your position. Add up to six places.
- **Temperature at an exact depth** lies on a straight line between the two nearest depth levels.
- **Graphs:** one place in detail, all places by depth, all places at the chosen depth, and the difference
  from the selected place. Point at a graph to read values, click a depth graph to choose that depth, and
  click a name in the comparison to hide its line. **PNG** and **JPG** save a graph as a picture.
- **Save comparison** stores every place in MySQL with S.No, date, coordinates, depth, temperature and the
  date of the data. **Download CSV** and **Download Excel** export the whole history.

### How the cards are calculated

| Card | Scope | Calculation |
|---|---|---|
| Surface temperature | Selected point | Value at the shallowest level |
| Mixed layer depth | Selected point | First depth where temperature differs by 0.2 °C from its value at 10 m, interpolated between levels |
| Thermocline depth | Selected point | Middle of the two neighbouring levels with the steepest temperature change |
| Max current speed | Whole file | Highest √(u² + v²) over every cell and depth |
| Max depth | Whole file | Deepest level that contains water |

## Project layout

```
OceanModel/
├── sample_data/                    your downloaded NetCDF files (not in Git)
└── ocean-dashboard/
    ├── backend/
    │   ├── server.py               API: upload and point requests, keeps the latest upload
    │   ├── ocean_data.py           reads the files, calculates the seabed, profiles and card values
    │   ├── history.py              comparison history in MySQL, CSV and Excel export
    │   ├── .env.example            MySQL settings to copy to .env
    │   ├── config.py               settings for the optional offline database
    │   ├── db.py                   helpers to query that database
    │   ├── scripts/                build the Zarr/SQLite database, copy the summary to MySQL
    │   └── requirements.txt
    └── frontend/src/
        ├── App.jsx                 page layout, tabs, upload flow
        ├── components/ocean/       OceanViewer (3D page), PointSearch and MapView2D (flat maps)
        ├── components/temperature/ Temperature page: form, list, graphs, history table
        ├── components/dashboard/   page layout, file info, cards, point panel, locator map, upload
        └── lib/
            ├── store.js            the shared point, depth and variable
            ├── temperature.js      the compared places and the graph colours
            ├── download.js         saves graphs as PNG or JPG
            ├── oceanScene.js       the 3D scene: camera, data layer, streaks, ship, ruler
            ├── terrain.js          land and seabed shape, colours, coastline, tree positions
            ├── landscape.js        illustrative mountains, deserts and snow line
            ├── oceanMaterials.js   shaders: water surface, water body, caustics, ground textures, rock
            ├── layers.js           depth zones
            ├── colormaps.js        colour scales
            ├── format.js           text for coordinates, depths and dates
            └── api.js              requests to the backend
```

The web app does not use `config.py`, `db.py` or `scripts/`; it only needs `server.py`, `ocean_data.py`
and `history.py`.

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Returns `{"status": "ok"}` |
| POST | `/api/upload` | Form fields `temperature`, `salinity`, `currents` (`.nc` files) |
| GET | `/api/data/{id}/point?lat=&lon=` | Full-detail profiles, mixed layer and thermocline at the nearest water cell |
| POST | `/api/temperature/history` | Saves a comparison: `{"data_id", "depth", "places": [{"lat", "lon"}]}` |
| GET | `/api/temperature/history` | The newest 500 saved rows and the total number |
| GET | `/api/temperature/history.csv`, `.xlsx` | The whole history as a file |

The upload response contains:

- `id` – used to ask for points in this upload
- `files`, `dates`, `bounds`, `maxSpeed`, `maxDepth` – facts about the whole file
- `nx`, `ny`, `depths`, `lats`, `lons` – the thinned water grid
- `vars` – `min`, `max` and one flat list per depth for each variable found (`thetao`, `so`, `uo`, `vo`);
  `null` means no water
- `seabed` – a finer grid (`nx`, `ny`) with `depth` in metres and `land` from 0 (water) to 1 (land)

Interactive API docs: http://127.0.0.1:8000/docs

The backend keeps only the latest upload, in the system temp folder (about 1.3 GB for the sample files).
It is deleted when a new file is uploaded, or when the backend stops or next starts. Use one browser
tab at a time: an upload in a second tab replaces the first one.

## What is real data and what is not

- **Selected point, profiles and cards** use the full detail of the files.
- **The 3D layer and flat maps** use a grid thinned to about 72–140 points per side, so small eddies are
  not shown. Only the first time step is used.
- **Seabed** is the depth where the water data stops, averaged from every cell of the full grid and
  then lightly smoothed. It is eased towards the coast, so do not read exact depths off its shape.
- **Mountains, forests, deserts and snow are illustrations.** The files contain no land elevation, so
  mountains are placed roughly where the world's main ranges are, with exaggerated heights. Only the
  coastline comes from the file.
- **The vertical scale is not true.** Depth is strongly exaggerated and follows a square root, so that
  the upper ocean stays readable. Use the ruler on the left.
- **Waves, foam, light rays and the ship** are illustrations.
- **The depth zones in the Layers list** are fixed standard ranges. The real thermocline is on its card.

## Look and feel settings

| Setting | File | Effect |
|---|---|---|
| `SPAN`, `POW` | `oceanScene.js` | Height of the block and how depth is squashed |
| `N`, `TAIL` | `oceanScene.js` | Number and length of current streaks |
| `SEABED_PASSES` | `terrain.js` | Seabed smoothing |
| `LAND_SCALE`, `MAX_TREES` | `terrain.js` | Mountain height and number of trees |
| `RANGES`, `DESERTS` | `landscape.js` | Where mountains and deserts are drawn |
| `LAND_STOPS`, `SEABED_STOPS` | `terrain.js` | Seabed colours, and land colours until the textures load |
| `MAX_GRID`, `SEABED_GRID` | `ocean_data.py` | Detail sent to the browser |

## Troubleshooting

- **"Could not reach the backend server" or "Server error (500)"**: start the backend (step 4) and check
  http://127.0.0.1:8000/api/health.
- **"Not available in this file"**: a file is in the wrong slot, or lacks the variable listed under "Where the data comes from".
- **"The server no longer has this file"**: the backend restarted or another file was uploaded. Upload again.
- **"The backend is running an older version"**: stop the backend with Ctrl+C, start it again and upload
  again.
- **A message about MySQL on the Temperature page**: follow what it says, then press **Try again**. See step 3.

## Secrets

Only the comparison history needs a password: the one for your own MySQL server. It is read from
`ocean-dashboard/backend/.env`, or from the `MYSQL_PASSWORD` environment variable, which wins if both are set.
The optional database scripts read only the environment variable. `.env` files, data files and databases are excluded by `.gitignore`.

## Data credit

Contains E.U. Copernicus Marine Service Information; Global Ocean Physics Analysis and Forecast,
`GLOBAL_ANALYSISFORECAST_PHY_001_024`, https://doi.org/10.48670/moi-00016. See the
[Copernicus Marine licence](https://marine.copernicus.eu/user-corner/service-commitments-and-licence)
for the terms of use.
