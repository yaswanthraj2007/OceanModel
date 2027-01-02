"""Keeps the history of temperature comparisons in MySQL, and turns it into CSV and Excel files."""
import csv
import io
import os
import zipfile
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from xml.sax.saxutils import escape

import mysql.connector

ENV_FILE = Path(__file__).parent / ".env"
DEFAULTS = {"MYSQL_HOST": "localhost", "MYSQL_PORT": "3306", "MYSQL_USER": "root",
            "MYSQL_PASSWORD": "", "MYSQL_DATABASE": "ocean"}

TABLE = """
CREATE TABLE IF NOT EXISTS temperature_history (
    sno INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    saved_at DATETIME NOT NULL,
    coordinates VARCHAR(40) NOT NULL,
    latitude DOUBLE NOT NULL,
    longitude DOUBLE NOT NULL,
    depth_m DOUBLE NOT NULL,
    temperature_c DOUBLE NULL,
    data_date VARCHAR(10) NOT NULL
) CHARACTER SET utf8mb4
"""
HEADINGS = ["S.No", "Date", "Coordinates", "Depth (m)", "Temperature (°C)", "Data date"]


class HistoryUnavailable(Exception):
    """MySQL cannot be used right now. The message says what to do about it."""


def _settings() -> dict:
    """Environment variables win over backend/.env. Read every time, so a new password needs no restart."""
    values = dict(DEFAULTS)
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8-sig").splitlines():
            key, sign, value = line.strip().partition("=")
            key, value = key.strip(), value.strip()
            if sign and key in values:
                if len(value) > 1 and value[0] == value[-1] and value[0] in "\"'":
                    value = value[1:-1]
                values[key] = value
    values.update({key: os.environ[key] for key in DEFAULTS if os.environ.get(key)})
    return values


@contextmanager
def _cursor():
    s = _settings()
    if not s["MYSQL_PASSWORD"]:
        raise HistoryUnavailable("The MySQL password is not set. Add it to ocean-dashboard/backend/.env as MYSQL_PASSWORD=..., then try again.")
    if not s["MYSQL_PORT"].isdigit():
        raise HistoryUnavailable("MYSQL_PORT in ocean-dashboard/backend/.env must be a number.")
    name = s["MYSQL_DATABASE"].replace("`", "``")
    con = None
    try:
        con = mysql.connector.connect(host=s["MYSQL_HOST"], port=int(s["MYSQL_PORT"]), user=s["MYSQL_USER"],
                                      password=s["MYSQL_PASSWORD"], connection_timeout=5)
        cur = con.cursor()
        cur.execute("SELECT 1 FROM information_schema.schemata WHERE schema_name = %s", (s["MYSQL_DATABASE"],))
        if not cur.fetchall():
            cur.execute(f"CREATE DATABASE `{name}`")
        cur.execute(f"USE `{name}`")
        cur.execute("SHOW TABLES LIKE 'temperature_history'")
        if not cur.fetchall():
            cur.execute(TABLE)
        yield cur
        con.commit()
    except mysql.connector.Error as exc:
        if exc.errno == 1045:
            raise HistoryUnavailable("MySQL did not accept the user name or password in ocean-dashboard/backend/.env.") from exc
        if exc.errno in (2002, 2003, 2005):
            raise HistoryUnavailable("MySQL could not be reached. Check that the MySQL service is running.") from exc
        raise HistoryUnavailable(f"MySQL reported a problem: {exc.msg}") from exc
    finally:
        if con:
            con.close()    # also drops anything that was not committed


def coordinates(lat: float, lon: float) -> str:
    lon = (lon + 180) % 360 - 180    # files may count 0-360
    return f"{abs(lat):.2f}° {'S' if lat < 0 else 'N'}, {abs(lon):.2f}° {'W' if lon < 0 else 'E'}"


