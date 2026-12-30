import os
import sqlite3
import mysql.connector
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