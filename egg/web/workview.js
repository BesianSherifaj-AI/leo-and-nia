// The desk picture and the physical model use the same parts, plugs and metre coordinates.
import {drawPixels} from './pixels.js'
import * as T from './vendor/three.module.min.js'
import {createPreview} from './picture.js'
import {partSpec} from './circuits.js'
import {compileSolid} from './solids.js'
import {blockGeometry} from './blocks.js'

const rad=Math.PI/180, pi=Math.PI, zero=[0,0,0], xyz=['x','y','z']
const steel=0xb7c9d2,brass=0xeab355,rubber=0x253440,ink=0x122634,red=0xe76545,blue=0x237f99,mint=0x49b4a3
const portColor={power:red,return:rubber,signal:brass,usb:blue,shaft:steel,mount:steel}
const axisX=[0,0,-pi/2],axisZ=[pi/2,0,0]
const pick=(x,min,max)=>Math.max(min,Math.min(max,x))
const vector=a=>new T.Vector3(...a)
function solidGeo(def){
  const {positions,normals,indices}=def.mesh()
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  geo.setAttribute('normal',new T.BufferAttribute(normals,3))
  geo.setIndex(new T.BufferAttribute(indices,1))
  return geo
}

// Bake the moulding, metalwork and contacts into a single indexed draw per rigid part.
// Only the controls, lamp lens and screen need to move or light independently.
function model(shapes,p,spec){
  const pos=[],nor=[],rgb=[],ix=[],m=new T.Matrix4(),n=new T.Matrix3(),v=new T.Vector3()
  function put(shape,color,at,size,rot=zero){
    const g=shapes[shape],base=pos.length/3,c=new T.Color(color)
    m.compose(vector(at),new T.Quaternion().setFromEuler(new T.Euler(...rot)),vector(size))
    n.getNormalMatrix(m)
    for(let i=0;i<g.attributes.position.count;i++){
      v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(m);pos.push(v.x,v.y,v.z)
      v.fromBufferAttribute(g.attributes.normal,i).applyMatrix3(n).normalize();nor.push(v.x,v.y,v.z)
      rgb.push(c.r,c.g,c.b)
    }
    for(const i of g.index.array)ix.push(base+i)
  }
  const box=(...q)=>put('case',...q),bar=(...q)=>put('box',...q),tube=(...q)=>put('tube',...q)
  const kind=p.kind
  if(kind==='wheel'){
    tube(rubber,zero,[.96,.91,.96],axisX)
    for(let i=0;i<28;i++){
      const a=i*pi/14,c=Math.cos(a),s=Math.sin(a)
      bar(0x34434d,[0,.48*c,.48*s],[.83,.035,.059],[a,0,0])
    }
    for(const side of [-1,1]){
      const x=side*.46
      tube(steel,[x,0,0],[.62,.047,.62],axisX)
      tube(ink,[x*1.035,0,0],[.54,.03,.54],axisX)
      for(let i=0;i<6;i++){
        const a=i*pi/3
        bar(steel,[x*1.049,.17*Math.cos(a),.17*Math.sin(a)],[.022,.205,.061],[a,0,0])
      }
      tube(brass,[x*1.048,0,0],[.245,.036,.245],axisX)
      tube(ink,[x*1.06,0,0],[.105,.026,.105],axisX)
    }
  }else if(kind==='axle'){
    tube(steel,zero,[.64,1,.64],axisX)
    for(const x of [-.38,.38])tube(brass,[x,0,0],[1,.08,1],axisX)
  }else if(kind==='motor'){
    tube(steel,[-.09,0,0],[.92,.8,.92],axisX)
    tube(ink,[-.41,0,0],[.98,.16,.98],axisX)
    tube(blue,[.22,0,0],[.97,.2,.97],axisX)
    tube(brass,[.347,0,0],[.47,.083,.47],axisX)
    tube(steel,[.42,0,0],[.23,.16,.23],axisX)
    for(let i=0;i<9;i++){
      const a=i*2*pi/9
      bar(rubber,[-.115,.46*Math.cos(a),.46*Math.sin(a)],[.28,.012,.061],[a,0,0])
    }
  }else if(kind==='servo'){
    box(blue,[0,-.085,0],[1,.83,1]);box(ink,[0,.27,0],[1,.15,1])
    tube(brass,[0,.42,0],[.32,.16,.46])
  }else if(kind==='frame'){
    box(0x37778a,zero,[1,.87,1])
    for(const x of [-.455,.455]){
      box(steel,[x,.446,0],[.063,.102,.978])
      for(const z of [-.43,-.21,0,.21,.43])tube(ink,[x,.498,z],[.034,.004,.019])
    }
  }else if(kind==='battery'){
    box(ink,[0,-.02,0],[1,.96,1]);box(0xdd8240,[0,-.04,0],[1.004,.48,1.004])
    box(rubber,[0,.412,0],[.996,.171,.994])
    for(const z of [-.393,.393])bar(brass,[0,.496,z],[.84,.01,.028])
  }else if(kind==='receiver'||kind==='transmitter'||kind==='chip'||kind==='tilt'){
    box(0x21756e,[0,-.31,0],[1,.38,1])
    const chip=kind==='chip'
    box(chip?ink:steel,[0,.06,0],[.43,.355,.51])
    for(let i=-2;i<=2;i++)for(const side of [-1,1]){
      bar(brass,[side*.25,-.04,i*.095],[.083,.092,.044])
      bar(mint,[side*.34,-.108,i*.095],[.123,.026,.02])
    }
    if(chip)bar(mint,[0,.24,0],[.19,.019,.048])
    else for(let i=0;i<4;i++)bar(brass,[-.3+i*.19,-.103,-.37],[.12,.04,.053])
  }else if(kind==='usbCable'){
    tube(rubber,zero,[.375,.87,.375],axisX)
    for(const x of [-.4,.4]){
      box(ink,[x*.88,0,0],[.13,1,1]);bar(steel,[x*1.14,0,0],[.085,.64,.86])
    }
  }else if(kind.startsWith('usb')){
    box(blue,[-.15,0,0],[.7,1,1]);bar(steel,[.35,0,0],[.3,.685,.72])
    bar(kind==='usbSocket'?ink:brass,[.5,0,0],[.007,.41,.55])
    for(const z of [-.16,.16])bar(rubber,[.342,.343,z],[.072,.01,.116])
  }else if(kind==='screen'){
    box(rubber,zero,[1,1,.995]);bar(ink,[0,0,-.498],[.91,.84,.003])
  }else if(kind==='speaker'){
    box(rubber,[0,-.09,0],[1,.82,1]);tube(steel,[0,.355,0],[.83,.11,.83])
    tube(ink,[0,.421,0],[.76,.065,.76]);tube(rubber,[0,.46,0],[.37,.075,.37])
  }else if(kind==='distance'){
    box(blue,[0,0,.157],[1,1,.68])
    for(const x of [-.238,.238]){
      tube(steel,[x,0,-.29],[.42,.41,.68],axisZ)
      tube(ink,[x,0,-.49],[.36,.019,.55],axisZ)
    }
  }else{
    const low=kind==='lamp'||kind==='joystick'||kind==='lever'
    box(blue,[0,low?-.335:-.185,0],[1,low?.33:.63,1])
    if(kind==='slider')box(ink,[0,.15,0],[.88,.06,.18])
    else tube(rubber,[0,low?-.13:.166,0],[.7,.112,.7])
  }
  for(const pin of Object.values(spec.ports)){
    if(['mount','shaft'].includes(pin.type))continue
    const a=pin.at.map((v,i)=>v/spec.size[i]-.045*pin.axis[i])
    const rot=pin.axis[0]?axisX:pin.axis[2]?axisZ:zero
    // Some pins are on a raised header, above the PCB or control housing.
    // Keep the exposed contact exactly at the electrical model's endpoint.
    const board=['receiver','transmitter','chip','tilt'].includes(kind)
    if(board||['joystick','lever','button','slider','lamp'].includes(kind)){
      const y=board?-.137:-.21
      const z=pick(a[2],-.435,.435),x=pick(a[0],-.435,.435)
      box(rubber,[x,(y+a[1])/2,z],[.123,a[1]-y,.124])
      if(pin.type==='power'||pin.type==='return')tube(steel,[x,a[1]-.07,z],[.16,.065,.16])
    }
    tube(ink,a,[.154,.068,.154],rot)
    tube(portColor[pin.type],a,[.103,.09,.103],rot)
  }
  const geo=new T.BufferGeometry()
  for(const [key,array] of [['position',pos],['normal',nor],['color',rgb]])geo.setAttribute(key,new T.Float32BufferAttribute(array,3))
  geo.setIndex(ix);return geo
}