def save(places: list[dict]) -> int:
    """Each place has lat, lon, depth, temperature (None = no water) and data_date."""
    now = datetime.now().replace(microsecond=0)
    with _cursor() as cur:
        cur.executemany(
            "INSERT INTO temperature_history (saved_at, coordinates, latitude, longitude, depth_m, temperature_c, data_date)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s)",
            [(now, coordinates(p["lat"], p["lon"]), p["lat"], p["lon"], p["depth"], p["temperature"], p["data_date"])
             for p in places])
    return len(places)


def rows(limit: int | None = None) -> tuple[list[tuple], int]:
    """The newest rows first, and how many there are in total."""
    with _cursor() as cur:
        cur.execute("SELECT COUNT(*) FROM temperature_history")
        total = cur.fetchone()[0]
        cur.execute("SELECT sno, saved_at, coordinates, depth_m, temperature_c, data_date"
                    " FROM temperature_history ORDER BY sno DESC" + (f" LIMIT {int(limit)}" if limit else ""))
        return cur.fetchall(), total


def as_csv(table: list[tuple]) -> bytes:
    out = io.StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(HEADINGS)
    for sno, saved, where, depth, temp, day in table:
        writer.writerow([sno, saved.strftime("%Y-%m-%d %H:%M:%S"), where, depth, "No water" if temp is None else temp, day])
    return out.getvalue().encode("utf-8-sig")    # the mark at the start lets Excel show the degree sign


def as_xlsx(table: list[tuple]) -> bytes:
    """A small one-sheet workbook. Numbers and dates stay real numbers and dates, so Excel can sort them."""
    def text(ref, value, style=0):
        return f'<c r="{ref}" s="{style}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>'

    def number(ref, value, style=0):
        return f'<c r="{ref}" s="{style}"><v>{value!r}</v></c>'

    lines = ["".join(text(f"{'ABCDEF'[i]}1", h, 1) for i, h in enumerate(HEADINGS))]
    for r, (sno, saved, where, depth, temp, day) in enumerate(table, start=2):
        since = saved - datetime(1899, 12, 30)    # how Excel counts days
        lines.append(number(f"A{r}", sno) + number(f"B{r}", since.days + since.seconds / 86400, 2) + text(f"C{r}", where)
                     + number(f"D{r}", depth) + (text(f"E{r}", "No water") if temp is None else number(f"E{r}", temp, 3))
                     + text(f"F{r}", day))
    body = "".join(f'<row r="{i}">{cells}</row>' for i, cells in enumerate(lines, start=1))
    cols = "".join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate((8, 20, 26, 12, 18, 14), start=1))

    main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    package = "http://schemas.openxmlformats.org/package/2006"
    kind = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    files = {
        "[Content_Types].xml":
            f'<Types xmlns="{package}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            f'<Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="{kind}.sheet.main+xml"/>'
            f'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="{kind}.worksheet+xml"/>'
            f'<Override PartName="/xl/styles.xml" ContentType="{kind}.styles+xml"/></Types>',
        "_rels/.rels":
            f'<Relationships xmlns="{package}/relationships"><Relationship Id="rId1" Type="{office}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml":
            f'<workbook xmlns="{main}" xmlns:r="{office}"><sheets><sheet name="Temperature history" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels":
            f'<Relationships xmlns="{package}/relationships"><Relationship Id="rId1" Type="{office}/worksheet" Target="worksheets/sheet1.xml"/>'
            f'<Relationship Id="rId2" Type="{office}/styles" Target="styles.xml"/></Relationships>',
        # cell styles: 0 plain, 1 bold heading, 2 date and time, 3 two decimals
        "xl/styles.xml":
            f'<styleSheet xmlns="{main}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd\\ hh:mm:ss"/></numFmts>'
            '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
            '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
            '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>',
        "xl/worksheets/sheet1.xml":
            f'<worksheet xmlns="{main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            f'<cols>{cols}</cols><sheetData>{body}</sheetData></worksheet>',
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, xml in files.items():
            z.writestr(name, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml)
    return out.getvalue()
