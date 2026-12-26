// The floor plane and every contact are fixed. One bay per cutaway handle.
import * as T from './vendor/three.module.min.js'
import {material} from './materials.js'
import {surfaces} from './places.js'
import {blanket,emptyFrame} from './house-details.js'
import {createFittings} from './joinery.js'

const tau=Math.PI*2,step=tau/24,crest=1.34,climates=new WeakMap()
const sin=Math.sin,cos=Math.cos
// Negative parameters are metres down the straight wall, positive ones are roof angles.
export function shellPoint(a,t,d=0,x=0){
  const u=Math.max(0,t),r=(7+d)*cos(u)
  return [r*sin(a)+x*cos(a),2.3+(5.45+d)*sin(u)+Math.min(0,t),r*cos(a)-x*sin(a)]
}

// Independent strip normals give sharp joinery edges. UVs are in metres on the glazing.
function strips(){
  const pos=[],uv=[],idx=[]
  function grid(n,m,point){
    const offset=pos.length/3
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const [x,y,z,u=i/n,v=j/m]=point(i/n,j/m)
      pos.push(x,y,z);uv.push(u,v)
      if(i&&j){const k=offset+j*(n+1)+i;idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1)}
    }
  }
  function sweep(n,profile,place){
    profile.forEach(([x,y],i)=>{
      const [a,b]=profile[(i+1)%profile.length]
      grid(1,n,(u,v)=>place(v,u?a:x,u?b:y))
    })
  }
  function finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx);g.computeVertexNormals()
    return g
  }
  return {grid,sweep,finish}
}
function section(w,d,b=.003){
  const x=w/2,y=d/2
  return [[-x+b,y],[x-b,y],[x,y-b],[x,-y+b],[x-b,-y],[-x+b,-y],[-x,-y+b],[-x,y-b]]
}

function bay(entrance,blank){
  const wood=strips(),metal=strips(),pane=strips(),plaster=strips()
  const bottom=entrance?.166:0
  // The splice plate closes the gap between each upright and the bent lamination.
  function rib(batch,w,d,depth,start,end,n){
    batch.sweep(n,section(w,d), (v,x,z)=>shellPoint(0,start+(end-start)*v,depth+z,x))
  }
  function rail(batch,t,w,d,depth=0){
    batch.sweep(6,section(w,d).reverse(),(v,x,y)=>shellPoint(v*step,t+x/(t>0||t===0&&x>0?5.9:1),depth+y))
  }
  if(!entrance){
    rib(wood,.133,.222,-.04,-2.3,0,1)
    rib(metal,.143,.23,-.04,-2.3,-2.145,1)
    rib(metal,.142,.23,-.04,-.084,.014,2)
    // Paired countersunk fasteners through the base shoe and the spring joint.
    for(const y of [.05,.117,2.255,2.349])for(const face of [-1,1]){
      metal.grid(8,2,(u,v)=>{
        const r=v===1?.001:.014
        return [r*cos(u*tau),y+face*r*sin(u*tau),6.96+face*(.115+.005*v)]
      })
    }
    rail(metal,0,.105,.132,-.01)
    rail(wood,-2.215,.16,.138,-.025)
    rail(metal,-2.12,.027,.15,-.025)
    if(blank){
      for(const d of [-.083,.024])plaster.grid(8,1,(u,v)=>shellPoint(step*(d<0?1-u:u),-2.23+v*2.23,d))
      rail(wood,-.06,.112,.177,-.045)
    }else pane.grid(6,1,(u,v)=>[...shellPoint(u*step,-2.19+v*2.19,.017),u*step*7,v*2.19])
  }
  rib(wood,.133,.222,-.04,bottom,crest,30)
  rib(metal,.07,.018,.075,bottom,crest,28)
  for(const t of [.305,.586,.864,1.12,crest])rail(metal,t,t===crest?.098:.037,.061,.009)
  if(entrance)rail(metal,.166,.095,.14,0)
  pane.grid(5,26,(u,v)=>{
    const t=bottom+v*(crest-bottom)
    return [...shellPoint(u*step,t,.017),u*step*7,2.19+t*6.1]
  })
  return [wood.finish(),metal.finish(),pane.finish(),blank?plaster.finish():null]
}

