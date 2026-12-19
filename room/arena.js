import * as T from 'three';
const {clamp}=T.MathUtils;
const V=T.Vector3;
export const FLOOR=.016,RISE=.16,RUN=.48,LEVELS=3;
const paint=(color,metalness=.06)=>new T.MeshStandardMaterial({color,metalness,roughness:.58});
const box=(parent,mat,x,y,z,w,h,d)=>{
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
  mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);
  return mesh;
};
function rod(parent,mat,x,y,z,r,h,horizontal=false){
  const m=new T.Mesh(new T.CylinderGeometry(r,r,h,20),mat);
  m.position.set(x,y,z);if(horizontal)m.rotation.x=Math.PI/2;
  m.castShadow=m.receiveShadow=true;parent.add(m);
}
export function makeArena(scene,objects){
  const slate=paint(0x26455a),mint=paint(0x56b3a4),ivory=paint(0xf1ebdc),
    honey=paint(0xe5a653),oak=paint(0xb0764b),steel=paint(0xb2c3c9,.62);
  function item(key,name,x,z,w,h,d,y){
    const group=new T.Group();group.position.set(x,0,z);scene.add(group);
    const o={key,name,group,pos:group.position,fixture:true,arena:true,
      size:new V(w,h,d),radius:Math.hypot(w,d)*.5,y};
    objects.push(o);return o;
  }
  const crate=item('crate','Weighted push crate',0,4.8,1.52,1.1,.8,.84);
  crate.mass=21;crate.velocity=new V();crate.home=crate.pos.clone();
  const c=crate.group;
  box(c,oak,0,.55,0,1.5,1.08,.78);
  for(const i of [-1,1]){
    for(const y of [.075,1.04])box(c,slate,0,y,i*.397,1.52,.12,.01);
    for(const x of [-.7,.7])box(c,honey,x,.55,i*.396,.10,.86,.01);
    box(c,slate,i*.753,.55,0,.014,1.08,.78);
    for(const j of [-1,1]){
      box(c,honey,j*.36,.87,i*.397,.45,.17,.011);
      box(c,ivory,j*.36,.87,i*.404,.32,.025,.004);
      box(c,honey,i*.761,.87,j*.19,.008,.17,.28);
    }
  }
  const steps=item('steps','Three climbing steps',4.8,-4.45,1.68,RISE*LEVELS,RUN*LEVELS,.22);
  for(let i=0;i<LEVELS;i++){
    const z=RUN*((LEVELS-1)/2-i),h=(i+1)*RISE;
    box(steps.group,slate,0,h/2,z,1.66,h,RUN);
    box(steps.group,mint,0,h,z,1.68,.032,RUN);
    box(steps.group,ivory,0,h+.017,z+RUN/2-.043,1.63,.002,.043);
    for(let j=0;j<=i;j++)box(steps.group,honey,-.72+.05*j,h-.068,z+RUN/2,.026,.05,.007);
  }
  const bars=item('bars','Parallel bars',-5.7,-3.8,.74,1.18,2.06,1.14);
  bars.halfSpan=.34;
  for(const s of [-1,1]){
    const x=s*bars.halfSpan;
    rod(bars.group,steel,x,bars.y,0,.026,2,true);
    rod(bars.group,honey,x,bars.y,0,.027,1.24,true);
    for(const d of [-1,1]){
      box(bars.group,slate,x,.035,.79*d,.28,.065,.34);
      rod(bars.group,slate,x,.43,.79*d,.046,.84);
      rod(bars.group,steel,x,.974,.79*d,.034,.34);
      rod(bars.group,mint,x,.83,.79*d,.051,.05);
      rod(bars.group,slate,x,bars.y,.98*d,.029,.05,true);
    }
  }
  // A marked take-off area with 10 cm intervals. It carries no task or trigger.
  const weave=document.createElement('canvas');weave.width=492;weave.height=1020;
  const ink=weave.getContext('2d');
  ink.fillStyle='#307d77';ink.fillRect(0,0,492,1020);
  ink.fillStyle='#42938a';ink.fillRect(18,16,456,988);
  ink.fillStyle='#f9ebcc';ink.fillRect(18,219,456,12);
  for(let i=0;i<=25;i++)for(const s of [-1,1])
    ink.fillRect(246+225*s,225+i*30,-s*(i%5?25:62),4);
  const cloth=new T.CanvasTexture(weave);cloth.colorSpace=T.SRGBColorSpace;
  const mat=new T.Mesh(new T.PlaneGeometry(1.64,3.4),new T.MeshStandardMaterial({
    map:cloth,roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
  mat.receiveShadow=true;mat.rotation.x=-Math.PI/2;mat.position.set(-3.6,FLOOR,5.3);scene.add(mat);

  return {clear(a,x,z,r){
    if(footprint(crate,x,z)<r)return false;
    const climbing=a.challengeMove?.type==='climb';
    const pad=a.pos.y>FLOOR+.01||footprint(steps,a.pos.x,a.pos.z)<r?0:r;
    if(!climbing&&footprint(steps,x,z)<r && a.pos.y+.015<level(steps,x,z,pad))return false;
    // The torso fits between the rails, not across a rail.
    const dx=Math.abs(x-bars.pos.x),dz=Math.abs(z-bars.pos.z);
    return dz>1+r || Math.abs(dx-bars.halfSpan)>=Math.min(r,.24)+.035;
  }};
}
function footprint(o,x,z){
  return Math.hypot(Math.max(0,Math.abs(o.pos.x-x)-o.size.x*.5),
    Math.max(0,Math.abs(o.pos.z-z)-o.size.z*.5));
}
export function level(steps,x,z,pad=0){
  if(!steps||footprint(steps,x,z)>pad)return FLOOR;
  const depth=steps.pos.z+steps.size.z*.5-z+pad;
  return FLOOR+RISE*clamp(1+Math.floor(depth/RUN),1,LEVELS);
}

// Distance and inward contact normal for a sphere around a skin or prop sample.
function boxGap(p,x,y,z,w,h,d){
  const u=p.x-x,v=p.y-y,t=p.z-z;
  const n=new V(clamp(u,-w,w)-u,clamp(v,-h,h)-v,clamp(t,-d,d)-t);
  const gap=n.length();
  if(gap)return {gap,n:n.multiplyScalar(1/gap)};
  const depth=Math.min(w-Math.abs(u),h-Math.abs(v),d-Math.abs(t));
  if(depth===w-Math.abs(u))n.x=u>0?-1:1;
  else if(depth===h-Math.abs(v))n.y=v>0?-1:1;
  else n.z=t>0?-1:1;
  return {gap:-depth,n};
}
export function arenaHit(o,p,r){
  if(!o.arena||p.y-r>o.size.y+FLOOR||footprint(o,p.x,p.z)>r+.04)return;
  let hit;
  if(o.key==='crate')hit=boxGap(p,o.pos.x,.55,o.pos.z,.76,.55,.4);
  else if(o.key==='steps'){
    for(let i=0;i<LEVELS;i++){
      const h=RISE*(i+1)+FLOOR;
      const candidate=boxGap(p,o.pos.x,h/2,o.pos.z+RUN*(1-i),.84,h/2,RUN/2);
      if(!hit||hit.gap>candidate.gap)hit=candidate;
    }
  }else{
    const x=o.pos.x+(p.x>o.pos.x?1:-1)*o.halfSpan,z=p.z-o.pos.z;
    for(const [y,d,radius] of [[o.y,clamp(z,-1,1),.027],[clamp(p.y,.035,o.y),z>0?.79:-.79,.046]]){
      const n=new V(x-p.x,y-p.y,d-z),gap=n.length()-radius;
      if(!hit||hit.gap>gap)hit={n:n.normalize(),gap};
    }
  }
  if(hit.gap<r)return {depth:r-hit.gap,n:hit.n};
}
function moveCrate(c,force,dt,section,others){
  // Static and kinetic friction against the floor. Resolve horizontal impulses
  // together so two people can move a load that one person cannot.
  const v=c.velocity;
  if(!v.lengthSq()&&force.length()<=.30*c.mass*9.81)return;
  v.addScaledVector(force,dt/c.mass);
  v.setLength(clamp(v.length()-.245*9.81*dt,0,.78));
  const next=c.pos.clone().addScaledVector(v,dt);
  const blocked=Math.hypot(Math.abs(next.x)+.76,Math.abs(next.z)+.4)>section(0)-.03||
    others.some(o=>{
      if(o===c||o.movable||!o.pos)return false;
      const d=footprint({pos:next,size:c.size},o.pos.x,o.pos.z);
      if(o.arena||o.key==='board')return Math.abs(next.x-o.pos.x)<.76+(o.size?.x??.24)/2&&
        Math.abs(next.z-o.pos.z)<.40+(o.size?.z??2.48)/2;
      return d<(o.radius||.34);
    });
  if(blocked)v.set(0,0,0);
  else c.pos.copy(next);
}
export function interact(equipment,hands,nodes,press,note,dt,section,others){
  const force=new V();
  for(const o of equipment){
    for(const h of hands){
      if(footprint(o,h.pos.x,h.pos.z)>.28)continue;
      let strongest=0,direction=null;
      const s=h.a.sensation[h.side];
      for(const pad of h.pads){
        const hit=arenaHit(o,pad.pos,pad.r);
        if(!hit)continue;
        const {depth,n}=hit;
        press(h,pad,o.key,clamp(depth/.012,0,o.key==='bars'?.94:1),o.velocity,n);
        if(o.key==='bars'&&Math.abs(pad.pos.z-o.pos.z)<.73){
          if(pad.index<0&&n.y<-.55)s.onRail=true;
          if(pad.index>0&&pad.pos.y<o.y+.01)s.underRail=true;
        }
        if(o.key==='crate'&&Math.abs(n.y)<.1&&depth>strongest){
          strongest=depth;direction=n;
        }
      }
      if(direction){
        s.pushN=clamp(strongest*2250,0,46);
        force.addScaledVector(direction,s.pushN);
      }
    }
    for(const b of nodes){
      const hit=arenaHit(o,b.p,b.r);
      if(hit)note(b.a,b.part,o.key,hit.depth/.02,b.p,b.v,o.velocity,hit.n);
    }
    if(o.key==='crate')moveCrate(o,force,dt,section,others);
  }
}
export function crateState(c){
  return c&&{position:c.pos.toArray(),velocity:c.velocity.toArray(),mass:c.mass};
}
export function restoreCrate(c,s,section){
  if(!c)return;
  c.pos.copy(c.home);c.velocity.set(0,0,0);c.mass=21;
  if(!s)return;
  const valid=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&v[1]===0;
  if(valid(s.position)&&Math.hypot(Math.abs(s.position[0])+.76,Math.abs(s.position[2])+.4)<section(0))
    c.pos.fromArray(s.position);
  if(valid(s.velocity))c.velocity.fromArray(s.velocity).clampLength(0,.78);
  if(Number.isFinite(s.mass))c.mass=clamp(s.mass,5,100);
}
