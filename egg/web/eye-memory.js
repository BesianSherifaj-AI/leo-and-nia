// Keep the camera's compressed JPEGs in the worker closure only. Nothing here
// belongs in a save, a viewer snapshot, another resident's eyes or a notebook.
import {eyesOpen,sightLine} from './senses.js'
import {eyeInfo,frameImage} from './eyeframe.js'
import {clockStamp} from './clock.js'
const prefix='data:image/jpeg;base64,',counts=[4,6,9,12,20,40]
const jpeg=image=>typeof image==='string'&&image.startsWith(prefix)&&image.length>prefix.length&&image.length<=2000000
const visual=o=>o.mode==='both'||o.mode==='sheet'
const totalChars=8000000

function options(raw){
  const mode=typeof raw==='string'?raw:raw?.mode
  return {mode:['off','list','sheet','both'].includes(mode)?mode:'both',
    tiles:counts.includes(raw?.tiles)?raw.tiles:6,
    width:Number.isInteger(raw?.width)?Math.max(128,Math.min(512,raw.width)):208,
    cadence:raw?.cadence==='change'?'change':'fixed',
    marks:['diff','arrows'].includes(raw?.marks)?raw.marks:'none'}
}
export const motionSettings=s=>options(s.settings?.motion)

// Keep both endpoints. With measured changes, split the sampling weight between
// elapsed time and visible change. Never show the same instant twice.
export function selectEyes(rows,limit,changes=true){
  if(rows.length<=limit)return rows.slice()
  const weights=[0]
  let total=0
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1].gray,b=rows[i].gray
    let weight=0
    if(changes&&a&&b){
      for(let j=0;j<b.length;j++)weight+=Math.abs(a[j]-b[j])
      weight/=b.length
    }else if(changes&&rows[i].motion)weight=1
    total+=weight;weights.push(total)
  }
  const scale=(rows.at(-1).at-rows[0].at)/Math.max(.1*(rows.length-1),total)
  const stamp=i=>rows[i].at-rows[0].at+weights[i]*scale
  const stride=stamp(rows.length-1)/(limit-1),out=[rows[0]]
  let next=1
  for(let k=1;k<limit-1;k++){
    const aim=stride*k
    while(next<rows.length-limit+k&&Math.abs(stamp(next+1)-aim)<Math.abs(stamp(next)-aim))next++
    out.push(rows[next++])
  }
  out.push(rows.at(-1))
  return out
}

async function draw(ctx,image,x,y,w,h){
  if(!jpeg(image))throw Error('Expected a camera JPEG')
  const body=image.slice(prefix.length)
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(body):Uint8Array.from(atob(body),c=>c.charCodeAt(0))
  const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}),{resizeWidth:w,resizeHeight:h,resizeQuality:'high'})
  try{ctx.drawImage(bitmap,x,y)}finally{bitmap.close()}
}

// Use the same 64×45 luma samples for selecting frames and optional overlays.
// No off-camera object identity, position or hidden world state enters the marks.
async function luma(rows){
  const canvas=document.createElement('canvas')
  canvas.width=64;canvas.height=45
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  try{
    for(const row of rows){
      await draw(ctx,row.image,0,0,64,45)
      const pixels=ctx.getImageData(0,0,64,45).data,gray=new Uint8Array(64*45)
      for(let i=0,j=0;i<pixels.length;i+=4)gray[j++]=(77*pixels[i]+150*pixels[i+1]+29*pixels[i+2]+128)>>8
      row.gray=gray
    }
  }finally{canvas.width=canvas.height=0}
}

