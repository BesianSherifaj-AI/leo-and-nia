// A fresh save with good neighbours and one broken entry of each kind.
import {createWorld} from '../web/engine.js'
import {spawnThing,gadgets} from '../web/kits.js'
import {carData} from './rig.js'

export function damagedWorld(){
  const s=createWorld(),at={x:1,y:0,z:1}
  const t=spawnThing(s,{...carData(),v:2,name:'Wired'},at)
  t.v=0
  const food=spawnThing(s,gadgets['foam blaster'],{x:-1,y:0,z:1})
  food.food={parts:['rice'],dish:'rice'}
  const bad=spawnThing(s,gadgets['foam blaster'],at)
  bad.food={parts:null}
  const broken=spawnThing(s,gadgets['foam blaster'],at)
  broken.parts=[null]
  s.grid.cells={'0,0,17':['red',0,0,0],'1,0,17':['red',90,0,0]}
  s.forms=[{id:'f1',shape:'box',w:1,h:1,d:1,x:1,y:.5,z:9,color:'blue'},{id:'bad-shape',w:null}]
  s.lines=[[.1,.1,.9,.9,'#007700',.02],null]
  s.boards.garden.lines=[s.lines[0],{broken:true}]
  s.gallery=[{id:11,title:'Green',slot:0,by:'Nia',lines:[s.lines[0]]},{id:12,title:'Lost',slot:1,lines:null}]
  s.album=[s.gallery[0],{id:13,title:'Torn',lines:[s.lines[0],[0,0,0,0,'red',.01,'pen',{shape:1}]]}]
  s.cast.Nia.look.size={bad:true}
  s.paint=[null]
  s.world=[{id:1,name:'Pier',by:'Leo',lot:0,at:0,cells:[[0,0,0,'#ffaa00'],null]},null]
  s.people.You.away=true
  s.settings={voice:false,auto:true,speed:10}
  return JSON.parse(JSON.stringify(s))
}