function moving(node,kind,shapes,own){
  if(!['joystick','lever','button','slider','lamp','screen'].includes(kind))return
  const pivot=new T.Group()
  node.add(pivot)
  function piece(g,color,at,size){
    const mesh=new T.Mesh(g,own(new T.MeshStandardMaterial({color,roughness:.45})))
    mesh.position.set(...at);mesh.scale.set(...size);mesh.castShadow=true;pivot.add(mesh);return mesh
  }
  if(kind==='lamp'){
    const lens=piece(shapes.ball,0xffdc8a,[0,.123,0],[.78,.75,.78])
    lens.material.emissive.set(0xffbc50)
    return signal=>{lens.material.emissiveIntensity=3*(signal.lit||0)}
  }
  if(kind==='screen'&&typeof document!=='undefined'){
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128
    const ctx=canvas.getContext('2d'),map=own(new T.CanvasTexture(canvas))
    map.colorSpace=T.SRGBColorSpace
    const panel=new T.Mesh(own(new T.PlaneGeometry(.91,.84)),own(new T.MeshBasicMaterial({map})))
    panel.rotation.y=pi;panel.position.z=-.503;pivot.add(panel)
    let last
    return signal=>{
      if(signal.frame){
        const revision=signal.frame.visual??signal.frame.serial
        if(last===revision)return
        last=revision;ctx.fillStyle='#101821';ctx.fillRect(0,0,256,128)
        drawPixels(ctx,signal.frame,256,128);map.needsUpdate=true;return
      }
      const s=String(signal.text??'')
      if(last===s)return
      last=s;ctx.fillStyle='#0f2530';ctx.fillRect(0,0,256,128)
      ctx.font='bold 37px monospace';ctx.fillStyle='#b6fbe2';ctx.textAlign='center'
      ctx.fillText(s,128,77,243);map.needsUpdate=true
    }
  }
  if(kind==='button'){
    piece(shapes.tube,red,[0,.35,0],[.623,.293,.623])
    return (_,value)=>{pivot.position.y=value?-.13:0}
  }
  if(kind==='slider'){
    piece(shapes.case,brass,[0,.332,0],[.163,.319,.68])
    return (_,value)=>{pivot.position.x=.36*value}
  }
  if(kind==='screen')return
  pivot.position.y=-.123
  piece(shapes.tube,steel,[0,.237,0],[.107,.515,.107])
  piece(shapes.ball,red,[0,.486,0],[.287,.277,.287])
  return (_,v)=>{
    pivot.rotation.x=-(v.y??0)*.6
    pivot.rotation.z=-(typeof v==='number'?v:v.x??0)*.6
  }
}

