import {handheld} from './accessories.js'
// Light fittings, botanical prints and hand-sized objects. No simulation state here.
import * as T from './vendor/three.module.min.js'
import {material} from './materials.js'
import {workshop,brass,dark,wood} from './joinery-parts.js'

export function porchFrame(porch,make,pane){
  const frame=workshop(porch,make.keep),bronze=dark(),oak=wood()
  frame.box(bronze,0,3.189,6.85,3.6,.102,.16,.006)
  frame.box(oak,0,3.234,6.85,3.62,.063,.2,.004)
  for(const sign of [-1,1]){
    frame.box(oak,sign*1.738,1.568,6.832,.122,3.136,.19,.005)
    frame.box(bronze,sign*1.796,1.568,6.825,.038,3.136,.214,.004)
    for(const y of [.078,3.075])frame.box(bronze,sign*1.407,y,6.866,.556,.1,.08,.003)
    const sheet=make.mesh(porch,new T.PlaneGeometry(.545,2.936),pane,sign*1.407,1.57,6.878,false)
    sheet.receiveShadow=false
    frame.rod(bronze,[sign*.098,3.25,6.776],[sign*.098,3.66,6.598],.014)
  }
  frame.finish()
}
export function shades(parent,keep,bulb){
  const fitter=workshop(parent,keep),wire=dark(),metal=brass()
  for(const [x,y,z,r] of [[-.83,3.52,-.4,.26],[.78,3.97,-.43,.295]]){
    fitter.rod(wire,[x,y,z],[x,7.66,z],.007)
    fitter.rod(metal,[x,y+.7*r,z],[x,y+1.09*r,z],.045,.029,24)
    const profile=[[.92,0],[1,0],[1,.038],[.982,.055]]
    for(let i=0;i<=12;i++){
      const a=Math.PI*i/25
      profile.push([.98*Math.cos(a),.057+.8*Math.sin(a)])
    }
    profile.push([.081,.795],[.12,.78])
    for(let i=11;i>=0;i--){
      const a=Math.PI*i/25
      profile.push([.934*Math.cos(a),.055+.75*Math.sin(a)])
    }
    profile.push([.92,0])
    fitter.lathe(metal,x,y,z,profile.map(([a,b])=>[a*r,b*r]),36)
    fitter.rod(bulb,[x,y+.013,z],[x,y+.024,z],r*.93,r*.93,36)
    fitter.add(bulb,new T.SphereGeometry(.075,20,12),x,y+.041,z)
  }
  fitter.finish()
}

// Empty mouldings stay unmarked until the gallery has a real drawing.
export function emptyFrame(parent,{group,keep}){
  const g=group(parent,0,1.49,-.043),frame=workshop(g,keep)
  const trim=wood(),edge=brass()
  for(const sign of [-1,1]){
    frame.box(trim,sign*.428,0,0,.036,1.167,.041,.004)
    frame.box(trim,0,sign*.566,0,.83,.036,.041,.004)
    frame.box(edge,sign*.407,0,-.016,.006,1.099,.008)
    frame.box(edge,0,sign*.546,-.016,.812,.005,.008)
  }
  frame.finish()
  return g
}

// A whole fruit remains one paintable mesh. Both poles meet the old grip
// axis, and the lowest ring rests exactly one physics radius below the pivot.
function produce(r,apple){
  const p=[],colors=[],indices=[],tau=Math.PI*2
  const {sin,cos}=Math
  function vertex(x,y,z,color){
    p.push(x*r,y*r,z*r)
    colors.push(...color)
  }
  function patch(w,h,point){
    for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
      const k=p.length/3
      point(i/w,j/h)
      if(i&&j)indices.push(k-w-2,k-w-1,k,k,k-1,k-w-2)
    }
  }
  patch(48,32,(u,t)=>{
    const a=tau*u,b=Math.PI*t,y=-cos(b),lobe=cos(5*a+.26*y)
    const radius=sin(b)*(apple?(.972+.13*y+.018*lobe+.093*y*y):(.994+.009*lobe))
    const top=Math.max(0,y),crown=apple?.31:.077
    const height=y-crown*top**15+(apple?.09:.021)*top**4*(1-top**14)*lobe
    const red=.76+.15*cos(3*a+y*3)+.07*cos(12*a+y*.9)+.065*cos(a*29+sin(y*9))
    const tone=(.9+.11*y)*(1-.49*top**19)
    const skin=apple?[red*red*1.12,.012+.077*(1-red),.009+.012*red]:[1,.219+.089*top+.021*lobe,.005]
    vertex(radius*sin(a),height,radius*cos(a),skin.map(c=>c*tone))
  })
  patch(10,5,(u,t)=>{
    const d=(apple?.056:.074)*(1.13-.42*t)
    vertex(d*sin(u*tau)+t*t*.104,apple?.65+.64*t:.89+.185*t,d*cos(u*tau),[.13,.058,.018])
  })
  // A folded central vein, narrowing to a drooping tip.
  for(const side of [-1,1])patch(8,18,(u,t)=>{
    const x=(u-.5)*2*side,edge=Math.abs(x),w=sin(t*Math.PI)**.81
    const vein=edge<.01,lit=.66+.29*t+.16*x+.11*cos(t*42-3*edge)
    vertex(.052+1.06*t,(apple?1.09:1.026)+.212*w-.128*t+.095*w*edge,
      .29*x*w+.13*t,vein?[.21,.267,.044]:[.053*lit,.169*lit,.015*lit])
  })
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices);g.computeVertexNormals()
  return g
}