function glass(keep,weather,snowCover){
  const mat=keep(new T.MeshStandardMaterial({color:0x9ac4ca,metalness:.08,roughness:.23,
    side:T.DoubleSide,transparent:true,depthWrite:false,opacity:.115}))
  mat.forceSinglePass=true
  weather.glass(mat)
  const wet=mat.onBeforeCompile
  mat.onBeforeCompile=function(shader,renderer){
    wet.call(this,shader,renderer)
    shader.uniforms.snowCover=snowCover
    shader.fragmentShader='uniform float snowCover;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      // Avoid a second sun from the analytic highlight and the sky probe.
      // The glazing retains the reflected view and the normal of every drop.
      float peak=max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
      outgoingLight/=1.+max(0.,peak-1.1)*.64;
      float frost=snowCover*smoothstep(4.9,7.6,worldWet.y);
      outgoingLight=mix(outgoingLight,vec3(.75,.81,.9)*(.2+outgoingLight.r),frost*.66);
      diffuseColor.a=mix(diffuseColor.a,.9,frost);
      #include <opaque_fragment>`)
  }
  return mat
}

function oakFloor(keep,climate){
  const m=keep(material('oak',{color:0xba925d,scale:1.83}).clone())
  m.roughness=.435
  const base=m.onBeforeCompile
  m.customProgramCacheKey=()=> 'oak-floor-2'
  m.onBeforeCompile=function(s,r){
    base.call(this,s,r)
    s.uniforms.floorNight=climate.night
    s.fragmentShader='uniform float floorNight;\n'+s.fragmentShader.replace('vec3 surfaceSlope=vec3(0.);',`
      vec2 boards=vSurfacePos.xy;
      float row=floor(boards.y/.188);
      boards.x+=fract(row*.417)*3.;
      float id=fract(sin(row*13.3+floor(boards.x/2.32)*5.6)*4827.3);
      vec2 pitch=vec2(2.32,.188);
      vec2 seam=abs(fract(boards/pitch+.5)-.5)*pitch;
      vec2 px=max(vec2(.0001),fwidth(vSurfacePos.xy));
      vec2 edge=vec2(1.)-clamp((vec2(.00145)-seam)/px+.5,0.,1.)*min(vec2(1.),.0035/px);
      float gap=mix(.31,1.,min(edge.x,edge.y));
      diffuseColor.rgb*=mix(1.,gap,1.-smoothstep(8.,17.,length(vViewPosition)))*(.85+.27*id);
      diffuseColor.rgb*=1.-.34*smoothstep(6.3,7.,length(vSurfacePos.xy));
      // A dark evening floor keeps the eye on the people. Darken the perimeter
      // and leave the natural colour of the daylight material undisturbed.
      float rim=smoothstep(2.9,6.88,length(vSurfacePos.xy));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.86,.88,.84)*(.97-.3*rim),floorNight);
      vec3 surfaceSlope=vec3(0.);
    `).replace('readSurface(p.xy,','readSurface(p.xy+vec2(id,.3*id),')
  }
  return m
}

export function curtainMesh(side=1){
  const cloth=strips()
  // Ring positions determine the first row. Each pleat relaxes progressively
  // towards an uneven weighted hem. Extra rows make the turned edges visible.
  cloth.grid(72,29,(u,v)=>{
    const fall=1-v,wave=u*tau*6,hem=Math.max(0,1-29*Math.min(v,1-v))
    const sway=fall*(.18*sin(u*tau)+.35*cos(wave*.5))+.16*fall*fall
    const phase=wave+sway
    const x=(u-.5)*(.61+.35*fall**1.44)+side*.108*fall
    const z=(.046+.041*fall)*cos(phase)+.014*sin(2*phase)-.04*fall-.01*hem
    return [x,.042+2.115*v+.019*cos(phase)*fall**3,z,u,v]
  })
  return cloth.finish()
}

// Draw like finishes together while leaving the individual cutaway controls
// intact. Glass stays separate so the renderer can order transparent panes.
export function shellBatches(parent,keep,spans){
  const sets=new Map()
  let previous=-1
  function add(handle,geometry,finish,casts=true){
    let set=sets.get(geometry)
    if(!set){
      const m=keep(new T.InstancedMesh(keep(geometry),finish,24))
      m.castShadow=casts;m.receiveShadow=true
      m.boundingSphere=new T.Sphere(new T.Vector3(0,3,0),8.2)
      parent.add(m)
      set={m,handles:[]};sets.set(geometry,set)
    }
    handle.updateMatrix()
    set.handles.push(handle)
  }
  function sync(){
    let mask=0
    for(let i=0;i<spans.length;i++)if(spans[i].g.visible)mask|=1<<i
    if(previous===mask)return
    previous=mask
    for(const {m,handles} of sets.values()){
      let n=0
      for(const h of handles)if(h.visible)m.setMatrixAt(n++,h.matrix)
      m.count=n
      if(n)m.instanceMatrix.needsUpdate=true
    }
  }
  return {add,sync}
}

