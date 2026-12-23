"""Builds src/features/stats/cities.txt from GeoNames (CC BY 4.0).

Download cities15000.zip and cities5000.zip from
https://download.geonames.org/export/dump/ into one folder, then:

    python scripts/generate-cities.py <that folder>

Every town of 15,000+ people, and of 5,000+ in India. One per line, largest
first: name, country code, lat, lng, population in thousands (tab-separated).
"""
import sys
import zipfile
from pathlib import Path

OUT = Path(__file__).parent.parent / "src/features/stats/cities.txt"
# Parts of a city and places nobody lives in now, not towns of their own.
NOT_TOWNS = {"PPLX", "PPLH", "PPLQ", "PPLW"}
KEEP = {"Navi Mumbai"}
USUAL_NAMES = {"Darjiling": "Darjeeling", "Naini Tal": "Nainital", "Kalpatta": "Kalpetta", "Mcleodganj": "McLeod Ganj", "Lonavla": "Lonavala"}

towns = {}


def load(folder: Path, name: str, only: str | None = None) -> None:
    text = zipfile.ZipFile(folder / f"{name}.zip").read(f"{name}.txt").decode("utf-8")
    for line in text.splitlines():
        c = line.split("\t")
        ascii_name, country = c[2], c[8]
        if (only and country != only) or (c[7] in NOT_TOWNS and ascii_name not in KEEP):
            continue
        # Indian names carry accents nobody writes there (Manāli).
        label = USUAL_NAMES.get(ascii_name, ascii_name) if country == "IN" else c[1]
        towns[c[0]] = (int(c[14] or 0), label, country, float(c[4]), float(c[5]))


folder = Path(sys.argv[1])
load(folder, "cities15000")
load(folder, "cities5000", only="IN")
rows = sorted(towns.values(), key=lambda t: (-t[0], t[1]))
OUT.write_text(
    "".join(f"{n}\t{cc}\t{lat:.2f}\t{lng:.2f}\t{max(1, round(pop / 1000))}\n" for pop, n, cc, lat, lng in rows),
    encoding="utf-8",
    newline="\n",
)
print(len(rows), "towns")
