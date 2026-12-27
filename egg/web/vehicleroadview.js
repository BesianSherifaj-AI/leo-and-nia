import {surveySpan} from './places.js'
import * as T from './vendor/three.module.min.js'
import {firstRoads} from './roads.js'
import {batch} from './printslice.js'

function asphalt(){
  const n=256,c=document.createElement('canvas');c.width=c.height=n
  const g=c.getContext('2d'),data=g.createImageData(n,n)
  let seed=951
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for(let i=0;i<n*n;i++){
    const x=i%n,y=i>>8
    const u=110+35*(rnd()+rnd()-1)+4*Math.sin(x*.12)*Math.cos(y*.17)-9*Math.cos(x*Math.PI/64)
    data.data.set([u,u+1,u+2,255],i*4)
  }
  g.putImageData(data,0,0)
  const tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
  return tex
}
export function roadView(parent,keep){
  const root=new T.Group();parent.add(root)
  const tar=keep(new T.MeshStandardMaterial({map:keep(asphalt()),roughness:.92,side:T.DoubleSide,vertexColors:true}))
  const paint=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.7,side:T.DoubleSide}))
  const bulbs=keep(new T.MeshStandardMaterial({color:0xffedce,emissive:0xffc481}))
  const glows=new Map()
  let mark
  function draw(s,dark){
    bulbs.emissiveIntensity=dark*5
    const rev=[s.roadRev,s.arenaSite?.x,s.arenaSite?.z].join('/')
    if(mark===rev){
      for(const light of glows.values())light[4]=dark*(light[5]?2.25:1.8)
      return
    }
    mark=rev;glows.clear()
    for(const m of root.children)m.geometry.dispose()
    root.clear()
    const p=[],uv=[],ix=[],rgb=[],lines=batch(),lights=batch()
    let fixtures=0
    const box=(c,w,h,d,x,y,z,a=0)=>lines.add(new T.BoxGeometry(w,h,d),c,[x,y,z],undefined,[0,-a,0])
    for(const [k,r] of (s.roads||firstRoads).entries()){
      const {kind,points,width:w,yaw:a=0}=r,[x,z]=points[0],y=.009+k*.00016
      const part=(c,X,Y,Z,W,H,D)=>box(c,W,H,D,x+X*Math.cos(a)-Z*Math.sin(a),y+Y,z+X*Math.sin(a)+Z*Math.cos(a),a)
      if(kind==='sign'||kind==='lamp'){
        const lamp=kind==='lamp',h=lamp?3.6:1.65
        lines.add(new T.CylinderGeometry(.033,.056,h,10),0x465051,[x,h/2,z])
        part(0x636865,0,.13,0,.17,.26,.17)
        if(lamp){
          part(0x333637,0,h,0,.5,.13,.28);fixtures++
          if(r.id.startsWith('verge')){
            lines.add(new T.CylinderGeometry(.055,.108,.65,8),0x4c4b3a,[x,.33,z])
            lines.add(new T.CylinderGeometry(.062,.31,.19,8),0x504634,[x,h+.096,z])
            part(0x514637,0,h-.36,0,.34,.055,.32)
            for(const i of [-1,1])for(const j of [-1,1])part(0x38382e,i*.134,h-.19,j*.118,.023,.31,.023)
            lights.add(new T.CylinderGeometry(.126,.11,.26,8),0xffe2a1,[x,h-.2,z])
          }
          lights.add(new T.CylinderGeometry(.125,.11,.058,10),0xfff3d6,[x,h-.08,z])
          const verge=r.id.startsWith('verge')
          glows.set(r.id,[x,h-(verge?.65:.23),z,'#ffe1b6',dark*(verge?2.25:1.8),verge?.105:undefined])
        }else{
          for(const [radius,c,d] of [[.36,0xf3f1df,0],[.327,0xa22017,.023],[.25,0xe1e1d3,.046]])
            lines.add(new T.CylinderGeometry(radius,radius,.027,24),c,[x-d*Math.sin(a),h,z+d*Math.cos(a)],undefined,[Math.PI/2,0,a,'YXZ'])
        }
        continue
      }
      if(kind==='crossing'){for(let j=-3;j<=3;j++)part(0xe5e3d6,j*w/8,.017,0,w/14,.008,2);continue}
      if(kind==='parking'){
        part(0x545456,0,0,0,2.7,.022,5.1)
        for(const i of [-1,1])part(0xf2ecdb,1.27*i,.017,0,.072,.01,5)
        part(0xe1dece,0,.017,2.46,2.5,.01,.075)
        part(0xb2aea2,0,.08,1.96,1.65,.14,.17);continue
      }
      const rural=r.id==='outer'||r.id==='link1'||r.id==='link2'||r.id==='arena-lane'
      const colour=new T.Color(kind==='path'?0xffd8a3:rural?0xc6bfb2:0xb5b4b3)
      if(r.id==='arena-lane'){
        const [u,v]=points.at(-1),[x,z]=points.at(-2),angle=Math.atan2(u-x,v-z)
        // A flush paved apron meets the footpath. Never extend it towards a
        // moved court, or over an older house by the original gate.
        const site=s.arenaSite,dx=site?.x-u,dz=site?.z-v
        if(Math.hypot(dx,dz)<14&&dx*Math.sin(angle)+dz*Math.cos(angle)>13){
          const tiles=[0xb6a18a,0xbca892,0xb19c85,0xb5a189,0xbfae97]
          for(let i=0;i<12;i++)for(let j=-3;j<=3;j++){
            const a=.412*i+.08,d=.46*j
            box(tiles[(i*7+j*j+13)%5],.45,.019,.405,
              u+Math.sin(angle)*a+Math.cos(angle)*d,.012,v+Math.cos(angle)*a-Math.sin(angle)*d,-angle)
          }
        }
        for(const side of [-1,1]){
          const a=u+Math.cos(angle)*side*1.86,b=v-Math.sin(angle)*side*1.86
          // A pair of low entry walls, with copper caps and the mat's two colours.
          const tangent=Math.cos(angle)*side,normal=-Math.sin(angle)*side
          for(let j=0;j<4;j++){
            const off=.32+j*.42
            for(let row=0;row<3;row++)box([0xa69479,0xb5a288,0x897e6a,0xbfac94][(row+j)%4],
              .43,.175,.36,a+off*tangent,row*.17+.08,b+off*normal,-angle)
          }
          box(0xa16b4d,1.76,.063,.43,a+.94*tangent,.54,b+.94*normal,-angle)
          box(0x69402b,.28,1.46,.28,a,.73,b,-angle)
          box(0x503d30,.36,.082,.36,a,1.52,b,-angle)
          box(0xb87a56,.41,.036,.41,a,1.57,b,-angle)
          box(side<0?0x387478:0xa64830,.304,.66,.304,a,1.09,b,-angle)
          for(const y of [.76,1.41])box(0xe1be89,.32,.056,.32,a,y,b,-angle)
          lights.add(new T.CylinderGeometry(.1,.13,.22,8),0xffdfa3,[a,1.71,b]);fixtures++
          lines.add(new T.CylinderGeometry(.022,.19,.13,8),0x714635,[a,1.88,b])
          box(0x433a30,.35,.14,.35,a,.12,b,-angle)
        }
      }
      let travel=0
      for(let i=0;i<points.length;i++){
        const [X,Z]=points[i],[u,v]=points[i-1]||points[kind==='ring'||kind==='circuit'||r.id==='outer'?points.length-2:i]
        const [U,V]=points[i+1]||points[kind==='ring'||kind==='circuit'||r.id==='outer'?1:i]
        const angle=Math.atan2(U-u,V-v),dx=Math.cos(angle),dz=-Math.sin(angle)
        const length=i?Math.hypot(X-u,Z-v):0
        travel+=length
        const section=rural?[-1.2,-1.04,-.91,-.85,-.83,-.66,-.4,-.29,.29,.4,.66,.83,.85,.91,1.04,1.2]:[-1,1]
        for(const [h,j] of section.entries()){
          const b=p.length/3,l=section.length,edge=Math.abs(j)>1
          const wear=Math.sin(X*.81+Z*.26)*Math.cos(Z*.53-X*.088)
          const offset=j*w/2+(edge?.165*wear:0)
          p.push(X+dx*offset,y-(edge?Math.abs(j)>1.1?.022:.007:0),Z+dz*offset)
          uv.push(j*.5,travel/w)
          if(edge)rgb.push(1.04,.78,.46)
          else if(rural&&Math.abs(j)===.85)rgb.push(1.67+wear*.39,1.58+wear*.36,1.46+wear*.29)
          else if(rural&&Math.abs(j)===.4)rgb.push(.43,.405,.37)
          else rgb.push(...colour.toArray())
          if(h&&i)ix.push(b-l-1,b-1,b,b-l-1,b,b-l)
        }
        if(i&&kind!=='path'&&!rural){
          const a=Math.atan2(u-X,Z-v),L=length+.013
          for(const j of [-1,1]){
            const off=j*(w/2-.118)
            box(kind==='circuit'&&i%2?0xae3a2e:0xdeddd1,kind==='circuit'?.19:.061,.004,L,(X+u)/2+Math.cos(a)*off,y+.004,(Z+v)/2+Math.sin(a)*off,a)
          }
          if(w>4)for(let j=.5;j<length;j+=3)box(0xd8d6c9,.075,.004,1,u+(X-u)*j/length,y+.004,v+(Z-v)*j/length,a)
        }
      }
    }
    const add=(geo,mat)=>{const m=new T.Mesh(geo,mat);m.receiveShadow=true;root.add(m)}
    const g=new T.BufferGeometry()
    for(const [name,values,n] of [['position',p,3],['uv',uv,2],['color',rgb,3]])g.setAttribute(name,new T.Float32BufferAttribute(values,n))
    g.setIndex(ix);g.computeVertexNormals();if(p.length)add(g,tar)
    const b=lines.bake();if(b.index.count)add(b,paint)
    if(fixtures)add(lights.bake(),bulbs)
  }
  return {draw,glows}
}

