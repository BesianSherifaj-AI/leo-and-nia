// The camera uses the public snapshot alone. All angles stay on the audience
// side of the deck, between the two rails. No camera choice drives a resident.
import {Vector3} from './vendor/three.module.min.js'
import {clearMessage,isMessage,localize,msg} from './lang.js'

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi)),z0=9.18
const names=stage=>Object.keys(stage?.people||{}).filter(n=>stage.people[n]?.on)
const billing=who=>who==='both'?'Leo & Nia':who

const onDeck=s=>names(s.stage).filter(n=>{
  const p=s.people?.[n]
  return p&&!p.away&&!p.hidden&&Math.hypot(p.x,p.z-z0)<1.8
})
export function stageShot(s,aspect,mode=s.stage?.camera,graphics=false,cast=onDeck(s)){
  const a=s.stage
  const speaker=s.caption&&s.time>=(s.caption.at??0)&&s.time<s.caption.until?s.caption.who:null
  const lead=[a?.chat?.current?.who,speaker,...cast].find(n=>cast.includes(n))
  const close=mode==='close'&&!!lead,frame=close?[lead]:cast
  aspect=clamp(aspect||1,.3,4)
  const tall=aspect<=1.25
  const fov=close?(tall?35:24):(tall?49:35)
  const tv=Math.tan(fov*Math.PI/360),th=tv*aspect
  // The two side panels become a header and a footer on a phone.
  const usableX=graphics&&!tall?.51:.91
  const header=!graphics?.065:tall?clamp(graphics.top||0,.19,.31):.06
  const footer=!graphics?.095:tall?clamp(graphics.bottom||0,.28,.45):clamp(graphics.caption||0,.175,.34)
  const usableY=1-header-footer,centre=header+usableY/2
  let x=0,z=0,top=0,bottom=Infinity
  const points=[]
  for(const n of frame){
    const p=s.people[n],k=s.cast?.[n]?.look?.size||1
    let px=p.x,pz=p.z,crown=(p.y||0)+(1.89-(p.crouch||0))*k
    if(close){
      // Mirror the torso bend and squat offset used by motion.js. Stay level
      // with the eyes during a jump or a crouch, even at a different scale.
      const yaw=p.yaw||0,pitch=(p.joints?.torsoPitch||0)*Math.PI/180-(p.motor?.lean||0)
      const back=p.ground||p.seated?0:.194*clamp((p.crouch||0)/.64,0,1)
      const shift=p.motor?.shift||0,depth=back+.47*Math.sin(pitch)
      px+=(Math.cos(yaw)*shift-Math.sin(yaw)*depth)*k
      pz+=(Math.sin(yaw)*shift+Math.cos(yaw)*depth)*k
      crown-=(.036+(p.motor?.drop||0)+.47*(1-Math.cos(pitch)))*k
    }
    x+=px/frame.length;z+=pz/frame.length
    top=Math.max(top,crown)
    bottom=Math.min(bottom,close?crown-.51*k:Math.min(0,p.y||0))
    points.push([px,pz,(close?.215:.38)*k])
    if(!close)for(const q of [p.hand,p.left,p.feet?.left,p.feet?.right]){
      if(!q||!Number.isFinite(q.x+q.y+q.z))continue
      points.push([q.x,q.z,.14*k])
      top=Math.max(top,q.y+.16*k)
    }
  }
  if(!frame.length){z=z0;top=2;bottom=0;points.push([0,z,1.46])}
  const y=(top+bottom)/2
  let lateral=mode==='orbit'?1.48*Math.sin((s.time||0)*.155):0
  // Find a three-quarter view when someone stands behind their partner.
  if(cast.length===2&&mode!=='orbit'){
    const one=s.people[cast[0]],two=s.people[cast[1]]
    const overlap=clamp(1-Math.abs(one.x-two.x)/.6,0,1)
    lateral=clamp((two.z-one.z)/.42,-1,1)*overlap*1.48
  }
  const eye=close?y+.03:Math.max(1.4,y+.44)
  // Fit each silhouette separately in camera space. Add depth on the near
  // side before fitting hands, rather than zooming to the entire empty deck.
  let distance=0,angle=0
  for(let pass=0;pass<3;pass++){
    const sin=Math.sin(angle),cos=Math.cos(angle)
    let d=0
    for(const [px,pz,r] of points){
      const right=Math.abs((px-x)*cos-(pz-z)*sin)+r
      const near=(px-x)*sin+(pz-z)*cos+Math.min(r,.24)
      d=Math.max(d,near+Math.max(right/(th*usableX),(top-bottom)/(2*tv*usableY)))
    }
    distance=d
    angle=Math.asin(clamp((clamp(x+lateral,-1.49,1.49)-x)/d,-.48,.48))
  }
  const pitch=Math.atan2(eye-y,distance)+Math.atan((1-2*centre)*tv)
  const pos=new Vector3(x+Math.sin(angle)*distance,eye,z+Math.cos(angle)*distance)
  const target=new Vector3(x,eye-Math.tan(pitch)*distance,z)
  // Building land starts at z=12. Clip even a wall built right across the lens
  // there. Protect the near edge of the deck, heads and outstretched hands.
  let near=.04
  if(pos.z>11.95){
    const dir=target.clone().sub(pos).normalize(),side=Math.abs(dir.x)
    const depth=(px,py,pz)=>(px-pos.x)*dir.x+(py-eye)*dir.y+(pz-pos.z)*dir.z
    const wall=pos.z-11.95
    let limit=depth(0,0,z0)-1.55*Math.cos(pitch)
    for(const [px,pz,r] of points){
      const front=pz+Math.min(r,.4)
      const ray=depth(px,0,front)+side*r
      near=Math.max(near,wall*ray/(pos.z-front))
      limit=Math.min(limit,depth(px,top,front)-side*r)
    }
    near=Math.max(.04,Math.min(near,limit-.02))
  }
  // scene.view widens a portrait Live shot by 1.45.
  return {kind:'Stage',pos,target,fov:aspect<1?fov/1.45:fov,near,cast:frame}
}

