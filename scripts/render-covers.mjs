// Render the same meshes, shaders and atlas maps as the interactive model.
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
let browser;
try {
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']});
  const p=await browser.newPage();
  p.on('console',m=>{if(m.type()==='error')console.error(m.text());});
  await p.goto(server.resolvedUrls.local[0]+'catalog/observations.txt');
  const covers=await p.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js');
    const {createModel}=await import('/src/models.js');
    const r=new T.WebGLRenderer({antialias:true,alpha:true});
    r.setSize(640,384);
    const images={};
    for(const [id,x,y,z,span,split] of [
      ['earth-core',3,2.7,10,4.3,.19],
      ['sun-core',4,2,10,4.3,.25],
      ['rover',6,4,7,3.9,0],
      ['telescope',5,3,9,4.3,0],
    ]){
      const scene=new T.Scene(),c=new T.OrthographicCamera(-span*5/6,span*5/6,span/2,-span/2,.01,100);
      c.position.set(x,y,z);c.lookAt(0,0,0);
      let loaded;
      const ready=new Promise(resolve=>loaded=resolve);
      const model=createModel(id,loaded);
      if(id.endsWith('-core'))await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Texture timeout')),8000))]);
      model.explode(split);
      scene.add(model.group);
      const fill=new T.DirectionalLight(0xc2f6ff,1.7);
      fill.position.set(1,.5,6);scene.add(fill);
      r.render(scene,c);
      images[id]=r.domElement.toDataURL('image/webp',.96).split(',')[1];
      model.dispose();
    }
    r.dispose();
    return images;
  });
  for(const [name,image] of Object.entries(covers)){
    const bytes=Buffer.from(image,'base64');
    if(bytes.length<5000 || bytes.toString('ascii',8,12)!=='WEBP')throw Error(name);
    await writeFile(new URL('../public/assets/'+name+'.webp',import.meta.url),bytes);
    console.log(name,bytes.length);
  }
}finally{await browser?.close();await server.close();}
