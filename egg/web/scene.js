import {fitSpeechBubble,placeSpeechBubble} from './speech-frame.js'
import {supportUnder} from './item-placement.js'
import {eyePoint} from './motion/eyes.js'
import {stepAim,stepBodyVisible,stepCamera,stepObstacleCache,stepReach,useStepCamera} from './step-camera.js'
import {solidAt} from './grid.js'
import {copyShot,easeFollow} from './camera.js'
import {createPhones} from './phoneview.js'
import {createClothView} from './cloth-view.js'
import {drawingError,validLook} from './recovery.js'
import {printShown} from './contact-prints.js'
/* The Egg. All scenery, character meshes and materials are procedural.
   Metres, Y up, zero yaw looks down -Z. The display never advances the simulation. */
import {createWeather} from './weather.js';
import {material,setMaterialQuality,loadMaterials,disposeMaterials} from './materials.js';
import {viewerBuffer} from './render29/pixel-controller.js';
import {createMaterialWall} from './materialwall.js';
import {createPicture} from './picture.js';
import {buildInSteps,viewport} from './picture-tasks.js'
import {roomReflection} from './light.js';
import {disposeLamps} from './lamps.js'
import {formAt,frameOf} from './forms.js';
import {clothingPreview} from './cutaway.js';
import {createBodies,lifelike,palmOffset,easePalm} from './bodies.js';
import {jointCurl} from './limits.js';
import {createCabinet} from './garmentCabinet.js';
import {fitting} from './garmentState.js'
import {gazeAngles} from './express.js';
import {captureField,verticalField} from './sight.js';
import {readEyeTile} from './eye-read.js';
import {eyeSize,eyeLayout,eyeInfo,paintEyeFrame,zoomFov} from './eyeframe.js'
import {buildHouse} from './conservatory.js';
import {finishProps} from './house-details.js';
import {buildDecor} from './decor.js'
import {createStageView} from './stageview.js';
import {createArena} from './arenaView.js';
import {boardAt} from './outside.js';
import {fitNib} from './boardview.js';
import {boardSpots,land,landmarks,treeMask} from './places.js';
import {looks} from './cast.js';
import {createAnimalBodies} from './animalbody.js'
import {h as half,width as reach} from './item-spec.js';
import * as blockSurfaces from './materials.js';
import {useBlockMaterials} from './blockfinish.js';
import * as T from './vendor/three.module.min.js';
// Blocks share the real surfaces of the room.
useBlockMaterials(blockSurfaces);

const PI=Math.PI, TAU=2*PI, Y=new T.Vector3(0,1,0), Z=new T.Vector3(0,0,1);
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=T.MathUtils.clamp;
const xyz=p=>vec(p.x,p.y,p.z);
const RAD=PI/180;

// Prefer the requested view on ties. Test only the operator's shot, once per click.
export function clearShot({target,points,distance,fov,aspect,azimuth,elevation},blocked){
  const cam=new T.PerspectiveCamera(fov,aspect,.04,480),projected=vec();
  let best=null,most=0;
  for(const pitch of [elevation,elevation+(elevation<.8?.28:-.28)]){
    const r=distance*Math.cos(pitch);
    for(const step of [0,1,-1,2,-2,3,-3,4]){
      const yaw=azimuth+step*PI/4;
      cam.position.set(r*Math.sin(yaw),distance*Math.sin(pitch),r*Math.cos(yaw)).add(target);
      cam.position.y=Math.max(.12,cam.position.y);cam.lookAt(target);cam.updateMatrixWorld();
      const count=points.filter(p=>{
        projected.copy(p).project(cam);
        return Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1&&Math.abs(projected.z)<=1&&!blocked(cam,p);
      }).length;
      if(count>most){most=count;best={azimuth:yaw,elevation:pitch,pos:cam.position.clone()}}
      if(count===points.length)return best;
    }
  }
  return best;
}

export function landmarkShotPoints(target,quarry){
  if(quarry)return [[0,.57,-.5],[-1.25,.48,-.55],[1.25,.5,-.55],[0,.67,-.95],[0,.38,.25]]
    .map(([x,y,z])=>vec(target.x+x,y,target.z+z));
  return [target.clone(),...[[1.3,0],[-1.3,0],[0,1.3],[0,-1.3]].map(([x,z])=>target.clone().add(vec(x,-.48,z)))];
}

// Ignore glass, shadows and cutouts without a CPU-readable alpha image.
function solidInShot(m){return m?.visible&&!m.transparent&&(!m.alphaTest||m.map?.isDataTexture)}
function opaqueHit({object,face,uv}){
  const m=Array.isArray(object.material)?object.material[face.materialIndex]:object.material;
  if(!solidInShot(m))return false;
  if(!m.alphaTest)return true;
  if(!uv)return false;
  const map=m.map,{data,width,height}=map.image,p=map.transformUv(uv.clone());
  const i=Math.min(width-1,Math.floor(p.x*width)),j=Math.min(height-1,Math.floor(p.y*height));
  return data[(j*width+i)*4+3]>=m.alphaTest*255;
}
export function shotOcclusion(obstacles,goals=new Set(),visible=()=>true){
  const ray=new T.Raycaster(),direction=vec(),hits=[];
  return (cam,p)=>{
    direction.subVectors(p,cam.position);
    ray.far=direction.length()-.015;ray.set(cam.position,direction.normalize());
    hits.length=0;ray.intersectObjects(obstacles,false,hits);
    const first=hits.find(h=>visible(cam,h.object)&&opaqueHit(h));
    return !!first&&!goals.has(first.object);
  };
}

// Match the outer tile of sight.eyeSheet. The centre detail shares its
// origin, axis and clip planes and is contained by this wider projection.
export function aimSceneEye(cam,scope,tags,zoom,at){
  if(!tags?.optic)cam.fov=zoomFov(cam.fov,tags?.zoom??zoom??1)
  if(at&&!scope)cam.lookAt(at)
  if(scope||!tags?.view||tags.view==='moment'||tags.view==='telescope')return
  const {optic,view}=tags
  if(view==='around')cam.rotation.set(0,cam.rotation.y,0,'YXZ')
  if(optic){
    cam.position.copy(optic)
    cam.rotation.set(optic.pitch,-optic.yaw,0,'YXZ')
    cam.near=optic.near||cam.near
  }
  cam.fov=verticalField(zoomFov(Math.min(view==='around'?90:110,optic?.field||110),tags.zoom??zoom??1),cam.aspect)
}

// bodies.view uses only the >4 and >8 thresholds. A small cast cannot
// cross either, and after nine hits no other sphere can change the level.
export function sceneCrowdCounter(exact=false){
  const frustum=new T.Frustum(),bounds=new T.Sphere(),vp=new T.Matrix4()
  return (cam,entries)=>{
    if(!exact&&entries.length<=4)return entries.length
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    let count=0
    for(const [,{root}] of entries){
      if(!root.visible)continue
      bounds.radius=root.scale.y;bounds.center.copy(root.position);bounds.center.y+=bounds.radius*.85
      if(!frustum.intersectsSphere(bounds))continue
      count++
      if(!exact&&count>8)break
    }
    return count
  }
}

// Retain the beauty pass's render items, including its temporary visibility and
// per-group material choices. Standalone queries can supply an ordinary scene.
const ownerOf = object => {
  for(let node=object;node;node=node.parent)if(node.userData.name)return node.userData.name
  return null
}
const covers = m => m?.visible&&m.colorWrite&&m.opacity>0&&
  !(m.transmission>0)&&(!m.transparent||m.opacity>=.999)&&(m.blending===T.NormalBlending||m.blending===T.NoBlending)
const imagePixels=new WeakMap()
function textureChannel(texture,uv,channel,cost){
  if(!texture||!uv)return 1
  const image=texture.image
  if(!image?.width||!image.height)return null
  const {width,height}=image
  let pixels=image.data,channels=pixels?.length/(width*height)
  if(!pixels){
    let saved=imagePixels.get(texture)
    if(!saved||saved.version!==texture.version||saved.image!==image){
      if(cost)cost.alphaMisses++
      try{
        const canvas=document.createElement('canvas')
        if(cost)cost.alphaCanvases++
        canvas.width=width;canvas.height=height
        const reader=canvas.getContext('2d',{willReadFrequently:true})
        reader.drawImage(image,0,0,width,height)
        saved={version:texture.version,image,pixels:reader.getImageData(0,0,width,height).data}
      }catch{saved={version:texture.version,image,pixels:null}}
      imagePixels.set(texture,saved)
    }
    pixels=saved.pixels;channels=4
  }
  if(!pixels)return null
  if(channel===3&&channels!==4)return 1
  if(channel>=channels)return 0
  const at=texture.transformUv(uv.clone())
  const x=at.x*width-.5,y=at.y*height-.5
  const wrap=(i,n,mode)=>{
    if(mode===T.RepeatWrapping)return T.MathUtils.euclideanModulo(i,n)
    return Math.max(0,Math.min(n-1,i))
  }
  const divisor=pixels instanceof Uint8Array||pixels instanceof Uint8ClampedArray?255:
    pixels instanceof Uint16Array&&texture.type!==T.HalfFloatType?65535:1
  const read=(u,v)=>{
    const value=pixels[(wrap(v,height,texture.wrapT)*width+wrap(u,width,texture.wrapS))*channels+channel]
    return texture.type===T.HalfFloatType?T.DataUtils.fromHalfFloat(value):value/divisor
  }
  if(texture.magFilter===T.NearestFilter)return read(Math.round(x),Math.round(y))
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy
  return (read(ix,iy)*(1-fx)+read(ix+1,iy)*fx)*(1-fy)+(read(ix,iy+1)*(1-fx)+read(ix+1,iy+1)*fx)*fy
}
function coversAt(material,hit,cost){
  if(!covers(material))return false
  if(!material.alphaTest&&!material.transparent&&!material.alphaHash)return true
  const uv=texture=>texture?.channel===1?hit.uv1:hit.uv
  const map=textureChannel(material.map,uv(material.map),3,cost)
  const alpha=textureChannel(material.alphaMap,uv(material.alphaMap),1,cost)
  if(map===null||alpha===null)return false
  const opacity=material.opacity*map*alpha
  return opacity>=material.alphaTest&&(!(material.transparent||material.alphaHash)||opacity>=.999)
}
export function sceneOcclusion(scene,cam,ray,aim,items,cost,labelWork){
  const hits=[],matrix=cam.matrixWorld.elements
  let candidates
  return (name,{nx,ny,depth})=>{
    if(!candidates){
      candidates=new Map()
      if(cost)cost.candidateMaps++
      const add=(mesh,material)=>{
        if(cost)cost.candidateVisits++
        if(!mesh.isMesh||!mesh.layers.test(cam.layers)||mesh.userData.sky||!covers(material))return
        let entry=candidates.get(mesh)
        if(!entry){
          let sphere
          if(mesh.isInstancedMesh){
            const original=mesh.boundingSphere
            try{mesh.boundingSphere=null;mesh.computeBoundingSphere();sphere=mesh.boundingSphere}
            finally{mesh.boundingSphere=original}
          }
          if(cost)cost.meshCandidates++
          candidates.set(mesh,entry={owner:ownerOf(mesh),sphere,materials:new Set()})
        }
        entry.materials.add(material)
      }
      if(items)for(const {object,material} of items)add(object,material)
      else scene.traverseVisible(mesh=>{
        for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])add(mesh,material)
      })
    }
    aim(nx,ny)
    const d=ray.ray.direction,forward=-(d.x*matrix[8]+d.y*matrix[9]+d.z*matrix[10])
    if(forward<=0)return false
    const {near,far}=ray
    ray.near=cam.near/forward;ray.far=depth/forward-.001
    try{
      for(const [mesh,{owner,sphere,materials}] of candidates){
        if(owner===name)continue
        hits.length=0
        if(cost)cost.raycasts++
        if(labelWork)labelWork.raycasts++
        if(sphere){
          const original=mesh.boundingSphere
          try{mesh.boundingSphere=sphere;mesh.raycast(ray,hits)}
          finally{mesh.boundingSphere=original}
        }else mesh.raycast(ray,hits)
        if(hits.some(hit=>{
          const material=Array.isArray(mesh.material)?mesh.material[hit.face?.materialIndex]:mesh.material
          return materials.has(material)&&coversAt(material,hit,cost)
        }))return true
      }
      return false
    }finally{ray.near=near;ray.far=far}
  }
}

export function renderedObserverPicture({items,cam,people,bodies,eye,viewport,current,cost,labelWork}){
  const heads=new Map()
  const roots=new Map()
  if(cost)cost.pictures++
  for(const [name,avatar] of Object.entries(people)){
    const root=bodies?bodies.drawnRoot(name,avatar.root):avatar.root
    if(root)roots.set(root,{name,avatar})
  }
  for(const {object,material} of items){
    if(heads.size===roots.size)break
    if(cost)cost.headItemVisits++
    if(!object.isMesh||!object.layers.test(cam.layers)||!material?.visible||!material.colorWrite||material.opacity<=0)continue
    for(let node=object;node;node=node.parent){
      const row=roots.get(node)
      if(!row)continue
      const {name,avatar}=row
      if(!heads.has(name)){
        const m=avatar.head.matrixWorld.elements
        heads.set(name,bodies?.headPose(name)||{x:m[12],y:m[13]+.17*avatar.size,z:m[14],size:.25*avatar.size})
      }
      break
    }
  }
  const ray=new T.Raycaster(),aim=new T.Vector2()
  return {eye,viewport,current,view:cam.matrixWorldInverse.elements.slice(),projection:cam.projectionMatrix.elements.slice(),
    head:name=>heads.get(name)||null,blocked:sceneOcclusion(null,cam,ray,(x,y)=>ray.setFromCamera(aim.set(x,y),cam),items,cost,labelWork)}
}

