// Only the opt-in update dialog contacts the repository. Stored data is always
// decoded and revalidated locally before it can replace the bundled catalog.
export const archiveURL = 'https://raw.githubusercontent.com/zhanghao95hc/Universe/main/public/catalog/exoplanets.json.gz';
export const maxDownload = 8 * 1024 * 1024;
export async function readLimited(stream, limit) {
  const reader = stream.getReader();
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw Error('星表文件过大');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return new Blob(chunks).arrayBuffer();
}

const sources = new Set(['doi.org','ui.adsabs.harvard.edu','exoplanetarchive.ipac.caltech.edu',
  'exofop.ipac.caltech.edu','vizier.u-strasbg.fr','www.nature.com','scixplorer.org']);
const required = (ok) => { if (!ok) throw Error('星表字段或来源校验失败'); };
const word = (s) => typeof s === 'string' && s.length <= 256 && s.trim() && !/[<>\u0000-\u001f]/.test(s);
const record = x => x != null && typeof x === 'object' && !Array.isArray(x);
const hostFields = ['name','ra','dec','dist','teff','radius','mass','spect','age','snum','hip','hd'];
const planetFields = ['name','letter','period','au','e','inc','radius','mass','massType','temp','flux','year','method'];
const textFields = new Set(['name','spect','hip','hd','letter','massType','method']);
function fields(row, keys, references, extra) {
  required(record(row) && word(row.name) && record(row.refs));
  for (const key of Object.keys(row)) {
    required(keys.includes(key) || key === 'limits' || key === 'refs' || key === extra);
  }
  for (const key of keys) {
    const v = row[key];
    required(v == null || (textFields.has(key) ? word(v) : Number.isFinite(v) && Math.abs(v) <= 1e12));
  }
  if (row.limits != null) {
    required(record(row.limits));
    for (const k of Object.keys(row.limits)) {
      const v = row.limits[k];
      required(keys.includes(k) && (v===1 || v===-1));
    }
  }
  for (const k of Object.keys(row.refs)) {
    const i = row.refs[k];
    required((keys.includes(k) || k==='discovery') && Number.isInteger(i) && i>=0 && i<references.length);
  }
  for (const k of ['dist','period','au','mass','radius']) required(row[k] == null || row[k] > 0);
  if (keys === hostFields) {
    required(row.ra == null || row.ra >= 0 && row.ra < 360);
    required(row.dec == null || Math.abs(row.dec) <= 90);
  } else {
    required(row.e == null || row.e >= 0 && row.e < 1);
    required(word(row.letter) && word(row.method) && Number.isInteger(row.refs.discovery));
  }
}

export function validateSnapshot(data) {
  const {systems,references,date,count} = data;
  required(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10) === date);
  required(Array.isArray(systems) && systems.length > 0 && systems.length<=50000 &&
    Array.isArray(references) && references.length<=100000);
  for (const ref of references) {
    required(word(ref.title) && typeof ref.url === 'string' && ref.url.length <= 2048);
    const u = new URL(ref.url);
    required(['http:','https:'].includes(u.protocol) && !u.port && !u.username && !u.password && sources.has(u.hostname));
  }
  const hosts = new Set(), planets = new Set();
  for (const h of systems) {
    fields(h,hostFields,references,'planets');
    required(!hosts.has(h.name) && Array.isArray(h.planets) && h.planets.length && h.planets.length<=128);
    hosts.add(h.name);
    for (const p of h.planets) {
      fields(p,planetFields,references,'stellar');
      required(!planets.has(p.name));
      planets.add(p.name);
      if (p.stellar) {
        fields(p.stellar,hostFields,references);
        required(p.stellar.name === h.name);
      }
    }
  }
  required(planets.size === count);
}

// Apply only to imported snapshots, so a bad system clock cannot disable bundled data.
export function checkUpdate(data, atlas, now = Date.now()) {
  const ceiling = Math.max(now, Date.parse(atlas?.bundledDate || atlas?.date || '') || 0) + 86400000;
  if (Date.parse(data.date)>ceiling) throw Error('future');
  if (atlas && (data.count < atlas.count * .8 || data.systems.length < atlas.all.length * .8)) throw Error('incomplete');
}

// A committed transaction is the single activation point. Never clear the
// previous file while an incoming file is still being parsed or previewed.
export async function catalogSlot(action = 'read', bytes) {
  const db = await new Promise((resolve,reject) => {
    const req = indexedDB.open('nexus-catalog',1);
    req.onupgradeneeded = () => req.result.createObjectStore('snapshots');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('snapshots',action==='read'?'readonly':'readwrite');
      const store = tx.objectStore('snapshots');
      const req = action==='read' ? store.get('exo') :
        action==='install' ? store.put(bytes,'exo') : store.delete('exo');
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
