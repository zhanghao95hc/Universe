export const packages=[
  ['Windows-x64-Setup.exe','Windows 安装版','win32-x64'],
  ['Windows-x64.zip','Windows 便携版','portable'],
  ['macOS-arm64.zip','Mac · Apple 芯片','darwin-arm64'],
  ['macOS-x64.zip','Mac · Intel','darwin-x64'],
];
const base='https://github.com/zhanghao95hc/Universe/releases/download/';

export function installers(tag){
  if(!/^v\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(tag))throw Error('未知版本');
  return packages.map(([suffix,label,target])=>{
    const name='Universe-'+tag.slice(1)+'-'+suffix;
    return {name,label,target,url:base+tag+'/'+name};
  });
}

export function available(release,target){
  if(release.prerelease||release.draft)return [];
  const assets=Array.isArray(release.assets)?release.assets:[];
  const links=[];
  for(const entry of installers(release.tag_name)){
    const asset=assets.find(a=>a?.name===entry.name && a.browser_download_url===entry.url &&
      a.state==='uploaded' && Number.isSafeInteger(a.size) && a.size>0);
    if(!asset)continue;
    const hash=/^sha256:[a-f0-9]{64}$/i.test(asset.digest)?asset.digest.slice(7).toLowerCase():null;
    links.push({...entry,hash,size:asset.size,match:target===entry.target});
  }
  return links.sort((a,b)=>Number(b.match)-Number(a.match));
}

export async function checkFile(file,entry){
  if(!entry.hash||file.size!==entry.size||file.size>512*1024*1024)return false;
  const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  const actual=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  return actual===entry.hash;
}

export function releaseText(tag){
  const heading='## 选择适合设备的桌面版';
  const links=installers(tag).map(a=>'- ['+a.label+']('+a.url+')');
  return [heading,'',...links,'',
    '请先查阅[中文说明]('+base+tag+'/Universe-Quickstart-zh-CN.txt)，核对 [SHA-256]('+base+tag+'/SHA256SUMS.txt)。',
    'Windows 未签名，macOS 使用临时签名，未经 Apple 公证。',''].join('\n');
}
