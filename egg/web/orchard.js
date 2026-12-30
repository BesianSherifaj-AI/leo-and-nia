// The orchard is a view of the collision sites in places.js. Only the background
// stands and knee-high undergrowth have no corresponding tree in the simulation.
import * as T from './vendor/three.module.min.js'
import {land,trees} from './places.js'

const tau=Math.PI*2, {sin,cos}=Math
const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const point=(x,y,z)=>new T.Vector3(x,y,z)
const polar=(a,r,y)=>point(sin(a)*r,y,cos(a)*r)
const species=['olive','oak','cypress']

function pixels(data,w,h){
  const map=new T.DataTexture(data,w,h)
  map.colorSpace=T.SRGBColorSpace
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

// One two-sided spray per species. Paint the twigs, then overlapping leaves.
// Coloured margins around the cutout keep the smallest mip levels from turning black.
function spray(kind,size){
  const cypress=kind==='cypress',olive=kind==='olive',rnd=random(3145+kind.length)
  const base=cypress?[67,84,42]:olive?[107,127,87]:[95,119,54]
  const data=new Uint8ClampedArray(size*size*4)
  for(let i=0;i<data.length;i+=4){data[i]=base[0];data[i+1]=base[1];data[i+2]=base[2]}
  // Scan a rotated ellipse along its horizontal chords. Each leaf has a lighter fold.
  function mark(x,y,angle,length,width,tint,twig=false){
    const u=sin(angle),v=cos(angle),a=length*size*.5,b=width*size*.5
    const h2=a*a*v*v+b*b*u*u,h=Math.sqrt(h2),slope=u*v*(a*a-b*b)/h2,span=a*b/h
    const cx=x*size+u*a,cy=y*size+v*a
    const r=twig?87:base[0]*tint,g=twig?72:base[1]*tint,blue=twig?43:base[2]*tint
    for(let j=Math.max(0,Math.ceil(cy-h));j<=Math.min(size-1,cy+h);j++){
      const dy=j-cy,mid=cx+dy*slope,dx=span*Math.sqrt(Math.max(0,1-dy*dy/h2))
      const end=Math.min(size-1,mid+dx)
      for(let i=Math.max(0,Math.ceil(mid-dx));i<=end;i++){
        const k=4*(j*size+i),f=!twig&&(i-cx)*v>dy*u?1.09:.91
        data[k]=r*f;data[k+1]=g*f;data[k+2]=blue*f;data[k+3]=255
      }
    }
  }
  const stems=[]
  function stem(x,y,a,l,w){
    mark(x,y,a,l,w,1,true)
    stems.push({x,y,a,l})
  }
  stem(.5,.025,0,.85,.014)
  for(let i=0;i<16;i++){
    const side=i%2?1:-1,b=i/16,y=.055+.765*b+.022*rnd(),a=side*(.68+rnd()*.47-.22*b)
    const l=(.241+.233*rnd())*(1-.53*b*b)
    stem(.5,y,a,l,.009)
    for(let j=0;j<6;j++){
      const d=l*(.11+j*.135),angle=a+(j%2?1:-1)*(.55+rnd()*.55)
      stem(.5+d*sin(a),y+d*cos(a),angle,(.064+rnd()*.141)*(1-.32*b),.005)
    }
  }
  for(const {x,y,a,l} of stems){
    const n=Math.ceil(l*(olive?38:cypress?50:23))
    for(let j=0;j<n;j++){
      const t=(j+.45*rnd())/n,d=l*t,tilt=a+(j%2?1:-1)*(.3+rnd()*.97)
      const len=(olive?.051+.024*rnd():(.53+.71*rnd())*(cypress?.071:.058))
      const tint=(.57+.55*rnd()+.19*t)*(olive&&rnd()<.23?1.31:1)
      mark(x+d*sin(a),y+d*cos(a),tilt,len,len*(olive?.252:cypress?.25:.50),tint)
    }
  }
  // Fade tips near a card boundary before mip generation. Coarser levels
  // then encode coverage, and no straight cut survives around the spray.
  for(let i=0;i<size*size;i++){
    const x=(i%size+.5)/size,y=(Math.floor(i/size)+.5)/size
    const inset=Math.min(x,1-x,1-y,y)
    data[i*4+3]*=Math.min(1,inset*14)
  }
  return pixels(new Uint8Array(data.buffer),size,size)
}

// Furrows meander up the trunk. The same ridged surface supplies colour and relief.
function bark(){
  const w=128,h=256,rnd=random(881),data=new Uint8ClampedArray(w*h*4)
  const grooves=Float32Array.from({length:w},()=>rnd()**2)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=4*(x+y*w),u=x+2*sin(y*tau/h*3+x*tau/w*2)+sin(y*tau/h*9+x*tau/w*3)
    const k=Math.floor(u),t=u-k
    const f=.49+.27*rnd()+(.54+.14*sin(x*.22+y*.046))*((1-t)*grooves[k&127]+t*grooves[(k+1)&127])
    data[i]=122*f;data[i+1]=103*f;data[i+2]=80*f;data[i+3]=255
  }
  const map=pixels(new Uint8Array(data.buffer),w,h)
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}

