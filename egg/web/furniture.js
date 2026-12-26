import {view as benchView} from './workshop.js'
import {drawWork} from './workview.js'
// The furniture of the Egg that has moving parts: telescope, computer, chest, machine, clock,
// kitchen and door. Every movement shows something that really happens in the world.
import * as T from './vendor/three.module.min.js'
import {solids} from './places.js'
import {loadModel} from './glb.js'
import {clockText,dateText} from './clock.js'
import {makeChest,makeClock,makeDoor,makeTelescope} from './joinery.js'
import {makeKitchen} from './joinery-kitchen.js'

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
  const clock=new T.Group();clock.position.set(0,3.72,6.55);clock.rotation.set(.2,PI,0,'YXZ');porch.add(clock);parts.clock=clock
  contact(holders.telescope,0,0,1,1);contact(holders.computer,0,0,1.7,1);contact(holders.fabricator,0,0,1.5,1.2);contact(holders.kitchen,0,0,1.7,.95);contact(holders.chest,0,0,1.15,.8)
  const screen=texture(960,600),panel=texture(480,288)
  const lit=(map,node)=>{const m=node.children.find(q=>q.isMesh);m.material=keep(new T.MeshBasicMaterial({map,toneMapped:false}));m.castShadow=false}
  const load=(name,into,ready)=>loadModel('/models/'+name+'.glb',keep).then(({root,nodes})=>{into.add(root);o[name]=nodes;ready?.(nodes)}).catch(e=>console.warn(e.message))
  // Give the browser a chance to paint between builds, as it did between GLB loads.
  async function build(){
    const pause=()=>new Promise(resolve=>setTimeout(resolve,0))
    await pause()
    o.door=makeDoor(door,keep)
    o.light=o.door.lamp
    o.clock=makeClock(clock,keep)
    await pause()
    o.telescope=makeTelescope(holders.telescope,keep)
    o.chest=makeChest(holders.chest,keep)
    await pause()
    o.kitchen=makeKitchen(holders.kitchen,keep)
  }
  const done=Promise.all([load('computer',holders.computer,n=>{screen.flipY=false;lit(screen,n.screen)}),load('fabricator',holders.fabricator,n=>{panel.flipY=false;lit(panel,n.panel)}),build()])
  const steam=Array.from({length:7},()=>glow(fx,'#ffffff',0,-9,0,.3));for(const q of steam){q.material=keep(q.material.clone());q.material.blending=T.NormalBlending;q.material.opacity=0}

  // ---------- The screens ----------
  let shown='',told='?'
  function drawScreen(s){
    const q=s.screen,on=q&&!q.off&&s.time-q.at<240,work=on&&benchView(s),key=on?'p'+q.id+(work?.thing?'/'+Math.floor(s.time*10):''):'c'+clockText(s)+!!q;if(key===shown)return
    shown=key;const c=screen.image.getContext('2d');c.fillStyle='#0b1a1c';c.fillRect(0,0,960,600)
    if(work){drawWork(c,work);screen.needsUpdate=true;return}
    if(on){
      c.fillStyle='#163034';c.fillRect(0,0,960,54);c.font='600 28px "Segoe UI",sans-serif';c.fillStyle='#ffd58a';c.fillText(q.title.slice(0,40),22,37);c.fillStyle='#7fa7a6';c.textAlign='right';c.fillText(q.by+'  '+clockText(s),938,37);c.textAlign='left'
      c.fillStyle='#0f2426';c.fillRect(0,54,500,546);c.font='19px Consolas,monospace'
      let y=84;const code=String(q.program||'').split('\n');code.slice(0,22).forEach((l,i)=>{c.fillStyle='#46666a';c.fillText(String(i+1).padStart(2),12,y);c.fillStyle=/^\s*#/.test(l)?'#6f9a86':/^\s*(for|while|if|elif|else|def|return|import)\b/.test(l)?'#ff9f7a':/\b(place|fill|shape|clear)\b/.test(l)?'#8fe0d2':'#e7efe6';c.fillText(l.slice(0,43),46,y);y+=23.500})
      c.font='21px Consolas,monospace';y=90;for(const l of lines(c,q.text,430,20)){c.fillStyle=/ERROR/.test(l)?'#ff8a70':'#d9f3df';c.fillText(l,518,y);y+=26}
    }else{
      const g=c.createLinearGradient(0,0,960,600);g.addColorStop(0,'#16454a');g.addColorStop(1,'#0c1d2b');c.fillStyle=g;c.fillRect(0,0,960,600)
      c.textAlign='center';c.fillStyle='#fff3d9';c.font='300 170px "Segoe UI",sans-serif';c.fillText(clockText(s),480,320);c.font='34px "Segoe UI",sans-serif';c.fillStyle='#a9cfcb';c.fillText(dateText(s),480,390);c.textAlign='left'
    }
    screen.needsUpdate=true
  }
  function drawPanel(job){
    const key=job?job.name+Math.floor(job.share*40):'';if(key===told)return
    told=key;const c=panel.image.getContext('2d');c.fillStyle='#08201d';c.fillRect(0,0,480,288);c.fillStyle='#8fe0d2';c.font='600 40px "Segoe UI",sans-serif'
    if(job){c.fillText(job.name.slice(0,20),24,84);c.fillStyle='#173e39';c.fillRect(24,130,432,40);c.fillStyle='#ffd58a';c.fillRect(24,130,432*job.share,40);c.font='34px "Segoe UI",sans-serif';c.fillText(Math.round(job.share*100)+' %',24,232)}
    else{c.fillText('Ready',24,84);c.font='30px "Segoe UI",sans-serif';c.fillStyle='#5f9a90';c.fillText('Give me a design',24,140)}
    panel.needsUpdate=true
  }
  drawPanel(null)
  let last=null
  function animate(s,dt,time){
    const first=last===null,ease=k=>first?1:1-Math.exp(-dt*k)
    if(o.telescope)last=time
    drawScreen(s)
    if(o.telescope){
      const q=s.scope||{az:112,alt:24},t=o.telescope;t.pan.rotation.y=turn(t.pan.rotation.y,PI-q.az*RAD,ease(9));t.tube.rotation.x=near(t.tube.rotation.x,-q.alt*RAD,ease(9))
    }
    if(o.chest)o.chest.lid.rotation.x=near(o.chest.lid.rotation.x,s.boxOpen>s.time?-1.75:0,ease(7))
    if(o.clock){
      const h=s.sky.hour,sec=s.sky.sync?new Date().getSeconds()+new Date().getMilliseconds()/1000:h*3600%60;o.clock.hour.rotation.z=-h/12*2*PI;o.clock.minute.rotation.z=-(h%1)*2*PI;o.clock.second.rotation.z=-Math.floor(sec)/60*2*PI
    }
    // The machine prints whatever somebody has standing on its plate right now.
    if(o.fabricator){
      const n=o.fabricator,t=(s.things||[]).find(t=>!t.big&&(s.gear?.[t.id]?.done??t.done)<t.parts.length&&s.items?.[t.id]&&Math.hypot(s.items[t.id].x-machineBed.x,s.items[t.id].z-machineBed.z)<.6),share=t?(s.gear?.[t.id]?.done??t.done)/t.parts.length:0
      drawPanel(t?{name:t.name,share}:null)
      spin.bed=near(spin.bed||0,t?1:0,ease(3));n.bed.rotation.y+=dt*spin.bed*1.4;n.head.position.x=near(n.head.position.x,t?.22*Math.sin(time*2.7):0,ease(6));n.head.position.y=near(n.head.position.y,t?.92+.25*share+.03*Math.sin(time*5):1.2,ease(5))
    }
    if(o.kitchen){
      const n=o.kitchen,on=!!s.pot
      n.flame.visible=on
      n.fill(s.pot)
      const heat=on?clamp((s.time-(s.pot.at??s.time))/12,0,1):0,burnt=s.pot?.state==='burnt'
      const center=n.pot.position
      steam.forEach((q,i)=>{
        q.visible=heat>0&&room.visible&&holders.kitchen.visible
        if(!q.visible)return
        const u=(time*.42+i/7)%1
        q.position.set(solids.kitchen.x-center.x+.052*Math.sin(i*2+time),center.y+.135+u*.52,solids.kitchen.z-center.z+.042*Math.cos(i*3+time*.7))
        q.scale.setScalar(.11+.26*u)
        q.material.color.set(burnt?'#4d4a48':'#ffffff')
        q.material.opacity=heat*.29*Math.sin(u*PI)*(burnt?1.6:1)
      })
    }
    if(o.door){
      // The leaves open for anybody who comes close, unless the host has locked them.
      let way=0;if(!s.locked)for(const p of Object.values(s.people||{}))if(!p.away&&Math.abs(p.x)<1.3&&Math.abs(p.z-6.88)<1.7){way=p.z<6.88?1:-1;break}
      spin.side=way&&Math.abs(spin.door||0)<.05?way:spin.side||1
      // Stop at 87 degrees so the outer pulls clear the glazed sidelights.
      spin.door=near(spin.door||0,way?1:0,ease(5));const a=spin.door*1.52*spin.side;o.door.left.rotation.y=-a;o.door.right.rotation.y=a
      o.door.lock.visible=true;o.light?.color.set(s.locked?'#ff4a35':'#7dffa0')
    }
  }
  return {done,animate,door,clock,nodes:o}
}
