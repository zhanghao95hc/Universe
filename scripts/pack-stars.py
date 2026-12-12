"""Pack HYG 4.1 from its published CSV. No network or extra packages needed."""
import csv
import hashlib
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
TARGETS = {
    "Sirius", "Vega", "Proxima Centauri", "Barnard's Star", "Altair", "Polaris",
    "Rigel", "Betelgeuse", "Deneb", "Arcturus", "Antares", "Capella", "Aldebaran",
    "Fomalhaut", "Pollux", "Spica", "Bellatrix", "Alnilam", "Mirfak", "Dubhe",
    "Canopus", "Achernar", "Regulus", "Hadar", "Acrux", "Alnitak", "Saiph",
    "Mintaka", "Mimosa", "Alphard",
}


def pack(file):
    source = Path(file)
    original = json.loads((ROOT / 'src/hyg-stars.json').read_text(encoding='utf-8'))
    binary = bytearray()
    stars = []
    count = 0
    with source.open(encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f):
            dist = float(row['dist'])
            if not 0 < dist <= 1000:
                continue
            xyz = [float(row[axis]) for axis in 'xyz']
            if [round(v, 3) for v in xyz] != original[count]:
                raise ValueError(f"HYG record {count} differs from the bundled coordinate list")
            if row['proper'] in TARGETS:
                stars.append(dict(name=row['proper'], dist=dist, spect=row['spect'],
                                  x=xyz[0], y=xyz[1], z=xyz[2]))
            # 255 denotes unknown colour. The display palette spans B−V −0.4…2.14.
            ci = 255 if not row['ci'] else min(254, max(0, round(100 * float(row['ci'])) + 40))
            absolute = min(255, max(0, round(8 * float(row['absmag'])) + 80))
            binary += struct.pack('<fffBB', *xyz, ci, absolute)
            count += 1
    if count != len(original) or count != 109400:
        raise ValueError(f"Missing HYG entries, found only {count}")
    output_dir = ROOT / 'public/catalog'
    output_dir.mkdir(exist_ok=True, parents=True)
    (output_dir / 'hyg-v41.bin').write_bytes(binary)
    (ROOT / 'src/named-stars.json').write_text(
        json.dumps(sorted(stars, key=lambda s: s['dist']), indent=2) + '\n', encoding='utf-8')
    print('HYG source SHA-256', hashlib.sha256(source.read_bytes()).hexdigest())
    print('Binary SHA-256', hashlib.sha256(binary).hexdigest())
    print(count, 'records;', len(stars), 'named stars. Absent:', TARGETS - {s['name'] for s in stars})


if __name__ == '__main__':
    pack(sys.argv[1])
