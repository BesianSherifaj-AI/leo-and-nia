// Light fittings, botanical prints and hand-sized objects. No simulation state here.
import * as T from './vendor/three.module.min.js'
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
    frame.rod(bronze,[sign*.098,3.25,6.776],[sign*.098,3.66,6.435],.014)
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

// A spare bay holds a pressed olive stem or eucalyptus print, behind the residents' art.
export function herbarium(parent,make,side){
  const {group,box,mesh,texture,bake,keep}=make
  const g=group(parent,0,1.43,.035)
  const paper=texture(384,512,(c,w,h)=>{
    c.fillStyle='#ede5d1';c.fillRect(0,0,w,h)
    c.strokeStyle='#b2a488';c.lineWidth=1;c.strokeRect(29,29,w-58,h-58)
    c.translate(w/2,h-66);c.scale(side,1);c.rotate(-.13)
    function stem(x,y,bearing,len,count){
      c.save();c.translate(x,y);c.rotate(bearing)
      c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(-14,-len*.55,0,-len)
      c.strokeStyle='#654531';c.lineWidth=count*.32;c.stroke()
      for(let i=1;i<=count;i++){
        const dir=i%2?1:-1,t=i/count,u=28*t*(t-1),v=-len*t
        c.save();c.translate(u,v);c.rotate(dir*(.74+.35*Math.sin(i*12.8)))
        const width=side===1?14:24,l=side===1?64:46
        c.fillStyle=['#737c53','#63714e','#8e966f','#40523b','#99956c'][i%5]
        c.beginPath();c.moveTo(0,0);c.bezierCurveTo(width,-l*.3,width*.4,-l*.81,0,-l)
        c.bezierCurveTo(-width*.44,-l*.74,-width,-l*.31,0,0);c.fill()
        c.strokeStyle='#c1bb97';c.lineWidth=.85;c.beginPath();c.moveTo(0,0);c.lineTo(0,-l*.89);c.stroke()
        if(i%3===0){c.fillStyle='#604235';c.beginPath();c.ellipse(10,-7,6,10,.34,0,Math.PI*2);c.fill()}
        c.restore()
      }
      c.restore()
    }
    stem(0,0,.2,313,11);stem(3,-81,-.49,164,6);stem(8,-119,.86,131,5)
  })
  for(const x of [-.482,.482])box(g,0x82522f,x,0,0,.037,1.34,.045)
  for(const y of [-.651,.651])box(g,0x82522f,0,y,0,.934,.037,.045)
  bake(g,false)
  const mat=keep(new T.MeshStandardMaterial({color:0xf1ede2,map:paper,roughness:.92}))
  const sheet=mesh(g,new T.PlaneGeometry(.93,1.27),mat,0,0,-.01,false)
  sheet.rotation.y=Math.PI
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
      s.fragmentShader='varying vec3 peel;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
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
  roughnessFactor=.48+.28*seam;
`
const channels=`
  vec3 b=abs(normalize(peel));
  float joint=min(min(b.x,b.y),abs(b.z-.47-.31*b.y*b.y));
  float line=smoothstep(.009,.015+fwidth(joint)*.44,joint);
  diffuseColor.rgb*=mix(vec3(.022,.012,.008),vec3(.52,.105,.022),line);
  roughnessFactor=.74;
`