function annotate(ctx,a,b,previous,w,h,marks){
  let left=64,right=0,top=45,bottom=0,count=0,x=0,y=0
  for(let i=0;i<b.length;i++){
    if(Math.abs(a[i]-b[i])<=40)continue
    const u=i%64,v=Math.floor(i/64)
    left=Math.min(left,u);right=Math.max(right,u)
    top=Math.min(top,v);bottom=Math.max(bottom,v)
    x+=u;y+=v;count++
  }
  // Multiple regions or a turn of the whole camera are poor motion estimates.
  // Start a new track after a still frame instead of connecting unrelated events.
  if(count<=6||count>64*45*.35)return null
  x=Math.round(x/count*w/64);y=Math.round(y/count*h/45)
  ctx.strokeStyle='#00deee'
  if(marks==='diff'){
    ctx.lineWidth=2
    ctx.strokeRect(left*w/64,top*h/45,(right+1-left)*w/64,(bottom+1-top)*h/45)
  }else if(previous&&Math.hypot(x-previous.x,y-previous.y)>3&&
           Math.hypot((x-previous.x)/w,(y-previous.y)/h)<.65){
    const angle=Math.atan2(y-previous.y,x-previous.x)
    ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(previous.x,previous.y);ctx.lineTo(x,y)
    for(const d of [-.58,.58]){ctx.moveTo(x,y);ctx.lineTo(x-8*Math.cos(angle+d),y-8*Math.sin(angle+d))}
    ctx.stroke()
  }
  return {x,y}
}

// Decode and close one bitmap at a time. A 40-tile request must not allocate
// 40 full-size textures. The temporary 2D surfaces are CPU-backed and bounded.
export async function stitchEyes(frames,raw){
  const o=options(raw)
  if(!frames.length)return {}
  if(frames.length===1)return {image:frames[0].image}
  const samples=frames.map(f=>({...f}))
  if(o.cadence==='change'&&samples.length>o.tiles)await luma(samples)
  const rows=selectEyes(samples,o.tiles,o.cadence==='change'),last=rows.at(-1)
  if(o.marks!=='none'&&!last.gray)await luma(rows)
  const cols=Math.max(2,Math.round(Math.sqrt(rows.length*360/512))),lines=Math.ceil(rows.length/cols)
  const w=Math.min(o.width,Math.floor(Math.sqrt(1600000/(cols*lines)*512/360)))
  const h=Math.round(w*360/512),canvas=document.createElement('canvas')
  canvas.width=cols*(w+2)-2;canvas.height=lines*(h+2)-2
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
   const font=Math.max(13,Math.floor(w/15))
  ctx.font='bold '+font+'px sans-serif';ctx.textBaseline='top'
  ctx.fillStyle='#181818';ctx.fillRect(0,0,canvas.width,canvas.height)
  let previous
  try{
    for(let i=0;i<rows.length;i++){
      const row=rows[i],x=i%cols*(w+2),y=Math.floor(i/cols)*(h+2)
      await draw(ctx,row.image,x,y,w,h)
      if(o.marks!=='none'&&i){
        ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip()
        previous=annotate(ctx,rows[i-1].gray,row.gray,previous,w,h,o.marks)
        ctx.restore()
      }
      const stamp=/^\d{2}:\d{2}:\d{2}\.\d$/.test(row.stamp||'')?row.stamp:'--:--:--.-'
      ctx.fillStyle='#102132';ctx.fillRect(x,y,Math.max(Math.ceil(ctx.measureText(stamp).width)+7,w*.36),font+4)
      ctx.fillStyle='#fff';ctx.fillText(stamp,x+3,y+2)
    }
    let image=canvas.toDataURL('image/jpeg',.83)
    if(!jpeg(image))image=canvas.toDataURL('image/jpeg',.65)
    if(!jpeg(image))throw Error('Eye sheet exceeds the image limit')
    const hint=o.marks==='diff'?' Cyan boxes enclose changed pixels.':o.marks==='arrows'?' Cyan arrows follow the center of visual change.':''
    return {image,legend:rows.length+' eye views, left to right then down. Each tile has its HH:MM:SS.t clock time.'+hint}
  }finally{canvas.width=canvas.height=0}
}

