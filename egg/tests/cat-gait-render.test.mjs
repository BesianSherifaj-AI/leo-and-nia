// The cat as the page draws it: every check reads the matrices of the real renderer, without a graphics card.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import * as T from '../web/vendor/three.module.min.js'
import {createAnimalBodies} from '../web/animalbody.js'

const speed=1.35,tolerance=.0001
const cat={id:'cat',kind:'cat',x:10.8,y:0,z:4.7,yaw:0,headYaw:0,phase:.6,walk:0,mode:'sun'}
const one=[1,7,8,2,5,3],plain=[1,1,4,2,1,1]
function show(t){
  const scene=new T.Scene(),body=createAnimalBodies(scene,T);t.after(()=>body.dispose())
  const [bodies,heads,legs,eyes,tails,beaks]=scene.children,m=new T.Matrix4()
  const at=(mesh,i,x=0,y=0,z=0)=>{mesh.getMatrixAt(i,m);return new T.Vector3(x,y,z).applyMatrix4(m)}
  const lowest=()=>Math.min(...scene.children.flatMap(mesh=>Array.from({length:mesh.count},(_,i)=>{
    mesh.getMatrixAt(i,m);const p=mesh.geometry.attributes.position,v=new T.Vector3();let low=Infinity
    for(let j=0;j<p.count;j++)low=Math.min(low,v.fromBufferAttribute(p,j).applyMatrix4(m).y)
    return low
  })))
  const bytes=()=>scene.children.map(b=>[b.count,...b.instanceMatrix.array.subarray(0,b.count*16),...b.instanceColor.array.subarray(0,b.count*3)])
  // A cat drawn alone: skull, muzzle, four paws (front left, front right, back left, back right), neck.
  // Each leg is a lower and an upper piece, .34 long before scaling.
  const pose=()=>({body:at(bodies,0),skull:at(heads,0),nose:at(beaks,0),
    paws:[0,1,2,3].map(i=>at(heads,2+i)),
    legs:[0,1,2,3].map(i=>{
      const foot=at(legs,2*i,0,-.17),joint=at(legs,2*i,0,.17),joint2=at(legs,2*i+1,0,-.17),hip=at(legs,2*i+1,0,.17)
      return {foot,joint,hip,gap:joint.distanceTo(joint2),bend:foot.clone().sub(joint).angleTo(hip.clone().sub(joint))*180/Math.PI,long:foot.distanceTo(joint)+joint.distanceTo(hip)}
    })})
  return {scene,bodies,heads,at,lowest,bytes,pose,counts:()=>scene.children.map(b=>b.count),
    draw:(list,time)=>body.update({enabled:true,list:[list].flat()},time)}
}
const gaited=(r,label)=>assert.deepEqual(r.counts(),one,label+': the cat is drawn with its jointed body')
// Every leg is joined at knee and hip, bends, and neither folds through itself nor stretches.
function joints(r,label,[small,large]=[60,179.9]){
  const p=r.pose()
  for(const [i,leg] of p.legs.entries()){
    assert.ok(leg.gap<1e-5,label+' leg '+i+' comes apart at the knee')
    assert.ok(leg.bend>=small&&leg.bend<=large,label+' leg '+i+' bends '+leg.bend)
    assert.ok(leg.long>.12&&leg.long<.32,label+' leg '+i+' is '+leg.long+' long')
    assert.ok(Math.abs(leg.hip.y-p.body.y)<1e-5&&Math.hypot(leg.hip.x-p.body.x,leg.hip.z-p.body.z)<.14,label+' leg '+i+' leaves the body')
    assert.ok(Math.hypot(leg.foot.x-p.paws[i].x,leg.foot.z-p.paws[i].z)<1e-5,label+' leg '+i+' misses its paw')
  }
  assert.ok(r.lowest()>-1e-5,label+' goes below the ground: '+r.lowest())
  return p
}
// The engine moves an animal every half second. Draws `seconds` of that and calls each(pose) per picture.
function walk(r,a,{seconds,fps=60,from=0,turn=0,each}){
  let steps=0
  for(let i=0;i<=seconds*fps;i++){
    const time=i/fps
    while(time>=(steps+1)*.5-1e-9){steps++;a.yaw+=turn;a.x+=Math.sin(a.yaw)*speed*.5;a.z+=Math.cos(a.yaw)*speed*.5;a.walk=speed}
    r.draw({...a},from+time);each(r.pose(),time)
  }
}
const resting=.018,up=p=>p.y>resting+1e-6
function planted(track){
  let drift=0,stands=0
  for(let i=0;i<4;i++){
    let start=null
    for(const p of track.map(v=>v.paws[i])){
      if(up(p)){start=null;continue}
      if(!start){start=p;stands++}
      drift=Math.max(drift,Math.hypot(p.x-start.x,p.z-start.z))
    }
  }
  return {drift,stands}
}