export function finishProps(objects,keep){
  handheld(objects,keep)
  // The carry cube keeps its original rounded edges, pivot and paint grid.
  const cube=objects.cube?.surface
  if(cube){
    const honey=keep(material('ash',{color:0xcb9853,scale:.67,wear:.22}).clone())
    cube.geometry.attributes.color.array.fill(1);honey.vertexColors=true
    cube.material=honey
  }
  // Preserve paintProp's vertex colour attribute, with the same radius and rolling pivot.
  for(const id of ['apple','orange','football','ball']){
    const m=objects[id]?.surface
    if(!m)continue
    const fruit=id==='apple'||id==='orange'
    const shape=fruit?produce(objects[id].r,id==='apple'):new T.SphereGeometry(objects[id].r,48,32)
    if(!fruit){
      const paint=new Float32Array(shape.attributes.position.count*3).fill(1)
      shape.setAttribute('color',new T.BufferAttribute(paint,3))
    }
    m.geometry=keep(shape)
    const mat=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:id==='apple'?.34:id==='orange'?.45:.6}))
    m.material=mat
    mat.customProgramCacheKey=()=> 'prop-'+id
    mat.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 peel;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npeel=position;')
      s.fragmentShader='varying vec3 peel;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        ${id==='football'?panels:id==='ball'?channels:''}
        vec3 v=floor(peel*740.);
        float grain=fract(dot(fract(v*.1031),vec3(41.,23.,37.)));
        ${fruit?`
        float pore=step(.94,grain)*(1.-smoothstep(.001,.004,length(fwidth(peel))));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.87,.54,.16),pore*.38);
        roughnessFactor+=pore*.29;`:''}
        diffuseColor.rgb*=.92+.14*grain;
        roughnessFactor+=grain*.083;
      `)
    }
  }
}

// Pentagons surround the twelve vertices of the icosahedron. The twenty
// face centres are the hexagon sites. Distances also define the stitching.
const panels=`
  vec3 f=abs(normalize(peel));
  vec3 pent=(f+1.618034*f.yzx)*.5257311;
  vec3 hex=(1.618034*f+.618034*f.yzx)*.5773503;
  float pMax=max(max(pent.x,pent.y),pent.z);
  float middle=dot(f,vec3(.5773503));
  float large=max(max(hex.x,hex.y),hex.z);
  float hMax=max(middle,large);
  float gap=min(abs(hMax-pMax-.012),hMax>pMax+.012?abs(middle-large):1.);
  float seam=1.-smoothstep(.001,.006+fwidth(gap),gap);
  vec3 albedo=hMax>pMax+.012?vec3(.78,.76,.69):vec3(.023,.026,.029);
  diffuseColor.rgb*=albedo*(1.-.67*seam);
  float leather=fract(sin(dot(floor(peel*890.),vec3(12.9,78.2,40.1)))*4581.);
  diffuseColor.rgb*=1.-.24*seam-.085*leather;
  roughnessFactor=.46+.24*seam+.09*leather;
`
const channels=`
  vec3 b=abs(normalize(peel));
  float joint=min(min(b.x,b.y),abs(b.z-.47-.31*b.y*b.y));
  float line=smoothstep(.009,.015+fwidth(joint)*.44,joint);
  diffuseColor.rgb*=mix(vec3(.022,.012,.008),vec3(.52,.105,.022),line);
  // Small offset rows of moulded rubber pebbling. Fade out before they alias.
  vec2 uv=vec2(atan(peel.z,peel.x)*.117,asin(clamp(peel.y/.12,-1.,1.))*.12)/.00245;
  uv.x+=.5*mod(floor(uv.y),2.);
  float pit=length(fract(uv)-.5);
  float detail=(1.-smoothstep(.00036,.002,length(fwidth(peel))))*line;
  float pebbles=smoothstep(.28,.5,pit)*detail;
  diffuseColor.rgb*=1.-.24*pebbles;
  roughnessFactor=.65+.16*pebbles;
  float relief=detail*(1.-smoothstep(.05,.48,pit));
  normal=normalize(normal+vec3(-dFdx(relief),-dFdy(relief),0.)*.37);
