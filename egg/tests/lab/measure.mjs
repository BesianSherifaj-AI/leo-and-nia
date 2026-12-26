import {Vector3,Triangle,Box3,Ray} from '../../web/vendor/three.module.min.js'
import {jointLimits} from '../../web/engine.js'

const vec=p=>Array.isArray(p)?new Vector3(...p):new Vector3(p.x,p.y,p.z)
const world=b=>b.getWorldPosition(new Vector3())
const round=x=>Math.round(x*100)/100

// Projection onto the limb's bend plane is unstable near full extension.
export function bend(a,b,c,pole){
  const axis=c.clone().sub(a).normalize()
  const off=x=>x.clone().sub(a).projectOnPlane(axis)
  const mid=off(b),want=off(pole)
  if(mid.length()<.008||want.length()<.008)return null
  const degrees=a.clone().sub(b).angleTo(c.clone().sub(b))*180/Math.PI
  return (mid.dot(want)<0?-1:1)*(180-degrees)
}

export function contacts(body){
  const {bones,marks={}}=body,plants={},max={},angles={},samples={}
  const origin={}
  for(const k of ['l','r']){
    const foot=bones['foot_'+k]
    // Recover the support below the ankle in bind pose for unmarked drafts.
    const bind=foot.matrixWorld.clone()
    const mesh=body.meshes.find(m=>m.skeleton?.bones.includes(foot))
    if(mesh)bind.copy(mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(foot)]).invert()
    const at=new Vector3().setFromMatrixPosition(bind)
    at.y=0;origin[k]=at.applyMatrix4(bind.invert())
  }
  function sample(p,t){
    function record(key,error,side){
      if(!Number.isFinite(error))throw Error('Invalid '+key)
      samples[key]=(samples[key]||0)+1
      if(!max[key]||error>max[key].mm)max[key]={mm:round(error),side,t:round(t)}
    }
    for(const [side,k] of [['left','l'],['right','r']]){
      const bone=id=>bones[id+'_'+k],pos=id=>world(bone(id))
      const mark=(id,parent)=>marks[id+'_'+k]&&bone(parent).localToWorld(vec(marks[id+'_'+k]))
      const palm=mark('palm','hand')||pos('hand').lerp(pos('middle_01'),.5)
      record('palm',1000*palm.distanceTo(vec(side==='left'?p.left:p.hand)),side)
      const foot=p.feet?.[side],sole=mark('sole','foot')||bone('foot').localToWorld(origin[k].clone())
      const planted=foot&&!p.air&&!p.ride&&p.gait?.swing?.side!==side&&
        (foot.support==null?Math.abs(foot.y-p.y)<.002:!!foot.support)
      if(planted){
        const pivot=['heel','toe','ball'].includes(foot.pivot)?foot.pivot:'sole'
        const anchor=mark(pivot,pivot==='heel'||pivot==='sole'?'foot':'ball')||sole
        if(!foot.roll||pivot==='sole')record('sole',1000*sole.distanceTo(vec(foot)),side)
        record('sink',1000*Math.max(0,foot.y-anchor.y),side)
        const old=plants[side]
        if(old?.pivot===pivot)record('slide',1000*Math.hypot(anchor.x-old.x,anchor.z-old.z),side)
        else plants[side]={pivot,x:anchor.x,z:anchor.z}
      }else delete plants[side]
      for(const [joint,base,mid,end,goal] of [
        ['Elbow','upperarm','lowerarm',palm,p.elbows?.[side]],
        ['Knee','thigh','calf',pos('foot'),p.knees?.[side]]]){
        // Compare only against an explicit engine pole. A free arm may swivel.
        if(!goal)continue
        const a=pos(base),pole=vec(goal),deg=bend(a,pos(mid),end,pole)
        const id=side+joint,r=angles[id]??={samples:0,reversed:0,over:0,straight:0,min:null,max:null}
        if(deg==null){
          if(pole.sub(a).projectOnPlane(end.clone().sub(a).normalize()).length()>.05)r.straight++
          continue
        }
        r.samples++;r.min=Math.min(r.min??180,round(deg));r.max=Math.max(r.max??-180,round(deg))
        if(deg<0)r.reversed++
        if(Math.abs(deg)>jointLimits[id][1]+2)r.over++
      }
    }
  }
  return {sample,result:()=>({max,samples,angles,derived:['palm_l','palm_r','sole_l','sole_r'].filter(k=>!marks[k])})}
}

