"""Reattach exact Gaia DR3 identifiers to existing tiles, in their verified record order."""
import csv
import gzip
import hashlib
import json
import math
import struct
import sys
from collections import defaultdict
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'public/catalog'
gaia = root / 'gaia'
index = json.loads((gaia / 'index.json').read_text('utf8'))
hosts = {h['name'] for h in json.loads(gzip.decompress((root/'exoplanets.json.gz').read_bytes()))['systems']}
mapping = defaultdict(set)
with open(sys.argv[1], encoding='utf-8-sig') as stream:
    for row in csv.DictReader(stream):
        if row['hostname'] in hosts:
            mapping[int(row['gaia_dr3_id'].split()[-1])].add(row['hostname'])

tiles = {tuple(c['key']): (gaia / ('_'.join(map(str,c['key']))+'.bin')).read_bytes() for c in index['cells']}
records = defaultdict(bytearray)
for file in sys.argv[2:]:
    with open(file, encoding='utf-8-sig') as stream:
        for row in csv.DictReader(stream):
            ident = int(row['source_id'])
            ra,dec = (math.radians(float(row[k])) for k in ('ra','dec'))
            r = 1000/float(row['parallax'])
            x,y,z = r*math.cos(dec)*math.cos(ra), r*math.cos(dec)*math.sin(ra), r*math.sin(dec)
            pos = (.0548755604*x+.8734370902*y+.4838350155*z,
                   -.867666149*x-.1980763734*y+.4559837762*z,
                   .4941094279*x-.44482963*y+.7469822445*z)
            key = tuple(math.floor(v/250) for v in pos)
            offset = [min(65535,round((v-k*250)*65535/250)) for v,k in zip(pos,key)]
            i = len(records[key])
            if struct.unpack_from('<HHH',tiles[key],i)!=tuple(offset):
                raise ValueError('Wrong CSV order or different Gaia query')
            records[key].extend(struct.pack('<Q',ident))

ids = b''.join(records[k] for k in tiles)
if any(len(tiles[k])!=len(records[k]) for k in tiles):
    raise ValueError('Missing DR3 data')
lookup = {num:i for i,(num,) in enumerate(struct.iter_unpack('<Q',ids))}
if len(lookup)!=index['count']:
    raise ValueError('Duplicate source')
links = {k:next(iter(v)) for k,v in sorted(mapping.items()) if len(v)==1 and k in lookup}
meta = dict(count=len(lookup),sha256=hashlib.sha256(ids).hexdigest(),links=links)
(root/'gaia-sources.bin').write_bytes(ids)
(root/'gaia-sources.json').write_bytes((json.dumps(meta,ensure_ascii=False,indent=2)+'\n').encode('utf8'))
print(len(lookup),'unique DR3 source IDs;',len(links),'unambiguous matches')
