import {createDesk} from './desk.js'
import {createFabricator} from './printerview.js'
// The furniture of the Egg that has moving parts: telescope, computer, chest, machine, clock,
// kitchen and door. Every movement shows something that really happens in the world.
import * as T from './vendor/three.module.min.js'
import {solids} from './places.js'
import {loadModel} from './glb.js'

const PI=Math.PI,RAD=PI/180,clamp=T.MathUtils.clamp
const near=(a,b,t)=>a+(b-a)*t,turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t
export const machineBed={x:solids.fabricator.x,y:.62,z:solids.fabricator.z}
// Breaks a text into lines of a certain width, keeping its own line breaks.
export function lines(c,text,width,most){
  const out=[]
  for(const row of String(text||'').split('\n')){
    let line=''
    for(const w of row.split(/(?<= )/)){if(line&&c.measureText(line+w).width>width){out.push(line);line=''}line+=w;while(c.measureText(line).width>width&&line.length>4){let k=line.length-1;while(c.measureText(line.slice(0,k)).width>width)k--;out.push(line.slice(0,k));line=line.slice(k)}}
    out.push(line);if(out.length>=most)break
  }
  return out.slice(0,most)
}
export function createFurniture({room,parts,texture,keep,contact,glow,fx}){
  const o={},spin={}
  const stand=(name,yaw)=>{const p=solids[name],g=new T.Group();g.position.set(p.x,0,p.z);g.rotation.y=yaw;room.add(g);parts[name]=g;return g}
  const holders={telescope:stand('telescope',0),computer:stand('computer',PI/2),fabricator:stand('fabricator',-PI/2),kitchen:stand('kitchen',PI),chest:stand('chest',PI)}
  const door=new T.Group();door.position.set(0,0,6.88);const porch=new T.Group();porch.name='porch';room.add(porch);parts.porch=porch;porch.add(door);parts.entrance=door
  // Glass walls beside the door. The door itself is larger than its model.
  door.scale.setScalar(1.34)
  const clock=new T.Group();clock.position.set(0,3.72,6.36);clock.rotation.set(.2,PI,0,'YXZ');porch.add(clock);parts.clock=clock
  contact(holders.telescope,0,0,1,1);contact(holders.computer,0,0,1.7,1);contact(holders.fabricator,0,0,1.5,1.2);contact(holders.kitchen,0,0,1.7,.95);contact(holders.chest,0,0,1.15,.8)
  const desk=createDesk({holder:holders.computer,keep}),fabricator=createFabricator(holders.fabricator,{texture,keep})
  const lit=(map,node)=>{const m=node.children.find(q=>q.isMesh);m.material=keep(new T.MeshBasicMaterial({map,toneMapped:false}));m.castShadow=false}
  const load=(name,into,ready)=>loadModel('/models/'+name+'.glb',keep).then(({root,nodes})=>{into.add(root);o[name]=nodes;ready?.(nodes)}).catch(e=>console.warn(e.message))
  const done=Promise.all([load('telescope',holders.telescope),desk.done,fabricator.done,load('kitchen',holders.kitchen,n=>{n.flame.visible=false}),load('chest',holders.chest),load('clock',clock),
    load('door',door,n=>{for(const m of n.lamp.children)if(m.isMesh){m.material=keep(new T.MeshBasicMaterial({color:'#7dffa0',toneMapped:false}));o.light=m.material}})])
  const steam=Array.from({length:7},()=>glow(fx,'#ffffff',0,-9,0,.3));for(const q of steam){q.material=keep(q.material.clone());q.material.blending=T.NormalBlending;q.material.opacity=0}

  // ---------- The screens ----------
  let last=null
  function animate(s,dt,time){
    const ease=k=>last===null?1:1-Math.exp(-dt*k);last=time
    desk.update(s)
    if(o.telescope){
      const q=s.scope||{az:112,alt:24},t=o.telescope;t.pan.rotation.y=turn(t.pan.rotation.y,PI-q.az*RAD,ease(9));t.tube.rotation.x=near(t.tube.rotation.x,-q.alt*RAD,ease(9))
    }
    if(o.chest)o.chest.lid.rotation.x=near(o.chest.lid.rotation.x,s.boxOpen>s.time?-1.75:0,ease(7))
    if(o.clock){
      const h=s.sky.hour,sec=s.sky.sync?new Date().getSeconds()+new Date().getMilliseconds()/1000:h*3600%60;o.clock.hour.rotation.z=-h/12*2*PI;o.clock.minute.rotation.z=-(h%1)*2*PI;o.clock.second.rotation.z=-Math.floor(sec)/60*2*PI
    }
    fabricator.update(s)
    if(o.kitchen){
      const n=o.kitchen,on=!!s.pot;n.flame.visible=on;if(on){n.flame.scale.setScalar(.94+.1*Math.sin(time*17));n.pot.position.y=.982+.004*Math.sin(time*31)}else n.pot.position.y=.982
      const heat=on?clamp((s.time-s.pot.at)/12,0,1):0,burnt=s.pot?.state==='burnt'
      steam.forEach((q,i)=>{const u=(time*.34+i/7)%1;q.position.set(solids.kitchen.x+.34+.07*Math.sin(i*2+time),1.24+u*.85,solids.kitchen.z+.03+.06*Math.cos(i*3+time*.7));q.scale.setScalar(.14+.34*u);q.material.color.set(burnt?'#4d4a48':'#ffffff');q.material.opacity=heat*.34*Math.sin(u*PI)*(burnt?1.6:1)})
    }
    if(o.door){
      // The leaves open for anybody who comes close, unless the host has locked them.
      let way=0;if(!s.locked)for(const p of Object.values(s.people||{}))if(!p.away&&Math.abs(p.x)<1.3&&Math.abs(p.z-6.88)<1.7){way=p.z<6.88?1:-1;break}
      spin.side=way&&Math.abs(spin.door||0)<.05?way:spin.side||1
      spin.door=near(spin.door||0,way?1:0,ease(5));const a=spin.door*1.62*spin.side;o.door.left.rotation.y=-a;o.door.right.rotation.y=a
      o.door.lock.visible=true;o.light?.color.set(s.locked?'#ff4a35':'#7dffa0')
    }
  }
  return {done,animate,door,clock,nodes:o}
}
