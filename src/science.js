import * as T from 'three';
export const AU_KM=149597870.7;
export const PC_AU=648000/Math.PI;

// Kopparapu et al. 2014, Table 1. One Earth mass, single-star flux only.
export function zone(host) {
  if (!host) return [1/Math.sqrt(1.107),1/Math.sqrt(.356)];
  if (!(host.teff>=2600 && host.teff<=7200 && host.radius>0) ||
      host.snum!==1 || host.limits?.radius || host.limits?.teff) return null;
  const t=host.teff-5780;
  const edge=(s,a,b,c,d)=>host.radius*(host.teff/5772)**2/Math.sqrt(s+t*(a+t*(b+t*(c+t*d))));
  return [edge(1.107,1.332e-4,1.58e-8,-8.308e-12,-1.931e-15),
    edge(.356,6.171e-5,1.698e-9,-3.198e-12,-5.575e-16)];
}
export function solve(mean,e) {
  const m=T.MathUtils.euclideanModulo(mean,2*Math.PI);
  let lo=0,hi=2*Math.PI;
  for(let i=0;i<40;i++){
    const a=(lo+hi)/2;
    if (a-e*Math.sin(a)<m) lo=a; else hi=a;
  }
  return (lo+hi)/2;
}
export function knownOrbit(p) {
  return p.au>0 && Number.isFinite(p.e) && p.e>=0 && p.e<1 && !p.limits?.au && !p.limits?.e;
}
export function zoneFraction(p,edges) {
  if(!edges || !knownOrbit(p)) return null;
  if(!p.e) return Number(p.au>=edges[0] && p.au<=edges[1]);
  function fraction(r) {
    const E=Math.acos(T.MathUtils.clamp((1-r/p.au)/p.e,-1,1));
    return (E-p.e*Math.sin(E))/Math.PI;
  }
  return fraction(edges[1])-fraction(edges[0]);
}
export function separation(h1,h2) {
  const angle=(h)=>new T.Vector3().setFromSphericalCoords(1,T.MathUtils.degToRad(90-h.dec),T.MathUtils.degToRad(h.ra));
  return {
    pc:h1.position && h2.position?h1.position.distanceTo(h2.position)*6250/3.26156:null,
    angle:[h1.ra,h1.dec,h2.ra,h2.dec].every(Number.isFinite)?T.MathUtils.radToDeg(angle(h1).angleTo(angle(h2))):null,
  };
}
export const scales=['display','teaching','physical'];
export function extent(planets) {
  return Math.max(.001,...planets.filter(knownOrbit).map(p=>p.au*(1+p.e)));
}
export function zoneMesh(edges,unit) {
  const ring=new T.Mesh(new T.RingGeometry(edges[0]*unit,edges[1]*unit,192),
    new T.MeshBasicMaterial({color:0x43eba4,opacity:.19,transparent:true,depthWrite:false,side:T.DoubleSide}));
  ring.rotation.x=-Math.PI/2;
  ring.raycast=()=>{};
  return ring;
}

// Relative orbit from Doyle et al. 2011. Coplanar display and illustrative epoch.
export function binaryAt(days) {
  const e=.15944, E=solve(2*Math.PI*days/41.07922,e);
  const relative=new T.Vector3(Math.cos(E)-e,0,-Math.sin(E)*Math.sqrt(1-e*e)).multiplyScalar(.22431);
  const q=.20255/(.6897+.20255);
  return [relative.clone().multiplyScalar(-q),relative.multiplyScalar(1-q)];
}
