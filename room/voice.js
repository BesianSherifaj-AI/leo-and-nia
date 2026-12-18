// Speech is a draft. Only the regular Send action can deliver a message.
const $=id=>document.getElementById(id);
const rate=16000, limit=30;
const release=stream=>stream?.getTracks().forEach(t=>t.stop());

async function pcm(clip) {
  // Decode in memory at Whisper's rate. No playback or untrusted media parsing on the server.
  const audio=new OfflineAudioContext(1,1,rate);
  const data=await audio.decodeAudioData(await clip.arrayBuffer());
  if(data.duration>limit+1)throw new RangeError();
  const mono=new Float32Array(data.length);
  for(let c=0;c<data.numberOfChannels;c++){
    const samples=data.getChannelData(c);
    for(let i=0;i<mono.length;i++)mono[i]+=samples[i]/data.numberOfChannels;
  }
  return Int16Array.from(mono,v=>Math.round(32767*Math.max(-1,Math.min(1,v))));
}

export function mountVoice(input,channels,world,notice,onStart){
  const mic=$('mic'),cancel=$('voiceCancel'),status=$('voiceStatus'),timer=$('voiceTime');
  const file=$('voiceFile'),attach=$('voiceAttach'),send=$('send');
  let job=null,paused=false,offerFile=!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder;
  function render(){
    const active=!!job,recording=job?.phase==='recording';
    input.hidden=send.hidden=active;
    input.disabled=send.disabled=paused||active;
    channels.forEach(b=>b.disabled=active);
    cancel.hidden=status.hidden=!active;
    attach.hidden=active||!offerFile;
    attach.disabled=mic.disabled=paused;
    mic.hidden=active&&!recording;
    mic.classList.toggle('recording',recording);
    mic.lastElementChild.hidden=!recording;
    mic.setAttribute('aria-label',recording?'Stop and transcribe':'Record voice');
    mic.title=recording?'Stop and transcribe':'Record voice · Transcribe locally';
    status.classList.toggle('recording',recording);
    timer.hidden=!recording;
    $('voiceLabel').textContent=recording?'Recording':job?.phase==='waiting'?'Opening mic…':'Transcribing…';
  }
  function finish(j,message){
    if(!j||job!==j)return;
    job=null;
    clearInterval(j.tick);
    clearTimeout(j.deadline);
    j.controller?.abort();
    if(j.recorder?.state==='recording')j.recorder.stop();
    release(j.stream);
    render();
    if(message)notice(message);
  }
  function begin(){
    world.release();
    onStart();
    job={phase:'waiting'};
    render();
    return job;
  }
  async function recognize(j,clip){
    if(job!==j)return;
    j.phase='transcribing';
    render();
    if(!clip.size)return finish(j,'No audio captured. Try speaking a little longer.');
    if(clip.size>8*1024*1024)return finish(j,'Choose a clip under 8 MB and 30 seconds.');
    let audio;
    try{audio=await pcm(clip);}
    catch(e){return finish(j,e instanceof RangeError?'Choose a clip up to 30 seconds.':'Could not read the audio. Try a WAV or MP3 clip.');}
    if(job!==j)return;
    j.controller=new AbortController();
    j.deadline=setTimeout(()=>j.controller.abort(),40000);
    try{
      const response=await fetch('/transcribe',{method:'POST',signal:j.controller.signal,
        headers:{'Content-Type':'application/octet-stream','X-SIM':'eyes'},body:audio});
      if(!response.ok)throw Error();
      const {text}=await response.json();
      if(job!==j)return;
      if(!text)return finish(j,'No speech detected. Try again a little closer to the mic.');
      const draft=(input.value.trimEnd()+' '+text).trim();
      const long=draft.length>input.maxLength;
      input.value=draft.slice(0,input.maxLength);
      finish(j,long?'The message limit is '+input.maxLength+' characters. Review the shortened text before sending.':'');
      input.focus({preventScroll:true});
      input.setSelectionRange(input.value.length,input.value.length);
    }catch{
      finish(j,'Local transcription failed. Retry or type your message.');
    }
  }
  function stop(j){
    if(job!==j||j.phase!=='recording')return;
    j.phase='stopping';
    clearInterval(j.tick);
    clearTimeout(j.deadline);
    render();
    if(j.recorder.state==='recording')j.recorder.stop();
    release(j.stream);
  }
  async function record(){
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
      notice('This browser has no microphone access. Use the paperclip for a voice clip or open the room in Chrome.');
      return;
    }
    const j=begin();
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
      if(job!==j||document.hidden){release(stream);finish(j);return;}
      j.stream=stream;
      const rec=j.recorder=new MediaRecorder(stream),chunks=[];
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      rec.onerror=()=>finish(j,'Recording stopped unexpectedly. Check your microphone.');
      rec.onstop=()=>{
        release(stream);
        if(job!==j)return;
        if(j.phase!=='stopping')return finish(j,'Recording interrupted. Please try again.');
        recognize(j,new Blob(chunks,{type:rec.mimeType}));
      };
      rec.start();
      j.phase='recording';
      const start=performance.now();
      const tick=()=>{timer.textContent='0:'+String(Math.floor((performance.now()-start)/1000)).padStart(2,'0');};
      tick();
      j.tick=setInterval(tick,250);
      j.deadline=setTimeout(()=>stop(j),limit*1000);
      render();
      mic.focus({preventScroll:true});
    }catch(e){
      if(job!==j)return;
      offerFile=true;
      const reason=e.name==='NotAllowedError'?'Allow mic access for this site and retry.':
        e.name==='NotFoundError'?'No microphone found.':'Could not open the microphone.';
      finish(j,reason+' You can also attach a voice clip with the paperclip.');
    }
  }
  mic.onclick=()=>{if(!paused){if(job)stop(job);else record();}};
  cancel.onclick=()=>finish(job);
  attach.onclick=()=>file.click();
  file.onchange=()=>{
    const clip=file.files[0];
    file.value='';
    if(clip&&!job&&!paused)recognize(begin(),clip);
  };
  window.addEventListener('keydown',e=>{
    if(job&&e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(job);}
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&job?.phase==='recording')finish(job);});
  window.addEventListener('pagehide',()=>finish(job));
  render();
  return {
    busy:()=>!!job,
    setPaused(value){
      if(value===paused)return;
      paused=value;
      if(job&&paused)finish(job);
      else render();
    }
  };
}
