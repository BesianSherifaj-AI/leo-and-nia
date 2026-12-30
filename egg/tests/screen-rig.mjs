import {registerHooks} from 'node:module'

const flush=async()=>{for(let i=0;i<60;i++)await Promise.resolve()}
let boot=0
export async function realWorker(t,run,{state,started=0}={}){
  const kernel=new URL('../web/worker.js?screen-rig='+(++boot),import.meta.url).href
  const stubs={'./recorder.js':'export const createRecorder=()=>globalThis.fixtureRecorder','./scene.js':'export const createSceneAsync=async()=>globalThis.fixtureScene','./physics.js':'export const initPhysics=async()=>{}','./picture-tasks.js':'export const nextTask=()=>Promise.resolve()'}
  const hooks=registerHooks({resolve(specifier,context,next){const source=context.parentURL===kernel&&stubs[specifier];return source?{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}:next(specifier,context) }})
  let ms=started,loop,socket;const packets=[],initial={isolated:true,generation:1,provider:'local',model:'same',ready:true,sees:true,remoteOnly:false}
  const canvas=new EventTarget(),old=new Map(),globals={window:{},performance:{now:()=>ms},setInterval(fn){loop=fn;return 1},clearInterval(){},setTimeout(){return 1},clearTimeout(){},fixtureRecorder:{questionStart(){},questionEnd(){},host(){},tick(){},async close(){}},fixtureScene:{prepareEyes(){},setScenery(){},focusEyes(){},built:()=>true,dressed:()=>true,dispose(){},capture:async()=>new Blob(['x'])},document:{getElementById:()=>canvas,createElement:()=>({getContext:()=>({drawImage(){},fillRect(){},strokeRect(){},fillText(){},measureText:v=>({width:v.length*6})}),toDataURL:()=>''})},WebSocket:class{readyState=1;constructor(){socket=this}send(v){packets.push(v)}},async fetch(path){return {ok:true,json:async()=>path==='/api/status'?initial:{revision:0,state}}}}
  for(const [k,v] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v})}
  t.after(()=>{if(socket){socket.readyState=3;socket.onclose?.()}hooks.deregister();for(const [k,v] of old)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]})
  await import(kernel);await window.boot('','');const {s,life}=window.egg;s.settings.auto=false
  for(const m of Object.values(s.minds))m.initiative=false
  const input=async(...a)=>{socket.onmessage({data:JSON.stringify(a)});await flush()},tick=async n=>{for(let i=0;i<n;i++){ms+=15;loop();await flush()}}
  return run({input,tick,s,life,packets,packetsFor(who){return packets.filter(p=>p[0]==='A'||who==='host'&&/^[HS]/.test(p)).map(p=>JSON.parse(p.slice(1)))},get ms(){return ms}})
}

export function wire(){
  const sent=[],listeners={};let state={s:{},h:{},live:true,view(){return this.s},send(...a){sent.push(a);return true},api:async()=>({}),dispose(){}}
  return {sent,state,deliver(packet){if(packet.state)listeners.state?.(packet.state);else if(packet.error)listeners.error?.(packet.error);else if(packet.note)listeners.note?.(packet.note);else if(packet.host){Object.assign(state.h,packet.host);listeners.change?.('host',packet.host)}else {Object.assign(state.s,packet.snap||packet);listeners.change?.(packet.full?'full':'slow',packet.snap||packet)}},connectTo(key,on){Object.assign(listeners,on);queueMicrotask(()=>on.ready?.(state));return state}}
}
