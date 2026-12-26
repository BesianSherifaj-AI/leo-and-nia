// Place real items at rest on their support surfaces. No simulation functions change.
import {gadgets,spawnThing} from '../../web/kits.js'
import {h} from '../../web/item-spec.js'
export default function(s,{query}){
  for(const p of Object.values(s.people))p.away=true
  for(const p of Object.values(s.items))p.hidden=true
  s.game.cells=['Leo','Nia',null,null,'Leo','Leo','Nia',null,'Nia']
  s.garden=(query.get('plants')||'carrot,tomato,sunflower,strawberry').split(',').map((seed,i)=>({seed,grown:Number(query.get('growth')||1),at:1,water:.25}))
  const put=(id,x,z,y=.78)=>Object.assign(s.items[id],{x,y:y+h[id],z,hidden:false})
  put('apple',3.17,1.09);put('orange',3.28,1.11);put('spray',3.07,.91)
  put('pen',3.14,1.27);put('pen2',3.14,1.31);put('pen3',3.14,1.35)
  put('eraser',3.34,1.29);put('eraser2',3.35,1.38)
  put('ball',3.99,1.09);put('football',3.77,1.19);put('block',4.06,.79);put('cube',-2.64,-1.5,.5)
  s.gear={}
  for(const [key,x,z,yaw] of [['robot',3.63,.84,Math.PI],['foam blaster',3.52,1.34,1.88]]){
    const t=spawnThing(s,gadgets[key],{x,y:.78,z},yaw)
    s.items[t.id].y=.9-(key==='foam blaster'?.049:0)
  }
  const t=spawnThing(s,{name:'soup',size:'hand',parts:[{name:'bowl',shape:'box',at:[5,1.6,5],size:[7,3.2,7],tilt:[180,0,0],color:'#e9e2d3'},{name:'food',shape:'tube',at:[5,3.1,5],size:[6.4,.7,6.4],color:'#d8553c'},{name:'spoon',shape:'tube',at:[7,4.4,5],size:[.5,5,.5],tilt:[0,0,-38],color:'#b9c1c7'}]},{x:2.8,z:1.15})
  t.parts[0].shape='dome';t.food={state:'cooked',parts:['tomato','carrot','basil','corn']};s.items[t.id].y=.9
  if(query.has('tasting')){
    for(const p of Object.values(s.items))p.hidden=true
    for(const [i,state] of ['raw','cooked','burnt'].entries()){
      const meal=spawnThing(s,t,{x:3.13+i*.32,z:1.12})
      meal.parts[0].shape='dome'
      meal.food={...t.food,state}
      if(i===2)meal.parts[1].color='#2b2420'
      s.items[meal.id].y=.9
    }
  }
  s.flag={x:-1,z:11.6}
  if(query.has('tools')){
    Object.assign(s.people.Leo,{action:{op:'water',arrived:true},hand:{x:3.92,y:1.15,z:2.91},yaw:1.34})
    Object.assign(s.people.Nia,{action:{op:'write'},left:{x:4.31,y:1.02,z:2.86},yaw:Math.PI})
  }
}
