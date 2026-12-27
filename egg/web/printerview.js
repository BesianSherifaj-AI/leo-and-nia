// Procedural enclosure. Rigid subassemblies are baked once, moving axes live
// in the same coordinate system as the cross-section of the part on the bed.
import {material as surfaceFinish} from './materials.js'
import * as T from './vendor/three.module.min.js'
import {loadModel,pieces} from './glb.js'
import {kit} from './things.js'
import {batch,outline,printGeometry,sliceMaterial,addSupports} from './printslice.js'
import {printerState,printerPiece} from './printer.js'
import {bindTypes} from './blockkit.js'
import {easedBox} from './masonry.js'
import {blockGeometry} from './blocks.js'
import {printForm} from './shapes3d.js'
import {colours} from './forms.js'

const pi=Math.PI,zAxis=[pi/2,0,0],xAxis=[0,0,pi/2]
const black=0x191f23,ink=0x29323b,slate=0x455258,steel=0xb4c2c5,ivory=0xe1dfd4,brass=0xcf8849
const v=(...p)=>new T.Vector3(...p)
export function createFabricator(holder,{texture,keep}){
  const box=new T.BoxGeometry(),round=blockGeometry('smooth'),rod=new T.CylinderGeometry(.5,.5,1,24)
  const ring=new T.TorusGeometry(.46,.04,6,36)
  const enamel=keep(surfaceFinish('enamel',{color:0xffffff,indoor:true}).clone());enamel.vertexColors=true
  const alloy=keep(surfaceFinish('brushedsteel',{color:0xffffff,indoor:true}).clone());alloy.vertexColors=true;alloy.metalness=.66
  // The unlit room fallback has no environment map. Include the long
  // reflections of the chamber strips on machined metal and smoked panes.
  // This vertex-colour batch has no UV tangents. Keep projected machining lines.
  alloy.anisotropy=0
  const brushed=alloy.onBeforeCompile.bind(alloy)
  alloy.customProgramCacheKey=()=> 'egg-printer-brush-1'
  alloy.onBeforeCompile=q=>{
    brushed(q)
    q.fragmentShader=q.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 r=reflect(-normalize(vViewPosition),normal);
      float strip=pow(max(0.,1.-abs(r.x+.32*r.y-.25)),21.);
      outgoingLight+=vec3(.58,.66,.72)*(.06+.34*strip+.09*r.y);
      #include <opaque_fragment>`)
  }
  const emit=keep(new T.MeshBasicMaterial({vertexColors:true}))
  const glass=keep(new T.MeshPhysicalMaterial({vertexColors:true,roughness:.075,transparent:true,opacity:.17,depthWrite:false,metalness:.17,clearcoat:.8}))
  const group=(parent,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g}
  glass.onBeforeCompile=q=>{
    q.fragmentShader=q.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 r=reflect(-normalize(vViewPosition),normal);
      float stripe=smoothstep(.93,1.,1.-abs(r.x-.36*r.y+.12));
      outgoingLight+=vec3(.7,.87,.95)*(.11+.23*stripe);
      diffuseColor.a=.08+.09*stripe+.12*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
      #include <opaque_fragment>`)
  }
  const frame=group(holder),bed=group(holder),gantry=group(holder,0,1.21),head=group(gantry),light=group(head)
  const spools=[]
  const fuse=(part,mat,draw)=>{
    const {add,bake}=batch()
    draw((t,c,x,y,z,w,h,d,r)=>add(t,c,[x,y,z],[w,h,d],r))
    const m=new T.Mesh(keep(bake()),mat)
    m.castShadow=m.receiveShadow=mat===enamel||mat===alloy;part.add(m);return m
  }
  fuse(frame,enamel,b=>{
    b(round,black,0,.055,0,.89,.09,.695)
    b(round,ink,0,.274,0,.953,.449,.755)
    b(round,slate,0,.494,0,1,.052,.805)
    b(round,black,0,.526,0,.979,.018,.78)
    b(round,ink,0,1.402,0,1,.096,.807)
    b(round,black,0,1.455,0,.949,.014,.764)
    b(round,ink,0,.934,-.37,.912,.87,.035)
    for(const side of [-1,1]){
      const x=side*.464
      b(round,ivory,side*.326,.262,.384,.269,.35,.032)
      b(box,ink,side*.326,.38,.405,.176,.023,.016)
      b(round,slate,side*.326,.376,.416,.144,.009,.024)
      for(let i=0;i<10;i++)b(box,ink,side*.326,.125+i*.013,.402,.167,.006,.006)
      for(const z of [-.362,.362]){
        b(round,ink,x,.941,z,.064,.846,.065)
        b(box,black,x,.941,z+.033,.015,.842,.003)
      }
      b(box,black,side*.399,.952,-.302,.05,.845,.062)
      for(const y of [.566,1.316])b(round,slate,side*.392,y,-.276,.078,.061,.117)
      b(round,slate,side*.419,1.326,0,.042,.046,.697)
      b(round,ink,side*.244,1.493,-.19,.23,.09,.19)
      b(round,slate,side*.244,1.591,-.24,.052,.255,.049)
      for(let i=0;i<5;i++)b(box,slate,side*.183,.795+i*.018,-.349,.245,.009,.016)
    }
    b(round,slate,0,.537,0,.826,.019,.658)
    b(round,black,0,.547,0,.785,.008,.618)
    for(let i=-11;i<=11;i++)b(box,ink,i*.031,.553,0,.021,.005,.573)
    for(let i=0;i<3;i++)b(round,slate,-.443,.66+i*.279,.397,.029,.086,.037)

    b(round,black,0,.281,.383,.36,.28,.042)
    b(round,slate,0,.144,.391,.355,.065,.025)
    b(round,ink,0,1.4,.408,.72,.067,.018)
    for(let i=-9;i<=9;i++)b(box,black,i*.016,1.404,.42,.008,.032,.006)
  })
  fuse(frame,alloy,b=>{
    for(const side of [-1,1]){
      b(rod,steel,side*.391,.954,-.262,.024,.81,.024)
      b(rod,steel,side*.404,1.302,0,.013,.68,.013,zAxis)
      b(rod,steel,side*.244,1.622,-.155,.046,.25,.046,zAxis)
      b(rod,slate,side*.244,1.622,-.265,.296,.012,.296,zAxis)
      for(const y of [.55,1.328,1.39]){
        b(rod,steel,side*.464,y,.398,.015,.011,.015,zAxis)
        b(rod,black,side*.464,y,.405,.007,.005,.007,zAxis)
      }
      b(rod,brass,side*.244,1.622,-.025,.06,.025,.06,zAxis)
      b(box,slate,side*.495,.953,0,.006,.812,.007)
      b(rod,steel,side*.135,.145,.42,.033,.022,.033,zAxis)
    }
  })
  fuse(frame,glass,b=>{
    for(const side of [-1,1])b(box,0x98c2cb,side*.472,.942,0,.009,.83,.673)
  })
  const door=group(frame,-.43,.947,.37)
  fuse(door,glass,b=>b(box,0xb4dad9,.43,0,0,.86,.826,.007))
  fuse(door,alloy,b=>{
    b(round,slate,.828,0,.023,.021,.156,.024)
    for(const y of [-.065,.065])b(box,steel,.828,y,.011,.018,.018,.024)
  })
  fuse(frame,emit,b=>{
    for(const side of [-1,1])b(box,0xffedd6,side*.429,.958,-.305,.008,.754,.008)
    b(box,0xd0fff3,0,1.353,.343,.706,.005,.02)
    b(box,0x89fcd3,0,.147,.409,.12,.005,.007)
  })
  for(const side of [-1,1]){
    const x=side*.244,color=side>0?0xb76337:0x447574
    const spool=group(holder,x,1.622,-.164),filament=group(spool)
    fuse(filament,enamel,b=>{
      b(rod,color,0,0,0,.267,.179,.267,zAxis)
      for(let i=0;i<15;i++)b(ring,color,0,0,-.084+i*.0116,.27,.27,.07)
    })
    fuse(spool,alloy,b=>{
      for(const z of [-.097,.1]){
        b(ring,ink,0,0,z,.3,.3,.18)
        b(ring,steel,0,0,z+.006,.294,.294,.043)
        b(rod,ink,0,0,z,.078,.018,.078,zAxis)
        for(let i=0;i<6;i++){
          const a=i*pi/3
          b(round,slate,.085*Math.sin(a),.085*Math.cos(a),z,.02,.111,.013,[0,0,-a])
        }
      }
    })
    spools.push({spool,filament})
    const path=new T.CatmullRomCurve3([v(x,1.628,-.17),v(x+side*.17,1.64,-.19),v(x+side*.175,1.495,-.197),v(side*.372,1.436,-.202)])
    const tube=new T.Mesh(keep(new T.TubeGeometry(path,16,.0045,7)),keep(new T.MeshStandardMaterial({color})))
    holder.add(tube)
  }
  fuse(bed,alloy,b=>{
    b(round,ink,0,-.037,0,.761,.047,.674)
    b(round,brass,0,-.012,0,.753,.009,.67)
    b(round,slate,0,-.004,0,.75,.008,.664)
    for(const side of [-1,1]){
      b(rod,steel,side*.39,-.032,-.262,.059,.095,.059)
      b(round,black,side*.381,-.036,-.26,.055,.045,.075)
      for(const z of [-.295,.295])b(rod,steel,side*.346,.001,z,.016,.003,.016)
    }
  })
  fuse(gantry,alloy,b=>{
    for(const side of [-1,1]){
      b(rod,steel,0,.095+side*.019,0,.013,.825,.013,xAxis)
      b(round,slate,side*.398,.093,0,.056,.081,.088)
      b(box,black,0,.102,-.023,.826,.017,.009)
    }
  })
  fuse(head,enamel,b=>{
    b(round,ink,0,.091,.014,.108,.097,.09)
    b(round,ivory,0,.092,.061,.098,.085,.033)
    b(rod,steel,0,.093,.079,.075,.009,.075,zAxis)
    for(const side of [-1,1]){
      b(rod,steel,side*.04,.123,.079,.006,.005,.006,zAxis)
      b(rod,steel,side*.04,.059,.079,.006,.005,.006,zAxis)
    }
    b(rod,black,0,.093,.081,.068,.013,.068,zAxis)
    for(let i=-2;i<=2;i++)b(box,slate,0,.093+i*.01,.089,.055-Math.abs(i)*.005,.004,.005)
    b(round,brass,0,.032,0,.035,.023,.035)
    b(new T.CylinderGeometry(.013,.002,.02,12),brass,0,.011,0,1,1,1)
  })
  fuse(light,emit,b=>b(rod,0xffdd93,0,.02,0,.03,.006,.03))
  const hose=keep(new T.CylinderGeometry(.0037,.0037,1,8))
  const harness=keep(new T.InstancedMesh(hose,alloy,14)),link=new T.Object3D()
  harness.frustumCulled=false;gantry.add(harness)
  const up=v(0,1,0),from=v(),to=v(),dir=v()
  hose.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:hose.attributes.position.count},()=>[.46,.34,.23]).flat(),3))
  let previousX
  function cable(x){
    if(x===previousX)return
    previousX=x
    from.set(x,.135,-.013)
    for(let i=0;i<harness.count;i++){
      const t=(i+1)/harness.count,m=link
      to.set(x+(.394-x)*t,.135+.049*Math.sin(t*pi),-.013-.038*Math.sin(t*pi))
      m.position.copy(from).lerp(to,.5);m.scale.y=dir.subVectors(to,from).length()+.001
      m.quaternion.setFromUnitVectors(up,dir.normalize());from.copy(to)
      m.updateMatrix();harness.setMatrixAt(i,m.matrix)
    }
    harness.instanceMatrix.needsUpdate=true
  }
  const shade=texture(128,128,g=>{
    const f=g.createRadialGradient(64,64,0,64,64,64)
    f.addColorStop(0,'#000000ba');f.addColorStop(.6,'#00000080');f.addColorStop(1,'#00000000')
    g.fillStyle=f;g.fillRect(0,0,128,128)
  })
  const shadow=new T.Mesh(keep(new T.PlaneGeometry(.72,.64)),keep(new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false})))
  shadow.rotation.x=-pi/2;shadow.position.y=.001;bed.add(shadow)
  const panel=texture(512,320)
  const display=new T.Mesh(keep(new T.PlaneGeometry(.306,.191)),keep(new T.MeshBasicMaterial({map:panel,toneMapped:false})))
  display.position.set(0,.293,.407);frame.add(display)
  let shown='',active=null,mesh,cut,layer=-1,cross,height=0,tools={}
  const mat=keep(sliceMaterial())
  const capMat=keep(new T.MeshStandardMaterial({color:0xe3bba0,roughness:.56,emissive:0xf27936,emissiveIntensity:.35,side:T.DoubleSide}))
  let lid
  function closeCut(g){
    if(lid){lid.removeFromParent();lid.geometry.dispose();lid=null}
    if(g){lid=new T.Mesh(g,capMat);bed.add(lid)}
  }
  const done=loadModel('/models/parts.glb',keep).then(({nodes})=>{
    tools=Object.fromEntries(kit.map(k=>[k,pieces(nodes[k==='mask'?'skull_free_mask':k])]))
    active=null
  }).catch(e=>console.warn(e.message))
  function update(s){
    const state=s.fabrication||printerState(s),job=state.legacy||state.tray||state.queue[0]
    const tray=!!state.tray,progress=job?.progress||0
    const key=[job?.id,tray,job?.paused,Math.floor(progress*100),Math.ceil(job?.remaining),state.spools].join()
    if(shown!==key){
      shown=key
      const g=panel.image.getContext('2d'),mint='#8cf0d0'
      g.fillStyle='#0c191f';g.fillRect(0,0,512,320);g.font='600 25px Segoe UI'
      g.fillStyle=mint;g.fillText(tray?'COLLECT  /  '+job.count:job?.paused?'PAUSED':job?'PRINTING':'READY',30,48)
      g.fillStyle='#e8f3f2';g.font='600 46px Segoe UI';g.fillText(job?.name||'Fabricator',28,114,450)
      g.fillStyle='#244046';g.fillRect(30,144,450,12);g.fillStyle=mint;g.fillRect(30,144,450*progress,12)
      g.font='500 30px Segoe UI';g.fillText(tray?'Tray ready':job?Math.floor(progress*100)+'%    '+Math.ceil(job.remaining)+' s left':'Awaiting a design',30,209)
      g.font='600 24px Segoe UI';g.fillStyle='#b2c5ca';g.fillText('A    '+state.spools[0]+'        B    '+state.spools[1]+'        /  '+state.capacity,30,280)
      panel.needsUpdate=true
    }
    for(const [i,{spool,filament}] of spools.entries()){
      const f=state.spools[i]/state.capacity
      spool.rotation.z=(1-f)*32;filament.scale.x=filament.scale.y=Math.sqrt(.085+.915*f);filament.visible=!!f
    }
    const identity=tray&&job?.layers?'tray'+job.id:job?.id
    if(active!==identity||job&&!mesh){
      active=identity;layer=-1;closeCut(null)
      if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh=null}
      const piece=job&&(s.printPiece||printerPiece(s))
      if(piece){
        bindTypes(s)
        const geo=printGeometry(piece,tools,Math.min(piece.span,.59),!tray)
        mesh=new T.Mesh(geo,mat);mesh.receiveShadow=true;bed.add(mesh)
        geo.computeBoundingBox();height=geo.boundingBox.max.y
      }
    }
    door.rotation.y=tray?-1.69:0
    bed.position.set(0,.63,tray?.22:0)
    head.position.x=.329;gantry.position.z=-.27;light.visible=false
    shadow.visible=!!mesh
    if(!mesh||tray)cable(head.position.x)
    if(!mesh)return
    if(tray){if(lid)closeCut(null);mat.userData.plane.value=10;return}
    const count=job.layers||Math.ceil(height/.006)+1,index=Math.floor(progress*count)
    if(layer!==index){
      layer=index;cut=Math.min(height,(index+.92)*height/count)
      mat.userData.plane.value=cut;cross=outline(mesh.geometry,cut)
      closeCut(cross.cap())
    }
    const point=cross(progress*count-index)
    bed.position.y=1.207-cut;head.position.x=point.x;gantry.position.z=point.z
    cable(point.x)
    light.visible=!job.paused&&!point.travel
    mat.userData.heat.value=job.paused?.06:1
    capMat.emissiveIntensity=job.paused?.03:.35
  }
  keep({dispose(){closeCut(null);mesh?.geometry.dispose()}})
  return {update,done,frame,head,bed,gantry}
}

