import {pond} from './places.js'
import {pondFloorRadius} from './pondview.js'
import {follow,poseFowl} from './chickenbody.js'
import {followCat,poseCat} from './world/fourlegs.js'

const colors={hen:0xe5cf9c,cock:0xb86a36,dog:0x9a6844,cat:0xc6b6a0,bird:0x426b52,fish:0x7fabb6,
  beetle:0x537b43,worm:0x8d685d,butterfly:0xd4a651,eye:0x171915,fishFin:0x97bdc5}
const size={hen:.42,cock:.45,dog:.58,cat:.4,bird:.28,fish:.145,beetle:.09,worm:.1,butterfly:.12}
const fishDrawRadius=pondFloorRadius-2.4*size.fish-.01
const fillPatches=g=>{
  const p=g.attributes.position,c=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),patch=(i%17===0||i%29===0)?.86:1
    const shade=patch*(y>.45?1.08:y<-.45?.82:1)
    c[i*3]=shade;c[i*3+1]=shade;c[i*3+2]=shade
  }
  g.setAttribute('color',new T.Float32BufferAttribute(c,3));return g
}
let T
// One set of animals per scene, as Leo and Nia have one body each: a new set replaces the old one.
const built=new WeakMap()
export function createAnimalBodies(scene,THREE){
  T=THREE
  built.get(scene)?.()
  const material=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.9,metalness:0})
  const body=fillPatches(new T.SphereGeometry(1,32,22)),head=fillPatches(new T.SphereGeometry(1,14,10))
  const legGeo=new T.CylinderGeometry(.055,.075,.34,6,2),eyeGeo=new T.SphereGeometry(1,8,6)
  const tailGeo=new T.ConeGeometry(.14,.36,6),beakGeo=new T.ConeGeometry(.1,.23,6)
  const mesh=(geo,cap)=>{
    const m=new T.InstancedMesh(geo,material,cap)
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Keep the instanced colour program from the moment the scene is built.
    m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(cap*3),3).setUsage(T.DynamicDrawUsage)
    scene.add(m);return m
  }
  // Room for sixty jointed birds, the largest number of parts sixty bodies can need.
  const bodies=mesh(body,60),heads=mesh(head,600),legs=mesh(legGeo,480),eyes=mesh(eyeGeo,120),tails=mesh(tailGeo,300),beaks=mesh(beakGeo,300)
  const batches=[bodies,heads,legs,eyes,tails,beaks],nearby=[]
  const dummy=new T.Object3D(),color=new T.Color()
  function put(m,index,a,x,y,z,sx,sy,sz,rot=0,rotX=0,pivot=0){
    const yaw=a.yaw||0,c=Math.cos(yaw),s=Math.sin(yaw)
    dummy.position.set(a.x+x*c+z*s,(a.y||0)+y,a.z-x*s+z*c)
    dummy.rotation.set(rotX,yaw+rot,0,rotX?'YXZ':'XYZ');dummy.scale.set(sx,sy,sz);dummy.updateMatrix()
    if(pivot){
      // Keep the cone tip attached as the fan swings around fish up.
      const v=dummy.matrix.elements
      v[12]-=v[4]*pivot;v[13]-=v[5]*pivot;v[14]-=v[6]*pivot
    }
    m.setMatrixAt(index,dummy.matrix)
  }
  function tint(m,index,kind){m.setColorAt(index,color.setHex(colors[kind]||0xa0a0a0))}
  // Every hen and cock is drawn jointed, each id once. One without a behaviour stands.
  // A cat is jointed once it has a behaviour. Without one, or with a broken number, it keeps the plain drawing.
  const gaited=(a,time)=>a.kind==='cat'&&!!a.mode&&[a.x,a.y===undefined?0:a.y,a.z,a.yaw===undefined?0:a.yaw,a.headYaw??0,a.phase??0,time].every(Number.isFinite)
  const bodyKey=a=>a.kind==='cat'?'cat:'+a.id:a.id
  const shown=new Map(),drawn=new Set(),shapes={body:bodies,head:heads,leg:legs,eye:eyes,tail:tails,beak:beaks}
  function jointed(a,i,time,next){
    if(shown.size>80)shown.clear()
    const cat=a.kind==='cat',id=a.id==null?a:bodyKey(a)
    const q=(cat?followCat:follow)(shown.get(id),a,time),first={};shown.set(id,q)
    const c=Math.cos(q.yaw),s=Math.sin(q.yaw)
    const part=(shape,colour,x,y,z,sx,sy,sz,pitch,turn)=>{
      const m=shapes[shape],own=shape!=='leg'&&shape!=='eye'&&!first[shape]
      const index=own?i:next[shape]++;first[shape]=true
      dummy.position.set(q.x+x*c+z*s,(cat?q.y:a.y||0)+y,q.z-x*s+z*c)
      dummy.rotation.set(pitch,q.yaw+turn,0,'YXZ');dummy.scale.set(sx,sy,sz);dummy.updateMatrix()
      m.setMatrixAt(index,dummy.matrix);m.setColorAt(index,color.setHex(colour))
    }
    if(cat)poseCat(q,a,time,part)
    else poseFowl(a.kind,q,a,time,part)
  }
  function update(data,time=0,camera=null,hidden=false){
    const near=a=>!camera||Math.hypot(a.x-camera.x,(a.y||0)-(camera.y||0),a.z-camera.z)<60
    nearby.length=0;drawn.clear()
    if(!hidden&&data?.enabled){
      for(const a of data.list||[]){
        if(a.released||!near(a))continue
        if(a.id&&(a.kind==='hen'||a.kind==='cock'||a.kind==='cat')){const id=bodyKey(a);if(drawn.has(id))continue;drawn.add(id)}
        nearby.push(a)
        if(nearby.length===60)break
      }
      if(nearby.length<60)for(const a of data.food||[]){
        if(a.available&&near(a))nearby.push(a)
        if(nearby.length===60)break
      }
    }
    let e=0,l=0
    const next={body:nearby.length,head:nearby.length,tail:nearby.length,beak:nearby.length,eye:0,leg:0}
    for(let i=0;i<nearby.length;i++){
      const a=nearby[i],k=a.kind||'bird',u=size[k]||.3
      const moving=(a.walk||0)>.01,phase=time*6+(a.phase||i)*1.9
      const blink=Math.abs((time+(a.phase||i)*.53)%3.9-3.79)<.08?.02:.065
      if(k==='fish'){
        // Leave enough deep water for the nose and tail at every yaw. Only the mesh is clamped.
        const dx=a.x-pond.x,dz=a.z-pond.z,d=Math.hypot(dx,dz)
        const pose=d>fishDrawRadius?{...a,x:pond.x+dx*fishDrawRadius/d,z:pond.z+dz*fishDrawRadius/d}:a
        const bob=Math.max(.13,Math.min(.23,a.y??.18))-.18,bodyY=-.26+.45*bob-(a.y||0)
        put(bodies,i,pose,0,bodyY,0,u*.68,u*.48,u*1.75);tint(bodies,i,k)
        put(heads,i,pose,0,bodyY+u*.06,u*1.61,u*.43,u*.38,u*.5);tint(heads,i,k)
        put(tails,i,pose,0,bodyY,u*-1.66,u*1.24,u*1.76,u*2.7,Math.sin(phase*.35)*.42,Math.PI/2,.18);tint(tails,i,'fishFin')
        put(beaks,i,pose,0,bodyY+u*.57,u*.06,u*.75,u*1.9,u*5.5);tint(beaks,i,'fishFin')
        const eye=blink*u/.62
        for(let side=-1;side<=1;side+=2){
          put(eyes,e,pose,side*u*.34,bodyY+u*.27,u*1.83,eye,eye,eye);tint(eyes,e,'eye');e++
        }
        continue
      }
      if(k==='hen'||k==='cock'||gaited(a,time)){
        next.eye=e;next.leg=l;jointed(a,i,time,next);e=next.eye;l=next.leg
        continue
      }
      const bodyY=k==='butterfly'?.45:.8*u
      const sx=u*(k==='dog'?1.5:1),sy=u*.72,sz=u*(k==='bird'?1.2:1.35)
      put(bodies,i,a,0,bodyY,0,sx,sy,sz);tint(bodies,i,k)
      put(heads,i,a,0,bodyY+u*.42,u*.63,u*.43,u*.42,u*.43,a.headYaw||0);tint(heads,i,k)
      put(tails,i,a,0,bodyY,u*-.79,u*.27,u*.48,u*.27,Math.sin(phase*.35)*.16);tint(tails,i,k)
      const beakKind=k==='bird'
      put(beaks,i,a,0,bodyY+u*.4,beakKind?u*1.02:0,beakKind?u*.22:0,beakKind?u*.3:0,beakKind?u*.25:0);tint(beaks,i,k)
      for(let side=-1;side<=1;side+=2){
        put(eyes,e,a,side*u*.22,bodyY+u*.48,u*.94,blink,blink,blink);tint(eyes,e,'eye');e++
      }
      const count=k==='butterfly'||k==='worm'?0:k==='dog'||k==='cat'?4:2
      for(let j=0;j<count;j++){
        const side=j%2?1:-1,row=j<2?1:-1,step=moving?Math.sin(phase+j*Math.PI)*u*.19:0
        put(legs,l,a,side*u*.37,.25*u+step,row*u*.35,u*.13,u*.3,u*.13);tint(legs,l,k);l++
      }
    }
    bodies.count=nearby.length;heads.count=next.head;tails.count=next.tail;beaks.count=next.beak;eyes.count=e;legs.count=l
    for(const m of batches)if(m.count){
      for(const a of [m.instanceMatrix,m.instanceColor]){
        a.clearUpdateRanges();a.addUpdateRange(0,m.count*a.itemSize);a.needsUpdate=true
      }
    }
  }
  function dispose(){
    if(built.get(scene)!==dispose)return
    built.delete(scene)
    for(const m of batches){scene.remove(m);m.dispose()}
    for(const g of [body,head,legGeo,eyeGeo,tailGeo,beakGeo])g.dispose()
    material.dispose();nearby.length=0;shown.clear()
  }
  built.set(scene,dispose)
  return {update,dispose}
}