// Count proper triangle crossings. Mere edge contact at a sewn seam is harmless.
const ray=new Ray(),hit=new Vector3(),normal=new Vector3()
function cuts(a,b){
  b.getNormal(normal)
  for(const [u,v] of [[a.a,a.b],[a.b,a.c],[a.c,a.a]]){
    const d=normal.dot(u)-normal.dot(b.a),e=normal.dot(v)-normal.dot(b.a)
    if(d*e>=0||Math.min(Math.abs(d),Math.abs(e))<.0002)continue
    ray.origin.copy(u);ray.direction.subVectors(v,u).normalize()
    if(ray.intersectTriangle(b.a,b.b,b.c,false,hit))return true
  }
  return false
}
export function crossings(skin,cloth){
  const grid=new Map(),box=new Box3()
  function bins(tri,visit){
    box.setFromPoints([tri.a,tri.b,tri.c])
    const lo=box.min.multiplyScalar(25).floor(),hi=box.max.multiplyScalar(25).floor()
    for(let x=lo.x;x<=hi.x;x++)for(let y=lo.y;y<=hi.y;y++)for(let z=lo.z;z<=hi.z;z++)
      visit((x*1024+y)*1024+z)
  }
  for(const tri of cloth)bins(tri,id=>{
    if(!grid.has(id))grid.set(id,[])
    grid.get(id).push(tri)
  })
  let pairs=0,edgePairs=0,first=null
  for(const a of skin){
    const seen=new Set()
    bins(a,id=>{
      for(const b of grid.get(id)||[]){
        if(seen.has(b))continue
        seen.add(b)
        if(cuts(a,b)||cuts(b,a)){
          if(a.edge||b.edge)edgePairs++
          else{pairs++;first??=hit.toArray().map(round)}
        }
      }
    })
  }
  return {pairs,edgePairs,first}
}
// Report contacts on open cuffs and necklines separately. Weld split UV vertices
// by position so a texture seam cannot hide an interior intersection.
function markEdges(tris){
  const edges=new Map(),keys=new Map()
  function key(v){
    if(!keys.has(v))keys.set(v,v.toArray().map(x=>Math.round(x*100000)).join(','))
    return keys.get(v)
  }
  for(const tri of tris){
    const a=key(tri.a),b=key(tri.b),c=key(tri.c)
    for(const [x,y] of [[a,b],[b,c],[c,a]]){
      const id=x<y?x+'|'+y:y+'|'+x
      edges.set(id,edges.has(id)?null:tri)
    }
  }
  for(const tri of edges.values())if(tri)tri.edge=true
}
export function clothing(body){
  const skin=[],cloth=[]
  body.root.traverseVisible(m=>{
    if(!m.isMesh)return
    const g=m.geometry,cache=[]
    function point(i){
      const j=g.index?g.index.getX(i):i
      return cache[j]??=m.getVertexPosition(j,new Vector3()).applyMatrix4(m.matrixWorld)
    }
    for(const group of Array.isArray(m.material)?g.groups:[{start:0,count:(g.index||g.attributes.position).count}]){
      const mat=Array.isArray(m.material)?m.material[group.materialIndex]:m.material
      const name=mat.name||m.name
      const out=/shirt|cloth|trouser|pants|jacket|sleeve/i.test(name)?cloth:/skin|flesh|arms|hands|head|neck|legs/i.test(name)?skin:null
      if(out)for(let i=group.start;i<group.start+group.count;i+=3)out.push(new Triangle(point(i),point(i+1),point(i+2)))
    }
  })
  markEdges(skin);markEdges(cloth)
  return skin.length&&cloth.length?{...crossings(skin,cloth),skin:skin.length,cloth:cloth.length}:null
}

if(import.meta.main){
  const {default:assert}=await import('node:assert/strict')
  const tri=(...a)=>new Triangle(...a.map(vec))
  const flat=tri([0,0,0],[.1,0,0],[0,.1,0])
  assert.equal(crossings([flat],[tri([.02,.02,.01],[.02,.04,.03],[.06,0,.02])]).pairs,0)
  assert.equal(crossings([flat],[tri([.02,.02,-.01],[.02,.04,.03],[.06,0,.02])]).pairs,1)
  markEdges([flat])
  assert.equal(crossings([flat],[tri([.02,.02,-.01],[.02,.04,.03],[.06,0,.02])]).edgePairs,1)
  for(const side of [-1,1]){
    const a=vec([0,1,0]),b=vec([0,.5,.25*side]),c=vec([0,0,0])
    assert.ok(bend(a,b,c,b)>0)
    assert.ok(bend(a,b,c,vec([0,.5,-.25*side]))<0)
    assert.equal(bend(a,vec([0,.5,0]),c,b),null)
  }
}
