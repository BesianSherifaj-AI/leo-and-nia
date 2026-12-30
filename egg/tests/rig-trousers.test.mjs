import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'

// Intersect actual triangle edges with a horizontal plane so differences
// in tessellation don't turn into spurious differences in silhouette.
function section(mesh,sign,y){
  const {index,attributes:{position:p}}=mesh.geometry,points=[]
  for(let i=0;i<index.count;i++){
    const a=index.getX(i),b=index.getX(i%3===2?i-2:i+1)
    const h=p.getY(a),k=p.getY(b)
    if((h<y)===(k<y))continue
    const f=(y-h)/(k-h),x=sign*(p.getX(a)*(1-f)+p.getX(b)*f)
    if(x>0)points.push([x,p.getZ(a)*(1-f)+p.getZ(b)*f])
  }
  assert.ok(points.length>20)
  return angle=>Math.max(...points.map(([x,z])=>Math.cos(angle)*x+Math.sin(angle)*z))
}

test('Leo’s trousers follow both knees from the front, side and three-quarter view',async t=>{
  const parts=[1,2].map(i=>new URL('../web/models/rig/leo.glb.'+i+'.bin',import.meta.url).href)
  t.mock.method(globalThis,'fetch',async path=>{
    const u=new URL(path)
    u.search=''
    assert.ok(parts.includes(u.href))
    return new Response(await readFile(u))
  })
  const b=await loadHuman('leo',{},{integrated:true,quality:'high'})
  t.after(()=>b.dispose())
  const pants=b.model.getObjectByName('Near_Pants'),skin=b.model.getObjectByName('Near_Skin')
  for(const sign of [-1,1]){
    for(const y of [.5,.52,.54,.56,.58,.6]){
      const outside=section(pants,sign,y),inside=section(skin,sign,y)
      for(const angle of [0,.62,Math.PI/2]){
        const gap=outside(angle)-inside(angle)
        assert.ok(gap>.005&&gap<.028,'knee clearance '+gap+' m at '+y+' m, angle '+angle)
      }
    }
    const inseam=-section(pants,sign,.4)(Math.PI)
    assert.ok(inseam>.063&&inseam<.076,'inseam '+inseam+' m')
  }
})
