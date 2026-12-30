import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Quaternion,Triangle,Vector3} from '../web/vendor/three.module.min.js'
import {loadHuman} from '../web/human.js'

test('Leo rear collar follows the neck and clears it while nodding',async t=>{
  const parts=[1,2].map(i=>new URL('../web/models/rig/leo.glb.'+i+'.bin',import.meta.url).href)
  t.mock.method(globalThis,'fetch',async path=>{
    const u=new URL(path)
    u.search=''
    assert.ok(parts.includes(u.href))
    return new Response(await readFile(u))
  })
  const b=await loadHuman('leo',{},{integrated:true,quality:'high'})
  t.after(()=>b.dispose())

  const shirt=b.model.getObjectByName('Near_Shirt'),p=shirt.geometry.attributes.position
  const band=[]
  for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))<.086&&p.getY(i)>1.555&&p.getZ(i)<0)band.push(i)
  const peak=Math.max(...band.map(i=>p.getY(i)))
  assert.ok(band.length>60)
  assert.ok(peak>1.561&&peak<1.567,'rear collar height '+peak+' m')
  const faces=[],points=[]
  for(const name of ['Near_Skin','Near_Head']){
    const mesh=b.model.getObjectByName(name),index=mesh.geometry.index.array,body=mesh.geometry.attributes.position
    const vertices=new Map()
    for(let i=0;i<index.length;i+=3){
      const ids=[index[i],index[i+1],index[i+2]]
      if(!ids.some(k=>Math.abs(body.getY(k)-1.56)<.085&&Math.abs(body.getX(k))<.16&&body.getZ(k)<.06))continue
      for(const k of ids)if(!vertices.has(k)){
        const v=new Vector3()
        vertices.set(k,v)
        points.push([mesh,k,v])
      }
      faces.push(new Triangle(...ids.map(k=>vertices.get(k))))
    }
  }
  const head=b.bones.head,start=head.quaternion.clone(),v=new Vector3(),q=new Vector3()
  b.root.updateMatrixWorld(true)
  const axis=new Vector3(1,0,0).applyQuaternion(head.parent.getWorldQuaternion(new Quaternion()).invert())
  for(const nod of [0,.27,.40,-.35]){
    head.quaternion.copy(start)
    head.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis,nod))
    b.root.updateMatrixWorld(true)
    for(const [mesh,i,point] of points)mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld)
    const gaps=band.map(i=>{
      shirt.getVertexPosition(i,v).applyMatrix4(shirt.matrixWorld)
      let gap=Infinity
      for(const tri of faces)gap=Math.min(gap,tri.closestPointToPoint(v,q).distanceTo(v))
      return gap
    })
    const min=Math.min(...gaps),max=Math.max(...gaps)
    assert.ok(min>.002&&max<(nod===0 ? .013 : .016),'rear neck gaps '+min+' to '+max+' m at '+nod+' rad')
  }
})