export function windowGlass(scene){return climates.get(scene).pane}
export function updateHouse(scene,time,snow,gallery,open=0,dark=0){
  const c=climates.get(scene)
  if(!c)return
  for(const [i,g] of c.prints.entries())g.visible=!gallery?.some(a=>a.slot%2===i)
  c.shell.sync()
  c.seconds.value=time;c.snowCover.value=snow;c.draft.value=open;c.night.value=dark
  c.paper.emissiveIntensity=1-.47*dark
}
export function buildHouse({scene,make,boardAt,weather}){
  const {group,mesh,box,cyl,torus,bake,keep,pipe}=make
  const climate={seconds:{value:0},snowCover:{value:0},draft:{value:0},night:{value:0}}
  const prints=[]
  const floor=mesh(scene,new T.CircleGeometry(6.885,144),oakFloor(keep,climate),0,0,0,false)
  floor.rotation.x=-Math.PI/2
  const podium=cyl(scene,material('limestone'),0,-.085,0,7.32,7.28,.156,144)
  podium.castShadow=false
  const rim=mesh(podium,new T.RingGeometry(6.875,7.32,144),material('limestone'),0,.084,0,false)
  rim.rotation.x=-Math.PI/2
  const glassMat=glass(keep,weather,climate.snowCover),oak=keep(material('oak',{color:0xb48354,scale:1.68}).clone())
  climates.set(scene,{...climate,prints,pane:glassMat})
  // Turn the grain along the arch instead of across each upright.
  const shader=oak.onBeforeCompile
  oak.customProgramCacheKey=()=> 'glulam-1'
  oak.onBeforeCompile=function(s,r){
    shader.call(this,s,r)
    s.fragmentShader=s.fragmentShader.replace('readSurface(p.xy,dx.xy,dy.xy','readSurface(p.yx,dx.yx,dy.yx')
      .replace('readSurface(p.zy,dx.zy,dy.zy','readSurface(p.yz,dx.yz,dy.yz')
  }
  const bronze=keep(new T.MeshStandardMaterial({color:0x514335,roughness:.34,metalness:.76}))
  const wall=material('plaster',{color:0xe4d8c1}),cloth=keep(material('linen',{color:0xe3dbc5,scale:.49}).clone())
  cloth.side=T.DoubleSide;cloth.roughness=.88
  const weave=cloth.onBeforeCompile
  cloth.customProgramCacheKey=()=> 'curtain-1'
  cloth.onBeforeCompile=function(s,r){
    weave.call(this,s,r);s.uniforms.seconds=climate.seconds;s.uniforms.draft=climate.draft
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      float seam=1.-smoothstep(.014,.018,min(vLinen.y,1.-vLinen.y));
      seam=max(seam,1.-smoothstep(.009,.015,min(vLinen.x,1.-vLinen.x)));
      vec3 transmitted=diffuseColor.rgb*(reflectedLight.indirectDiffuse+.16*reflectedLight.directDiffuse);
      outgoingLight=(outgoingLight*.86+.52*transmitted)*(1.-.19*seam);
      #include <opaque_fragment>`)
    s.fragmentShader='varying vec2 vLinen;\n'+s.fragmentShader
    s.vertexShader='uniform float seconds,draft;varying vec2 vLinen;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vLinen=uv;
      transformed.z+=.052*draft*pow(1.-uv.y,2.)*sin(seconds*1.65+position.y*2.5+position.x*3.+modelMatrix[3].x);
    `)
  }
  const curtains=[curtainMesh(-1),curtainMesh(1)],spans=[],normal=bay(false,false),door=bay(true,false),gallery=bay(false,true)
  const shell=shellBatches(scene,keep,spans)
  climates.get(scene).shell=shell
  for(let i=0;i<24;i++){
    const a=(i-12)*step,angle=a+step*.5,g=group(scene)
    g.rotation.y=a
    const entry=Math.abs(angle)<step,back=Math.abs(angle)>2.31
    const [joist,cap,panel,plaster]=entry?door:back?gallery:normal
    shell.add(g,joist,oak);shell.add(g,cap,bronze,false)
    const sheet=mesh(g,panel,glassMat,0,0,0,false)
    sheet.receiveShadow=false
    if(plaster)shell.add(g,plaster,wall)
    const local=group(g,...shellPoint(step*.5,-2.3,-.22))
    local.rotation.y=step*.5
    // Faces the room. The strip of floor between gallery and board stays walkable.
    if([1,5,8].includes(Math.floor(Math.abs(angle)/step))){
      const side=Math.sign(angle),x=-side*.354
      mesh(local,curtains[+(side>0)],cloth,x,0,-.037)
      const hardware=group(local,x,0,-.037)
      for(let j=0;j<=6;j++){
        const ring=mesh(hardware,new T.TorusGeometry(.037,.005,5,16),0x98734b,(j/6-.5)*.61,2.193,.046,false)
        ring.rotation.y=Math.PI/2
      }
      for(const k of [-1,1])box(hardware,0x534235,k*.391,2.206,.09,.031,.031,.16)
      bake(hardware,false)
      const rod=cyl(local,bronze,x,2.208,.009,.012,.012,.865,12);rod.rotation.z=Math.PI/2
    }
    if(back||i===6||i===17){
      const trim=group(local)
      box(trim,0xe4d9c4,.42,.29,.106,.19,.105,.014)
      for(const x of [.37,.47]){
        const socket=cyl(trim,0x9d907c,x,.29,.095,.033,.033,.006,14);socket.rotation.x=Math.PI/2
        for(const d of [-.01,.01])box(trim,0x382b22,x+d,.29,.09,.005,.007,.004)
      }
      if(i===6)pipe(trim,0x413932,.006,[[.37,.29,.09],[.35,.04,.04],[-.12,.012,-.08],[-.65,.025,-.38]],14)
      bake(trim,false)
    }
    if(i===0||i===23)bookcase(local,make,i)
    if(i===2||i===21)prints.push(emptyFrame(local,make))
    spans.push({g,angle})
  }
  shell.sync()
  const skylight=group(scene)
  mesh(skylight,new T.CylinderGeometry(1.63,1.65,.17,72,1,true),bronze,0,7.62,0)
  // A through opening, with a separate cap and two concentric flashings.
  for(const y of [7.56,7.691])torus(skylight,oak,0,y,0,1.6,.045).rotation.x=Math.PI/2
  const lens=mesh(skylight,new T.CircleGeometry(1.626,72),glassMat,0,7.676,0,false)
  lens.rotation.x=-Math.PI/2
  const {bench,table,plants}=createFittings({scene,make})
  blanket(bench,keep,surfaces.bench)
  const {fixtures,tray,sheet,white,paint:board}=boardAt(make,scene)
  // Keep the drawing owner's canvas, stylus mapping and material switches.
  // The work light on the sheet must not inherit a shadow from the roof.
  sheet.receiveShadow=false
  const paper=sheet.material
  climates.get(scene).paper=paper
  paper.roughness=1;paper.metalness=0;paper.envMapIntensity=0
  paper.color.setRGB(.046,.046,.043)
  paper.emissive.setRGB(.72,.708,.666)
  return {floor,podium,spans,fixtures,tray,bench,table,plants,skylight,white,board}
}

function bookcase(parent,{group,box,cyl,oval,bake,mesh},seed){
  const g=group(parent,0,0,.015),wood=0x95673e
  let v=1461+seed
  const random=()=>((v=v*16807%2147483647)/2147483647)
  const cloth=[0xd6bc93,0x914837,0x50635c,0x5c4335,0xb49462,0xdbd1b9,0x42484e]
  for(const y of [.76,1.13,1.5,1.87,2.22])box(g,wood,0,y,0,1.56,.036,.25)
  for(const x of [-.761,.761])box(g,wood,x,1.49,0,.036,1.5,.25)
  for(let j=0;j<4;j++){
    let x=-.73
    while(x<.64){
      const h=.16+.135*random(),w=.028+random()*.052,y=.78+.37*j
      if(random()<.12){x+=.119;continue}
      const color=cloth[Math.floor(random()*cloth.length)]
      box(g,color,x+w*.5,y+h/2,0,w,h,.174+random()*.035)
      if(random()<.57)box(g,0xd0ac72,x+w*.5,y+.055,-.105,w*.8,.01,.005)
      x+=w+.003
    }
  }
  // A pair of stoneware cups in the open space between the pots.
  for(const x of [-.14,.071]){
    cyl(g,0xc6b597,x,2.292,-.044,.052,.042,.108,22)
    cyl(g,0x725c43,x,2.346,-.044,.044,.044,.001,20)
    mesh(g,new T.TorusGeometry(.027,.006,6,16),0xc6b597,x+.052,2.293,-.044,false)
  }
  for(const x of [-.56,.39]){
    cyl(g,0xad603d,x,2.343,0,.112,.071,.21,14)
    cyl(g,0x734b35,x,2.45,0,.11,.11,.014,14)
    for(let j=0;j<13;j++){
      const a=j*2.39,r=random()*.105
      const leaf=oval(g,j%2?0x667441:0x47592b,x+r*cos(a),2.47+random()*.116,r*sin(a),.02,.098,.014)
      leaf.rotation.set(.94*sin(a),0,-cos(a))
    }
  }
  bake(g)
}
