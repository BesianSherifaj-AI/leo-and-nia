import {drawingError} from './recovery.js'
import {landscape} from './landscape.js'
import {boundaries} from './boundaries.js'
import {createPond} from './pondview.js'
import {quarryGeometry} from './quarry.js'
import {createHearth} from './hearth.js'
import {surface} from './fieldstone.js'
import {createPitch,createDetails} from './park.js'
import {pattern,craft} from './crafted.js'
import {modelBatch,finishesFor} from './model-batch.js'
import {vehicleKit,vehicleMounts} from './vehiclekit.js'
import {vehicleView} from './vehicleview.js'
import {roadView} from './vehicleroadview.js'
import {fieldScore} from './house-details.js'
import {createFlyingHeads,droneBody} from './printerview.js'
import {modelObject} from './modellerView.js'
import {printGeometry} from './printslice.js'
import {onBed} from './printer.js'
import {machineView} from './workview.js'
import {spotLamp} from './lamps.js'
import {isMachine} from './things.js'
import {createMadeView} from './imports-view.js'
// The open land around the Egg: pitch, pond, fire pit, quarry, the garden board, the
// blocks and every gadget. Display only. It reads the state and never edits it.
import * as T from './vendor/three.module.min.js'
import {lamp as pointLamp} from './lamps.js'
import {pitch,boardSpots,landmarks,tarn,pond} from './places.js'
import {thingSize} from './things.js'
import {placedInstances} from './placedInstances.js'
import {createBlocks} from './blocks.js'
import {createShapes} from './shapes3d.js'
import {boardAt} from './boardview.js'
export {boardAt}
import {createLabels} from './labels.js'
import {loadModel,pieces} from './glb.js'
import {kit} from './things.js'

const PI=Math.PI,TAU=PI*2,RAD=PI/180
const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),col=c=>new T.Color(c)