export function createEyeMemory(s,eyes,{now=()=>performance.now(),stitch=stitchEyes}={}){
  const windowSeconds=21,maxFrames=40
  const rings=new Map(),retry=new Map()
  let available=0,chars=0,captures=0,cost=0,errors=0,warmup=0
  function clear(n){
    if(n===undefined){rings.clear();retry.clear();chars=0;available=0;return}
    for(const f of rings.get(n)?.rows||[])chars-=f.image.length
    rings.delete(n);retry.delete(n)
  }
  const eligible=n=>eyesOpen(s,n)
  function current(n){
    const ring=rings.get(n)
    if(!ring)return
    if(!eligible(n)||ring.mind!==s.minds[n]||ring.person!==s.people[n]||s.time<ring.at){clear(n);return}
    while(ring.rows.length&&ring.rows[0].at<s.time-windowSeconds)chars-=ring.rows.shift().image.length
    return ring
  }
  function keep(n,image){
    if(!eligible(n)||!visual(motionSettings(s))){clear(n);return}
    if(!jpeg(image))return
    const ring=current(n)||{mind:s.minds[n],person:s.people[n],rows:[]}
    const row={at:s.time,stamp:s.sky?clockStamp(s,1):null,image,motion:!!ring.motion}
    if(s.time-ring.at<.24&&ring.rows.length){
      const prev=ring.rows.pop();chars-=prev.image.length;row.motion||=prev.motion
    }
    ring.at=s.time;ring.motion=false;ring.rows.push(row);chars+=image.length
    rings.set(n,ring);retry.delete(n)
    while(ring.rows.length>maxFrames)chars-=ring.rows.shift().image.length
    while(chars>totalChars){
      let first
      for(const r of rings.values())if(r.rows.length&&(!first||r.rows[0].at<first.rows[0].at))first=r
      chars-=first.rows.shift().image.length
    }
  }
  function has(n){return !!current(n)?.rows.length}
  // Capture at most one resident per tick. Account for real wall cost, even
  // in accelerated worlds. A slow GPU defers future samples, never a thought.
  function tick(names,moving){
    const o=motionSettings(s)
    if(!visual(o)||!eyes||!names.length){clear();return}
    for(const n of rings.keys())if(!names.includes(n))clear(n)
    for(const n of retry.keys())if(!names.includes(n))retry.delete(n)
    const start=now()
    let who,score=-Infinity
    for(const n of names){
      const r=current(n)
      if(!eligible(n)||retry.get(n)>start)continue
      if(r&&moving?.has(n))r.motion=true
      const age=r?s.time-r.at:Infinity,period=(o.cadence==='fixed'||r?.motion) ? .5 : 4
      if(age>=period-.001&&age/period>score){who=n;score=age/period}
    }
    if(!who||start<available)return
    try{
      const image=eyes(who)
      if(jpeg(image)){keep(who,image);captures++}
      else{clear(who);errors++}
    }catch{clear(who);errors++}
    const elapsed=now()-start
    cost+=elapsed
    // Compiling shaders on the first two views can take hundreds of ms.
    // Spread this debt over later captures so a second resident still sees
    // the beginning of the same event. Always charge the full measured cost.
    const cold=captures<=2?Math.max(0,elapsed-20):0
    warmup+=cold
    const repay=Math.min(warmup,5)
    warmup-=repay
    available=start+Math.max(95,(elapsed-cold+repay)*25)
    if(!rings.has(who))retry.set(who,start+1000)
  }
  async function view(n,image,since=-Infinity){
    const o=motionSettings(s)
    if(!eligible(n)||!visual(o)){clear(n);return eligible(n)&&o.mode==='off'?{image}:{}}
    if(image===undefined&&eyes){
      try{image=eyes(n)}catch{errors++;return {}}
    }
    if(!jpeg(image))return {image}
    keep(n,image)
    const r=rings.get(n),rows=r.rows.filter(f=>f.at>=since-.001)
    if(rows.length<2||typeof document==='undefined'&&stitch===stitchEyes)return {image}
    const valid=()=>current(n)===r&&visual(motionSettings(s))
    try{
      const sheet=await stitch(rows,o)
      return valid()?sheet:{}
    }catch{
      errors++
      return valid()?{image}:{}
    }
  }
  function stats(){return {residents:rings.size,chars,frames:[...rings.values()].reduce((sum,r)=>sum+r.rows.length,0),captures,cost,errors}}
  return {tick,keep,has,view,clear,stats}
}

