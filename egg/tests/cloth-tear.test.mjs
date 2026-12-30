import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,move,snapPose,halt} from '../web/engine.js'
import {rail,cols,rows,clothSnapshot,clothTopology,stepCloth,newCloth} from '../web/cloth-panel.js'
import {createClothView,tornLook} from '../web/cloth-view.js'
import {Scene,Vector3,Raycaster,Triangle} from '../web/vendor/three.module.min.js'

function fixture(x=3.32,pitch=.12,z=-3.4,name='You'){
  const s=createWorld(),p=s.people[name]
  Object.assign(p,{x,z,yaw:0,pitch})
  snapPose(s,name)
  return {s,p,c:s.clothPanel}
}
function use(s,name='You'){
  halt(s,name)
  enqueue(s,name,[{op:'fire',id:name==='You'?null:'cloth',to:''}])
  tick(s,.8)
}
function pull(s,frames,dz=.035){
  for(let i=0;i<frames;i++){
    assert.ok(move(s,'You',0,dz))
    tick(s,1/60)
  }
}
const view=()=>createClothView(new Scene(),o=>o,{frayed:true})
const point=(pos,i)=>new Vector3().fromArray(pos,3*i)
const all=clothTopology({broken:[]})
function check(v,c){
  const before=JSON.stringify(c),g=v.mesh.geometry
  v.update(c)
  assert.equal(JSON.stringify(c),before)
  assert.equal(v.mesh.geometry,g)
  const {position,normal,uv}=g.attributes
  for(const attr of [position,normal,uv])assert.ok(attr.array.every(Number.isFinite))
  assert.ok(g.index.array.every((x,i)=>i<g.drawRange.count?x<position.count:x===0))
  assert.ok(Number.isFinite(g.boundingSphere.radius))
  const p=new Vector3(),{center,radius}=g.boundingSphere
  for(let i=0;i<g.drawRange.count;i++){
    const j=g.index.array[i]
    assert.ok(p.fromBufferAttribute(position,j).distanceTo(center)<=radius+1e-7)
  }
  if(v.stats)assert.equal(g.drawRange.count,3*(v.stats().cloth+v.stats().threads))
  return g
}

test('the original view remains the default and fraying adds no mesh or material',()=>{
  assert.equal(tornLook.on,false)
  const c=newCloth(),plain=createClothView(new Scene(),x=>x),g=check(plain,c)
  assert.equal(g.drawRange.count,288*3)
  assert.equal(g.attributes.position.count,169)
  assert.equal(plain.stats,undefined)
  const v=view()
  c.broken=[215,214,210,216];c.rev++
  check(v,c)
  assert.ok(v.stats().threads>0)
  assert.equal(v.mesh.parent.children.length,plain.mesh.parent.children.length)
  assert.ok(v.mesh.material.isMaterial)
  try{
    tornLook.on=true
    const shared=createClothView(new Scene(),x=>x)
    check(shared,clothSnapshot(c))
    assert.deepEqual(v.stats(),shared.stats())
  }finally{
    tornLook.on=false
  }
})

test('whole PN surface passes through the entire grid including the four hem corners',()=>{
  const v=view(),c=newCloth(),g=check(v,c)
  assert.deepEqual(v.stats(),{cloth:288*16,threads:0,border:[]})
  const used=new Set(g.index.array.subarray(0,g.drawRange.count)),found=new Set()
  for(let i=0;i<cols*rows;i++){
    const p=point(c.pos,i)
    for(const j of used)if(p.distanceTo(point(g.attributes.position.array,j))<1e-5)found.add(i)
  }
  for(const i of [0,12,156,168])assert.ok(found.has(i))
  assert.equal(found.size,169)
  assert.equal(used.size,49*49)
  const {uv,normal,position}=g.attributes
  const mid=[...used].find(i=>Math.abs(uv.getX(i)-1/24)<1e-6&&uv.getY(i)===1)
  const chord=point(c.pos,0).lerp(point(c.pos,1),.5)
  assert.ok(point(position.array,mid).distanceTo(chord)>.001)
  for(const i of used)assert.ok(Math.abs(point(normal.array,i).length()-1)<1e-6)
})

