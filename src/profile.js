import {downloadBlob} from './recording.js';
const modes=new Set(['sky','deep','solar','catalog','overview','reactor','telescope','satellite','rover','earth-core','sun-core','atom']);
const key='universe.itinerary.v1';
const clean=(v,max=96)=>typeof v==='string'?v.trim().slice(0,max):'';
export function profileEntry(row){
  const a=row?.address,name=clean(row?.name);
  if(!name || !modes.has(a?.mode))throw Error('位置无效');
  const address={mode:a.mode};
  if(a.name)address.name=clean(a.name);
  for(const field of ['system','focus','id','date'])if(a[field]!=null){
    if(typeof a[field]!=='string' || a[field].length>120)throw Error('地址无效');
    address[field]=a[field];
  }
  if(a.date===null)address.date=null;
  if(a.mode==='solar'){
    address.system??=null;
    address.focus??=null;
  }
  if(a.mode==='sky' && !/^[A-Za-z]{3}$/.test(a.id||''))throw Error('星座无效');
  if(a.mode==='deep' && !/^deep:M\d{1,3}$/.test(a.id||''))throw Error('深空编号无效');
  for(const field of ['depth','moons','habitable'])if(typeof a[field]==='boolean')address[field]=a[field];
  if(['teaching','physical','display'].includes(a.scale))address.scale=a.scale;
  for(const field of ['hip','days','explode'])if(Number.isFinite(a[field]) && Math.abs(a[field])<1e9)address[field]=a[field];
  const vec=p=>Array.isArray(p)&&p.length===3&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<1e6);
  if(a.camera){
    const {eye,target,zoom,origin}=a.camera;
    if(!vec(eye)||!vec(target)||!Number.isFinite(zoom)||zoom<=0||zoom>10000||eye.every((n,i)=>n===target[i]))throw Error('镜头无效');
    address.camera={eye,target,zoom};
    if(vec(origin))address.camera.origin=origin;
  }
  if(vec(a.lock?.point))address.lock={point:a.lock.point,id:clean(a.lock.id)||null};
  if(a.sky && a.mode==='sky' && vec(a.sky.target) && Array.isArray(a.sky.q)&&a.sky.q.length===4 && a.sky.q.every(Number.isFinite)){
    const {q,target,distance,fov,art,bounds,systems}=a.sky;
    address.sky={id:address.id,hip:address.hip,depth:address.depth,q,target,distance,fov,art:!!art,bounds:!!bounds,systems:!!systems};
  }
  if(a.display){
    address.display={};
    for(const k of ['labels','skyLines','wireframe','autoRotate','playing','orbits','reverse','deep','coverage','gaia'])if(typeof a.display[k]==='boolean')address.display[k]=a.display[k];
    if(typeof a.display.rate==='string')address.display.rate=clean(a.display.rate,16);
  }
  return {address,name,view:!!row.view,note:clean(row.note,240)};
}
export function parseProfile(data){
  if(!data || data.format!=='Universe-1' || !Array.isArray(data.favorites) || !Array.isArray(data.route)
      ||data.favorites.length>200||data.route.length>32)throw Error('档案格式无效');
  return {favorites:data.favorites.map(profileEntry),route:data.route.map(profileEntry)};
}
export function createProfile(dialog,book,storage,refresh,note){
  const root=document.createElement('details');
  root.id='personal';
  root.innerHTML='<summary>个人路线与备份</summary><button id="routePlay">播放路线</button><button id="saveProfile">导出档案</button>'+
  '<button id="loadProfile">合并档案</button><input id="personalFile" type="file" accept=".json" hidden><p>在收藏旁点「加入路线」，按顺序添加最多 32 站。导出含收藏与路线，不含摄像头数据和浏览记录。</p><ol></ol>';
  dialog.querySelector('.lb-query').after(root);
  const get=id=>root.querySelector('#'+id);
  const list=root.querySelector('ol');
  let route=[];
  try{route=parseProfile({format:'Universe-1',favorites:[],route:JSON.parse(storage.getItem(key)||'[]')}).route;}catch{}
  function save(){
    try{storage.setItem(key,JSON.stringify(route));}catch{note('存储受限，请导出备份');}
  }
  function show(){
    get('routePlay').disabled=!route.length;
    root.querySelector('summary').textContent='个人路线与备份 · '+route.length+' 站';
    list.replaceChildren();
    route.forEach((stop,i)=>{
      const li=document.createElement('li'),input=document.createElement('input');
      input.value=stop.note;input.maxLength=240;input.placeholder='输入这一站的讲解';
      input.setAttribute('aria-label',stop.name+'讲解');
      input.oninput=()=>{stop.note=input.value;save();};
      li.append(stop.name,input);
      for(const [name,offset] of [['上移',-1],['下移',1],['移除',0]]){
        const b=document.createElement('button');
        b.textContent=name;b.disabled=offset && !route[i+offset];
        b.onclick=()=>{route.splice(i,1);if(offset)route.splice(i+offset,0,stop);save();show();};
        li.append(b);
      }
      list.append(li);
    });
  }
  function play(){
    if(!route.length)return;
    dialog.close();
    dialog.dispatchEvent(new CustomEvent('routeplay',{detail:{name:'我的路线',stops:route.map(s=>[structuredClone(s.address),s.name,s.note||'旋转视角，自由观察这一站。'])}}));
  }
  get('routePlay').onclick=play;
  get('saveProfile').onclick=()=>{
    const data={format:'Universe-1',favorites:book.records.favorites,route};
    downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'Universe-profile.json');
  };
  const file=get('personalFile');
  get('loadProfile').onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files[0];file.value='';
    if(!f)return;
    try{
      if(f.size>1500000)throw Error();
      const p=parseProfile(JSON.parse(await f.text()));
      const signatures=new Set(book.records.favorites.map(row=>JSON.stringify(profileEntry(row))));
      const incoming=p.favorites.filter(row=>!book.find(row) && !signatures.has(JSON.stringify(row)));
      const steps=p.route.filter(row=>!route.some(s=>JSON.stringify(s)===JSON.stringify(row)));
      if(incoming.length+book.records.favorites.length>200 || steps.length+route.length>32)return note('容量不足，未合并');
      for(const row of incoming.reverse())book.add(row);
      route.push(...steps);save();show();refresh();
      note('已合并 '+incoming.length+' 个收藏、'+steps.length+' 站');
    }catch{note('档案无效，未合并');}
  };
  show();
  return {add(row){
    if(route.length>=32)return note('路线最多 32 站');
    try{route.push(profileEntry(row));save();show();root.open=true;}
    catch{note('暂不能保存此站');}
  }};
}
