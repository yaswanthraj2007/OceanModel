# Ocean layers dashboard: data setup

Needs Python 3.11 or newer and a free account at https://data.marine.copernicus.eu

## Windows (Command Prompt, inside this folder)
    setup.bat
    .venv\Scripts\activate
    copernicusmarine login
    python download.py
    python build_database.py
    python check.py

## macOS / Linux
    sh setup.sh
    source .venv/bin/activate
    copernicusmarine login
    python download.py
    python build_database.py
    python check.py

## Using the data
    import db
    surface = db.get_layer(0, step=4)     # temperature, salinity, uo, vo, speed
    profile = db.get_profile(10.0, 85.0)  # all depths at one point
    stats = db.get_summary(0)

Variables: thetao (temperature, degC), so (salinity), uo (eastward current, m/s),
vo (northward current, m/s), speed (m/s).
