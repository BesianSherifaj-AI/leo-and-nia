// The record button: speak, and the words arrive as text. The sound goes to the local server only.
import {msg} from './lang.js'

export function createMic({api,button,done,fail,state}){
  let recorder=null,stream=null,chunks=[],timer=0,wanted=false
  async function start(){
    if(recorder||wanted)return
    wanted=true;state('opening')
    try{
      api('listening').catch(()=>{})
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}})
      if(!wanted){stream.getTracks().forEach(t=>t.stop());stream=null;state('off');return}
      chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onstop=finish;recorder.start(250);timer=setTimeout(stop,60000);state('on')
      }catch(e){wanted=false;recorder=null;state('off');fail(e.name==='NotAllowedError'?msg('The window may not use the microphone. Allow it in the address bar or in Windows settings.'):e.name==='NotFoundError'?msg('There is no microphone.'):e.message)}
  }
  function stop(){wanted=false;clearTimeout(timer);if(recorder?.state==='recording')recorder.stop()}
  async function finish(){
    const sound=new Blob(chunks,{type:recorder.mimeType});recorder=null;stream?.getTracks().forEach(t=>t.stop());stream=null;state('writing')
      try{const r=await api('listen',sound);if(r.text)done(r.text,r);else fail(msg('I heard no words. Try again a little closer to the microphone.'))}catch(e){fail(e.message)}finally{state('off')}
  }
  button.onclick=()=>recorder||wanted?stop():start()
  return {start,stop,get on(){return !!recorder||wanted}}
}