test('two fans at node 69 keep separate normals and three tapered bridges after a fold',()=>{
  const v=view(),c=newCloth()
  c.broken=[170,210]
  const g=check(v,c),{border}=v.stats(),idx=g.index.array
  const {position,normal,uv}=g.attributes
  for(const i of [81,82])c.pos[3*i+2]+=.06
  c.rev++
  check(v,c)
  assert.equal(v.stats().border,border)
  const edge=new Set(border.flat()),p=i=>point(position.array,i)
  const centre=i=>p(i).lerp(p(i+1),.5)
  const ends=[]
  for(let k=0;k<3;k++){
    const first=idx[g.drawRange.count-144+k*48],last=first+16
    const a=centre(first),b=centre(last),m=centre(first+8)
    assert.ok(Math.abs(a.y/2+b.y/2-m.y-.002*(k+1))<1e-6)
    assert.ok(Math.abs(p(first).distanceTo(p(first+1))-.0015)<1e-6)
    assert.ok(Math.abs(p(last).distanceTo(p(last+1))-.0006)<1e-6)
    for(let i=first;i<=last+1;i++){
      assert.equal(uv.getX(i),uv.getX(first))
      assert.equal(uv.getY(i),uv.getY(first))
    }
    for(const end of [a,b]){
      const id=[...edge].find(i=>p(i).distanceTo(end)<1e-6)
      assert.ok(edge.has(id))
      ends.push(id)
    }
  }
  assert.equal(new Set(ends).size,2)
  assert.ok(point(normal.array,ends[0]).dot(point(normal.array,ends[1]))<.95)
})

function inspect(v,c){
  const g=check(v,c),{cloth,border}=v.stats(),index=g.index.array
  const {uv,position}=g.attributes,edges=new Map(),stride=position.count
  const key=(a,b)=>Math.min(a,b)*stride+Math.max(a,b)
  let longest=0
  for(let i=0;i<g.drawRange.count;i+=3){
    for(let j=0;j<3;j++){
      const a=index[i+j],b=index[i+(j+1)%3],id=key(a,b)
      if(i<3*cloth)edges.set(id,(edges.get(id)||0)+1)
      else{
        assert.ok(position.getY(a)>=.006)
        assert.ok(point(position.array,a).distanceTo(point(position.array,b))<.01)
      }
    }
  }
  const torn=new Set()
  for(const [id,n] of edges){
    assert.ok(n<=2)
    if(n===2)continue
    const a=Math.floor(id/stride),b=id%stride
    const hem=(x,y)=>x===y&&(x===0||x===1)
    if(hem(uv.getX(a),uv.getX(b))||hem(uv.getY(a),uv.getY(b)))continue
    torn.add(id)
    longest=Math.max(longest,point(position.array,a).distanceTo(point(position.array,b)))
  }
  assert.equal(border.length,torn.size)
  assert.deepEqual(new Set(border.map(([a,b])=>key(a,b))),torn)
  return longest
}

test('the cloth border and all ribbon edges stay below 1 cm throughout three pulls',()=>{
  let longest=0
  for(const x of [2.95,3.32,3.7]){
    const {s,c}=fixture(x),v=view()
    use(s)
    inspect(v,c)
    for(let i=0;i<18;i++){
      pull(s,1)
      longest=Math.max(longest,inspect(v,c))
    }
    stepCloth(s,3)
    longest=Math.max(longest,inspect(v,c))
    assert.ok(c.broken.length&&v.stats().threads&&v.stats().border.length)
  }
  console.log('Longest torn border segment',(1000*longest).toFixed(3),'mm')
  assert.ok(longest<.01)
})

test('no part of a torn side stays a straight line, over 60 cut lists',()=>{
  const v=view(),c=newCloth(),ids=all.live
  for(let i=0;i<c.pos.length;i+=3)c.pos[i+2]=0
  const after=i=>i%3===2?i-2:i+1
  const sides=list=>new Set(list.map((a,i)=>a+' '+list[after(i)])),full=sides(all.indices)
  let runs=0,straight=0
  for(let pass=0;pass<60;pass++){
    c.broken=[...new Set(Array.from({length:1+pass%24},(_,i)=>ids[(pass*71+i*i*37+i*11)%ids.length]))];c.rev++
    const g=check(v,c),{border}=v.stats(),list=clothTopology(c).indices,live=sides(list)
    let at=0
    list.forEach((a,i)=>{
      const b=list[after(i)],back=b+' '+a
      if(live.has(back)||!full.has(back))return
      const n=a%cols!==b%cols&&Math.floor(a/cols)!==Math.floor(b/cols)?64:48
      const row=border.slice(at,at+n).map(e=>point(g.attributes.position.array,e[0]))
      row.push(point(g.attributes.position.array,border[at+n-1][1]))
      at+=n
      // 12 segments are about 2.5 cm. A ruler laid there must miss some point by 0.8 mm.
      for(let h=0;h+12<=n;h++){
        const chord=row[h+12].clone().sub(row[h]).normalize()
        const off=Math.max(...row.slice(h+1,h+12).map(p=>p.clone().sub(row[h]).cross(chord).length()))
        runs++;if(off<.0008)straight++
      }
    })
    assert.equal(at,border.length)
  }
  console.log('Straight 2.5 cm runs',straight,'of',runs)
  assert.ok(runs>10000&&straight/runs<.002)
})