function geometry(){
  const p=[],n=[],c=[],uv=[],indices=[]
  function vertex(v,normal,u,t,tone){
    p.push(v.x,v.y,v.z);n.push(normal.x,normal.y,normal.z)
    uv.push(u,t);c.push(tone,tone,tone)
  }
  function finish(){
    const g=new T.BufferGeometry()
    for(const [key,values,width] of [['position',p,3],['normal',n,3],['uv',uv,2],['color',c,3]])
      g.setAttribute(key,new T.Float32BufferAttribute(values,width))
    g.setIndex(indices)
    return g
  }
  return {vertex,indices,finish,count:()=>p.length/3}
}

// Keep the same crooked forks and crown centres at both distances. At close
// range add fissures to the trunk, smaller branchlets and more open edge sprays.
function tree(kind,near,aerial=false){
  const cypress=kind==='cypress',olive=kind==='olive'
  const wood=geometry(),leaves=geometry(),rnd=random(olive?401:cypress?711:982),fine=random(3223),shape=random(7631)
  function limb(path,sides){
    let height=0
    for(let j=0;j<path.length;j++){
      const [centre,r]=path[j],start=wood.count()
      const axis=path[Math.min(j+1,path.length-1)][0].clone().sub(path[Math.max(0,j-1)][0]).normalize()
      const right=point(1,0,0).cross(axis).normalize(),front=axis.clone().cross(right)
      if(j)height+=centre.distanceTo(path[j-1][0])
      for(let i=0;i<=sides;i++){
        const a=tau*i/sides,d=right.clone().multiplyScalar(cos(a)).addScaledVector(front,sin(a))
        const ridge=.95+.11*cos(5*a+j*.4)+.08*sin(3*a-j*.6)
        wood.vertex(centre.clone().addScaledVector(d,r*ridge),d,i/sides,height*2.5,.67*ridge+.17)
        if(j&&i){
          const b=start+i,t=b-sides-1
          wood.indices.push(t-1,t,b,b,b-1,t-1)
        }
      }
    }
  }
  function fan(origin,a,rise,w,h,tone){
    // Every close spray bends along the midrib and folds across it.
    // Curvature keeps a side view from collapsing into a blade-like edge.
    if(!cypress){w*=near?.83:.99;h*=near?.79:.94}
    const right=polar(a+Math.PI/2,w*.5,0),stem=polar(a,h*cos(rise),h*sin(rise))
    const start=leaves.count(),roll=w*(shape()-.5)*(cypress?.28:.91)
    const steps=near&&!cypress?2:1,sag=shape()*.011+.009
    for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
      const u=i/steps,side=2*u-1,t=j/steps
      const v=origin.clone().addScaledVector(right,side).addScaledVector(stem,t)
      v.y+=side*roll*(.61+.36*t)+4*t*(1-t)*sag-Math.abs(side)*w*.104
      if(!cypress)v.y-=t*t*h*.125
      v.x+=side*side*w*.094*cos(a+rise)
      v.z+=side*side*w*.094*sin(a-rise)
      const normal=point(v.x,v.y-(cypress?.46:.62),v.z)
      if(cypress)normal.y*=.14
      normal.normalize().addScaledVector(polar(a+side*.57,.5,.48+t*.3),.41).normalize()
      leaves.vertex(v,normal,u,t,tone*(.66+.43*t))
      if(i&&j){
        const k=start+j*(steps+1)+i,b=k-steps-1
        leaves.indices.push(b-1,b,k-1,k-1,b,k)
      }
    }
  }
  if(aerial){
    // At map scale a fork projects to a fraction of a pixel. Keep the branch
    // colours and outline, with a handful of larger sprays at crown height.
    limb([[point(0,0,0),cypress?.042:.066],[point(0,.66,0),.025]],4)
    for(let i=0;i<24;i++){
      const a=i*2.4,t=(i+.5)/24,d=cypress?.042:.28*Math.sqrt(t)
      const origin=polar(a,d,cypress?.19+t*.73:.72-.28*t+.14*rnd())
      fan(origin,a,cypress?1.26:.46+.55*rnd(),cypress?.174:.36,cypress?.22:.315,.73+.44*rnd())
    }
    return [wood.finish(),leaves.finish()]
  }
  if(cypress){
    limb([[point(0,-.01,0),.029],[point(0,.14,0),.018],[point(.005,.53,0),.009],[point(0,.94,0),.002]],near?11:6)
    for(let i=0;i<14;i++){
      const t=i/14,y=.115+.78*t,r=(.086-.057*t*t)*(.89+rnd()*.16)
      for(let j=0;j<4;j++){
        const a=i*2.4+tau*j/4+.19*rnd(),rise=1.22+.22*t+.13*rnd()
        const len=(.206+.06*rnd())*(1-.49*t*t)
        fan(polar(a,r*.25,y),a,rise,r*1.64,len,.63+.45*rnd()+.17*t)
        if(near&&j%2===0)fan(polar(a,r*.69,y+.022),a+.45,1.28+fine()*.2,r*.93,len*.68,.8+fine()*.4)
      }
    }
    for(let i=0;i<4;i++)fan(point(0,.884,0),i*tau/4,1.52,.047,.156-i*.008,1.12)
    return [wood.finish(),leaves.finish()]
  }
  const foot=point(0,-.012,0),fork=point(-.033,.274,.019)
  limb([[foot,.076],[point(.015,.07,.005),.051],[point(.017,.18,-.009),.044],[fork,.042],[point(-.053,.48,.018),.026],[point(-.04,.68,.07),.009]],near?16:7)
  // Roots flare out and enter the soil at different distances from the trunk.
  if(near)for(let i=0;i<5;i++){
    const a=i*tau/5+.36*fine()
    limb([[point(.012,.085,0),.033],[polar(a,.051,.032),.027],[polar(a+.22,.097+.047*fine(),-.014),.009]],6)
  }
  for(let i=0;i<7;i++){
    const a=i*2.4+.45*rnd(),r=(.22+.13*rnd())*(i>4?.53:1)
    const base=i>4?point(-.053,.48,.018):fork.clone().lerp(point(-.053,.48,.018),.13*i)
    const elbow=polar(a-.26,r*.54,base.y+.068+.126*rnd()),tip=polar(a,r,elbow.y+.086+rnd()*.13)
    const bend=base.clone().lerp(elbow,.42).add(polar(a+.77,.037,.018))
    limb(near?[[base,.026],[bend,.02],[elbow,.014],[tip,.007]]:[[base,.024],[elbow,.014],[tip,.007]],near?8:4)
    for(let j=-1;j<=1;j++){
      const angle=a+j*1.26+.4*rnd(),end=tip.clone().add(polar(angle,.087+rnd()*.053,-.056+rnd()*.18))
      limb([[tip,.009],[end,.003]],near?5:3)
      const tone=.69+.37*rnd()+.19*(i>4)
      for(let k=0;k<3;k++){
        const d=angle+tau*k/3+.3*rnd()
        fan(end,d,(k===0?-.68:.15)+rnd()*1.16,.175+.105*rnd(),.169+.089*rnd(),tone)
        if(near){
          const shoot=end.clone().add(polar(d,.098,-.04+.135*fine()))
          limb([[end,.004],[shoot,.0014]],3)
          fan(shoot,d+.67,-.76+fine()*1.94,.135,.14,tone*1.04)
          fan(shoot,d-.75,-.35+fine()*1.84,.139,.126,tone*.97)
          // Short upward and downward tips break up the outline of each fork.
          fan(shoot,d+.17,1.04+fine()*.83,.124,.15,tone*.98)
          // Cross the broad sprays on their outer thirds to soften edge-on views.
          const split=shoot.clone().add(polar(d,.039,.011))
          fan(split,d+1.49,1.15+.48*shape(),.104,.114,tone*1.07)
          if(k!==1)fan(split,d-1.18,-1.21+.5*shape(),.101,.125,tone*.92)
          if(k===0)fan(shoot,d+.88,-1.11+fine()*.39,.137,.141,tone*.86)
        }else{
          // Preserve the outer silhouette when the finer twigs drop out.
          const tip=end.clone().add(polar(d,.078,.019))
          fan(tip,d+.81,.87+.23*k,.143,.161,tone)
          if(k===0)fan(tip,d-.63,-.52,.157,.129,tone*.88)
        }
      }
      fan(tip,angle,1.18,.24,.23,tone*.88)
      if(j===0){
        const spray=elbow.clone().add(polar(angle,.027,.028))
        fan(spray,angle,-.32,.27,.21,tone*.92)
        fan(spray,angle+.6,.42,.23,.19,tone*.87)
        if(near){
          fan(spray,angle-.63,-.7,.18,.14,tone*.8)
          fan(spray,angle+.8,.23,.146,.147,tone*.92)
          fan(bend,angle-.8,.78,.15,.168,tone*.81)
        }
      }
    }
  }
  return [wood.finish(),leaves.finish()]
}

