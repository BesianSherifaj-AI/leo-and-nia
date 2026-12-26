// Desktop and host panel render the same plain score. Only input handlers make sound.
import {studioLive,studioSource} from '../sound.js'
import {renderWav} from '../instruments.js'
import {pitchName} from '../notes.js'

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
const keys=new Map()
let midiAccess=null,inputInstrument='piano',publish=null
function playKey(midi,velocity,instrument){
  studioLive(midi,velocity,instrument)
  publish?.('music',{action:'key',midi,velocity,instrument,source:studioSource})
}
const controller=()=>options.track
function release(){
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
  if(type===144||type===128)finger(key,n,type===144?v:0)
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
    if(key==='escape'){release();return}
    if(key===' '&&down){send('music',{action:doc.playing?'stop':'studio'});return}
    if(down&&(key==='z'||key==='x')){
      options.octave=clamp(options.octave+(key==='x'?1:-1),1,7);return
    }
    const note=keyNumber(key,options.octave)
    if(note!==null)finger(key,note,down?.76:0)
  },
  wheel(e,doc){
    const direction=Math.sign(e.deltaY)
    if(e.x>=476)options.bar=clamp(options.bar+2*direction,0,Math.max(0,(doc.bars?.length||0)-1))
    else if(e.y<417)options.songs=clamp(options.songs+direction,0,Math.max(0,(doc.songs?.length||0)-4))
    else options.tracks=clamp(options.tracks+direction,0,Math.max(0,tracksOf(doc.notes||[]).length-5))
  },
  pointer(e,doc,send){
    publish=send
    if(e.type&&e.type!=='pointerdown'||!e.type&&!e.down)return
    if(e.y>=34&&e.y<=107){
      const b=buttons.find(([,x,w])=>e.x>=x&&e.x<x+w)?.[0]
      if(b==='Play')send('music',{action:'studio'})
      if(b==='Stop'){release();send('music',{action:'stop'})}
      if(b==='MIDI')return midi()
      if(b==='WAV')return bounce(doc)
    }
    if(e.x<36||e.x>452)return
    if(e.y>=202&&e.y<410){
      const item=doc.songs?.[options.songs+Math.floor((e.y-202)/52)]
      if(item){options.bar=0;send('music',{action:'open',title:item.title})}
    }else if(e.y>=496&&e.y<856){
      const i=options.tracks+Math.floor((e.y-496)/72),q=tracksOf(doc.notes||[])[i]
      if(!q)return
      options.track=i;inputInstrument=name(q)
      if((e.y-496)%72>=40)send('music',{action:'mix',instrument:name(q),level:clamp((e.x-63)/355,0,1)})
    }
  }
}
if(typeof window!=='undefined'){
  window.addEventListener('blur',release)
  window.addEventListener('pagehide',release)
}

