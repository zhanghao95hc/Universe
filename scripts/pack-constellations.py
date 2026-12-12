"""Join Stellarium Modern line figures to HYG 4.1 by Hipparcos number.

Run with Python 3.9+ and the two original files. See public/catalog/constellations.txt
for download URLs, source credits and CC BY-SA 4.0 licensing.
"""

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path

OUTPUT = Path(__file__).resolve().parents[1] / "public/catalog/constellations.json"
MODERN_SHA256 = "1f2f5ffd6c9e25a7d0dcfdbf1f756e2db03dd3b8ed4ec016a2839b09f6b0fe1e"
HYG_SHA256 = "d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd"


def check_source(path, digest):
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Unexpected SHA-256 for {path}. Check the source version before updating.")


def read_figures(path):
    check_source(path, MODERN_SHA256)
    figures, hips = {}, set()
    for figure in json.loads(path.read_text(encoding="utf-8"))["constellations"]:
        code = figure["id"].removeprefix("CON modern ")
        # Separate strokes must stay separate. Serpens has two disjoint parts.
        edges = [[a, b] for stroke in figure["lines"] for a, b in zip(stroke, stroke[1:])]
        if len(code) != 3 or code in figures or not edges or any(a == b for a, b in edges):
            raise ValueError(f"Invalid figure {code}")
        figures[code] = edges
        hips.update(hip for edge in edges for hip in edge)
    if len(figures) != 88 or len(hips) != 710 or sum(map(len, figures.values())) != 695:
        raise ValueError("Incomplete modern constellation figure set")
    return [{"id": code, "lines": figures[code]} for code in sorted(figures)], hips


def read_stars(path, hips):
    check_source(path, HYG_SHA256)
    stars = {}
    with path.open(encoding="utf-8-sig", newline="") as src:
        for row in csv.DictReader(src):
            if not row["hip"] or (hip := int(row["hip"])) not in hips:
                continue
            if hip in stars:
                raise ValueError(f"Ambiguous HYG match for HIP {hip}")
            xyz = [float(row[axis]) for axis in "xyz"]
            photometry = [float(row["mag"]), float(row["ci"]), row["proper"]]
            dist = float(row["dist"])
            if dist >= 100000:
                # HYG sentinel, not a distance. Preserve only the direction.
                norm = math.hypot(*xyz)
                stars[hip] = [round(v / norm, 10) for v in xyz] + photometry + [None]
            elif 0 < dist <= 1000 and math.isclose(math.hypot(*xyz), dist, abs_tol=0.001):
                stars[hip] = xyz + photometry
            else:
                raise ValueError(f"Unexpected HYG distance for HIP {hip}")
    if missing := hips - stars.keys():
        raise ValueError(f"Missing HIP stars: {sorted(missing)}")
    return dict(sorted(stars.items()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modern", type=Path, help="Stellarium skycultures/modern/index.json")
    parser.add_argument("hyg", type=Path, help="HYG hygdata_v41.csv")
    args = parser.parse_args()
    figures, hips = read_figures(args.modern)
    stars = read_stars(args.hyg, hips)
    data = {"stars": stars, "constellations": figures}
    encoded = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    OUTPUT.write_bytes((encoded + "\n").encode("utf-8"))
    print(len(figures), "figures,", len(stars), "HIP stars,",
          sum(row[-1] is None for row in stars.values()), "direction only")
    print("SHA-256", hashlib.sha256(OUTPUT.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