function foliage(map,clock,snow,silver,msaa){
  const options={map,side:T.DoubleSide,alphaTest:.31}
  const leaf=new T.MeshLambertMaterial({...options,alphaToCoverage:msaa,vertexColors:true})
  const depth=new T.MeshDepthMaterial({...options,depthPacking:T.RGBADepthPacking})
  for(const material of [leaf,depth]){
    material.onBeforeCompile=shader=>{
      shader.uniforms.orchardTime=clock
      shader.vertexShader='uniform float orchardTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 root = instanceMatrix[3].xyz;
          float phase = dot(root.xz, vec2(0.39, 0.52)) + 2.1 * position.y;
          float flutter = .0028 * sin(phase * 3.5 + orchardTime * 3.15 + 5.0*position.x);
          float twig = .0061*sin(phase + orchardTime * 1.43 + .58);
          float branch = .005*sin(phase + orchardTime * 1.43);
          transformed.xz += vec2(1.,.46)*(branch*position.y*position.y + uv.y*(twig+flutter));
        #endif`)
      if(material===depth)return
      shader.uniforms.orchardSnow=snow
      shader.uniforms.silver={value:silver?1:0}
      // Keep normals pointing out of the canopy on both sides of each card.
      // Thin leaves also transmit a fraction of sunlight from behind.
      shader.fragmentShader='uniform float orchardSnow,silver;\n'+shader.fragmentShader
        // Blend a little of the next mip into moving sub-pixel leaves.
        .replace('#include <map_fragment>',T.ShaderChunk.map_fragment.replace(
          'texture2D( map, vMapUv )','texture2D( map, vMapUv, .48 )'))
        .replace('#include <alphatest_fragment>',`
          #ifdef ALPHA_TO_COVERAGE
            // Stable 4x coverage. Keep the averages in the trilinear mips.
            diffuseColor.a=smoothstep(.055,.82,diffuseColor.a);
            if(diffuseColor.a<.025)discard;
          #else
            #include <alphatest_fragment>
          #endif`)
        .replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;',''))
        .replace('#include <lights_lambert_pars_fragment>',T.ShaderChunk.lights_lambert_pars_fragment.replace(
          'vec3 irradiance = dotNL * directLight.color;',`
          float back = max(0.0, -dot(geometryNormal, directLight.direction));
          vec3 irradiance = (vec3(dotNL) + back * vec3(.51,.42,.22)) * directLight.color;`))
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          if(!gl_FrontFacing)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.283,.218),.4*silver);
          float layer = smoothstep(.42, 1.08, vMapUv.y) * orchardSnow;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.68,.73,.79), layer * .9);`)
    }
  }
  return {leaf,depth}
}

function sites(){
  const list=[],rnd=random(248154)
  function add(kind,id,x,z,h,w,turn,y=-.022){
    const spread=id>=170&&kind!=='cypress'?1+.25*sin(x*3.7+z*.5):1
    const matrix=new T.Matrix4().makeRotationY(turn).scale(point(w*spread,h,w/spread)).setPosition(x,y,z)
    const lean=h*(kind==='cypress'?.021:id>=170?.048+.13*rnd():.067)
    matrix.elements[4]=lean*sin(x+z)
    matrix.elements[6]=lean*cos(x-z)
    const tone=id>=170?.63+rnd()*.59:.79+rnd()*.38
    const tint=new T.Color(tone*(.89+rnd()*.22),tone,tone*(.81+rnd()*.26))
    const sphere=new T.Sphere(point(x,y+.52*h,z),Math.hypot(.62*h,(kind==='cypress'?.14:.79*Math.max(spread,1/spread))*w))
    const radius=(kind==='cypress'?.19:.42)*w
    const shade=new T.Matrix4().makeScale(radius,1,radius*.92).setPosition(x,-.013,z)
    list.push({id,kind,matrix,tint,sphere,shade,near:false})
  }
  trees.forEach(({x,z,h,k},id)=>{
    const t=(k*7.31)%1,kind=t<.42?'olive':t<.73?'oak':'cypress'
    const height=h*(kind==='olive'?1.29:kind==='oak'?1.66:2.52)
    add(kind,id,x,z,height,height*(.78+rnd()*.23),k*tau)
    if(rnd()<.33){
      const a=rnd()*tau,b=.72+rnd()*.69
      add('olive',id,x+sin(a)*.93,z+cos(a)*.93,b,b*1.24,a,-b*.38)
    }
  })
  for(let i=0;i<13;i++){
    const angle=(i+.65*rnd())*tau/13,n=4+Math.floor(rnd()*8)
    for(let j=0;j<n;j++){
      const r=land.edge+.9+rnd()*4.2,a=angle+.018*j+.016*rnd()
      const h=7+rnd()*5.2
      add('cypress',-1,r*sin(a),r*cos(a),h,h*(.69+rnd()*.24),rnd()*tau)
    }
  }
  return list
}

export function createOrchard({parent,keep,quality='high'}){
  const low=quality==='low',medium=quality==='medium',list=sites()
  const clock={value:0},snow={value:0},resources=new Set(),batches=[],byKind={}
  const group=new T.Group()
  group.name='Orchard'
  parent.add(group)
  const surface=bark()
  const wood=new T.MeshStandardMaterial({map:surface,bumpMap:surface,bumpScale:.026,roughness:1,vertexColors:true})
  resources.add(surface);resources.add(wood)
  for(const kind of species){
    const map=spray(kind,low?128:medium?192:256)
    const {leaf,depth}=foliage(map,clock,snow,kind==='olive',!low)
    resources.add(map);resources.add(leaf);resources.add(depth)
    const capacity=list.filter(s=>s.kind===kind).length
    byKind[kind]=[false,true].map(near=>{
      const pair=tree(kind,near).map((geometry,i)=>{
        const m=new T.InstancedMesh(geometry,i?leaf:wood,capacity)
        m.name=[kind,near?'near':'far',i?'sprays':'wood'].join(' ')
        m.castShadow=near&&!low;m.receiveShadow=!low
        if(i)m.customDepthMaterial=depth
        m.frustumCulled=false
        m.count=0
        resources.add(geometry);resources.add(m);group.add(m)
        return m
      })
      const crowns=near?null:tree(kind,false,true)
      if(crowns)for(const g of crowns)resources.add(g)
      const batch={pair,crowns,normal:pair.map(m=>m.geometry),previous:[],count:0,changed:false}
      batches.push(batch)
      return batch
    })
  }
  // Soil darkens at the base of the trunk even outside the sun's shadow map.
  const rgba=new Uint8Array(32*32*4).fill(255)
  for(let i=0;i<1024;i++){
    const r=Math.hypot(i%32-15.5,(i>>5)-15.5)/16
    rgba[4*i+3]=Math.max(0,1-r)**2*123
  }
  const contact=pixels(rgba,32,32)
  const shade=new T.InstancedMesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map:contact,color:0x231c13,transparent:true,depthWrite:false}),list.length)
  shade.name='Root shade';shade.frustumCulled=false
  resources.add(contact);resources.add(shade);resources.add(shade.material);resources.add(shade.geometry)
  group.add(shade)
  const shadows=[],frustum=new T.Frustum(),vp=new T.Matrix4(),eye=new T.Vector3()
  const hidden=new Uint8Array(trees.length),radius=low?11:medium?17:26
  let disposed=false
  function update(felled,camera,time=0,cover=0){
    if(disposed)return
    clock.value=time;snow.value=T.MathUtils.clamp(cover,0,1)
    if(camera){
      camera.updateWorldMatrix(true,false)
      eye.setFromMatrixPosition(camera.matrixWorld)
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    }
    hidden.fill(0)
    if(felled)for(const id of felled)if(Number.isInteger(id)&&id>=0&&id<hidden.length)hidden[id]=1
    const overhead=camera?.isPerspectiveCamera&&eye.y>100&&eye.y*Math.tan(camera.fov*Math.PI/360)>59
    for(const b of batches){
      b.count=0;b.changed=false
      if(b.crowns)for(let i=0;i<2;i++)b.pair[i].geometry=overhead?b.crowns[i]:b.normal[i]
    }
    let patches=0,patchChanged=false
    for(const site of list){
      if(hidden[site.id])continue
      const d2=eye.distanceToSquared(site.sphere.center)
      if(camera&&d2>100&&!frustum.intersectsSphere(site.sphere))continue
      if(shadows[patches]!==site){
        shadows[patches]=site;shade.setMatrixAt(patches,site.shade);patchChanged=true
      }
      patches++
      site.near=!!camera&&d2<(radius+(site.near?2:0))**2
      const b=byKind[site.kind][+site.near],i=b.count++
      if(b.previous[i]===site)continue
      b.previous[i]=site;b.changed=true
      for(const m of b.pair)m.setMatrixAt(i,site.matrix)
      b.pair[1].setColorAt(i,site.tint)
    }
    shade.count=patches;shade.visible=patches>0
    if(patchChanged)shade.instanceMatrix.needsUpdate=true
    for(const b of batches)for(const m of b.pair){
      m.count=b.count;m.visible=b.count>0
      if(b.changed){
        m.instanceMatrix.needsUpdate=true
        if(m.instanceColor)m.instanceColor.needsUpdate=true
      }
    }
  }
  function dispose(){
    disposed=true
    group.removeFromParent()
    for(const resource of resources)resource.dispose()
    resources.clear()
  }
  // A new angle can see trees culled from the previous camera's instanced batches.
  function shotTrees(felled,at,reach){
    const meshes=[],hidden=new Set(felled)
    for(const site of list){
      if(hidden.has(site.id)||site.sphere.center.distanceTo(at)>reach+site.sphere.radius)continue
      for(const batch of byKind[site.kind][1].pair){
        const m=new T.Mesh(batch.geometry,batch.material)
        m.matrixWorld.copy(site.matrix).premultiply(group.matrixWorld);meshes.push(m)
      }
    }
    return meshes
  }
  keep?.({dispose})
  update([])
  return {update,dispose,group,shotTrees}
}
