// Viewer only. Feed the merged room.s from remote.js, never interpolated frames.
// Keep a projection of physical outcomes, never a reference to the room or a log
// of captions, event strings, drawings, people, names or requests.
const capacity=48,limit=24
const weather=new Map([['clear','Skies cleared'],['snow','Snow began'],['rain','Rain began'],
  ['aurora','Aurora appeared'],['fireflies','Fireflies appeared']])
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null
const validTime=t=>Number.isFinite(t)&&t>=0&&Number.isSafeInteger(Math.round(t*1000))
function stamp(t){
  const ms=Math.round(t*1000),two=n=>String(Math.floor(n)).padStart(2,'0')
  return two(ms/3600000)+':'+two(ms/60000%60)+':'+two(ms/1000%60)+'.'+String(ms%1000).padStart(3,'0')
}
function facts(s){
  const beds=Array.isArray(s.garden)?s.garden.slice(0,4).map(b=>
    b===null?0:Number.isFinite(b?.grown)&&b.grown>=0&&b.grown<=1?b.grown===1?2:1:null):[]
  const gallery=Array.isArray(s.gallery)?count(s.gallery.length?s.gallery.at(-1)?.id:0):null
  const sky=weather.has(s.sky?.weather)?s.sky.weather:null
  // New boards omit "over". The worker later resets it to null.
  const over=s.game&&s.game.over==null?0:validTime(s.game?.over)?s.game.over:null
  const hoops=s.hoops&&Object.values(s.hoops).reduce((n,p)=>n+(count(p?.made)??NaN),0)
  return {beds,gallery,frames:gallery===null?0:Math.min(s.gallery.length,6),sky,over,
    hoops:count(hoops),built:count(s.built),basket:count(s.basket),
    red:count(s.soccer?.red),blue:count(s.soccer?.blue)}
}

// Capture diagrams from a small allowlist of facts. Never sample the scene
// canvas, which can show private words, artwork, names or computer screens.
function illustration(kind,f,game){
  const circle=(x,y,r,color)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'"/>'
  const label=(x,y,n)=>'<text x="'+x+'" y="'+y+'" font-family="sans-serif" font-weight="bold" font-size="23" text-anchor="middle" fill="white">'+n+'</text>'
  let bg='#16333c',ink=''
  if(kind==='garden'||kind==='harvest'){
    bg='#21483f'
    f.beds.forEach((b,i)=>{
      if(b===null)return
      ink+='<g transform="translate('+(21+39*i)+' 67)"><path fill="#cf8157" d="M-14 -12h28l-4 21h-20z"/>'
      if(b)ink+='<path fill="#9de3a3" d="M-1 -12v-10q-13 -1 -13 -13q11 0 14 10q3 -10 14 -10q0 12 -12 13v10z"/>'
      if(b===2)ink+=circle(0,-40,8,'#ffd077')
      ink+='</g>'
    })
    if(!f.beds.length)ink=label(80,53,f.basket)
  }else if(kind==='football'){
    bg='#144537'
    ink='<path fill="none" stroke="#488575" stroke-width="2" d="M8 9h144v72H8zM80 9v72"/>'
      +circle(43,45,26,'#ab4344')+circle(117,45,26,'#3264a0')+label(43,53,f.red)+label(117,53,f.blue)
  }else if(kind==='game'){
    ink='<path fill="none" stroke="#80aaa5" stroke-width="2" d="M44 33h72M44 57h72M68 9v72M92 9v72"/>'
    const first=game.pair?.[0]||'Leo'
    game.cells.slice(0,9).forEach((v,i)=>{
      if(!v)return
      ink+='<g transform="translate('+(56+i%3*24)+' '+(21+Math.floor(i/3)*24)+')" stroke-width="3" fill="none">'
        +(v===first?'<path stroke="#ffc477" d="M-6 -6l12 12m-12 0l12 -12"/>':'<circle r="7" stroke="#80d6ef"/>')+'</g>'
    })
  }else if(kind==='weather'){
    bg=f.sky==='clear'?'#4587a1':'#203453'
    if(f.sky==='clear')ink=circle(95,32,21,'#ffe294')
    else if(f.sky==='aurora')ink='<path fill="none" stroke="#7eecce" stroke-width="13" d="M-6 49Q45 -8 82 25T167 8"/>'
    else for(let i=0;i<16;i++){
      const x=i*43%150+6,y=i*31%50+9
      ink+=f.sky==='rain'?'<path stroke="#9acded" stroke-width="2" d="M'+x+' '+y+'l-4 9"/>':circle(x,y,2,f.sky==='snow'?'#fff':'#ffe577')
    }
    ink+='<path fill="#24615d" d="M0 67l34 -21l41 29l53 -28l32 17v26H0z"/>'
  }else if(kind==='gallery'){
    for(let i=0;i<f.frames;i++)ink+='<rect x="'+(16+i%3*45)+'" y="'+(12+Math.floor(i/3)*37)+'" width="38" height="28" rx="2" fill="#6cafaa" stroke="#f9d08b" stroke-width="4"/>'
  }else if(kind==='build'){
    ink='<path fill="#ffd891" d="M14 31l28 -15l28 15l-28 16z"/><path fill="#dd9157" d="M14 31l28 16v29L14 60z"/><path fill="#aa623e" d="M42 47l28 -16v29L42 76z"/>'+label(113,54,f.built)
  }else if(kind==='hoops'){
    ink=circle(45,45,26,'#ef9859')+'<path fill="none" stroke="#713d2e" stroke-width="2" d="M19 45h52M45 19v52M28 25q20 20 0 40M62 25q-20 20 0 40"/>'+label(115,53,f.hoops)
  }
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" rx="10" fill="'+bg+'"/>'+ink+'</svg>'
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
}

