let request;
export function lookupErrors(planet,date) {
  request??=fetch('/catalog/errors.json.gz').then(async r=>{
    if(!r.ok) throw Error();
    const bytes=new Uint8Array(await r.arrayBuffer());
    const stream=new Blob([bytes]).stream();
    return new Response(bytes[0]===31?stream.pipeThrough(new DecompressionStream('gzip')):stream).json();
  }).catch(()=>null);
  return request.then(data=>data?.date===date ? data.values[planet.name] : null);
}
