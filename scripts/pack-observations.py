"""Build the optional Gaia DR3 sectors and NASA uncertainty sidecar. See public/catalog/observations.txt."""
import csv, gzip, json, math, struct, sys
from pathlib import Path
from collections import defaultdict
from hashlib import sha256

root = Path(__file__).resolve().parents[1]
catalog = root / 'public/catalog'

def errors(file):
    base = json.loads(gzip.decompress((catalog/'exoplanets.json.gz').read_bytes()))
    by_name = {p['name']:p for h in base['systems'] for p in h['planets']}
    result = {}
    fields = dict(radius='pl_rade',mass='pl_bmasse',e='pl_orbeccen',au='pl_orbsmax',period='pl_orbper')
    with open(file, encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f):
            p = by_name.get(row['pl_name'])
            if not p: continue
            for field, col in fields.items():
                value, hi, lo = [row[col+k] for k in ('','err1','err2')]
                if not all([value,hi,lo]) or p.get(field) != float(value) or p.get('limits',{}).get(field): continue
                hi, lo = float(hi), float(lo)
                if 0 <= hi < math.inf and -math.inf < lo <= 0 and hi-lo > 0:
                    result.setdefault(p['name'],{})[field] = [float(value), hi, lo]
    out = dict(date=base['date'],values=result)
    (catalog/'errors.json.gz').write_bytes(gzip.compress(json.dumps(out,sort_keys=True,separators=(',',':')).encode(),mtime=0))
    print(len(result),'planets with',sum(map(len,result.values())),'uncertainties')

def gaia(files):
    cells = defaultdict(bytearray)
    seen = set()
    for file in files:
        with open(file, encoding='utf-8-sig', newline='') as f:
            for row in csv.DictReader(f):
                ident = int(row['source_id'])
                if ident in seen: raise ValueError('Duplicate Gaia source')
                seen.add(ident)
                ra, dec = (math.radians(float(row[k])) for k in ('ra','dec'))
                r = 1000/float(row['parallax'])
                g = float(row['phot_g_mean_mag'])
                if not (0 < r < 500 and g > 11 and abs(dec)<=math.pi/2): raise ValueError(row)
                x,y,z = r*math.cos(dec)*math.cos(ra),r*math.cos(dec)*math.sin(ra),r*math.sin(dec)
                # Galactic coordinates relative to the Sun. Quantization below 0.004 pc.
                pos = (-(-.0548755604*x-.8734370902*y-.4838350155*z),
                       -.867666149*x-.1980763734*y+.4559837762*z,
                       .4941094279*x-.44482963*y+.7469822445*z)
                key=tuple(math.floor(v/250) for v in pos)
                offset=[min(65535,round((v-k*250)*65535/250)) for v,k in zip(pos,key)]
                color = 255 if not row['bp_rp'] else max(0,min(254,round(40+float(row['bp_rp'])*44)))
                cells[key].extend(struct.pack('<HHHBB',*offset,color, min(255,round(g*10))))
    if len(seen) < 1000000: raise ValueError('Incomplete DR3 sample')
    folder = catalog/'gaia'
    folder.mkdir(exist_ok=True)
    manifest = dict(source='Gaia DR3',count=len(seen),cells=[])
    for key in sorted(cells):
        buf = cells[key]
        file = '_'.join(map(str,key))+'.bin'
        (folder/file).write_bytes(buf)
        manifest['cells'].append(dict(key=key,count=len(buf)//8,sha256=sha256(buf).hexdigest()))
    (folder/'index.json').write_text(json.dumps(manifest,indent=1)+'\n')
    print(len(seen),'Gaia sources in',len(cells),'cells')

if __name__=='__main__':
    if sys.argv[1]=='errors': errors(sys.argv[2])
    else: gaia(sys.argv[2:])
