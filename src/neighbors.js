import {SUN_X,WORLD_PER_PC} from './stellar-data.js';

// McConnachie 2012, AJ 144:4, Table 2. Galactic coordinates in degrees;
// D_sun and its quoted error are kpc. Last two fields are art direction.
// https://arxiv.org/pdf/1204.1562
export const groupMembers=[
  ['MW','银河系',0,0,SUN_X/WORLD_PER_PC/1000,null,'spiral',16],
  ['M31','仙女座星系',121.2,-21.6,783,25,'spiral',23],
  ['M33','三角座星系',133.6,-31.3,809,22,'spiral',10],
  ['LMC','大麦哲伦云',280.5,-32.9,51,2,'cloud',5],
  ['SMC','小麦哲伦云',302.8,-44.3,64,4,'cloud',3],
  ['NGC 6822','巴纳德星系',25.4,-18.4,459,17,'cloud',2],
  ['M32','梅西耶 32',121.2,-22,805,78,'oval',1.5],
  ['M110','NGC 205',120.7,-21.1,824,27,'oval',3],
  ['NGC 185','NGC 185',120.8,-14.5,617,26,'oval',1.4],
  ['NGC 147','NGC 147',119.8,-14.3,676,28,'oval',1.6],
  ['IC 10','IC 10',119,-3.3,794,44,'cloud',1.5],
  ['IC 1613','IC 1613',129.7,-60.6,755,42,'cloud',2],
  ['Scl','玉夫座矮星系',287.5,-83.2,86,6,'oval',.9],
  ['For','天炉座矮星系',237.1,-65.7,147,12,'oval',1.6],
  ['Leo I','狮子座 I',226,49.1,254,15,'oval',.8],
  ['Leo A','狮子座 A',196.9,52.4,798,44,'cloud',1],
  ['Phoenix','凤凰座矮星系',272.2,-68.9,415,19,'cloud',.8],
  ['WLM','沃尔夫–伦德马克–梅洛特星系',75.9,-73.6,933,34,'cloud',1.5],
  ['Tucana','杜鹃座矮星系',322.9,-47.4,887,49,'oval',.6],
  ['Cetus','鲸鱼座矮星系',101.5,-72.9,755,24,'oval',.9],
  ['Peg','飞马座不规则星系',94.8,-43.6,920,30,'cloud',1.4],
].map(([id,name,l,b,d,error,kind,radius])=>({id,name,l,b,d,error,kind,radius}));

// Heliocentric, using the same handedness as stellar-data.js.
export function toGroup({l,b,d}){
  const rad=Math.PI/180, plane=d*Math.cos(b*rad);
  return [-plane*Math.cos(l*rad),d*Math.sin(b*rad),plane*Math.sin(l*rad)];
}

// Circular test-particle orbit, in solar masses, AU and Julian years.
// Luminosity is a separate input, not inferred from stellar mass.
export function experiment(mass,au,luminosity){
  if(![mass,au,luminosity].every(v=>Number.isFinite(v)&&v>0))
    throw new RangeError('物理参数必须为正数');
  return {period:Math.sqrt(au**3/mass),flux:luminosity/au**2};
}