test('a front ray hits live face centres and passes through the interior of the same hole',()=>{
  const {s,c}=fixture(2.95),v=view()
  use(s);pull(s,18);stepCloth(s,3)
  // Lay the surviving faces back on the original panel to isolate the opening from folds.
  const panel=newCloth()
  panel.broken=c.broken
  const g=check(v,panel),live=clothTopology(panel).indices
  g.setDrawRange(0,v.stats().cloth*3)
  const material=i=>new Vector3(i%cols*.11,Math.floor(i/cols)*.11,0)
  const faces=new Map(),closest=new Vector3()
  for(let i=0;i<live.length;i+=3){
    const ids=live.slice(i,i+3)
    faces.set(ids.join(),new Triangle(...ids.map(material)))
  }
  let open=0
  for(let i=0;i<all.indices.length;i+=3){
    const ids=all.indices.slice(i,i+3),centre=new Triangle(...ids.map(material)).getMidpoint(new Vector3())
    const ray=new Raycaster(new Vector3(rail.x-.66+centre.x,rail.y-centre.y,rail.z+2),new Vector3(0,0,-1))
    const hit=ray.intersectObject(v.mesh).length>0
    if(faces.has(ids.join()))assert.ok(hit)
    else if([...faces.values()].every(t=>t.closestPointToPoint(centre,closest).distanceTo(centre)>.035)){
      assert.ok(!hit)
      open++
    }
  }
  assert.ok(open>0)
})

test('an old cut list and a snapshot produce identical independent meshes without a pull',()=>{
  const c=newCloth(),a=view(),b=view()
  c.broken=[169,172,173,166,175,165,0,163,210,176,174]
  const saved=JSON.parse(JSON.stringify(c))
  const ga=check(a,c),gb=check(b,clothSnapshot(saved))
  for(const name of ['position','normal','uv'])assert.deepEqual(ga.attributes[name].array,gb.attributes[name].array)
  assert.deepEqual(ga.index.array,gb.index.array)
  assert.deepEqual(a.stats(),b.stats())
})

test('200 deterministic cuts have consistent material winding, even on disconnected scraps',()=>{
  const v=view(),c=newCloth()
  let seed=93
  const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32*n)|0
  // A flat pose exposes the material offsets before UV clamping.
  for(let i=0;i<c.pos.length;i+=3)c.pos[i+2]=0
  for(let pass=0;pass<200;pass++){
    const broken=new Set(),size=1+random(60)
    while(broken.size<size)broken.add(random(all.live.length))
    c.broken=[...broken];c.rev++
    const g=check(v,c),idx=g.index.array,p=g.attributes.position.array,uv=g.attributes.uv.array
    for(let i=0;i<3*v.stats().cloth;i+=3){
      const a=3*idx[i],b=3*idx[i+1],d=3*idx[i+2]
      const area=(p[b]-p[a])*(p[d+1]-p[a+1])-(p[b+1]-p[a+1])*(p[d]-p[a])
      // 32-bit positions 3.5 m from the origin round a sliver by up to a hundredth of a square millimetre.
      if(!(area>-1e-8))assert.fail(`fold on pass ${pass}, face ${i/3}, area ${area}`)
      const u=2*idx[i],t=2*idx[i+1],w=2*idx[i+2]
      assert.ok((uv[t]-uv[u])*(uv[w+1]-uv[u+1])-(uv[t+1]-uv[u+1])*(uv[w]-uv[u])>-1e-8)
    }
  }
  c.broken=all.live.slice();c.rev++
  const g=check(v,c)
  assert.equal(g.drawRange.count,0)
  assert.deepEqual(v.stats(),{cloth:0,threads:0,border:[]})
  assert.equal(g.boundingSphere.radius,0)
  check(view(),c)
})

test('collapsed faces have finite normals and the view follows revisions and visibility',()=>{
  const c=newCloth(),v=view()
  c.broken=[170,210]
  c.pos.fill(0)
  const g=check(v,c)
  const first=g.boundingSphere.clone()
  v.update(null)
  assert.equal(v.mesh.parent.visible,false)
  c.pos=newCloth().pos
  c.rev++
  check(v,c)
  assert.equal(v.mesh.parent.visible,true)
  assert.ok(!first.equals(g.boundingSphere))
})
