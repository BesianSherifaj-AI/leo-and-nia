import * as T from './vendor/three.module.min.js'
import {material} from './materials.js'
import {solids} from './places.js'
import {fitting} from './garmentState.js'

// The fitting mirror draws just the resident standing at it. A camera through
// the back of the cabinet avoids a second render of the entire landscape.
export function createCabinet(scene,gl,low=false){
  const group=new T.Group(),door=new T.Group()
  group.name='wardrobe';group.position.set(solids.wardrobe.x,0,solids.wardrobe.z);group.rotation.y=Math.PI/2
  scene.add(group);group.add(door)
  const oak=material('oak'),dark=material('walnut'),brass=material('brass'),linen=material('linen',{color:'#687774'})
  const box=new T.BoxGeometry(),sets=new Map()
  function block(m,x,y,z,w,h,d,parent=group){
    if(!sets.has(parent))sets.set(parent,new Map())
    const all=sets.get(parent)
    if(!all.has(m))all.set(m,[])
    all.get(m).push(new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z))
  }
  block(dark,0,1.09,0,1.27,1.99,.54)
  block(oak,0,2.096,0,1.302,.04,.575)
  block(dark,0,.097,0,1.24,.095,.5)
  for(const x of [-.564,.564])for(const z of [-.19,.19])block(brass,x,.06,z,.045,.12,.045)
  for(const x of [-.38,.38])block(oak,x,1.268,.276,.476,1.59,.033)
  for(const s of [-1,1]){
    block(dark,s*.315,1.26,.319,.034,1.64,.04)
    for(let i=0;i<9;i++)block(oak,s*(.357+i*.0315),1.263,.306,.019,1.584,.027)
    for(const y of [.207,.383]){
      block(oak,s*.31,y,.294,.603,.155,.036)
      block(brass,s*.31,y,.325,.176,.014,.022)
    }
    block(brass,s*.378,1.12,.349,.018,.284,.024)
  }
  for(const y of [.47,2.054])block(brass,0,y,.317,.612,.014,.034)
  // A hinged side leaf and a folding return screen enclose the changing spot.
  for(const side of [-1,1])block(dark,side*.605,1.052,.87,.042,2.012,1.16,door)
  block(dark,0,1.052,1.428,.052,2.012,.027,door)
  block(dark,0,2.064,.87,1.25,.038,1.23,door)
  for(const x of [-.301,.301]){
    block(oak,x,1.052,1.46,.594,2.012,.042,door)
    block(linen,x,1.129,1.49,.492,1.698,.026,door)
    block(brass,x,1.998,1.501,.502,.01,.021,door)
    const sign=Math.sign(x)
    for(const y of [.24,1.04,1.87])block(brass,sign*.591,y,1.486,.029,.083,.019,door)
    for(const y of [.89,1.11])block(brass,sign*.037,y,1.517,.02,.018,.071,door)
    block(brass,sign*.037,1,1.55,.016,.237,.015,door)
  }
  for(const [parent,items] of sets)for(const [mat,ms] of items){
    const o=new T.InstancedMesh(box,mat,ms.length)
    ms.forEach((m,i)=>o.setMatrixAt(i,m))
    o.castShadow=o.receiveShadow=true;parent.add(o)
  }
  door.visible=false
  const surface=new T.MeshStandardMaterial({color:0x9aafaf,roughness:.12,metalness:.82})
  const panel=new T.Mesh(new T.PlaneGeometry(.61,1.57),surface)
  panel.position.set(0,1.266,.312);group.add(panel)
  const target=new T.WebGLRenderTarget(low?112:224,low?288:576,{colorSpace:T.SRGBColorSpace})
  const image=new T.MeshBasicMaterial({map:target.texture,toneMapped:false})
  target.texture.repeat.x=-1;target.texture.offset.x=1
  const room=new T.Scene(),camera=new T.PerspectiveCamera(56,.389,.08,6)
  camera.position.set(fitting.x-2.18,.88,fitting.z);camera.lookAt(fitting.x,.88,fitting.z)
  // A small continuation of the floor grounds the shoes in the fitting view.
  const floor=new T.Mesh(box,material('floor'))
  floor.position.set(fitting.x+1,-.031,fitting.z);floor.scale.set(6,.06,4)
  const baseboard=new T.Mesh(box,oak)
  baseboard.position.set(fitting.x+2.7,.04,fitting.z);baseboard.scale.set(.05,.08,4)
  room.add(floor,baseboard)
  const sun=new T.DirectionalLight(0xffefd9,2)
  sun.position.set(-3,5,2)
  room.background=new T.Color(0xbeb9a9);room.add(new T.HemisphereLight(0xfff7eb,0x97826d,1.7),sun)
  let last=-1,lastRoot
  function update(s){
    door.visible=false
    const n=Object.keys(s.people).find(k=>{
      const p=s.people[k]
      return !p.away&&Math.hypot(p.x-fitting.x,p.z-fitting.z)<.43
    })
    if(n)door.visible=s.cast?.[n]?.look?.changingUntil>s.time
    const root=n&&!door.visible&&scene.children.find(o=>o.visible&&o.userData.name===n&&o.isGroup&&o.layers.test(camera.layers))
    panel.material=root?image:surface
    if(!root||root===lastRoot&&Math.abs(s.time-last)<(low?.25:.1))return
    last=s.time;lastRoot=root
    const prev=gl.getRenderTarget(),shadow=gl.shadowMap.autoUpdate
    // Render without changing parentage, pose, layers or the stream camera.
    room.children.push(root)
    try{
      gl.shadowMap.autoUpdate=false;gl.setRenderTarget(target)
      gl.render(room,camera)
    }finally{room.children.pop();gl.setRenderTarget(prev);gl.shadowMap.autoUpdate=shadow}
  }
  return {update,dispose(){
    group.removeFromParent();group.traverse(m=>{if(m.isInstancedMesh)m.dispose()})
    panel.geometry.dispose();box.dispose();surface.dispose();image.dispose();target.dispose()
  }}
}
