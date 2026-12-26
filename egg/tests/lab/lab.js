// A quiet stage for the realistic bodies. Nothing here belongs to the Egg.
// ?who=leo|nia|both  cam=face|side|three|body|back|hands|feet  light=day|warm|night  models=<url of a folder with leo.glb and nia.glb>
// shapes={"jawOpen":0.5}   state={"joints":{"headYaw":30}} over the engine state
// act=[{"op":"walk","amount":2}]  real engine actions for Leo (and the same for Nia with who=both or nia)
// window.lab.step(seconds) moves time on in 1/60 s steps and draws. window.lab.info() gives numbers.
import * as T from '../../web/vendor/three.module.min.js'
import {createWorld,enqueue,tick,snapPose} from '../../web/engine.js'
import {loadHuman} from '../../web/human.js'
import {createMotion} from '../../web/motion.js'
import {createSoft} from '../../web/soft.js'
import {createFace} from '../../web/face.js'
const q=new URLSearchParams(location.search),json=(k,d)=>{try{return JSON.parse(q.get(k))??d}catch{return d}}
const who=q.get('who')||'nia',cam=q.get('cam')||'three',light=q.get('light')||'day',names=who==='both'?['Leo','Nia']:[who==='leo'?'Leo':'Nia']
const canvas=document.querySelector('canvas'),gl=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})
gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,.03,60),lights={day:[0xdfe9f2,2.01,0xffefd9,1.94,1.26],warm:[0xe9d6c0,1.1,0xffb46a,2.4,.7],night:[0x26304a,.7,0x8fb0ff,.8,.5]}[light]
scene.background=new T.Color(light==='night'?0x141a28:0xd9d2c6)
// The same three lights as the Egg.
const hemi=new T.HemisphereLight(0xf6fbff,0xf3e9e0,lights[1]);scene.add(hemi)
const sun=new T.DirectionalLight(lights[2],lights[3]);sun.position.set(-4,8,4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-2.5,right:2.5,top:2.5,bottom:-2.5,near:.1,far:24});sun.shadow.normalBias=.01;scene.add(sun)
const rim=new T.DirectionalLight(0xd9f3ff,lights[4]);rim.position.set(5,4,-6);scene.add(rim)
const floor=new T.Mesh(new T.CircleGeometry(12,64),new T.MeshStandardMaterial({color:0xcdbfa8,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor)
const s=createWorld(),people=[],clock={t:0,alive:true}
// Free floor in the middle of the Egg, side by side, both looking down -Z.
names.forEach((n,i)=>{const p=s.people[n];p.x=names.length>1?(i?.45:-.45):0;p.z=2.2;p.yaw=0})
s.people.You.x=4;s.people.You.z=4.5
for(const n in s.people)snapPose(s,n)
for(const n of names){
  const body=await loadHuman(n.toLowerCase(),s.cast?.[n]?.look||{},q.get('models')?{from:q.get('models')}:{})
  scene.add(body.root);for(const [k,v] of Object.entries(json('shapes',{})))body.shape(k,v)
  people.push({n,body,motion:createMotion(body),soft:createSoft(body,{firm:n==='Leo'}),face:createFace(body,{name:n})})
}
const act=json('act',[]);if(act.length)for(const n of names)enqueue(s,n,act)
const over=json('state',{}),deep=(a,b)=>{for(const k in b)b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?deep(a[k]??={},b[k]):a[k]=b[k]}
const views={face:[.05,1.60,.62,1.585],side:[.62,1.6,.05,1.585],three:[.42,1.62,.55,1.57],bust:[.35,1.5,1.35,1.36],body:[.9,1.25,3.9,.92],left:[-3.9,1.2,.3,.92],back:[-.7,1.3,-3.9,.92],hands:[.5,1.15,1.15,.95],feet:[.7,.45,1.3,.15]}
function look(){
  const p=s.people[names[0]],mid=names.length>1?(s.people[names[0]].x+s.people[names[1]].x)/2:p.x,[a,b,c,h]=views[cam]||views.three,wide=names.length>1?1.5:1
  camera.position.set(mid+a*wide,b+p.y,p.z-c*wide);camera.lookAt(mid,h+p.y,p.z)
}
function draw(dt){
  const w=innerWidth,h=innerHeight;gl.setPixelRatio(1);gl.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();look()
  for(const o of people){const p=s.people[o.n],info={t:clock.t,dt,alive:true,s,name:o.n,mouth:window.lab?.mouth?.[o.n]||null};o.motion.update(p,info);o.face.update(p,info);o.soft.update(dt,p,info);o.body.update?.(dt,p,info)}
  gl.render(scene,camera)
}
function step(seconds=0){let left=Math.round(seconds*60);if(!left)draw(0);while(left-->0){tick(s,1/60);for(const n of names)deep(s.people[n],over);clock.t+=1/60;draw(1/60)}gl.getContext().finish()}
const info=()=>({triangles:gl.info.render.triangles,calls:gl.info.render.calls,textures:gl.info.memory.textures,shapes:people[0].body.shapes.length,bones:Object.keys(people[0].body.bones).length,
  at:Object.fromEntries(people.map(o=>{const v=new T.Vector3(),f={};for(const k of ['head','neck_01','upperarm_r','lowerarm_r','hand_r','thigh_r','calf_r','foot_r','pelvis'])if(o.body.bones[k])f[k]=o.body.bones[k].getWorldPosition(v).toArray().map(x=>+x.toFixed(3));return [o.n,f]})),people:Object.fromEntries(names.map(n=>[n,s.people[n]]))})
// How long one picture takes, with the graphics card made to finish it.
function cost(n=60){const c=gl.getContext(),px=new Uint8Array(4),a=performance.now();for(let i=0;i<n;i++){draw(1/60);c.readPixels(0,0,1,1,c.RGBA,c.UNSIGNED_BYTE,px)}return +((performance.now()-a)/n).toFixed(2)}
for(const n of names)deep(s.people[n],over)
window.lab={s,people,step,info,cost,clock,T,scene,camera,mouth:{}};step(0);document.title='ready'
