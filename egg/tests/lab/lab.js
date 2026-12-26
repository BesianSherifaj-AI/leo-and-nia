// A quiet stage for the realistic bodies. Nothing here belongs to the Egg.
// ?who=leo|nia|both  cam=face|side|three|body|back|hands|feet  light=day|warm|night  models=<url of a folder with leo.glb and nia.glb>
// shapes={"jawOpen":0.5}   state={"joints":{"headYaw":30}} over the engine state
// act=[{"op":"walk","amount":2}]  real engine actions for Leo (and the same for Nia with who=both or nia)
// window.lab.step(seconds) moves time on in 1/60 s steps and draws. window.lab.info() gives numbers.
import {createPicture} from '../../web/picture.js'
import * as T from '../../web/vendor/three.module.min.js'
import {createWorld,enqueue,tick,snapPose} from '../../web/engine.js'
import {loadHuman} from '../../web/human.js'
import {createMotion} from '../../web/motion.js'
import {createSoft} from '../../web/soft.js'
import {createFace} from '../../web/face.js'
const q=new URLSearchParams(location.search),json=(k,d)=>{try{return JSON.parse(q.get(k))??d}catch{return d}}
const who=q.get('who')||'nia',cam=q.get('cam')||'three',light=q.get('light')||'day',names=who==='both'?['Leo','Nia']:[who==='leo'?'Leo':'Nia']
const canvas=document.querySelector('canvas'),quality=q.get('quality')||'high'
const picture=createPicture({canvas,quality,auto:false,preserve:true}),{gl}=picture
picture.post.setCurve(q.get('curve'))
const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,.03,60),focus=new T.Vector3()
picture.light.attach(scene)
scene.background=new T.Color(({night:0x141a28,warm:0xbd9e7e})[light]??0xd9d2c6)
const floor=new T.Mesh(new T.CircleGeometry(12,64),new T.MeshStandardMaterial({color:0xcdbfa8,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor)
const s=createWorld(),people=[],clock={t:0,alive:true}
const sky={hour:({warm:17.5,night:23})[light]??10,weather:q.get('weather')||'clear'}
picture.light.set({s:{sky},focus})
await picture.ready
// Free floor in the middle of the Egg, side by side, both looking down -Z.
names.forEach((n,i)=>{const p=s.people[n];p.x=names.length>1?(i?.45:-.45):0;p.z=2.2;p.yaw=0})
s.people.You.x=4;s.people.You.z=4.5
for(const n in s.people)snapPose(s,n)
for(const n of names){
  const body=await loadHuman(n.toLowerCase(),s.cast?.[n]?.look||{},{quality:quality==='low'?'low':'high',...(q.get('models')?{from:q.get('models')}:{})})
  scene.add(body.root);for(const [k,v] of Object.entries(json('shapes',{})))body.shape(k,v)
  people.push({n,body,motion:createMotion(body),soft:createSoft(body,{firm:n==='Leo'}),face:createFace(body,{name:n})})
}
const act=json('act',[]);if(act.length)for(const n of names)enqueue(s,n,act)
const over=json('state',{}),deep=(a,b)=>{for(const k in b)b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?deep(a[k]??={},b[k]):a[k]=b[k]}
const views={face:[.05,1.60,.62,1.585],side:[.62,1.6,.05,1.585],three:[.42,1.62,.55,1.57],bust:[.35,1.5,1.62,1.425],body:[.9,1.25,3.9,.92],left:[-3.9,1.2,.3,.92],back:[-.7,1.3,-3.9,.92],hands:[.5,1.15,1.15,.95],feet:[.7,.45,1.3,.15]}
function look(){
  const p=s.people[names[0]],mid=names.length>1?(s.people[names[0]].x+s.people[names[1]].x)/2:p.x,[a,b,c,h]=views[cam]||views.three,wide=names.length>1?1.5:1
  // Portraits follow the head. A relaxed stance puts it a hand's breadth beside the feet.
  const head=['face','side','three','bust'].includes(cam)&&people[0]?.body.bones.head
  if(head){head.getWorldPosition(focus);camera.position.set(focus.x+a,focus.y+b-1.545,focus.z-.03-c);camera.lookAt(focus.x,focus.y+h-1.545,focus.z-.03);return}
  camera.position.set(mid+a*wide,b+p.y,p.z-c*wide);camera.lookAt(focus.set(mid,h+p.y,p.z))
}
function draw(dt){
  const w=innerWidth,h=innerHeight;picture.resize(w,h,1);camera.aspect=w/h;camera.updateProjectionMatrix();look()
  for(const o of people){const p=s.people[o.n],info={t:clock.t,dt,alive:true,s,name:o.n,mouth:window.lab?.mouth?.[o.n]||null};o.motion.update(p,info);o.face.update(p,info);o.soft.update(dt,p,info);o.body.update?.(dt,p,info)}
  picture.render(scene,camera,dt)
}
function step(seconds=0){let left=Math.round(seconds*60);if(!left)draw(0);while(left-->0){tick(s,1/60);for(const n of names)deep(s.people[n],over);clock.t+=1/60;draw(1/60)}gl.getContext().finish()}
const info=()=>({picture:picture.info(),triangles:picture.info().render.triangles,calls:picture.info().render.calls,textures:gl.info.memory.textures,shapes:people[0].body.shapes.length,bones:Object.keys(people[0].body.bones).length,
  at:Object.fromEntries(people.map(o=>{const v=new T.Vector3(),f={};for(const k of ['head','neck_01','upperarm_r','lowerarm_r','hand_r','thigh_r','calf_r','foot_r','pelvis'])if(o.body.bones[k])f[k]=o.body.bones[k].getWorldPosition(v).toArray().map(x=>+x.toFixed(3));return [o.n,f]})),people:Object.fromEntries(names.map(n=>[n,s.people[n]]))})
// How long one picture takes, with the graphics card made to finish it.
function cost(n=60){const c=gl.getContext(),px=new Uint8Array(4),a=performance.now();for(let i=0;i<n;i++){draw(1/60);c.readPixels(0,0,1,1,c.RGBA,c.UNSIGNED_BYTE,px)}return +((performance.now()-a)/n).toFixed(2)}
for(const n of names)deep(s.people[n],over)
window.lab={s,people,step,info,cost,picture,speed:n=>picture.speed(draw,n),clock,T,scene,camera,mouth:{}};step(0);await picture.settled();step(0);document.title='ready'