export function createMoments({chronicle=true,clips=true}={}){
  let entries=[],marks=[],previous=null,time=null,observedAt=0,sequence=0,ack=0,lost=0,illustrate=false
  function seen(){ack=sequence;lost=0}
  function clear(){entries=[];marks=[];previous=null;time=null;seen()}
  function pictures(on){
    illustrate=chronicle&&on===true
    if(!illustrate)for(const row of [...entries,...marks])delete row.image
  }
  function row(kind,title){
    return {id:'m'+ ++sequence,kind,title,time,stamp:stamp(time),utc:new Date(observedAt).toISOString()}
  }
  function update(s){
    if((!chronicle&&!clips)||!validTime(s?.time))return false
    const reset=time!==null&&s.time<time
    if(reset)clear()
    time=s.time
    observedAt=Date.now()
    if(!chronicle)return reset
    const a=previous,b=facts(s)
    previous=b
    if(!a)return reset
    const before=sequence
    function add(kind,title){
      const entry=row(kind,title)
      entry.order=sequence
      if(illustrate){
        try{entry.image=illustration(kind,b,s.game)}
        catch{} // The text and the marker still work if a diagram cannot be drawn.
      }
      entries.unshift(entry)
      if(entries.length>capacity&&entries.pop().order>ack)lost++
    }
    const rose=k=>a[k]!==null&&b[k]!==null&&b[k]>a[k]
    if(rose('built'))add('build','Completed builds rose from '+a.built+' to '+b.built)
    if(rose('gallery'))add('gallery','New artwork hung in the gallery')
    b.beds.forEach((bed,i)=>{
      const old=a.beds[i],name='Garden bed '+(i+1)
      if(bed===2&&(old===0||old===1))add('garden',name+' is ready for harvest')
      else if(bed===1&&old===0)add('garden',name+' was planted')
    })
    if(rose('basket'))add('harvest','Harvest count rose from '+a.basket+' to '+b.basket)
    const scoresValid=['red','blue'].every(k=>a[k]!==null&&b[k]!==null&&b[k]>=a[k])
    if(scoresValid&&(rose('red')||rose('blue')))
      add('football','Football · Red '+b.red+' – '+b.blue+' Blue')
    if(rose('hoops'))add('hoops','Basketball · '+b.hoops+' baskets made')
    if(rose('over')&&b.over<=time+.01)add('game','Tic-tac-toe round finished')
    if(a.sky&&b.sky&&a.sky!==b.sky)add('weather',weather.get(b.sky))
    return sequence!==before
  }
  function mark(id){
    if(!clips||time===null||marks.length>=limit)return false
    if(id===undefined){
      if(marks.some(m=>m.kind==='manual'&&m.time===time))return false
      marks.unshift(row('manual','Live bookmark'))
    }else{
      const entry=entries.find(e=>e.id===id)
      if(!entry||marks.some(m=>m.id===id))return false
      marks.unshift(entry)
    }
    return true
  }
  function remove(id){
    const i=marks.findIndex(m=>m.id===id)
    if(i<0)return false
    marks.splice(i,1)
    return true
  }
  function read(){
    const cards=entries.map(({order,...e})=>({...e,fresh:order>ack}))
    return {entries:cards,marks:marks.map(({order,...m})=>m),unseen:cards.filter(e=>e.fresh).length,
      lost,pictures:illustrate,limit}
  }
  function exportJSON(){
    return JSON.stringify({format:'viewer-bookmarks/1',
      clock:'time is world seconds at the observed snapshot. stamp is HH:MM:SS.mmm on that clock. utc is viewer observation time. No video or recording offsets.',
      marks:marks.map(({id,kind,title,time,stamp,utc})=>({id,kind,title,time,stamp,utc})).sort((a,b)=>a.time-b.time)},null,2)
  }
  return {update,read,seen,mark,remove,exportJSON,pictures,clear}
}