test('neutral: the cat stands on four paws under its hips, left and right alike',t=>{
  const r=show(t);r.draw(cat,0);gaited(r,'neutral')
  const p=joints(r,'neutral'),[fl,fr,bl,br]=p.paws
  assert.ok(p.paws.every(v=>!up(v)))
  for(const [l,q] of [[fl,fr],[bl,br]]){assert.ok(Math.abs(l.x+q.x-2*cat.x)<1e-5);assert.ok(Math.abs(l.z-q.z)<1e-5);assert.ok(q.x-l.x>.09)}
  assert.ok(fl.z-bl.z>.2);assert.ok(p.skull.z>p.body.z&&p.nose.z>p.skull.z)
  assert.ok(p.body.y>.22&&p.body.y<.26)
  // Standing still, it keeps every paw where it is.
  const before=p.paws;for(let i=1;i<120;i++)r.draw(cat,i/60)
  r.pose().paws.forEach((v,i)=>assert.ok(v.distanceTo(before[i])<1e-6))
})

test('walk: diagonal pairs swing together and in turn, the body glides on and the joints stay in range',t=>{
  const r=show(t),track=[]
  walk(r,{...cat},{seconds:5,each:p=>{gaited(r,'walk');joints(r,'walk');track.push(p)}})
  const swings=[]
  for(const p of track){
    const [fl,fr,bl,br]=p.paws.map(up)
    assert.equal(fl,br,'front left goes with back right');assert.equal(fr,bl,'front right goes with back left')
    assert.ok(!(fl&&fr),'one pair always stands')
    const now=fl?'a':fr?'b':''
    if(now&&now!==swings.at(-1))swings.push(now)
  }
  assert.ok(swings.length>20,'only '+swings.length+' steps')
  const lift=Math.max(...track.flatMap(p=>p.paws.map(v=>v.y)))-resting
  assert.ok(lift>.03&&lift<.05,'paw lift '+lift)
  for(let i=1;i<track.length;i++){const d=track[i].body.z-track[i-1].body.z;assert.ok(d>=-1e-5&&d<speed/60*1.1,'the body jumps '+d)}
})

test('a paw that stands does not slide while the body walks on, at any picture rate and in a curve',t=>{
  const seen=[]
  for(const fps of [30,60,144])for(const turn of [0,.35]){
    const r=show(t),track=[]
    walk(r,{...cat},{seconds:6,fps,turn,each:p=>{gaited(r,'planted');track.push(p)}})
    const {drift,stands}=planted(track);seen.push(drift)
    assert.ok(stands>40,fps+' pictures: only '+stands+' stances')
    assert.ok(track.at(-1).body.distanceTo(track[0].body)>1.5)
    assert.ok(drift<=tolerance,fps+' pictures, turn '+turn+': a standing paw slid '+drift+' m')
  }
  t.diagnostic('largest slide of a standing paw: '+(Math.max(...seen)*1000).toFixed(6)+' mm, allowed '+tolerance*1000+' mm')
})

test('play: lower than standing, the tail moves, and the joints stay in range',t=>{
  const r=show(t),a={...cat,mode:'play'};r.draw(cat,0);const stood=r.pose(),tip=[]
  for(let i=1;i<=180;i++){r.draw(a,i/60);gaited(r,'play');joints(r,'play');tip.push(r.at(r.scene.children[4],4).x)}
  assert.ok(r.pose().body.y<stood.body.y-.015)
  assert.ok(Math.max(...tip)-Math.min(...tip)>.03)
})

test('sleep: the cat sinks down with folded legs, and gets up again',t=>{
  const r=show(t),a={...cat,mode:'sleep'};r.draw(cat,0);const stood=r.pose()
  let last=stood.body.y
  for(let i=1;i<=90;i++){r.draw(a,i/60);gaited(r,'sleep');const p=joints(r,'sleep',[30,179.9]);assert.ok(Math.abs(p.body.y-last)<.01,'sinks, does not drop');last=p.body.y}
  const p=r.pose();assert.ok(p.body.y<stood.body.y*.5);assert.ok(p.skull.y<stood.skull.y*.5)
  p.legs.forEach((leg,i)=>assert.ok(leg.bend<stood.legs[i].bend-20,'leg '+i+' is not folded'))
  for(let i=91;i<=180;i++)r.draw(cat,i/60)
  assert.ok(Math.abs(r.pose().body.y-stood.body.y)<.006)
})

