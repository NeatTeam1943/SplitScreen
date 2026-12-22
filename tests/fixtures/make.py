"""Regenerates the Excel fixtures (openpyxl + LibreOffice). All names are fictional.
Run: python3 tests/fixtures/make.py"""
import subprocess
from datetime import date, datetime, time
from pathlib import Path
from openpyxl import Workbook
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont

here = Path(__file__).parent


def sheet(rows, title="לוח"):
    wb = Workbook()
    ws = wb.active
    ws.title = title
    for r in rows:
        ws.append(r)
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, datetime):
                c.number_format = "dd/mm/yyyy hh:mm"
            elif isinstance(c.value, date):
                c.number_format = "dd/mm/yyyy"
    return wb


# Hebrew headers in a mixed order, every type, every way to write a date, and rows that must be refused.
mixed = sheet([
    ["לוח שנתי"],
    ["תאריך", "הערות", "סוג", "שם", "שעה", "שעות הצגה"],
    [datetime(2031, 3, 5, 18, 30), None, "FRC", "אליפות דמיונית", None, 5],
    [date(2031, 3, 6), "note", "ftc", "מפגש מבחן", time(9, 15), None],
    ["7.3.2031", None, None, "ללא סוג", None, None],
    ["08/03/2031 20:00", None, "תחרות", "תחרות כללית", None, None],
    ["15/03", None, "יום הולדת", "נועה הבדיונית", None, None],
    [date(2009, 7, 1), None, "Birthday", "Test Person", None, None],
    [None, None, None, None, None, None],
    [datetime(2031, 3, 5, 18, 30), None, "FRC", "אליפות דמיונית", None, 5],
    ["31/02/2031", None, "FRC", "Bad day", None, None],
    ["01/02/31", None, "FRC", "Short year", None, None],
    [date(2031, 4, 1), None, "חופשה", "Unknown type", None, None],
    [date(2020, 1, 2), None, "FRC", "Old event", None, None],
])
mixed["לוח"]["D4"].value = CellRichText("מפגש ", TextBlock(InlineFont(b=True), "מבחן"))
hidden = mixed.create_sheet("hidden", 0)
hidden["A1"] = "do not read"
hidden.sheet_state = "hidden"
mixed.create_sheet("Notes")["A1"] = "not read"
mixed.active = 1
mixed.save(here / "mixed.xlsx")

# Saved by a second producer.
second = sheet([
    ["Name", "Date", "Time"],
    ["Libre Cup", date(2031, 5, 4), time(17, 45)],
    ["Libre Night", datetime(2031, 5, 4, 23, 59), None],
    ["Libre Formula", "=DATE(2031,6,1)", None],
], "Data")
second["Data"]["B4"].number_format = "dd/mm/yyyy"
second.save(here / "libreoffice.src.xlsx")
for ext, out in (("ods", "libreoffice.src.ods"), ("xlsx", "libreoffice.src.xlsx"), ("xls", "libreoffice.src.xls")):
    src = "libreoffice.src.xlsx" if ext == "ods" else "libreoffice.src.ods"
    subprocess.run(["soffice", "--headless", "--convert-to", ext, "--outdir", str(here), str(here / src)], check=True)
(here / "libreoffice.src.ods").unlink()
(here / "libreoffice.src.xlsx").rename(here / "libreoffice.xlsx")
(here / "libreoffice.src.xls").rename(here / "old.xls")