export function stageCamera(s,cam){
  if(!s.stage?.active)return null
  if(cam==='stage'||cam==='auto')return s.stage.camera||'full'
  return /^stage-(full|close|orbit)$/.test(cam)?cam.slice(6):null
}

// Keep untrusted labels in text nodes, including usernames and vote options.
function graphics(){
  function node(parent,tag,cls,value){
    const e=document.createElement(tag)
    if(cls)e.className=cls
    if(value!=null)set(e,value)
    parent.append(e)
    return e
  }
  const set=(e,v)=>{
    if(isMessage(v))localize(e,v)
    else{clearMessage(e);if(e.textContent!==v)e.textContent=v}
  }
  const ui=document.getElementById('ui'),root=node(ui,'div','stage-cast')
  const left=node(root,'div','stage-left')
  const wish=node(left,'section','stage-wish'),line=node(wish,'div','stage-line')
  const label=node(line,'b','stage-label')
  const text=node(wish,'p'),user=node(wish,'bdi','stage-author')
  const thanks=node(left,'div','stage-thanks'),refusal=node(left,'div','stage-refusal')
  thanks.setAttribute('role','status');refusal.setAttribute('role','status')
  const poll=node(root,'section','stage-poll'),head=node(poll,'div','stage-line')
  node(head,'b','stage-label',msg('Vote in chat'))
  const time=node(head,'time')
  const list=node(poll,'ol')
  const rows=[1,2,3].map(i=>{
    const li=node(list,'li')
    node(li,'kbd','',String(i))
    return {li,title:node(li,'span'),count:node(li,'b')}
  })
  // Reserve extra space for tall, wrapped messages only when needed. The
  // ordinary framing stays steady between captions and successive votes.
  const safe={},caption=document.getElementById('caption')
  const measure=new ResizeObserver(()=>{
    const h=innerHeight||1
    safe.top=.044+left.offsetHeight/h
    safe.caption=.057+caption.offsetHeight/h
    safe.bottom=safe.caption+.018+poll.offsetHeight/h
    ui.style.setProperty('--stage-vote',poll.offsetHeight+'px')
  })
  for(const el of [left,poll,caption])measure.observe(el)
  function update(s){
    const a=s.stage,chat=a.chat||{},q=chat.current,actors=names(a)
    set(label,q?msg(q.mode==='order'?'Order for {name}':'Wish for {name}',{name:billing(q.who)}):msg('The Egg · On stage'))
    set(text,q?.text||actors.join(' & ')||msg('The terrace'))
    text.classList.toggle('long',text.textContent.length>65)
    user.hidden=q?!q.user:!chat.enabled
    set(user,q?msg('From {name}',{name:q.user}):msg('Try !leo wave or !both dance'))
    thanks.hidden=!chat.thanks?.user
    if(chat.thanks?.user)set(thanks,msg('Thank you, {name}!',{name:chat.thanks.user}))
    refusal.hidden=!chat.refusal?.text
    // public-schema.js lets exactly this one sentence through.
    if(chat.refusal?.text)set(refusal,msg('Please keep stage wishes kind, safe and family-friendly.'))
    const vote=chat.poll
    poll.hidden=!vote?.options?.length
    if(poll.hidden)return
    set(time,msg('{count} s',{count:Math.max(0,Math.ceil(vote.left))}))
    const total=Math.max(1,vote.options.reduce((sum,o)=>sum+o.votes,0))
    rows.forEach(({li,title,count},i)=>{
      const o=vote.options[i]
      li.hidden=!o
      if(!o)return
      set(title,billing(o.who)+' · '+(o.text||''))
      title.classList.toggle('long',title.textContent.length>65)
      set(count,String(o.votes))
      const share=(100*o.votes/total).toFixed(2)+'%'
      if(li.style.getPropertyValue('--share')!==share)li.style.setProperty('--share',share)
    })
  }
  return {root,update,safe}
}

export function createStageCast(ui){
  let active=false,hud,age=0
  return {
    get active(){return active},
    update(s,dt,setShot,cam){
      const selected=stageCamera(s,cam),cast=selected&&onDeck(s)
      const mode=cast?.length?selected:null
      if(active!==!!mode){
        active=!!mode;age=1
        document.body.classList.toggle('on-stage',active)
        if(hud)hud.root.hidden=!active
      }
      if(!active)return null
      setShot(stageShot(s,innerWidth/Math.max(1,innerHeight),mode,ui!=='none'&&(hud?.safe||true),cast))
      if(ui!=='none'&&(age+=dt)>=.1){
        age=0;hud??=graphics();hud.update(s)
      }
      return 'Live'
    }
  }
}