// All points are in metres, including port offsets. A physics pose already contains
// the part rotation. Applying the assembly yaw twice would separate the axle and tyre.
export function machineView(parent,t,solids={}){
  const resources=new Set(),own=g=>{resources.add(g);return g}
  const root=new T.Group(),records=new Map(),errors=[],cache=new Map()
  const shapes={box:own(new T.BoxGeometry()),case:own(blockGeometry('smooth')),tube:own(new T.CylinderGeometry(.5,.5,1,24)),ball:own(new T.SphereGeometry(.5,20,12))}
  const body=own(new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.17}))
  const paint=own(new T.MeshStandardMaterial({color:blue,roughness:.56,metalness:.1}))
  const burnt=own(new T.MeshStandardMaterial({color:0x623a33,roughness:.86}))
  const add=(part,i)=>{
    const custom=part.kind==='custom',spec=custom&&t.kind==='solid'?{size:part.size,ports:{}}:partSpec(part)
    const key=custom?'solid:'+part.ref:part.kind
    if(!cache.has(key))cache.set(key,own(custom?solidGeo(compileSolid(solids,part.ref)):model(shapes,part,spec)))
    const node=new T.Group(),mesh=new T.Mesh(cache.get(key),custom?paint:body)
    mesh.castShadow=mesh.receiveShadow=true
    node.name=part.id;node.add(mesh);node.scale.set(...spec.size);root.add(node)
    const change=moving(node,part.kind,shapes,own)
    const q=new T.Quaternion().setFromEuler(new T.Euler(...(part.rot||zero).map(a=>rad*a)))
    records.set(part.id,{node,mesh,change,spec,part,i,q,normal:mesh.material})
  }
  for(const [i,p] of (t.parts||[]).entries())try{add(p,i)}catch(e){errors.push({part:p.id,text:e.message})}
  const ports=new Map()
  for(const [id,r] of records)for(const [pin,port] of Object.entries(r.spec.ports)){
    ports.set(id+'.'+pin,{r,port,point:new T.Vector3(),pin,id})
  }
  const links=(t.links||[]).map(({a,b})=>[ports.get(a),ports.get(b)])
    .filter(([a,b])=>a&&b&&!['shaft','mount'].includes(a.port.type))
  let leads
  if(links.length){
    const geometry=own(new T.BufferGeometry()),segments=12
    const points=new T.BufferAttribute(new Float32Array(links.length*segments*6),3)
    const colors=new T.BufferAttribute(new Float32Array(points.array.length),3)
    geometry.setAttribute('position',points);geometry.setAttribute('color',colors)
    for(const [j,[a]] of links.entries()){
      const c=new T.Color(portColor[a.port.type]||mint)
      for(let i=j*24;i<(j+1)*24;i++)colors.setXYZ(i,c.r,c.g,c.b)
    }
    const wires=new T.LineSegments(geometry,own(new T.LineBasicMaterial({vertexColors:true})))
    wires.frustumCulled=false;root.add(wires)
    const curve=new T.CubicBezierCurve3(),v=new T.Vector3(),last=new T.Vector3()
    leads=()=>{
      let i=0
      for(const [a,b] of links){
        if(!a.r.node.visible||!b.r.node.visible)continue
        curve.v0.copy(a.point);curve.v3.copy(b.point)
        const slack=.16*a.point.distanceTo(b.point)
        const route=(q,c)=>{
          c.set(...q.port.axis).applyQuaternion(q.r.node.quaternion).multiplyScalar(slack).add(q.point)
          c.y+=slack
        }
        route(a,curve.v1);route(b,curve.v2)
        last.copy(a.point)
        for(let k=1;k<=segments;k++){
          curve.getPoint(k/segments,v)
          points.setXYZ(i++,last.x,last.y,last.z);points.setXYZ(i++,v.x,v.y,v.z);last.copy(v)
        }
      }
      geometry.setDrawRange(0,i);points.needsUpdate=true
    }
  }
  function contact(){
    for(const a of ports.values())a.point.set(...a.port.at).applyQuaternion(a.r.node.quaternion).add(a.r.node.position)
    leads?.()
  }
  const turn=new T.Quaternion(),lift=new T.Vector3(),up=new T.Vector3(0,1,0)
  // Use the worker's measured time since the short. Pausing or replaying a
  // snapshot cannot keep generating smoke from a long-dead part.
  let haze
  function plume(r,age){
    if(!Number.isFinite(age)){if(r.cloud)r.cloud.visible=false;return}
    if(typeof document==='undefined')return
    if(!haze){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=64
      const c=canvas.getContext('2d'),fade=c.createRadialGradient(32,32,0,32,32,32)
      fade.addColorStop(0,'#777571');fade.addColorStop(1,'#a49c9000')
      c.fillStyle=fade;c.fillRect(0,0,64,64);haze=own(new T.CanvasTexture(canvas))
    }
    if(!r.cloud){
      r.cloud=new T.Group();root.add(r.cloud)
      for(let i=0;i<7;i++)r.cloud.add(new T.Sprite(own(new T.SpriteMaterial({map:haze,transparent:true,depthWrite:false}))))
    }
    r.cloud.visible=true;r.cloud.position.copy(r.node.position)
    r.cloud.children.forEach((p,i)=>{
      const a=(age-.1*i)/1.4
      p.visible=a>=0&&a<1
      if(!p.visible)return
      p.position.set(.042*a*Math.sin(7*a+i),.21*a,.032*a*Math.cos(i))
      p.scale.setScalar(.028+.12*a);p.material.opacity=.7*(1-a)
    })
  }
  function update(g={}){
    const done=g.done??t.done??t.parts?.length??records.size
    turn.setFromAxisAngle(up,-(g.yaw??t.yaw??0))
    lift.set(g.x??t.x??0,g.y??t.y??0,g.z??t.z??0)
    for(const [id,r] of records){
      const {node,mesh}=r,a=g.pose?.[id],signal=g.signals?.[id]||{}
      node.visible=r.i<done
      if(a){
        node.position.set(a.x,a.y,a.z)
        node.quaternion.set(a.qx,a.qy,a.qz,a.qw).normalize()
      }else{
        node.position.set(...(r.part.at||zero)).applyQuaternion(turn).add(lift)
        node.quaternion.multiplyQuaternions(turn,r.q)
      }
      mesh.material=g.damage?.[id]||signal.smoke?burnt:r.normal
      if(r.cloud||g.smoke?.[id]!=null)plume(r,g.smoke?.[id])
      r.change?.(g.display?.part===id?{frame:g.display.frame}:signal,g.controls?.[id]??0)
    }
    contact()
  }
  root.traverse(o=>{o.userData.thing=t.id})
  for(const [part,r] of records)r.node.traverse(o=>{o.userData.part=part})
  parent.add(root);update(t)
  function dispose(){
    root.removeFromParent()
    for(const g of resources)g.dispose()
    resources.clear()
  }
  return {root,records,ports,errors,update,contact,dispose}
}

