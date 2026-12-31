import os
import sqlite3
import sys
from pathlib import Path

import mysql.connector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))    # config.py is one folder up
import config

rows = sqlite3.connect(config.SQLITE_PATH).execute(
    "SELECT layer, depth_m, variable, min, mean, max FROM layers").fetchall()

con = mysql.connector.connect(host="localhost", user="root",
                              password=os.environ["MYSQL_PASSWORD"], database="ocean")
cur = con.cursor()
cur.execute("""CREATE TABLE IF NOT EXISTS layers (
    layer INT, depth_m DOUBLE, variable VARCHAR(10),
    min_val DOUBLE, mean_val DOUBLE, max_val DOUBLE,
    PRIMARY KEY (layer, variable))""")
cur.executemany("REPLACE INTO layers VALUES (%s,%s,%s,%s,%s,%s)", rows)
con.commit()
print(len(rows), "rows loaded into MySQL")
con.close()