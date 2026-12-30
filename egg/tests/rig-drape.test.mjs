import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Ray,Vector3} from '../web/vendor/three.module.min.js'
import {loadHuman} from '../web/human.js'

test('Leo’s shirt tapers at the waist with a rounded front and room over both hips',async t=>{
  const parts=[1,2].map(i=>new URL('../web/models/rig/leo.glb.'+i+'.bin',import.meta.url).href)
  t.mock.method(globalThis,'fetch',async path=>{
    const u=new URL(path)
    u.search=''
    assert.ok(parts.includes(u.href))
    return new Response(await readFile(u))
  })
  const b=await loadHuman('leo',{},{integrated:true,quality:'high'})
  t.after(()=>b.dispose())
  const g=b.model.getObjectByName('Near_Shirt').geometry,{position:p,normal:n}=g.attributes
  for(const sign of [-1,1]){
    let width=0,cuff=0
    const panel=[],ledge=[]
    for(let i=0;i<p.count;i++){
      const x=sign*p.getX(i),y=p.getY(i),z=p.getZ(i)
      if(y>1.01&&y<1.075)width=Math.max(width,x)
      if(y>1.19&&y<1.27)cuff=Math.max(cuff,x)
      if(y<1.03||y>1.17||z<.1||x<.02||x>.159)continue
      panel.push(sign*n.getX(i))
      ledge.push(Math.abs(n.getY(i)))
    }
    assert.ok(width>.186&&width<.203,'half-width '+width)
    assert.ok(cuff>.336&&cuff<.343,'outer cuff '+cuff)
    // The front should turn outwards progressively. A strong vertical
    // component here produces the old horizontal shelf below the chest.
    assert.ok(panel.length>100)
    assert.ok(panel.filter(x=>x>0).length>.96*panel.length)
    assert.ok(ledge.sort((a,b)=>a-b)[Math.floor(.95*ledge.length)]<.12)
  }
  const hit=new Vector3(),ray=new Ray()
  const triangles=name=>{
    const {index,attributes:{position:p}}=b.model.getObjectByName(name).geometry
    const faces=[]
    for(let i=0;i<index.count;i+=3){
      const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)]
      if(ids.some(k=>p.getY(k)>.84&&p.getY(k)<1.06))faces.push(ids.map(k=>new Vector3().fromBufferAttribute(p,k)))
    }
    return faces
  }
  const shirt=triangles('Near_Shirt'),pants=triangles('Near_Pants')
  const radius=faces=>{
    let r=Infinity
    for(const [a,b,c] of faces)if(ray.intersectTriangle(a,b,c,false,hit))r=Math.min(r,hit.distanceTo(ray.origin))
    return r
  }
  for(const y of [.865,.9,.94,.98,1.03])for(let i=0;i<36;i++){
    const angle=i*Math.PI/18
    ray.origin.set(0,y,.02)
    ray.direction.set(Math.cos(angle),0,Math.sin(angle))
    const gap=radius(shirt)-radius(pants)
    assert.ok(Number.isFinite(gap)&&gap>.003,'shirt to trousers '+gap+' m at '+y+', '+i)
  }
})