// One offscreen context per page, reused by the desk texture and the optional eye crop.
// No screenshot or Three object enters the world's saved state.
let bench
function studio(){
  const {gl,render}=createPreview(),scene=new T.Scene()
  const camera=new T.OrthographicCamera(),key=new T.DirectionalLight(0xfff6dd,2.6)
  const fill=new T.DirectionalLight(0xc9eeff,1.45)
  scene.add(new T.HemisphereLight(0xf5fbff,0xf2d6b8,1.77),key,fill)
  gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap
  key.castShadow=true;key.shadow.mapSize.set(1024,1024)
  key.shadow.bias=-.00035;key.shadow.normalBias=.00012
  const shadow=new T.Mesh(new T.PlaneGeometry(),new T.ShadowMaterial({opacity:.16}))
  shadow.rotation.x=-pi/2;shadow.receiveShadow=true;scene.add(shadow)
  let machine,signature,section=false
  function load(v){
    const data=JSON.stringify([v.kind,v.ref,v.parts,v.links,v.solids])
    if(data!==signature){
      let parts=v.parts||[]
      if(v.kind==='solid'){
        const {size}=compileSolid(v.solids,v.ref).bounds
        parts=[{kind:'custom',id:v.ref,ref:v.ref,at:zero,size}]
      }
      machine?.dispose()
      machine=machineView(scene,{kind:v.kind,parts,links:v.links},v.solids)
      signature=data
    }
    section=v.mode==='section'
    machine.update({...v,yaw:v.heading||0})
    return machine
  }
  function paint(ctx,center,width,height,scale,yaw,pitch,bounds,aim){
    const [cx,cy]=center,dir=vector([Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)])
    const mid=aim||bounds.getCenter(new T.Vector3()),span=bounds.getSize(new T.Vector3()).length()
    const w=width/(2*scale),h=height/(2*scale)
    camera.position.copy(mid).addScaledVector(dir,3*span);camera.lookAt(mid)
    Object.assign(camera,{left:-w,right:w,top:h,bottom:-h,near:.01*span,far:7*span})
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const right=vector([1,0,0]).applyQuaternion(camera.quaternion)
    key.position.copy(mid).addScaledVector(dir,span).addScaledVector(right,-1.2*span)
    key.position.y+=1.25*span;key.target.position.copy(mid);key.target.updateMatrixWorld()
    fill.position.copy(mid).addScaledVector(dir,-span).addScaledVector(right,span)
    fill.position.y+=span;fill.target.position.copy(mid);fill.target.updateMatrixWorld()
    Object.assign(key.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.001*span,far:6*span})
    key.shadow.camera.updateProjectionMatrix()
    shadow.visible=pitch>.02
    shadow.position.copy(mid);shadow.position.y=bounds.min.y-.001*span;shadow.scale.setScalar(6*span)
    const factor=ctx.getTransform().a>1?1.5:1
    const rw=Math.round(width*factor),rh=Math.round(height*factor)
    if(gl.domElement.width!==rw||gl.domElement.height!==rh)gl.setSize(rw,rh,false)
    gl.clippingPlanes=section?[new T.Plane().setFromNormalAndCoplanarPoint(dir.clone().negate(),mid)]:[]
    render(scene,camera)
    ctx.drawImage(gl.domElement,cx-width/2,cy-height/2,width,height)
    return p=>{
      const q=p.clone().project(camera)
      return [cx+q.x*width/2,cy-q.y*height/2]
    }
  }
  return {load,paint}
}

