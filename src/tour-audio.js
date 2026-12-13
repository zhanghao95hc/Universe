// No cloud voices or speech requests. Captions remain available on every stop.
export function tourAudio(menu) {
  const speech=window.speechSynthesis;
  const speak=menu.querySelector('#tourVoice'), chime=menu.querySelector('#tourChime');
  const note=menu.querySelector('#tourAudioNote');
  let context,current;
  const local=()=>speech?.getVoices()?.find(v=>v.localService && /^zh[-_](CN|Hans)/i.test(v.lang));
  function refresh(){
    speak.disabled=!local();
    note.textContent=speak.disabled?'未找到本机普通话语音，使用字幕':'';
  }
  refresh();
  speech?.addEventListener('voiceschanged',refresh);
  function stop(){
    if(current){speech.cancel();current=null;}
  }
  function play(title,words) {
    stop();
    if(chime.checked && window.AudioContext) {
      try{
        context??=new AudioContext();
        context.resume().catch(()=>{});
        const now=context.currentTime;
        [440,659.25,880].forEach((hz,i)=>{
          const osc=context.createOscillator(),g=context.createGain();
          osc.frequency.value=hz;osc.connect(g);g.connect(context.destination);
          const start=now+i*.09;
          g.gain.setValueAtTime(.0001,start);
          g.gain.exponentialRampToValueAtTime(.028,start+.045);
          g.gain.exponentialRampToValueAtTime(.0001,start+.82);
          osc.start(start);osc.stop(start+.85);
        });
      }catch{chime.disabled=true;}
    }
    const voice=local();
    if(!speak.checked || !voice)return;
    const phrase=new SpeechSynthesisUtterance(title+'。'+words);
    phrase.lang=voice.lang;phrase.voice=voice;phrase.rate=1;
    phrase.onend=phrase.onerror=()=>{if(current===phrase)current=null;};
    current=phrase;
    speech.speak(phrase);
  }
  return {play,stop,busy:()=>!!current,dispose(){
    stop();
    speech?.removeEventListener('voiceschanged',refresh);
    context?.close();
  }};
}
