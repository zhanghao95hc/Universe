const SNAPSHOT = 'catalog/exoplanets.json.gz';

// Keep the archive out of the viewer's initial JS and load it on demand.
// Some static servers decompress .gz responses before fetch exposes them.
export async function decodeExoplanets(buffer) {
  const bytes = new Uint8Array(buffer);
  const compressed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const stream = new Blob([bytes]).stream();
  const data = await new Response(
    compressed ? stream.pipeThrough(new DecompressionStream('gzip')) : stream,
  ).json();
  if (
    !Array.isArray(data.systems) ||
    !data.systems.length ||
    !Array.isArray(data.references) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.date)
  ) {
    throw new Error('系外行星目录格式错误');
  }
  function attachReferences(item) {
    item.limits ??= {};
    item.calculated = [];
    for (const [field, index] of Object.entries(item.refs)) {
      const citation = data.references[index];
      if (!citation) throw new Error('系外行星文献索引错误');
      item.refs[field] = citation;
      if (citation.url.endsWith('/docs/pscp_calc.html')) item.calculated.push(field);
    }
  }
  let count = 0;
  for (const host of data.systems) {
    if (!host.name || !host.planets?.length) throw new Error('系外行星系统不完整');
    attachReferences(host);
    for (const planet of host.planets) {
      attachReferences(planet);
      if (planet.stellar) attachReferences(planet.stellar);
      ++count;
    }
  }
  if (count !== data.count) throw new Error('系外行星条目数错误');
  return { date: data.date, systems: data.systems, count };
}

export async function loadExoplanets() {
  if (typeof window === 'undefined' && typeof process !== 'undefined' && process.versions?.node) {
    const fs = 'node:fs/promises';
    const { readFile } = await import(/* @vite-ignore */ fs);
    const path = '../public/' + SNAPSHOT;
    return decodeExoplanets(await readFile(new URL(/* @vite-ignore */ path, import.meta.url)));
  }
  const response = await fetch((import.meta.env?.BASE_URL ?? '/') + SNAPSHOT);
  if (!response.ok) throw new Error(`系外行星目录加载失败（${response.status}）`);
  return decodeExoplanets(await response.arrayBuffer());
}
