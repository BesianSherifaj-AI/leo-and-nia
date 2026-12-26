// The real scene of the Egg, photographed from any place. Nothing here belongs to the Egg.
// ../tools/shot.py . work/a.jpg --size 1280x720 --page tests/lab/room.html "pos=0,1.7,5&at=0,1.2,0&fov=50&hour=14"
// pos, at = camera and target in metres   fov   hour=0..24   weather=clear|rain|snow|…   quality=…
// put={"Leo":[x,z,yaw],"Nia":[x,z,yaw]}   act={"Leo":[engine actions]}   set={"grid":{…}} deep-merged into the world
// setup=<module next to this file> exports default (s,tools)=>{} and may prepare anything.   Times after @ run the world.
import * as engine from '../../web/engine.js'
import {createScene} from '../../web/scene.js'
import {Vector3} from '../../web/vendor/three.module.min.js'
const get=window.fetch
window.fetch=(url,...a)=>get(typeof url==='string'&&url.startsWith('/models/')?new URL('../../web'+url,import.meta.url):url,...a)
const q=new URLSearchParams(location.search),json=(k,d)=>{try{return JSON.parse(q.get(k))??d}catch{return d}},three=(k,d)=>(q.get(k)||d).split(',').map(Number)
const s=engine.createWorld(),report={},voices={}
s.people.You.away=true
Object.assign(s.sky,{hour:Number(q.get('hour')??14),sync:false,rate:0,weather:q.get('weather')||'clear'})
s.show={bodies:'real'}
const deep=(a,b)=>{for(const k in b)b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?deep(a[k]??={},b[k]):a[k]=b[k]}
deep(s,json('set',{}))
for(const [n,[x,z,yaw=Math.PI]] of Object.entries(json('put',{}))){Object.assign(s.people[n],{x,z,yaw});engine.snapPose(s,n)}
for(const [n,list] of Object.entries(json('act',{})))engine.enqueue(s,n,list)
const room=createScene(document.querySelector('canvas'),()=>{},false,null,{ratio:1,tags:q.has('tags'),quality:q.get('quality')||undefined,mouth:n=>voices[n],bubbles:()=>false})
const shot=()=>room.setShot({pos:new Vector3(...three('pos','0,1.9,5.6')),target:new Vector3(...three('at','0,1.1,0')),fov:Number(q.get('fov')||50)})
if(q.get('setup'))await (await import('./'+q.get('setup').replace(/[^\w.-]/g,''))).default(s,{engine,room,voices,report,query:q})
Object.assign(s,{blocks:s.grid.cells,news:{n:1,all:true},notes:s.notes||{},gear:s.gear||{},shots:s.shots||[],sheets:{wall:s.lines,garden:s.boards.garden.lines}})
const draw=dt=>{s.sky.light=s.sky.hour;shot();room.render(s,'Live',dt)}
const until=performance.now()+Number(q.get('wait')||2600)
while(performance.now()<until){draw(1/60);await new Promise(requestAnimationFrame)}
window.lab={s,room,engine,info:()=>({...report,...room.info().render,memory:room.info().memory}),step(t){for(let i=0;i<Math.round(t*60);i++)engine.tick(s,1/60);for(let i=0;i<8;i++)draw(t/8||1/60)},
  // Milliseconds per picture, measured with the graphics card finishing each one.
  speed(n=90){const g=document.querySelector('canvas').getContext('webgl2'),px=new Uint8Array(4),t=performance.now();for(let i=0;i<n;i++){draw(1/60);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px)}return +((performance.now()-t)/n).toFixed(2)}}
document.title='ready'