const paper='#edf3f3',text='#183240',muted='#496572',teal='#006e70',danger='#b93424',white='#ffffff'
function label(ctx,x,y,s,size,color=text,bold=500,align='left',width=960){
  ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle'
  ctx.font=bold+' '+size+'px "Segoe UI", Arial, sans-serif'
  ctx.fillText(s,x,y,width)
}
function line(ctx,points,color,width=1){
  ctx.beginPath()
  for(const [x,y] of points)ctx.lineTo(x,y)
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
}
function mark(ctx,[x,y],color,r=5){
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*pi);ctx.fill()
}
function ruler(ctx,scale,x,y){
  const target=90/scale,base=10**Math.floor(Math.log10(target))
  const unit=base*(target/base>=5?5:target/base>=2?2:1),end=x+scale*unit
  line(ctx,[[x,y-5],[x,y+2],[end,y+2],[end,y-5]],muted,2)
  label(ctx,end+12,y,measure(unit),15,muted,600)
}
const number=x=>String(+x.toPrecision(4))
const measure=n=>n<1?number(n*1000)+' mm':number(n)+' m'
const sizeText=d=>xyz.map(k=>number(d[k]*(d.length()<2?1000:1))).join(' × ')+(d.length()<2?' mm':' m')
const whichPin=f=>f?.part+(f?.port?'.'+f.port:'')
const fact=(q,pin)=>{
  const value=q?.[pin]
  if(pin==='shaft'&&Number.isFinite(q?.radSec))return number(q.radSec)+' rad/s'
  if(!Number.isFinite(value))return ''
  return number(value)+(['plus','minus'].includes(pin)?' V':'')
}
function faultAt(v,id,pin){
  return v.faults?.find(f=>f.part===id&&(!pin||f.port===pin))
}
function leaders(ctx,items,cx,left,right,low,high,pins){
  // Assign one row per feature, preserving vertical order on each side.
  const sorted=items.sort((a,b)=>a.point[0]-b.point[0])
  const threshold=pick(items.filter(a=>a.point[0]<cx).length,Math.floor(items.length*.4),Math.ceil(items.length*.6))
  for(const side of [-1,1]){
    const rows=side<0?sorted.slice(0,threshold):sorted.slice(threshold)
    rows.sort((a,b)=>a.point[1]-b.point[1])
    const gap=Math.min(pins?82:52,(high-low)/Math.max(1,rows.length-1))
    rows.forEach(({point:[x,y],name,detail,active,bad},i)=>{
      const end=side<0?left:right,cy=(low+high)/2+gap*(i-(rows.length-1)/2)
      const tone=bad?danger:active?teal:muted,align=side<0?'right':'left'
      const bend=end-12*side,path=[[x,y],[bend,cy],[end,cy]]
      line(ctx,path,'#ffffffbf',4);line(ctx,path,tone,active||bad?2.2:1.35)
      mark(ctx,[x,y],white,active||bad?8:5)
      mark(ctx,[x,y],tone,active||bad?6:3.5)
      if(bad||active)mark(ctx,[x,y],white,2)
      label(ctx,end+side*7,cy-(detail?8:0),(bad?'! ':'')+name,pins?18:17,tone,700,align,pins?93:107)
      if(detail)label(ctx,end+side*7,cy+11,detail,15,tone,500,align,104)
    })
  }
}

