// The saved ball is also the renderer's snapshot. Only the worker owns a rigid body.
import {physics} from './physics.js'
import {siteOf,courtLocal,courtPoint} from './places.js'
import {point,ok,fail,distance} from './arenaMatch.js'

// Radius, mass, release height and restitution. Archery tracks the suction tip.
const kit={basketball:[.12,.62,1.85,.7],football:[.11,.43,.13,.42],
  tennis:[.034,.058,1.15,.76],archery:[.04,.03,1.45,0],duel:[.09,.05,1.2,.22]}
export const flightGames=Object.keys(kit)
const attached=new WeakMap(),id='arena:ball',dir=i=>i?-1:1
const inPlace=(s,p,i)=>p&&!p.away&&!p.ride&&!p.asleep&&!p.seated&&!p.ground&&!p.air&&!p.held&&!p.heldLeft&&
  Math.abs(p.y||0)<.12&&distance(p,siteOf(s))<4.15&&-courtLocal(siteOf(s),p).x*dir(i)>=.55

export function clearFlight(s){
  const a=attached.get(s),m=a?.m||s.arena?.match
  if(a){
    a.off();attached.delete(s)
    if(physics(s)===a.ph)a.ph.remove(id)
  }
  if(m){
    if(m.ball||m.swing)delete m.flightInfo
    delete m.ball;delete m.swing;delete m.prep
  }
}
function velocity(body,b){body.setLinvel({x:b.vx,y:b.vy,z:b.vz},true)}
function attach(s,m,ph){
  const b=m.ball,[radius,mass,,restitution]=kit[m.game]
  const body=ph.body(id,{shape:'ball',x:b.x,y:b.y,z:b.z,radius,mass,restitution,friction:.32,save:false})
  body.enableCcd(true)
  body.collider(0).setRestitutionCombineRule(ph.R.CoefficientCombineRule.Max)
  velocity(body,b)
  if(b.spin)body.setAngvel(b.spin,true)
  const off=ph.after(dt=>{
    if(m.phase!=='play'||m.ball!==b||s.arena?.match!==m)return clearFlight(s)
    const prev={...b},v=body.linvel()
    Object.assign(b,body.translation(),{vx:v.x,vy:v.y,vz:v.z,spin:{...body.angvel()}})
    let contact
    const c=body.collider(0)
    ph.world.contactPairsWith(c,other=>{
      const key=other.parent()?.userData?.id
      if(key!=='#land')ph.world.contactPair(c,other,h=>{
        if(h.numSolverContacts())contact=key||'obstacle'
      })
    })
    judge(s,m,dt,prev,contact,body)
  })
  attached.set(s,{ph,m,off})
}

export function flightCommand(s,m,i,cmd,args=[],windUp=false){
  if(m.phase!=='play'||!flightGames.includes(m.game)||![0,1].includes(i))return fail('No live shot for you.')
  const turn=m.flightTurn??0,p=s.people[m.players[i]]
  if(cmd==='return'&&m.game==='tennis'){
    if((m.ball?.seat??turn)===i)return fail('Only the receiver can arm a return.')
  }else{
    if(!['shoot','pass'].includes(cmd))return fail('Use shoot speed elevation azimuth, or pass.')
    if(m.ball||m.prep)return fail('A shot is already in progress.')
    if(i!==turn)return fail(m.players[turn]+' has the next shot.')
    if(cmd==='pass'&&!args.length){
      delete m.swing;m.flightTurn=1-i
      return ok(m.flightInfo=m.players[i]+' passed. '+m.players[1-i]+' to shoot.')
    }
    if(cmd==='pass')return fail('Pass takes no arguments.')
  }
  if(!inPlace(s,p,i))return fail('Stand empty-handed on your own half, at least 0.55 m from the centre line.')
  const [speed,e,a]=args.map(Number)
  if(args.length!==3||args.some(v=>!String(v).trim())||!(speed>=1&&speed<=18&&e>=-30&&e<=85&&Math.abs(a)<=80))
    return fail('Use speed 1–18 m/s, elevation −30..85°, azimuth −80..80° toward the entrance.')
  const site=siteOf(s),aim=courtPoint(site,dir(i)*Math.cos(a*Math.PI/180),Math.sin(a*Math.PI/180))
  const u=aim.x-site.x,w=aim.z-site.z,h=speed*Math.cos(e*Math.PI/180)
  const shot={seat:i,vx:u*h,vy:speed*Math.sin(e*Math.PI/180),vz:w*h,age:0,bounced:false}
  if(cmd==='return'){
    m.swing=shot
    return ok(m.flightInfo=m.players[i]+' armed one return within 1.25 m.')
  }
  const [r,,y]=kit[m.game]
  if(windUp&&m.game==='duel'){
    m.prep={seat:i,shot,u,w,r,y,time:0}
    return ok(m.flightInfo=m.players[i]+' started an underarm foam throw.')
  }
  m.ball={...shot,x:p.x+.45*u,y:y+(p.y||0),z:p.z+.45*w,r}
  if(physics(s))attach(s,m,physics(s))
  return ok(m.flightInfo=m.players[i]+' released at '+speed+' m/s, '+e+'° up, '+a+'° toward the entrance.')
}

