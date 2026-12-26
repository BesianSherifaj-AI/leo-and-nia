import {pattern,craft} from './crafted.js'
import {modelBatch,finishesFor} from './model-batch.js'
import {fieldScore} from './house-details.js'
import {createFlyingHeads,droneBody} from './printerview.js'
import {printGeometry} from './printslice.js'
import {onBed} from './printer.js'
import {material} from './materials.js'
import {machineView} from './workview.js'
import {isMachine} from './things.js'
// The open land around the Egg: pitch, pond, fire pit, quarry, the garden board, the
// blocks and every gadget. Display only. It reads the state and never edits it.
import * as T from './vendor/three.module.min.js'
import {pitch,pond,campfire,boardSpots,landmarks,makers} from './places.js'
import {thingSize} from './things.js'
import {createBlocks} from './blocks.js'
import {createShapes} from './shapes3d.js'
import {boardAt} from './boardview.js'
export {boardAt}
import {createLabels} from './labels.js'
import {loadModel,pieces} from './glb.js'
import {kit} from './things.js'

const PI=Math.PI,TAU=PI*2,clamp=T.MathUtils.clamp,RAD=PI/180
const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),col=c=>new T.Color(c)

export function createOutside({scene,parent,fx,make,dot}){
  const {group,mesh,box,oval,cyl,torus,pipe,bake,texture,keep,rand,scrap}=make
  const std=(c,o={})=>keep(new T.MeshStandardMaterial({color:c,roughness:.8,...o})),basic=(c,o={})=>keep(new T.MeshBasicMaterial({color:c,...o}))
  const flat=(g,geo,mat,x,y,z)=>{const m=mesh(g,geo,mat,x,y,z,false);m.rotation.x=-PI/2;return m}
  const site=group(parent),parts={}

  // ---------- Football ----------
  const grass=texture(1024,768,(c,w,h)=>{
    const W=pitch.rx*2+2,H=pitch.rz*2+2,k=w/W,X=x=>w/2+x*k,Y=z=>h/2+z*h/H
    for(let i=0;i<12;i++){c.fillStyle=i%2?'#77834b':'#808b52';c.fillRect(i*w/12,0,w/12+1,h)}
    for(let i=0;i<5000;i++){c.fillStyle=i%2?'#ffffff0d':'#1b3a1a12';c.fillRect(rand()*w,rand()*h,2,4)}
    c.strokeStyle='#eee9d7c9';c.lineWidth=.09*k;c.strokeRect(X(-pitch.rx),Y(-pitch.rz),pitch.rx*2*k,pitch.rz*2*h/H)
    c.beginPath();c.moveTo(X(0),Y(-pitch.rz));c.lineTo(X(0),Y(pitch.rz));c.stroke();c.beginPath();c.arc(X(0),Y(0),1.5*k,0,TAU);c.stroke();c.fillStyle='#fff';c.beginPath();c.arc(X(0),Y(0),.12*k,0,TAU);c.fill()
    for(const d of [-1,1])c.strokeRect(d<0?X(-pitch.rx):X(pitch.rx-1.9),Y(-2.6),1.9*k,5.2*h/H)
  })
  const turf=keep(material('grass',{color:0xe2e9d9,scale:1.27}).clone())
  Object.assign(turf,{map:grass,roughness:1,polygonOffset:true,polygonOffsetFactor:-2})
  flat(site,new T.PlaneGeometry(pitch.rx*2+2,pitch.rz*2+2),turf,pitch.x,-.005,pitch.z)
  const lineMat=keep(new T.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.5}))
  for(const [d,c] of [[-1,0xd9503e],[1,0x2f74c9]]){
    const g=group(site,pitch.x+d*pitch.rx,0,pitch.z)
    for(const z of [-pitch.goal,pitch.goal]){cyl(g,0xffffff,0,pitch.bar/2,z,.05,.05,pitch.bar,12);pipe(g,c,.028,[[0,pitch.bar,z],[d*.75,pitch.bar*.9,z],[d*1.05,0,z]],8)}
    const bar=cyl(g,0xffffff,0,pitch.bar,0,.05,.05,pitch.goal*2+.1,12);bar.rotation.x=PI/2
    pipe(g,c,.028,[[d*1.05,.02,-pitch.goal],[d*1.05,.02,pitch.goal]],2);bake(g)
    const pts=[],at=(u,z)=>u<.45?[d*.75*u/.45,pitch.bar*(1-.1*u/.45),z]:[d*(.75+.3*(u-.45)/.55),pitch.bar*.9*(1-(u-.45)/.55),z]
    for(let i=0;i<=14;i++){const z=-pitch.goal+i*pitch.goal*2/14;for(let j=0;j<8;j++)pts.push(...at(j/8,z),...at((j+1)/8,z))}
    for(let j=1;j<9;j++)pts.push(...at(j/9,-pitch.goal),...at(j/9,pitch.goal))
    const geo=keep(new T.BufferGeometry());geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.add(new T.LineSegments(geo,lineMat))
  }
  const score=texture(512,192),board=group(site,pitch.x+3.4,0,pitch.z+pitch.rz+1.5)
  fieldScore(board,keep)
  mesh(board,new T.PlaneGeometry(2.16,.81),basic(0xffffff,{map:score}),0,1.75,.056,false)
  const behind=mesh(board,new T.PlaneGeometry(2.16,.81),basic(0xffffff,{map:score}),0,1.75,-.056,false);behind.rotation.y=PI
  let scoreKey=null
  function drawScore(m){
    const key=m?m.red+':'+m.blue+':'+(m.goal?.at||''):'';if(key===scoreKey)return
    scoreKey=key;const c=score.image.getContext('2d');c.fillStyle='#222c29';c.fillRect(0,0,512,192);c.textAlign='center';c.textBaseline='middle'
    for(const u of [44,296]){
      c.fillStyle='#131c1a';c.beginPath();c.roundRect(u,14,172,164,11);c.fill()
      c.strokeStyle='#6d715c';c.lineWidth=2;c.stroke()
      c.fillStyle='#343a30';c.fillRect(u,95,172,2)
    }
    c.font='600 125px Georgia,sans-serif';c.fillStyle='#edac84';c.fillText(m?.red||0,130,104);c.fillStyle='#a7ccda';c.fillText(m?.blue||0,382,104);c.fillStyle='#fff6df';c.font='600 40px "Segoe UI",sans-serif';c.fillText(m?.goal?'GOAL':':',256,100);score.needsUpdate=true
  }

  // ---------- Water ----------
  const ripple=texture(256,256,c=>{c.fillStyle='#8f8fff';c.fillRect(0,0,256,256);for(let i=0;i<240;i++){const x=rand()*256,y=rand()*256,r=8+rand()*22,g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,i%2?'rgba(150,130,255,.5)':'rgba(110,140,255,.5)');g.addColorStop(1,'rgba(143,143,255,0)');c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()}})
  ripple.colorSpace=T.NoColorSpace;ripple.wrapS=ripple.wrapT=T.RepeatWrapping;ripple.repeat.set(3,3)
  flat(site,new T.CircleGeometry(pond.r+.55,48),std(0xa89168,{roughness:1,polygonOffset:true,polygonOffsetFactor:-1}),pond.x,-.012,pond.z)
  const water=flat(site,new T.CircleGeometry(pond.r,48),keep(new T.MeshStandardMaterial({color:0x386460,roughness:.07,metalness:.18,normalMap:ripple,normalScale:new T.Vector2(.24,.24),transparent:true,opacity:.92,polygonOffset:true,polygonOffsetFactor:-3})),pond.x,.012,pond.z)
  const rim=group(site,pond.x,0,pond.z)
  for(let i=0;i<34;i++){const a=i*TAU/34+rand()*.1,r=pond.r+.12+rand()*.3;oval(rim,[0x9a9b98,0xb4b2aa,0x83857f][i%3],r*Math.sin(a),.03,r*Math.cos(a),.16+rand()*.16,.1+rand()*.09,.14+rand()*.12)}
  for(let i=0;i<30;i++){const a=2.2+rand()*1.9,r=pond.r-.1-rand()*.5,h=.5+rand()*.6;cyl(rim,0x5f8f4e,r*Math.sin(a),h/2,r*Math.cos(a),.012,.02,h,5);if(i%3===0)oval(rim,0x6b4a2c,r*Math.sin(a),h,r*Math.cos(a),.03,.09,.03)}
  for(let i=0;i<7;i++){const a=i*1.7,r=1+rand()*2.4;const pad=cyl(rim,0x4f9a57,r*Math.sin(a),.022,r*Math.cos(a),.24,.24,.012,14);if(i%3===0)oval(rim,0xf2a9c4,r*Math.sin(a),.08,r*Math.cos(a),.09,.06,.09)}
  bake(rim);parts.pond=rim

  // ---------- Fire ----------
  const pit=group(site,campfire.x,0,campfire.z)
  for(let i=0;i<13;i++){const a=i*TAU/13;oval(pit,i%2?0x8b8c88:0x71736f,.62*Math.sin(a),.07,.62*Math.cos(a),.15,.11,.13)}
  for(let i=0;i<5;i++){const a=i*TAU/5,m=cyl(pit,0x5b3b26,.18*Math.sin(a),.2,.18*Math.cos(a),.05,.06,.7,8);m.rotation.set(.75*Math.cos(a),0,-.75*Math.sin(a))}
  for(const [a,l] of [[.35,1.5],[3.5,1.5],[4.9,1.6]]){const m=cyl(pit,0x7a5437,2.05*Math.sin(a),.2,2.05*Math.cos(a),.2,.21,l,12);m.rotation.set(PI/2,0,-a+PI/2,'YXZ')}
  bake(pit);parts.campfire=pit
  const flames=[0,1,2,3].map(i=>{const m=mesh(pit,new T.ConeGeometry(.2-.03*i,.7-.1*i,9),basic([0xff7a2a,0xffa53a,0xffd35a,0xff5a2a][i],{transparent:true,opacity:.85,blending:T.AdditiveBlending,depthWrite:false}),0,.38,0,false);return m})
  const fire=new T.PointLight(0xff9a4a,0,13,1.7);fire.position.set(campfire.x,1,campfire.z);site.add(fire)

  // ---------- Quarry and hill ----------
  const rocks=group(site,landmarks.quarry.x,0,landmarks.quarry.z)
  for(let i=0;i<26;i++){const a=rand()*TAU,r=.6+rand()*2,q=.25+rand()*.7*(1-r/4);const m=mesh(rocks,new T.DodecahedronGeometry(1,0),[0x9a9b98,0x86888a,0xaeb0aa,0x6e7276][i%4],r*Math.sin(a),q*.5,r*Math.cos(a));m.scale.set(q,q*.9,q*.95);m.rotation.set(rand()*3,rand()*3,0)}
  for(const [x,z,c] of [[-1.9,1.4,0xe2cf98],[1.9,1.7,0xb8322a]])mesh(rocks,new T.ConeGeometry(.75,.6,18),c,x,.28,z)
  bake(rocks);parts.quarry=rocks
  const picnic=group(site,landmarks.hilltop.x,0,landmarks.hilltop.z);box(picnic,0xd9503e,0,.012,0,2,.02,1.5);for(let i=-2;i<=2;i++)box(picnic,0xfff5e3,i*.4,.015,0,.1,.02,1.5);cyl(picnic,0xb98756,.6,.16,.3,.24,.2,.3,14);bake(picnic)
  const stake=group(site,makers.x+makers.half+.6,0,makers.z);cyl(stake,0x8f6b48,0,.6,0,.05,.06,1.2,8);const sign=texture(512,160,c=>{c.fillStyle='#c79a63';c.fillRect(0,0,512,160);c.strokeStyle='#7c5335';c.lineWidth=14;c.strokeRect(0,0,512,160);c.fillStyle='#3b2718';c.font='700 70px "Segoe UI",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('Build here',256,84)})
  bake(stake);for(const [a,z] of [[PI/2,.04],[-PI/2,-.04]]){const m=mesh(stake,new T.PlaneGeometry(1.3,.4),std(0xffffff,{map:sign}),a>0?.06:-.06,1.05,0);m.rotation.y=a}
  const d=new T.Object3D()
  // ---------- The second board ----------
  const spot=boardSpots.find(b=>b.id==='garden'),frame=group(site,spot.x,0,spot.z);frame.rotation.y=-spot.yaw
  const inner=group(frame,0,0,4.1),garden=boardAt(make,inner,'garden')
  for(const x of [-2.2,2.2]){cyl(inner,0x8f6b48,x,1.55,-4.45,.06,.07,3.1,10)}
  const roof=box(inner,0xa9523f,0,3.16,-4.2,4.9,.07,1.25);roof.rotation.x=.16;parts.garden=inner

  // ---------- Blocks and gadgets ----------
  const blocks=createBlocks(site,{texture,keep}),shapes=createShapes(site,{texture,keep}),gear=group(scene),models=new Map()
  const geos={box:keep(new T.BoxGeometry(1,1,1)),ball:keep(new T.SphereGeometry(.5,20,14)),tube:keep(new T.CylinderGeometry(.5,.5,1,22)),cone:keep(new T.ConeGeometry(.5,1,22)),ring:keep(new T.TorusGeometry(.4,.1,10,28)),wheel:(()=>{const g=keep(new T.CylinderGeometry(.5,.5,1,24));g.rotateZ(PI/2);return g})()}
  for(const g of Object.values(geos))g.userData.shared=true
  const names=new Set(kit);let ready=null;loadModel('/models/parts.glb',keep).then(({nodes})=>{ready=Object.fromEntries(kit.map(k=>[k,pieces(nodes[k==='mask'?'skull_free_mask':k])]))}).catch(e=>console.warn(e.message))
  const labels=createLabels(site,{keep})
  const tones=new Map(),paint=(c,glow)=>{const k=c+glow;if(!tones.has(k))tones.set(k,keep(glow?new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.9,roughness:.5}):new T.MeshStandardMaterial({color:c,roughness:.55,metalness:/^#(b9c1c7|d9a93a|8b949a)$/i.test(c)?.45:.02})));return tones.get(k)}
  const finishes=finishesFor(keep)
  function assemble(t){
    const root=group(gear),body=group(root),still=group(body),spinning=[],scale=thingSize(t)/10
    body.scale.setScalar(scale)
    if(t.printed){
      const m=mesh(body,keep(printGeometry(t.printed,ready||{},t.printed.span/scale)),keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.49})))
      m.userData.thing=t.id
      return {root,body,moving:[],size:t.printed.span,travel:0,turn:0}
    }
    const template=pattern(t),fixed=template&&modelBatch()
    t.parts.slice(0,t.done??99).forEach((q,i)=>{
      const mover=q.moves!=='still'||q.glow,g=mover?group(body,q.at[0]-5,q.at[1],q.at[2]-5):still
      const spot=mover?[0,0,0]:[q.at[0]-5,q.at[1],q.at[2]-5]
      if(template){
        // A moving part is built about its saved centre. Fixed pieces share one mesh per finish.
        const rot=q.tilt.map(a=>a*RAD)
        let lens
        for(const [kind,geo] of craft(template,t,i)){
          if(mover){
            const m=mesh(g,geo,finishes(kind==='lens'?'plastic':kind))
            m.rotation.set(...rot)
            if(kind==='lens')lens=m
          }else{
            fixed.finish(kind)
            fixed.add(geo,0xffffff,spot,undefined,rot)
          }
        }
        if(mover)spinning.push({q,g,m:lens||{},home:g.position.clone(),k:i,lens:!!lens})
        return
      }
      // Finished machine parts keep their metal, rubber and glass. Only the painted area gets the colour.
      if(ready?.[q.shape]){
        const h=group(g,...spot);h.scale.set(...q.size);h.rotation.set(...q.tilt.map(a=>a*RAD));let main
        for(const {geometry,material} of ready[q.shape]){const own=material.name==='paint',m=mesh(h,geometry,own?paint(q.color,q.glow):material);if(own)main=m}
        if(mover)spinning.push({q,g,m:main||{},home:g.position.clone(),k:i});return
      }
      const m=mesh(g,geos[q.shape]||geos.box,paint(q.color,q.glow),...spot)
      // A flat round part is a disc whichever way its maker described it.
      const [w,h,l]=q.size;m.scale.set(w,h,q.shape==='ring'?Math.max(w,h)*.9:l)
      if(q.shape==='wheel'&&h<w*.5&&h<l*.5)m.geometry=geos.tube
      m.rotation.set(...q.tilt.map(a=>a*RAD));m.material.userData.shared=true
      if(mover)spinning.push({q,g,m,home:g.position.clone(),k:i})
    })
    if(fixed)fixed.mount(still,keep,finishes)
    else if(still.children.length&&(t.done??99)>=t.parts.length)bake(still)
    root.traverse(m=>{m.userData.thing=t.id});return {root,body,moving:spinning,size:thingSize(t),travel:0,turn:0}
  }
  const shared=new Set(Object.values(geos))
  function forget(id){const o=models.get(id);if(!o)return;if(o.update){o.dispose();models.delete(id);return}const own=[];o.root.traverse(m=>{if(m.isMesh&&!shared.has(m.geometry))own.push(m)});own.forEach(scrap);o.root.removeFromParent();models.delete(id)}
  const carriers=(s,id)=>Object.values(s.people).find(p=>p.held===id||p.heldLeft===id||p.belt===id||p.pocket===id)
  const broken=new Set()
  function gadgets(s,dt,time){
    const live=new Set(),building=s.fabrication?.legacy?.id||(s.grid&&onBed(s)?.id)
    // One damaged thing must never blank the whole picture.
    for(const t of s.things||[])try{
      if(building===t.id)continue
      const g=s.gear?.[t.id]||{},done=g.done??t.done;live.add(t.id)
      if(isMachine(t)){
        let v=models.get(t.id)
        if(!v?.update||v.ref!==t.ref){
          forget(t.id);v=machineView(gear,t,s.work?.solids||s.work?.shelf)
          v.ref=t.ref;models.set(t.id,v)
        }
        const p=t.big?g:s.items[t.id]
        v.root.visible=!!p&&!p.hidden&&carriers(s,t.id)?.pocket!==t.id
        if(v.root.visible)v.update({...g,x:p.x,y:p.y,z:p.z})
        continue
      }
      let o=models.get(t.id);const mark=done+'/'+t.parts.length+t.name+(ready&&t.parts.some(q=>names.has(q.shape)))
      if(!o||o.mark!==mark){forget(t.id);o=assemble({...t,done});o.mark=mark;models.set(t.id,o)}
      const on=g.on??t.on,p=t.big?g:s.items[t.id],holder=t.big?null:carriers(s,t.id)
      if(!p||p.x===undefined||p.hidden||holder?.pocket===t.id){o.root.visible=false;continue}
      o.root.visible=true;o.root.position.set(p.x,t.big?p.y:p.y-.12,p.z)
      const yaw=holder?holder.yaw:g.yaw??t.yaw??0;o.root.rotation.set(0,-yaw,0)
      if(holder&&holder.held!==t.id&&holder.heldLeft!==t.id)o.root.position.y+=.02
      if(holder&&/grip|handle/i.test(t.parts.map(q=>q.name).join())){const grip=t.parts.find(q=>/grip|handle/i.test(q.name)),k=o.size/10;o.root.position.set(p.x-((grip.at[0]-5)*Math.cos(yaw)-(grip.at[2]-5)*Math.sin(yaw))*k,p.y-grip.at[1]*k,p.z-((grip.at[0]-5)*Math.sin(yaw)+(grip.at[2]-5)*Math.cos(yaw))*k)}
      // Parts run while it is switched on. Wheels turn as far as it really moved.
      const far=o.last?Math.hypot(p.x-o.last.x,p.z-o.last.z):0;o.last={x:p.x,z:p.z};if(far<1)o.travel+=far*(g.v<0?-1:1)
      if(on)o.turn+=dt*(t.speed||5)*1.5
      if(t.big&&far>.001)o.body.position.y=.012*Math.sin(time*31)*Math.min(1,far*30);else o.body.position.y=0
      for(const {q,g:h,m,home,k,lens} of o.moving){
        const a=q.axis,wave=Math.sin(o.turn*1.2+k)
        if(q.moves==='spin')h.rotation[a]=o.turn
        else if(q.moves==='roll'){h.rotation.x=-o.travel/Math.max(.04,q.size[1]*o.size/20)}
        else if(q.moves==='swing')h.rotation[a]=.7*wave*(on?1:0)
        else if(q.moves==='bob')h.position[a==='x'||a==='z'?a:'y']=home[a==='x'||a==='z'?a:'y']+(on?.6*wave:0)
        if(q.moves==='blink'||q.glow){
          const lit=(on||!t.does?.includes('light'))&&(q.moves!=='blink'||Math.sin(o.turn*3+k*2)>0)
          if(lens){
            if(!m.userData.lit){
              const mat=keep(m.material.clone())
              mat.emissive.set(q.color);mat.emissiveIntensity=.9
              m.userData.lit=mat
            }
            m.material=lit?m.userData.lit:finishes('plastic')
          }else m.material=paint(q.color,lit)
        }
      }
    }catch(e){
      if(!broken.has(t.id)){broken.add(t.id);console.warn('Thing '+t.id+' is not drawn: '+e.message)}
      const o=models.get(t.id);if(o?.root)o.root.visible=false
    }
    for(const id of [...models.keys()])if(!live.has(id))forget(id)
  }

  // ---------- Things in the air ----------
  const small=new T.InstancedMesh(geos.ball,std(0xffffff,{roughness:.6}),200),bubble=new T.InstancedMesh(geos.ball,keep(new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.3,roughness:.02,metalness:.2,depthWrite:false})),120)
  for(const m of [small,bubble]){m.frustumCulled=false;m.count=0;m.setColorAt(0,col('#fff'));fx.add(m)}
  const many=900,sparkPos=new Float32Array(many*3),sparkCol=new Float32Array(many*3),sparkGeo=keep(new T.BufferGeometry());sparkGeo.setAttribute('position',new T.BufferAttribute(sparkPos,3));sparkGeo.setAttribute('color',new T.BufferAttribute(sparkCol,3))
  const sparkle=new T.Points(sparkGeo,keep(new T.PointsMaterial({map:dot,size:.36,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false})));sparkle.frustumCulled=false;fx.add(sparkle)
  let sparks=[],shot=null
  function burst(p,color,n=150){const c=col(color);for(let i=0;i<n;i++){const a=rand()*TAU,u=Math.acos(2*rand()-1),w=5+rand()*3.4;sparks.push({x:p.x,y:p.y,z:p.z,vx:w*Math.sin(u)*Math.cos(a),vy:w*Math.cos(u),vz:w*Math.sin(u)*Math.sin(a),t:0,life:1.1+rand()*.9,r:c.r,g:c.g,b:c.b})}if(sparks.length>many)sparks=sparks.slice(-many)}
  const haloPos=new Float32Array(600*3),haloCol=new Float32Array(600*3),haloGeo=keep(new T.BufferGeometry());haloGeo.setAttribute('position',new T.BufferAttribute(haloPos,3));haloGeo.setAttribute('color',new T.BufferAttribute(haloCol,3))
  const halo=new T.Points(haloGeo,keep(new T.PointsMaterial({map:dot,size:2.1,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.5})));halo.frustumCulled=false;fx.add(halo)
  const lamps=[0,1,2].map(()=>{const l=new T.PointLight(0xffd9a0,0,8,1.7);site.add(l);return l}),tint=col('#fff')
  function flying(s,dt,time,dark,camera){
    let a=0,b=0
    for(const q of s.darts||[]){
      if(q.kind==='bubble'){if(b<120){d.position.set(q.x,q.y,q.z);d.rotation.set(0,0,0);d.scale.setScalar(.1+.08*((q.id*7)%5)/5);d.updateMatrix();bubble.setMatrixAt(b,d.matrix);bubble.setColorAt(b++,tint.setHSL((q.id*.13)%1,.6,.8))}continue}
      if(q.kind==='rocket'&&q.rest)continue
      if(a>=200)break
      const size={foam:.085,drop:.05,confetti:.055,rocket:.12}[q.kind]||.06
      d.position.set(q.x,q.y,q.z);d.rotation.set(q.id+time*5*(q.rest?0:1),q.id,0);d.scale.set(size,q.kind==='confetti'?.01:size*(q.kind==='rocket'?2.6:1),size);d.updateMatrix();small.setMatrixAt(a,d.matrix);small.setColorAt(a++,tint.set(q.color||'#ff8a3c'))
      if(q.kind==='rocket'&&sparks.length<many-4)sparks.push({x:q.x,y:q.y-.2,z:q.z,vx:(rand()-.5)*.6,vy:-1.5,vz:(rand()-.5)*.6,t:0,life:.5,r:1,g:.7,b:.35})
    }
    small.count=a;bubble.count=b;for(const m of [small,bubble])if(m.count){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true}
    const newest=s.shots?.at(-1)?.id||0
    if(shot===null)shot=newest
    for(const q of s.shots||[])if(q.id>shot){if(q.kind==='burst')burst(q,q.value||'#ffd25a');if(q.kind==='cheer')for(const c of ['#ffd25a','#edac84','#a7ccda'])burst({x:q.x,y:2.4,z:q.z},c,45)}
    shot=Math.max(shot,newest)
    sparks=sparks.filter(p=>{p.t+=dt;const k=Math.exp(-dt*1.5);p.vx*=k;p.vz*=k;p.vy=p.vy*k-3.4*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;return p.t<p.life})
    sparks.forEach((p,i)=>{const f=1-p.t/p.life;sparkPos.set([p.x,p.y,p.z],i*3);sparkCol.set([p.r*f,p.g*f,p.b*f],i*3)})
    sparkGeo.setDrawRange(0,sparks.length);sparkle.visible=!!sparks.length;if(sparks.length){sparkGeo.attributes.position.needsUpdate=true;sparkGeo.attributes.color.needsUpdate=true}
    // Lit lamps glow softly, and the three nearest ones really light their surroundings.
    let i=0;const near=[]
    for(const g of [...blocks.glows.values(),...shapes.glows.values()]){if(i<600){haloPos[i*3]=g[0];haloPos[i*3+1]=g[1];haloPos[i*3+2]=g[2];tint.set(g[3]).multiplyScalar(g[4]*T.MathUtils.smoothstep(dark,.26,.97));haloCol.set([tint.r,tint.g,tint.b],i*3);i++}near.push(g)}
    haloGeo.setDrawRange(0,i);halo.visible=dark>.26&&i>0;if(i){haloGeo.attributes.position.needsUpdate=true;haloGeo.attributes.color.needsUpdate=true}
    const c=camera||v3();near.sort((x,y)=>(x[0]-c.x)**2+(x[2]-c.z)**2-(y[0]-c.x)**2-(y[2]-c.z)**2)
    lamps.forEach((l,j)=>{const g=near[j];l.intensity=g?(2+9*dark)*g[4]:0;if(g){l.position.set(g[0],g[1]+.2,g[2]);l.color.set(g[3])}})
  }
  // The flying printer. It hangs over the place where the next piece goes and sets it down.
  const printer=group(site),blades=droneBody(printer,keep);printer.visible=false
  const beam=mesh(site,new T.CylinderGeometry(.018,.07,1,12,1,true),basic(0x8fe8ff,{transparent:true,opacity:.55,blending:T.AdditiveBlending,depthWrite:false}),0,0,0,false),head=v3()
  const heads=createFlyingHeads(site,keep)
  function print(s,dt,time){
    const q=s.printer;printer.visible=beam.visible=!!q;if(!q){heads(s,printer.position);return}
    if(!printer.userData.on)head.set(q.x,q.y+1,q.z);printer.userData.on=true;const v=1-Math.exp(-dt*9);head.x+=(q.x-head.x)*v;head.y+=(q.y-head.y)*v;head.z+=(q.z-head.z)*v
    printer.position.set(head.x,head.y+.05*Math.sin(time*2.3),head.z);printer.rotation.set(.05*Math.sin(time*1.7),time*.2,.05*Math.cos(time*1.4));for(const b of blades)b.rotation.y=time*34
    if(heads(s,printer.position)){beam.visible=false;return}
    const t=q.to||[q.x,q.y-1,q.z],a=printer.position.clone().add(v3(0,-.3,0)),b=v3(...t),l=a.distanceTo(b);beam.position.copy(a).lerp(b,.5);beam.scale.set(1,l,1);beam.quaternion.setFromUnitVectors(v3(0,1,0),a.sub(b).normalize());beam.material.opacity=.4+.2*Math.sin(time*40)
  }
  // The host's flag, planted wherever they want something to happen.
  const pole=group(site,0,0,0);cyl(pole,0x7c5335,0,1.05,0,.028,.035,2.1,8);const cloth=new T.Mesh(keep(new T.PlaneGeometry(.92,.56,14,4)),keep(new T.MeshStandardMaterial({color:0xf0b62e,side:T.DoubleSide,roughness:.8})));cloth.position.set(.48,1.78,0);cloth.castShadow=true;pole.add(cloth);pole.visible=false
  const still=cloth.geometry.attributes.position.array.slice()
  function flutter(time){const a=cloth.geometry.attributes.position;for(let i=0;i<a.count;i++){const x=still[i*3]+.46;a.array[i*3+2]=Math.sin(x*6-time*6)*.09*x}a.needsUpdate=true;cloth.geometry.computeVertexNormals()}
  function animate(s,dt,time,dark,camera){
    pole.visible=!!s.flag;if(s.flag){pole.position.set(s.flag.x,0,s.flag.z);flutter(time)}
    blocks.animate(s,dt,time,camera);shapes.animate(s);labels.animate(s);print(s,dt,time);if(!s.printer)printer.userData.on=false;gadgets(s,dt,time);flying(s,dt,time,dark,camera);drawScore(s.soccer);garden.paint(s.sheets?.garden||[])
    ripple.offset.set(time*.013,time*.009)
    const snow=s.sky.weather==='snow'
    turf.color.set(snow?0xd7deed:0xe2e9d9)
    turf.emissive.set(snow?0x9fa6b6:0x000000)
    turf.emissiveIntensity=.45*(1-dark)
    water.material.roughness=snow?.41:.074
    flames.forEach((m,i)=>{const f=.82+.18*Math.sin(time*(9+i*2.3)+i)+.12*Math.sin(time*17+i*4);m.scale.set(f,.8+.35*f,f);m.position.x=.05*Math.sin(time*3+i*2);m.position.z=.05*Math.cos(time*2.6+i);m.rotation.y=time*(1+i)})
    fire.intensity=(3+20*dark)*(.86+.14*Math.sin(time*11)+.08*Math.sin(time*23))
  }
  return {site,gear,parts,animate,blocks,shapes,garden,models,burst,water,dispose(){blocks.dispose();shapes.dispose();labels.dispose();for(const id of [...models.keys()])forget(id);for(const m of [small,bubble])m.dispose()}}
}