function pinsPanel(ctx,v,r){
  const {part,spec}=r,id=part.id,q=v.signals?.[id]
  ctx.fillStyle='#fafcfb';ctx.fillRect(616,66,344,484)
  line(ctx,[[616,66],[616,550]],'#c7d4da')
  label(ctx,637,99,id,23,text,700,'left',150)
  label(ctx,940,99,part.kind,18,muted,500,'right',144)
  const keys=Object.keys(spec.ports)
  const power=Number.isFinite(q?.amps)?number(q.amps)+' A':''
  const extra=Number.isFinite(q?.radSec)?number(q.radSec)+' rad/s':Number.isFinite(spec.ratings?.channel)?'CH '+spec.ratings.channel:''
  const status=v.damage?.[id]||q?.smoke?'Damaged':q?.powered===undefined?'':q.powered?'Powered':'No power'
  label(ctx,637,128,[status,power,extra].filter(Boolean).join('    '),16,muted,600,'left',300)
  const gap=Math.min(62,390/keys.length)
  keys.forEach((pin,i)=>{
    const port=spec.ports[pin],path=id+'.'+pin,y=149+i*gap
    const error=faultAt(v,id,pin),active=path===v.focus
    const tone=error?danger:active?teal:text
    if(error||active){ctx.fillStyle=error?'#fde5de':'#d8f3eb';ctx.fillRect(617,y,343,gap)}
    line(ctx,[[637,y],[940,y]],'#d9e2e4')
    const links=(v.links||[]).filter(a=>a.a===path||a.b===path).map(a=>a.a===path?a.b:a.a)
    const arrow=port.dir==='in'?'←':port.dir==='out'?'→':'↔'
    label(ctx,637,y+gap*.31,(error?'! ':'')+pin,18,tone,700,'left',87)
    label(ctx,732,y+gap*.31,port.type,15,muted,500,'left',86)
    label(ctx,940,y+gap*.31,fact(q,pin),17,tone,700,'right',103)
    const dest=links.length?arrow+' '+links[0]+(links.length>1?'  +'+(links.length-1):''):'Unlinked'
    label(ctx,637,y+gap*.73,dest,15,muted,500,'left',292)
  })
}
function surfaces(machine,nominal=false){
  const box=new T.Box3()
  for(const {node} of machine.records.values())if(node.visible){
    if(nominal){
      node.updateMatrixWorld()
      box.union(new T.Box3(vector([-.5,-.5,-.5]),vector([.5,.5,.5])).applyMatrix4(node.matrixWorld))
    }else box.expandByObject(node)
  }
  if(box.isEmpty())throw Error(machine.errors[0]?.text||'No parts to inspect.')
  return box
}
function exploded(machine,bounds,yaw,pitch){
  const rows=[...machine.records.values()].filter(r=>r.node.visible)
  const frame=rows.find(r=>r.part.kind==='frame')
  const center=frame?.node.position.clone()||bounds.getCenter(new T.Vector3())
  const span=bounds.getSize(new T.Vector3()).length(),used=[]
  const right=vector([-Math.cos(yaw),0,-Math.sin(yaw)])
  const up=vector([-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),Math.cos(yaw)*Math.sin(pitch)])
  const width=vector(right.toArray().map(Math.abs)),height=vector(up.toArray().map(Math.abs))
  // Preserve the assembly's directions, then spread any occluded parts in the
  // camera plane. This also separates stacked and exactly coincident pieces.
  rows.sort((a,b)=>Math.max(...b.spec.size)-Math.max(...a.spec.size))
  for(const r of rows){
    const p=r.node.position
    if(r!==frame){
      const d=p.clone().sub(center)
      p.addScaledVector(d,.4)
      if(Math.abs(d.y)>.002*span)p.y+=Math.sign(d.y)*span*.13
      else if(d.lengthSq())p.addScaledVector(d.normalize(),span*.1)
    }
    const size=new T.Box3().setFromObject(r.node).getSize(new T.Vector3())
    const w=.5*size.dot(width)+.005*span,h=.5*size.dot(height)+.005*span
    const x=right.dot(p),y=up.dot(p)
    const clear=(i,j)=>used.every(q=>Math.abs(i-q.x)>=w+q.w||Math.abs(j-q.y)>=h+q.h)
    let dx=0,dy=0
    for(let k=1;k<=480&&!clear(x+dx,y+dy);k++){
      const d=span*.034*Math.ceil(k/16),a=(k%16)*pi/8
      dx=d*Math.cos(a);dy=d*Math.sin(a)
    }
    p.addScaledVector(right,dx).addScaledVector(up,dy)
    used.push({x:x+dx,y:y+dy,w,h})
  }
  machine.contact()
  const l=Math.min(...used.map(q=>q.x-q.w)),r=Math.max(...used.map(q=>q.x+q.w))
  const b=Math.min(...used.map(q=>q.y-q.h)),t=Math.max(...used.map(q=>q.y+q.h))
  const aim=center.clone().addScaledVector(right,(l+r)/2-center.dot(right)).addScaledVector(up,(b+t)/2-center.dot(up))
  return {aim,width:r-l,height:t-b}
}
function diagram(ctx,v,machine){
  let box=surfaces(machine)
  const extent=surfaces(machine,true).getSize(new T.Vector3()),mode=v.mode||'orbit',four=mode==='four'
  const fault=v.faults?.find(f=>whichPin(f)===v.focus)||v.faults?.[0]
  const focus=v.focus||(fault?.part?whichPin(fault):''),[id,pin]=focus.split('.')
  const target=machine.records.get(id)||[...machine.records.values()].find(r=>r.node.visible)
  const pins=mode==='pins'&&v.kind!=='solid'
  const spread=mode==='exploded'
  let scale
  if(four){
    scale=Math.min(410/Math.max(extent.x,extent.z),172/extent.y)
    line(ctx,[[480,66],[480,550]],'#bfced2')
    line(ctx,[[0,308],[960,308]],'#bfced2')
    for(const [i,name] of ['Front','Right','Back','Left'].entries()){
      const x=(i%2)*480,y=66+242*Math.floor(i/2)
      label(ctx,x+20,y+24,name,18,teal,700)
      const project=bench.paint(ctx,[x+240,y+136],470,206,scale,i*pi/2,0,box)
      const point=machine.ports.get(focus)?.point||machine.records.get(id)?.node.position
      if(point){
        const p=project(point)
        mark(ctx,p,white,7);mark(ctx,p,faultAt(v,id,pin)?danger:teal,4.5)
      }
    }
  }else{
    const side=['front','right','back','left'].indexOf(mode)
    const yaw=side<0?(v.yaw??39)*rad:side*pi/2,pitch=side<0?(v.pitch??(pins?35:26))*rad:0
    const layout=spread?exploded(machine,box,yaw,pitch):null
    if(spread)box=surfaces(machine)
    if(pins){
      if(!target||id&&!machine.records.get(id)?.node.visible)throw Error(fault?.text||'No visible part named '+id+'.')
      for(const r of machine.records.values())r.node.visible=r===target
      machine.contact();box=surfaces(machine)
      pinsPanel(ctx,v,target)
    }
    const size=box.getSize(new T.Vector3()),cx=pins?308:480
    const width=Math.abs(Math.cos(yaw))*size.x+Math.abs(Math.sin(yaw))*size.z
    const depth=Math.abs(Math.sin(yaw))*size.x+Math.abs(Math.cos(yaw))*size.z
    const height=depth*Math.abs(Math.sin(pitch))+size.y*Math.abs(Math.cos(pitch))
    scale=layout?Math.min(647/layout.width,393/layout.height):Math.min((pins?367:847)/width,(pins?318:393)/height)
    const project=bench.paint(ctx,[cx,307],cx*2,474,scale,yaw,pitch,box,layout?.aim)
    const marks=[]
    if(pins){
      for(const [path,a] of machine.ports)if(a.r===target){
        const bad=faultAt(v,a.id,a.pin)
        marks.push({point:project(a.point),name:a.pin,bad,active:path===focus})
      }
      label(ctx,20,94,'Pin locations',17,teal,700)
      label(ctx,20,523,sizeText(vector(target.spec.size)),16,muted,500)
    }else if(v.kind!=='solid'){
      for(const [key,r] of machine.records){
        const bad=faultAt(v,key),active=key===id
        if(!r.node.visible||!spread&&!active&&!bad)continue
        const end=machine.ports.get(bad?whichPin(bad):active?focus:'')
        const q=v.signals?.[key]
        marks.push({point:project(end?.point||r.node.position),name:end?key+'.'+end.pin:key,
          detail:v.damage?.[key]||q?.smoke?'Damaged':(end&&fact(q,end.pin))||r.part.kind,active,bad})
      }
      const count=[...machine.records.values()].filter(r=>r.node.visible).length
      label(ctx,20,93,count+' parts   ·   '+(v.links||[]).length+' links',16,muted,600)
    }
    const shown=marks.sort((a,b)=>Number(!!b.bad||b.active)-Number(!!a.bad||a.active)).slice(0,20)
    leaders(ctx,shown,cx,pins?107:126,pins?509:834,137,504,pins)
    if(marks.length>shown.length)label(ctx,940,93,'+'+(marks.length-shown.length)+' unlabelled',15,muted,600,'right')
  }
  ctx.fillStyle=white;ctx.fillRect(0,550,960,50)
  line(ctx,[[0,550],[960,550]],'#bdcbd0')
  ruler(ctx,scale,24,575)
  if(fault){
    const name=fault.part?whichPin(fault):'',message=fault.text||fault.code
    label(ctx,935,575,'!  '+(message.startsWith(name)?'':name+'   ')+message,18,danger,700,'right',728)
  }else{
    label(ctx,936,575,sizeText(extent),17,text,600,'right',425)
    if(pins)label(ctx,256,575,v.thing?'Device dimensions':'Assembly dimensions',16,muted,500)
  }
}

