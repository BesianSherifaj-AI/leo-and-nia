// Local, silent motor fixtures. Only the test supplies commands. No host connection.
import * as engine from '../../web/engine.js'
import {stations} from '../../web/places.js'
import {fixture as arena} from './arena.mjs'
import {startRoads} from '../../web/vehicle.js'
import {saveBlock} from '../../web/blockkit.js'
import {printerCommand,printerState} from '../../web/printer.js'
import {B} from '../../web/grid.js'
import {stirStation} from '../../web/motion/stir.js'
export const jobs='cook piano guitar drums draw computer phone garden telescope reading building printing driving arena bench floor'.split(' ')
const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i))
export function activity(key){
  const s=engine.createWorld(),n=['draw','computer','garden','floor','reading','guitar'].includes(key)?'Nia':'Leo',p=s.people[n]
  const other=n==='Leo'?'Nia':'Leo'
  const pair=['hug','handshake','high five','shoulder touch'].includes(key)
  s.open=true;s.people.You.away=true;s.people[other].away=!pair&&key!=='arena'
  Object.assign(p,{x:0,z:2,yaw:0},stations[key]?.[0]||{})
  if(key==='cook')Object.assign(p,stirStation)
  if(key==='guitar')Object.assign(p,{x:.15,z:.25,yaw:2.7})
  if(key==='drums')Object.assign(p,{x:-3.81,z:4.03,yaw:3.9})
  if(key==='draw')Object.assign(p,{x:-.45,z:-3.39,yaw:0,held:'pen'})
  if(key==='printing')Object.assign(p,stations.fabricator[0])
  if(key==='building')Object.assign(p,{x:-36*B,z:7*B})
  if(key==='driving'){startRoads(s);Object.assign(p,{x:-3,z:30})}
  if(key==='bench')Object.assign(p,{x:-3,z:-.835,yaw:Math.PI})
  if(pair){
    Object.assign(s.people[other],{x:0,z:p.z-(['hug','shoulder touch'].includes(key)?.53:.88),yaw:Math.PI})
    engine.snapPose(s,other);engine.enqueue(s,other,[{op:'greet',to:n,kind:key}])
  }
  engine.snapPose(s,n)
  const actions=[]
  if(pair)actions.push({op:'greet',to:other,kind:key,...key==='hug'?{pats:1}:{}})
  if(key==='cook')actions.push({op:'cook',put:['water','salt'],seconds:26})
  if(key==='piano'||key==='guitar'||key==='drums'){
    // Isolated, repeated key and stick calibration targets, no audio.
    const notes=many(46,i=>[.4+i*.46,key==='drums'?[42,47,38,41][i%4]:i%2?64:55,.17,.55,key])
    s.instruments??={}
    if(key!=='piano')s.instruments[key]={by:n}
    s.tune={by:n,id:1,notes,at:s.time,length:22,bpm:100,instrument:key}
  }
  if(key==='draw')actions.push(...many(19,i=>({op:'draw',target:'board',points:many(6,j=>[.40+j*.026,.40+i*.014+.05*Math.sin(j)])})))
  if(key==='computer')actions.push({op:'sit',target:'computer'},{op:'type',seconds:22,text:'asdf jkl '.repeat(28)})
  if(key==='phone'||key==='reading')actions.push({op:'phone',script:'take'},...many(12,i=>({op:'phone',script:key==='reading'?i?'notes':'note Check the soil before watering the garden tomorrow.':i%2?'home':'clock'})))
  if(key==='garden')actions.push({op:'plant',amount:1,target:'carrot'},...many(10,()=>({op:'water',amount:1})))
  if(key==='telescope')actions.push(...many(9,i=>({op:'scope',az:120+i,alt:18,fov:8})))
  if(key==='building')actions.push({op:'blocks',list:many(48,i=>[-38+i%6,Math.floor(i/18),4+Math.floor(i%18/6),'stone'])})
  if(key==='printing'){
    saveBlock(s,n,{name:'Blue arch',form:'arch',material:'copper',rules:[]})
    printerCommand(s,n,{op:'print',name:'Blue arch',count:4})
    actions.push({op:'pose',joint:'headPitch',amount:-23})
  }
  if(key==='driving')actions.push({op:'ride',id:s.things[0].id},{op:'drive',to:{x:0,z:43},kmh:6})
  const spar=key==='arena'&&arena(s,engine,'boxing','jab',.79,'high')
  if(key==='bench')actions.push({op:'sit',target:'bench'})
  if(key==='floor'||key==='lie')actions.push({op:'sitdown'},...key==='lie'?[{op:'lie'}]:[])
  if(key==='turn')actions.push({op:'turn',amount:180})
  if(key==='walk')actions.push({op:'walk',amount:4})
  if(key==='run')actions.push({op:'go',run:true,to:{x:0,z:-2},near:.1})
  if(actions.length)engine.enqueue(s,n,actions)
  s.sky.hour=14
  Object.assign(s,{show:{title:'Movement check',bodies:'real'},events:[],requests:[],credits:[],notes:{},shots:[],gear:{},blocks:{}})
  for(const [who,m] of Object.entries(s.minds)){m.label=key;m.doing={kind:({piano:'music',guitar:'music',drums:'music',bench:'rest',floor:'rest',building:'site',printing:'print'})[key]||key}}
  let frame=0
  const step=frames=>{
    for(let i=0;i<frames;i++){
      // Keep the first release for the regression check, then submit two
      // more combinations. The live motor never queues a follow-up.
      if(spar&&(frame===216||frame===710)){
        spar(0,'plan orthodox .79 high 60 hold,feint,cross,hold,duck,jab,hold,hold')
        spar(1,'plan orthodox .79 high 60 hold,duck,hold,jab,hold,hold,feint,hold')
      }
      engine.tick(s,1/60)
      frame++
    }
    if(key==='printing')s.fabrication=printerState(s)
  }
  return {s,p,n,step}
}