export function bodyPlan({eyes,people,studioBodies,quality,assetHeaders}){
  return {factory:eyes?null:people,headers:!eyes&&studioBodies?assetHeaders:null,
    quality:eyes||quality==='low'?'low':'high'}
}
export function bodiesDressed(s,people,bodies){
  return !bodies||!lifelike(s)||Object.keys(people).every(n=>s.people[n]?.away||bodies.ready(n))
}
export function createScene(...args){
  const build=buildScene(...args)
  for(;;){const part=build.next();if(part.done)return part.value}
}
export const createSceneAsync=(...args)=>buildInSteps(buildScene(...args))
function* buildScene(canvas,onPick,practiceOnly=false,makeProbe=null,options={}) {
  const picture=createPicture({canvas,quality:options.quality,eyes:options.eyes,auto:options.autoQuality!==false,preserve:options.preserve,fps:options.fps});
  const {gl,light,post}=picture,weather=createWeather(light.dark,light.room,light.roomReady);
  const surfaces=q=>setMaterialQuality(options.eyes?'low':q,gl,m=>roomReflection(m,light.roomMix)).catch(e=>console.warn(e.message));
  surfaces(options.quality||'high');
  if(options.people||options.eyes)loadMaterials().catch(e=>console.warn('Surfaces:',e.message))
  post.setCurve(options.curve);
  yield
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,1,.04,480);
  const animals=practiceOnly?null:createAnimalBodies(scene,T)
  // These are the only children so far. Wildlife rewrites its instance
  // matrices for every camera. Three otherwise retains the first sphere.
  for(const batch of scene.children)if(batch.isInstancedMesh)batch.frustumCulled=false
  const stageView=createStageView(scene,options.eyes);
  const arena=createArena(scene);
  yield
  scene.matrixAutoUpdate=false;
  // Three normally visits even the hidden cutaway, practice room and
  // retired stand-ins. A forced update still walks every branch for tools.
  const updateWorld=scene.updateMatrixWorld;
  scene.updateMatrixWorld=function(force){
    if(force||this.matrixWorldNeedsUpdate)updateWorld.call(this,force);
    else for(const o of this.children)if(o.visible&&!o.userData.skipPose)o.updateMatrixWorld();
    if(this===scene)updateContacts();
  };
  const overhead=new T.OrthographicCamera(-6,6,6,-6,.05,80);
  const eye=new T.PerspectiveCamera(70,512/360,.025,320);
  const resources=new Set(), mats=new Map();
  const keep=r=>{resources.add(r);return r};
  const release=r=>{resources.delete(r);r.dispose()};
  const group=(parent,x=0,y=0,z=0)=>{
    const g=new T.Group(); g.position.set(x,y,z); parent.add(g); return g;
  };
  function mat(c) {
    if (c?.isMaterial) return c;
    if(!mats.has(c)) mats.set(c,keep(new T.MeshStandardMaterial({color:c,roughness:.79})));
    return mats.get(c);
  }
  function mesh(parent,geom,c,x=0,y=0,z=0,shadow=true) {
    const m=new T.Mesh(keep(geom),mat(c)); m.position.set(x,y,z);
    m.castShadow=shadow; m.receiveShadow=true; parent.add(m); return m;
  }
  const sphere=keep(new T.SphereGeometry(1,18,13)), cube=keep(new T.BoxGeometry());
  const box=(g,c,x,y,z,w,h,d)=>{
    const m=mesh(g,cube,c,x,y,z);m.scale.set(w,h,d);return m;
  };
  const oval=(g,c,x,y,z,rx,ry=rx,rz=rx)=>{
    const m=mesh(g,sphere,c,x,y,z);m.scale.set(rx,ry,rz);return m;
  };
  const cyl=(g,c,x,y,z,rt,rb,h,n=24)=>mesh(g,new T.CylinderGeometry(rt,rb,h,n),c,x,y,z);
  const torus=(g,c,x,y,z,r,t)=>mesh(g,new T.TorusGeometry(r,t,8,64),c,x,y,z);
  function pipe(g,c,r,pts,n=16) {
    const curve=new T.CatmullRomCurve3(pts.map(p=>vec(...p)));
    return mesh(g,new T.TubeGeometry(curve,n,r,7,false),c);
  }
  // Bake rigid pieces in local coordinates. Vertex colours allow a whole outfit
  // or row of timber slats to be drawn in one call.
  const clay=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.78}));
  function bake(g,cast=true) {
    g.updateWorldMatrix(true,true);
    const inverse=g.matrixWorld.clone().invert(),v=vec(),parts=[];
    let vertices=0,indices=0;
    g.traverse(m=>{
      if(!m.isMesh || m.material.map || m.material.vertexColors || m.material.transparent || m.material.userData.surface!==undefined) return;
      const {attributes:a,index}=m.geometry;
      if(!a.normal)return;
      vertices+=a.position.count;indices+=index?.count??a.position.count;
      parts.push(m);
    });
    const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3);
    const colours=new Float32Array(vertices*3),triangles=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
    let base=0,k=0;
    for(const m of parts){
      const matrix=inverse.clone().multiply(m.matrixWorld);
      const normal=new T.Matrix3().getNormalMatrix(matrix);
      const {attributes:a,index}=m.geometry, {r,g:green,b}=m.material.color;
      for(let i=0;i<a.position.count;i++){
        const j=(base+i)*3;
        v.fromBufferAttribute(a.position,i).applyMatrix4(matrix).toArray(positions,j);
        v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal).toArray(normals,j);
        colours[j]=r;colours[j+1]=green;colours[j+2]=b;
      }
      for(let i=0,n=index?.count??a.position.count;i<n;i++)
        triangles[k++]=base+(index?index.getX(i):i);
      base+=a.position.count;m.removeFromParent();
      if(![sphere,cube].includes(m.geometry)&&!m.geometry.userData.shared)resources.delete(m.geometry);
    }
    const buf=new T.BufferGeometry();
    for(const [name,a] of [['position',positions],['normal',normals],['color',colours]])
      buf.setAttribute(name,new T.BufferAttribute(a,3));
    buf.setIndex(new T.BufferAttribute(triangles,1));
    return mesh(g,buf,clay,0,0,0,cast);
  }
  let seed=341929;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function texture(w,h,draw) {
    const c=document.createElement('canvas');
    // The eye camera is only 512 pixels wide. Keep the full coordinates
    // for the landscape painter and leave all live drawing surfaces alone.
    const scale=options.eyes&&draw&&w===h&&w>=3072?1/3:1;
    c.width=w*scale;c.height=h*scale;
    // Keep the paint source on the CPU. WebGL already holds its mip chain.
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.scale(scale,scale);draw?.(ctx,w,h);
    const t=keep(new T.CanvasTexture(c));t.colorSpace=T.SRGBColorSpace;
    t.userData.paintSource=true;
    t.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());
    return t;
  }
  const footMap=texture(128,128,ctx=>{
    const halo=ctx.createRadialGradient(64,64,0,64,64,64);
    halo.addColorStop(0,'rgba(52,34,25,.5)');halo.addColorStop(.43,'rgba(58,38,24,.25)');
    halo.addColorStop(1,'rgba(54,32,21,0)');ctx.fillStyle=halo;ctx.fillRect(0,0,128,128);
  });
  const shadeMat=keep(new T.MeshBasicMaterial({map:footMap,transparent:true,depthWrite:false}));
  const quad=keep(new T.PlaneGeometry(1,1));
  // The feet, furniture and loose objects share one translucent print.
  // Keep the local transforms so moving parents still drive their contacts.
  const prints=new Set(),contacts=keep(new T.InstancedMesh(quad,shadeMat,256));
  contacts.count=0;contacts.frustumCulled=false;contacts.raycast=()=>{};scene.add(contacts);
  function updateContacts(){
    let n=0,first=Infinity,last=-1;
    const attr=contacts.instanceMatrix,data=attr.array;
    for(const m of prints){
      if(!printShown(prints,m,scene))continue;
      const matrix=m.matrixWorld.elements,at=n++*16;
      for(let i=0;i<16;i++){
        const value=Math.fround(matrix[i]);
        if(data[at+i]===value)continue;
        data[at+i]=value;first=Math.min(first,at+i);last=at+i;
      }
    }
    contacts.count=n;contacts.visible=n>0;
    if(last>=0){
      const pending=attr.updateRanges[0];
      if(pending){first=Math.min(first,pending.start);last=Math.max(last,pending.start+pending.count-1)}
      attr.clearUpdateRanges();
      attr.addUpdateRange(first,last-first+1);
      attr.needsUpdate=true;
    }
  }
  function contact(g,x,z,w,d) {
    const m=mesh(g,quad,shadeMat,x,.004,z,false);
    m.rotation.x=-PI/2;m.scale.set(w,d,1);m.receiveShadow=false;
    if(prints.size<contacts.instanceMatrix.count){m.layers.set(2);prints.add(m)}
    return m;
  }
  scene.background=new T.Color(0xd6edee);
  scene.fog=new T.FogExp2(0xf9eadd,.019);
  // Frees the geometry of something that was built for one resident or gadget only.
  function scrap(root){
    root.traverse(o=>{
      const g=o.geometry;if(g&&g!==sphere&&g!==cube&&g!==quad&&resources.delete(g))g.dispose();
      if(o.isSprite){resources.delete(o.material.map);resources.delete(o.material);o.material.map.dispose();o.material.dispose()}
    });root.removeFromParent();
  }
  const {sun,rim,hemi}=light;
  light.attach(scene);
  yield

  const {floor,podium,spans,fixtures,tray,bench,table,plants,skylight,white,board}=practiceOnly?
    {spans:[],white:{image:document.createElement('canvas')},board:()=>{}}:buildHouse({scene,boardAt,weather,make:{group,mesh,box,oval,cyl,torus,pipe,bake,contact,texture,keep,release,rand}});

  // These areas are printed on the tabletop in creative mode. They have no
  // collision bodies and belong to the table in the visibility pass.
  let buildGrid;
  if(table){
    const map=texture(950,500,ctx=>{
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 62px sans-serif';
      for(let i=0;i<6;i++){
        const x=475+(i%3-1)*290,z=i<3?135:365;
        ctx.beginPath();ctx.arc(x,z,99,0,TAU);
        ctx.strokeStyle='#fff5dc';ctx.lineWidth=10;ctx.stroke();
        ctx.strokeStyle='#164944';ctx.lineWidth=5;ctx.stroke();
        ctx.fillStyle='#164944';ctx.fillText(String(i+1),x,z);
      }
    });
    const ink=keep(new T.MeshStandardMaterial({map,alphaTest:.48,roughness:.85}));
    buildGrid=mesh(table,quad,ink,3.45,.782,1.05,false);
    buildGrid.scale.set(1.9,1,1);buildGrid.rotation.x=-PI/2;
    buildGrid.visible=false;
  }

  if(!practiceOnly)for(const g of [floor,podium,skylight,plants,table,bench,...spans.map(s=>s.g)]){
    if(!g)continue;
    g.updateMatrixWorld(true);g.traverse(o=>o.matrixAutoUpdate=false);
  }
  yield
  const decor=practiceOnly?null:yield* buildDecor({gl,scene,quality:options.eyes?'low':options.quality,assetHeaders:options.assetHeaders,sun,rim,hemi,make:{group,mesh,box,oval,cyl,torus,pipe,bake,contact,texture,keep,release,rand,scrap}})

  const furnitureRoots=new Map([[table,'table'],[bench,'bench'],[tray,'tray']].filter(([root])=>root));
  for(const name of ['piano','computer','nia computer','kitchen','game'])if(decor?.parts[name])furnitureRoots.set(decor.parts[name],name);
  const samples=decor&&createMaterialWall(decor.room,keep);
  light.attach(scene,decor);
  weather.ground(decor?.outside);
  yield
  let disposed=false;
  // The model loaders attach glTF groups and then set the display maps in
  // the same turn. Prepare that final tree before the next visible frame.
  function mounted({child}){
    if(!child.isGroup)return;
    queueMicrotask(()=>{
      if(!disposed&&child.parent)picture.prepare(child).catch(e=>console.warn('Furniture preparation:',e.message));
    });
  }
  const holders=['telescope','computer','nia computer','fabricator','kitchen','chest','entrance','clock','piano']
    .map(k=>decor?.parts[k]).filter(Boolean);
  for(const g of holders)g.addEventListener('childadded',mounted);
  const yards=[decor?.wild?.gear,decor?.wild?.site].filter(Boolean)
  function yardAdded({child}){
    if(child.isGroup)mounted({child});
    else if(child.isInstancedMesh)picture.prepare(child).catch(e=>console.warn('Build preparation',e.message));
  }
  for(const root of yards)root.addEventListener('childadded',yardAdded)
  if(floor)roomReflection(floor.material,light.roomMix);
  decor?.parts.piano?.traverse(m=>{
    if(m.material!==clay)return;
    m.material=keep(material('walnut',{color:0xf9ece1,scale:1.38}).clone());
    m.material.vertexColors=true;m.material.roughness=.27;
    roomReflection(m.material,light.roomMix);
  });
  // A separate neutral studio includes only the avatar and a continuous floor.
  // Switching modes hides the whole Egg, including normally unlabelled shadows.
  const cabinet=practiceOnly?null:createCabinet(scene,gl,options.eyes);
  const egg=scene.children.filter(o=>!o.isLight&&!o.isPointLight);
  const clothView=practiceOnly?null:createClothView(scene,keep)
  const studio=group(scene);
  const ground=mesh(studio,new T.CircleGeometry(30,96),0xbfc9c5,0,0,0,false);
  ground.rotation.x=-PI/2;
  const backdrop=keep(new T.MeshStandardMaterial({color:0xc7d3d0,roughness:1,side:T.BackSide}));
  const wall=cyl(studio,backdrop,0,5.95,0,22,14,12,96);
  wall.castShadow=false;
  studio.visible=false;
  let scenery=false;
  function setScenery(visible){
    if(scenery===!!visible)return;
    scenery=!!visible;invalidate();
  }

  // Profiles are sampled rings [height, width radius, depth radius, z offset].
  // The tapered torso and shoes use the same construction as the ceramic props.
  function profile(g,c,rings,n=26) {
    const pos=[],ix=[];
    for(const [j,[y,w,d,z=0]] of rings.entries())for(let i=0;i<n;i++){
      const a=i*TAU/n;pos.push(w*Math.sin(a),y,z+d*Math.cos(a));
      if(j){
        const b=j*n+i,e=j*n+(i+1)%n;
        ix.push(b-n,e-n,b,e-n,e,b);
      }
    }
    const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geom.setIndex(ix);geom.computeVertexNormals();return mesh(g,geom,c);
  }
  function label(name,colour){
    const w=Math.round(160+27*name.length);
    const tex=texture(w,108,c=>{
      c.beginPath();c.roundRect(14,10,w-28,88,44);c.fillStyle='#fffcf4';
      c.shadowColor='#1f251f4a';c.shadowBlur=10;c.shadowOffsetY=4;c.fill();c.shadowBlur=0;c.shadowOffsetY=0;
      c.beginPath();c.arc(60,54,14,0,TAU);c.fillStyle=colour;c.fill();
      c.font='bold 51px "Segoe UI",sans-serif';c.fillStyle='#20342e';c.textBaseline='middle';c.fillText(name,92,51,w-122);
    });
    const sp=new T.Sprite(keep(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,fog:false})));
    sp.userData={name,ratio:w/108};scene.add(sp);return sp;
  }
  function limbSurface(g,c,a,b,rows=1) {
    mesh(g,new T.CylinderGeometry(b,a,1,16,rows),c,0,.5,0);
    oval(g,c,0,0,0,a,.18,a);oval(g,c,0,1,0,b,.17,b);
    return bake(g);
  }
  function limb(group,c,a,b) {
    const g=new T.Group();group.add(g);
    limbSurface(g,c,a,b);
    return g;
  }
  function between(obj,from,to) {
    obj.position.copy(from);const axis=to.clone().sub(from);
    obj.scale.y=Math.max(.0001,axis.length());obj.quaternion.setFromUnitVectors(Y,axis.normalize());
  }
  // Solve the intermediate joint from the two end points and a bend preference.
  function hinge(a,b,toward,length) {
    const axis=b.clone().sub(a),half=axis.length()*.5;
    axis.normalize();toward.addScaledVector(axis,-toward.dot(axis)).normalize();
    return a.clone().lerp(b,.5).addScaledVector(toward,Math.sqrt(Math.max(.0003,length*length-half*half)));
  }
  // One dynamic, indexed glove-free hand mesh per side. Each finger follows
  // a separate chain of three phalanges. Bend occurs at the knuckles, with
  // opposition across the palm for the thumb. No hand texture or pose swap.
  function digits(palm,side,skin){
    const names=['Index','Middle','Ring','Pinky','Thumb'],lengths=[.077,.085,.079,.062,.065];
    const rings=8,stride=8,vertices=5*rings*stride;
    const geometry=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(vertices*3),3);
    pos.setUsage(T.DynamicDrawUsage);geometry.setAttribute('position',pos);
    const indices=[];
    for(let d=0;d<5;d++)for(let j=1;j<rings;j++)for(let k=0;k<stride;k++){
      const a=(d*rings+j)*stride+k,b=(d*rings+j)*stride+(k+1)%stride;
      indices.push(a-stride,b-stride,a,b-stride,b,a);
    }
    geometry.setIndex(indices);
    const material=keep(new T.MeshStandardMaterial({color:skin,roughness:.77,side:T.DoubleSide}));
    const meshHand=mesh(palm,geometry,material);meshHand.frustumCulled=false;
    const previous=[];
    function setFinger(d,curl){
      if(previous[d]===curl)return false;
      previous[d]=curl;
      const thumb=d===4,radius=thumb?.012:d===3?.0086:.0098;
      const p=thumb?vec(-side*.015,.016,-.035):vec(0,-.039+Math.max(0,d-1)*.003,(d-1.5)*.021);
      const splay=thumb?-.63:(d-1.4)*.057;
      const offsets=[0,.05,.39,.46,.70,.76,.94,1],radii=[.8,1,.94,.95,.81,.8,.65,.06];
      for(let r=0;r<rings;r++){
        const bend=curl*[.67,.67,.67,1.5,1.5,2.04,2.04,2.04][r];
        const theta=thumb?.39+.46*bend:.066+bend;
        const pitch=thumb?splay+bend*.48:splay;
        const dir=vec(-side*Math.sin(theta),-Math.cos(theta)*Math.cos(pitch),Math.sin(pitch)*Math.cos(theta));
        const x=vec(Math.cos(theta),-side*Math.sin(theta)*Math.cos(pitch),side*Math.sin(theta)*Math.sin(pitch));
        const y=dir.clone().cross(x);
        if(r)p.addScaledVector(dir,lengths[d]*(offsets[r]-offsets[r-1]));
        for(let i=0;i<stride;i++){
          const a=i*TAU/stride,rad=radius*radii[r],v=p.clone().addScaledVector(x,rad*Math.cos(a)).addScaledVector(y,rad*Math.sin(a));
          pos.setXYZ((d*rings+r)*stride+i,v.x,v.y,v.z);
        }
      }
      return true;
    }
    return (j,prefix,held,preview)=>{
      let changed=false;
      const natural=held?(held==='ball'||held==='apple'?38:66):12;
      for(let d=0;d<5;d++){
        const curl=jointCurl(preview,prefix,names[d])??jointCurl(j,prefix,names[d])??natural/90;
        if(setFinger(d,curl*90*RAD))changed=true;
      }
      if(changed){pos.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere()}
    };
  }
  function makeAvatar(name,look){
    const mix=(c,k,to='#000000')=>'#'+new T.Color(c).lerp(new T.Color(to),k).getHexString();
    const {skin,hair,shirt,pants,style}=look,soft=['bun','long','bob','curly'].includes(style),size=look.size||1;
    const root=group(scene), torso=group(root), head=group(root);root.scale.setScalar(size);
    const trim=mix(shirt,.42),sheen=mix(hair,.16,'#c98a6a'),sole=0xe5d7c3,cream=0xfff5e3,ink=0x30232b;
    const tag=label(name,look.tag||shirt);
    const shadow=group(scene);
    const soles=['left','right'].map(()=>contact(shadow,0,0,.285*size,.43*size));
    contact(shadow,0,0,1.01*size,.64*size);

    // Hip origin. Torso bends independently so the eye position remains exact.
    profile(torso,shirt,[
      [-.025,.02,.01],[-.018,.177,.112],[.016,.181,.123],[.029,.174,.116],
      [.044,.178,.12],[.053,.172,.117],[.117,.16,.116],[.185,.164,.115],
      [.267,.186,.126,-.003],[.32,.205,.132,-.006],[.38,.218,.123],[.417,.219,.109],
      [.444,.20,.097],[.469,.151,.086],[.49,.082,.078],[.492,0,0]
    ],36);
    profile(torso,trim,[[-.022,.179,.11],[-.014,.183,.119],[.003,.182,.123],[.007,.177,.12]]);
    const throat=limb(root,skin,.065,.057);
    cyl(torso,trim,0,.486,0,.076,.09,.036);
    if(soft){
      pipe(torso,0xf5b967,.006,[[-.089,.464,-.086],[-.052,.401,-.131],[0,.388,-.14],[.059,.406,-.128],[.09,.462,-.086]]);
      oval(torso,0xffc16a,0,.38,-.142,.015,.019,.006);
    }else{
      pipe(torso,trim,.0085,[[0,.461,-.091],[0,.42,-.11],[0,.339,-.137],[0,.29,-.135]]);
      for(let j=0;j<3;j++)oval(torso,0xd7c3a8,0,.399-j*.048,-[.127,.142,.146][j],.006,.006,.004);
      for(const side of [-1,1]){
        const collar=box(torso,trim,side*.061,.448,-.098,.081,.054,.013);
        collar.rotation.set(-.48,-side*.28,side*.66);
        pipe(torso,trim,.0021,[[side*.09,.485,-.044],[side*.147,.467,-.038],[side*.207,.431,-.038]]);
        pipe(torso,mix(shirt,.28),.002,[[side*.166,.047,-.037],[side*.135,.062,-.073],[side*.109,.064,-.09]]);
      }
      const pocket=group(torso,-.098,.291,-.117);pocket.rotation.y=.37;
      box(pocket,trim,0,0,0,.084,.078,.009);
      box(pocket,shirt,0,.002,-.005,.08,.077,.006);
      box(pocket,trim,0,.035,-.01,.082,.006,.006);
      box(pocket,0xdbb36b,.03,.033,-.015,.013,.009,.004);
    }
    // Belt loop and fabric pocket stay on the body, items come from the engine.
    const pelvis=group(root);
    profile(pelvis,pants,[[-.10,0,0],[-.098,.114,.09,.021],[-.082,.164,.118,.018],[-.045,.179,.123,.01],[.008,.174,.119],[.023,.152,.107],[.027,0,0]]);
    bake(pelvis);
    box(torso,0x664c3e,-.17,.024,0,.042,.089,.103);
    box(torso,0xdab66f,-.19,.03,0,.012,.034,.052);
    bake(torso);

    const face=group(head),eyes=[];
    // Sculpt the jaw, cheek line and forehead about the midpoint of the eyes.
    const warm=mix(skin,.34,'#6b1f14'),lip=mix(skin,.5,'#6e2020');
    profile(face,skin,[
      [-.118,0,0,.033],[-.114,.03,.04,.046],[-.105,.049,.058,.058],
      [-.089,.066,.072,.065],[-.066,.073,.081,.071],[-.046,.08,.09,.079],
      [-.021,.088,.097,.086],[.001,.088,.096,.09],[.018,.089,.101,.091],
      [.05,.089,.103,.094],[.081,.081,.096,.095],[.107,.062,.075,.096],
      [.124,.038,.051,.093],[.132,0,0,.093]
    ],44);
    for(const d of [-1,1]){
      oval(face,skin,d*.086,-.019,.08,.017,.033,.021);
      oval(face,warm,d*.096,-.017,.074,.008,.021,.012);
      if(soft)torus(face,0xffc56c,d*.093,-.052,.074,.012,.0027);
      const pair=group(face,d*.034,0,-.001);pair.rotation.y=-d*.29;
      oval(pair,0xf7ebdd,0,0,0,.018,.0086,.0074);
      const pupil=group(head,d*.034,0,-.001);pupil.rotation.y=-d*.29;
      const iris=group(pupil,0,0,-.006);
      oval(iris,0x362b25,0,0,0,.0068,.0068,.0026);
      oval(iris,soft?0x633d2a:0x53625a,0,0,-.001,.0055,.0055,.0023);
      oval(iris,0x221e1c,0,0,-.0021,.0032,.0032,.0018);
      oval(iris,0xfdfaf1,-.0017,.0025,-.004,.0015);
      bake(iris);eyes.push(iris);
      pipe(pair,hair,.0031,[[-d*.018,.018,-.006],[-d*.005,.023,-.008],[d*.014,.024,-.008],[d*.024,.018,-.005]],8);
      pipe(pair,ink,.0016,[[-d*.016,.0005,-.002],[0,.008,-.006],[d*.013,.0055,-.003],[d*.019,.002,0]],7);
      pipe(pair,warm,.00135,[[-d*.015,-.002,-.001],[0,-.007,-.004],[d*.017,.0002,-.001]],6);
    }
    profile(face,skin,[[-.049,0,0,-.013],[-.045,.012,.009,-.015],[-.039,.014,.016,-.019],[-.032,.012,.014,-.018],[.005,.008,.01,-.007],[.022,.013,.01,-.001],[.027,0,0,0]],22);
    for(const d of [-1,1]){
      oval(face,skin,d*.011,-.041,-.015,.008,.006,.01);
      oval(face,lip,d*.009,-.045,-.02,.004,.0017,.0033);
    }
    pipe(face,lip,.0031,[[-.027,-.066,-.005],[-.01,-.066,-.011],[0,-.068,-.012],[.01,-.066,-.011],[.027,-.066,-.005]],10);
    pipe(face,warm,.0041,[[-.024,-.067,-.005],[0,-.074,-.011],[.024,-.067,-.005]],9);
    pipe(face,mix(lip,.35),.0017,[[-.026,-.066,-.006],[0,-.070,-.015],[.026,-.066,-.006]],8);
    if(style!=='bald'){
      profile(face,hair,[[.058,.086,.1,.096],[.074,.097,.113,.093],[.095,.092,.112,.091],[.121,.074,.096,.092],[.139,.047,.057,.096],[.15,0,0,.092]],36);
      oval(face,hair,0,.05,.149,.094,.104,.068);
    }
    if(style==='bun'){
      for(let j=0;j<21;j++){
        const a=j*TAU/21;
        oval(face,j%2?sheen:hair,.075*Math.sin(a),.071+.032*Math.cos(a),.1-.083*Math.cos(a),.032,.049,.04);
      }
      cyl(face,0xf6b96b,0,.129,.165,.066,.067,.022);
      oval(face,hair,0,.174,.167,.097,.084,.083);
      for(let j=0;j<13;j++){
        const a=j*TAU/13;
        oval(face,j%2?sheen:hair,.069*Math.sin(a),.173+.019*Math.sin(3*a),.165+.068*Math.cos(a),.036,.047,.035);
      }
    }else if(style==='curly'){
      for(let j=0;j<74;j++){
        const u=1-j/73*1.45,a=j*2.39996,r=Math.sqrt(Math.max(0,1-u*u)),x=.104*r*Math.sin(a),y=.06+.098*u,z=.1+.112*r*Math.cos(a);
        if(z<.045&&y<.085)continue;
        oval(face,j%3?hair:sheen,x,y,z,.031,.031,.031);
      }
    }else if(style==='long'||style==='bob'){
      const low=style==='long'?.24:.1;
      for(let j=0;j<11;j++){
        const v=j/10-.5;
        oval(face,j%3===1?sheen:hair,v*.176,.06-low*.55,.163-.17*v*v,.02,.05+low*.56,.03);
      }
      for(const d of [-1,1])for(const [z,l] of [[.05,.8],[.085,1],[.12,1]])oval(face,z===.085?sheen:hair,d*(.092-.02*Math.abs(z-.085)),.05-low*.5*l,z,.013,.045+low*.5*l,.026);
      for(let j=0;j<8;j++){const v=j/7-.5,lock=oval(face,j%3===1?sheen:hair,v*.15,.092-.05*v*v,.012+.14*v*v,.021,.034,.03);lock.rotation.z=-v*.9-.3}
    }else if(style==='spiky'){
      for(let j=0;j<30;j++){
        const u=1-j/29*.86,a=j*2.39996,r=Math.sqrt(1-u*u),n=vec(r*Math.sin(a),u,r*Math.cos(a));
        const spike=mesh(face,new T.ConeGeometry(.026,.085,7),j%3?hair:sheen,n.x*.088,.075+n.y*.07,.095+n.z*.1);
        spike.quaternion.setFromUnitVectors(Y,n.clone().add(vec(0,.45,-.1)).normalize());
      }
      for(const d of [-1,1])oval(face,hair,d*.082,.045,.073,.014,.05,.051);
    }else if(style!=='bald'){
      // Swept locks, close-cropped sides and strand highlights follow the skull.
      if(style==='short')for(let j=0;j<12;j++){
        const v=j/11,x=(v-.5)*.135,offset=Math.abs(v-.5);
        const lock=oval(face,j%3===1?sheen:hair,x,.105-.05*offset,.022+.065*offset,.029,.058,.052);
        lock.rotation.set(-.44,0,-.63);
        pipe(face,mix(hair,.3,'#c98a6a'),.0014,[[x-.013,.072-.032*offset,-.018+.063*offset],[x+.002,.108-.049*offset,-.024+.059*offset],[x+.028,.137-.053*offset,.013+.058*offset]],7);
      }
      for(const d of [-1,1])oval(face,hair,d*.082,.045,.073,.014,.055,.051);
      if(style==='cap'){
        profile(face,shirt,[[.052,.099,.118,.092],[.06,.102,.121,.092],[.1,.096,.115,.093],[.134,.07,.086,.094],[.154,.026,.03,.095],[.159,0,0,.095]],36);
        oval(face,trim,0,.061,-.052,.075,.007,.075);oval(face,trim,0,.16,.095,.012,.006,.012);
      }
    }
    bake(face);
    const mouth=oval(head,0x53251f,0,-.071,-.014,.021,.008,.004);
    // Display-only signs of life. The eye camera and the simulation ignore them.
    const lids=[-1,1].map(d=>{const g=group(head,d*.034,0,-.001);g.rotation.y=-d*.29;const lid=oval(g,skin,0,.001,-.0035,.0195,.0105,.0066);oval(g,ink,0,-.0075,-.006,.0165,.0016,.003);g.visible=false;return g});
    const rhythm=name==='Leo'?0:name==='Nia'?1.7:name==='You'?3.1:[...name].reduce((n,c)=>(n*31+c.charCodeAt(0))%997,7)/100;
    // A keeps the original sleeve. Extra rings in B let relief taper out
    // partway down the sleeve without shifting its cuff or elbow.
    const links=[],sleeveRadii=[.064,.055];
    let sleeveTemplate;
    function sleeveSource(){
      return sleeveTemplate??=limbSurface(new T.Group(),shirt,...sleeveRadii,8).geometry;
    }
    for(const side of [-1,1]){
      const shoulder=oval(root,shirt,0,0,0,.066,.068,.069);
      const upper=limb(root,shirt,...sleeveRadii),fore=limb(root,skin,.051,.033);
      const cuff=cyl(root,trim,0,0,0,.059,.058,.03);
      const palm=group(root);
      oval(palm,skin,0,0,0,.023,.063,.045);
      oval(palm,skin,0,.032,0,.028,.038,.036);
      if(side<0){
        cyl(palm,0x2c302e,0,.072,0,.034,.035,.024);
        box(palm,0xd8c8b8,side*.033,.073,0,.011,.035,.039);
        box(palm,0x303834,side*.04,.073,0,.003,.029,.032);
      }
      bake(palm);
      const fingers=digits(palm,side,skin);
      const thigh=limb(root,pants,.091,.068),shin=limb(root,pants,.071,.046);
      const knee=oval(root,pants,0,0,0,.07,.074,.072);
      const shoe=group(root);
      profile(shoe,sole,[[0,0,0],[.003,.061,.135,-.049],[.031,.062,.136,-.049]]);
      profile(shoe,cream,[[.029,.061,.134,-.049],[.055,.061,.132,-.047],[.079,.059,.104,-.022],[.107,.056,.07,.003],[.135,.052,.064,.005],[.136,0,0]]);
      for(let i=0;i<4;i++)box(shoe,0xc5bba7,0,.076+.008*i,-.118+i*.016,.076,.006,.009);
      for(const d of [-1,1])pipe(shoe,trim,.0038,[[d*.052,.052,-.116],[d*.061,.052,-.041],[d*.051,.075,.019]],8);
      box(shoe,trim,0,.078,.068,.034,.067,.013);
      bake(shoe);
      links.push({side,shoulder,upper,fore,cuff,palm,fingers,thigh,shin,knee,shoe});
    }
    root.traverse(o=>{o.userData.name=name});
    // A small or tall resident keeps natural arms, and reaches exactly while touching something.
    let exact=1;
    const touching=new Set(['take','drop','draw','erase','wipe','spray','give','greet','point','press','blocks','make','place','touch','water','handover','highfive']);
    function update(p,sample,markersOnly=false) {
      const j=p.joints||{},crouch=p.crouch||0,sitting=p.sitProgress??(p.seated?1:0);
      const want=size===1||p.held||p.heldLeft||p.lower||p.action&&touching.has(p.action.op)?1:0;
      exact=want||!clock.alive?want:exact*Math.exp(-12*clock.dt);
      const low=!!(p.ground||p.ride);
      const radians=k=>(j[k]||0)*RAD;
      root.position.copy(xyz(p));root.rotation.y=-p.yaw;if(p.ground)root.position.y-=.18*size*clamp(crouch/.62,0,1);
      const local=(world,k=1)=>xyz(world).sub(root.position).applyAxisAngle(Y,p.yaw).multiplyScalar(k/size+1-k);
      shadow.position.set(p.x,p.y+.001,p.z);shadow.visible=!p.air&&!p.ride;
      for(let i=0;i<2;i++){
        const foot=p.feet?.[i?'right':'left'],m=soles[i];
        m.visible=!!foot&&foot.y-p.y<.13;
        if(!m.visible)continue;
        const a=foot.yaw??p.yaw,spread=1+Math.max(0,foot.y-p.y)*4;
        m.position.set(foot.x-p.x+.044*Math.sin(a),.005,foot.z-p.z-.044*Math.cos(a));
        m.rotation.z=-a;m.scale.set(.285*size*spread,.43*size*spread,1);
      }
      // The support surface touches the lowest point of the pelvis. Keep the
      // pelvis independent of torso twist, including during sit and rise.
      const lower=Math.max(0,crouch-.31*sitting);
      const hip=vec(0,.91-.31*sitting-lower*.72,lower*.3);
      if(p.seated&&p.seatContact&&sitting>.999)hip.y=(p.seatContact.y-p.y)/size+.10;
      if(low)hip.set(0,.925-crouch,0);
      pelvis.position.copy(hip);
      const yaw=radians('torsoYaw'),bend=radians('torsoPitch');
      const torsoRotation=new T.Quaternion().setFromEuler(new T.Euler(bend,-yaw,0,'YXZ'));
      const upperPoint=(x,y,z=0)=>vec(x,y,z).applyQuaternion(torsoRotation).add(vec(0,.925-crouch,0));
      const neck=upperPoint(0,.526,.012);
      between(torso,hip,neck);torso.scale.y/=.539;torso.rotateY(-yaw);
      const aim=gazeAngles(p),f=p.face||{},v=f.v||{};
      head.rotation.set(aim.headPitch,p.yaw-aim.headYaw,-(f.head?.tilt||0)*RAD,'YXZ');
      // Rotate around the skull rather than translating the nose through the neck.
      const pivot=upperPoint(0,.675,.08);
      head.position.copy(pivot).sub(vec(0,0,.08).applyQuaternion(head.quaternion));
      const jaw=vec(0,-.052,.079).applyQuaternion(head.quaternion).add(head.position);
      between(throat,neck.clone().lerp(hip,.11),jaw);
      const t=clock.t+rhythm*3.7,alive=clock.alive;
      const lips=sample?.shapes||{},open=Math.max(v.jawOpen||0,lips.jawOpen||0,lips.viseme_aa||0,lips.viseme_oh||0,lips.viseme_E||0,lips.viseme_ou||0);
      const aperture=open*(1-(lips.viseme_PP||0))*(1-(v.mouthClose||0));
      mouth.visible=aperture>.02;mouth.scale.y=.002+.017*aperture;
      const shut=!!p.asleep||f.lids==null&&f.blink!==false&&t%(3.4+rhythm*.45)<.13;
      lids.forEach((lid,i)=>{lid.visible=shut||Math.max(f.lids||0,v[i?'eyeBlinkRight':'eyeBlinkLeft']||0)>.5});
      if(alive&&f.breath!==false)torso.scale.x=torso.scale.z=1+.008*Math.sin(t*1.75);
      for(const iris of eyes)iris.position.set(.016*Math.sin(aim.yaw-aim.headYaw),.01*Math.sin(aim.pitch-aim.headPitch),-.006);
      tag.position.set(p.x,root.position.y+(head.position.y+(style==='bun'?.4:.31))*size,p.z);
      if(markersOnly)return;
      for(const {side,shoulder,upper,fore,cuff,palm,fingers,thigh,shin,knee,shoe} of links){
        const key=side>0?'right':'left',sole=p.feet?.[key];
        const foot=low?vec(side*(p.ground?.17:.13),p.ground?.18:.03,p.ground?-.5:-.4):sole?local(sole):vec(side*.113,0,-.015);
        const ankle=radians(key+'Ankle');
        const footYaw=sole&&!low?p.yaw-sole.yaw:0;
        shoe.rotation.set(ankle,footYaw-side*.075,0,'YXZ');
        // Pivot a tilted shoe at its grounded edge without dipping below the floor.
        const lift=Math.max(0,Math.sin(ankle)*(ankle>0?.086:-.184));
        shoe.position.copy(foot);shoe.position.y+=lift;
        foot.y+=.104+lift;
        const socket=hip.clone();socket.x=side*.103;
        const mid=p.knees?.[key]&&!low?local(p.knees[key]):hinge(socket,foot,low?vec(.25*side,1,-.3):vec(.12*side,0,-1),.403);
        between(thigh,socket,mid);between(shin,mid,foot);knee.position.copy(mid);
        const a=upperPoint(.196*side,.462);
        const hand=side>0?p.hand:p.left;
        const b=hand?local(hand,exact):vec(.31*side,.9-crouch,-.12);
        const held=side>0?p.held:p.heldLeft;
        if(['apple','orange','ball','block','football'].includes(held)){
          b.y-=half[held]*.9;
          b.z+=.025;
        }else if(held){
          // The instrument occupies the grip centre. Rest the palm outside it.
          b.x+=side*(held==='spray'?.038:/^eraser/.test(held)?.036:.02);
          b.z+=.02;
        }
        const elbow=p.elbows?.[key]?local(p.elbows[key],exact):hinge(a,b,vec(side*.38,-.25,.66),.286);
        const wrist=b.clone().lerp(elbow,.16);
        shoulder.position.copy(a);between(upper,a,elbow);between(fore,elbow,wrist);
        cuff.position.copy(a).lerp(elbow,.9);cuff.quaternion.copy(upper.quaternion);
        palm.position.copy(b);palm.quaternion.setFromUnitVectors(Y,elbow.clone().sub(b).normalize());
        palm.rotateY(-side*radians(key+'Wrist'));
        fingers(j,key,held,p.jointPreview);
      }
    }
    return {root,tag,head,throat,shadow,update,torso,pelvis,links,sleeveSource,size,get exact(){return exact},drop(){scrap(root);scrap(tag);shadow.removeFromParent()}};
  }
  const clock={t:0,alive:false,dt:0};
  const people={},worn={};
  // Realistic bodies, unless the host chose the simple ones. `heard` gives the lips of whoever speaks aloud.
  // The joined loader also works before the body team's prepare hook lands.
  const dressing=new Map(),debut=new Map();
  let nextLoad=0;
  // Starting both large GLBs together can deliver their parse callbacks
  // in the very same browser frame. Keep a simple avatar during the wait.
  function dressLater(name,look){
    if(!bodies)return;
    if(options.eyes||bodies.ready(name)){bodies.wear(name,look);return}
    const now=performance.now(),after=Math.max(0,nextLoad-now);
    nextLoad=now+after+155;
    const job=setTimeout(()=>{
      debut.delete(name);
      if(!disposed&&people[name])bodies.wear(name,look);
    },after);
    debut.set(name,job);
  }
  const stepPeople=new WeakSet(),bodyScene={add(root){
    const name=root.userData.name;
    stepPeople.add(root);scene.add(root);
    const job=picture.prepare(root);
    dressing.set(name,job);
    job.catch(e=>console.warn('Body preparation:',e.message)).finally(()=>{
      if(dressing.get(name)===job)dressing.delete(name);
    });
  }};
  const body=bodyPlan(options);
  const bodies=practiceOnly?null:body.factory?.(bodyScene,picture.prepare,body.headers)??createBodies(bodyScene,{prepare:picture.prepare,quality:body.quality});
  let arriving=!!body.factory
  yield
  let heard=options.mouth;
  // Residents come, go and change their look at any time.
  function gather(s){
    if(arriving){
      arriving=false
      for(const n of ['Leo','Nia'])if(!s.people[n])bodies.drop(n)
    }
    const names=practiceOnly?['Leo']:Object.keys(s.people);
    for(const name of names){
      let look=s.cast?.[name]?.look||looks[name]||looks.You;
      const real=lifelike(s)&&!s.people[name]?.away,key=JSON.stringify(look)+real;
      if(worn[name]===key)continue;
      if(!validLook(look)){drawingError('Look '+name,Error('invalid appearance'));look=looks[name]||looks.You}
      people[name]?.drop();people[name]=makeAvatar(name,look);worn[name]=key;
      const avatar=people[name];stepPeople.add(avatar.root);stepPeople.add(avatar.shadow)
      if(name==='You'&&options.studioBodies){
        Promise.all([picture.prepare(avatar.head),picture.prepare(avatar.throat)]).then(()=>{
          avatar.stepHeadReady=true;invalidate()
        },e=>console.warn('Player head preparation:',e.message))
      }
      clearTimeout(debut.get(name));debut.delete(name);
      if(real&&body.factory)bodies.wear(name,look)
      else if(real)dressLater(name,look);else bodies?.drop(name);
    }
    for(const name of Object.keys(people))if(!names.includes(name)){people[name].drop();bodies?.drop(name);delete people[name];delete worn[name]}
  }

  const objects={};
  function prop(name,r){
    const g=group(scene);
    const w=Math.min(r,reach[name]);
    g.name='prop/'+name;
    objects[name]={g,r,shade:contact(scene,0,0,w*4.3,w*3.5)};
    return g;
  }
  if(!practiceOnly){
    const block=prop('cube',half.cube)
    for(const id of ['pen','pen2','pen3','eraser','eraser2','spray','block'])prop(id,half[id])
    for(const id of ['apple','orange','ball','football'])oval(prop(id,half[id]),0xffffff,0,0,0,half[id])
    const rounded=new T.BoxGeometry(.52,.52,.52,6,6,6),a=rounded.attributes.position;
    for(let i=0;i<a.count;i++){
      const v=vec().fromBufferAttribute(a,i),t=v.clone().clampScalar(-.22,.22);
      t.add(v.sub(t).normalize().multiplyScalar(.04));a.setXYZ(i,t.x,t.y,t.z);
    }
    rounded.computeVertexNormals();mesh(block,rounded,0xf1b018);
    for(const obj of Object.values(objects))if(obj.g.children.length)obj.surface=bake(obj.g);
    finishProps(objects,keep);
    // Hidden props and the folded flag may first appear in the middle of a live shot.
    for(const root of [objects.pen.g,objects.spray.g,decor.parts.game,decor.parts.banner])
      picture.prepare(root).catch(e=>console.warn('Prop preparation',e.message));
  }
  const dotShape=keep(new T.CircleGeometry(1,26));
  const stipple=texture(128,128,c=>{
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      const r=Math.hypot(x-64,y-64)/64;
      if(r>.56&&rand()<(r-.56)*2.3)continue;
      c.fillStyle='#fff';c.fillRect(x,y,1,1);
    }
  });
  const pigment=keep(new T.MeshStandardMaterial({map:stipple,alphaTest:.48,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
  function paintProp(obj,dot){
    if(obj.paint===dot)return;
    obj.paint=dot;
    const {color,position}=obj.surface.geometry.attributes;
    obj.original??=color.array.slice();
    color.array.set(obj.original);
    if(dot){
      const point=vec(),ink=new T.Color(dot.color);
      for(let i=0;i<position.count;i++){
        point.fromBufferAttribute(position,i).applyQuaternion(obj.g.quaternion);
        if(point.y>0 && Math.hypot(point.x,point.z)<dot.r)
          color.setXYZ(i,ink.r,ink.g,ink.b);
      }
    }
    color.needsUpdate=true;
  }
  let dots;
  function sprayPaint(data){
    if(!data.length && !dots)return;
    if(!dots||dots.instanceMatrix.count<data.length){
      if(dots){dots.removeFromParent();dots.dispose()}
      dots=new T.InstancedMesh(dotShape,pigment,Math.max(64,data.length*2));
      dots.frustumCulled=false;dots.receiveShadow=true;scene.add(dots);
    }
    const m=new T.Matrix4(),rot=new T.Quaternion(),colour=new T.Color();
    dots.count=data.length;
    for(let i=0;i<data.length;i++){
      const d=data[i],n=vec(d.nx,d.ny,d.nz).normalize(),r=d.r;
      rot.setFromUnitVectors(Z,n);
      dots.setMatrixAt(i,m.compose(xyz(d).addScaledVector(n,.002),rot,vec(r,r,r)));
      dots.setColorAt(i,colour.set(d.color));
    }
    dots.instanceMatrix.needsUpdate=true;
    if(dots.instanceColor)dots.instanceColor.needsUpdate=true;
  }
  const spots=new Map(),wheel=new T.Quaternion(),axle=vec();
  const phones=createPhones(scene,picture.prepare)
  const props=Object.entries(objects),heldBy=new Map(),pockets=new Set(),painted=new Map();
  let paintPage,paintLength,paintTail;
  function sync(s) {
    samples?.update(s);
    gather(s);
    const practice=practiceOnly||!!s.practiceRoom;
    clothView?.update(practice?null:s.clothPanel)
    if(buildGrid)buildGrid.visible=!practice&&!!s.creative;
    if(practice!==studio.visible){
      for(const o of egg)o.visible=!practice;
      studio.visible=practice;
      resetCamera();
    }
    heldBy.clear();pockets.clear();
    for(const [name,avatar] of Object.entries(people)){
      const p=s.people[name];
      if(p){
        if(p.pocket)pockets.add(p.pocket);
        if(p.held)heldBy.set(p.held,name);
        if(p.heldLeft)heldBy.set(p.heldLeft,name);
        if(p.belt)heldBy.set(p.belt,name);
      }
      if(p&&!p.away&&(!practice||name==='Leo')){
        const mouth=heard?.(name,lastCam);
        const real=lifelike(s)&&!dressing.has(name);
        avatar.root.visible=avatar.tag.visible=true;
        avatar.root.userData.skipPose=real&&bodies?.ready(name)&&!probe;
        avatar.update(p,mouth,avatar.root.userData.skipPose);
        try{bodies?.update(name,p,avatar,{on:real,waiting:lifelike(s)&&dressing.has(name),t:clock.t,dt:clock.dt,alive:clock.alive,s,mouth})}
        catch(e){bodies?.drop(name);avatar.update(p,mouth,false);drawingError('Look '+name,e)}
        if(!real)avatar.root.userData.skipPose=false;
      }else{avatar.root.visible=avatar.tag.visible=avatar.shadow.visible=false;bodies?.hide(name)}
    }
    if(!practice&&cabinet){
      // The cabinet draws before view(). Undo the previous first-person
      // head mask or Walk occlusion for the person in its own mirror.
      for(const [name,p] of Object.entries(s.people)){
        if(p.away||Math.hypot(p.x-fitting.x,p.z-fitting.z)>=.43)continue
        const avatar=people[name]
        avatar.head.visible=avatar.throat.visible=true
        bodies?.view(name,avatar,{position:avatar.root.position},{head:true,many:1})
        break
      }
      cabinet.update(s)
    }
    arena.update(s,bodies);
    phones.update(s,heldBy,pockets)
    // Spray records are appended or the entire page is replaced by the worker.
    const page=practice?null:s.paint;
    if(page!==paintPage||page?.length!==paintLength||page?.at(-1)!==paintTail){
      const free=[];
      painted.clear();
      for(const dot of page||[])if(dot?.item)painted.set(dot.item,dot);else if(dot)free.push(dot);
      sprayPaint(free);
      paintPage=page;paintLength=page?.length;paintTail=page?.at(-1);
    }
    for(const [id,{g,r,shade}] of props) {
      const p=s.items[id];
      if(practice||!p||p.hidden||pockets.has(id)){g.visible=shade.visible=false;continue}
      g.visible=true;g.position.copy(xyz(p));
      const tilt=p.edgeTilt
      if(tilt)g.quaternion.setFromAxisAngle(axle.set(-tilt.nz,0,tilt.nx),tilt.angle)
      else if(g.userData.tilted)g.quaternion.identity()
      if(tilt||g.userData.tilted)g.userData.tilted=!!tilt
      const holder=heldBy.get(id),carrier=s.people[holder];
      const wearer=people[holder];
      if(wearer&&wearer.size!==1){const k=wearer.size+(1-wearer.size)*wearer.exact;g.position.sub(xyz(carrier)).multiplyScalar(k).add(xyz(carrier))}
      if(carrier&&bodies?.ready(holder)&&carrier.belt!==id){
        const side=carrier.held===id?'right':'left';
        g.position.y+=carrier.motor?.[side]?.gripHeight||0;
      }
      // Lay it on the drawn palm of Leo and Nia. The older hands keep their own fit.
      let palm=null,grip='';
      if(carrier&&bodies?.ready(holder)&&carrier.belt!==id){
        const side=carrier.held===id?'right':'left',gap=bodies.handGap(holder,side);
        palm=gap&&palmOffset(carrier,side,id,p);
        if(palm){palm.x+=gap.x;palm.y+=gap.y;palm.z+=gap.z;grip=holder+side}
      }
      g.position.add(g.userData.palm=easePalm(g.userData.palm,grip,palm,clock.alive?clock.dt:1));
      // Which board is this near, and where is it as seen from that board?
      const desk=boardSpots.find(b=>Math.hypot(p.x-b.x,p.z-b.z)<3.2)||boardSpots[0],dx=p.x-desk.x,dz=p.z-desk.z;
      const boardX=dx*Math.cos(desk.yaw)+dz*Math.sin(desk.yaw),boardZ=-dx*Math.sin(desk.yaw)+dz*Math.cos(desk.yaw)-4.1;
      const top=Math.abs(boardX)<=2&&Math.abs(boardZ+3.97)<.3?.72:
                Math.abs(p.x-3.45)<=.95&&Math.abs(p.z-1.05)<=.5?.78:
                Math.abs(p.x+3)<=1.02&&Math.abs(p.z+1.5)<.43?.5:0;
      shade.visible=!carrier && p.y-top-r<.28;shade.position.set(p.x,top+.004,p.z);
      // Align the tip with the board during contact and ease it back as the hand retracts.
      const atBoard=carrier?.held===id&&(carrier.lower?.bend!=null||['draw','erase','wipe'].includes(carrier.action?.op))
      const contact=atBoard?clamp((-3.85-boardZ)/.25,0,1):0;
      if(/^pen/.test(id)) {
        const artist=carrier?.held===id?carrier:null,nib=artist?.action?.nib||artist?.lower?.nib;
        if(carrier)g.rotation.set(nib==='down'?0:nib==='front'?PI/2:.32+(PI/2-.32)*contact,-carrier.yaw,0,'YXZ');
        else g.rotation.set(0,.22-desk.yaw,PI/2);
        fitNib(g,artist,keep);
      }
      if(/^eraser/.test(id)){
        g.rotation.set(contact*PI/2,-desk.yaw,0,'YXZ');
        if(contact){g.rotateY(contact*PI/2);g.position.y+=.085*contact;}
        g.position.x+=.13*contact*Math.sin(desk.yaw);g.position.z-=.13*contact*Math.cos(desk.yaw);
      }
      if(id==='football'||id==='ball'){
        const last=spots.get(id);
        if(last&&!carrier){const mx=p.x-last.x,mz=p.z-last.z,d=Math.hypot(mx,mz);if(d>.0005&&d<1)g.quaternion.premultiply(wheel.setFromAxisAngle(axle.set(mz/d,0,-mx/d),d/r))}
        spots.set(id,{x:p.x,z:p.z});
      }
      if(id==='spray'){
        g.rotation.set(0,carrier?-carrier.yaw:-.28,0);
      }
      paintProp(objects[id],painted.get(id));
    }
    const slide=s.desk?.ui?.slide,other=s.pcs?.nia?.desk?.ui?.slide;
    board(s.lines||[],other&&(!slide||(other.at??0)>(slide.at??0))?other:slide);
  }

  // ---------- What somebody is saying, above their head ----------
  let said={key:'',sprite:null,fallback:null},speechLine='',speechForm='';
  function speechEdge(c){
    if(said.sprite)said.sprite.visible=false;
    if(said.fallback)said.fallback.visible=false;
    options.edgeSpeech?.(c?c.who+': '+c.text:'');
  }
  function speechSprite(c,automatic,detached=false){
    const probe=document.createElement('canvas').getContext('2d');probe.font='600 34px "Segoe UI",sans-serif';
    const rows=[''],wrap=470,line=detached?c.who+': '+c.text:automatic?c.text:c.text.slice(0,170);
    for(const w of line.split(/\s+/)){const next=rows.at(-1)?rows.at(-1)+' '+w:w;if(probe.measureText(next).width>wrap&&rows.at(-1))rows.push(w);else rows[rows.length-1]=next}
    if(!automatic&&rows.length>5){rows.length=5;rows[4]+=' …'}
    const w=Math.ceil(Math.max(...rows.map(r=>probe.measureText(r).width)))+56,h=rows.length*43+34,full=h+(detached?0:24);
    if(automatic&&!detached&&w>wrap+56)return null;
    const map=texture(w,full,x=>{
      x.fillStyle='rgba(255,252,244,.96)';x.beginPath();x.roundRect(3,3,w-6,h-6,24);x.fill();
      if(!detached){x.beginPath();x.moveTo(w/2-17,h-5);x.lineTo(w/2,h+20);x.lineTo(w/2+17,h-5);x.fill()}
      x.font='600 34px "Segoe UI",sans-serif';x.fillStyle='#1b2d33';x.textAlign='center';x.textBaseline='middle';rows.forEach((r,i)=>x.fillText(r,w/2,39+i*43));
    });
    const sprite=new T.Sprite(keep(new T.SpriteMaterial({map,transparent:true,depthWrite:false,depthTest:false,fog:false})));
    sprite.visible=false;sprite.center.set(.5,0);sprite.renderOrder=20;sprite.userData={ratio:w/full,rows:full/43};scene.add(sprite);return sprite;
  }
  function sizeSpeechBubble(bubble,tag,far){
    const k=.125*far*bubble.userData.rows;
    bubble.scale.set(k*bubble.userData.ratio,k,1);
    if(tag){bubble.position.copy(tag.position);bubble.position.y+=tag.visible?.14*far:-.05}
    else bubble.position.copy(lastCam.position);
    return (28/height)*bubble.userData.rows*43/34;
  }
  function speech(s,shown){
    const c=s.caption,person=people[c?.who],automatic=options.fitSpeech?.(mode),anchored=shown&&person?.root.visible&&(!automatic||mode!=='Scope');
    if(!c?.who||typeof c.text!=='string'||!c.text||!(s.time>=c.at-.1&&s.time<c.until)){speechLine=speechForm='';return speechEdge(null)}
    if(s.show?.bubbles===false)return speechEdge(null);
    const line=JSON.stringify([c.id,c.who,c.at]);
    if(speechLine!==line){speechLine=line;speechForm=''}
    if(automatic&&(speechForm==='edge'||!speechForm&&!anchored)){speechForm='edge';return speechEdge(c)}
    if(!automatic&&!anchored)return speechEdge(null);
    const key=JSON.stringify([c.who,c.text,!!automatic]);
    if(said.key!==key){
      if(said.sprite)scrap(said.sprite);
      if(said.fallback)scrap(said.fallback);
      said={key,sprite:speechSprite(c,automatic),fallback:null};
    }
    const {sprite}=said,tag=person?.tag,far=tag&&lastCam?Math.min(3.2,Math.max(.42,lastCam.position.distanceTo(tag.position)*Math.tan((lastCam.fov||45)*PI/360)/2.9)):1;
    const top=automatic?Math.max(-.95,Math.min(.96,1-2*(options.speechTop?.()||0)/height)):.96;
    // Enlarge small text only if the readable panel still fits above the same tail.
    if(anchored&&sprite){
      const minHeight=sizeSpeechBubble(sprite,tag,far);
      if(!automatic||fitSpeechBubble(sprite,lastCam,tag.position,minHeight,.96,top)){
        if(automatic)speechForm='bubble';
        sprite.visible=true;if(said.fallback)said.fallback.visible=false;
        return options.edgeSpeech?.('');
      }
    }
    if(!speechForm){speechForm='edge';return speechEdge(c)}
    if(sprite)sprite.visible=false;
    const fallback=said.fallback??=speechSprite(c,true,true);
    const scope=mode==='Scope',minHeight=sizeSpeechBubble(fallback,scope?null:tag,far);
    if(scope){
      // Keep all four corners inside the New screen's 38vmin telescope opening.
      const inner=.52*Math.min(width,height),v=inner/height;
      placeSpeechBubble(fallback,lastCam,minHeight,Math.max(-v+.01,Math.min(v,top)),inner/width,-v);
    }else placeSpeechBubble(fallback,lastCam,minHeight,top);
    fallback.visible=true;
    options.edgeSpeech?.('');
  }
  // ---------- Marks for the host: a chosen resident and the cell under the mouse ----------
  const ringMat=keep(new T.MeshBasicMaterial({color:0xffc94d,transparent:true,opacity:.85,depthWrite:false}));
  const chosenRing=mesh(scene,new T.RingGeometry(.42,.52,48),ringMat,0,.02,0,false);chosenRing.rotation.x=-PI/2;chosenRing.visible=false;
  const teleportRings=Array.from({length:2},()=>{const ring=mesh(scene,chosenRing.geometry,ringMat,0,.02,0,false);ring.rotation.x=-PI/2;ring.visible=false;return ring})
  const ghostMat=keep(new T.MeshBasicMaterial({color:0x7fe3ff,transparent:true,opacity:.28,depthWrite:false})),wireMat=keep(new T.LineBasicMaterial({color:0xffffff}));
  const ghost=group(scene),ghostBox=mesh(ghost,cube,ghostMat,0,0,0,false),ghostLine=new T.LineSegments(keep(new T.EdgesGeometry(cube)),wireMat);ghost.add(ghostLine);ghost.visible=false;
  let chosenName=null;
  function select(name){chosenName=name||null}
  // Shows a box from cell a to cell b, or nothing.
  function mark(a,b=a,color='#7fe3ff'){
    ghost.visible=!!a;if(!a)return;
    const lo=a.map((v,i)=>Math.min(v,b[i])),hi=a.map((v,i)=>Math.max(v,b[i])+1);
    ghost.position.set(...lo.map((v,i)=>(v+hi[i])/4));ghost.scale.set(...lo.map((v,i)=>(hi[i]-v)/2+.012));ghostMat.color.set(color);
  }

  let azimuth=.047,elevation=practiceOnly?.258:.4,distance=practiceOnly?9.15:11.4,topScale=7.5;
  let latest=null;
  let lastCam,mode='Orbit',width=0,height=0,closed=false,thirdPerson=false;
  const target=vec(0,1.15,-.26);
  // Camera path supplied by the live director. Residents never see through it.
  const shot={pos:vec(6,4,9),target:vec(0,1,0),fov:38,kind:'Live'};
  function setShot(next){
    if(nextRoots.length&&!disposed)picture.prepare(nextRoots.shift()).catch(e=>console.warn('Shot preparation',e.message));
    copyShot(shot,next);
  }
  function shotSight(at,reach,subject,landmark){
    const obstacles=[],goals=new Set(),area=new T.Sphere(at,reach),sphere=new T.Sphere(),matrix=new T.Matrix4();
    const layers=new T.Layers(),masks=new Map(),walls=new Map();
    const skip=new Set([decor?.grove.group,decor?.fx,chosenRing]);
    if(!studio.visible){
      for(const {g,angle} of spans)walls.set(g,s=>s.whole||Math.cos(angle-s.bearing)<s.edge);
      if(decor?.parts.porch)walls.set(decor.parts.porch,s=>s.whole||Math.cos(s.bearing)<s.edge);
      if(fixtures)walls.set(fixtures,s=>s.whole||s.z> -3.9||Math.cos(s.bearing)>-.45);
      if(skylight)walls.set(skylight,s=>s.whole);
    }
    function add(o,goal,mask){obstacles.push(o);if(goal)goals.add(o);if(mask)masks.set(o,mask)}
    function visit(o,goal=false,mask){
      const wall=walls.get(o);
      if(!o.visible&&!wall||skip.has(o)||subject&&o.userData.name===subject)return;
      mask=wall||mask;
      goal||=o===landmark;
      if(o.isMesh&&o.layers.test(layers)&&!o.userData.sky&&!o.userData.shotDetail&&
        (Array.isArray(o.material)?o.material.some(solidInShot):solidInShot(o.material))){
        const g=o.geometry;
        if(!g.boundingSphere)g.computeBoundingSphere();
        if(!g.boundingBox)g.computeBoundingBox();
        if(o.isInstancedMesh){
          // Broad-phase once per instance. A whole forest or wall batch has a huge bounding sphere.
          for(let i=0;i<o.count;i++){
            o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld);
            if(!sphere.copy(g.boundingSphere).applyMatrix4(matrix).intersectsSphere(area))continue;
            const part=new T.Mesh(g,o.material);part.matrixWorld.copy(matrix);add(part,goal,mask);
          }
        }else if(sphere.copy(g.boundingSphere).applyMatrix4(o.matrixWorld).intersectsSphere(area)){
          add(o,goal,mask);
        }
      }
      for(const child of o.children)visit(child,goal,mask);
    }
    scene.updateMatrixWorld();
    for(const root of walls.keys())if(!root.visible)root.updateWorldMatrix(true,true);
    visit(scene);
    if(decor?.outside.visible)obstacles.push(...decor.grove.shotTrees(treeMask(latest),at,reach));
    return shotOcclusion(obstacles,goals,(cam,o)=>{
      const mask=masks.get(o);if(!mask)return true;
      const {x,y,z}=cam.position,indoors=Math.hypot(x,z)<6.7&&y<7;
      const abroad=!subject&&(Math.hypot(at.x,at.z)>8.6||distance>26);
      const bearing=subject||Math.hypot(pan.x,pan.z)>1?Math.atan2(x,z):Math.atan2(x-at.x,z-at.z);
      return mask({whole:indoors||abroad,bearing,edge:!indoors&&y>5.2?-.1:.15,z});
    });
  }
  function frameBody(name){
    if(!latest)return 'busy';
    const p=latest.people[name],avatar=people[name];
    if(!p||p.away||!avatar)return 'nothing';
    const size=latest.cast?.[name]?.look?.size||1,y=1.02*size+p.y-(p.crouch||0),at=vec(p.x,y,p.z),fov=36;
    const pos=vec(p.x+Math.sin(p.yaw)*4,y,p.z-Math.cos(p.yaw)*4);
    const aspect=width/height||1;
    setShot({pos,target:at,fov});
    view(latest,'Live',aspect);
    let points=bodies?.shotPoints(name);
    if(!points){
      if(avatar.root.userData.skipPose)avatar.update(p,heard?.(name));
      points=[avatar.head,avatar.torso,avatar.pelvis,...avatar.links.map(a=>a.palm)].map(o=>o.getWorldPosition(vec()));
    }
    const found=clearShot({target:at,points,distance:4,fov:aspect<1?fov*1.45:fov,aspect,azimuth:PI-p.yaw,elevation:0},shotSight(at,6,name));
    if(found)shot.pos.copy(found.pos);
    invalidate();return found?true:'blocked';
  }
  // Stage one root per frame. prepare() shares the loader's queued promise.
  const nextRoots=[];
  setShot.prepare=v=>{
    nextRoots.length=0;
    const part=v.station||({music:'piano',print:'fabricator',cook:'kitchen',draw:'board'})[v.k]||v.k||v.type;
    const fixture=decor?.parts[part];
    if(fixture?.traverse)nextRoots.push(fixture);
    for(const root of scene.children)if(root.userData.name&&
      (root.userData.name===v.name||v.cast.some(b=>b.n===root.userData.name)))nextRoots.push(root);
  };
  // Only a directed lens owns the focus plane. Keep automatic focus for
  // every other camera, including photographs taken by the residents.
  const autoFocus=light.focusDistance;
  light.focusDistance=(cam,q)=>{
    if(cam!==camera||mode!=='Live'||!Number.isFinite(shot.focus))return autoFocus(cam,q);
    return q.probe&&shot.blur?Math.max(.25,shot.focus):0;
  };
  light.focusStrength=cam=>cam===camera&&mode==='Live'&&shot.manual?(shot.blur||0):1;
  light.focusManual=cam=>cam===camera&&mode==='Live'&&shot.manual;
  // Free inspection changes the operator display only. A resident's JPEG
  // always uses the measured body transform and its own gaze direction.
  let eyeYaw=0,eyePitch=0,eyeZoom=1;
  const pan=vec(),panLimit=land.edge+6;
  let follow=null;
  // The camera keeps one resident in the middle, or looks at a place.
  function track(name){follow=name||null}
  function lookAt(x,z,far,y=0,angle){follow=null;pan.set(clamp(x-.42,-panLimit,panLimit),clamp(y,angle?-1.15:-1.05,14),clamp(z-.15,-panLimit,panLimit));if(far)distance=clamp(far,.85,land.edge*2.5);if(angle){azimuth=angle.yaw;elevation=angle.pitch}invalidate()}
  function goToLandmark(x,z,far){
    if(!latest)return 'busy';
    lookAt(x,z,far);
    const aspect=width/height||1,cam=view(latest,'Orbit',aspect),at=target.clone();
    const quarry=x===landmarks.quarry.x&&z===landmarks.quarry.z,points=landmarkShotPoints(at,quarry);
    const found=clearShot({target:at,points,distance,fov:cam.fov,aspect,azimuth,elevation},shotSight(at,distance+3,null,quarry?decor?.parts.quarry:null));
    if(!found)return 'blocked';
    azimuth=found.azimuth;elevation=found.elevation;return true;
  }
  // Moves over the ground as seen from the camera.
  function glide(right,forward,up=0){
    if(right||forward)follow=null;
    pan.x=clamp(pan.x+right*Math.cos(azimuth)-forward*Math.sin(azimuth),-panLimit,panLimit);pan.z=clamp(pan.z-right*Math.sin(azimuth)-forward*Math.cos(azimuth),-panLimit,panLimit);pan.y=clamp(pan.y+up,-1.05,14);
  }
  function saveObserverCamera(){ // bench
    const saved=[azimuth,elevation,distance,topScale,eyeYaw,eyePitch,eyeZoom,follow],position=pan.clone()
    return ()=>{[azimuth,elevation,distance,topScale,eyeYaw,eyePitch,eyeZoom,follow]=saved;pan.copy(position);invalidate()}
  }
  function resetCamera(){
    azimuth=studio.visible?PI:.047;
    elevation=studio.visible?.105:.4;
    distance=studio.visible?4.65:11.4;
    topScale=studio.visible?2.35:7.5;
    eyeYaw=eyePitch=0;eyeZoom=1;follow=null;pan.set(0,0,0);invalidate();
  }
  function adjustCamera(yaw=0,pitch=0,zoom=1,dx=0,dy=0){
    if(![yaw,pitch,zoom,dx,dy].every(Number.isFinite)||zoom<=0)return;
    if(mode==='Orbit'){
      azimuth+=yaw*RAD;
      elevation=clamp(elevation+pitch*RAD,.015,1.5);
      distance=clamp(distance*zoom,.85,land.edge*2.5);
      // Dragging slides the ground under the mouse.
      if(dx||dy)glide(dx,dy/Math.max(.35,Math.sin(elevation)));
    }else if(mode==='Top'){
      topScale=clamp(topScale*zoom,.8,land.edge+8);if(dx||dy)follow=null;pan.x+=dx+yaw*.035;pan.z-=dy+pitch*.05;
    }else{
      eyeYaw+=yaw*RAD;eyePitch=clamp(eyePitch+pitch*RAD,-1.48,1.48);
      eyeZoom=clamp(eyeZoom*zoom,.43,1.48);
    }
    pan.x=clamp(pan.x,-panLimit,panLimit);pan.z=clamp(pan.z,-panLimit,panLimit);
    invalidate();
  }
  const focus=vec(),before=vec(),walkEye=vec(),stepFeet=vec(),stepMotion={};
  const stepTerrain=(x,y,z)=>!!latest&&solidAt(latest,x,y,z)
  const stepInstances=o=>!!o.userData.thingIds||o.count<=28&&o.castShadow&&o.frustumCulled;
  let stepInside=false,stepWalking=false,stepActive=false,stepObjects=[],stepCache,stepPractice,stepStage;
  const stepExcluded=new WeakSet([decor?.fx,decor?.heavens?.root,buildGrid,...props.map(([,p])=>p.shade)].filter(Boolean))
  const stepEgg=new Set(egg)
  function stepObstacles(practice,stage){
    if(!stepCache)stepCache=stepObstacleCache(scene,o=>!o.isSkinnedMesh&&!o.userData.sky&&o.material!==shadeMat&&o.material!==ringMat&&o.material!==ghostMat&&(!o.isInstancedMesh||stepInstances(o)),
      o=>stepExcluded.has(o)||stepPeople.has(o)||o===studio&&!stepPractice||stepPractice&&stepEgg.has(o)||o.name==='Terrace stage'&&!stepStage);
    if(practice!==stepPractice||stage!==stepStage){stepPractice=practice;stepStage=stage;stepCache.invalidate()}
    for(const [id,{g}] of props){
      const excluded=!g.visible||heldBy.get(id)==='You';
      if(excluded!==stepExcluded.has(g)){
        if(excluded)stepExcluded.add(g);else stepExcluded.delete(g)
        stepCache.invalidate()
      }
      if(!excluded)g.updateWorldMatrix(true,true)
    }
    return stepCache.get()
  }
  const countCrowd=sceneCrowdCounter(options.exactCrowd===true)
  function view(s,chosen,aspect,capture=false,dt=0,aimEye){
    const practice=practiceOnly||!!s.practiceRoom,free=chosen==='Live',top=chosen==='Top',scoped=chosen==='Scope'&&!!s.scope;
    // The opaque backdrop hides the room. Leave the open-air shot and eye cameras intact.
    const screened=free&&shot.kind==='Stage'&&s.stage?.active&&s.stage.backdrop!=='open';
    // Keep the nested desk lights in the render list when switching to the lens.
    if(decor)decor.room.visible=!practice&&!screened;for(const o of [bench,table,skylight,plants,fixtures,tray])if(o)o.visible=!scoped&&!practice&&!screened;
    const who=chosen==='Walk'?'You':chosen,own=s.people[who]&&!s.people[who].away;
    const stepping=useStepCamera(chosen,capture,thirdPerson&&stepInside,s.people.You);
    let showStepBody=false;
    if(!capture){stepWalking=useStepCamera(chosen,false,stepInside,s.people.You);stepActive=false;if(!stepping)stepMotion.length=undefined}
    const orbit=!top&&!own||free;
    const main=s.people.Leo||Object.values(s.people)[0];
    if(follow&&!capture&&s.people[follow]&&!s.people[follow].away){
      easeFollow(pan,s.people[follow],dt);
    }
    if(practice&&main)target.set(main.x,main.y+.94,main.z);
    else target.set(.42,1.15,.15);
    target.add(pan);
    const cam=top?overhead:capture?eye:camera;
    if(cam===camera){
      cam.near=free&&shot.kind==='Stage'?shot.near:.04;
      cam.far=screened?shot.pos.distanceTo(shot.target)+6.5:480;
    }
    if(top){
      const scale=topScale/Math.min(1,aspect);
      Object.assign(cam,{left:-scale*aspect,right:scale*aspect,top:scale,bottom:-scale});
      const x=practice?target.x:pan.x,z=practice?target.z:pan.z;
      cam.position.set(x,40,z);cam.up.set(0,0,-1);cam.lookAt(x,0,z);
    }else if(capture&&chosen==='Phone'){
      cam.aspect=aspect;phones.camera(cam,s,capture.name,capture.phone)
    }else if(scoped){
      // What stands in front of the lens. The Egg itself is not in the way.
      const a=s.scope.az*RAD,h=clamp(s.scope.alt,-30,89.9)*RAD;cam.aspect=aspect;cam.fov=s.scope.fov/Math.min(1,aspect)*1.06;cam.position.set(5.6,s.scope.alt>2?1.6:2.2,-.75);cam.rotation.set(h,-a,0,'YXZ');
    }else if(free){
      const vertical=shot.type?1:1.45;
      cam.aspect=aspect;cam.fov=aspect<1?Math.min(80,shot.fov*vertical):shot.fov;cam.position.copy(shot.pos);cam.lookAt(shot.target);
    }else if(orbit){
      const radius=distance*Math.cos(elevation);
      cam.aspect=aspect;
      cam.fov=Math.max(33,T.MathUtils.radToDeg(2*Math.atan(.537/aspect)));
      cam.position.set(radius*Math.sin(azimuth),distance*Math.sin(elevation),radius*Math.cos(azimuth)).add(target);
      cam.position.y=Math.max(.12,cam.position.y);cam.lookAt(target);
    }else{
      const p=s.people[who];
      cam.aspect=aspect;cam.fov=70*(capture?1:eyeZoom);
      cam.position.copy(eyePoint(s,who,bodies?.eyes(who,cam.position)));
      const {yaw,pitch}=gazeAngles(p,cam.position);
      cam.rotation.set(clamp(pitch+(capture?0:eyePitch),-1.55,1.55),-yaw-(capture?0:eyeYaw),0,'YXZ');
      if(chosen==='Walk'&&!capture)walkEye.copy(cam.position);
      if(stepping){
        stepObjects=stepObstacles(practice,!!s.stage?.active);
        showStepBody=stepCamera(cam,walkEye,stepObjects,{feet:stepFeet.set(p.x,p.y,p.z),bodyScale:people.You?.size,motion:stepMotion,dt,solid:stepTerrain})
        stepActive=showStepBody;
      }
    }
    if(scoped)focus.set(5.6+Math.sin(s.scope.az*RAD)*25,0,-.75-Math.cos(s.scope.az*RAD)*25);else if(free)focus.copy(shot.target);else if(orbit)focus.copy(target);else if(top)focus.set(cam.position.x,0,cam.position.z);else focus.set(s.people[who].x,0,s.people[who].z);
    // A flight high above the valley needs enough depth precision to separate
    // paving from paint. Keep the close camera's near plane for eye-level shots.
    if(cam===camera&&!screened&&cam.position.y>34)cam.near=Math.max(cam.near,(cam.position.y-34)*.26)
    aimEye?.(cam)
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const indoors=Math.hypot(cam.position.x,cam.position.z)<6.7&&cam.position.y<7,bearing=free||Math.hypot(pan.x,pan.z)>1?Math.atan2(cam.position.x,cam.position.z):azimuth;
    // From outside, the near side of the shell opens. A look at the land shows the whole Egg.
    const operatorOrbit=orbit&&!free&&!capture&&!scoped
    const abroad=operatorOrbit&&(Math.hypot(target.x,target.z)>8.6||distance>26);
    const whole=!!capture||scoped||!orbit||indoors||abroad||free&&shot.kind==='Valley',high=orbit&&!indoors&&cam.position.y>5.2;
    const wallVisible=!practice&&!top&&!scoped&&!screened;
    closed=wallVisible&&whole;
    for(const {g,angle} of spans)g.visible=wallVisible&&(whole||Math.cos(angle-bearing)<(high?-.1:.15));
    // Door, glass and wall clock belong to the front wall.
    if(decor?.parts.porch)decor.parts.porch.visible=!practice&&!top&&(whole||Math.cos(bearing)<(high?-.1:.15));
    if(fixtures)fixtures.visible=fixtures.visible&&(whole||cam.position.z> -3.9||Math.cos(bearing)>-.45);
    if(skylight)skylight.visible=skylight.visible&&!top&&whole;
    decor?.view(free?shot.kind:abroad?'Valley':chosen,indoors,cam);
    stageView.update(s,cam,free&&shot.kind==='Stage',!!practice);
    chosenRing.visible=false;
    const flash=Object.values(s.people).map(p=>p.teleportEffect).filter(q=>q&&q.until>s.time).at(-1)
    for(const [i,ring] of teleportRings.entries()){
      const at=flash?.[i?'to':'from'];ring.visible=!!at
      if(at)ring.position.set(at.x,at.y+.03,at.z)
    }
    if(decor)decor.fx.visible=!practice;
    const entries=Object.entries(people),crowd=countCrowd(cam,entries)
    for(const [name,{head,root,tag,throat,shadow,stepHeadReady}] of entries){
      const p=s.people[name];
      if(!p||p.away||(practice&&name!=='Leo'))continue;
      const forward=(p.x-target.x)*Math.sin(azimuth)+(p.z-target.z)*Math.cos(azimuth);
      const tangent=(p.x-target.x)*Math.cos(azimuth)-(p.z-target.z)*Math.sin(azimuth);
      const blocks=operatorOrbit&&follow!==name&&name==='You'&&forward>1.8&&Math.abs(tangent)<1.2&&elevation<.55&&distance<10.5;
      // Nobody fills the whole picture when they stand right in front of your nose.
      const stepBody=name==='You'&&stepBodyVisible(showStepBody,stepHeadReady===true||bodies?.ready(name));
      root.visible=!blocks&&!(chosen==='Walk'&&name!=='You'&&Math.hypot(p.x-cam.position.x,p.z-cam.position.z)<.62)&&!(stepping&&name==='You'&&!stepBody);head.visible=throat.visible=orbit||top||who!==name||capture==='device'||stepBody;
      bodies?.view(name,people[name],cam,{head:head.visible,many:crowd,stepBody});arena.head(name,head.visible&&root.visible);
      if(blocks)shadow.visible=false;
      tag.visible=!practice&&!capture&&(top||orbit)&&!blocks&&s.show?.names!==false&&!(free&&(options.tags===false||shot.kind==='Valley'||shot.kind==='Stage'));
      if(chosenName===name&&!capture&&(top||orbit)&&!free){chosenRing.visible=true;chosenRing.position.set(p.x,p.y+.025,p.z)}
      if(top){
        tag.position.z=p.z-.48;
        const k=.052*topScale;tag.scale.set(k*tag.userData.ratio,k,1);
      }else{
        // Far away the name stays readable, so nobody gets lost on the open land.
        const far=cam.position.distanceTo(tag.position),k=.209*(free?.68:1)*clamp(far/11,Math.min(1,.28+far*.16),4.2);tag.scale.set(k*tag.userData.ratio,k,1);
      }
    }
    return cam;
  }
  // Ignore the simulation clock and chat traffic for idle frames. A resident
  // can keep thinking without making the GPU redraw the same image at 60 Hz.
  let prevFrame,prevLines,prevPaint;
  let probe,displayed=null,observed=null,serial=0;
  const relief=clothingPreview();
  let variant='B',displayedVariant='B',displayedOwner=null;
  function invalidate(){
    options.redraw?.();
    clearFrame();
  }
  function clearFrame(){
    prevFrame=undefined;
    displayed=observed=null;
    probe?.stale();
  }
  if(practiceOnly)picture.ready.then(invalidate);
  let waitingForPaint=false;
  function compare(name){
    variant=name==='B'||name==='C'?name:'A';
    invalidate();
  }
  function matchDrag(pitch){
    // Reproduce reported viewer offsets only. No body or joint command.
    eyeYaw=0;eyePitch=(pitch===53.7?53.7:-44.7)*RAD;eyeZoom=1;
    invalidate();
  }
  // Local viewer only. The probe sees the same camera and already-posed geometry.
  probe=makeProbe?.({gl,scene,canvas,people,objects,prepare:picture.prepare,
    room:{floor,podium,spans,fixtures,tray,bench,table,plants,skylight},
    invalidate,resetCamera,matchDrag,compare});
  function signature(s,chosen){
    const v=[chosen,!!s.practiceRoom,!!s.creative,!!s.scenery,azimuth,elevation,distance,topScale,pan.x,pan.y,pan.z,eyeYaw,eyePitch,eyeZoom,s.lines?.length,s.lines?.at(-1),
      s.paint?.length,JSON.stringify(s.paint?.at(-1)),s.caption?.id,s.caption?.elapsed,s.paused,lifelike(s),JSON.stringify(s.cast?.Leo?.look)];
    for(const p of Object.values(s.people)){
      v.push(p.x,p.y,p.z,p.yaw,p.pitch,p.crouch,p.walk,p.speaking,p.held,p.heldLeft,p.belt,p.pocket,
        p.hand?.x,p.hand?.y,p.hand?.z,p.left?.x,p.left?.y,p.left?.z,p.sitProgress,p.seated,
        p.action?.op,p.lower?.bend,JSON.stringify(p.seatContact),JSON.stringify(p.joints),JSON.stringify(p.feet),JSON.stringify(p.elbows),JSON.stringify(p.knees),
        JSON.stringify(p.face),JSON.stringify(p.motor),JSON.stringify(p.jointPreview));
    }
    for(const p of Object.values(s.items))v.push(p.x,p.y,p.z);
    v.push(s.clothPanel?.rev)
    return v.join('|');
  }
  // At survey altitude a chair can be less than two pixels across. Skip
  // tiny interior meshes for the beauty pass, retaining lights and all exterior work.
  const distant=[]
  function reduceInterior(camera,draw){
    if(!decor||camera.position.y<90||!camera.isPerspectiveCamera)return draw()
    const pixel=camera.position.y*Math.tan(camera.fov*Math.PI/360)*2/canvas.height
    if(pixel<.12)return draw()
    decor.room.traverseVisible(m=>{
      if(!m.isMesh||m.isInstancedMesh||m.isSkinnedMesh||m.children.length)return
      const g=m.geometry
      if(!g.boundingSphere)g.computeBoundingSphere()
      if(g.boundingSphere.radius*m.matrixWorld.getMaxScaleOnAxis()<pixel*3.5){
        distant.push(m);m.visible=false
      }
    })
    try{return draw()}finally{
      for(const m of distant)m.visible=true
      distant.length=0
    }
  }
  const screen=viewport(canvas,options.redraw||((state,chosen)=>{invalidate();render(state,chosen)}))
  const viewer={picture,viewportSize:screen.size}
  function syncViewport(){const size=screen.sync();invalidate();return size}
  function render(state,chosen='Orbit',dt=0,onFoot=false,observe=null){
    if(!screen.frame(state,chosen)||!picture.due())return
    const {width:w,height:h}=screen.size
    const resized=viewerBuffer(viewer,options.ratio||1.65,options.pixels||3200000)
    if(mode!==chosen)picture.changeView()
    if(mode!==chosen){eyeYaw=eyePitch=0;eyeZoom=1}
    const key=decor?'live '+(++serial):signature(state,chosen);
    if(!decor&&!resized&&(!observe||observed)&&w===width&&h===height&&key===prevFrame&&state.lines===prevLines&&state.paint===prevPaint){
      // Only publish after the next animation tick agrees that the rendered
      // scene is still current. Continuous motion keeps measurements disabled.
      if(displayed)probe?.confirm(displayed);
      return;
    }
    clearFrame();
    width=w;height=h;
    mode=chosen;latest=state;stepInside=onFoot;clock.alive=!state.paused;clock.dt=clock.alive?dt:0;clock.t+=clock.dt;sync(state);
    lastCam=view(state,mode,w/h,false,dt);
    animals?.update(state.wildlife,state.time,lastCam.position,practiceOnly||state.practiceRoom)
    weather.update(state,dt);
    decor?.animate(state,Math.min(.1,dt),clock.t,focus,mode==='Top'?topScale*1.6:mode==='Live'?shot.pos.distanceTo(shot.target):mode==='Orbit'?distance:9,lastCam,mode==='Scope'?state.scope?.fov||0:0);
    light.set({s:state,focus,closed,practice:practiceOnly||state.practiceRoom,lens:mode==='Scope',shot:mode==='Live'?shot:null});
    if(!options.bubbles||options.bubbles(state)){
      speech(state,(mode==='Top'||lastCam===camera)&&!(mode==='Live'&&(shot.kind==='Valley'||shot.kind==='Stage')));
    }else speechEdge(null);
    const who=chosen==='Walk'?'You':chosen;
    displayedVariant=variant;
    displayedOwner=variant!=='A'&&state.people[who]&&!bodies?.ready(who)?people[who]:null;
    // Turn the actual render selection into a one-use object shared by the
    // ID pass, presentation and readback. Never infer it from a button label.
    const ticket=Object.freeze({
      number:++serial,variant:displayedVariant,chosen,key,w,h,
      width:canvas.width,height:canvas.height,
      current:()=>displayed===ticket&&variant===ticket.variant&&mode===chosen&&
        w===canvas.clientWidth&&h===canvas.clientHeight&&canvas.width===ticket.width&&canvas.height===ticket.height&&
        state.lines===prevLines&&state.paint===prevPaint&&key===signature(state,chosen)
    });
    const presented=observe&&((renderList,rectangle)=>observe((cost,labelWork)=>{
      const eye=chosen!=='Live'&&chosen!=='Top'&&!(chosen==='Scope'&&state.scope)&&
        state.people[who]&&!state.people[who].away?who:null;
      const viewport=rectangle();
      const current=()=>displayed===ticket&&canvas.width===ticket.width&&canvas.height===ticket.height&&
        Object.entries(rectangle()).every(([key,value])=>viewport[key]===value);
      const list=renderList();
      observed=renderedObserverPicture({items:[...list.opaque,...list.transmissive,...list.transparent],
        cam:lastCam,people,bodies,eye,viewport,current,cost,labelWork});
    }));
    const drawn=relief.during(displayedOwner,lastCam,displayedVariant,()=>
      probe?.draw(lastCam,state,chosen,eyeYaw,eyePitch,eyeZoom,ticket)||
      reduceInterior(lastCam,()=>presented?picture.render(scene,lastCam,dt,null,presented):picture.render(scene,lastCam,dt)));
    if(!decor&&!waitingForPaint&&picture.info().preparing){
      waitingForPaint=true;
      picture.settled().then(()=>{waitingForPaint=false;invalidate()});
    }
    displayed=ticket;
    prevFrame=key;prevLines=state.lines;prevPaint=state.paint;
    return drawn;
  }
  // Render directly into isolated framebuffers. The display never enters their image.
  const frame=keep(new T.WebGLRenderTarget(512,360,{samples:0,colorSpace:T.SRGBColorSpace}));
  let momentAt
  const buffer=new Uint8Array(512*360*4),out=document.createElement('canvas');
  out.width=512;out.height=360;
  // Reading a canvas back from the graphics card waits for all its work, also for new shaders. Keep these in main memory.
  const ctx=out.getContext('2d',{willReadFrequently:true}),pixels=ctx.createImageData(512,360);
  const eyeSurfaces=new Map()
  function eyeSurface(size){
    if(eyeSurfaces.has(size))return eyeSurfaces.get(size)
    const layout=eyeLayout(size),target=keep(new T.WebGLRenderTarget(layout.view.w,layout.view.h,{samples:0,colorSpace:T.SRGBColorSpace}))
    const canvas=document.createElement('canvas');canvas.width=layout.view.w;canvas.height=layout.view.h
    const viewContext=canvas.getContext('2d',{willReadFrequently:true}),viewPixels=viewContext.createImageData(layout.view.w,layout.view.h)
    const image=document.createElement('canvas');image.width=layout.width;image.height=layout.height
    const surface={layout,target,canvas,viewContext,viewPixels,image,context:image.getContext('2d',{alpha:false,willReadFrequently:true})}
    eyeSurfaces.set(size,surface)
    return surface
  }
  function eyePixels(surface,bytes){
    const {view}=surface.layout,{viewContext,viewPixels}=surface
    for(let y=0;y<view.h;y++)viewPixels.data.set(bytes.subarray(y*view.w*4,(y+1)*view.w*4),(view.h-1-y)*view.w*4)
    viewContext.putImageData(viewPixels,0,0)
  }
  // A place in the world as a place in the picture, from 0 to 1. Nothing when it is behind the camera.
  const spotIn=vec();
  function project(x,y,z,cam=lastCam){if(!cam)return null;spotIn.set(x,y,z).applyMatrix4(cam.matrixWorldInverse);if(spotIn.z>-.2)return null;spotIn.applyMatrix4(cam.projectionMatrix);return {x:(spotIn.x+1)/2,y:(1-spotIn.y)/2}}
  // The outline of a free shape before the host puts it down.
  const plan=new T.LineSegments(keep(new T.EdgesGeometry(cube)),wireMat),planFill=new T.Mesh(cube,ghostMat);plan.add(planFill);plan.visible=false;plan.matrixAutoUpdate=false;scene.add(plan);
  function sketch(f){
    plan.visible=!!f;if(!f)return;const {R}=frameOf(f);ghostMat.color.set('#f4b942');
    plan.matrix.set(R[0]*f.w,R[1]*f.h,R[2]*f.d,f.x,R[3]*f.w,R[4]*f.h,R[5]*f.d,f.y,R[6]*f.w,R[7]*f.h,R[8]*f.d,f.z,0,0,0,1);plan.matrixWorldNeedsUpdate=true;
  }
  // What a resident knows about the things in view stands next to them in the picture.
  function note(camera,tags,corner){
    ctx.font='600 13px "Segoe UI",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';const used=[];
    for(const q of tags){
      const p=project(q.x,q.y,q.z,camera);if(!p||p.x<.04||p.x>.96||p.y<.05||p.y>.95)continue;
      const words=q.name+' '+(q.d<10?q.d.toFixed(1):Math.round(q.d))+' m',w=ctx.measureText(words).width+10,x=Math.max(w/2+2,Math.min(510-w/2,p.x*512));let y=Math.max(30,p.y*360);
      for(const u of used)if(Math.abs(u[0]-x)<(u[2]+w)/2&&Math.abs(u[1]-y)<19)y=u[1]+19;if(y>350)continue;
      used.push([x,y,w]);ctx.fillStyle='rgba(12,24,30,.72)';ctx.fillRect(x-w/2,y-9,w,18);ctx.fillStyle=q.kind==='person'?'#ffe2a0':'#eafff8';ctx.fillText(words,x,y+.5);
    }
    ctx.textAlign='left';ctx.fillStyle='rgba(12,24,30,.72)';const w=ctx.measureText(corner).width+12;ctx.fillRect(0,0,w,20);ctx.fillStyle='#fff';ctx.fillText(corner,6,10.5);
  }
  // Puts the world in front of the chosen eyes and hands them to `draw`. Nothing on screen changes.
  function behind(s,name,scope,tags,draw,aspect=512/360){
    if(!Object.hasOwn(s.people,name))throw Error('Unknown eye position');
    clock.alive=false;clock.dt=0;sync(s);
    const before=gl.getRenderTarget(),me=s.people[name],near=eye.near;
    if(said.sprite)said.sprite.visible=false;
    ghost.visible=plan.visible=false;
    // Through the telescope the picture is round and shows exactly the chosen field.
    const lens=scope?.phone?{name,phone:scope.phone}:tags?.optic?'device':true
    const as=scope?.phone?'Phone':scope?'Scope':name
    try{
      const peer=me.face?.gaze?.peer,at=peer&&bodies?.eyes(peer,vec());
      const camera=view(s,as,aspect,lens,0,cam=>aimSceneEye(cam,scope,tags,s.minds?.[name]?.fixation?.zoom,at))
      if(scope?.phone||tags?.optic)focus.set(camera.position.x,0,camera.position.z)
      animals?.update(s.wildlife,s.time,camera.position,practiceOnly||s.practiceRoom)
      const scenery=dt=>decor?.animate(s,dt,s.time,focus,11,camera,scope?.fov||0)
      scenery(.1)
      // Later panorama tiles rotate in place. Rebuild directional batches
      // for each turn without advancing the display clock or simulation.
      function turn(){
        scenery(0)
        const entries=Object.entries(people),many=countCrowd(camera,entries)
        for(const [n,avatar] of entries)if(avatar.root.visible)
          bodies?.view(n,avatar,camera,{head:avatar.head.visible,many})
      }
      weather.update(s,0);
      light.set({s,focus,closed:!!closed&&!tags?.optic,practice:practiceOnly||s.practiceRoom,lens:!!scope});
      // The local viewer's comparison controls and drag never enter a decision.
      // Hold the same B mesh substitutions across JPEG and depth label passes.
      return relief.during(bodies?.ready(name)?null:people[name],camera,'B',()=>draw(camera,turn));
    }finally{
      eye.near=near
      gl.setRenderTarget(before);
      const display=stepWalking&&latest||s;if(display!==s)sync(display);
      lastCam=view(display,mode,width/height||1);
      invalidate();
    }
  }
  // A promise while something in view still has to be prepared, otherwise nothing.
  function focusEyes(s,name,scope,tags){
    const {view}=eyeLayout(s.settings?.eyes)
    const aspect=scope?.phone||tags?.view==='moment'?512/360:view.w/view.h
    return behind(s,name,scope,tags,(camera,turn)=>{
      const yaw=camera.rotation.y
      for(let i=0;i<(tags?.view==='around'?4:1);i++){
        if(i){
          camera.rotation.set(0,yaw-i*PI/2,0,'YXZ')
          camera.updateMatrixWorld()
          turn()
        }
        const wait=picture.focus(scene,camera)
        if(wait)return wait
      }
    },aspect)
  }
  // With `later` the picture comes as a promise. Without it the page waits for the card in this step.
  function capture(s,name,scope,tags,later){
    const result=takePicture(s,name,scope,tags,later,false)
    return result?.then?result.then(q=>q?.image):result?.image
  }
  function captureResult(s,name,scope,tags,later){
    return takePicture(s,name,scope,tags,later,!options.eyes)
  }
  function takePicture(s,name,scope,tags,later,track){
    const momentRequest=tags?.view==='moment',phoneRequest=!!scope?.phone,size=eyeSize(s.settings?.eyes)
    const surface=momentRequest||phoneRequest?null:eyeSurface(size),layout=surface?.layout
    const aspect=momentRequest||phoneRequest?512/360:layout.view.w/layout.view.h
    return behind(s,name,scope,tags,(camera,turn)=>{
      if(tags?.view==='moment'){
        if(tags.sample&&!tags.urgent&&picture.linking(scene,camera)){
          picture.focus(scene,camera)?.catch(()=>{})
          return undefined
        }
        const now=performance.now(),elapsed=momentAt===undefined?30:(now-momentAt)/1000
        momentAt=now
        picture.render(scene,camera,elapsed,frame)
        const bytes=new Uint8Array(512*360*4)
        return readEyeTile(gl,frame,bytes,{later:true,track}).then(reads=>{
          for(let y=0;y<360;y++)pixels.data.set(bytes.subarray(y*2048,(y+1)*2048),(359-y)*2048)
          ctx.putImageData(pixels,0,0)
          return {image:out.toDataURL('image/jpeg',.88),tiles:[{reads}]}
        })
      }
      if(scope?.phone){
        picture.render(scene,camera,1/60,frame)
        const reads=readEyeTile(gl,frame,buffer,{track})
        for(let y=0;y<360;y++)pixels.data.set(buffer.subarray(y*2048,(y+1)*2048),(359-y)*2048)
        ctx.putImageData(pixels,0,0)
        return {image:out.toDataURL('image/jpeg',.83),tiles:[{reads}]}
      }
      if(!phoneRequest&&tags?.view&&(!scope||tags.view==='telescope')){
        const zoom=tags.zoom??s.minds?.[name]?.fixation?.zoom??1
        const request={...tags,zoom,width:layout.view.w,height:layout.view.h,frameInfo:{...eyeInfo(s,name),zoom},frameSize:size}
        let first=true
        const panels=tags.view==='around'?{render(...args){
          if(!first)turn()
          first=false
          return picture.render(...args)
        }}:picture
        // Readback yields to the display. Re-enter the resident view for a redraw
        // so its head choice, lighting and scenery match the first capture.
        const redraw=track?(saved,target)=>behind(s,name,scope,tags,(cam,turn)=>{
          cam.copy(saved);cam.updateMatrixWorld();turn()
          picture.render(scene,cam,0,target)
        },aspect):undefined
        return captureField(gl,scene,panels,camera,request,surface.target,{worker:!track,redraw})
      }
      picture.render(scene,camera,1/60,surface.target)
      const bytes=new Uint8Array(layout.view.w*layout.view.h*4)
      const info=eyeInfo(s,name)
      const finish=reads=>{
        eyePixels(surface,bytes)
        if(scope){surface.viewContext.fillStyle='#000';surface.viewContext.beginPath();surface.viewContext.rect(0,0,layout.view.w,layout.view.h);surface.viewContext.arc(layout.view.w/2,layout.view.h/2,layout.view.h/2-2,0,TAU,true);surface.viewContext.fill('evenodd')}
        paintEyeFrame(surface.context,surface.canvas,info,size)
        return {image:surface.image.toDataURL('image/jpeg',.88),tiles:[{reads}]}
      }
      const reads=readEyeTile(gl,surface.target,bytes,{later,track})
      return later?reads.then(finish):finish(reads)
    },aspect)
  }
  const ray=new T.Raycaster(),input=new AbortController(),at2=new T.Vector2();ray.layers.enable(1);
  let pointer;
  const listen=(event,handler)=>canvas.addEventListener(event,handler,{signal:input.signal,passive:false});
  listen('webglcontextlost',invalidate);
  listen('webglcontextrestored',invalidate);
  window.addEventListener('resize',invalidate,{signal:input.signal});
  function aimNdc(x,y){ray.setFromCamera(at2.set(x,y),lastCam)}
  function aim(e){
    const bounds=canvas.getBoundingClientRect();
    if(stepWalking)stepAim(ray,lastCam);
    else aimNdc((e.clientX-bounds.left)/bounds.width*2-1,1-(e.clientY-bounds.top)/bounds.height*2);
    return bounds;
  }
  // The ticket belongs to the beauty pass. Captures and eye renders cannot replace it.
  function observerPicture(){
    if(!observed?.current())return null;
    return observed;
  }
  const reachable=hit=>!stepActive||hit&&stepReach(walkEye,hit.point,stepObjects,stepTerrain,ray.ray)?hit:null;
  // The block cell or the spot on the ground under the mouse. Cheap enough for every movement.
  function beneath(e){
    if(!lastCam||!decor)return null;
    aim(e);return reachable(groundHit());
  }
  function groundHit(){
    if(!decor)return null;
    const {origin:o,direction:d}=ray.ray,hit=decor.wild.blocks.hit(o,d,land.edge*3),flat=d.y<-1e-4?-o.y/d.y:Infinity;
    // Free shapes: walk along the line of sight until it is inside one of them.
    if(latest?.forms?.length){
      const far=Math.min(land.edge*3,flat,hit&&!hit.ground?hit.t:Infinity);let step=.12;
      for(let t=.2;t<far;t+=step){const x=o.x+d.x*t,y=o.y+d.y*t,z=o.z+d.z*t;if(y>42)continue;const f=formAt(latest,x,y,z);if(f){let a=t-step;for(let k=0;k<5;k++){const m=(a+t)/2;if(formAt(latest,o.x+d.x*m,o.y+d.y*m,o.z+d.z*m))t=m;else a=m}const point=o.clone().addScaledVector(d,a);return {kind:'form',id:f.id,form:f,cell:null,next:[Math.floor(point.x*2),Math.max(0,Math.floor(point.y*2)),Math.floor(point.z*2)],far:t,point}}}
    }
    if(hit&&!hit.ground&&hit.t<=flat+.02)return {kind:'block',cell:hit.cell,next:hit.next,far:hit.t,point:o.clone().addScaledVector(d,hit.t)};
    if(!Number.isFinite(flat)||flat>land.edge*3)return null;
    const point=o.clone().addScaledVector(d,flat);return {kind:'ground',cell:null,next:[Math.floor(point.x*2),0,Math.floor(point.z*2)],far:flat,point};
  }
  // Whatever is under the mouse: a resident, a gadget, a loose thing, a board, a block or the ground.
  function pick(e){
    if(!lastCam)return null;
    const bounds=aim(e),under=groundHit(),candidates=[];
    // Refresh the simple picking proxies only when the host actually clicks.
    for(const [name,avatar] of Object.entries(people))if(avatar.root.visible&&bodies?.ready(name)){
      avatar.update(latest.people[name],heard?.(name));avatar.root.updateMatrixWorld(true);
    }
    scene.traverseVisible(m=>{if(stepWalking){for(let q=m;q;q=q.parent)if(q===people.You?.root)return}if(!m.isSkinnedMesh&&(m.isSprite&&m.userData.name||m.isMesh&&(!m.isInstancedMesh||m.userData.thingIds||stepActive&&stepInstances(m)))&&m.material!==shadeMat&&m.material!==ringMat&&m.material!==ghostMat&&!m.userData.sky)candidates.push(m)});
    const first=relief.during(displayedOwner,lastCam,displayedVariant,()=>ray.intersectObjects(candidates,false)[0]);
    const chip=samples?.pick(ray);
    if(chip&&chip.distance<=(first?.distance??Infinity)+.001&&chip.distance<(under?.far??Infinity))return reachable(chip);
    if(first&&(!under||(stepActive?first.distance<=under.far+.001:under.kind==='ground'||first.distance<under.far))){
      const o=first.object,data=o.userData;
      if(data.name&&people[data.name])return reachable({kind:'resident',name:data.name,point:first.point,body:o.isMesh===true});
      if(data.thing||data.thingIds)return reachable({kind:'thing',id:data.thing||data.thingIds[first.instanceId],point:first.point,next:under?.next});
      for(const [id,{g}] of Object.entries(objects)){let q=o;while(q&&q!==g)q=q.parent;if(q)return reachable({kind:'item',id,point:first.point,next:under?.next})}
      if(data.board)return reachable({kind:'board',id:data.board,uv:first.uv,point:first.point});
      if((stepWalking||under?.kind==='ground')&&first.point.y>.12){
        const normal=first.face?.normal?.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(o.matrixWorld)),support=supportUnder(latest,first,normal,furnitureRoots);
        if(stepWalking&&(stepActive||support||!under))return reachable({kind:'scenery',point:first.point,next:under?.next,...(support?{support}:{})});
        if(under?.kind==='ground')return {kind:'scenery',point:under.point,next:under.next,...(support?{support}:{})};
      }
      if(stepActive&&under&&first.distance<under.far-.02)return null;
    }
    if(stepActive)return reachable(under);
    // Seen from far above, an entire person can be smaller than a fingertip.
    let nearest=18,name=null;
    for(const [key,o] of Object.entries(people)){
      if(!o.root.visible)continue;
      const v=o.root.position.clone().project(lastCam),gap=Math.hypot((v.x+1)*bounds.width/2+bounds.left-e.clientX,(1-v.y)*bounds.height/2+bounds.top-e.clientY);
      if(gap<nearest){nearest=gap;name=key}
    }
    return name?{kind:'resident',name,point:people[name].root.position.clone()}:under;
  }
  const observerEvent=options.observerEvent
  listen('contextmenu',e=>{if(observerEvent?.(e))return;e.preventDefault()});
  listen('pointerdown',e=>{
    if(observerEvent?.(e))return;
    if(e.button>2)return;
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,px:e.clientX,py:e.clientY,button:e.button,pan:e.shiftKey||e.button>0,moved:false,at:e.timeStamp,plain:!e.ctrlKey&&!e.altKey&&!e.metaKey};
    canvas.setPointerCapture(e.pointerId);
  });
  listen('pointermove',e=>{
    if(observerEvent?.(e))return;
    if(pointer?.id!==e.pointerId){if(!pointer)options.hover?.(e);return}
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    if(Math.hypot(dx,dy)>4)pointer.moved=true;
    if(!pointer.moved)return;
    const x=e.clientX-pointer.px,y=e.clientY-pointer.py;
    pointer.px=e.clientX;pointer.py=e.clientY;
    if(mode!=='Orbit'&&mode!=='Top')adjustCamera(x*.22,y*-.22);
    else if(pointer.pan||mode==='Top'){
      const scale=(mode==='Top'?2*topScale:distance*.65)/Math.max(1,canvas.clientHeight);
      adjustCamera(0,0,1,-x*scale,y*scale);
    }else adjustCamera(x*-.34,y*.29);
  });
  listen('pointercancel',e=>{if(observerEvent?.(e))return;pointer=null});
  listen('lostpointercapture',e=>{if(observerEvent?.(e))return;if(options.observerActive?.()&&pointer?.id===e.pointerId)pointer=null});
  listen('pointerup',e=>{
    if(observerEvent?.(e))return;
    if(pointer?.id!==e.pointerId)return;
    const {moved,button,pan,at,x,y,plain}=pointer;pointer=null;
    if(!lastCam||moved)return;
    const bounds=canvas.getBoundingClientRect();
    if(probe?.pick((e.clientX-bounds.left)/bounds.width,(e.clientY-bounds.top)/bounds.height))return;
    const short=plain&&!pan&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.timeStamp-at<=500&&Math.hypot(e.clientX-x,e.clientY-y)<=4;
    onPick?.(pick(e),{button,short,shift:e.shiftKey,ctrl:e.ctrlKey,x:e.clientX,y:e.clientY});
  });
  listen('wheel',e=>{
    if(observerEvent?.(e))return;
    e.preventDefault();
    const f=Math.exp(clamp(e.deltaY,-200,200)*.0013);
    adjustCamera(0,0,f);
  });
  function dispose(){
    if(disposed)return
    disposed=true
    screen.dispose()
    disposeLamps(scene)
    arena.dispose();
    for(const job of debut.values())clearTimeout(job);
    debut.clear()
    for(const g of holders)g.removeEventListener('childadded',mounted);
    for(const root of yards)root.removeEventListener('childadded',yardAdded)
    stepCache?.dispose();
    samples?.dispose();
    probe?.dispose();decor?.dispose();stageView.dispose();cabinet?.dispose();
    phones.dispose();relief.dispose();bodies?.dispose();animals?.dispose();
    input.abort();dots?.dispose();
    for(const r of resources)r.dispose();
    disposeMaterials();picture.dispose();
  }
  return {render,capture,captureResult,focusEyes,stepCamera(on){thirdPerson=!!on;invalidate()},get stepThirdPerson(){return stepActive},ready:Promise.all([picture.ready,decor?.furniture?.done,practiceOnly?null:loadMaterials().catch(()=>null)]),bodyReady:name=>bodies?.ready(name),hear(f){heard=f},project,tags:()=>Object.values(people).filter(o=>o.tag?.visible&&o.root?.visible!==false).map(o=>({at:o.tag.position.toArray(),height:o.tag.scale.y,ratio:o.tag.userData.ratio})),sketch,dispose,resetCamera,adjustCamera,setScenery,setShot,frameBody,decor,track,lookAt,goToLandmark,glide,pick,ground:beneath,mark,select,people,get following(){return follow},get focus(){return focus},get heading(){return azimuth},get far(){return mode==='Top'?topScale:distance},picture,observerPicture,saveObserverCamera, // bench
    prepareEyes:gather,sleep:screen.sleep,syncViewport,viewportSize:screen.size,get asleep(){return screen.asleep},
    built:()=>arena.ready()&&stageView.ready()&&decor?.built()!==false,
    prepareStage:()=>stageView.prime(picture.prepare),
    // Everybody who should have a real body has put it on.
    dressed:s=>bodiesDressed(s,people,bodies),
    setQuality(ratio,pixels,shadow,surface){
      if(typeof ratio==='string')picture.setQuality(ratio);
      else{
        options.ratio=ratio;options.pixels=pixels;
        picture.setQuality(shadow>=4096?'cinema':shadow>=2048?'high':shadow>=1536?'medium':'low');
      }
      surfaces(surface||picture.info().ceiling);width=0;
    },info:()=>({...gl.info,...picture.info()}),boardCanvas:white.image,showBoard:board,probe};
}
