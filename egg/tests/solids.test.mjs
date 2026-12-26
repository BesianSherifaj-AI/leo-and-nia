import test from 'node:test'
import assert from 'node:assert/strict'
import {compileSolid} from '../web/solids.js'
import {saveAsset,resolve,importSolid} from '../web/shelf.js'
import {addForm,checkForm,bindForms,formAt,inside,topAt,hanging} from '../web/forms.js'
import {solidGeometry,createShapes} from '../web/shapes3d.js'
import * as T from '../web/vendor/three.module.min.js'
import {startPrint,printStep} from '../web/store.js'
import {createWorld} from '../web/engine.js'
import {runProgram,settleDesign} from '../web/chips.js'
import {noRoom} from '../web/grid.js'
import {makeRig} from './rig.js'

const data=(...nodes)=>({nodes,root:nodes.at(-1).id})
const build=(...nodes)=>compileSolid({q:data(...nodes)},'q')
const sleeve=()=>({id:'rim',op:'turn',profile:[[.28,-.4],[.5,-.4],[.5,.4],[.28,.4]]})
const world=()=>({time:25,forms:[],people:{},work:{v:1,rev:7,next:1,shelf:{},drafts:{},devices:{}}})
const save=(s,nodes,who='Leo',base=null)=>saveAsset(s,who,{kind:'solid',name:'test',data:data(...nodes),base})
const tools={closed:()=>false,solid:()=>false}
const radial=(a,...p)=>a.inside(...p.map((v,i)=>(v-a.bounds.center[i])/a.bounds.size[i]))
const near=(a,b,delta=1e-6)=>assert.ok(Math.abs(a-b)<=delta,a+' differs from '+b+' by over '+delta)
function manifold(s){
  const {positions:p,normals:n,indices:t}=s.mesh(),map=new Map()
  assert.ok(t.length>0&&t.length<=180000)
  assert.equal(p.length,n.length)
  assert.ok(n.every(Number.isFinite)&&p.every(v=>Math.abs(v)<=.50001))
  for(let i=0;i<n.length;i+=3)near(Math.hypot(n[i],n[i+1],n[i+2]),1,1e-5)
  const edge=(a,b)=>{
    assert.ok(a!==b&&a<p.length/3&&b<p.length/3)
    const key=Math.min(a,b)*p.length+Math.max(a,b)
    map.set(key,(map.get(key)||0)+(a<b?1:65536))
  }
  let volume=0
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2]
    edge(a,b);edge(b,c);edge(c,a)
    for(let j=0;j<3;j++){
      const k=(j+1)%3,l=(j+2)%3
      volume+=p[a*3+j]*(p[b*3+k]*p[c*3+l]-p[b*3+l]*p[c*3+k])
    }
  }
  for(const value of map.values())assert.equal(value,65537,'both directions once')
  assert.ok(volume>0,'outward winding')
}
test('turned sleeve is watertight, partially turning it leaves two capped ends',()=>{
  const a=build(sleeve())
  manifold(a)
  for(let i=-10;i<=10;i++){
    assert.equal(a.inside(0,i/20,0),false)
    assert.ok(a.inside(.4,i/20,0))
  }
  const q=build({...sleeve(),angle:90})
  manifold(q)
  assert.ok(radial(q,.28,0,-.28))
  assert.ok(!radial(q,.28,0,.28)&&!radial(q,.1,0,-.1))
  assert.equal(a.mesh(),a.mesh())
  assert.ok(a.mesh(16).indices.length<a.mesh().indices.length)
})
test('a non-square section follows two different bends with closed ends',()=>{
  const a=build({id:'r',op:'pull',path:[[0,0,0],[0,0,1],[1,0,1],[1,1,1]],profile:[[-.1,-.06],[.1,-.06],[.1,.06],[-.1,.06]]})
  manifold(a)
  for(const p of [[0,0,.1],[0,0,.96],[.04,0,1],[.5,0,1],[1,0,1],[1,.5,1],[1,.9,.93]])assert.ok(radial(a,...p),'rail at '+p)
  for(const p of [[.4,0,.5],[0,.08,.4],[1.08,.5,1],[1,1.05,1]])assert.ok(!radial(a,...p),'outside at '+p)
})
test('union, through-cut and round preserve a real bore and round a sharp edge',()=>{
  const a=build({id:'body',op:'box',size:[1,.4,1]},{id:'ear',op:'ball',size:[.5,.4,.5],at:[.45,0,0]},
    {id:'joined',op:'join',a:'body',b:'ear'},
    {id:'bore',op:'turn',profile:[[0,-.6],[.22,-.6],[.22,.6],[0,.6]]},
    {id:'cut',op:'cut',a:'joined',b:'bore'},{id:'rim',op:'round',a:'cut',r:.04})
  manifold(a)
  for(let i=-10;i<=10;i++)assert.ok(!radial(a,0,i*.02,0))
  assert.ok(radial(a,.35,0,0)&&radial(a,.67,0,0))
  assert.ok(radial(a,-.53,0,.3)&&!radial(a,-.537,.237,.537))
})
test('saved expressions are pinned across forks, nested uses and JSON reload',()=>{
  const s=world(),node=sleeve(),a=save(s,[node]),before=JSON.stringify(a)
  node.profile[0][0]=0
  const b=save(s,[{id:'u',op:'use',ref:a.ref,size:[.5,.4,.5]}],'Nia',a.ref)
  const c=save(s,[{id:'u',op:'use',ref:b.ref,size:[2,1.6,2]}],'Leo',b.ref)
  assert.equal(JSON.stringify(a),before)
  assert.throws(()=>{a.data.nodes[0].angle=12},TypeError)
  const copy=JSON.parse(JSON.stringify(s))
  assert.equal(resolve(copy,resolve(copy,c.ref).parent).by,'Nia')
  assert.equal(resolve(copy,resolve(copy,b.ref).parent).by,'Leo')
  assert.throws(()=>{resolve(copy,a.ref).data.nodes[0].profile.pop()},TypeError)
  for(const [ref,size] of [[a.ref,1],[b.ref,.5],[c.ref,2]]){
    const q=compileSolid(copy.work.shelf,ref)
    assert.ok(q.inside(.39,0,0)&&!q.inside(0,0,0))
    near(q.bounds.size[0],size,q.mesh().cell)
  }
  assert.equal(JSON.stringify(resolve(copy,a.ref)),before)
})
test('the real printer, grid support, picking and restore all see the same hole',()=>{
  const s=createWorld(),a=save(s,[sleeve()])
  s.people.You.away=true
  const p=runProgram(s,'Leo','shape("'+a.ref+'", 4, 0, 4, 8, 2, 8)')
  assert.ok(p.ok,p.error)
  const site={id:90,x:-42,z:4,w:8,d:8,printed:true}
  const design=settleDesign(p.design,site),f=design.forms[0]
  near(f.y,.5);near(f.w,4)
  assert.equal(inside(f,f.x,f.y,f.z),false)
  const job=startPrint(s,{name:'ring',by:'Leo',site,...design})
  assert.equal(job.total,1)
  printStep(s,1)
  assert.equal(job.bad,0,job.why);assert.equal(s.forms[0].ref,a.ref)
  assert.ok(s.formRev>0)
  for(const q of [s,JSON.parse(JSON.stringify(s))]){
    const g=q.forms[0],x=g.x,z=g.z
    assert.equal(formAt(q,x,.5,z),null)
    assert.equal(topAt(q,x,z,1),0)
    assert.equal(formAt(q,x+1.6,.5,z),g)
    near(topAt(q,x+1.6,z,1),1,g.h/32)
    assert.equal(hanging([[Math.floor(x/.5),1,Math.floor(z/.5),'wood']],[g]).cells.length,1)
    const floating=addForm(q,{shape:'box',w:.2,h:.2,d:.2,x,y:1.1,z},tools)
    assert.match(floating,/float/)
    const geo=solidGeometry(q.work.shelf,g.ref)
    const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({side:T.DoubleSide}))
    mesh.scale.set(g.w,g.h,g.d);mesh.position.set(x,g.y,z);mesh.updateMatrixWorld()
    const pick=u=>new T.Raycaster(new T.Vector3(u,3,z),new T.Vector3(0,-1,0)).intersectObject(mesh)
    assert.equal(pick(x).length,0)
    near(pick(x+1.6)[0].point.y,topAt(q,x+1.6,z,1),1e-5)
    geo.dispose();mesh.material.dispose()
  }
})
test('an upright scaled sleeve permits an actual passage and has no phantom centre support',()=>{
  const s=createWorld(),a=save(s,[sleeve()])
  const f=addForm(s,{shape:'custom',ref:a.ref,x:-19,y:2,z:4,w:4,d:4,h:.6,tilt:90},tools)
  assert.equal(typeof f,'object',String(f))
  for(let i=-6;i<=6;i++)assert.equal(noRoom(s,-19,4+i*.1,1.1),false)
  assert.ok(noRoom(s,-17.4,4,1.1))
  assert.equal(inside(f,-19,2,4,.3),false)
  const q=JSON.parse(JSON.stringify(s));bindForms(q)
  assert.ok(inside(q.forms[0],-17.4,2,4))
})
test('failed edits and missing references leave the previous library and placement untouched',()=>{
  const s=world(),a=save(s,[sleeve()]),before=JSON.stringify(s)
  const reject=(nodes,pattern)=>{assert.throws(()=>save(s,nodes,'Nia',a.ref),pattern);assert.equal(JSON.stringify(s),before)}
  reject([{id:'r',op:'round',a:'r',r:.02}],/cycle/)
  reject([{id:'u',op:'use',ref:'a2'}],/cycle/)
  reject([{id:'b',op:'box',size:[NaN,1,1]}],/finite/)
  reject([{...sleeve(),profile:[[0,0],[1,1],[1,0],[0,1]]}],/cross/)
  reject([{...sleeve(),profile:[[.499,0],[.5,0],[.5,1],[.499,1]]}],/thinner/)
  reject([{...sleeve(),op:'pull',path:[[0,0,1],[0,0,1]]}],/zero length/)
  reject(Array.from({length:65},(_,i)=>({id:'q'+i,op:'ball',size:1})),/65 nodes/)
  const dag=[sleeve()]
  for(let i=1;i<7;i++)dag.push({id:'q'+i,op:'join',a:dag.at(-1).id,b:dag.at(-1).id})
  reject(dag,/Expanded/)
  reject([{id:'a',op:'box',size:1},{id:'c',op:'cut',a:'a',b:'a'}],/empty/)
  const reason=addForm(s,{shape:'custom',ref:'absent'},tools,true)
  assert.match(reason,/Missing solid/)
  assert.equal(s.forms.length,0)
  assert.throws(()=>checkForm({shape:'custom',ref:a.ref,w:25}),/25/)
  assert.throws(()=>compileSolid(s.work.shelf,a.ref).mesh(65),/64/)
})
test('imports preserve non-rectangular cells, form rotation and physical gadget positions',()=>{
  const s=world(),cells=[[0,0,0,'red'],[1,0,0,'red'],[0,1,0,'red']]
  s.plot={cells,done:3};s.world=[{id:12,cells}]
  s.forms=[{...checkForm({shape:'box',w:2,h:.2,d:.2,roll:90}),id:'f8'}]
  s.things=[{id:'a',v:2,size:'hand',parts:[{shape:'ball',at:[1,2,5],size:[2,2,2]},{shape:'box',at:[9,2,5],size:[2,2,2]}]}]
  for(const [kind,id] of [['plot'],['build',12],['form','f8'],['thing','a']]){
    const q=compileSolid({a:importSolid(s,kind,id)},'a')
    if(kind==='form')assert.ok(q.bounds.size[1]>1.9&&q.bounds.size[0]<.21)
    else if(kind==='thing')assert.ok(q.inside(-.4,0,0)&&!q.inside(0,0,0)&&q.inside(.4,0,0))
    else assert.ok(q.inside(-.25,.25,0)&&!q.inside(.25,.25,0))
  }
  s.things[0].parts[0].shape='propeller'
  assert.throws(()=>importSolid(s,'thing','a'),/propeller/)
})
test('the powered fixture can be saved as two reusable solid assemblies',()=>{
  const s=makeRig()
  for(const t of s.things){
    const a=saveAsset(s,'Leo',{name:t.name,kind:'assembly',data:t}),q=compileSolid(s.work.shelf,a.ref)
    assert.ok(q.mesh().indices.length<=180000)
    const b=save(s,[{id:'copy',op:'use',ref:a.ref,size:[1,1,1]}],'Nia',a.ref)
    const copy=compileSolid(s.work.shelf,b.ref)
    assert.equal(copy.mesh().indices.length,q.mesh().indices.length)
    assert.ok(copy.mesh(16).indices.length<=180000)
    for(const p of t.parts)if(p.kind!=='wheel')assert.ok(radial(q,...p.at),'solid at '+p.id)
  }
})
test('same-ref instances share geometry and an unresolved reference never draws a box',()=>{
  const s=world(),a=save(s,[sleeve()]),group=new T.Group()
  const layer=createShapes(group,{texture:()=>new T.Texture(),keep:x=>x})
  const f=checkForm({shape:'custom',ref:a.ref})
  s.forms=[{...f,id:'one'},{...f,x:2,id:'two'},{...f,ref:'gone',id:'lost'}]
  layer.animate(s)
  assert.equal(group.children.length,1)
  assert.equal(group.children[0].count,2)
  assert.match(layer.errors.get('gone'),/Missing solid/)
  assert.equal(group.children[0].geometry.index.count,compileSolid(s.work.shelf,a.ref).mesh().indices.length)
  layer.dispose();assert.equal(group.children.length,0)
})
test('a full revolution preserves thin walls, end faces and the axis with bounded geometry',()=>{
  for(const reverse of [false,true]){
    const profile=[[0,0],[.032,0],[.035,.088],[.037,.09],[.034,.09],[.032,.088],[.029,.003],[0,.003]]
    const s=build({op:'turn',id:'wall',profile:reverse?profile.reverse():profile})
    manifold(s)
    assert.ok(s.mesh().indices.length<10000)
    assert.ok(!s.inside(0,0,0))
    assert.ok(s.inside(0,-.49,0))
    assert.ok(radial(s,.032,.044,0))
    near(s.first([0,1,0],[0,-2,0]),(1.5-.003/.09)/2,1e-5)
    assert.equal(s.first([0,1,0],[0,-1,0]),null)
  }
})