function staff(g,notes,selected,tracks,x,time,txt,stroke,box,cursor){
  const pitches=notes.filter(q=>row(q)===-1&&(!selected||id(q)===id(selected)))
  const low=pitches.length&&pitches.reduce((a,q)=>a+q[1],0)/pitches.length<60
  const mid=low?50:71
  const step=m=>7*Math.floor(m/12)+[0,0,1,1,2,3,3,4,4,5,5,6][m%12]
  for(let j=-2;j<3;j++)stroke(L,264+13*j,R,264+13*j,'#7890a6',1.5)
  // Conventional F and G clefs. Draw curves explicitly for machines without a music font.
  g.save();g.translate(555,264);g.lineCap='round'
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
  let lastEnd=null
  const groups=new Map()
  for(const q of pitches){
    if(!groups.has(q[0]))groups.set(q[0],[])
    groups.get(q[0]).push(q)
    if(lastEnd!=null&&q[0]-lastEnd>time*.45){
      const rest=x((q[0]+lastEnd)/2)
      if(rest>L+12&&rest<R-12){
        if(q[0]-lastEnd>=time*1.95)box(rest-8,258,16,6,muted)
        else{
          stroke(rest-3,251,rest+5,263,muted,3);stroke(rest+5,263,rest-3,270,muted,3)
          stroke(rest-3,270,rest+4,279,muted,3)
        }
      }
    }
    lastEnd=Math.max(lastEnd||0,q[0]+q[2])
  }
  let previous=-100
  for(const q of pitches){
    const px=x(q[0])+15,y=clamp(264-(step(q[1])-step(mid))*6.5,200,322)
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
    if(q[6]?.word&&px-previous>33){txt(q[6].word,px,348,24,ink,{max:92,...center});previous=px}
    if(Math.abs(cursor-q[0])<.035)box(px-7,356,14,4,mint,2)
  }
}
function draw(g,{w=1920,h=938,t=0},doc={}){
  const {notes=[],songs=[],bars=[],levels={},bpm=96,key='C',meter='4/4'}=doc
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
  txt(doc.title||'Music studio',122,65,40,ink,{weight:650,max:530})
  txt(doc.author||'No score open',123,103,28,muted,{max:530})
  txt((bars[start]?.bpm||bpm)+' bpm',698,82,32,ink,{weight:600})
  txt((bars[start]?.key||key)+'    '+(bars[start]?.meter||meter),900,82,32,mint,{max:212})
  for(const [label,u,width] of buttons){
    const bright=label==='Play'||label==='MIDI'&&midiAccess
    box(u,36,width,70,bright?mint:'#23384c',13)
    txt(label==='Play'&&playing?'Restart':label,u+width/2,81,30,bright?'#10312a':ink,{...center,weight:650})
  }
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
  box(36,436,418,466,'#192a3c',18)
  txt('Voices',62,479,32,ink,{weight:650})
  txt('Level',424,478,25,muted,{align:'right'})
  if(!tracks.length)txt('Add a voice in ABC',62,542,27,muted)
  options.tracks=Math.min(options.tracks,Math.max(0,tracks.length-5))
  tracks.slice(options.tracks,options.tracks+5).forEach((q,i)=>{
    const c=noteColor(tracks,q),y=496+72*i,k=name(q),vol=levels[k]??1
    if(q===chosen)box(49,y-3,392,69,'#21374a',9)
    box(62,y+14,14,14,c,4)
    txt(k[0].toUpperCase()+k.slice(1)+'  ·  '+(q[5]||1),90,y+29,27,ink,{max:244})
    txt(Math.round(vol*100)+'%',422,y+29,25,muted,{align:'right'})
    box(63,y+48,355,6,'#405369',4);box(63,y+48,355*vol,6,c,3)
    box(56+355*vol,y+41,14,20,c,5)
  })
  txt('A–K keys    Z / X octave '+options.octave,62,881,24,muted,{max:365})
  box(476,136,1408,228,'#182839',18)
  box(476,382,1408,277,'#192a3c',18)
  box(476,677,1408,225,'#182839',18)
  txt('Staff',506,180,29,base,{weight:650})
  txt('Roll',506,422,29,base,{weight:650})
  txt('Drums',506,719,29,amber,{weight:650})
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
    txt(String(start+i+1).padStart(2,'0'),px+10,180,27,muted)
    for(let j=0;j<beats;j++){
      const gx=x(b.at+b.duration*j/beats)
      stroke(gx,397,gx,643,j?line:'#516981',j?1:2)
      stroke(gx,734,gx,889,j?line:'#516981',j?1:2)
    }
    stroke(px,225,px,305,'#8b9eb1')
  }
  let end=-1
  for(const c of doc.chords||[]){
    const px=x(c.at)
    if(px<L||px>=R-30||px<end)continue
    txt(c.name,px+65,180,27,amber,{max:Math.min(118,R-px-40)});end=px+130
  }
  g.save();g.beginPath();g.rect(488,190,1384,170);g.clip()
  staff(g,visible,selected,tracks,x,beat,txt,stroke,box,cursor)
  g.restore()
  for(const q of melodic){
    const a=Math.max(L,x(q[0])),b=Math.min(R,x(q[0]+q[2])),c=noteColor(tracks,q)
    g.globalAlpha=playing&&q[0]<=cursor&&cursor<q[0]+q[2]?1:.29+.66*(q[3]??.68)
    box(a,Y(q[1]),Math.max(3,b-a-3),Math.max(4,unit-1),c,3);g.globalAlpha=1
  }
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
  const status=performance.now()<options.until?options.message:playing?
    elapsed<0?'Count-in':'Bar '+(live+1)+' / '+bars.length:notes.length?notes.length+' notes':'No score'
  txt(status,1853,718,27,playing?mint:muted,{align:'right',max:1030})
  if(playing){
    const px=x(cursor)
    stroke(px,198,px,888,'#ffc187b8',3)
    box(px-6,194,12,12,amber,5)
  }
  g.restore()
}
export default {id:'music',title:'Music',icon:'♫',fps:20,draw,host,read:s=>({...s.musicIndex,...s.tune,levels:s.musicLevels,playing:!!s.tune&&!s.tune.over})}