// Motion changes the sampling clock only. Never attach actions, poses,
// object identities or a description of the exchange to a picture.
function activity(s,n,r,ms){
  const p=r.person
  const moved=Math.hypot(p.x-r.x,p.z-r.z)>.01||Math.abs(p.yaw-r.yaw)>.015||Math.abs(p.pitch-r.pitch)>.015
  if(moved||p.walk||p.air||p.action&&!['idle','rest'].includes(p.action.op))r.moving=ms+350
  if(p.speaking||p.gesture?.right||p.gesture?.left||
     ['give','handover','throw','catch','clap','kick'].includes(p.action?.op))r.fast=ms+350
  if(ms<r.check)return
  r.check=ms+100
  r.x=p.x;r.z=p.z;r.yaw=p.yaw;r.pitch=p.pitch
  let lens
  for(const k in s.people){
    const q=s.people[k]
    if(q===p||q.away||q.asleep||!(Math.hypot(p.x-q.x,p.z-q.z)<6))continue
    const fast=q.speaking||q.gesture?.right||q.gesture?.left
    if(!fast&&!q.walk&&!q.air)continue
    lens??=sightLine(s,n)
    if(!lens.sees({x:q.x,y:(q.y||0)+1.3,z:q.z},k))continue
    if(fast)r.fast=ms+350
    else r.moving=ms+350
  }
  if(ms<r.fast)return
  for(const id in s.items){
    const item=s.items[id]
    if(item.hidden||Math.hypot(item.x-p.x,item.z-p.z)>6)continue
    const speed=Math.hypot(item.vx||0,item.vy||0,item.vz||0)
    if(speed<.15)continue
    lens??=sightLine(s,n)
    if(!lens.sees(item))continue
    if(speed>1.5){r.fast=ms+350;break}
    r.moving=ms+350
  }
}

