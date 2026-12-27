import {createWorld,upgrade} from '../../web/engine.js'
import {modelCommand,openModel,modelContext,modelTurn,modelBusy} from '../../web/modeller.js'
import {createDesktop} from '../../web/desktop.js'
import {proof} from '../../web/modellerPreview.js'
import {printGeometry} from '../../web/printslice.js'
import {printerState,printerStep,printerCommand,printerPiece} from '../../web/printer.js'
import {printStep} from '../../web/store.js'
import {compileSolid} from '../../web/solids.js'
import {exportGLB,exportSTL,importModel} from '../../web/modellerIO.js'
import {trials} from './model-trials.js'
import {runModel} from '../../web/modellerRun.js'
import {runComputer} from '../../web/deskprogram.js'
import {saveBlock} from '../../web/blockkit.js'
import {unpack} from '../../web/modellerMesh.js'
import {tree} from '../../web/modellerInspect.js'
export async function checks(canvas,results,params){
  const expect=(v,label)=>{if(!v)throw Error(label);results.push(label)}
  let s=createWorld()
  const run=async(op,other={})=>{
    const r=await modelCommand(s,'You',{op,...other})
    if(!r.ok)throw Error(op+' '+r.text)
    return s.desk.doc
  }
  openModel(s,'You')
  const desktop=createDesktop(canvas)
  if(params.has('mind')){
    const id=params.get('mind')
    if(!/^[a-f0-9]{16}$/.test(id))throw Error('Bad trial ID')
    const answers=await (await fetch('./model-'+id+'.json')).json()
    const activity={log:[]}
    openModel(s,'Leo')
    for(const r of answers){
      modelTurn(s,'Leo',activity,r)
      while(modelBusy(s,'Leo'))await new Promise(resolve=>setTimeout(resolve,30))
    }
    const info=modelContext(s,'Leo')
    info.draft=info.draft.slice(0,3200)
    results.push(info)
    await proof(s.desk.doc)?.done
    desktop.update(s)
    canvas.style.width='100vw'
    return
  }
  if(params.has('verify')){
    const shape='difference(box(10),cylinder(2,16))'
    const d=await run('build',{source:shape})
    expect(d.model.holes===1&&Math.abs(d.model.volume-874.7)<.1,'cut and volume')
    const a=await run('save',{name:'Sleeve'})
    await run('stamp',{ref:a.base})
    expect(s.album.at(-1)?.lines.length>0,'album projection')
    const game=runComputer(s,'You','screen.model("'+a.base+'", 2, 3, 2)')
    expect(game.ok&&s.monitor.ops.some(op=>op[0]==='s'),'game sprite')
    const block=saveBlock(s,'You',{name:'Sleeve block',form:'custom',ref:a.base,material:'copper'})
    expect(block.ref===a.base,'custom block')
    const solid=compileSolid(s.work.shelf,a.base)
    expect(solid.inside(.44,0,0)&&!solid.inside(0,0,0)&&solid.first([0,1,0],[0,-2,0])===null,'bore contact')
    for(const convert of [exportGLB,exportSTL]){
      const parts=importModel(convert(d.model))
      const rebuilt=await runModel({source:'use("import")',inputs:parts})
      expect(rebuilt.holes===1&&Math.abs(rebuilt.volume-d.model.volume)<.1,convert.name+' round trip')
    }
    const failed=await modelCommand(s,'You',{op:'build',source:'a=box(1)\ndifference(a,a)'})
    expect(!failed.ok&&failed.text.startsWith('Line 2')&&s.desk.doc.source===shape,'line and rollback')
    await run('build',{source:'sphere(4)'})
    await run('brush',{part:0,at:[0,4,0],mode:'pull',r:1.5})
    await run('undo');await run('redo')
    const b=await run('save',{name:'Sphere'})
    expect(s.work.shelf[b.base].parent===a.base,'version after stroke undo and redo')
    await run('give',{to:'Leo'})
    expect(s.modelGifts.Leo.length===1,'share')
    await run('unpack',{ref:a.base})
    await run('combine',{ref:b.base})
    expect(s.desk.doc.model.parts.length===2,'combine library parts')
    await run('load',{ref:a.base})
    await run('print')
    const piece=printerPiece(s),mesh=printGeometry(piece)
    expect(mesh.attributes.position.count>10&&printerState(s).queue[0].layers>0,'solid print layers')
    s=upgrade(JSON.parse(JSON.stringify(s)));printerStep(s,500)
    expect(printerCommand(s,'You',{op:'take'}).startsWith('Took'),'reload and collect')
    await run('print',{ref:a.base,size:1,x:30,z:30})
    printStep(s,1)
    expect(s.prints[0].elapsed===1&&!s.forms.some(f=>f.ref===a.base),'flight in progress')
    printStep(s,500)
    expect(s.forms.some(f=>f.ref===a.base),'flight placed')
    await run('new')
    await run('draw',{points:[[0,0],[3,0],[1,4]],depth:2})
    expect(Math.abs(s.desk.doc.model.volume-12)<.01,'outline extrusion '+s.desk.doc.model.volume)
    await run('build',{source:'box(5)'})
    await run('layer',{index:0,label:'Housing',material:'brass',move:[1,0,0]})
    await run('draw',{points:[[0,0],[3,0],[1,4]],depth:2})
    expect(s.desk.doc.model.parts.length===2&&s.desk.doc.model.parts[0].name==='Housing','outline preserves the first layer')
    await run('brush',{part:0,mode:'pull',at:[1,2.5,0],r:1.5})
    expect(s.desk.doc.model.box.size[1]>=5,'box brush')
    for(const source of ['import os','while True:\n    pass','subdivide(sphere(5,80),5)','box(-1)','box(2)\nfoo(']){
      const r=await modelCommand(s,'You',{op:'build',source})
      expect(!r.ok&&r.text.startsWith('Line '),'blocked '+source.slice(0,12))
    }
    for(const source of ['text("ABC")','relief([[0,1],[1,0]],4,5,2)','intersection(box(5),sphere(3))','smooth(box(5))','shell(box(5),.1)','noise(taper(bend(twist(subdivide(box(2,8,2),5),45),30),.6),.02)','mirror(scale(torus(3,1),.8),[1,0,0])']){
      const m=await runModel({source});expect(m.volume>0,'ok '+source.slice(0,13))
    }
    const gear=await runModel({source:trials.gear}),wheel=unpack(gear.parts[0])
    const tilt=70*Math.PI/180,axis=[0,Math.cos(tilt),Math.sin(tilt)]
    expect(gear.holes===6&&!tree(wheel.p,wheel.ix)(axis.map(x=>-4*x),axis,8).side,'six holes and open gear axis')
  }
  const key=params.get('desk')||'pot'
  await run('new')
  await run('build',{source:trials[key],name:key[0].toUpperCase()+key.slice(1)})
  if(key==='pot'){
    const vessel=unpack(s.desk.doc.model.parts[0])
    const depth=tree(vessel.p,vessel.ix)([16.8,12.63,0],[-1,-.1,0]).t
    expect(depth>2.5&&Number.isFinite(depth),'spout clear for '+(depth-1).toFixed(2)+' cm')
  }
  await run('view',{az:-23,el:13,zoom:1})
  desktop.update(s)
  const task=proof(s.desk.doc)
  await task.done
  desktop.update(s)
  expect(task.frames?.length===4,task.error||'four views')
}