// The grass and paving share the same survey, including edits and removals.
export function clearRoads(mask,s,survey){
  if(mask.userData.roads===(s.roadRev||0))return
  const canvas=mask.image,g=canvas.getContext('2d'),w=canvas.width
  if(mask.userData.roads!=null){g.resetTransform();survey(g,w)}
  mask.userData.roads=s.roadRev||0
  g.save();g.setTransform(w/surveySpan,0,0,w/surveySpan,w/2,w/2)
  g.lineCap='round';g.strokeStyle='#00ff00';g.fillStyle='#00ff00'
  for(const r of s.roads||firstRoads){
    if(r.kind==='parking'){
      g.save();g.translate(...r.points[0]);g.rotate(r.yaw);g.fillRect(-1.48,-2.67,2.96,5.34);g.restore()
    }
    if(r.points.length<2)continue
    if(r.id==='arena-lane'&&s.arenaSite){
      const [x,z]=r.points.at(-1),a=s.arenaSite
      if(Math.hypot(x-a.x,z-a.z)<16){
        g.save()
        g.strokeStyle='#b9e600';g.lineWidth=2.27
        g.beginPath();g.moveTo(x,z);g.lineTo(a.x+(x-a.x)*.66,a.z+(z-a.z)*.66);g.stroke()
        g.restore()
      }
    }
    g.beginPath();g.lineWidth=r.width+.47;for(const [x,z] of r.points)g.lineTo(x,z);g.stroke()
  }
  g.restore();mask.needsUpdate=true
}