function profile(ctx,points){
  if(!points?.length)throw Error('No profile points.')
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
  const left=Math.min(...xs),right=Math.max(...xs),low=Math.min(...ys),high=Math.max(...ys)
  const scale=Math.min(415/(right-left||.00001),360/(high-low||.00001))
  const xy=([x,y])=>[269+(x-(left+right)*.5)*scale,304-(y-(low+high)*.5)*scale]
  const path=points.map(xy),margin=points.length>16?196:370
  const a=xy([left,high]),b=xy([right,low])
  line(ctx,[[a[0],b[1]],[a[0],a[1]], [b[0],a[1]],b,[a[0],b[1]]],'#90adb3')
  line(ctx,[...path,path[0]],teal,3)
  ctx.fillStyle='#35aa9738';ctx.fill()
  for(const [i,p] of path.entries()){
    mark(ctx,p,white,7);mark(ctx,p,i?teal:danger,4.5)
    if(path.length<=12)label(ctx,p[0],p[1]-15,i+1,14,text,700,'center')
  }
  label(ctx,25,92,'Closed profile',18,teal,700)
  label(ctx,27,515,measure(right-left)+' × '+measure(high-low),17,muted,600)
  ruler(ctx,scale,28,563)
  ctx.fillStyle=white;ctx.fillRect(536,66,424,534)
  label(ctx,560,101,'Points in metres',20,text,700)
  for(const [i,p] of points.entries()){
    const x=560+Math.floor(i/16)*197,y=145+(i%16)*27
    label(ctx,x,y,i+1,15,i?teal:danger,700)
    label(ctx,x+32,y,p.map(number).join(',  '),17,text,500,'left',margin-38)
  }
}
function reference(ctx,v){
  const rows=String(v.text||'').split(/\n| · /),lines=[]
  ctx.font='500 19px "Segoe UI", Arial, sans-serif'
  for(const row of rows){
    let line=''
    for(const word of row.split(/\s+/)){
      if(line&&ctx.measureText(line+' '+word).width>854){
        lines.push({s:line,first:true});line=''
      }
      line+=(line?' ':'')+word
    }
    lines.push({s:line,end:true})
  }
  const gap=Math.min(42,467/Math.min(20,lines.length))
  const count=Math.ceil(lines.length/20),page=pick(v.page||1,1,count)
  let start=true
  for(const [i,row] of lines.slice((page-1)*20,page*20).entries()){
    const y=105+gap*i
    if(start)mark(ctx,[37,y],teal,3.8)
    label(ctx,55,y,row.s,19,text,500,'left',873)
    start=row.end
  }
  if(count>1)label(ctx,928,576,'Page '+page+' / '+count,16,muted,600,'right')
}