function judge(s,m,dt,prev,contact,body){
  const b=m.ball,i=b.seat,j=1-i,d=dir(i),game=m.game
  const site=siteOf(s),a=courtLocal(site,prev),c=courtLocal(site,b)
  const last=a.x*d,x=c.x*d,z=c.z
  // CCD may stop on the surface one step before resolving the rebound.
  const floor=prev.y>b.r+.004&&prev.vy<=0&&(b.y<=b.r+.004||b.vy>=0&&b.y<b.r+.12)
  b.age+=dt
  function end(reason,amount=0,seat=i){
    clearFlight(s)
    m.flightTurn=1-(m.flightTurn??0)
    m.flightInfo=reason+'. '+m.players[m.flightTurn]+' next.'
    if(amount)point(s,m,seat,amount,reason)
  }
  const mix=(k,t)=>k==='y'?prev.y+t*(b.y-prev.y):a[k]+t*(c[k]-a[k])
  if(game==='basketball'&&prev.y>2.45&&b.y<=2.45){
    const t=(2.45-prev.y)/(b.y-prev.y)
    const miss=Math.hypot(mix('x',t)-d*3.45,mix('z',t))
    if(miss+b.r<=.4)return end('Through the hoop',2)
    return end('Missed the hoop by '+miss.toFixed(2)+' m from centre')
  }
  if((game==='football'||game==='archery')&&last<3.45&&x>=3.45){
    const t=(3.45-last)/(x-last),y=mix('y',t),side=Math.abs(mix('z',t))
    if(game==='football')return side+b.r<=1.1&&y+b.r<=1.35?end('Goal',1):end('Outside the goal')
    const miss=Math.hypot(y-1.45,side)
    return end('Tip '+miss.toFixed(2)+' m from centre',miss<=.2?3:miss<=.45?2:miss<=.8?1:0)
  }
  const hit=contact==='#person:'+m.players[j]
  const gone=distance(b,site)>4.18||b.age>=5
  if(game==='tennis'){
    if(last<0&&x>=0){
      const t=-last/(x-last)
      if(mix('y',t)-b.r<=.8||Math.abs(mix('z',t))>1.85)return end('Net or wide',1,j)
    }
    if(hit)return end('Hit the receiver',1)
    if(contact)return end('Play obstructed, no point')
    if(gone||floor){
      if(b.bounced)return end('No return after a legal bounce',1)
      if(gone||x<=0||x>3.65||Math.abs(z)>1.85)return end('Landed short or out',1,j)
      b.bounced=true
    }
    const p=s.people[m.players[j]]
    if(x>0&&m.swing?.seat===j&&inPlace(s,p,j)&&Math.hypot(distance(b,p),b.y-1.05-(p.y||0))<=1.25){
      Object.assign(b,m.swing);delete m.swing
      if(body)velocity(body,b)
      m.flightInfo=m.players[j]+' returned the ball.'
    }
    return
  }
  if(game==='duel'&&!floor){
    const p=s.people[m.players[j]]
    const glove=[p.hand,p.left].some(h=>h&&Math.hypot(distance(h,b),h.y-b.y)<=b.r+.107)
    if(hit||glove){
      // A struck foam ball is dead for scoring. Keep its short rebound visible.
      m.rebound={at:s.time,x:b.x,y:b.y,z:b.z,r:b.r,vx:-prev.vx*.22,vy:Math.max(-1,prev.vy*.21),vz:-prev.vz*.22}
    }
    if(glove)return end('Glove deflection')
    if(hit){
      if(m.fighters)m.fighters[i].last={at:s.time,place:'body',force:82,tech:'throw',blocked:false}
      return end('Foam ball hit '+m.players[j],1)
    }
  }
  if(contact)return end(hit?'Blocked by '+m.players[j]:'Shot obstructed')
  if(gone)return end(b.age>=5?'Shot expired':'Out of play')
  if(floor&&game!=='football')return end('Hit the ground')
  if(b.y<=b.r+.004&&Math.hypot(b.vx,b.vy,b.vz)<.08)return end('Ball stopped short')
}

export function flightTick(s,m,dt){
  if(m.prep&&m.phase==='play'){
    const {seat,shot,u,w,r}=m.prep,p=s.people[m.players[seat]]
    if(!inPlace(s,p,seat)||p.action){
      delete m.prep;m.flightInfo='Throw cancelled before release.';return
    }
    const h=p.hand
    m.prep.ball={x:h.x+.15*u,y:h.y+.06,z:h.z+.15*w,r}
    if((m.prep.time+=dt)<.55)return
    if(distance(m.prep.ball,p)<.36){
      delete m.prep;m.flightInfo='Release blocked. No throw.';return
    }
    m.ball={...shot,...m.prep.ball}
    delete m.prep
    m.flightInfo=m.players[seat]+' released the foam ball.'
  }
  const b=m.ball,ph=physics(s)
  if(m.phase!=='play'||!b)return
  if(ph){
    // A restored save has a snapshot but no WASM handles or callbacks.
    if(attached.get(s)?.ph!==ph)attach(s,m,ph)
    return
  }
  // Headless lab without Rapier. Same court tests, gravity and person capsules.
  const h=1/60
  b.carry=(b.carry||0)+dt
  while(m.ball&&b.carry>=h-1e-9){
    b.carry-=h
    const prev={...b}
    b.x+=b.vx*h;b.z+=b.vz*h;b.y+=b.vy*h-4.905*h*h;b.vy-=9.81*h
    if(b.y<=b.r){
      b.y=b.r;b.vy=-b.vy*kit[m.game][3];b.vx*=.99;b.vz*=.99
    }
    let contact
    for(const [name,p] of Object.entries(s.people)){
      const y=b.y-(p.y||0)
      if(!p.away&&!p.ride&&Math.hypot(distance(b,p),Math.max(0,.25-y,y-1.45))<=b.r+.25)contact='#person:'+name
    }
    judge(s,m,h,prev,contact)
  }
}
