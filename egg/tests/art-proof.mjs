import {paintPage,paintPiece} from '../web/ink.js'
import {record} from '../web/board.js'
import {compile} from '../web/strokes.js'
const params=new URLSearchParams(location.search)
const c=document.querySelector('canvas')
c.width=innerWidth;c.height=innerHeight
const make=(marks,by='Nia',paper='watercolour')=>marks.flatMap(t=>compile([t],{by,paper})).map(({strokes:m},i)=>record({...m,id:i+1,at:i*2}))
const proof=make([
  {d:'M11 16 Q36 13 61 16 T138 14',tool:'watercolour',width:17,color:'#164d99',pressure:[1,.8]},
  {d:'M82 11 Q115 15 133 20',tool:'watercolour',width:9,color:'#bf6d27',pressure:[.1,1]},
  {d:'M11 40 Q32 37 68 40 T139 36',tool:'oil',color:'#224c25',width:15,pressure:[1.1,.43]},
  {d:'M11 62 Q32 59 66 60 T139 62',tool:'charcoal',color:'#302b2a',width:13,pressure:[1.1,.08]},
  {d:'M11 82 Q31 77 61 82 T138 80',tool:'pastel',color:'#c35c22',width:11,pressure:[1,.45]},
  {d:'text 65 96 5 Nia & Leo 26.12',color:'#223242',tool:'ink',width:.48}
])
const effects=make([
  {d:'rect 10 8 40 27',layer:'background',color:'none',fill:'cadetblue',tool:'oil'},
  {d:'circle 30 21 12',pattern:'hatch',fill:'tan',color:'none',width:.65},
  {d:'circle 88 55 22',pattern:'dots',fill:'olive',color:'none',width:1.7},
  {d:'rect 94 6 42 31',fill:'maroon',tool:'pastel',color:'none'},
  {d:'line 14 30 22 34',tool:'smudge',width:6},
  {d:'line 42 25 56 20',tool:'eraser',width:4},
  {d:'circle 86 45 18',tool:'watercolour',fill:'#ba852e',color:'none'}
])
const list=['hard','pencil','soft','chalk','charcoal','pastel','ink','marker','spray','neon','knife','acrylic','oil','watercolour']
const sampler=make(list.flatMap((tool,i)=>{
  const x=i<7?5:80,y=10+i%7*13.5
  return [{d:'text '+x+' '+y+' 3.6 '+tool,width:.38,color:'#293641'},{d:'M'+(x+34)+' '+(y-1)+'q13 -6 21 -1t12 -1',tool,color:['#273c48','#a93d2c','#215e82'][i%3],width:6,pressure:[1,.42]}]
}),'Leo','sketch')
function checks(){
  const canvas=()=>{const b=document.createElement('canvas');b.width=1024;b.height=683;return b}
  const a=canvas(),b=canvas(),pixels=c=>c.getContext('2d').getImageData(0,0,1024,683).data
  const same=()=>{const u=pixels(a),v=pixels(b);return u.every((x,i)=>x===v[i])}
  const rows=proof.concat(sampler,effects)
  for(let i=1;i<=rows.length;i+=5)paintPiece(a,rows.slice(0,i))
  paintPiece(a,rows);paintPiece(b,JSON.parse(JSON.stringify(rows)))
  const replay=same(),u=pixels(a),v=pixels(b),delta=u.reduce((a,x,i)=>a+(x!==v[i]),0),many=Array.from({length:2000},(_,i)=>record({...compile([{d:'M5 '+(5+i%86)+'l5 3',width:.25}],{paper:'watercolour'})[0].strokes,id:i+1,at:i}))
  const t=performance.now();paintPiece(a,many);const cold=performance.now()-t
  const t1=performance.now();paintPiece(a,[...many,proof[2]]);const append=performance.now()-t1
  const t2=performance.now();paintPiece(a,[...many,proof[2],many[0]]);const pen=performance.now()-t2
  return {replay,delta,cold,append,pen}
}
async function threaded(){
  const ref=document.createElement('canvas')
  ref.width=1024;ref.height=512
  const {paintBoard}=await import('../web/ink.js')
  const worker=new Worker(new URL('../web/paint-thread.js',import.meta.url),{type:'module'})
  const receive=rows=>new Promise((resolve,reject)=>{
    worker.onerror=e=>reject(Error(e.message))
    worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.bitmap)
    worker.postMessage({width:1024,height:512,start:0,tail:rows})
  })
  try{
    const test=proof.concat(effects),bitmap=await receive(test)
    const g=ref.getContext('2d',{willReadFrequently:true}),pixels=()=>g.getImageData(0,0,1024,512).data
    g.drawImage(bitmap,0,0);bitmap.close()
    const fromWorker=pixels()
    paintBoard(ref,test)
    const main=pixels()
    return {threadDelta:main.reduce((n,b,i)=>n+(b!==fromWorker[i]),0)}
  }finally{worker.terminate()}
}
window.lab={checks,threaded,async verify(){return {...checks(),...await threaded()}}}
if(params.has('tablet')){
  const {default:app}=await import('../web/apps/paint.js')
  const g=c.getContext('2d')
  g.scale(c.width/1920,c.height/938)
  const ui={panel(x,y,w,h,fill,r){g.fillStyle=fill;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()},
    text(value,x,y,size,color,o){g.fillStyle=color;g.font=o.weight+' '+size+'px Segoe UI';g.fillText(value,x,y,o.max)}}
  app.draw(g,{w:1920,h:938,t:1,active:true},{lines:proof},ui)
}else if(params.has('sampler'))paintPiece(c,sampler)
else paintPage(c,proof,{zoom:params.has('close')?[16,3,66,44]:undefined})
document.title='ready'