// Four guarded rotors, a battery cassette and a reel feeding the three tools.
export function droneBody(frame,keep){
  const body=batch(),rotor=batch(),lamps=batch(),blades=[]
  const box=easedBox(1,1,1,.065),drum=new T.CylinderGeometry(.5,.5,1,24)
  body.add(box,ink,[0,0,0],[.53,.19,.57])
  body.add(box,ivory,[0,.092,0],[.55,.075,.59])
  body.add(box,black,[0,-.109,0],[.39,.073,.52])
  body.add(box,slate,[0,.152,0],[.31,.062,.43])
  const cap=new T.CylinderGeometry(.5,.5,1,8)
  for(const s of [-1,1]){
    for(const d of [-1,1]){
      body.add(cap,steel,[s*.233,.133,d*.242],[.024,.009,.024])
      body.add(cap,black,[s*.233,.138,d*.242],[.011,.004,.011])
      body.add(box,slate,[s*.237,-.087,d*.219],[.048,.145,.051],[0,0,s*.18])
      body.add(box,black,[s*.249,-.154,d*.219],[.073,.039,.084])
    }
    for(let i=-3;i<=3;i++)body.add(box,slate,[i*.043,-.028,.286*s],[.024,.055,.013])
    for(let j=0;j<6;j++)body.add(drum,brass,[s*(.245+.014*j),-.024,0],[.214,.004,.214],zAxis)
  }
  for(let i=0;i<11;i++)body.add(box,ink,[0,.185,-.16+.032*i],[.26,.012,.012])
  for(const d of [-1,1]){
    body.add(drum,0xac7345,[.278*d,-.024,0],[.205,.102,.205],zAxis)
    for(let i=-1;i<=1;i+=2)body.add(drum,slate,[(.278+.056*i)*d,-.024,0],[.236,.012,.236],zAxis)
    body.add(drum,0xb6ada0,[.345*d,-.024,0],[.075,.02,.075],zAxis)
    for(const side of [-1,1])lamps.add(box,side>0?0x73ffdd:0xff9951,[d*.184,.041,side*.294],[.115,.022,.019])
  }
  for(let j=-1;j<=1;j++){
    body.add(drum,steel,[j*.145,-.169,0],[.1,.075,.1])
    body.add(drum,brass,[j*.145,-.21,0],[.067,.032,.067])
  }
  for(let j=0;j<3;j++){
    const a=j*pi*2/3
    rotor.add(box,black,[.107*Math.sin(a),0,.107*Math.cos(a)],[.042,.009,.21],[.08,a,.14,'YXZ'])
  }
  const bladeGeo=keep(rotor.bake()),mat=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.39,metalness:.45}))
  const hood=new T.CylinderGeometry(.246,.246,.065,40,1,true),rim=new T.TorusGeometry(.245,.008,6,40)
  for(let i=0;i<4;i++){
    const a=pi/4+i*pi/2,x=.68*Math.sin(a),z=.68*Math.cos(a)
    body.add(box,ink,[x*.63,.025,z*.63],[.073,.057,.52],[0,a,0])
    body.add(hood,slate,[x,.097,z])
    for(const y of [.064,.13])body.add(rim,steel,[x,y,z],[1,1,1],[pi/2,0,0])
    for(let j=0;j<3;j++){
      const r=j*2*pi/3
      body.add(box,ink,[x+.12*Math.sin(r),.057,z+.12*Math.cos(r)],[.017,.018,.246],[0,r,0])
    }
    body.add(drum,black,[x,.065,z],[.099,.12,.099])
    body.add(drum,brass,[x,.123,z],[.076,.019,.076])
    body.add(cap,steel,[x,.14,z],[.049,.02,.049])
    for(let j=0;j<8;j++){
      const u=j*pi/4
      body.add(box,ink,[x+.245*Math.sin(u),.097,z+.245*Math.cos(u)],[.024,.074,.021],[0,u,0])
    }
    const wheel=new T.Mesh(bladeGeo,mat)
    wheel.position.set(x,.106,z);frame.add(wheel);blades.push(wheel)
  }
  const hull=new T.Mesh(keep(body.bake()),mat);hull.castShadow=hull.receiveShadow=true
  frame.add(hull,new T.Mesh(keep(lamps.bake()),keep(new T.MeshBasicMaterial({vertexColors:true}))))
  return blades
}