test('one animated body per cat id; a cat without a behaviour or with a broken number keeps the plain drawing',t=>{
  const r=show(t)
  r.draw([cat,{...cat,x:15}],0);gaited(r,'repeated id');assert.ok(Math.abs(r.pose().body.x-cat.x)<1e-5)
  r.draw([cat,{...cat,id:'cat2',x:15}],.1);assert.deepEqual(r.counts(),one.map(n=>2*n))
  const {mode,...bare}=cat;r.draw(bare,.2);assert.deepEqual(r.counts(),plain)
  for(const wrong of [{yaw:NaN},{y:null},{headYaw:Infinity},{phase:'x'}])assert.doesNotThrow(()=>{r.draw({...cat,...wrong},.3);assert.deepEqual(r.counts(),plain)})
  r.draw([],.4);assert.deepEqual(r.counts(),[0,0,0,0,0,0])
  // A hen that carries the same id is another animal and keeps a memory of her own.
  const hen={...cat,kind:'hen',x:14,mode:'idle'};r.draw(hen,1);const alone=r.bytes()
  const both=show(t);both.draw([hen,cat],1);assert.deepEqual(both.counts(),[2,17,16,4,10,8])
  const m=new T.Matrix4();both.bodies.getMatrixAt(0,m);assert.deepEqual([...m.elements],alone[0].slice(1,17))
})

test('the cat changes nothing in the drawing of the dog and the birds beside it',t=>{
  const others=['dog','hen','cock','bird'].map((kind,i)=>({id:kind,kind,x:i*2,y:0,z:1,yaw:i*.5,headYaw:.1,phase:i*.7,walk:.6,mode:kind==='hen'?'walk':'rest'}))
  const alone=show(t),beside=show(t),a={...cat},rows=r=>r.scene.children.map(b=>Array.from({length:b.count},(_,i)=>
    [...b.instanceMatrix.array.subarray(i*16,i*16+16),...b.instanceColor.array.subarray(i*3,i*3+3)].join()))
  for(let i=0;i<=120;i++){
    if(i%30===1){a.z+=.675;others[1].x+=.3}
    alone.draw(others.map(o=>({...o})),i/60);beside.draw([...others.map(o=>({...o})),{...a}],i/60)
    const want=rows(alone),got=rows(beside)
    want.forEach((list,b)=>{const pool=new Set(got[b]);assert.ok(list.every(row=>pool.has(row)),'picture '+i+', batch '+b);assert.equal(got[b].length-list.length,one[b])})
  }
})

test('drawing twice at one moment changes nothing, a jump starts anew, and the record is only read',t=>{
  const r=show(t),a=Object.freeze({...cat,z:5.1});r.draw(cat,0);r.draw(a,.2);const first=r.bytes()
  r.draw(a,.2);assert.deepEqual(r.bytes(),first)
  const far=Object.freeze({...cat,x:20});r.draw(far,.3);const fresh=show(t);fresh.draw(far,.3);assert.deepEqual(r.bytes(),fresh.bytes())
  r.draw(far,0);fresh.draw(far,9);fresh.draw(far,0);assert.deepEqual(r.bytes(),fresh.bytes())
})

test('sixty jointed cats fit in the shared meshes',t=>{
  const r=show(t),list=Array.from({length:60},(_,i)=>({...cat,id:'cat'+i,x:i}))
  for(const time of [0,.25,.5]){r.draw(list.map(a=>({...a,z:a.z+time})),time);assert.deepEqual(r.counts(),one.map(n=>60*n))}
  for(const m of r.scene.children){assert.ok(m.count<=m.instanceMatrix.count);assert.ok(m.instanceMatrix.array.subarray(0,m.count*16).every(Number.isFinite))}
})

test('the cat of a real world walks to its night place with planted paws and lies down there',t=>{
  const s=E.createWorld();s.settings={auto:false};s.sky.sync=false;s.sky.rate=1;s.sky.hour=23
  const a=s.wildlife.list.find(v=>v.kind==='cat'),r=show(t),track=[];a.x=14;a.z=4.7
  for(let i=0;i<20*60;i++){E.tick(s,1/60);r.draw({...a},s.time);gaited(r,'picture '+i);joints(r,'picture '+i,[30,179.9]);track.push(r.pose())}
  assert.equal(a.mode,'sleep');assert.ok(Math.hypot(a.x-10.8,a.z-4.7)<.2)
  const {drift,stands}=planted(track);assert.ok(stands>15);assert.ok(drift<=tolerance,'slid '+drift)
  assert.ok(track.at(-1).body.y<.12,'the cat lies down')
})
