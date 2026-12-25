import * as engine from './engine.js'
// These checks can veto, defer, or verify a decision. They never turn chat into motor commands.
const itemRE=/\b(apple|orange|block|ball|pen|marker|eraser|spray|cube)\b/i
const itemOf=t=>t.match(itemRE)?.[1].toLowerCase().replace('marker','pen')
const atBoard=/\b(?:white\s*board|board|drawing|canvas|marks?|ink|sketch|strokes?|lines?|dots?)\b/i
const cleanRE=/\b(?:clean|wipe|clear|erase)\b/i
const artRE=/\b(?:draw|sketch|redraw)\b/i
const sightRE=/\b(?:see|visible|sight|in view|looking at|observe|spot|recognize|in front of you|in the room|on (?:the )?(?:bench|tray|table))\b/i
const locationRE=/\b(?:where|what(?:'s| is| are)?|which|is there|are there|who|can you see|do you see|describe|tell me|check)\b/i
const completeRE=/\b(?:done|completed|finished|successfully|all clear|already|managed to|i(?:['’]ve)? (?:have |just )?(?:sat|placed|built|cleared|wiped|erased|cleaned|drew|drawn|stood|moved|walked|turned|grabbed|took|found|passed|gave|raised|waved|reached))\b/i
const seatRE=/\b(?:sit(?:ting)?|sat|take a seat|seated)\b/i
const personRE=/\b(?:leo|nia)\b/i
const offerRE=/\b(?:offer(?:s|ed|ing)?|pass(?:ed|ing)?|gave|giv(?:e|en|ing)|hand(?:ed|ing)? (?:it |the \w+ )?(?:over|to)|transferred|handoff|accepted|received)\b/i
const peerOf=(t,name)=>name==='Leo'&&/\bnia\b/i.test(t)?'Nia':name==='Nia'&&/\bleo\b/i.test(t)?'Leo':undefined
const plural=s=>s.replace(/\b(apples|oranges|blocks|balls|pens|markers|erasers|cubes)\b/gi,w=>w.slice(0,-1))
function gripRequest(t,p){
  // Only bind simple pickup or release requests. A hand mentioned as context
  // ("ball in right, pick up orange with left") is not the requested tool.
  const verb=t.match(/\b(take|grab|collect|pick up|pick (?=.+\bup\b)|hold|drop|release)\b/)
  if(!verb||/\b(?:take a seat|hand over|throw|give|offer|pass|swap|stow|retrieve|draw|sketch|wipe|erase|spray on|then (?:put|place|set))\b/.test(t))return null
  const kind=/drop|release/.test(verb[1])?'drop':'take'
  const rest=t.slice(verb.index+verb[0].length)
  const side=rest.match(/\b(?:with|using|from|in|into|out of)\s+(?:(?:the|your|my|free|empty|other)\s+)*(left|right)\b/)?.[1]||
    t.slice(0,verb.index).match(/(?:^|\b(?:use|using|with)\s+)(?:(?:the|your|free|empty)\s+)*(left|right)(?: hand)?(?:\s+to|,)?\s*$/)?.[1]||
    rest.match(/^\s*(?:(?:the|your)\s+)?(left|right)(?: hand\b|\s*[.!?]?$)/)?.[1]
  const free=/\b(?:free|empty|unoccupied) hand\b/.test(t)
  const held=side==='left'?p?.heldLeft:side==='right'?p?.held:!p?.held?p?.heldLeft:!p?.heldLeft?p.held:undefined
  const item=itemOf(rest)||(kind==='drop'?held:undefined)
  const chosen=side||(kind==='take'&&free&&!!p?.held!==!!p?.heldLeft?(p.held?'left':'right'):undefined)
  return item||kind==='drop'?{kind,item,side:chosen}:null
}
export function goalOf(text,name,channel,body){
  const t=text.toLowerCase().replaceAll('’',"'")
  if(channel==='Room'&&t.match(/^\s*(leo|nia)\b/)?.[1]=== (name==='Leo'?'nia':'leo')&&!/\bboth\b/.test(t))return null
  if(/\b(?:don't|do not|never|stop|avoid|without)\b/.test(t)&&!/\b(?:rather than|instead)\b/.test(t))return null
  if(/^(?:(?:leo|nia)[,\s]+)?(?:what|where|why|which|who|did|are|is|when|have|how|(?:can|do) you (?:see|spot|observe|tell|describe))\b/.test(t))return null
  const grip=gripRequest(t,body)
  const item=grip?.item||itemOf(t)||(/\b(?:it|this|that|what you(?:'re| are) holding)\b/.test(t)?body?.held:undefined)
  const peer=peerOf(t,name)
  const lift=t.match(/\b(?:raise|lift|put)\b[^.!?]{0,55}?\b(?:hand|arm)\b/)
  if(lift&&(!lift[0].startsWith('put')||/\b(?:up|above|over|overhead)\b/.test(t))&&!/\b(?:both|each) (?:arms|hands)\b/.test(t)){
    const free=/\b(?:free|empty|unoccupied)\b/.test(lift[0])
    let side=lift[0].match(/\b(left|right)\b/)?.[1]
    if(!side&&free&&!!body?.held!==!!body?.heldLeft)side=body.held?'left':'right'
    const overhead=/\b(?:overhead|(?:above|over|higher than) (?:\w+ ){0,2}head)\b/.test(t)
    return {kind:'raise',side,free,overhead}
  }
  if(/\b(?:walk|go|move|come|head|return|stand|approach|reach)\b[^.!?]*\b(?:middle|cent(?:er|re))\b/.test(t)&&
     !/\b(?:board|whiteboard|table|bench|tray|between|finger|draw|put|place|drop|give|offer)\b/.test(t))
    return {kind:'center',target:'center',tolerance:engine.centerTolerance}
  const place=t.match(/\b(?:put|place|set|lay|leave|drop|return|bring)\b.*?\b(?:on|onto|to|at|down on)\s+(?:(?:the|a)\s+)?(tray|bench|table|floor|ground|(?:board )?ledge)\b/)
  if(place&&item){
    const dest=place[1],target=dest==='ground'?'floor':dest.endsWith('ledge')?'tray':dest
    return {kind:'place',item,target,allowDrop:/\bdrop\b/.test(t),side:grip?.kind==='drop'?grip.side:undefined}
  }
  if(grip?.kind==='drop'||grip&&!/\b(?:put|place|set|leave|bring|return|sit|stand|build|raise|accept|clean|clear)\b/.test(t))return grip
  if(/\b(?:accept|receive)\b/.test(t))return {kind:'accept',item,target:peer||(/\bme\b/.test(t)?'You':undefined)}
  if(/\b(?:offer|give|hand over|pass|hand\b.+\bto)\b/.test(t))
    return {kind:'offer',item,target:peer||(/\b(?:me|human)\b/.test(t)?'You':undefined)}
  if(peer&&/\b(?:look around|search|find|locate|look for|look at)\b/.test(t)&&!/\b(?:approach|walk|go|move)\b/.test(t))
    return {kind:'locate',target:peer}
  if(/\b(?:build|creative placement|creative mode)\b/.test(t)&&['block','orange'].includes(item)){
    const cell=t.match(/\b(?:cell|slot)\s*#?\s*(\d+)\b/)?.[1]
    return {kind:'build',item,cell:cell?Number(cell):undefined}
  }
  const joint=t.match(/\b(left|right)[\s-]+(shoulder(?: out)?|elbow|wrist|thumb|index|middle|ring|pinky|hip|knee|ankle)\b/) 
  if(joint&&/\b(bend|curl|extend|move|pose|flex|lift|rotate)\b/.test(t)){
    const key=joint[1]+joint[2].replace(/(?:^| )\w/g,w=>w.trim().toUpperCase())
    const number=t.match(/-?\d+(?:\.\d+)?(?=\s*(?:degrees?|°))/)
    return {kind:'joint',joint:key,amount:number?Number(number[0]):undefined}
  }
  if(seatRE.test(t)&&!/\b(?:put|place|set)\b.*\b(?:apple|orange|block|ball|pen|cube|eraser|spray)\b/.test(t))return {kind:'sit',target:'bench'}
  if(/\b(?:stand up|rise|stand back up)\b/.test(t))return {kind:'stand'}
  const draw=artRE.test(t),clean=cleanRE.test(t)
  const beforeDrawing=clean&&draw&&t.search(cleanRE)<t.search(artRE)?t.slice(0,t.search(artRE)):t
  const partial=/\b(?:part|section|corner|only|just (?:the|this) (?!board|whiteboard)|stroke|line|dot|patch|area|left half|right half|portion)\b/.test(beforeDrawing)
  if(clean&&draw&&t.search(cleanRE)<t.search(artRE)&&!partial)return {kind:'clean-draw',stage:'clear'}
  if(clean&&(atBoard.test(t)||/^(?:please )?(?:erase|wipe|clear) (?:it|everything|all)/.test(t))){
    return {kind:partial?'erase':'wipe',stage:partial?'erase':'clear'}
  }
  if(draw)return {kind:'draw',stage:'draw'}
  if(item&&/\b(?:take|grab|collect|pick up|pick .+ up|hold)\b/.test(t)&&!/\b(?:put|place|pass|give|offer|throw|drop|hand)\b/.test(t))return {kind:'take',item}
  if(item&&/\b(?:put|place|set)\b/.test(t)&&/\b(?:tray|bench|table|floor)\b/.test(t))return {kind:'place',item,target:t.match(/\b(tray|bench|table|floor)\b/)[1]}
  const target=t.match(/\b(?:approach|walk to|go to|move to|come to|reach)\s+(?:the )?(apple|orange|block|pen|marker|spray|eraser|ball|cube|whiteboard|board|bench|tray|table|door|wall|leo|nia|me)\b/)?.[1]
  if(target)return {kind:'approach',target:({leo:'Leo',nia:'Nia',me:'You',whiteboard:'board',marker:'pen'})[target]||target}
  const direct=t.match(/\b(walk|turn|tilt|sidestep|jump|wave|salute|crouch|gaze)\b/)
  if(direct){
    const number=t.slice(direct.index).match(/-?\d+(?:\.\d+)?/)
    const amount=number?(/\b(?:left|back|backwards?|down)\b/.test(t)?-Math.abs(Number(number[0])):Number(number[0])):undefined
    return {kind:'movement',op:direct[1],amount}
  }
  return null
}

// Evaluate the current physical state together with outcomes bound to this request ID.
// A successful preparatory look or crouch cannot complete a different task.
export function verify(s,n,r,eye){
  const g=r.goal,p=s.people[n],last=r.measured
  const done=op=>(r.outcomes||[]).findLast(a=>a.op===op&&a.ok)
  const verdict=(ok,detail)=>({matched:!!ok,detail,at:s.time})
  switch(g?.kind){
    case 'raise':{
      const row=done('raise'),r=row?.raise
      const hand=g.side?g.side+' hand':'hand'
      const ok=r&&last?.ok&&row.target===r.side&&(!g.side||r.side===g.side)&&
        (!g.free||!r.held)&&(!g.overhead||r.overhead)&&Number.isFinite(r.reached)
      if(!ok)return verdict(false,'I haven’t confirmed the requested '+hand+' raise.')
      return verdict(true,'I raised my '+r.side+' hand to '+r.reached.toFixed(2)+' m and lowered it again.')
    }
    case 'center':{
      const distance=Math.hypot(p.x,p.z)
      const where=distance.toFixed(2)+' m from the center'
      return distance<=engine.centerTolerance&&Math.abs(p.y)<=.03?
        verdict(true,'I’m in the middle, '+where+'.'):verdict(false,'I haven’t reached the middle. I’m '+where+'.')
    }
    case 'sit':return p.seated==='bench'&&p.seatContact&&p.sitProgress>=.99?
      verdict(true,'I’m seated on the bench with seat contact.'):verdict(false,'I haven’t made seat contact with the bench.')
    case 'stand':return !p.seated&&!p.seatContact&&!p.crouch&&!p.y&&done('stand')?
      verdict(true,'I’m standing again.'):verdict(false,'I haven’t confirmed that I’m standing.')
    case 'wipe':
    case 'clean-draw':
      if(g.stage==='clear'){
        if(!done('wipe')||s.lines.length)return verdict(false,'I haven’t verified a clear board.')
        if(g.kind==='wipe')return verdict(true,'I wiped the board clear.')
        g.stage='draw'
        g.clearedAt=s.time
        return verdict(false,'The board is clear. Drawing is still pending.')
      }
      // The draw stage is only opened by a prior, separately verified wipe.
    case 'draw':{
      const draw=done('draw')
      if(draw&&last?.ok&&s.lines.length)return verdict(true,g.kind==='clean-draw'?'I cleared the board first and then made the drawing strokes.':'I made the drawing strokes on the board.')
      return verdict(false,'I haven’t confirmed the drawing strokes.')
    }
    case 'erase':return done('erase')&&last?.ok?verdict(true,'I traced the erase path.'):verdict(false,'I haven’t completed the erase path.')
    case 'take':{
      const side=p.held===g.item?'right':p.heldLeft===g.item?'left':null
      if(side&&(!g.side||g.side===side))return verdict(true,'I’m holding the '+g.item+' in my '+side+' hand.')
      const where=inventory(p,g.item)
      return verdict(false,'I haven’t confirmed the '+g.item+' in '+(g.side?'my '+g.side+' hand':'either hand')+'.'+(where?' It’s '+where+'.':''))
    }
    case 'drop':{
      const row=done('drop')
      if(!row?.item||!row.hand||g.side&&g.side!==row.hand||g.item&&g.item!==row.item||inventory(p,row.item))
        return verdict(false,'I haven’t confirmed the requested release.')
      const here=row.support&&engine.restingSurface(s,row.item)===row.support
      return verdict(true,'I released the '+row.item+' from my '+row.hand+' hand. '+
        (here?'It settled on the '+row.support+'.':'Its resting surface is unconfirmed.'))
    }
    case 'locate':{
      const seen=eye?.sightSource?.startsWith('eye image with depth')&&eye.visibleNow?.[g.target]
      return seen?verdict(true,personReport(eye,g.target)):verdict(false,'I can’t confirm '+g.target+' in my current view.')
    }
    case 'offer':{
      const t=p.lastTransfer
      if(done('give')&&t?.from===n&&t.at>=done('give').at&&(!g.item||t.item===g.item)&&(!g.target||t.to===g.target)&&s.people[t.to]?.held===t.item)
        return verdict(true,'I passed the '+t.item+' to '+(t.to==='You'?'you':t.to)+'.')
      if(p.held&&p.offer&&(!g.item||p.held===g.item)&&(!g.target||p.offer===g.target))
        return verdict(true,'I’m offering the '+p.held+' to '+(p.offer==='You'?'you':p.offer)+'. I’m waiting for acceptance.')
      return verdict(false,p.held?'I still hold the '+p.held+'. The requested offer is unconfirmed.':'I haven’t confirmed the requested offer.')
    }
    case 'accept':{
      const t=p.lastTransfer
      return done('accept')&&t?.to===n&&t.at>=r.at-.01&&p.held===t.item&&(!g.item||t.item===g.item)&&(!g.target||t.from===g.target)?
        verdict(true,'I received the '+p.held+'.'):verdict(false,'I haven’t confirmed receiving the requested item.')
    }
    case 'joint':{
      const row=(r.outcomes||[]).findLast(a=>a.op==='pose'&&a.joint===g.joint&&a.ok)
      const expected=g.amount??row?.amount
      return row&&last?.ok&&Math.abs(p.joints[g.joint]-expected)<.05?
        verdict(true,g.joint+' is at '+Math.round(p.joints[g.joint]*10)/10+'°.') : verdict(false,'I haven’t confirmed the requested '+g.joint+' position.')
    }
    case 'build':{
      const b=s.items[g.item],a=done('build')
      const slot=a?.result.match(/\bcell ([1-6])$/)?.[1]
      const ok=a?.target===g.item&&slot&&(!Number.isFinite(g.cell)||Number(slot)===g.cell)&&
        b&&engine.restingSurface(s,g.item)==='table'&&last?.ok
      return ok?verdict(true,a.result+'.'):verdict(false,'I haven’t confirmed the simulated placement on the table.')
    }
    case 'place':{
      const a=(r.outcomes||[]).findLast(row=>row.op==='place'||row.op==='drop')
      const here=inventory(p,g.item)
      if(here)return verdict(false,'The '+g.item+' is still '+here+'.')
      const ok=a?.ok&&(!g.side||(a.hand||'right')===g.side)&&a.item===g.item&&a.support===g.target&&engine.restingSurface(s,g.item)===g.target&&
        (a.op==='place'?a.target===g.target:g.allowDrop)
      if(ok)return verdict(true,'The '+g.item+' settled on the '+g.target+'.')
      if(a?.item===g.item&&a.support&&a.support!==g.target&&engine.restingSurface(s,g.item)===a.support)
        return verdict(false,'The '+g.item+' settled on the '+a.support+'. I haven’t placed it on the '+g.target+'.')
      return verdict(false,'I haven’t verified the '+g.item+' on the '+g.target+'.')
    }
    case 'approach':{
      const row=done('approach'),b=s.items[g.target]
      if(b&&g.target!=='cube'){
        const ok=last?.ok&&row?.target===g.target&&row.reach?.ok&&!engine.owner(s,g.target)&&engine.pickupReach(p,b).ok
        return verdict(ok,ok?'The '+g.target+' is within pickup range.':'I can’t confirm pickup range for the '+g.target+'.')
      }
      return row?.target===g.target&&last?.ok?
        verdict(true,'I reached '+(g.target==='You'?'you':g.target)+'.'):verdict(false,'I haven’t reached '+(g.target==='You'?'you':g.target)+'.')
    }
    case 'movement':{
      const row=done(g.op)
      return row&&last?.ok&&(!Number.isFinite(g.amount)||!['walk','turn','tilt','sidestep'].includes(g.op)||Math.abs(row.amount-g.amount)<.01)?
        verdict(true,row.result+'.'):verdict(false,'I haven’t confirmed the requested '+g.op+'.')
    }
    default:return verdict(last?.ok,last?.result||'No measured action.')
  }
}

export function conflict(goal,actions,body){
  if(goal?.kind==='take'||goal?.kind==='drop'){
    const used=new Set()
    for(const a of actions){
      if(a.op!==goal.kind){
        if(!['stand','approach','look','search','walk','sidestep','turn','tilt','gaze','hold','rest'].includes(a.op))
          return 'Keep other grips unchanged. Use only the requested pickup or release.'
        continue
      }
      const side=engine.gripSide(a),held=side==='left'?body.heldLeft:body.held
      if(used.size)return 'Wait for the first grip result before continuing.'
      used.add(side)
      if(goal.side&&side!==goal.side)return 'Use the requested '+goal.side+' hand.'
      if(a.op==='take'&&a.target!==goal.item)return 'Take only the requested '+goal.item+'.'
      if(a.op==='take'&&held&&held!==a.target)return 'The '+side+' hand holds '+held+'. Choose an allowed free hand.'
      if(a.op==='drop'&&(!held||goal.item&&held!==goal.item))return 'The '+side+' hand does not hold the requested item.'
      if(a.op==='drop'&&!goal.item&&!goal.side&&body.held&&body.heldLeft)return 'Both hands are occupied. Specify an item or side.'
    }
  }
  if(goal?.kind==='raise'){
    for(const a of actions){
      if(!['raise','hold','gaze','tilt'].includes(a.op))
        return 'Use raise on the requested side. Keep both grips unchanged.'
      if(a.op!=='raise')continue
      if(!['left','right'].includes(a.target)||goal.side&&a.target!==goal.side)
        return 'Choose the requested anatomical '+(goal.side||'left or right')+' hand explicitly.'
      if(goal.free&&(a.target==='left'?body.heldLeft:body.held))
        return 'The requested hand is occupied. Do not swap hands or raise the held object.'
      if(goal.overhead&&!(a.amount>=1.9))return 'An overhead raise needs a height of 1.90 to 1.97 metres.'
    }
  }
  if(goal?.kind==='center'&&actions.some(a=>!['stand','walk','sidestep','turn','approach'].includes(a.op)||a.op==='approach'&&a.target!=='center'))
    return 'The room center is still the goal. Use approach with target center. If occupied, report the blockage.'
  if(goal?.kind==='place'||goal?.kind==='offer'){
    let right=body.held,left=body.heldLeft
    for(const a of actions){
      if(a.op==='retrieve')right=body[a.target]
      if(a.op==='swap')[right,left]=[left,right]
      if(a.op==='take'){
        if(a.hand==='left')left=a.target
        else right=a.target
      }
      if(a.op==='stow'){
        if(right&&right===goal.item)return 'Keep the requested item in hand. Change position to reach the destination.'
        right=null
      }
      if(['place','give','drop','throw','build'].includes(a.op)){
        const side=a.op==='drop'?engine.gripSide(a):'right'
        if(goal.side&&goal.side!==side)return 'Use the requested '+goal.side+' hand.'
        if(goal.item&&(side==='left'?left:right)!==goal.item)return 'Get the requested '+goal.item+' in your '+side+' hand first.'
        if(goal.kind==='place'&&!(a.op==='place'&&a.target===goal.target||goal.allowDrop&&a.op==='drop'))
          return 'Use place with target '+goal.target+'. Keep your grip until you can reach it.'
        if(goal.kind==='offer'&&a.op!=='give')return 'Use give for an offer.'
        if(a!==actions.at(-1))return 'Wait for measured feedback after the release or offer.'
      }
    }
  }
  if(actions.some((a,i)=>a.op==='give'&&i!==actions.length-1))return 'End the sequence with give. Another movement would cancel the offer.'
  if(goal?.kind==='offer'&&actions.some(a=>['drop','place','throw'].includes(a.op)||a.op==='give'&&goal.target&&a.target!==goal.target))
    return 'Keep the requested item. Offer it to the named recipient with give.'
  if(goal?.kind==='accept'&&goal.target&&actions.some(a=>a.op==='accept'&&a.target!==goal.target))
    return 'Accept only from the requested giver.'
  if(goal?.stage==='clear'&&actions.some(a=>['sketch','draw','erase'].includes(a.op)))
    return 'Clear the entire board with wipe and verify it first. Request a new decision before drawing.'
  if(goal?.stage==='erase'&&actions.some(a=>a.op==='wipe'||a.op==='erase'&&!a.points?.length))
    return 'Partial erase requires a normalized path. Do not clear the board.'
  if(goal?.stage==='draw'&&actions.some(a=>['wipe','erase'].includes(a.op)))
    return 'Drawing stage. Preserve the board and use the pen.'
  if(goal?.kind==='sit'&&actions.some(a=>['place','drop','throw'].includes(a.op)))
    return 'Seat your body using sit. Do not release an object as a substitute.'
  return ''
}

// Describe only the names and surface relationships supported by this eye frame.
// The absence of a label does not prove the absence of a hidden object.
const thingRE=/\b(?:apple|orange|block|pen|marker|eraser|spray|cube|ball|bench|tray|board|wall|door|plant|tree|table|vase|chair|sofa|lamp)s?\b/i
function inventory(p,item){
  if(!item)return ''
  if(p.pocket===item)return 'in my pocket'
  if(p.belt===item)return 'on my belt'
  // Motor bodies store coordinates in .left. Model self snapshots store the item there.
  if((Object.hasOwn(p,'held')?p.held:p.right)===item)return 'in my right hand'
  if((Object.hasOwn(p,'heldLeft')?p.heldLeft:p.left)===item)return 'in my left hand'
  return ''
}
function personReport(c,who){
  const hit=c.visibleNow[who]
  const dist=Math.hypot(hit.x-c.self.x,hit.z-c.self.z)
  const side=hit.bearing==='center'?'straight ahead':hit.bearing==='left'?'to my left':'to my right'
  return 'I can see '+who+' '+side+(Number.isFinite(dist)?', about '+dist.toFixed(1)+' m away.':'.')
}
function fromFrame(c,question){
  const mentioned=itemOf(question),here=inventory(c.self,mentioned)
  if(here)return 'The '+mentioned+' is '+here+'.'
  const visible=c.visibleNow
  if(!visible||!c.sightSource?.startsWith('eye image with depth'))return 'I can’t verify what’s visible from this view.'
  const describe=id=>{
    const hit=visible[id]
    const name=id==='You'?'you':id
    if(hit.carriedBy)return name+' carried by '+(hit.carriedBy===c.name?'me':hit.carriedBy==='You'?'you':hit.carriedBy)
    if(hit.supportedBy)return name+' on the '+hit.supportedBy
    return name+(hit.bearing?' ('+hit.bearing+')':'')
  }
  const surface=question.match(/\b(?:on|at|near|over|by|see|of)\s+(?:the )?(bench|tray|table|floor)\b/i)?.[1].toLowerCase()
  if(surface){
    if(mentioned){
      if(visible[mentioned]?.supportedBy||visible[mentioned]?.carriedBy)return 'I can see '+describe(mentioned)+'.'
      return 'I can’t verify the '+mentioned+' on the '+surface+' from this view.'
    }
    if(!visible[surface])return 'I can’t verify the '+surface+' from this view.'
    const hits=Object.keys(visible).filter(id=>visible[id].supportedBy===surface)
    return hits.length?'I can see '+hits.map(describe).join(', ')+'.':'I see the '+surface+', but can’t confirm what’s on it.'
  }
  const item=itemOf(question)
  if(item)return visible[item]?'I can see '+describe(item)+'.':'I can’t confirm the '+item+' from this view.'
  const peer=peerOf(question,c.name)
  if(peer)return visible[peer]?personReport(c,peer):'I can’t confirm '+peer+' in my current view.'
  const names=Object.keys(visible)
  return names.length?'I can see '+names.map(describe).join(', ')+'.':'I can’t identify anything clearly from this view.'
}
export function visualQuestion(question,answer){
  return personRE.test(question)&&/\b(?:where|find|locate|see|spot|look around)\b/i.test(question)||
    locationRE.test(question)&&(sightRE.test(question)||thingRE.test(question)&&/\b(where|on|visible|behind|holding|carrying)\b/i.test(question))||
    /\b(?:I (?:can )?(?:see|spot|notice)|in my view|visible|in front of me|on (?:the )?(?:tray|bench|table|floor|ground|ledge))\b/i.test(answer)||
    thingRE.test(answer)&&/\b(?:there|near|behind|next to|is on|carrying|holds?|sits? on|lying|contains?)\b/i.test(answer)
}
export function grounded(question,answer,c){
  question=plural(question)
  if(/\b(?:raising|raised|lifting|lifted)\b.*\b(?:hand|arm)\b|\b(?:hand|arm)\b.*\b(?:raised|overhead)\b/i.test(answer)){
    const row=c.practice?.findLast(a=>a.op==='raise'&&a.ok&&a.raise)
    return row?'My last recorded hand raise at '+row.at+' s used my '+row.raise.side+' hand.':'I can’t confirm a measured hand raise.'
  }
  if(offerRE.test(answer)||/\b(?:are you offering|did you (?:give|offer|pass|accept)|have you (?:passed|offered|given))\b/i.test(question)){
    const {right,offeringTo,lastTransfer:t}=c.self
    if(right&&offeringTo)return 'I’m offering the '+right+' to '+(offeringTo==='You'?'you':offeringTo)+'. I’m waiting for acceptance.'
    if(t&&(!itemOf(question)||itemOf(question)===t.item)){
      const info=t.from===c.name?'passed the '+t.item+' to '+t.to:'received the '+t.item+' from '+t.from
      return 'My last recorded handoff was at '+t.at+' s. I '+info+'.'
    }
    return 'I have no active offer. '+(right?'My right hand holds the '+right+'.':'My right hand is empty.')
  }
  if(/\b(?:what|which|do|are|is)\b.*\byou(?:r)?\b.*\b(?:hold|holding|hand|hands|carrying)\b/i.test(question)||
     /\b(?:i(?:['’]m| am) (?:now )?holding|i hold|my (?:left|right) hand (?:holds|is empty)|in my (?:left|right) hand)\b/i.test(answer)){
    const {right,left}=c.self
    return 'My right hand '+(right?'holds the '+right:'is empty')+' and my left hand '+(left?'holds the '+left:'is empty')+'.'
  }
  if(/\b(?:i’m|i'm|i am|i was|i have|i)\s+(?:sat|seated|sitting)\b/i.test(answer)||/\bare you (?:seated|sitting)\b/i.test(question))
    return c.self.seated&&c.self.seatContact?'I’m seated with support.':'I don’t have seat contact.'
  if(visualQuestion(question,answer)){
    if(itemOf(question)||/\b(bench|tray|table|floor|ground)\b/i.test(question))return fromFrame(c,question)
    return fromFrame(c,question+' '+(itemOf(answer)||''))
  }
  if(completeRE.test(answer)||/\bi(?:['’]ve| have)? (?:just )?(?:picked up|dropped|released)\b/i.test(answer))
    return 'I can’t confirm that from a measured result.'
  return answer
}
export function practiceContext(c){
  const {name,channel,seconds,request,self,history,practice,prior,guidance,userCorrections}=c
  const {x,y,z,heading,pitch,touch,crouch,busy,joints,gaze,feet}=self
  return {name,channel,seconds,request,history,practice,prior,guidance,userCorrections,practiceRoom:true,
    self:{x,y,z,heading,pitch,touch,crouch,busy,joints,gaze,feet}}
}