function paintWork(ctx,v){
  ctx.save()
  try{
    ctx.fillStyle=paper;ctx.fillRect(0,0,960,600)
    ctx.fillStyle='#d0dddd'
    for(let y=84;y<550;y+=20)for(let x=10;x<960;x+=20)ctx.fillRect(x,y,1.35,1.35)
    ctx.fillStyle=text;ctx.fillRect(0,0,960,66)
    // An isometric corner is also an orientation mark on the tiny computer screen.
    const top=[36,15],a=[20,24],b=[36,33],c=[52,24],d=[36,51]
    line(ctx,[a,top,c,[52,42],d,[20,42],a,b,c],'#8be7d3',2.4)
    line(ctx,[b,d],'#8be7d3',2.4)
    label(ctx,71,32,v.name||'Workshop',25,white,650,'left',432)
    const mode=({four:'Four sides',orbit:'Orbit',exploded:'Exploded',section:'Centre section',pins:'Pins',list:'Reference',profile:'Profile',front:'Front',right:'Right',back:'Back',left:'Left'})[v.mode]||'Orbit'
    label(ctx,931,32,mode,21,'#95ead8',650,'right')
    const source=v.thing?'Live · '+v.thing:v.by||''
    label(ctx,775,33,source,17,'#d6e7eb',500,'right',252)
    if(v.mode==='list')reference(ctx,v)
    else if(v.mode==='profile')profile(ctx,v.profile)
    else{
      if(v.kind==='solid'?!v.solids?.[v.ref]:!v.parts?.length)throw Error(v.faults?.[0]?.text||'No geometry to inspect.')
      bench??=studio()
      const machine=bench.load(v)
      diagram(ctx,{...v,faults:[...(v.faults||[]),...machine.errors]},machine)
    }
  }catch(e){
    label(ctx,480,302,e.message,21,danger,600,'center',884)
    return {ok:false,text:e.message}
  }finally{ctx.restore()}
  return {ok:true}
}

// Keep a single completed frame, including labels. An unchanged display can be
// copied into either a larger texture or the eye crop without re-rendering WebGL.
let picture,lastKey,lastStatus
export function drawWork(ctx,view,w=960,h=600){
  const v=view||{},key=JSON.stringify(v)
  if(!picture){
    picture=document.createElement('canvas')
    picture.width=1440;picture.height=900
    picture.getContext('2d').scale(1.5,1.5)
  }
  if(lastKey!==key){
    lastStatus=paintWork(picture.getContext('2d'),v)
    lastKey=lastStatus.ok?key:null
  }
  ctx.drawImage(picture,0,0,w,h)
  return lastStatus
}