export function createPrivateEyeMemory(s,eyes,{now=()=>performance.now(),stitch=stitchEyes}={}){
  const windowSeconds=2,maxFrames=20
  const rings=new Map()
  let chars=0,captures=0,cost=0,errors=0,lastStart=-Infinity
  function pop(r){chars-=r.rows.shift().image.length}
  function clear(n){
    if(n===undefined){
      for(const q of rings.values())q.rows.length=0
      rings.clear();chars=0;lastStart=-Infinity;return
    }
    const r=rings.get(n)
    if(r)while(r.rows.length)pop(r)
    rings.delete(n)
  }
  const eligible=n=>!s.paused&&eyesOpen(s,n)
  const fresh=(f,ms)=>ms>=f.ms&&ms-f.ms<windowSeconds*1000&&s.time>=f.at&&s.time-f.at<windowSeconds
  function current(n,ms=now()){
    const r=rings.get(n)
    if(!r)return
    if(!eligible(n)||r.mind!==s.minds[n]||r.person!==s.people[n]||r.session!==s.session||
       s.time<r.time||ms<r.clock||r.mode!==motionSettings(s).mode){clear(n);return}
    r.time=s.time;r.clock=ms
    while(r.rows.length&&!fresh(r.rows[0],ms))pop(r)
    if(r.pending&&!fresh(r.pending,ms))r.pending=null
    return r
  }
  function ring(n,ms){
    let r=current(n,ms)
    if(!r&&eligible(n)){
      r={person:s.people[n],mind:s.minds[n],session:s.session,mode:motionSettings(s).mode,
        time:s.time,clock:ms,rows:[],check:0,moving:0,fast:0,last:-Infinity}
      rings.set(n,r)
    }
    return r
  }
  function mark(ms){return {ms,capturedAt:Date.now(),at:s.time,stamp:s.sky?clockStamp(s,1):null}}
  // Also guard an ordinary foreground look across asynchronous material
  // preparation. A clear invalidates the handle even if the eyes reopen.
  function guard(n){
    const f=mark(now()),r=ring(n,f.ms)
    return ()=>!!r&&current(n)===r&&fresh(f,now())
  }
  function append(r,f,image){
    const prev=r.rows.at(-1)
    if(prev&&(prev.ms>f.ms||prev.at>f.at))return
    if(prev&&prev.at===f.at)chars-=r.rows.pop().image.length
    r.rows.push({...f,image});chars+=image.length
    while(r.rows.length>maxFrames)pop(r)
    while(chars>totalChars){
      let first
      for(const q of rings.values())if(q.rows.length&&(!first||q.rows[0].ms<first.rows[0].ms))first=q
      pop(first)
    }
  }
  function keep(n,image){
    if(!eligible(n)||!visual(motionSettings(s))){clear(n);return}
    if(jpeg(image)){const f=mark(now());append(ring(n,f.ms),f,image)}
  }
  function has(n){return !!current(n)?.rows.length}
  // One launch per worker step, one outstanding readback per resident.
  // Carry fractional tick error forward, but never replay missed samples.
  function tick(names,moving,fast){
    if(!eyes||!names.length||s.paused){clear();return}
    if(!visual(motionSettings(s))){
      for(const n of rings.keys())current(n)
      return
    }
    for(const n of rings.keys())if(!names.includes(n))clear(n)
    const ms=now(),awake=names.filter(eligible)
    if(ms<lastStart)lastStart=-Infinity
    let next
    for(const n of names){
      const r=ring(n,ms)
      if(!r)continue
      activity(s,n,r,ms)
      if(moving?.has(n))r.moving=ms+350
      if(fast?.has(n))r.fast=ms+350
      const period=r.fast>ms?100:r.moving>ms?200:500
      const phase=period*awake.indexOf(n)/awake.length
      if(r.due===undefined)r.due=ms+phase
      else if(r.period!==period){
        const due=Number.isFinite(r.last)?r.last+period:ms+phase
        r.due=period<r.period?Math.min(r.due,due):due
      }
      r.period=period
      if(r.pending||ms<r.due||ms<r.retry)continue
      if(!next||r.due<next.r.due)next={n,r}
    }
    if(!next||ms-lastStart<Math.min(30,100/awake.length))return
    const {n,r}=next,f=mark(ms)
    r.pending=f;r.last=lastStart=ms
    r.due=Math.max(r.due+r.period,ms+r.period*.8)
    function finish(image){
      if(current(n)!==r||r.pending!==f)return
      r.pending=null
      if(!jpeg(image)){
        while(r.rows.length)pop(r)
        errors++;r.retry=now()+1000;return
      }
      append(r,f,image);captures++
    }
    try{
      const image=eyes(n)
      if(image?.then)image.then(finish,()=>finish(null))
      else finish(image)
    }catch{finish(null)}
    cost+=now()-ms
  }
  async function recent(n,since=-Infinity){
    const r=current(n),o=motionSettings(s)
    if(!r?.rows.length||!visual(o))return {}
    const seen=new Set(),rows=[]
    for(let i=r.rows.length-1;i>=0;i--){
      const f=r.rows[i]
      if(f.at<since||seen.has(f.image))continue
      rows.unshift(f);seen.add(f.image)
    }
    if(!rows.length)return {}
    const last=rows.at(-1),valid=()=>current(n)===r&&r.rows.includes(last)
    const latest=()=>valid()?{image:last.image,capturedAt:last.capturedAt,...(last.stamp?{legend:'Eye view at '+last.stamp+'.'}:{})}:{}
    if(typeof document==='undefined'&&stitch===stitchEyes)return latest()
    const selected=selectEyes(rows,4,false)
    let result=latest()
    try{
      if(selected.length>1)result=await stitch(selected,{...o,tiles:4})
      // The moment camera returns raw pixels. Restore the resident's normal
      // instrument border once, around the complete decision picture.
      if(stitch===stitchEyes&&typeof createImageBitmap==='function'&&valid()){
        const image=await frameImage(result.image,eyeInfo(s,n),s.settings?.eyes)
        if(jpeg(image))result={...result,image}
      }
    }catch{errors++}
    return valid()&&selected.every(f=>r.rows.includes(f))?{...result,capturedAt:last.capturedAt}:latest()
  }
  function stats(){
    for(const n of rings.keys())current(n)
    return {residents:rings.size,chars,frames:[...rings.values()].reduce((sum,r)=>sum+r.rows.length,0),captures,cost,errors}
  }
  return {tick,keep,has,recent,guard,clear,stats}
}
