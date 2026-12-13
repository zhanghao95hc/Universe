export function downloadBlob(blob,name) {
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

// Record only the 3D buffer. Never open a microphone, camera or screen stream.
// Chromium can return black frames when captureStream samples a discarded
// WebGL buffer. Submit each rendered frame explicitly, with its own timestamp.
export function recorder(canvas,host,notify,invalidate){
  const stop=document.createElement('button');
  stop.id='stopCapture';stop.hidden=true;host.append(stop);
  let active,clock,loading=false,disposed=false;
  function frame(now){
    const s=active;
    if(!s || s.pending || now-s.last<1000/30 || !canvas.width || !canvas.height)return;
    const {ctx,source}=s,w=ctx.canvas.width,h=ctx.canvas.height;
    const scale=Math.min(w/canvas.width,h/canvas.height);
    const cw=canvas.width*scale,ch=canvas.height*scale;
    ctx.fillStyle='#020610';ctx.fillRect(0,0,w,h);
    ctx.drawImage(canvas,(w-cw)/2,(h-ch)/2,cw,ch);
    s.last=now;
    const first=s.origin===undefined;
    s.origin??=now;
    s.pending=source.add((now-s.origin)/1000,1/30).then(()=>{
      // Exclude encoder setup time from the recording, even on a cold start.
      if(first && s===active){
        s.origin=performance.now();
        s.last=s.origin;
        stop.disabled=false;
        invalidate();
      }
    }).catch(()=>{
      s.failed=true;
      if(active===s)finish();
    }).finally(()=>{s.pending=null;});
  }
  async function finish(save=true) {
    const s=active;
    if(!s)return;
    active=null;
    clearInterval(clock);stop.hidden=true;loading=true;
    try{
      await s.pending;
      if(!save || s.failed || !Number.isFinite(s.origin)){
        await s.output.cancel();
        if(save)notify('录制没有取得可用画面');
        return;
      }
      const duration=Math.min(120,(performance.now()-s.origin)/1000);
      if(duration>(s.last-s.origin)/1000+.04)await s.source.add(duration,1/30);
      await s.output.finalize();
      const buffer=s.output.target.buffer;
      if(!buffer?.byteLength)throw Error();
      if(!disposed){
        downloadBlob(new Blob([buffer],{type:'video/webm'}),'Universe-'+Date.now()+'.webm');
        notify('已生成 WebM · 仅含三维画面');
      }
    }catch{if(!disposed)notify('视频导出失败，请降低画质重试');}
    finally{loading=false;}
  }
  stop.onclick=()=>finish();
  async function start(){
    if(active||loading)return notify('录制进行中，请先结束录制');
    loading=true;
    try{
      const {CanvasSource,WebMOutputFormat,Output,BufferTarget}=await import('mediabunny');
      if(disposed)return;
      const target=document.createElement('canvas');
      const ratio=Math.min(1,1920/canvas.width,1080/canvas.height);
      target.width=2*Math.floor(canvas.width*ratio/2);target.height=2*Math.floor(canvas.height*ratio/2);
      const ctx=target.getContext('2d',{alpha:false});
      if(!ctx||!target.width||!target.height||!window.VideoEncoder)throw Error();
      const output=new Output({format:new WebMOutputFormat(),target:new BufferTarget()});
      const source=new CanvasSource(target,{codec:'vp8',bitrate:6000000,latencyMode:'realtime',keyFrameInterval:2});
      output.addVideoTrack(source);
      await output.start();
      if(disposed)return await output.cancel();
      active={source,ctx,output,last:-Infinity};
      stop.disabled=true;
      stop.textContent='正在准备编码器…';
      invalidate();
      function tick(){
        if(stop.disabled)return;
        const seconds=Math.floor((performance.now()-active.origin)/1000);
        if(seconds>=120)return finish();
        stop.textContent='● 停止录制　'+seconds+' / 120 秒';
        if(!document.hidden)invalidate();
      }
      stop.hidden=false;clock=setInterval(tick,250);
    }catch{notify('当前环境不支持 WebM 录制');}
    finally{loading=false;}
  }
  return {frame,start,dispose(){disposed=true;finish(false);stop.remove();}};
}