export function createOutside({scene,parent,fx,make,dot,gl,assetHeaders}){
  const {group,mesh,cyl,bake,texture,keep,rand,scrap}=make
  const std=(c,o={})=>keep(new T.MeshStandardMaterial({color:c,roughness:.8,...o})),basic=(c,o={})=>keep(new T.MeshBasicMaterial({color:c,...o}))
  const site=group(parent),parts={},guides=boundaries(parent,make)

  // ---------- Football ----------
  const play=createPitch(site,make)
  const score=texture(512,192),board=group(site,pitch.x+3.4,0,pitch.z+pitch.rz+1.5)
  fieldScore(board,keep)
  mesh(board,new T.PlaneGeometry(2.16,.81),basic(0xffffff,{map:score}),0,1.75,.056,false)
  const behind=mesh(board,new T.PlaneGeometry(2.16,.81),basic(0xffffff,{map:score}),0,1.75,-.056,false);behind.rotation.y=PI
  let scoreKey=null,scoreJob=0,scoreWorker=null,lastScore=null,scorePending=false,scoreFlight=null
  let scoreFallback=typeof Worker!=='function'||typeof OffscreenCanvas!=='function'
  function drawScorePixels(c,m){
    c.fillStyle='#222c29';c.fillRect(0,0,512,192);c.textAlign='center';c.textBaseline='middle'
    for(const u of [44,296]){
      c.fillStyle='#131c1a';c.beginPath();c.roundRect(u,14,172,164,11);c.fill()
      c.strokeStyle='#6d715c';c.lineWidth=2;c.stroke()
      c.fillStyle='#343a30';c.fillRect(u,95,172,2)
    }
    c.font='600 125px Georgia,sans-serif';c.fillStyle='#edac84';c.fillText(m?.red||0,130,104);c.fillStyle='#a7ccda';c.fillText(m?.blue||0,382,104);c.fillStyle='#fff6df';c.font='600 40px "Segoe UI",sans-serif';c.fillText(m?.goal?'GOAL':':',256,100);score.needsUpdate=true
  }
  function drawScore(m){
    const key=m?m.red+':'+m.blue+':'+(m.goal?.at||''):'';if(key===scoreKey)return
    scoreKey=key;lastScore=m;scoreJob++;scorePending=true
    if(scoreFallback){drawScorePixels(score.image.getContext('2d'),m);scorePending=false}
    else sendScore()
  }
  function stopScore(){
    scoreWorker?.terminate();scoreWorker=null;scoreFlight=null;scorePending=false
  }
  function fallbackScore(){
    stopScore();scoreFallback=true
    drawScorePixels(score.image.getContext('2d'),lastScore)
  }
  function sendScore(){
    if(scoreFlight!==null)return
    try{
      if(!scoreWorker){
        const worker=scoreWorker=new Worker(new URL('./outside-score-worker.js',import.meta.url),{type:'module'})
        worker.onmessage=({data:{id,bitmap}})=>{
          try{
            if(scoreWorker!==worker||id!==scoreFlight)return
            scoreFlight=null
            if(id!==scoreJob){sendScore();return}
            const c=score.image.getContext('2d')
            c.clearRect(0,0,512,192);c.drawImage(bitmap,0,0)
            score.needsUpdate=true;scorePending=false
          }catch{fallbackScore()}
          finally{bitmap?.close()}
        }
        worker.onerror=()=>{if(scoreWorker===worker)fallbackScore()}
      }
      scoreFlight=scoreJob
      scoreWorker.postMessage({id:scoreFlight,red:lastScore?.red||0,blue:lastScore?.blue||0,goal:!!lastScore?.goal})
    }catch{fallbackScore()}
  }

  // ---------- Water ----------
  const terrain=landscape(make),finish={...surface(keep),batch:terrain.batch}
  const bank=createPond(site,make,finish),water=bank.water
  parts.pond=bank.rim
  // Share the bank geometry and ripples. The new inlet has a different aspect and shore.
  const inlet=group(site,tarn.x,0,tarn.z)
  inlet.rotation.y=1.87
  inlet.scale.set(tarn.r/pond.r,.92,tarn.r/pond.r)
  parts.tarn=inlet
  const farWater=new T.Mesh(water.geometry,water.material)
  inlet.add(farWater)
  const bankMesh=bank.rim.children.find(m=>m!==water)
  const farBank=new T.Mesh(bankMesh.geometry,bankMesh.material)
  farBank.receiveShadow=true;inlet.add(farBank)

  // ---------- Fire ----------
  const hearth=createHearth(site,make,finish)
  parts.campfire=hearth.pit

  // ---------- Quarry and hill ----------
  const rocks=group(site,landmarks.quarry.x,0,landmarks.quarry.z)
  terrain.batch('quarry',rocks,finish.mat,quarryGeometry);terrain.start()
  parts.quarry=rocks
  const d=new T.Object3D()
  // ---------- The second board ----------
  const spot=boardSpots.find(b=>b.id==='garden'),frame=group(site,spot.x,0,spot.z);frame.rotation.y=-spot.yaw
  const inner=group(frame,0,0,4.1),garden=boardAt(make,inner,'garden')
  createDetails(site,inner,make);parts.garden=inner

  // ---------- Blocks and gadgets ----------
  const blocks=createBlocks(site,{texture,keep}),shapes=createShapes(site,{texture,keep}),gear=group(scene),models=new Map()
  const made=createMadeView(gl,scene,gear,assetHeaders)
  const geos={box:keep(new T.BoxGeometry(1,1,1)),ball:keep(new T.SphereGeometry(.5,20,14)),tube:keep(new T.CylinderGeometry(.5,.5,1,22)),cone:keep(new T.ConeGeometry(.5,1,22)),ring:keep(new T.TorusGeometry(.4,.1,10,28)),wheel:(()=>{const g=keep(new T.CylinderGeometry(.5,.5,1,24));g.rotateZ(PI/2);return g})()}
  for(const g of Object.values(geos))g.userData.shared=true
  const fittings=vehicleKit(keep)
  const roads=roadView(site,keep)
  const names=new Set(kit);let ready=null;loadModel('/models/parts.glb',keep).then(({nodes})=>{ready=Object.fromEntries(kit.map(k=>[k,pieces(nodes[k==='mask'?'skull_free_mask':k])]))}).catch(e=>console.warn(e.message))
  const labels=createLabels(site,{keep})
  const tones=new Map(),paint=(c,glow)=>{const k=c+glow;if(!tones.has(k))tones.set(k,keep(glow?new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.9,roughness:.5}):new T.MeshStandardMaterial({color:c,roughness:.55,metalness:/^#(b9c1c7|d9a93a|8b949a)$/i.test(c)?.45:.02})));return tones.get(k)}
  const finishes=finishesFor(keep)
  function assemble(t){
    const root=group(gear),body=group(root),still=group(body),spinning=[],scale=thingSize(t)/10
    body.scale.setScalar(scale)
    const solid=t.printed?.assets?.[t.printed.ref]?.data?.model
    if(solid)return {root,body,moving:[],size:t.printed.span,travel:0,turn:0,...modelObject(body,solid,t.printed.span/scale,t.id,keep)}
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
      const parts=ready?.[q.shape]||fittings(q,t)
      if(parts){
        const h=group(g,...spot);h.scale.set(...q.size);h.rotation.set(...q.tilt.map(a=>a*RAD));let main
        for(const {geometry,material} of parts){const own=material.name==='paint',m=mesh(h,geometry,own?paint(q.color,q.glow):material);if(own)main=m}
        if(mover)spinning.push({q,g,m:main||{},home:g.position.clone(),k:i});return
      }
      const m=mesh(g,geos[q.shape]||geos.box,paint(q.color,q.glow),...spot)
      // A flat round part is a disc whichever way its maker described it.
      const [w,h,l]=q.size;m.scale.set(w,h,q.shape==='ring'?Math.max(w,h)*.9:l)
      if(q.shape==='wheel'&&h<w*.5&&h<l*.5)m.geometry=geos.tube
      m.rotation.set(...q.tilt.map(a=>a*RAD));m.material.userData.shared=true
      if(mover)spinning.push({q,g,m,home:g.position.clone(),k:i})
    })
    if(!fixed)vehicleMounts(still,t)
    if(fixed)fixed.mount(still,keep,finishes)
    else if(still.children.length&&(t.done??99)>=t.parts.length)bake(still)
    root.traverse(m=>{m.userData.thing=t.id});return {root,body,moving:spinning,size:thingSize(t),travel:0,turn:0}
  }
  const shared=new Set(Object.values(geos))
  const rejected=new WeakSet()
  // A loader can attach a root before it encounters a broken part.
  function attach(build){
    const start=gear.children.length
    try{return build()}catch(e){
      for(const root of gear.children.slice(start))root.removeFromParent()
      throw e
    }
  }
  function forget(id){const o=models.get(id);if(!o)return;if(o.dispose){o.dispose();models.delete(id);return}const own=[];o.root.traverse(m=>{if(m.isMesh&&!m.geometry.userData.shared&&!shared.has(m.geometry))own.push(m)});own.forEach(m=>scrap(m));o.root.removeFromParent();models.delete(id)}
  const carriers=(s,id)=>Object.values(s.people).find(p=>p.held===id||p.heldLeft===id||p.belt===id||p.pocket===id)
  const repeats=placedInstances(gear,assemble,o=>scrap(o.root))
  function gadgets(s,dt,time,camera){
    const assembleUntil=performance.now()+2,live=new Set(),building=s.fabrication?.legacy?.id||(s.grid&&onBed(s)?.id)
    let repeated
    if(s.things?.length>=48||models.batched){try{repeated=repeats.draw(s,building);models.batched=repeated.size}catch(e){drawingError('Gadget copies',e)}}
    // One damaged thing must never blank the whole picture.
    for(const t of s.things||[])try{
      if(repeated?.has(t.id)||rejected.has(t)||building===t.id)continue
      const g=s.gear?.[t.id]||{},done=g.done??t.done;live.add(t.id)
      if(t.made){
        const p=s.items[t.id],holder=carriers(s,t.id)
        if(!p||p.hidden||holder?.pocket===t.id){forget(t.id);continue}
        const mark=t.made.hash+'/'+t.appearance+'/'+t.madeSize
        let o=models.get(t.id)
        if(o?.mark!==mark){forget(t.id);o=attach(()=>made.make(t));o.mark=mark;models.set(t.id,o)}
        const color=t.madePaint||'#ffffff'
        if(o.color!==color){o.color=color;o.material.color.set(color)}
        o.root.position.set(p.x,p.y,p.z)
        o.root.rotation.set(t.tilt||0,-(holder?.yaw??g.yaw??t.yaw??0),0,'YXZ')
        o.root.scale.setScalar(t.editScale||1)
        continue
      }
      if(t.vehicle){
        let o=models.get(t.id)
        if(!o||o.kind!==t.vehicle){
          forget(t.id);o=attach(()=>vehicleView(gear,t,s.work?.solids||s.work?.shelf,gl,scene))
          o.kind=t.vehicle;models.set(t.id,o)
        }
        o.update(g.x==null?t:g,time,camera)
        continue
      }
      if(!models.has(t.id)&&performance.now()>assembleUntil&&s.things.length>48)continue
      if(isMachine(t)){
        let v=models.get(t.id)
        if(!v?.update||v.ref!==t.ref){
          forget(t.id);v=attach(()=>machineView(gear,t,s.work?.solids||s.work?.shelf,{spot:spotLamp}))
          v.ref=t.ref;models.set(t.id,v)
        }
        const p=t.big?g:s.items[t.id]
        v.root.visible=!!p&&!p.hidden&&carriers(s,t.id)?.pocket!==t.id
        if(v.root.visible){v.update({...g,x:p.x,y:p.y,z:p.z});if(t.editScale||t.tilt){v.root.scale.setScalar(t.editScale||1);v.root.rotation.x=t.tilt||0}}
        continue
      }
      let o=models.get(t.id);const mark=done+'/'+t.parts.length+t.name+(ready&&t.parts.some(q=>names.has(q.shape)))
      if(!o||o.mark!==mark){forget(t.id);o=attach(()=>assemble({...t,done}));o.mark=mark;models.set(t.id,o)}
      const on=g.on??t.on,p=t.big?g:s.items[t.id],holder=t.big?null:carriers(s,t.id)
      if(!p||p.x===undefined||p.hidden||holder?.pocket===t.id){o.root.visible=false;continue}
      o.root.visible=true;o.root.position.set(p.x,t.big?p.y:p.y-.12,p.z)
      const yaw=holder?holder.yaw:g.yaw??t.yaw??0;o.root.rotation.set(t.tilt||0,-yaw,0,'YXZ');o.root.scale.setScalar(t.editScale||1)
      if(holder&&holder.held!==t.id&&holder.heldLeft!==t.id)o.root.position.y+=.02
      if(holder&&/grip|handle/i.test(t.parts.map(q=>q.name).join())){const grip=t.parts.find(q=>/grip|handle/i.test(q.name)),k=o.size/10;o.root.position.set(p.x-((grip.at[0]-5)*Math.cos(yaw)-(grip.at[2]-5)*Math.sin(yaw))*k,p.y-grip.at[1]*k,p.z-((grip.at[0]-5)*Math.sin(yaw)+(grip.at[2]-5)*Math.cos(yaw))*k)}
      // Parts run while it is switched on. Wheels turn as far as it really moved.
      const far=o.last?Math.hypot(p.x-o.last.x,p.z-o.last.z):0;o.last={x:p.x,z:p.z};if(far<1)o.travel+=far*(g.v<0?-1:1)
      if(on&&o.at!=null)o.turn+=Math.max(0,s.time-o.at)*(t.speed||5)*1.5
      o.at=s.time;o.pose?.(o.turn)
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
      drawingError('Thing '+t?.id,e)
      if(t&&typeof t==='object')rejected.add(t)
      const o=models.get(t?.id);if(o?.root)o.root.visible=false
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
  const lamps=[0,1,2].map(()=>{const l=pointLamp(0xffd9a0,0,8,1.7);site.add(l);return l}),tint=col('#fff')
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
    for(const g of [...blocks.glows.values(),...shapes.glows.values(),...roads.glows.values()]){if(i<600){haloPos[i*3]=g[0];haloPos[i*3+1]=g[1];haloPos[i*3+2]=g[2];tint.set(g[3]).multiplyScalar(g[4]*(g[5]??1)*T.MathUtils.smoothstep(dark,.26,.97));haloCol.set([tint.r,tint.g,tint.b],i*3);i++}near.push(g)}
    haloGeo.setDrawRange(0,i);halo.visible=dark>.26&&i>0;if(i){haloGeo.attributes.position.needsUpdate=true;haloGeo.attributes.color.needsUpdate=true}
    const c=camera||v3();near.sort((x,y)=>(x[0]-c.x)**2+(x[2]-c.z)**2-(y[0]-c.x)**2-(y[2]-c.z)**2)
    lamps.forEach((l,j)=>{const g=near[j];l.intensity=g?(2+9*dark)*g[4]:0;if(g){l.position.set(g[0],g[1]+.2,g[2]);l.color.set(g[3])}})
  }
  // The flying printer. It hangs over the place where the next piece goes and sets it down.
  const printer=group(site),blades=droneBody(printer,keep);printer.visible=false
  const beam=mesh(site,new T.CylinderGeometry(.018,.07,1,12,1,true),basic(0x8fe8ff,{transparent:true,opacity:.55,blending:T.AdditiveBlending,depthWrite:false}),0,0,0,false)
  const heads=createFlyingHeads(site,keep)
  function print(s,dt,time){
    const q=s.printer;printer.visible=beam.visible=!!q;if(!q){heads(s,printer.position);return}
    time=s.time||0;printer.position.set(q.x,q.y,q.z);for(const [i,b] of blades.entries())b.rotation.y=(i%2?1:-1)*time*34
    if(heads(s,printer.position)){beam.visible=false;return}
    const t=q.to||[q.x,q.y-1,q.z],a=printer.position.clone().add(v3(0,-.3,0)),b=v3(...t),l=a.distanceTo(b);beam.position.copy(a).lerp(b,.5);beam.scale.set(1,l,1);beam.quaternion.setFromUnitVectors(v3(0,1,0),a.sub(b).normalize());beam.material.opacity=.4+.2*Math.sin(time*40)
  }
  // The host's flag, planted wherever they want something to happen.
  const pole=group(site,0,0,0);cyl(pole,0x7c5335,0,1.05,0,.028,.035,2.1,8);const cloth=new T.Mesh(keep(new T.PlaneGeometry(.92,.56,14,4)),keep(new T.MeshStandardMaterial({color:0xf0b62e,side:T.DoubleSide,roughness:.8})));cloth.position.set(.48,1.78,0);cloth.castShadow=true;pole.add(cloth);pole.visible=false
  const still=cloth.geometry.attributes.position.array.slice()
  function flutter(time){const a=cloth.geometry.attributes.position;for(let i=0;i<a.count;i++){const x=still[i*3]+.46;a.array[i*3+2]=Math.sin(x*6-time*6)*.09*x}a.needsUpdate=true;cloth.geometry.computeVertexNormals()}
  function animate(s,dt,time,dark,camera){
    pole.visible=!!s.flag;if(s.flag){pole.position.set(s.flag.x,0,s.flag.z);flutter(time)}
    roads.draw(s,dark)
    blocks.animate(s,dt,time,camera);shapes.animate(s);labels.animate(s);print(s,dt,time);if(!s.printer)printer.userData.on=false;gadgets(s,dt,time,camera);flying(s,dt,time,dark,camera);drawScore(s.soccer);garden.paint(s.sheets?.garden||[])
    farBank.geometry=bankMesh.geometry
    bank.update(s);guides(s)
    play(s,dt,time,dark,camera)
    finish.time.value=time;hearth.update(time,dark)
  }
  return {site,gear,parts,animate,blocks,shapes,garden,models,burst,water,ready:()=>!scorePending,dispose(){stopScore();repeats.dispose();terrain.dispose();blocks.dispose();shapes.dispose();labels.dispose();for(const id of [...models.keys()])forget(id);made.dispose();for(const m of [small,bubble])m.dispose()}}
}
