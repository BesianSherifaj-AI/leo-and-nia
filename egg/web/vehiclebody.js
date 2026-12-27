import * as T from './vendor/three.module.min.js'
import {batch} from './printslice.js'
import {easedBox} from './masonry.js'
import {solidGeometry} from './shapes3d.js'
import {spec,seatX,seatZ,wheelY,wheelZ} from './vehicle.js'
const pi=Math.PI,tau=2*pi,v=(...p)=>new T.Vector3(...p),mix=(a,b,t)=>a+(b-a)*t
const clamp=t=>Math.min(1,Math.max(0,t)),smooth=t=>clamp(t)**2*(3-2*clamp(t))
const black=0x171b20,rubber=0x222427,silver=0xbcc0bf,saddle=0xa16440,ink=0x303339
const X=[0,0,pi/2],Z=[pi/2,0,0]
function patch(n,m,fn){
  const g=new T.BufferGeometry(),p=[],ix=[]
  for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
    const k=p.length/3;p.push(...fn(i/n,j/m))
    if(i*j)ix.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals()
  return g
}
function group(parent,pos=[0,0,0]){
  const g=new T.Group();g.position.set(...pos);parent.add(g);return g
}
function sculpt(parent,materials,offset=[0,0,0]){
  const sets=new Map()
  function add(mat,colour,geo,pos=[0,0,0],rot,scale){
    if(!sets.has(mat))sets.set(mat,batch())
    sets.get(mat).add(geo,colour,pos.map((x,i)=>x-offset[i]),scale,rot)
  }
  const box=(mat,c,pos,size,r=.01,rot)=>add(mat,c,r?easedBox(...size,r):new T.BoxGeometry(...size),pos,rot)
  const rod=(mat,c,a,b,r,n=7,r2=r)=>{
    const d=v(...b).sub(v(...a)),q=new T.Quaternion().setFromUnitVectors(v(0,1,0),d.clone().normalize())
    add(mat,c,new T.CylinderGeometry(r2,r,d.length(),n),a.map((x,i)=>(x+b[i])/2),new T.Euler().setFromQuaternion(q).toArray())
  }
  function line(mat,c,path,r,k=5){
    add(mat,c,new T.TubeGeometry(new T.CatmullRomCurve3(path.map(p=>v(...p))),Math.max(4,path.length*2),r,k,false))
  }
  function* finish(){
    for(const [name,data] of sets){
      const g=data.bake(),m=new T.Mesh(g,materials[name]);m.castShadow=!['glass','led','rear'].includes(name);m.receiveShadow=true
      parent.add(m)
      yield
    }
  }
  return {add,box,rod,line,finish}
}
function* wheel(parent,m,x,z,r,mat,low){
  const pivot=group(parent,[x,r,z]),spin=group(pivot),b=sculpt(spin,mat),n=low?12:32
  const bike=m.kind==='bicycle',s=Math.sign(x)||1,w=bike?.041:m.two?.115:m.kind==='tractor'?.32:m.kind==='kart'?.17:.218
  const profile=bike?[[.89,-.2],[.96,-.5],[1,-.31],[1,.31],[.96,.5],[.89,.2]]:[[.66,-.45],[.84,-.51],[.96,-.48],[1,-.38],[1,.38],[.96,.48],[.84,.51],[.67,.45],[.66,-.45]]
  b.add('trim',rubber,patch(n,profile.length-1,(u,j)=>{const [R,D]=profile[Math.round(j*(profile.length-1))];return [w*D,Math.cos(tau*u)*r*R,Math.sin(tau*u)*r*R]}))
  const rim=bike?.91:.677
  if(!bike)b.add('metal',0x46494a,new T.CylinderGeometry(r*rim,r*rim,w*.69,n),[0,0,0],X)
  if(!low){
    for(const k of bike?[.9]:[.67,.71,.84,.97]){
      const face=k>.8?.495:.46
      b.add(k===.67||bike?'metal':'trim',k===.67||bike?silver:0x333437,new T.TorusGeometry(k*r,k===.67?.011:.0035,4,n),[s*w*face,0,0],[0,pi/2,0])
      yield
    }
    if(!bike){
      b.add('metal',0x777777,new T.CylinderGeometry(.48*r,.48*r,.021,n),[s*w*.36,0,0],X)
      for(const k of [-.22,0,.22])b.add('trim',0x101114,new T.TorusGeometry(.998*r,.0026,4,n),[w*k,0,0],[0,pi/2,0])
      yield
    }
    for(let i=0;i<(bike?18:5);i++){
      const a=tau*i/(bike?18:5)
      if(bike)b.rod('metal',silver,[0,0,0],[0,.91*r*Math.cos(a),.91*r*Math.sin(a)],.0028,4)
      else for(const f of [-1,1]){
        const A=a+f*.191
        b.rod('metal',0xcdd1d2,[s*w*.49,r*.15*Math.cos(a),r*.15*Math.sin(a)],[s*w*.449,r*.67*Math.cos(A),r*.67*Math.sin(A)],r*.087,5,r*.052)
      }
      if(i%3===2)yield
    }
    if(!bike){
      const face=s*w*.462
      for(let i=0;i<38;i++){
        const a=tau*i/38
        b.add('trim',0x111315,new T.BoxGeometry(w*.78,.002,.007),[0,r*Math.cos(a),r*Math.sin(a)],[a,0,.14])
        if(i%8===7)yield
      }
      b.add('metal',0x383a3b,new T.TorusGeometry(.414*r,.006,4,24),[s*w*.415,0,0],[0,pi/2,0])
      b.add('metal',silver,new T.TorusGeometry(.213*r,.004,4,24),[face,0,0],[0,pi/2,0])
      const brake=sculpt(pivot,mat)
      brake.box('paint',m.kind==='sports'?0xb73322:0x62676a,[s*w*.376,0,r*.431],[.024,r*.438,r*.159],.009)
      yield* brake.finish()
    }
    if(!bike)for(let i=0;i<5;i++)b.add('metal',silver,new T.CylinderGeometry(.009,.009,.009,6),[s*w*.51,r*.125*Math.cos(i*tau/5),r*.125*Math.sin(i*tau/5)],X)
    b.add('metal',bike?silver:ink,new T.CylinderGeometry(.185*r,.185*r,w*1.02,16),[0,0,0],X)
  }
  yield* b.finish();return {pivot,spin,r,front:z<0}
}
function* shell(root,m,mat,low,parts){
  const f=sculpt(root,mat),{length:L,width:W,height:H,base:B,radius:r,kind}=m
  const van=kind==='van',truck=kind==='pickup',sport=kind==='sports',tall=van||truck||kind==='offroad'
  const l=L*.5,w=W*.5,arch=r+.053,front=-B/2+arch+.022,end=truck?.6:B/2-arch-.024
  const belt=tall?H*.636:sport?.839:.903
  const sill=kind==='offroad'?.286:truck?.26:sport?.123:.163
  const width=z=>w*(1-.206*(Math.abs(z/l)**10)-.018*Math.cos(z/l*5))
  const waist=z=>belt+.043*z/l-.164*clamp(-z/l)**5-.045*clamp(z/l)**6
  const A=van?-l+.32:truck?-1.21:front-.105,C=truck?.83:l-.21
  const rise=van?.44:tall?.58:sport?.96:.83,tail=tall?.185:sport?1.06:.692
  const top=z=>H-.051-(tall?.072:.26)*((z-(A+C)/2+.12)/((C-A)/2))**2
  const roofPt=(z,k)=>[k*(width(z)*.825),top(z)+.063*(1-k**4),z]
  const glass=(z,h,s)=>[s*width(z)*(.964-.14*h+.024*Math.sin(pi*h)),mix(waist(z),top(z),h),
    z+(tall?0:.091)*Math.sin(pi*h)*Math.tanh((z-.3)*4)]
  const sidePoint=(z,j,s)=>{
    const d=Math.abs(Math.abs(z)-B/2),lift=d<arch?r+Math.sqrt(arch*arch-d*d):sill
    const bottom=d<arch?lift:sill
    const ridge=.255+.56*smooth((z-front)/(end-front))
    const crease=.018*Math.exp(-((j-ridge)**2)*59)-.014*Math.exp(-((j-ridge+.155)**2)*30)
    const bulge=.019*Math.exp(-((d/arch)**2))+crease*Math.sin(j*pi)*smooth((z-front)*3)*smooth((end-z)*3)
    return [s*(width(z)*(.953+.04*Math.sin(pi*j)+.017*Math.sin(j*pi*3)+.015*Math.exp(-((j-.81)**2)*220))+bulge),mix(bottom,waist(z),j),z]
  }
  const upper=(z,x)=>[x*width(z)*.958,waist(z)+.049*(1-x**4)+.038*Math.exp(-((Math.abs(x)-.74)**2)*68)*Math.sin(pi*clamp((z+l)/(A+l))),z]
  function panel(b,s,a,e,n){
    b.add('paint',m.paint,patch(n,low?3:19,(u,j)=>sidePoint(mix(a,e,u),j,s)))
  }
  for(const s of [-1,1]){
    const hinge=[s*width(front)*.97,0,front],door=group(root,hinge),d=sculpt(door,mat,hinge)
    parts.doors.push({s,door})
    for(const [a,e] of [[-l,front],[end,l]]){
      // Sample both sides of each wheel cut to keep the sill vertical at its ends.
      const z=a<0?-B/2:B/2
      const stations=[a,z-arch-.001,z-arch]
      for(let i=1;i<=(low?8:24);i++)stations.push(z-arch*Math.cos(i*pi/(low?8:24)))
      stations.push(z+arch+.001,e)
      for(let i=1;i<7;i++)stations.push(z<0?mix(-l,z-arch-.002,i/7):mix(z+arch+.002,l,i/7))
      const samples=stations.sort((a,b)=>a-b).filter((q,i)=>q>=a-1e-5&&q<=e+1e-5&&(!i||q-stations[i-1]>.00001))
      f.add('paint',m.paint,patch(samples.length-1,low?3:7,(u,j)=>sidePoint(samples[Math.round(u*(samples.length-1))],j,s)))
      if(!low){
        const lip=Array.from({length:15},(_,i)=>{
          const q=z-arch*Math.cos(i*pi/14)
          return [s*(width(q)*.961+.008),r+arch*Math.sin(i*pi/14),q]
        })
        lip.unshift([lip[0][0],sill,z-arch]);lip.push([lip.at(-1)[0],sill,z+arch])
        f.line('trim',tall?black:m.paint,lip,tall?.029:.014)
        f.add('trim',black,patch(24,1,(u,j)=>[s*(width(z)*.959-j*.265),r+arch*Math.sin(pi*u),z-arch*Math.cos(pi*u)]))
      }
        yield
    }
    panel(d,s,front,end,low?5:23)
    const edge=(z,j)=>glass(z,j,s)
    const glassPanel=(b,a,e,back=false)=>{
      b.add(back&&van?'paint':'glass',back&&van?m.paint:0xb2c8cd,patch(low?4:11,5,(u,h)=>edge(mix(a+h*(a===A?rise:0),e-h*(e===C?tail:0),u),h)))
    }
    const split=Math.min(end,C-tail-.04)
    glassPanel(d,A,split)
    if(split<C)glassPanel(f,split,C,true)
    for(const [a,e] of [[A,split],[split,C]]){
      const b=a===A?d:f
      b.line('trim',black,[edge(a,0),edge((a+e)/2,0),edge(e,0)],.022)
      if(!low)b.line('metal',silver,[edge(a,.018),edge((a+e)/2,.018),edge(e,.018)],.006)
      yield
    }
    for(const [z,q,radius] of [[A,A+rise,.033],[C,C-tail,tall?.088:.059],[split,split,.034]]){
      f.line(z===split?'trim':'paint',z===split?ink:m.paint,[edge(z,0),edge((z+q)/2,.5),edge(q,1)],radius,8)
      yield
    }
    if(!low){
      const list=Array.from({length:13},(_,j)=>edge(mix(A+rise,C-tail,j/12),1))
      f.line('metal',0x8b9598,list.map(([x,y,z])=>[x+s*.027,y-.021,z]),.009)
      f.add('paint',m.paint,patch(8,12,(u,h)=>{
        const z=C-h*tail-(tall?.23:.257)*(1-u)*(1-.24*h),p=edge(z,h)
        p[0]+=s*.011;return p
      }))
      f.line('trim',ink,Array.from({length:9},(_,i)=>edge(C-tail*i/8-.145,i/8)),.016)
      d.line('metal',0x899295,Array.from({length:9},(_,i)=>{
        const p=sidePoint(mix(front,end,i/8),.806+.08*i/8,s);p[0]+=s*.002;return p
      }),.003)
    }
    f.line('paint',m.paint,Array.from({length:9},(_,i)=>edge(mix(A+rise,C-tail,i/8),1)),.043,7)
    if(!low){
      f.add('trim',0x12151b,patch(16,2,(u,j)=>{
        const z=mix(A+rise-.07*(1-j),C-tail+.05*(1-j),u),p=edge(z,.86+.14*j)
        p[0]+=s*.006;return p
      }))
      f.line('trim',black,[edge(A,.02),edge(A+rise*.45,.45),edge(A+rise,1)],.035)
    }
    if(!low){
      for(const z of [front,end])d.line('trim',black,Array.from({length:7},(_,i)=>sidePoint(z,i/6,s)),.005)
      d.box('trim',ink,[s*(w-.123),belt*.68,(front+end)/2],[.06,.34,end-front-.06],.032)
      d.box('trim',saddle,[s*(w-.158),belt*.65,(front+end)/2],[.052,.114,end-front-.11],.02)
      d.box('metal',silver,[s*(w-.183),belt*.76,front+.26],[.032,.037,.167],.014)
      d.box('trim',black,[s*w,belt-.12,end-.184],[.041,.043,.208],.018)
      d.box('metal',0x8e9494,[s*(w+.012),belt-.112,end-.184],[.038,.022,.173],.009)
      d.rod('trim',ink,[s*w,belt-.04,front+.128],[s*(w+.12),belt+.043,front+.12],.03)
      d.add('paint',m.paint,new T.SphereGeometry(1,16,9),[s*(w+.137),belt+.079,front+.125],undefined,[.13,.072,.092])
      const mirrorGeo=new T.CircleGeometry(1,22)
      const uv=mirrorGeo.attributes.uv
      for(let j=0;j<uv.count;j++)uv.setX(j,(s<0?.01:.64)+uv.getX(j)*.35)
      const mirror=new T.Mesh(mirrorGeo,mat.mirror)
      mirror.scale.set(.116,.06,1);mirror.rotation.y=-s*.28
      mirror.position.set(s*(w+.14)-hinge[0],belt+.082,.207);door.add(mirror)
      f.box('trim',black,[s*(w-.047),sill+.013,0],[.08,.067,B-2*arch],.024)
    }
    yield* d.finish()
  }
  if(!low){
    for(const s of [-1,1]){
      f.box('trim',ink,[s*(w-.206),belt*.51,1.095],[.28,belt*.69,.71],.06)
      f.box('trim',ink,[s*(w-.163),belt*.48,-B/2],[.193,belt*.72,.891],.066)
        yield
    }
    if(!truck)f.box('leather',ink,[0,belt-.17,l-.482],[W*.778,.247,.68],.056)
  }
  f.box('trim',black,[0,sill+.04,0],[W*.76,.104,L*.91],.03)
  f.add('paint',m.paint,patch(16,8,(i,j)=>upper(mix(-l,A,i),j*2-1)))
  f.add('paint',m.paint,patch(16,6,(i,j)=>upper(mix(C,l,i),j*2-1)))
  f.add('paint',m.paint,patch(12,9,(i,j)=>roofPt(mix(A+rise,C-tail,i),j*2-1)))
  for(const [a,b,rear] of [[A,A+rise,false],[C,C-tail,true]]){
    const point=(u,h)=>{
      const z=mix(a,b,h),x=u*2-1,p=glass(z,h,x)
      p[1]+=(1-x**4)*mix(.049,.063,h);p[2]+=(rear?1:-1)*.077*(1-x*x)*Math.sin(h*pi)
      return p
    }
    f.add('glass',0xb4c9ce,patch(16,7,point))
    if(!low){
      f.add('trim',0x181d21,patch(18,2,(u,j)=>{
        const p=point(u,.904+.096*j-.052*(2*u-1)**6)
        p[2]+=rear?.004:-.004;return p
      }))
      for(const u of [0,1])f.line('trim',black,[point(u,0),point(u,.5),point(u,1)],.028)
    }
    for(const h of [0,1])f.line('trim',black,[point(0,h),point(.5,h),point(1,h)],.021)
      yield
  }
  if(truck){
    f.box('trim',ink,[0,belt+.012,(l+C)/2],[W*.81,.025,l-C],.008)
    for(const s of [-1,1]){f.box('paint',m.paint,[s*w*.86,belt+.09,(l+C)/2],[.122,.23,l-C],.02);yield}
  }
  if(!low&&!truck){
    const roofEdge=C-tail
    f.add('paint',m.paint,patch(18,4,(u,h)=>{
      const p=roofPt(roofEdge,(2*u-1)*.994);p[2]+=.112*h;p[1]+=.016+.017*h;return p
    }))
    f.line('rear',0xff3821,[-.5,0,.5].map(x=>{const p=roofPt(roofEdge,x);p[2]+=.103;return p}),.009)
  }
  const boot=group(root,[0,waist(l),l]),hatch=sculpt(boot,mat,[0,waist(l),l]);parts.boot=boot
  for(const sign of [-1,1]){
    const b=sign>0?hatch:f,z=sign*l
    const nose=(x,j,offset=0)=>[Math.abs(x)*sidePoint(z,j,Math.sign(x))[0],mix(sill,waist(z),j)+.049*(1-x**4)*j,
      z+sign*((1-x*x)*(.082+.107*Math.sin(j*pi*.94))+offset)]
    b.add('paint',m.paint,patch(24,2,(u,j)=>{const x=2*u-1,p=nose(x,1);p[2]=mix(p[2],z-sign*.008,j);return p}))
    b.add('paint',m.paint,patch(24,9,(u,j)=>nose(u*2-1,j)))
    b.add('trim',0x0b0f14,patch(18,3,(u,j)=>nose((u*2-1)*(.84-j*.147),.044+j*.26,.015)))
    if(sign<0&&!low){
      b.line('metal',0x575b61,[-.805,-.52,0,.52,.805].map(x=>nose(x,.054,.034)),.009)
      b.line('trim',0x141619,[-.94,-.65,0,.65,.94].map(x=>nose(x,.968,.006)),.004)
    }
    for(const s of [-1,1]){
      const lamp=(u,j)=>nose(s*(.32+u*.655-.06*j),.69+.159*u+.174*j*(1-u*.34),.012)
      b.add('trim',0x0e151e,patch(12,3,lamp))
      if(sign<0&&!low)for(let i=0;i<3;i++){
        const pt=lamp(.316+.197*i,.35)
        b.add('metal',0xc7d2da,new T.SphereGeometry(1,8,4),pt,undefined,[.026,.022,.016])
      }
      const ribbon=Array.from({length:7},(_,i)=>lamp(i/6,.54))
      b.line('metal',silver,Array.from({length:7},(_,i)=>lamp(i/6,.96)),.007)
      b.line(sign<0?'led':'rear',sign<0?0xe1f5ff:0xff1f13,ribbon,.011)
      b.line(s<0?'left':'right',0xff9618,[lamp(.83,.03),lamp(.94,.03),lamp(1,.03)],.012)
      if(!low&&sign<0){
        const slit=[nose(s*.865,.33,.01),nose(s*.84,.48,.012),nose(s*.82,.595,.013)]
        b.line('trim',ink,slit,.038);b.line('led',0xf1faff,slit.map(([x,y,z])=>[x,y,z-.03]),.009)
      }
      yield
    }
    if(!low)for(let i=0;i<3;i++)b.line('trim',ink,[-.7,0,.7].map(u=>nose(u,.102+.057*i,.018)),.008)
    b.line('trim',black,[-1,-.75,0,.75,1].map(x=>nose(x,.02,.002)),.025)
  }
  yield* hatch.finish();yield* f.finish()
  // Apply a continuous bow to the whole coach, trim and lenses included.
  // This keeps every panel joint closed while rolling the upper corners under.
  const meshes=[]
  root.traverse(obj=>{if(obj.isMesh)meshes.push(obj)})
  for(const obj of meshes){
    const geo=obj.geometry,a=geo.attributes.position
    const delta=obj.parent===root?0:obj.parent.position.z
    for(let i=0;i<a.count;i++){
      const x=a.getX(i)+(obj.parent===root?0:obj.parent.position.x),y=a.getY(i)+(obj.parent===root?0:obj.parent.position.y),z=a.getZ(i)+delta
      const nose=smooth((-z-B*.5-.035)/(l-B*.5)),shoulder=smooth((y-belt+.17)/.43)
      a.setZ(i,a.getZ(i)+nose*(.027+.084*(x/w)**4+.076*shoulder)-.052*smooth((z-C+.24)/.54)*shoulder)
      a.setY(i,a.getY(i)-nose*.034*smooth((y-sill)/.45))
    }
    geo.computeVertexNormals()
    yield
  }
}
export function* makeBodyJob(parent,t,mat,low=false,solids){
  const m=spec(t),root=group(parent),coach=group(root)
  const parts={root,coach,wheels:[],doors:[],belts:[],pedals:[],wipers:[]}
  root.visible=false
  if(m.kind!=='boat')for(const z of [-m.base/2,m.base/2])for(const s of m.two?[0]:[-1,1]){
    const r=m.kind==='tractor'&&z<0?.387:m.radius
    parts.wheels.push(yield* wheel(root,m,s*(m.width/2-(m.kind==='tractor'?.16:.119)),z,r,mat,low))
  }
  if(t.body&&solids?.[t.body]){
    const g=solidGeometry(solids,t.body,low?10:24),size=g.boundingBox.getSize(v());g.center()
    const mesh=new T.Mesh(g,mat.paint.clone());mesh.material.vertexColors=false;mesh.material.color.set(m.paint)
    mesh.scale.set(m.width/size.x,m.height/size.y,m.length/size.z);mesh.position.y=m.height/2+.12;coach.add(mesh)
    yield
  }else if(m.cabin)yield* shell(coach,m,mat,low,parts)
  else yield* special(coach,m,mat,low,parts)
  if(!low)yield* interior(coach,m,mat,parts)
  root.visible=true
  return parts
}
export function makeBody(parent,t,mat,low=false,solids){
  const job=makeBodyJob(parent,t,mat,low,solids)
  let step
  do{step=job.next()}while(!step.done)
  return step.value
}
function* interior(root,m,mat,parts){
  const f=sculpt(root,mat),w=m.width/2,x=seatX(m,-1),z=seatZ(m),h=m.hip,Y=wheelY(m),Z0=wheelZ(m)
  const dash=Z0-.197
  for(const side of m.single?[-1]:[-1,1]){
    const q=seatX(m,side)
    if(m.two){f.box('leather',black,[0,h-.042,z],[.24,.092,.39],.044);continue}
    const leather=m.cabin?saddle:ink
    f.box('leather',leather,[q,h-.077,z-.058],[.478,.126,.47],.058)
    f.box('leather',leather,[q,h+.237,z+.146],[.476,.594,.145],.066,[-.164,0,0])
    f.box('leather',ink,[q,h+.26,z+.215],[.45,.586,.081],.035,[-.164,0,0])
    for(const s of [-1,1]){
      f.box('leather',leather,[q+s*.196,h+.222,z+.064],[.095,.494,.145],.043,[-.175,0,s*.068])
      f.box('leather',leather,[q+s*.191,h-.014,z-.086],[.093,.089,.39],.04)
      if(m.cabin)f.rod('metal',silver,[q+s*.065,h+.5,z+.18],[q+s*.065,h+.619,z+.18],.008)
    }
    for(let i=0;i<5;i++)f.box('leather',0x975637,[q,h+.08+i*.069,z+.038+i*.012],[.283,.069,.061],.026,[-.17,0,0])
    if(m.cabin){
      f.box('leather',saddle,[q,h+.687,z+.171],[.293,.226,.153],.062,[-.17,0,0])
      const belt=group(root),b=sculpt(belt,mat)
      b.line('trim',black,[[q+side*.24,h+.58,z+.13],[q+side*.16,h+.48,z-.11],[q-side*.16,h+.085,z-.168],[q-side*.21,h+.039,z],[q+side*.21,h+.074,z-.08]],.023,5)
      b.box('metal',silver,[q-side*.211,h+.044,z],[.045,.073,.025],.007)
      yield* b.finish();parts.belts.push({side,belt})
    }
    yield
  }
  if(m.two){
    f.rod('metal',silver,[-.285,Y,Z0],[.285,Y,Z0],.014)
    for(const s of [-1,1])f.rod('trim',black,[s*.18,Y,Z0],[s*.29,Y,Z0],.023)
    yield* f.finish();return
  }
  if(m.cabin){
    // Sweep the pad, reveal and lower kick panel around the occupants.
    const dashPoint=(u,j)=>{
      const a=2*u-1,trough=Math.exp(-((a-.02)**2)*13)
      const profile=[[-.26,.026],[-.061,.049],[.06,.042],[.087,.023],[.103,-.047],[.106,-.078],[.099,-.108],[.082,-.185],[-.118,-.295],[-.179,-.56]]
      const [depth,dy]=profile[j]
      return [a*w*.94,Y+dy+.013*a*a-.029*trough,dash+depth+.082*a*a]
    }
    for(const [from,to,colour] of [[0,4,0x302e30],[4,5,0x15181d],[5,8,saddle],[8,9,ink]]){
      f.add(from===5?'leather':'trim',colour,patch(26,to-from,(u,j)=>dashPoint(u,Math.round(mix(from,to,j)))));yield
    }
    for(const j of [4,5,7])f.line('metal',silver,Array.from({length:12},(_,i)=>dashPoint(i/11,j)),j===5?.006:.003)
    f.box('leather',black,[0,Y-.267,dash-.19],[m.width*.87,.394,.061],.025)
    f.box('leather',ink,[0,h+.011,z-.49],[.298,.298,.342],.062,[-.14,0,0])
    for(const s of [-1,1])f.line('metal',0x9b9a96,[[s*.113,h+.01,z+.085],[s*.122,h+.083,z-.24],[s*.127,Y-.15,dash+.086]],.009)
    for(const i of [-1,1]){
      f.box('trim',black,[i*w*.726,Y-.06,dash+.123],[.167,.086,.028],.012)
      for(let j=0;j<4;j++)f.box('metal',0x7c8285,[i*w*.726,Y-.086+j*.018,dash+.142],[.15,.006,.004],0)
      yield
    }
    f.box('leather',ink,[0,h-.05,z-.24],[.232,.223,.735],.041)
    f.box('metal',silver,[0,h+.062,z-.273],[.19,.016,.24],.007)
    f.box('trim',black,[0,h+.074,z-.279],[.176,.023,.214],.009)
    f.rod('metal',silver,[0,h+.081,z-.287],[0,h+.113,z-.287],.041,18)
    f.box('trim',black,[.016,Y+.025,dash+.135],[.345,.19,.026],.012,[-.13,0,0])
    f.box('metal',0x30495d,[.016,Y+.024,dash+.15],[.317,.159,.005],0,[-.13,0,0])
    f.line('dial',0x8fc8ff,[[-.125,Y+.029,dash+.159],[-.05,Y+.012,dash+.159],[.034,Y+.048,dash+.153],[.146,Y+.064,dash+.152]],.0027)
    for(let i=0;i<6;i++)f.box('dial',silver,[-.091+.043*i,Y-.032,dash+.165],[.015,.005,.003],0)
    const mirrorY=m.height-.155
    f.rod('trim',black,[0,mirrorY,dash+.17],[0,mirrorY+.116,dash+.225],.009)
    f.box('trim',black,[0,mirrorY,dash+.174],[.268,.083,.038],.016)
    const mirror=new T.Mesh(new T.PlaneGeometry(.25,.068),mat.mirror)
    mirror.position.set(0,mirrorY,dash+.196);root.add(mirror);parts.mirror=mirror
    const van=m.kind==='van',truck=m.kind==='pickup',A=van?-m.length/2+.32:truck?-1.21:-m.base/2+m.radius+.075-.105
    const belt=van||truck||m.kind==='offroad'?m.height*.636:m.kind==='sports'?.839:.903
    for(const s of [-1,1]){
      const base=group(root,[s*.328,belt-.012,A-.041]),wiper=group(base),b=sculpt(wiper,mat)
      base.rotation.x=Math.atan2(van?.44:m.kind==='electric'?.775:.67,m.height-belt)
      b.rod('trim',black,[0,0,0],[.456,.053,0],.007)
      b.rod('trim',black,[.124,.04,0],[.566,.05,.015],.012)
      yield* b.finish();parts.wipers.push(wiper)
    }
  }
  f.rod('trim',black,[x,Y-.138,dash-.035],[x,Y,Z0],.047,12)
  const column=group(root,[x,Y,Z0]);column.rotation.x=-.285
  const wheel=group(column),b=sculpt(wheel,mat);parts.wheel=wheel
  b.add('trim',0x171a1f,new T.TorusGeometry(.17,.021,9,40))
  for(const a of [0,pi,-pi/2]){
    const d=Math.cos(a),e=Math.sin(a)
    b.box('metal',silver,[.104*d,.104*e,-.005],[.119,.044,.025],.011,[0,0,a])
    b.box('trim',ink,[.102*d,.102*e,.007],[.109,.035,.014],.006,[0,0,a])
    if(e===0||d<-.9)for(let i=0;i<3;i++)b.box('dial',silver,[d*(.094+.017*i),0,.015],[.009,.004,.002],0)
  }
  b.add('trim',0x2b2d31,new T.SphereGeometry(1,20,10),[0,0,.007],undefined,[.087,.069,.036])
  for(const s of [-1,1]){
    b.line('metal',0xbcc0c1,[[s*.15,.017,.015],[s*.104,.023,.026],[s*.07,.029,.029],[s*.065,-.034,.029],[s*.03,-.142,.016]],.005)
    b.line('leather',0xb88763,Array.from({length:17},(_,i)=>[s*.158*Math.sin(i*pi/16),.158*Math.cos(i*pi/16),.016]),.0018)
  }
  yield* b.finish()
  const dial=group(root,[x,Y+.049,dash+.096]),g=sculpt(dial,mat)
  g.box('trim',0x10151e,[0,0,0],[.352,.155,.038],.017)
  for(const s of [-1,1]){
    g.add('dial',silver,new T.TorusGeometry(.058,.0016,4,36,4.64),[s*.081,0,.023],[0,0,-.74])
    for(let i=0;i<=16;i++){
      const a=-.74+4.64*i/16
      g.box('dial',i>14?0xf97e4b:0xbad9ea,[s*.081+.052*Math.cos(a),.052*Math.sin(a),.023],[i%4?.005:.011,.002,.002],0,[0,0,a])
    }
  }
  yield* g.finish()
  if(m.cabin&&typeof document!=='undefined'){
    const display=(at,W,H,parent)=>{
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=208
      const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace
      const panel=new T.Mesh(new T.PlaneGeometry(W,H),new T.MeshBasicMaterial({map:tex,toneMapped:false}))
      panel.position.set(...at);parent.add(panel)
      return {ctx:canvas.getContext('2d'),tex}
    }
    parts.instruments=display([0,0,.029],.339,.14,dial)
    parts.console=display([.016,Y+.025,dash+.169],.317,.159,root)
  }
  const needle=group(dial,[-.081,0,.026]),needleShape=sculpt(needle,mat)
  needleShape.box('dial',0xff9064,[0,.022,0],[.003,.048,.003],0);yield* needleShape.finish();parts.needle=needle
  for(const i of [-1,1]){
    const pedal=group(root,[x+i*.086,m.kind==='kart'?.172:.306,z-.64]),b=sculpt(pedal,mat)
    b.rod('metal',silver,[0,0,0],[0,-.084,.02],.008)
    b.box('trim',black,[0,-.09,.02],[.071,.095,.029],.009,[-.27,0,0]);yield* b.finish();parts.pedals.push({pedal,brake:i<0})
    yield
  }
  yield* f.finish()
}
function* special(root,m,mat,low,parts){
  const f=sculpt(root,mat),{paint:c,kind,base:B,radius:r}=m
  if(m.two){
    const bike=kind==='bicycle',axle=[0,r,B/2],hub=[0,r,-B/2],crank=[0,.295,-.013]
    const seat=[0,m.hip-.07,.1],stem=[0,wheelY(m),wheelZ(m)]
    const head=[0,wheelY(m)-.21,-B/2+.115]
    if(bike){
      for(const [a,b] of [[axle,crank],[axle,seat],[seat,head],[crank,head],[seat,crank]])
        {f.rod('paint',c,a,b,.024,10,.017);yield}
      for(const [o,R] of [[crank,.098],[axle,.046]])
        f.add('metal',silver,new T.TorusGeometry(R,.009,5,28),[.062,o[1],o[2]],[0,pi/2,0])
      for(const s of [-1,1])f.rod('trim',black,[.062,.295+s*.099,-.013],[.062,r+s*.043,B/2],.005)
      const pedals=group(root,crank),b=sculpt(pedals,mat)
      for(const s of [-1,1]){
        b.rod('metal',silver,[s*.071,0,0],[s*.071,0,s*.142],.012)
        b.box('trim',black,[s*.117,0,s*.142],[.102,.024,.07],.006)
        yield
      }
      yield* b.finish();parts.crank=pedals
    }else{
      f.box('trim',ink,[0,.257,.024],[.38,.093,.99],.044)
      f.add('paint',c,new T.SphereGeometry(1,22,14),[0,.489,.304],undefined,[.234,.235,.42])
      f.line('paint',c,[[0,.236,-.23],[0,.335,-.398],head],.118,12)
      f.add('paint',c,new T.SphereGeometry(1,18,12),[0,.614,-.454],undefined,[.251,.346,.129])
      f.rod('led',0xfcebc3,[0,.83,-.528],[0,.83,-.594],.079,20)
      f.box('rear',0xe94425,[0,.55,.711],[.232,.054,.036],.014)
    }
    for(const s of [-1,1]){f.rod('metal',ink,[s*.047,hub[1],hub[2]],head,.016);yield}
    f.rod('metal',silver,head,stem,.021)
    f.rod('trim',black,[0,m.hip-.035,.09],[0,.4,.052],.021)
  }else if(kind==='boat'){
    const hull=(u,h)=>{
      const a=tau*u,z=-Math.cos(a),bow=Math.max(0,-z)
      return [.68*Math.sin(a)*(.8+.24*h)*(1-.36*bow),-.19+h*(.648+.145*bow**4),z*(1.15+.23*h)]
    }
    f.add('paint',c,patch(44,5,hull))
    f.add('trim',0xe2d8be,patch(44,4,(u,h)=>{const [x,y,z]=hull(u,1);return [x*(1-.23*h),mix(y,.06,h),z*(1-.2*h)]}))
    f.add('leather',0x875e3c,new T.CylinderGeometry(1,1,.035,40),[0,.065,0],undefined,[.578,1,1.19])
    for(const h of [.64,.96]){f.line(h>.9?'trim':'metal',h>.9?ink:silver,Array.from({length:41},(_,i)=>hull(i/40,h)),h>.9?.036:.017);yield}
    f.box('trim',ink,[0,.312,1.296],[.31,.394,.324],.073)
    f.box('metal',silver,[0,.044,1.417],[.116,.42,.128],.03)
    f.box('trim',0xece4d4,[0,.475,-.562],[.974,.494,.21],.073)
    f.add('glass',0xa8babf,patch(12,3,(u,h)=>[(u-.5)*1.13,.704+h*.255,-.592+h*.113+.13*(2*u-1)**2]))
  }else if(kind==='kart'){
    f.box('trim',ink,[0,.132,0],[.722,.065,1.63],.027)
    f.box('paint',c,[0,.19,-.862],[1.15,.182,.277],.082)
    f.box('paint',c,[0,.295,-.661],[.38,.282,.167],.064,[.51,0,0])
    for(const s of [-1,1]){
      f.box('paint',c,[s*.477,.216,.043],[.297,.185,.65],.069)
      f.line('metal',silver,[[s*.55,.119,.644],[s*.55,.12,.04],[s*.48,.148,-.441],[s*.255,.16,-.815]],.021)
      yield
    }
    f.box('metal',ink,[0,.344,.718],[.524,.292,.269],.047)
    for(let i=0;i<7;i++){f.box('metal',silver,[0,.322+i*.021,.746],[.54,.012,.273],0);if(i%2)yield}
  }else{
    f.box('trim',black,[0,.442,.03],[.824,.252,2.65],.081)
    f.box('paint',c,[0,.878,-.641],[.871,.748,1.48],.124)
    f.box('trim',ink,[0,.842,-1.381],[.684,.5,.062],.028)
    for(let i=-7;i<=7;i++){f.box('metal',silver,[i*.041,.836,-1.413],[.012,.418,.01],0);if(i%3===0)yield}
    f.rod('trim',ink,[.317,1.211,-.488],[.317,1.863,-.488],.043,12)
    for(const s of [-1,1]){
      f.rod('led',0xffebd3,[s*.31,1.117,-1.306],[s*.31,1.117,-1.417],.077,18)
      f.box('paint',c,[s*.734,1.23,.941],[.438,.103,1.076],.039)
      f.rod('trim',ink,[s*.5,.73,.927],[s*.5,2.068,.927],.044)
      f.rod('trim',ink,[s*.5,1.063,-.217],[s*.5,2.068,-.217],.03)
      yield
    }
    f.box('paint',c,[0,2.113,.376],[1.27,.112,1.521],.049)
    const trailer=group(root,[0,0,1.48]),b=sculpt(trailer,mat);parts.trailer=trailer
    b.box('metal',ink,[0,.33,1.13],[.145,.153,2.45],.031)
    b.box('trim',0x795334,[0,.664,2.17],[1.57,.113,2.45],.035)
    for(const s of [-1,1]){
      for(let j=0;j<3;j++)b.box('leather',0x966b43,[s*.757,.806+j*.135,2.17],[.056,.121,2.46],.012)
      for(const z of [1,2.18,3.34])b.box('metal',ink,[s*.791,.886,z],[.046,.54,.058],.006)
      b.box('trim',0x855939,[0,.922,2.17+s*1.196],[1.49,.429,.055],.012)
      const built=yield* wheel(trailer,m,s*.854,2.36,.343,mat,low)
      parts.wheels.push({...built,front:false})
      yield
    }
    yield* b.finish()
  }
  if(kind==='kart'||kind==='tractor')for(const s of [-1,1]){
    f.rod('metal',ink,[-m.width*.44,s<0&&kind==='tractor'?.387:r,s*B/2],[m.width*.44,s<0&&kind==='tractor'?.387:r,s*B/2],.053)
    yield
  }
  yield* f.finish()
}
