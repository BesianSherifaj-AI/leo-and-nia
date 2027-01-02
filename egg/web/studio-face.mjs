// Moving faces for the detailed Studio bodies. The approved GLB has no morph targets, so its
// movements ship beside it in models/rig/face-<who>.bin: about five thousand control points with
// one displacement per expression. The processor adds up the active expressions at the control
// points, the vertex shader spreads them over the skin. The GLB itself stays byte for byte as approved.
import * as T from './vendor/three.module.min.js'

const need=(ok,why)=>{if(!ok)throw Error('studio face: '+why)}
const types={int8:Int8Array,int16:Int16Array,uint16:Uint16Array,uint32:Uint32Array}
const width=128
// The eyelids turn about the eyeball instead of moving in straight lines.
const lids=['eyeBlink','eyeWide','eyeLookUp','eyeLookDown'].flatMap(k=>[k+'Left',k+'Right'])
// The captured brows and cheeks move 1.3 to 3.6 mm at full effort, too little to read across a room. A raised brow
// of a real face travels 6 to 9 mm, a lowered one about 4. The direction and the soft edge of each pull stay as captured.
const gains={mouthSmileLeft:1.25,mouthSmileRight:1.25,mouthFrownLeft:1.2,mouthFrownRight:1.2,browInnerUp:1.9,browOuterUpLeft:2.5,browOuterUpRight:2.5,browDownLeft:1.7,browDownRight:1.7,cheekSquintLeft:1.25,cheekSquintRight:1.25}
const clamp=x=>Math.max(0,Math.min(1,x||0))

export function parseFace(buffer){
  const view=new DataView(buffer)
  need(view.getUint32(0,true)===0x31464e4c,'file type')
  const size=view.getUint32(4,true),base=8+size
  const head=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,size)))
  const data={}
  for(const [name,type,at,count] of head.fields)data[name]=new types[type](buffer,base+at,count)
  need(data.move?.length===3*head.controls*head.shapes.length&&data.turn?.length===data.move.length,'controls')
  for(const k of [1,2,3]){
    const n=data['v'+k].length
    need(data['i'+k].length===8*n&&data['w'+k].length===8*n&&data['l'+k].length===4*n,'part '+k)
  }
  return {...head,data}
}

