// Voluntary two-person pen exchange. Only joint and gaze targets are commanded.
// The pen's pose, contact forces and ownership remain entirely in physical.js.
import {restHand} from './hands.js';

const held=h=>h.grip&&h.holding==='pen';
const open=[0,0,0,0,0];
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));

// Estimate a facing stance from the visible head and pen, allowing room for
// the other person's right hand. Keep a close, reachable stance if available.
function goal(b,head,pen,point){
  const yaw=Math.abs(point.x+.18)<.012&&Math.abs(point.z-.41)<.012?b.angle:
    Math.atan2(pen.x-head.x,pen.z-head.z)-Math.atan2(-.18,.38)+Math.PI;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return {x:pen.x+c*.18-s*.41,z:pen.z-s*.18-c*.41,yaw};
}

export function createPenTransfer({physical,scene,canStand,body,approach,rotate,attend,bearing,local,finish}){
  return function penTransfer(r,now){
    const {giver:a,receiver:b,info}=r;
    const h=physical.state(a).right,q=physical.state(b).right;
    if(!held(h)&&!r.opened){
      info.drops++;
      return finish('Lost the pen before intentional release.',false,'dropped');
    }
    if(!r.reach){
      // Keep the receiver's fingers clear while aligning the feet. A wrist
      // still extended from an earlier release can dislodge a thin tool.
      physical.control(b,{side:'right',...restHand(-1)});
      if(now>=r.scan){
        scene.updateMatrixWorld();
        body.sense(a);body.sense(b);r.scan=now+.095;
        if(a.sight[b.name])r.peer=a.sight[b.name].depth;
        if(b.sight[a.name]){
          const sight=b.sight[a.name];
          if(!sight.partial||!r.from)r.from=sight.depth;
        }
        if(a.sight[b.name]&&b.sight[a.name])r.mutual=now;
        if(b.sight.pen?.depth&&!b.sight.pen.inPocket&&r.from&&r.peer){
          const pen=b.sight.pen.depth;
          if(!r.pen||r.pen.distanceTo(pen)>.008){
            r.pen=pen;
            r.follow={explore:true,tolerance:.002,goal:goal(b,r.from,pen,local(b,pen))};
          }
          info.seen=true;
        }
      }
      if(r.peer)attend(a,r.peer);
      else {a.aim=a.tilt=0;rotate(a,.6,true);}
      if(!r.from){b.aim=b.tilt=0;rotate(b,.6,false);return;}
      if(!r.pen){
        info.status='Looking for offered pen';
        attend(b,r.from);
        const error=bearing(b,r.from)-b.angle;
        if(Math.abs(wrap(error))>.02)rotate(b,error,false);
        b.tilt=-Math.atan2(.48,Math.max(.18,local(b,r.from).z-.48));
        // Turn slowly under load if the pen is on the far side of the giver.
        if(r.peer&&now-r.start>1&&Math.abs(wrap(bearing(a,r.peer)-a.angle))>.55)
          rotate(a,bearing(a,r.peer)-a.angle,true);
        return;
      }
      attend(b,r.pen);
      info.status=b.name+' approaching the offered pen';
      if(!approach(b,r.follow,r.follow.goal,canStand))return;
      scene.updateMatrixWorld();
      body.sense(b);
      if(!b.sight.pen?.depth||b.sight.pen.inPocket||!(now-r.mutual<1.25))return;
      const p=local(b,b.sight.pen.depth);
      if(Math.abs(p.x+.18)>.012||Math.abs(p.z-.41)>.012)return;
      r.reach={side:'right',x:p.x+.012,y:p.y+.09,z:p.z-.01,pitch:0,yaw:0,roll:0};
      r.meet=now;
      info.status=b.name+' reaching for the free end';
    }
    const dt=now-r.meet;
    if(dt<.58)physical.control(b,{...r.reach,z:.18,fingers:open});
    else if(dt<.98)physical.control(b,r.reach);
    else if(!r.closed){
      r.closed=true;
      physical.control(b,{side:'right',fingers:[.95,.95,.95,.95,.95]});
    }
    if(held(h)&&held(q)&&h.shared===b.name&&q.shared===a.name){
      info.shared++;
      info.status='Shared pen grip';
      if(dt>=1.35&&!r.opened){
        r.opened=now;
        physical.control(a,{side:'right',fingers:open});
        a.evolution?.handoff('right');
        info.status=a.name+' opening fingers';
      }
    }
    if(r.opened&&now-r.opened>=.42&&!r.retracted){
      r.retracted=true;
      physical.control(a,{side:'right',z:.24});
    }
    if(r.opened&&!held(h)&&held(q)&&!q.shared){
      info.status=b.name+' holding alone';
      if(++info.solo>=60)return finish(a.name+' handed the pen to '+b.name+'.',true);
    }else info.solo=0;
    if(r.opened&&!held(h)&&!held(q)){
      info.drops++;
      return finish('Pen slipped during transfer.',false,'dropped');
    }
    if(dt>4)return finish('Could not establish independent pen grip.');
  };
}
