// Desktop and host panel render the same plain score. Only input handlers make sound.
import {studioLive,studioSource} from '../sound.js'
import {renderWav} from '../instruments.js'
import {levelOf} from '../performance.js'
import {pitchName,instruments} from '../notes.js'

const ink='#eef5fa',muted='#a0b4c7',mint='#89e0c4',amber='#ffc187',line='#30445a'
const colors=[mint,'#ffbc84','#a8bfff','#eea4cd','#e6d37c','#83cde9','#ccb3ed','#e89680']
const L=632,R=1858,W=R-L
const pads=['Kick','Snare','Hat','Tom','Cymbal','Clap']
const row=q=>q[4]==='clap'?5:q[4]!=='drums'?-1:q[1]<=36?0:q[1]<=40?1:[42,44,46].includes(q[1])?2:[49,51].includes(q[1])?4:3
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const options={track:0,songs:0,tracks:0,bar:0,octave:4,message:'',until:0}
const notice=text=>{options.message=text;options.until=performance.now()+4000}
const name=q=>q[4]||'piano'
const id=q=>name(q)+' / '+(q[5]||'1')
const tracksOf=notes=>{
  const channels=new Map()
  for(const q of notes)if(!q[6]?.count&&!channels.has(id(q)))channels.set(id(q),q)
  return [...channels.values()].sort((a,b)=>Number(row(a)>=0)-Number(row(b)>=0)||b[1]-a[1])
}
const noteColor=(tracks,q)=>colors[tracks.findIndex(t=>id(t)===id(q))%colors.length]||mint
const center={align:'center'}
const buttons=[['Play',1200,148],['Stop',1360,152],['MIDI',1524,160],['WAV',1696,188]]
const keyboard='awsedftgyhujkolp;'
const keys=new Map(),pedals=new Set(),damped=new Map()
const strip=[['Record',476,168],['Layer',654,142],['Name',806,185],['Save',1001,135],['Input',1146,280],['Output',1436,278],['From',1724,160]]
let drag=null
let destination='computer',editing=null
function sendPlay(send){
  send('music',{action:'studio',device:destination,bar:options.bar+1})
}
function liftPedal(prefix){
  pedals.delete(prefix)
  for(const [key,q] of damped)if(key.startsWith(prefix)){playKey(q.midi,0,q.instrument);damped.delete(key)}
}
let midiAccess=null,inputInstrument='piano',publish=null
function playKey(midi,velocity,instrument){
  studioLive(midi,velocity,instrument)
  publish?.('music',{action:'key',midi,velocity,instrument,source:studioSource})
}
const controller=()=>options.track
function release(){
  pedals.clear();liftPedal('')
  for(const [key,{midi,instrument}] of keys){playKey(midi,0,instrument);keys.delete(key)}
}
export function keyNumber(key,octave=4){
  const i=keyboard.indexOf(key.toLowerCase())
  return i<0||key.length!==1?null:(octave+1)*12+i
}
function finger(key,midi,v){
  const prev=keys.get(key)
  if(prev){playKey(prev.midi,0,prev.instrument);keys.delete(key)}
  if(v){keys.set(key,{midi,instrument:inputInstrument});playKey(midi,v,inputInstrument)}
}
export function midiMessage({data,target}){
  const [status,n,v]=data||[],type=status&240,key=(target?.id||'midi')+':'+(status&15)+':'+n
  const prefix=key.slice(0,key.lastIndexOf(':')+1)
  if(type===176&&n===64){if(v>=64)pedals.add(prefix);else liftPedal(prefix)}
  if(type===144||type===128){
    if((type===128||!v)&&pedals.has(prefix)&&keys.has(key)){
      damped.set(key,keys.get(key));keys.delete(key);return
    }
    if(damped.has(key)){const q=damped.get(key);playKey(q.midi,0,q.instrument);damped.delete(key)}
    finger(key,n,type===144?v/127:0)
  }
  if(type===176&&[120,123].includes(n))release()
}
async function midi(){
  if(!navigator.requestMIDIAccess)return notice('MIDI unavailable in this browser')
  try{
    if(midiAccess){
      for(const p of midiAccess.inputs.values())p.onmidimessage=null
      midiAccess.onstatechange=null;midiAccess=null;release();notice('MIDI off');return
    }
    midiAccess=await navigator.requestMIDIAccess({sysex:false})
    function attach(){
      release()
      for(const p of midiAccess.inputs.values())p.onmidimessage=midiMessage
      notice(midiAccess.inputs.size+' MIDI inputs')
    }
    midiAccess.onstatechange=attach;attach()
  }catch{notice('MIDI access unavailable')}
}
async function bounce(doc){
  try{
    notice('Rendering stereo WAV…')
    const blob=await renderWav(doc.notes,doc.levels),url=URL.createObjectURL(blob)
    const a=document.createElement('a');a.href=url
    a.download=(doc.title||'Take').replace(/[^\w .-]/g,'_')+'.wav'
    a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
    notice('WAV ready')
  }catch(e){notice(e.message)}
}
const host={
  key(e,doc,send){
    publish=send
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
    const key=String(e.key||'').toLowerCase(),down=e.type==='keydown'||e.down===true
    if(editing!==null){
      if(!down)return
      if(key==='escape')editing=null
      else if(key==='enter'){if(editing.trim())send('music',{action:'save',title:editing.trim()});editing=null}
      else if(key==='backspace')editing=editing.slice(0,-1)
      else if(e.key?.length===1&&editing.length<46)editing+=e.key
      return
    }
    if(key==='escape'){release();return}
    if(key===' '&&down){
      if(doc.playing||doc.recording){release();send('music',{action:'stop'})}
      else sendPlay(send)
      return
    }
    if(down&&(key==='z'||key==='x')){
      options.octave=clamp(options.octave+(key==='x'?1:-1),1,7);return
    }
    const note=keyNumber(key,options.octave)
    if(note!==null)finger(key,note,down?.76:0)
  },
  wheel(e,doc){
    const direction=Math.sign(e.deltaY)
    if(e.y>=128&&e.y<188&&e.x>=1146&&e.x<1426){
      release();inputInstrument=instruments[(instruments.indexOf(inputInstrument)+direction+instruments.length)%instruments.length]
    }else if(e.x>=476)options.bar=clamp(options.bar+2*direction,0,Math.max(0,(doc.bars?.length||0)-1))
    else if(e.y<417)options.songs=clamp(options.songs+direction,0,Math.max(0,(doc.songs?.length||0)-4))
    else options.tracks=clamp(options.tracks+direction,0,Math.max(0,tracksOf(doc.notes||[]).length-5))
  },
  pointer(e,doc,send){
    publish=send
    if(e.type==='pointerup'||e.type==='pointercancel'){drag=null;return}
    if(e.type==='pointermove'&&drag){
      if(e.buttons===0){drag=null;return}
      const level=Math.round(clamp((e.x-63)/355,0,1)*100)/100
      if(level!==drag.level){drag.level=level;send('music',{...drag})}
      return
    }
    if(e.type&&e.type!=='pointerdown'||!e.type&&!e.down)return
    drag=null
    if(e.y>=34&&e.y<=107){
      const b=buttons.find(([,x,w])=>e.x>=x&&e.x<x+w)?.[0]
      if(b==='Play')sendPlay(send)
      if(b==='Stop'){release();send('music',{action:'stop'})}
      if(b==='MIDI')return midi()
      if(b==='WAV')return bounce(doc)
    }
    if(e.y>=128&&e.y<188){
      const key=strip.find(([,x,w])=>e.x>=x&&e.x<x+w)?.[0]
      if(key==='Record'||key==='Layer'){
        release();options.bar=0
        send('music',doc.recording?{action:'stop'}:{action:'record',overdub:key==='Layer'})
      }
      if(key==='Name'){release();editing=editing===null?'':null}
      if(key==='Save'){send('music',{action:'save',title:editing?.trim()||doc.title});editing=null}
      if(key==='Input'){release();inputInstrument=instruments[(instruments.indexOf(inputInstrument)+1)%instruments.length]}
      if(key==='Output'){
        destination=({computer:'phone',phone:'radio',radio:'computer'})[destination]
        if(doc.playing)notice('Next play on '+destination)
      }
      if(key==='From')options.bar=(options.bar+1)%Math.max(1,doc.bars?.length||1)
      return
    }
    if(e.x<36||e.x>452)return
    if(e.y>=202&&e.y<410){
      const item=doc.songs?.[options.songs+Math.floor((e.y-202)/52)]
      if(item){options.bar=0;send('music',{action:'open',title:item.title})}
    }else if(e.y>=496&&e.y<856){
      const i=options.tracks+Math.floor((e.y-496)/72),q=tracksOf(doc.notes||[])[i]
      if(!q)return
      options.track=i;inputInstrument=name(q)
      if((e.y-496)%72>=35)send('music',drag={action:'mix',instrument:name(q),
        voice:tracksOf(doc.notes).filter(t=>name(t)===name(q)).length>1?q[5]:undefined,level:clamp((e.x-63)/355,0,1)})
    }
  }
}
if(typeof window!=='undefined'){
  window.addEventListener('blur',release)
  window.addEventListener('pagehide',release)
}

