// Synthetic hardware for tests only. The controller and cart have independent supplies.
import {checkAssembly,partSpec,runDevices,setControl,transfer} from '../web/circuits.js'

const link=(a,b)=>({a,b})
const feed=(source,...loads)=>loads.flatMap(id=>['plus','minus'].map(pin=>link(source+'.'+pin,id+'.'+pin)))
const mounts=(base,...ids)=>ids.map(id=>link(base+'.mount',id+'.mount'))
const part=(id,kind,at,size='medium',params)=>({id,kind,at,size,rot:[0,0,0],...(params?{params}:{})})
// Replay the same explicit choices in Node and the browser, through the public editor.
export function batches(name,data){
  const ops=[{op:'new',kind:'assembly',name},{op:'size',size:data.size}],out=[]
  for(const p of data.parts){
    ops.push({op:'add',id:p.id,kind:p.kind,at:p.at,size:p.size})
    if(p.rot.some(Boolean))ops.push({op:'rotate',id:p.id,rot:p.rot})
    for(const [key,value] of Object.entries(p.params||{}))ops.push({op:'set',id:p.id,key,value})
  }
  for(let i=0;i<data.links.length;i+=12)ops.push({op:'connect',links:data.links.slice(i,i+12).map(l=>[l.a,l.b])})
  while(ops.length)out.push(ops.splice(0,6))
  out.push([{op:'save',name},{op:'build'}])
  return out
}
export const firmware="def tick():\n    write('out', read('in'))\n    write('out2', -read('in'))"
export function remoteData(){
  return {size:'hand',parts:[
    part('case','frame',[0,0,0],[.22,.02,.12]),
    part('cell','battery',[-.052,.023,0],'small'),
    part('joy','joystick',[.05,.033,0]),
    part('tx','transmitter',[-.05,.025,-.04],'small',{channel:7})
  ],links:[...mounts('case','cell','joy','tx'),...feed('cell','joy','tx'),link('joy.y','tx.in'),link('joy.x','tx.in2')]}
}
export function carData(){
  const base=part('base','frame',[0,.05,0],[.28,.04,.6])
  const parts=[base,part('bat','battery',[0,.09,0]),part('rx','receiver',[-.08,.083,-.05],'medium',{channel:7}),
    part('u','chip',[.08,.083,-.05]),part('usb','usbCable',[.08,.083,.06])]
  const links=[...mounts('base','bat','rx','u','usb','ml','mr','al','ar'),...feed('bat','rx','u','ml','mr'),
    link('rx.out','u.in'),link('rx.out2','u.in2'),link('u.out','ml.in'),link('u.out2','mr.in'),link('usb.b','u.usb')]
  for(const side of ['l','r']){
    const sign=side==='l'?-1:1
    const motor=part('m'+side,'motor',[sign*.11,0,.2])
    if(sign<0)motor.rot=[0,180,0]
    parts.push(motor)
    for(const [axle,tyre,z] of [['a','f',-.2],['b','r',.2]]){
      const shaft=part(axle+side,'axle',[sign*.17,0,z])
      if(sign<0)shaft.rot=[0,180,0]
      parts.push(shaft,part(tyre+side,'wheel',[sign*.2,0,z]))
      links.push(link(axle+side+'.b',tyre+side+'.shaft'))
      if(axle==='b')links.push(link(motor.id+'.shaft',shaft.id+'.a'))
    }
  }
  base.params={kg:2-parts.slice(1).reduce((sum,p)=>sum+partSpec(p).kg,0)}
  return {size:'table',parts,links}
}
export function makeRig(){
  const things=[['car',carData(),-5],['remote',remoteData(),-5.4]].map(([id,data,x])=>{
    const {parts,links}=checkAssembly(data,{})
    return {id,v:2,ref:id,name:id,by:'Leo',does:[],done:parts.length,size:data.size,big:0,x,y:0,z:-1.15,yaw:0,speedMps:0,parts,links}
  })
  const s={time:0,people:{Leo:{x:-5.22,y:0,z:-1.15}},files:{go:{text:firmware,by:'Leo'}},things,
    items:Object.fromEntries(things.map(t=>[t.id,{x:t.x,y:t.id==='car'?0:.8,z:t.z,vx:0,vy:0,vz:0}])),
    work:{v:1,rev:0,next:0,shelf:{},drafts:{},devices:{}}}
  const control=setControl(s,'remote','joy',{x:0,y:1})
  if(!control.ok)throw Error(control.text)
  runDevices(s,.1,{})
  const copy=transfer(s,'Leo','go','car.usb','car.u')
  if(!copy.ok)throw Error(copy.text)
  for(let i=0;i<6;i++)runDevices(s,.1,{})
  return s
}