// Each head is responsible for one upcoming print. As the front item joins
// the grid, the next one takes its place already part way through the cut.
export function createFlyingHeads(site,keep){
  const spans=8,leads=keep(new T.InstancedMesh(keep(new T.CylinderGeometry(.007,.007,1,7)),
    keep(new T.MeshStandardMaterial({color:0x2e6261,metalness:.32,roughness:.46})),3*spans))
  const axis=v(0,1,0),anchor=v(),tip=v(),delta=v(),last=v(),joint=new T.Object3D()
  site.add(leads);leads.frustumCulled=false
  const tool=batch(),cylinder=new T.CylinderGeometry(.5,.5,1,16)
  tool.add(new T.CylinderGeometry(.035,.008,.087,12),0xe1a652)
  tool.add(cylinder,0x242b30,[0,.069,0],[.102,.068,.102])
  tool.add(cylinder,0xbbc4ba,[0,.116,0],[.084,.028,.084])
  for(let j=0;j<3;j++)tool.add(cylinder,0xcd8445,[0,.051+.016*j,0],[.108,.007,.108])
  tool.add(cylinder,0x394650,[0,.15,0],[.038,.04,.038])
  const cap=keep(tool.bake())
  const layer=keep(new T.MeshStandardMaterial({color:0xbf957a,emissive:0xd28248,emissiveIntensity:.24,side:T.DoubleSide}))
  const alloy=keep(new T.MeshStandardMaterial({vertexColors:true,metalness:.54,roughness:.26}))
  const heads=[0,1,2].map(()=>{
    const nozzle=new T.Mesh(cap,alloy)
    site.add(nozzle);nozzle.visible=false
    return {nozzle,material:keep(sliceMaterial())}
  })
  function close(h,g){
    if(h.lid){h.lid.geometry.dispose();h.lid.removeFromParent();h.lid=null}
    if(g){h.lid=new T.Mesh(g,layer);h.mesh.add(h.lid)}
  }
  const clear=h=>{if(h.mesh){close(h,null);h.mesh.removeFromParent();h.mesh.geometry.dispose();h.mesh=null}}
  keep({dispose:()=>heads.forEach(clear)})
  function makePart(h,c,f,s){
    const {add,bake}=batch()
    if(c){
      const [x,y,z,id,d=0]=c
      const g=blockGeometry(id,'near',true)
      add(g,0xffffff,[0,0,0],[.5,.5,.5],d>3?[d===4?pi/2:-pi/2,0,0]:[0,-d*pi/2,0])
      h.pos=v((x+.5)*.5,(y+.5)*.5,(z+.5)*.5)
    }else{
      const assets=s.work?.solids||s.work?.shelf
      if(f.shape==='custom'&&!assets?.[f.ref])return
      const rot=[f.tilt||0,-(f.turn||0),f.roll||0].map(x=>x*pi/180)
      if(s.printer?.layers)addSupports(add,assets?.[f.ref]?.data?.model,[f.w,f.h,f.d])
      add(printForm(f,assets),assets?.[f.ref]?.data?.model?0xffffff:colours[f.color],[0,0,0],[f.w,f.h,f.d],[...rot,'YXZ'])
      h.pos=v(f.x,f.y,f.z)
    }
    const geo=bake();geo.computeBoundingBox()
    h.mesh=new T.Mesh(geo,h.material);site.add(h.mesh)
  }
  return (s,drone)=>{
    const q=s.printer
    if(!q&&!leads.visible)return false
    let live=0
    for(const [i,h] of heads.entries()){
      const row=q?.next?.[i],c=row?.c,f=row?.f
      h.nozzle.visible=false
      if(h.mesh)h.mesh.visible=false
      if(!(c?.[3]||f))continue
      const id=c?c.slice(3).join():JSON.stringify(f)
      if(h.id!==id||!h.mesh){clear(h);h.id=id;makePart(h,c,f,s)}
      if(!h.mesh)continue
      if(c)h.pos.set((c[0]+.5)*.5,(c[1]+.5)*.5,(c[2]+.5)*.5)
      h.mesh.position.copy(h.pos);h.mesh.visible=true
      const t=(q.next.length-1-i+q.progress)/q.next.length,geo=h.mesh.geometry
      const {min,max}=geo.boundingBox,cut=min.y+(max.y-min.y)*(.005+.99*t)
      h.material.userData.plane.value=cut
      if(h.cut!==cut||h.source!==geo){h.source=geo;h.cut=cut;h.cross=outline(geo,cut);close(h,h.cross.cap())}
      const at=h.cross(t*2%1)
      h.nozzle.position.copy(h.pos).add(v(at.x,cut+.045,at.z));h.nozzle.visible=true
      const a=h.nozzle.position
      anchor.set(drone.x+(i-1)*.145,drone.y-.22,drone.z)
      last.copy(anchor)
      const sag=Math.min(.16,Math.hypot(a.x-anchor.x,a.z-anchor.z)*.24)
      for(let j=1;j<=spans;j++){
        const t=j/spans
        tip.set(a.x,a.y+.17,a.z).lerp(anchor,1-t);tip.y-=4*t*(1-t)*sag
        delta.subVectors(tip,last)
        joint.position.lerpVectors(last,tip,.5);joint.scale.y=delta.length()+.001
        joint.quaternion.setFromUnitVectors(axis,delta.normalize());joint.updateMatrix()
        leads.setMatrixAt(live++,joint.matrix);last.copy(tip)
      }
    }
    leads.count=live;leads.instanceMatrix.needsUpdate=!!live;leads.visible=!!live
    return live>0
  }
}
