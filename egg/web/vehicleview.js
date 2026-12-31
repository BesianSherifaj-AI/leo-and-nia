import * as T from './vendor/three.module.min.js'
import {makeBody,makeBodyJob} from './vehiclebody.js'
import {vehicleEffects,dents} from './vehiclefx.js'
import {spec} from './vehicle.js'
const bodyQueue=[]
let bodyFrame=0,bodyTimer=0,bodyScheduled=false,bodyChannel=null
function pumpBodySlice(){
  const until=performance.now()+2
  while(bodyQueue.length&&performance.now()<until){
    const task=bodyQueue.shift()
    if(task.dead)continue
    const step=task.job.next()
    if(step.done)task.done(step.value)
    else bodyQueue.push(task)
  }
}
function pumpBodyFrame(){
  bodyFrame=0;bodyTimer=0;bodyScheduled=false;pumpBodySlice()
  if(bodyQueue.length)scheduleBodyFrame()
  else if(bodyChannel){bodyChannel.port1.onmessage=null;bodyChannel.port1.close();bodyChannel.port2.close();bodyChannel=null}
}
function messageBodyFrame(){
  if(!bodyChannel){bodyChannel=new MessageChannel();bodyChannel.port1.onmessage=pumpBodyFrame}
  bodyChannel.port2.postMessage(0)
}
function scheduleBodyFrame(){
  if(bodyScheduled||!bodyQueue.length)return
  bodyScheduled=true
  if(typeof document!=='undefined'&&document.hidden){
    if(typeof globalThis.scheduler?.postTask==='function'){
      Promise.resolve(globalThis.scheduler.postTask(pumpBodyFrame,{priority:'background'})).catch(()=>{
        if(typeof MessageChannel==='function')messageBodyFrame()
        else bodyTimer=setTimeout(pumpBodyFrame,100)
      })
    }else if(typeof MessageChannel==='function')messageBodyFrame()
    else bodyTimer=setTimeout(pumpBodyFrame,100)
    return
  }
  if(typeof requestAnimationFrame==='function')bodyFrame=requestAnimationFrame(pumpBodyFrame)
  else bodyTimer=setTimeout(pumpBodyFrame,0)
}
function queueBody(task){
  bodyQueue.push(task)
  if(typeof requestAnimationFrame!=='function'&&typeof document==='undefined')pumpBodySlice()
  else scheduleBodyFrame()
}
function cancelBody(task){
  task.dead=true
  const i=bodyQueue.indexOf(task)
  if(i>=0)bodyQueue.splice(i,1)
  if(!bodyQueue.length){
    if(bodyFrame){cancelAnimationFrame(bodyFrame);bodyFrame=0;bodyScheduled=false}
    if(bodyTimer){clearTimeout(bodyTimer);bodyTimer=0;bodyScheduled=false}
    if(bodyChannel){bodyChannel.port1.onmessage=null;bodyChannel.port1.close();bodyChannel.port2.close();bodyChannel=null;bodyScheduled=false}
  }
}
function finishes(){
  const std=(o={})=>new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,...o})
  const paint=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.26,metalness:.39,clearcoat:.83,clearcoatRoughness:.087,side:T.DoubleSide})
  paint.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    float fleck=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.005837))));
    roughnessFactor+=.037*(fleck-.5);
    diffuseColor.rgb*=1.+.035*(fleck-.5);`).replace('#include <opaque_fragment>',`
    vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    outgoingLight*=.73+.33*smoothstep(-.05,.09,ray.y)+.23*exp(-abs(ray.y-.18)*15.);
    #include <opaque_fragment>`)}
  return {paint,trim:std({roughness:.69}),metal:std({metalness:.77,roughness:.245}),
    mirror:new T.MeshBasicMaterial({color:0x979eaa}),glass:std({roughness:.085,metalness:.32,transparent:true,opacity:.26,depthWrite:false}),
    led:std({emissive:0xd8eeff}),rear:std({emissive:0xff1810}),left:std({emissive:0xff6800}),right:std({emissive:0xff6800}),
    leather:std({roughness:.5,emissive:0x482d1c,emissiveIntensity:.27}),dial:std({emissive:0x92daff,emissiveIntensity:.48})}
}
export function vehicleView(parent,t,solids,gl,scene){
  const root=new T.Group(),mat=finishes(),m=spec(t)
  parent.add(root)
  const fx=vehicleEffects(parent,root,m)
  let near,far,target,mirrorCam,next=0,bodyTask
  const shade=new T.Mesh(new T.PlaneGeometry(m.width*1.49,m.length*1.23),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 u; void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 u;void main(){vec2 d=u*u;gl_FragColor=vec4(.008,.006,.006,.79*(1.-smoothstep(.07,.99,dot(d,d))));}'}))
  shade.rotation.x=-Math.PI/2;shade.position.y=.024;root.add(shade)
  // One small rear view, only from inside. Never recurse through the main picture pass.
  function mirror(p,q,time,camera){
    if(!gl||!p.mirror||!camera||root.position.distanceToSquared(camera)>3.2||time<next)return
    next=time+.16
    if(!target){
      target=new T.WebGLRenderTarget(224,64,{colorSpace:T.SRGBColorSpace})
      mirrorCam=new T.PerspectiveCamera(28,3.5,.15,115)
      target.texture.repeat.x=-1;target.texture.offset.x=1
      mat.mirror.map=target.texture;mat.mirror.needsUpdate=true
    }
    const old=gl.getRenderTarget(),shadows=gl.shadowMap.autoUpdate
    try{
      root.visible=false;gl.shadowMap.autoUpdate=false
      mirrorCam.position.set(q.x,m.height-.17,q.z);mirrorCam.rotation.set(-.064,Math.PI-q.yaw,0,'YXZ')
      gl.setRenderTarget(target);gl.clear();gl.render(scene,mirrorCam)
    }finally{gl.setRenderTarget(old);gl.shadowMap.autoUpdate=shadows;root.visible=true}
  }
  function update(q,time,camera){
    root.position.set(q.x,q.y||0,q.z);root.rotation.y=-q.yaw
    const close=!camera||root.position.distanceToSquared(camera)<(near?.root.visible?22:19)**2
    const wanted=close?'near':'far'
    if(!bodyTask&&((wanted==='near'&&!near)||(wanted==='far'&&!far))){
      const task={kind:wanted,job:null,dead:false,done:p=>{
        if(task.dead)return
        p.root.traverse(o=>o.userData.thing=t.id);p.tagged=true
        if(task.kind==='near')near=p;else far=p
        if(bodyTask===task)bodyTask=null
      }}
      if(gl){task.job=makeBodyJob(root,t,mat,wanted==='far',solids);bodyTask=task;queueBody(task)}
      else{
        const p=wanted==='near'?makeBody(root,t,mat,false,solids):makeBody(root,t,mat,true,solids)
        task.done(p)
      }
    }
    if(typeof requestAnimationFrame!=='function')pumpBodySlice()
    const p=close?near||far:far||near
    if(near)near.root.visible=p===near
    if(far)far.root.visible=p===far
    if(!p){fx.update(q,time);return}
    fx.update(q,time);dents(p,q.damage||0,mat,m)
    p.coach.position.y=q.bounce||0;p.coach.rotation.set(q.pitch||0,0,q.roll||0)
    for(const {pivot,spin,r,front} of p.wheels){pivot.rotation.y=front?-(q.angle||0):0;spin.rotation.x=-(q.turned||0)/r}
    for(const {door,s} of p.doors)door.rotation.y=s*1.04*(q.doors?.[s]||0)
    if(p.trailer)p.trailer.rotation.y=q.yaw-(q.trailer??q.yaw)
    if(p.crank)p.crank.rotation.x=q.turned/.95
    if(p.boot)p.boot.rotation.x=-(q.boot?1.35:0)
    if(p.wheel)p.wheel.rotation.z=-(q.angle||0)*1.55
    for(const {side,belt} of p.belts)belt.visible=!!q.belts?.[side]
    for(const {pedal,brake} of p.pedals)pedal.rotation.x=brake&&q.brake||!brake&&q.throttle?-.36:0
    for(const g of p.wipers)g.rotation.z=q.wipers?.8-.8*Math.cos(time*5):0
    if(p.needle)p.needle.rotation.z=2.23-Math.abs(q.v||0)/m.top*4.46
    instruments(p,q,m)
    mat.leather.emissiveIntensity=q.lights?.21:.09
    mat.led.emissiveIntensity=q.lights?2.6:.43;mat.rear.emissiveIntensity=q.brake?4:q.lights?.8:.14
    for(const side of ['left','right'])mat[side].emissiveIntensity=q.signal===side&&time%1<.5?4:0
    mirror(p,q,time,camera)
  }
  function dispose(){
    if(bodyTask)cancelBody(bodyTask)
    bodyTask=null
    fx.dispose();target?.dispose();near?.instruments?.tex.dispose();near?.console?.tex.dispose()
    root.traverse(o=>{if(o.isMesh){o.geometry.dispose();if(!Object.values(mat).includes(o.material))o.material.dispose()}})
    for(const m of Object.values(mat))m.dispose()
    root.removeFromParent()
  }
  return {root,update,dispose,ready:()=>!bodyTask}
}
function instruments(p,q,m){
  if(!p.instruments)return
  const kmh=Math.round(Math.abs(q.v||0)*3.6),gear=q.v<-.05?'R':kmh?'D':'P'
  const key=gear+kmh+'/'+q.lights+'/'+q.signal+'/'+Math.floor((q.turned||0)/2)
  if(key===p.reading)return
  p.reading=key
  const {ctx:g,tex}=p.instruments
  g.fillStyle='#0b121c';g.fillRect(0,0,512,208)
  g.textAlign='center'
  for(const x of [135,377]){
    g.strokeStyle='#587782';g.lineWidth=5;g.beginPath();g.arc(x,111,83,2.28,7.15);g.stroke()
    g.strokeStyle='#8ed3ef';g.lineWidth=6;g.beginPath();g.arc(x,111,83,2.28,2.28+4.86*(x===135?kmh/(m.top*3.6):q.throttle?.74:.07));g.stroke()
    for(let j=0;j<31;j++){
      const a=2.28+4.86*j/30
      g.lineWidth=j%5?1:3;g.strokeStyle=j>26?'#e8915c':'#99b8c2';g.beginPath()
      for(const r of [j%5?72:64,77])g.lineTo(x+r*Math.cos(a),111+r*Math.sin(a))
      g.stroke()
    }
    g.fillStyle='#ebf2ff';g.font='500 52px Segoe UI';g.fillText(x===135?kmh:gear,x,120)
    g.fillStyle='#9fc7d6';g.font='20px Segoe UI';g.fillText(x===135?'km/h':'DRIVE',x,150)
  }
  g.fillStyle=q.lights?'#9de9ce':'#546275';g.font='bold 18px Segoe UI';g.fillText('LIGHTS',256,37)
  if(q.signal)g.fillText(q.signal==='left'?'◀':'▶',256,100)
  tex.needsUpdate=true
  const {ctx:c,tex:screen}=p.console
  const bg=c.createLinearGradient(0,0,0,208);bg.addColorStop(0,'#243f50');bg.addColorStop(1,'#0f1c2a')
  c.fillStyle=bg;c.fillRect(0,0,512,208);c.fillStyle='#d7e0e2';c.font='500 22px Segoe UI';c.fillText('TRIP',28,39)
  c.font='16px Segoe UI';c.fillText('DISTANCE',28,93);c.font='500 29px Segoe UI';c.fillText((Math.abs(q.turned||0)/1000).toFixed(2)+' km',28,129)
  c.strokeStyle='#8299a3';c.lineWidth=1
  for(const r of [35,53,71]){c.beginPath();c.arc(357,100,r,0,Math.PI*2);c.stroke()}
  c.strokeStyle='#8ccaea';c.lineWidth=3;c.beginPath();c.arc(357,100,71,1.34,5.85);c.stroke()
  c.fillStyle='#f4b064';c.beginPath();c.arc(357+q.x*1.49,100+q.z*1.49,6,0,Math.PI*2);c.fill()
  screen.needsUpdate=true
}
