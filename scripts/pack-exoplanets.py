"""Fetch and verify NASA Exoplanet Archive PSCompPars. Python 3.9+ and curl."""
from argparse import ArgumentParser
import csv
from datetime import date
import gzip
import hashlib
from html import unescape
import json
import math
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
TAP = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync'
HOST = {
    'name': 'hostname', 'ra': 'ra', 'dec': 'dec', 'dist': 'sy_dist',
    'teff': 'st_teff', 'radius': 'st_rad', 'mass': 'st_mass', 'spect': 'st_spectype',
    'age': 'st_age', 'snum': 'sy_snum', 'hip': 'hip_name', 'hd': 'hd_name',
}
PLANET = {
    'name': 'pl_name', 'letter': 'pl_letter', 'period': 'pl_orbper',
    'au': 'pl_orbsmax', 'e': 'pl_orbeccen', 'inc': 'pl_orbincl',
    'radius': 'pl_rade', 'mass': 'pl_bmasse', 'massType': 'pl_bmassprov',
    'temp': 'pl_eqt', 'flux': 'pl_insol', 'year': 'disc_year', 'method': 'discoverymethod',
}
STRINGS = {'name', 'letter', 'massType', 'method', 'hip', 'hd', 'spect'}
LIMITS = ['pl_orbper', 'pl_orbsmax', 'pl_orbeccen', 'pl_orbincl', 'pl_rade',
          'pl_bmasse', 'pl_eqt', 'pl_insol', 'sy_dist', 'st_teff', 'st_rad',
          'st_mass', 'st_age']
FIELDS = list(HOST.values()) + list(PLANET.values()) + [k + 'lim' for k in LIMITS]
SOURCES = ['pl_name', 'disc_refname'] + [k + '_reflink' for k in LIMITS + ['st_spectype']]


def query(sql, output):
    subprocess.run(['curl', '-fsSL', '--compressed', '--retry', '2', '--max-time', '150',
                    '-G', '--data-urlencode', 'query=' + sql, '--data-urlencode', 'format=csv',
                    TAP, '-o', str(output)], check=True)


def rows(path, required):
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        if not required.issubset(reader.fieldnames or []):
            raise ValueError(f'Unexpected TAP response, inspect {path}')
        return list(reader)


def number(raw):
    if raw == '':
        return None
    value = float(raw)
    if not math.isfinite(value):
        raise ValueError(f'Invalid archive number {raw}')
    return int(value) if value.is_integer() else value


def pack(folder, when, expected):
    data = rows(folder / 'full.csv', set(FIELDS))
    refs = rows(folder / 'refs.csv', set(SOURCES))
    sources = {r['pl_name']: r for r in refs}
    names = {r['pl_name'] for r in data}
    if (not expected or len(data) != expected or len(names) != expected or
            len(refs) != expected or names != set(sources) or '' in names):
        raise ValueError('TAP count, names or references disagree. Retry with a fresh snapshot.')

    citations = {}

    def source_id(anchor):
        # Store only readable citation text and a validated address, never raw HTML.
        match = re.search(r'href=([^\s>]+)[^>]*>(.*?)</a>', anchor, re.I)
        if not match:
            raise ValueError(f'Unexpected reference {anchor}')
        link = urljoin(TAP, unescape(match.group(1).strip("'\x22")))
        if urlsplit(link).scheme not in ('http', 'https'):
            raise ValueError(f'Unexpected citation URL {link}')
        title = unescape(re.sub('<[^>]*>', '', match.group(2))).strip()
        return citations.setdefault((title, link), len(citations))

    def record(row, fields):
        refs = sources[row['pl_name']]
        result, limits, ids = {}, {}, {}
        for key, col in fields.items():
            raw = row[col]
            result[key] = (unescape(raw).strip() or None) if key in STRINGS else number(raw)
            if result[key] is None:
                continue
            flag = number(row.get(col + 'lim', ''))
            if flag:
                if flag not in (-1, 1):
                    raise ValueError(f'Unknown limit code {flag}')
                limits[key] = flag
            if ref := refs.get(col + '_reflink'):
                ids[key] = source_id(ref)
        if fields is PLANET:
            ids['discovery'] = source_id(refs['disc_refname'])
        result['refs'] = ids
        if limits:
            result['limits'] = limits
        return result

    systems = {}
    for row in sorted(data, key=lambda r: (r['hostname'], r['pl_name'])):
        star = record(row, HOST)
        planet = record(row, PLANET)
        host = systems.setdefault(star['name'], {**star, 'planets': []})
        # One system may cite different stellar analyses for different planets.
        # Retain each discrepant field in that planet's stellar override and
        # keep the first non-empty value per field for the host-level display.
        for key in HOST:
            if host[key] is None and star[key] is not None:
                host[key] = star[key]
                if key in star['refs']:
                    host['refs'][key] = star['refs'][key]
                if key in star.get('limits', {}):
                    host.setdefault('limits', {})[key] = star['limits'][key]
        if any(host[k] != star[k] for k in ('ra', 'dec', 'dist')):
            raise ValueError(f"Inconsistent coordinates for {host['name']}")
        planet['stellar'] = star
        host['planets'].append(planet)
    for host in systems.values():
        common = {key: value for key, value in host.items() if key != 'planets'}
        for planet in host['planets']:
            if planet['stellar'] == common:
                del planet['stellar']

    result = dict(date=when, count=len(data), systems=list(systems.values()),
                  references=[{'title': t, 'url': u} for t, u in citations])
    payload = json.dumps(result, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    blob = gzip.compress(payload, compresslevel=9, mtime=0)
    output = ROOT / 'public/catalog/exoplanets.json.gz'
    output.parent.mkdir(exist_ok=True, parents=True)
    staged = output.with_suffix('.tmp')
    staged.write_bytes(blob)
    staged.replace(output)
    print(when, len(data), 'planets,', len(systems), 'hosts,',
          sum(s['dist'] is None for s in systems.values()), 'without distance,',
          len(blob), 'bytes, SHA256', hashlib.sha256(blob).hexdigest())


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, help='Reuse full.csv, refs.csv, count.csv from a saved query')
    parser.add_argument('--date', type=date.fromisoformat, help='Original retrieval date of saved data')
    args = parser.parse_args()
    if bool(args.input) != bool(args.date):
        parser.error('For a saved snapshot provide --input and --date together')
    with TemporaryDirectory() as temp:
        directory = args.input or Path(temp)
        if not args.input:
            for columns, filename in [(FIELDS, 'full.csv'), (SOURCES, 'refs.csv')]:
                query(f"select {','.join(columns)} from pscomppars order by hostname,pl_name",
                      directory / filename)
            query('select count(*) as total from pscomppars', directory / 'count.csv')
        total = int(rows(directory / 'count.csv', {'total'})[0]['total'])
        pack(directory, (args.date or date.today()).isoformat(), total)