`

// A short wool throw sits at the outer end of the bench. The seat and its
// contacts are unchanged. Round the front edge before letting the cloth hang.
export function blanket(bench,keep,seat){
  const g=keep(new T.PlaneGeometry(1,1,24,48)),p=g.attributes.position,c=[]
  const {x,z,top,rx,rz}=seat
  const wool=keep(material('wool',{color:0xf0e8d9,scale:.32}).clone())
  wool.side=T.DoubleSide;wool.vertexColors=true
  for(let i=0;i<p.count;i++){
    const u=p.getX(i)+.5,t=.5-p.getY(i),s=t*.997
    const drop=Math.max(0,s-.695),turn=Math.min(Math.PI*.5,drop/.039)
    const ripple=.012*Math.sin(u*23+t)+.007*Math.sin(39*u-2.7*t)
    const over=Math.max(0,drop-.039*Math.PI*.5)
    p.setXYZ(i,x-rx+.034+u*.36+.019*t,top+.024+.76*ripple-(1-Math.cos(turn))*.039-over,
      z-rz+.052+Math.min(s,.695)+.039*Math.sin(turn)+over*.083+Math.sin(turn)*ripple)
    const stripe=t>.77&&t<.82||t>.875&&t<.941||u<.055||u>.945
    c.push(...(stripe?[.79,.58,.335]:[.106,.236,.214]))
  }
  g.setAttribute('color',new T.Float32BufferAttribute(c,3))
  g.computeVertexNormals()
  const m=new T.Mesh(g,wool)
  m.receiveShadow=m.castShadow=true;bench.add(m)
}

export function welcome(porch,keep){
  const w=workshop(porch,keep),metal=brass(),oak=wood()
  // Wall hooks stay over the sill, clear of the swing of both door leaves.
  w.box(oak,-1.696,1.64,6.717,.102,.28,.043,.005)
  for(const y of [1.64,1.72])
    w.pipe(metal,[[-1.696,y,6.703],[-1.696,y-.035,6.647],[-1.696,y+.021,6.62]],.008,9)
  w.finish()
  const mat=workshop(porch,keep)
  const hemp=material('canvas',{color:0x987148,scale:.19}),welt=material('leather',{color:0x454336})
  mat.box(hemp,0,.006,7.54,1.58,.016,.655,.007)
  for(const d of [-1,1]){
    mat.box(welt,d*.769,.014,7.54,.032,.003,.656)
    mat.box(welt,0,.014,7.54+d*.308,1.54,.003,.031)
  }
  mat.finish()
}

export function playingTable(root,keep){
  const w=workshop(root,keep),base=material('walnut'),metal=brass()
  w.lathe(base,0,0,0,[[0,.012],[.245,.012],[.263,.021],[.263,.039],[.246,.059],[.206,.064],
    [.192,.073],[.128,.079],[.10,.096],[.082,.124],[.071,.169],[.059,.258],[.047,.509],
    [.052,.56],[.066,.598],[.106,.623],[.159,.639],[.16,.658],[0,.66]],48)
  for(const [r,y] of [[.259,.035],[.073,.164],[.055,.552],[.15,.65],[.411,.703]])
    w.add(metal,new T.TorusGeometry(r,.005,6,48).rotateX(Math.PI/2),0,y,0)
  w.lathe(base,0,0,0,[[0,.657],[.29,.657],[.376,.671],[.412,.695],[.416,.728],[.412,.746],[0,.746]],64)
  w.rod(wood(),[0,.735,0],[0,.76,0],.414,.41,64)
  w.add(metal,new T.TorusGeometry(.387,.0031,6,64).rotateX(Math.PI/2),0,.759,0)
  w.finish()
}

export function fieldScore(root,keep){
  const w=workshop(root,keep),wood=material('teak',{color:0x98673c,wear:.37}),iron=dark(),cap=brass()
  for(const d of [-1,1]){
    w.box(wood,d*.935,.796,0,.109,1.59,.125,.009)
    w.box(iron,d*.935,.133,0,.13,.257,.145,.007)
    w.box(wood,0,1.75+d*.45,0,2.32,.083,.139,.007)
    w.box(wood,d*1.12,1.75,0,.08,.827,.139,.007)
    for(const side of [-1,1])for(const y of [1.303,2.193])
      w.rod(cap,[d*.94,y,side*.066],[d*.94,y,side*.076],.016,.014,10)
  }
  w.box(iron,0,1.75,0,2.20,.827,.102,.006)
  w.box(iron,0,2.25,0,2.426,.049,.32,.008)
  w.finish()
}