export async function loadFace(who,signal){
  const r=await fetch(new URL('./models/rig/face-'+who+'.bin',import.meta.url),{mode:'same-origin',credentials:'omit',redirect:'error',signal})
  need(r.ok,'file')
  return parseFace(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

const pars=`
uniform highp sampler2D lnFace;
uniform vec4 lnBall[2];
uniform vec2 lnLidUp,lnLidLow;
uniform vec4 lnEyeTurn[2];
uniform vec4 lnTuck;
uniform float lnMoving;
attribute vec4 lnAt0,lnAt1,lnBy0,lnBy1,lnLid;
#define lnLidShort (32767.*lnLid)
varying float vLnMouth;
void lnFaceAdd(float at,float by,inout vec3 move,inout vec3 turn){
  if(by==0.)return;
  int k=2*int(65535.*at+.5);ivec2 q=ivec2(k%${width},k/${width});
  move+=by*texelFetch(lnFace,q,0).xyz;turn+=by*texelFetch(lnFace,q+ivec2(1,0),0).xyz;
}
void lnFaceSum(out vec3 move,out vec3 turn){
  move=turn=vec3(0.);
  if(lnMoving==0.)return;
  vec4 a=lnBy0*(32767./16384.),b=lnBy1*(32767./16384.);
  lnFaceAdd(lnAt0.x,a.x,move,turn);lnFaceAdd(lnAt0.y,a.y,move,turn);lnFaceAdd(lnAt0.z,a.z,move,turn);lnFaceAdd(lnAt0.w,a.w,move,turn);
  lnFaceAdd(lnAt1.x,b.x,move,turn);lnFaceAdd(lnAt1.y,b.y,move,turn);lnFaceAdd(lnAt1.z,b.z,move,turn);lnFaceAdd(lnAt1.w,b.w,move,turn);
}
`
const normals=`
  vec3 lnMove,lnTurn;lnFaceSum(lnMove,lnTurn);
  int lnSide=position.x>0.?0:1;
  float lnRoll=(lnLidUp[lnSide]*lnLidShort.x-lnLidLow[lnSide]*lnLidShort.y)/8000.;
`
const skinNormal=`
  objectNormal=normalize(objectNormal+lnTurn);
  if(lnRoll!=0.){float c=cos(lnRoll),s=sin(lnRoll);objectNormal.yz=vec2(c*objectNormal.y+s*objectNormal.z,c*objectNormal.z-s*objectNormal.y);
    // The skin that rests folded under the brow looks at the ground. Unrolled over the eyeball it looks outward.
    vec3 v=position+lnMove-lnBall[lnSide].xyz;v.yz=vec2(c*v.y+s*v.z,c*v.z-s*v.y);
    float open=smoothstep(0.,.45,lnLidUp[lnSide])*smoothstep(.004,.07,-lnLidShort.x/8000.);
    objectNormal=normalize(mix(objectNormal,normalize(v),open));
  }
`
const place=`
  transformed+=lnMove;
  if(lnRoll!=0.){
    vec4 ball=lnBall[lnSide];vec3 v=transformed-ball.xyz;
    float angle=atan(v.y,v.z)+lnRoll,r=length(v.yz);
    float inner=sqrt(max(ball.w*ball.w-v.x*v.x,.2025*ball.w*ball.w));
    // Outer and inner side of the lid keep their order, so they never flicker through each other.
    r=mix(r,inner+clamp(.25*(r-inner),-.0004,.0006),smoothstep(0.,.3,lnLidUp[lnSide])*lnLidShort.z/8000.);
    transformed=vec3(v.x,r*sin(angle),r*cos(angle))+ball.xyz;
  }
  vLnMouth=0.;
`
// The brow is painted by height. A lid that comes down leaves that paint behind.
const skinPlace=place+`
  vLnMouth=lnLidShort.w/24000.;
  vLnRest=1000.*position;
  vLnRest.y=mix(vLnRest.y,1000.*lnBall[lnSide].y-3.,smoothstep(0.,.035,abs(lnRoll)));
`
// Features: 1 is an eyeball, 2 a backing sheet behind closed lips that hides while the mouth is open.
const featurePlace=place+`
  float lnKind=lnLidShort.w/8000.;
  if(lnRoll==0.)vLnMouth=lnLidShort.z/8000.;
  vLnTooth=lnTuck.w*step(.0001,vLnMouth)*(1.-smoothstep(.3,.95,vLnMouth));
  if(lnKind>.5&&lnKind<1.5){
    vec4 q=lnEyeTurn[lnSide];vec3 v=transformed-lnBall[lnSide].xyz;
    transformed=v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v)+lnBall[lnSide].xyz;
  }else if(lnKind>1.5)transformed=mix(transformed,lnTuck.xyz,lnTuck.w);
`
const after=(source,token,text)=>{
  need(source.split(token).length===2,'shader chunk '+token)
  return source.replace(token,token+'\n'+text)
}

// How far each expression pulls the two lid edges of an eye apart (or together, below zero), as a share of the resting
// opening. Brows lift the upper lid and cheeks push the lower one. A blink has to know, or it stops short of the edge.
function lidPull({balls,controls,shapes,scale,data:{move,v1,i1,w1,l1}},position){
  return ['1','-1'].map(side=>{
    const {c,r}=balls[side],columns=new Map()
    for(let k=0;k<v1.length;k++){
      const down=l1[4*k]/8000,low=l1[4*k+1],x=position.getX(v1[k])-c[0]
      const y=position.getY(v1[k])-c[1],z=position.getZ(v1[k])-c[2]
      if(Math.abs(x)>.0074||!down&&!low||Math.hypot(y,z)>1.25*r)continue
      const key=Math.round(x/.003),e=columns.get(key)||{top:null,rim:null},a=Math.atan2(y,z)
      if(down<0&&!(a>=e.top?.a))e.top={a,y,z,k}
      if(low&&!(a<=e.rim?.a))e.rim={a,y,z,k}
      columns.set(key,e)
    }
    const pairs=[...columns.values()].filter(e=>e.top&&e.rim)
    return shapes.map((name,s)=>{
      const turn=({y,z,k})=>{
        let up=0,out=0
        for(let j=0;j<8;j++){const at=3*(s*controls+i1[8*k+j]),w=w1[8*k+j]/16384*scale[s];up+=w*move[at+1];out+=w*move[at+2]}
        return (up*z-out*y)/(y*y+z*z)
      }
      let sum=0
      for(const {top,rim} of pairs)sum+=(turn(top)-turn(rim))/(top.a-rim.a)
      return pairs.length?sum/pairs.length*(gains[name]||1):0
    })
  })
}

// Call before the materials are compiled and before the mesh guard takes its record of the buffers.
export function installFace(scene,face){
  const meshes=[]
  scene.traverse(m=>{if(m.isMesh)meshes.push(m)})
  need(meshes.length===4&&meshes.every((m,i)=>!i||m.geometry.attributes.position.count===face.vertices[i-1]),'other body')
  const {shapes,scale,controls,data}=face,left=face.left>0?0:1
  const rows=Math.ceil(2*controls/width),pixels=new Float32Array(4*width*rows)
  const texture=new T.DataTexture(pixels,width,rows,T.RGBAFormat,T.FloatType)
  texture.needsUpdate=true
  const ball=k=>new T.Vector4(...face.balls[k].c,face.balls[k].r)
  const uniforms={
    lnFace:{value:texture},lnBall:{value:[ball('1'),ball('-1')]},
    lnLidUp:{value:new T.Vector2()},lnLidLow:{value:new T.Vector2()},
    lnEyeTurn:{value:[new T.Vector4(0,0,0,1),new T.Vector4(0,0,0,1)]},lnTuck:{value:new T.Vector4(...face.tuck,0)},lnMoving:{value:0}
  }
  const shadows=[],pull=lidPull(face,meshes[1].geometry.attributes.position)
  for(let part=1;part<4;part++){
    const {geometry:g,material:m}=meshes[part],n=g.attributes.position.count,rows=data['v'+part]
    const at=[new Uint16Array(4*n),new Uint16Array(4*n)],by=[new Int16Array(4*n),new Int16Array(4*n)],lid=new Int16Array(4*n)
    const i8=data['i'+part],w8=data['w'+part],l4=data['l'+part]
    for(let r=0;r<rows.length;r++){
      const v=4*rows[r]
      for(let k=0;k<4;k++){
        at[0][v+k]=i8[8*r+k];at[1][v+k]=i8[8*r+4+k]
        by[0][v+k]=w8[8*r+k];by[1][v+k]=w8[8*r+4+k]
        lid[v+k]=l4[4*r+k]
      }
    }
    // Normalized shorts: the shader multiplies the whole numbers back. Plain shorts for a float
    // input make Direct3D browsers build the vertex shader again inside the first draw, and
    // floats would take twice the memory on up to 800,000 vertices.
    for(const [name,array] of [['lnAt0',at[0]],['lnAt1',at[1]],['lnBy0',by[0]],['lnBy1',by[1]],['lnLid',lid]])
      g.setAttribute(name,new T.BufferAttribute(array,4,true))
    const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
    m.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer)
      Object.assign(shader.uniforms,uniforms)
      let vs=after(shader.vertexShader,'#include <beginnormal_vertex>',normals+(part===1?skinNormal:''))
      vs=after(vs,'#include <begin_vertex>',part===1?skinPlace:part===2?featurePlace:place)
      shader.vertexShader=pars+(part===2?'varying float vLnTooth;\n':'')+vs
      // Skin behind the lips is the inside of the mouth.
      // The inner side of the skin only shows through an open mouth. Teeth and tongue darken with depth.
      // Front teeth of an open mouth stand in the shadow of the lips. Lift their enamel, or they read as grey stone.
      if(part<3)shader.fragmentShader='varying float vLnMouth;\n'+(part===2?'varying float vLnTooth;\n':'')+after(shader.fragmentShader,'#include <color_fragment>',part===1?
        'float lnInside=max(smoothstep(.35,.95,vLnMouth),gl_FrontFacing||vLnRest.y>'+(1000*face.balls['1'].c[1]-25).toFixed(1)+'?0.:1.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.02,.018),lnInside);':
        'diffuseColor.rgb*=mix(mix(vec3(1.),vec3(.2,.13,.12),vLnMouth),vec3(1.5,1.36,1.28),vLnTooth);')
    }
    m.customProgramCacheKey=()=>key+'-studio-face-1-'+part
    m.needsUpdate=true
    // The shadow comes from the same moved face. A shadow of the resting one lies in dark ribs over an open mouth.
    const shadow=meshes[part].customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
    shadow.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms)
      shader.vertexShader=pars+(part===2?'varying float vLnTooth;\n':'')+after(shader.vertexShader,'#include <begin_vertex>',normals+(part===2?featurePlace:place))
    }
    shadow.customProgramCacheKey=()=>'studio-face-shadow-1-'+(part===2?2:1)
    shadows.push(shadow)
  }
  const names=new Set([...shapes,...lids])
  const asked=Object.create(null),used=new Float32Array(shapes.length)
  let dirty=false
  const get=k=>asked[k]||0
  // A shut lid leaves nothing for the look and squint of the same eye, a pressed mouth nothing for the jaw.
  const weight=name=>{
    const side=/(Left|Right)$/.exec(name)?.[0]
    if(name==='jawOpen')return get(name)*(1-get('mouthClose'))
    return side&&/^eye(?!Blink)/.test(name)?get(name)*(1-get('eyeBlink'+side)):get(name)
  }
  const sum=new Float32Array(6*controls)
  return {names,uniforms,
    shape(name,value){
      if(!names.has(name))return false
      value=clamp(value)
      if(Math.abs(get(name)-value)<1e-4&&!(value===0&&get(name)))return true
      asked[name]=value;dirty=true
      return true
    },
    // Turn of one eyeball inside the head, in the frame of the game (forward is -z). The GLB looks along +z.
    look(side,q){uniforms.lnEyeTurn.value[side==='Left'?left:1-left].set(-q.x,q.y,-q.z,q.w)},
    sync(){
      if(!dirty)return false
      dirty=false
      let changed=false
      for(let i=0;i<shapes.length;i++){
        const w=weight(shapes[i])
        if(w!==used[i]){used[i]=w;changed=true}
      }
      if(changed){
        sum.fill(0)
        const n=3*controls,{move,turn}=data
        for(let i=0;i<used.length;i++)if(used[i]){
          const gain=used[i]*(gains[shapes[i]]||1),m=gain*scale[i],t=gain/127,at=n*i
          for(let k=0;k<n;k++){sum[k]+=m*move[at+k];sum[n+k]+=t*turn[at+k]}
        }
        for(let c=0,p=0,k=0;c<controls;c++,p+=8,k+=3){
          pixels[p]=sum[k];pixels[p+1]=sum[k+1];pixels[p+2]=sum[k+2]
          pixels[p+4]=sum[n+k];pixels[p+5]=sum[n+k+1];pixels[p+6]=sum[n+k+2]
        }
        texture.needsUpdate=true
        uniforms.lnMoving.value=Number(used.some(Boolean))
      }
      for(const side of ['Left','Right']){
        const w=k=>weight(k+side),i=side==='Left'?left:1-left
        let apart=0
        for(let k=0;k<used.length;k++)if(used[k])apart+=used[k]*pull[i][k]
        // Raised cheeks already narrow the eye. A squint on top of them may not shut it.
        const squint=w('eyeSquint')*Math.max(0,Math.min(1,(.75+Math.min(0,apart))/.5))
        uniforms.lnLidUp.value.setComponent(i,w('eyeBlink')*Math.max(.15,Math.min(1.7,1+apart))-.22*w('eyeWide')+.42*w('eyeLookDown')-.16*w('eyeLookUp')+.16*squint)
        uniforms.lnLidLow.value.setComponent(i,-.10*w('eyeWide')-.12*w('eyeLookDown')+.34*squint)
      }
      const last=3*(controls-1)
      uniforms.lnTuck.value.w=clamp((Math.hypot(sum[last],sum[last+1],sum[last+2])-.0006)/.0012)
      return true
    },
    dispose(){texture.dispose();for(const m of shadows)m.dispose()}
  }
}
