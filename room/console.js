import * as T from 'three';
import {parts} from './avatars/terminal.js';

// The counter has no command to change its value. Only fingertip travel changes it.
export function buildCounter(scene){
  const group=new T.Group(),v=new T.Vector3();
  group.position.set(-3.72,.017,-1.6);group.rotation.y=Math.PI/2;
  scene.add(group);
  let button;
  for(const [name,color,verts,indices] of parts){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(indices);g.computeVertexNormals();
    const m=new T.Mesh(g,new T.MeshStandardMaterial({color:'#'+color,roughness:.42}));
    m.castShadow=m.receiveShadow=true;group.add(m);
    if(name==='Button')button=m;
  }
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const screen=new T.Mesh(new T.PlaneGeometry(.552,.276),new T.MeshBasicMaterial({map}));
  screen.position.set(0,1.424,.114);group.add(screen);screen.userData.display=true;
  const item={key:'console',name:'counter',group,mesh:screen,pos:group.position,radius:.336,
    size:new T.Vector3(.68,1.65,.36),y:1.441};
  // Keep the walking clearance separate from the much thinner casing.
  item.surfaceGap=p=>{
    const x=Math.abs(p.z-group.position.z),y=p.y-group.position.y,z=p.x-group.position.x;
    if(x>.65||Math.abs(z)>.6)return Infinity;
    const box=(w,h,d,cy,cz)=>Math.hypot(Math.max(0,x-w),Math.max(0,Math.abs(y-cy)-h),Math.max(0,Math.abs(z-cz)-d));
    return Math.min(box(.34,.353,.09,1.29,0),box(.301,.18,.02,1.424,.093),
      box(.09,.48,.073,.54,-.046),box(.28,.04,.22,.04,0));
  };
  let count=-1,down=false;
  const attempts=new Map();
  function draw(n,pressed){
    if(count!==n){
      count=n;
      ctx.fillStyle='#092931';ctx.fillRect(0,0,512,256);
      ctx.fillStyle=n%2?'#ffb073':'#73edc5';
      ctx.fillRect(31,32,10,30);
      ctx.font='bold 30px Segoe UI';ctx.fillText('PRESS COUNT',60,59);
      ctx.font='bold 148px Consolas';ctx.fillText(String(n).padStart(3,'0'),28,214,352);
      ctx.beginPath();ctx.arc(430,147,40,0,2*Math.PI);ctx.fill();
      map.needsUpdate=true;
    }
    down=pressed;button.position.z=down?-.017:0;
  }
  const restore=s=>{draw(s?.count??0,!!s?.down);attempts.clear();};
  restore();
  function read(a){
    const seen=a.sight?.console;
    if(!seen?.display||seen.range>3.2)return;
    const p=group.worldToLocal(a.pos.clone());
    if(p.z<.24||Math.abs(p.x)>p.z*1.1)return;
    const local=a.person.worldToLocal(group.localToWorld(v.set(0,1.085,.171)));
    return {display:'Press count '+count,button:'orange',reachable:Math.hypot(local.x,local.z)<.66&&local.z>.16,
      point:local.toArray().map(x=>Math.round(x*1000)/1000)};
  }
  function press(a,side,body){
    body.sense(a);
    const info=read(a);
    if(!info?.reachable||a.sensation[side]?.holding||!a.arms[side]){
      a.brain.outcome('No clear reach to the button.',false,'press_button');return false;
    }
    const [x,y,z]=info.point;
    // Aim one extended index fingertip, leaving joint limits and contact to the solver.
    body.act(a,{type:'hand',side,x:x+(side==='right'?.043:-.043),y:y-.035,z:z-.125,
      pitch:0,yaw:0,roll:0,fingers:[.4,0,.7,.7,.7]});
    attempts.set(a,{side,remaining:1.2});return true;
  }
  function step(sims,dt){
    let contact=false;
    for(const a of sims){
      const task=attempts.get(a);
      if(task&&(task.remaining-=dt)<=0){
        attempts.delete(a);a.brain.event('Button press missed.');a.brain.outcome('Button press missed.',false,'press_button');
      }
      if(a.pos.distanceToSquared(group.position)>1.35||a.pos.x<group.position.x+.18)continue;
      for(const side of ['left','right'])for(const pad of a.arms[side].pads){
        if(!pad.tip)continue;
        const p=group.worldToLocal(pad.node.getWorldPosition(v));
        if(Math.hypot(p.x,p.y-1.085)>.088||p.z<.11||p.z>.17+pad.r)continue;
        contact=true;
        const pressure=Math.min(1,(.172+pad.r-p.z)/.017);
        const location=a.person.worldToLocal(pad.node.getWorldPosition(v)).toArray();
        a.sensation.contacts.push({part:side+' '+['thumb','index','middle','ring','little'][pad.index],material:'button',pressure,location});
        a.sensation[side].pressure=Math.max(pressure,a.sensation[side].pressure);
        a.sensation[side].pads[pad.index]=Math.max(pressure,a.sensation[side].pads[pad.index]);
        if(!down&&pressure>=.48){
          draw(count+1,true);
          if(attempts.get(a)?.side===side){attempts.delete(a);a.brain.event('Felt the switch depress.');a.brain.outcome('Felt the switch depress.',true,'press_button');}
          for(const other of sims)other.brain.sound(item,'Button click',4);
        }
      }
    }
    if(!contact&&down)draw(count,false);
  }
  return {item,read,press,step,restore,cancel:a=>attempts.delete(a),state:()=>({count,down})};
}