function staff(g,notes,selected,tracks,x,time,txt,stroke,box,cursor,origin,span){
  const pitches=notes.filter(q=>row(q)===-1&&(!selected||id(q)===id(selected)))
  const free=selected?.[6]?.captured
  const low=pitches.length&&pitches.reduce((a,q)=>a+q[1],0)/pitches.length<60
  const mid=low?50:71
  const step=m=>7*Math.floor(m/12)+[0,0,1,1,2,3,3,4,4,5,5,6][m%12]
  for(let j=-2;j<3;j++)stroke(L,264+13*j,R,264+13*j,'#7890a6',1.5)
  // Conventional F and G clefs. Draw curves explicitly for machines without a music font.
  g.save();g.translate(555,270);g.scale(.86,.86);g.lineCap='round'
  g.strokeStyle=ink;g.fillStyle=ink;g.lineWidth=4;g.beginPath()
  if(low){
    g.moveTo(-15,23);g.bezierCurveTo(23,1,13,-35,-7,-27);g.bezierCurveTo(-21,-25,-18,-8,-10,-12);g.stroke()
    for(const [x,y,r] of [[-11,-14,5],[20,-19,3],[20,-6,3]]){g.beginPath();g.arc(x,y,r,0,7);g.fill()}
  }else{
    g.moveTo(0,24);g.bezierCurveTo(-22,6,8,-6,14,11);g.bezierCurveTo(23,38,-22,35,-20,8)
    g.bezierCurveTo(-18,-11,19,-22,1,-49);g.bezierCurveTo(-21,-29,22,45,0,51);g.quadraticCurveTo(-13,54,-10,41)
    g.stroke();g.beginPath();g.arc(-8,41,4,0,7);g.fill()
  }
  g.restore()
  const groups=new Map()
  function rest(start,end){
    const beats=(end-start)/time,u=x((start+end)/2)
    if(beats<.28||u<L+14||u>R-14)return
    // The staff previews tapped notes on the nearest eighth grid. The
    // piano roll below retains every measured attack and release.
    if(free&&beats>2.27&&beats<3.74){
      rest(start,start+time*2);rest(start+time*2,end);return
    }
    if(beats>=1.95)box(u-9,beats>3.6?251:258,18,6,muted)
    else if(beats<.78){
      stroke(u+5,255,u-3,276,muted,3)
      g.beginPath();g.arc(u-2,257,4,0,7);g.fillStyle=muted;g.fill()
      stroke(u-2,259,u+4,258,muted,2)
    }else{
      stroke(u-3,251,u+5,263,muted,3);stroke(u+5,263,u-3,270,muted,3)
      stroke(u-3,270,u+4,279,muted,3)
    }
  }
  let lastEnd=origin
  for(const q of pitches){
    if(!groups.has(q[0]))groups.set(q[0],[])
    groups.get(q[0]).push(q)
    const snap=t=>origin+Math.round((t-origin)*2/time)*time/2
    rest(free?snap(lastEnd):lastEnd,free?snap(q[0]):q[0])
    lastEnd=Math.max(lastEnd,q[0]+q[2])
  }
  if(selected)rest(free?origin+Math.round((lastEnd-origin)*2/time)*time/2:lastEnd,origin+span)
  let previous=-100
  for(const q of pitches){
    const px=x(q[0]),y=clamp(264-(step(q[1])-step(mid))*6.5,200,322)
    if(px<L||px>R-3)continue
    const chord=groups.get(q[0]),dir=chord[0][1]>mid?1:-1,c=noteColor(tracks,q),stemX=px-8*dir
    const beats=q[2]/time
    for(let ly=225;ly>=y;ly-=13)stroke(px-14,ly,px+14,ly,muted)
    for(let ly=303;ly<=y;ly+=13)stroke(px-14,ly,px+14,ly,muted)
    if([1,3,6,8,10].includes(q[1]%12))txt('♯',px-26,y+7,22,c)
    g.fillStyle=c;g.beginPath();g.ellipse(px,y,10,6.7,-.32,0,2*Math.PI);g.fill()
    if(beats>=1.96){g.fillStyle='#182839';g.beginPath();g.ellipse(px,y,5,3,-.32,0,2*Math.PI);g.fill()}
    if(beats<3.96&&q===(dir<0?chord[0]:chord.at(-1))){
      const ty=y+(39+6.5*(step(chord.at(-1)[1])-step(chord[0][1])))*dir
      stroke(stemX,y,stemX,ty,c,2.6)
      for(let k=0;k<(beats<.49?2:beats<.98?1:0);k++){
        g.beginPath();g.moveTo(stemX,ty-k*dir*8);g.quadraticCurveTo(stemX+16,ty+dir*(9-k*8),stemX+8,ty+dir*(18-k*8));g.stroke()
      }
    }
    if(q[6]?.word&&px-previous>33){txt(q[6].word,px,321,20,ink,{max:92,...center});previous=px}
    if(Math.abs(cursor-q[0])<.035)box(px-7,356,14,4,mint,2)
  }
}
function draw(g,{w=1920,h=938,t=0},doc={}){
  const {notes=[],songs=[],bars=[],levels={},bpm=96,key='C',meter='4/4'}=doc
  options.bar=Math.min(options.bar,Math.max(0,bars.length-1))
  const tracks=tracksOf(notes),elapsed=t-(doc.at||0),playing=doc.playing&&elapsed<(doc.length||0)
  const cursor=playing?Math.max(0,elapsed):0,live=bars.findLastIndex(b=>b.at<=cursor+.0001)
  const start=playing?Math.floor(Math.max(live,0)/2)*2:Math.min(options.bar,Math.max(0,bars.length-1))
  const origin=bars[start]?.at||0,beat=60/(bars[start]?.bpm||bpm)
  const span=(bars[start+2]?.at||doc.length||beat*8)-origin
  const x=at=>L+(at-origin)*W/Math.max(.01,span)
  const visible=notes.filter(q=>!q[6]?.count&&q[0]<origin+span-.00001&&q[0]+q[2]>origin+.00001)
  const melodic=visible.filter(q=>row(q)===-1)
  const chosen=tracks[controller()]||tracks[0],selected=chosen&&row(chosen)===-1?chosen:tracks.find(q=>row(q)===-1)
  const base=selected?noteColor(tracks,selected):mint
  g.save();g.scale(w/1920,h/938)
  function txt(v,x,y,size=28,color=ink,o={}){
    g.fillStyle=color;g.font=(o.weight||500)+' '+size+'px "Segoe UI",sans-serif'
    g.textAlign=o.align||'left';g.textBaseline='alphabetic';g.fillText(String(v),x,y,o.max||1900)
  }
  function box(x,y,w,h,c,r=0){
    g.fillStyle=c
    if(!r){g.fillRect(x,y,w,h);return}
    g.beginPath();g.roundRect(x,y,w,h,r);g.fill()
  }
  function stroke(x,y,a,b,c=line,l=2){g.strokeStyle=c;g.lineWidth=l;g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke()}
  box(0,0,1920,938,'#111c29')
  for(const [i,height] of [21,43,64,35,17].entries())box(38+12*i,70-height/2,7,height,mint,4)
  txt(editing===null?doc.title||'Music studio':editing.slice(-21)+'│',122,65,40,ink,{weight:650,max:530})
  txt(editing===null?doc.author||'No score open':'Name the take · Enter to save',123,103,28,muted,{max:530})
  txt((bars[start]?.bpm||bpm)+' bpm',698,82,32,ink,{weight:600})
  const signature=bars[start]?.key||key
  txt((signature==='none'?'Free':signature)+'    '+(bars[start]?.meter||meter),900,82,32,mint,{max:212})
  for(const [label,u,width] of buttons){
    const bright=label==='Play'||label==='MIDI'&&midiAccess
    box(u,36,width,70,bright?mint:'#23384c',13)
    txt(label==='Play'&&playing?'Restart':label,u+width/2,81,30,bright?'#10312a':ink,{...center,weight:650})
  }
  for(const [label,u,width] of strip){
    const record=label==='Record',c=record?'#ff9895':label==='Save'?mint:ink
    const value=({Record:doc.recording?'●  Finish':'●  Record',Layer:'+  Layer',Name:editing===null?'Rename':'Cancel',
      Input:'Keys   ·   '+inputInstrument,Output:(playing?'Playing   ·   ':'Output   ·   ')+(playing&&doc.device||destination),From:'Bar   '+(options.bar+1)})[label]||label
    box(u,130,width,54,record?(doc.recording?'#85333b':'#3d2937'):'#243a50',10)
    txt(value,u+width/2,166,25,c,{...center,weight:600,max:width-16})
  }
  txt('Piano   Alexander Holm       •       FluidR3   Frank Wen / Benjamin Gleitzman       •       Percussion   Sam Gossner / Versilian Studios',960,927,22,muted,{align:'center',max:1850})
  box(36,136,418,280,'#192a3c',18)
  txt('Songbook',61,180,32,ink,{weight:650})
  txt(songs.length,425,180,28,muted,{align:'right'})
  options.songs=Math.min(options.songs,Math.max(0,songs.length-4))
  if(!songs.length)txt('No saved songs',62,246,28,muted)
  songs.slice(options.songs,options.songs+4).forEach((s,i)=>{
    const y=202+i*52,active=s.title===doc.title
    if(active)box(48,y,394,48,'#254647',10)
    txt(s.title,62,y+34,27,active?mint:ink,{max:295})
    txt('v'+s.version,424,y+34,24,muted,{align:'right'})
  })
  box(36,436,418,461,'#192a3c',18)
  txt('Voices',62,479,32,ink,{weight:650})
  txt('Level',424,478,25,muted,{align:'right'})
  if(!tracks.length){
    txt('Keyboard or MIDI',62,550,29,ink,{weight:600})
    txt('Keys changes the instrument.',62,605,26,muted,{max:360})
    txt('Record starts a new take.',62,647,26,muted)
    txt('Layer adds to this song.',62,689,26,muted)
    txt('Stop, then Rename and Save.',62,731,26,muted,{max:360})
  }
  options.tracks=Math.min(options.tracks,Math.max(0,tracks.length-5))
  tracks.slice(options.tracks,options.tracks+5).forEach((q,i)=>{
    const c=noteColor(tracks,q),y=496+72*i,k=name(q),vol=levelOf(levels,q)
    if(q===chosen)box(49,y-3,392,69,'#21374a',9)
    box(62,y+14,14,14,c,4)
    txt(k[0].toUpperCase()+k.slice(1)+'  ·  '+(q[5]||1),90,y+29,27,ink,{max:244})
    txt(Math.round(vol*100)+'%',422,y+29,25,muted,{align:'right'})
    box(63,y+48,355,6,'#405369',4);box(63,y+48,355*vol,6,c,3)
    box(52+355*vol,y+39,22,25,c,7)
  })
  txt('A–K keys    Z / X octave '+options.octave,62,879,27,muted,{max:368})
  box(476,196,1408,168,'#182839',18)
  box(476,382,1408,277,'#192a3c',18)
  box(476,677,1408,220,'#182839',18)
  txt(selected?.[6]?.captured?'Est. staff':'Staff',506,226,25,base,{weight:650,max:116})
  if(selected)txt(name(selected)+' · '+(selected[5]||1),506,254,20,base,{max:114})
  txt('Roll',506,422,29,base,{weight:650})
  const kit=tracks.some(q=>row(q)>=0)
  txt(kit?'Drums':'Touch',506,719,29,amber,{weight:650})
  const top=Math.max(...melodic.map(q=>q[1]),60),bottom=Math.min(...melodic.map(q=>q[1]),60)
  const high=top+2,low=Math.min(bottom-2,high-16),unit=244/(high-low+1)
  const Y=m=>398+unit*(high-m)
  for(let m=low;m<=high;m++){
    if([1,3,6,8,10].includes(m%12))box(L,Y(m),W,unit,'#142234')
    if(m%12===0){stroke(L,Y(m)+unit/2,R,Y(m)+unit/2,line,1);txt(pitchName(m),599,Y(m)+unit/2+8,23,muted,{align:'right'})}
  }
  const lines=bars.length?bars.slice(start,start+2):[{at:0,duration:4*beat},{at:4*beat,duration:4*beat}]
  for(const [i,b] of lines.entries()){
    const px=x(b.at),beats=Math.max(1,Math.round(b.duration*(b.bpm||bpm)/60))
    txt(String(start+i+1+(doc.barOffset||0)).padStart(2,'0'),px+10,229,24,muted)
    for(let j=0;j<beats;j++){
      const gx=x(b.at+b.duration*j/beats)
      stroke(gx,397,gx,643,j?line:'#516981',j?1:2)
      stroke(gx,734,gx,889,j?line:'#516981',j?1:2)
      if(!kit&&gx<R-36&&W*b.duration/(beats*span)>65)txt(String(j+1),gx+7,718,21,muted)
    }
    stroke(px,252,px,320,'#8b9eb1')
  }
  let end=-1
  for(const c of doc.chords||[]){
    const px=x(c.at)
    if(px<L||px>=R-30||px<end)continue
    txt(c.name,px+65,229,24,amber,{max:Math.min(118,R-px-40)});end=px+130
  }
  g.save();g.beginPath();g.rect(488,231,1384,131);g.clip();g.translate(0,36)
  staff(g,visible,selected,tracks,x,beat,txt,stroke,box,cursor,origin,span)
  g.restore()
  for(const q of melodic){
    const a=Math.max(L,x(q[0])),b=Math.min(R,x(q[0]+q[2])),c=noteColor(tracks,q)
    g.globalAlpha=playing&&q[0]<=cursor&&cursor<q[0]+q[2]?1:.29+.66*(q[3]??.68)
    box(a,Y(q[1]),Math.max(3,b-a-3),Math.max(4,unit-1),c,3);g.globalAlpha=1
    if(q[6]?.captured&&b-a>68&&unit>=11){
      const label=pitchName(q[1])+(b-a>180?'    '+q[2].toFixed(2)+' s':'')
      txt(label,a+8,Y(q[1])-5,20,c,{weight:600,max:b-a-14})
    }
  }
  if(kit){
    const rows=['Kick','Snare','Hat','Other']
    rows.forEach((s,i)=>{
      const y=741+38*i
      txt(s,599,y+20,23,muted,{align:'right'})
      for(let j=0;j<32;j++)box(L+4+j*W/32,y,W/32-8,24,j%4?'#273c50':'#334e62',5)
    })
    for(const q of visible){
      const pad=row(q)
      if(pad<0)continue
      const px=x(q[0]),j=clamp(Math.floor((px-L)*32/W),0,31),y=741+38*Math.min(3,pad)
      box(L+4+j*W/32,y,W/32-8,24,noteColor(tracks,q),5)
      if(pad>2)txt(pads[pad][0],L+(j+.5)*W/32,y+19,19,'#132131',center)
    }
  }else{
    // A single scale across the view keeps differences in velocity
    // legible without inventing a time offset or a different dynamic.
    const attacks=new Map()
    for(const q of melodic)if(q[0]>=origin){
      if(!attacks.has(q[0]))attacks.set(q[0],[])
      attacks.get(q[0]).push(q)
    }
    txt('MIDI',599,757,21,muted,{align:'right'})
    txt('1–127',599,788,21,muted,{align:'right'})
    const starts=[...attacks.keys()].sort((a,b)=>a-b)
    const widths=starts.map((at,i)=>x(starts[i+1]??origin+span)-x(at))
    const scale=Math.min(152,...widths.filter(w=>w>=86).map(w=>w-16))
    for(const [i,at] of starts.entries()){
      const u=x(at),w=widths[i]
      const chord=attacks.get(at).slice().sort((a,b)=>b[1]-a[1])
      stroke(u,738,u,882,'#50687e',1.5)
      const height=Math.min(52,139/chord.length)
      chord.forEach((q,j)=>{
        const y=742+j*height,c=noteColor(tracks,q),v=q[3]??.68
        if(w<86){
          // A short gap cannot hold a comparable horizontal bar.
          const h=Math.min(42,height-1),b=Math.max(1,Math.min(8,w-2))
          box(u+1,y+h*(1-v),b,h*v,c,1)
          return
        }
        if(height>=26)txt(pitchName(q[1])+'   '+Math.round(127*v),u+8,y+16,21,c,{max:scale})
        const top=y+height*.60
        box(u+7,top,scale,Math.min(height*.31,8),'#34495d',2)
        box(u+7,top,scale*v,Math.min(height*.31,8),c,2)
      })
    }
    if(!melodic.length)txt('Note velocity appears here',L+26,798,24,muted)
  }
  const recordTime=Math.max(0,t-(doc.recordAt||0))
  const status=editing!==null?'Enter saves    •    Esc cancels':doc.recording?'Recording   '+Math.floor(recordTime/60)+':'+String(Math.floor(recordTime%60)).padStart(2,'0')+'   •   Stop to keep take':performance.now()<options.until?options.message:playing?
    elapsed<0?'Count-in':'Bar '+(live+1+(doc.barOffset||0))+' / '+(bars.length+(doc.barOffset||0)):notes.length?notes.length+' notes':'No score'
  const statusX=1853
  g.font='500 27px "Segoe UI",sans-serif'
  const statusW=Math.min(g.measureText(status).width,1030)
  box(statusX-statusW-8,692,statusW+14,36,'#182839')
  txt(status,statusX,718,27,playing?mint:muted,{align:'right',max:1030})
  if(playing){
    const px=x(cursor)
    stroke(px,238,px,888,'#ffc187b8',3)
    box(px-6,234,12,12,amber,5)
  }
  g.restore()
}
export default {id:'music',title:'Music',icon:'♫',fps:20,draw,host,read:s=>({...s.musicIndex,...s.tune,levels:s.musicLevels,playing:!!s.tune&&!s.tune.over})}

