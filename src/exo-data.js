import { catalogSlot, readLimited, validateSnapshot } from './catalog-store.js';
const SNAPSHOT = 'catalog/exoplanets.json.gz';

// Keep the archive out of the viewer's initial JS and load it on demand.
// Some static servers decompress .gz responses before fetch exposes them.
export async function decodeExoplanets(buffer) {
  const bytes = new Uint8Array(buffer);
  const compressed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const stream = new Blob([bytes]).stream();
  const content = await readLimited(compressed ? stream.pipeThrough(new DecompressionStream('gzip')) : stream, 32*1024*1024);
  const data = JSON.parse(new TextDecoder('utf-8',{ fatal: true }).decode(content));
  // Give pending input a turn between parsing the archive and validating its
  // thousands of rows. Nothing is exposed to the viewer until validation ends.
  await globalThis.scheduler?.yield?.();
  validateSnapshot(data);
  function attachReferences(item) {
    item.limits ??= {};
    item.calculated = [];
    for (const field of Object.keys(item.refs)) {
      const citation = data.references[item.refs[field]];
      item.refs[field] = citation;
      if (citation.url.endsWith('/docs/pscp_calc.html')) item.calculated.push(field);
    }
  }
  for (const host of data.systems) {
    attachReferences(host);
    for (const planet of host.planets) {
      attachReferences(planet);
      if (planet.stellar) attachReferences(planet.stellar);
    }
  }
  return { date: data.date, systems: data.systems, count:data.count };
}

export async function loadExoplanets() {
  if (typeof window === 'undefined' && typeof process !== 'undefined' && process.versions?.node) {
    const fs = 'node:fs/promises';
    const { readFile } = await import(/* @vite-ignore */ fs);
    const path = '../public/' + SNAPSHOT;
    return decodeExoplanets(await readFile(new URL(/* @vite-ignore */ path, import.meta.url)));
  }
  const packaged = async () => {
    const response = await fetch((import.meta.env?.BASE_URL ?? '/') + SNAPSHOT);
    if (!response.ok) throw new Error(`系外行星目录加载失败（${response.status}）`);
    return decodeExoplanets(await response.arrayBuffer());
  };
  const installed = async () => {
    const bytes = await catalogSlot();
    if (bytes) return decodeExoplanets(bytes);
  };
  const [base,local] = await Promise.allSettled([packaged(),installed()]);
  const builtin = base.value, saved = local.value;
  const useSaved = saved && Date.parse(saved.date) <= Math.max(Date.now(),Date.parse(builtin?.date)||0)+86400000 && (!builtin || saved.date > builtin.date);
  if (!builtin && !useSaved) throw base.reason;
  return { ...(useSaved ? saved : builtin), installed:!!useSaved, stored:!!saved, bundledDate:builtin?.date };
}
