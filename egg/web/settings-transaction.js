// One owner holds the host key on this PC. The relay classifies private owner windows by its private feed D rule.
// Only those connections can read or apply transactions. Public screens, streams and phones receive no transaction traffic.
// The relay stamps a private reply route and window identity. Existing messages retain their existing permissions.
export const worldScopes=['world.sim','world.sky','world.settings']
export const settingsObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
export const settingsPacketLimit=12000
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
const lease=120000,history=600000,capacity=4096,queueLimit=64

export function createSettingsTransactions({epoch,now,sample,signature,prepare,available,reply,applied}){
  const scopes=new Map(worldScopes.map(scope=>[scope,{revision:0,signature:signature(scope)}]))
  const ledger=new Map(),grants=new Map(),queue=[]
  let tick=0,seq=0,sweepAt=0,admissionBlockedUntil=-1

  function reconcile(scope,force=false){
    const row=scopes.get(scope),value=signature(scope)
    if(force||row.signature!==value)row.revision++
    row.signature=value
    return row.revision
  }
  function sweep(at){
    if(at<sweepAt)return
    sweepAt=at+1000
    for(const [id,row] of ledger)if(row.until<at&&!row.request)ledger.delete(id)
    for(const [id,until] of grants)if(until<at)grants.delete(id)
  }
  const grantKey=(owner,scope,deadline)=>owner+'/'+scope+'/'+deadline
  const validLease=(owner,scope,deadline,at)=>Number.isSafeInteger(deadline)&&deadline>=at&&grants.has(grantKey(owner,scope,deadline))
  const base=r=>({ownerEpoch:epoch,scope:r.scope,ownerTick:tick})
  function receipt(r,code,revision,effective={},appliedTick=null){
    return {...base(r),opId:r.opId,ok:code==='applied'||code==='unchanged',code,
      revisionAfter:revision,appliedTick,effective,pending:{}}
  }
  const send=(route,kind,data)=>reply(route,{[kind]:data})
  const sameOwner=(entry,owner,scope)=>entry.owner===owner&&entry.scope===scope

  function apply(r,route,feed,owner){
    if(!allowed(r,route,feed,owner)||!uuid(r.opId))return
    const at=now(),revision=reconcile(r.scope)
    const reject=code=>send(route,'settings.ack',receipt(r,code,revision))
    sweep(at)
    const wrongEpoch=r.ownerEpoch!==epoch
    let previous=ledger.get(r.opId)
    if(previous&&!previous.request&&previous.until<at){ledger.delete(r.opId);previous=null}
    const payload=JSON.stringify([r.ownerEpoch,r.expectedRevision,r.deadline,r.mode,r.patch])
    if(previous){
      if(!sameOwner(previous,owner,r.scope)||!previous.sealed&&previous.payload!==payload)return reject('id_conflict')
      if(previous.sealed)return reject('expired')
      if(previous.ack)return send(route,'settings.ack',previous.ack)
      // A retry can update the route only for the same relay-verified window.
      previous.route=route
      return
    }
    const valid=validLease(owner,r.scope,r.deadline,at)
    if(ledger.size>=capacity){
      // With no space for a seal, close admission until every current grant expires.
      if(valid&&at>admissionBlockedUntil)admissionBlockedUntil=Math.ceil(at)+lease
      return reject(wrongEpoch?'wrong_epoch':valid?'busy':'expired')
    }
    const row={owner,scope:r.scope,payload,route,until:(valid?r.deadline:Math.ceil(at)+lease)+history}
    const code=wrongEpoch?'wrong_epoch':!valid?'expired':at<=admissionBlockedUntil||queue.length>=queueLimit||
      queue.some(row=>sameOwner(row,owner,r.scope))?'busy':null
    if(code){
      row.ack=receipt(r,code,revision)
      ledger.set(r.opId,row)
      return send(route,'settings.ack',row.ack)
    }
    row.request=structuredClone(r)
    queue.push(row)
    ledger.set(r.opId,row)
  }
  function allowed(r,route,feed,owner){
    return feed==='D'&&uuid(route)&&uuid(owner)&&settingsObject(r)&&scopes.has(r.scope)
  }
  function read(r,route,feed,owner){
    if(!allowed(r,route,feed,owner)||!uuid(r.readId))return
    const at=now(),revision=reconcile(r.scope)
    sweep(at)
    const ops=[]
    for(const op of (Array.isArray(r.unresolved)?r.unresolved.slice(0,8):[])){
      if(!uuid(op?.opId))continue
      const entry=ledger.get(op.opId)
      let status='outcome_unknown',ack
      if(op.ownerEpoch===epoch){
        if(entry&&sameOwner(entry,owner,r.scope)&&entry.until>=at){
          status=entry.sealed?'not_seen':entry.ack?'terminal':'queued'
          ack=entry.ack
        }else if(!entry&&validLease(owner,r.scope,op.deadline,at)){
          if(ledger.size>=capacity)status='busy'
          else{
            ledger.set(op.opId,{owner,scope:r.scope,sealed:true,until:op.deadline+history})
            status='not_seen'
          }
        }
      }
      const leaseExpired=status==='outcome_unknown'&&op.ownerEpoch===epoch&&Number.isSafeInteger(op.deadline)&&op.deadline<at
      ops.push({opId:op.opId,status,...(ack&&{ack}),...(leaseExpired&&{leaseExpired})})
    }
    let deadline=Math.ceil(at)+lease
    const key=grantKey(owner,r.scope,deadline)
    if(at>admissionBlockedUntil&&ledger.size<capacity&&(grants.size<capacity||grants.has(key)))grants.set(key,deadline)
    else deadline=null
    const active=sample(r.scope)
    let checked
    // A queued singleton sim intent may be dropped only with an owner-confirmed no-op.
    if(r.scope==='world.sim'&&available()&&settingsObject(r.check)&&Object.keys(r.check).length===1){
      const [key]=Object.keys(r.check)
      if(Object.hasOwn(active,key)&&Object.is(active[key],r.check[key]))
        checked=receipt(r,'unchanged',revision,{[key]:active[key]})
    }
    send(route,'settings.read',{...base(r),readId:r.readId,revision,sampleSeq:++seq,
      active,pending:{},ops,deadline,...(checked&&{checked})})
  }
  function boundary(){
    tick++
    for(let count=0;queue.length&&count<8;count++){
      const row=queue.shift(),r=row.request
      let revision=scopes.get(r.scope).revision,code,effective={},appliedTick=null,candidate
      try{
        revision=reconcile(r.scope)
        if(r.ownerEpoch!==epoch)code='wrong_epoch'
        else if(r.deadline<now())code='expired'
        else if(r.expectedRevision!==revision)code='stale_revision'
        else if(!available())code='unavailable'
        else if(r.mode!=='apply')code='unsafe_batch'
        else{
          candidate=prepare(r.scope,r.patch)
          if(candidate.code)code=candidate.code
          else{
            candidate.commit?.()
            const active=sample(r.scope)
            effective=structuredClone(Object.fromEntries(candidate.keys.filter(key=>Object.hasOwn(active,key))
              .map(key=>[key,active[key]])))
            if(candidate.commit){
              revision=reconcile(r.scope,true)
              appliedTick=tick
            }
            code=candidate.commit?'applied':'unchanged'
          }
        }
      }catch{
        candidate?.rollback?.()
        effective={}
        code='unavailable'
      }
      row.ack=receipt(r,code,revision,effective,appliedTick)
      delete row.request
      if(code==='applied')try{applied?.(r.scope,candidate.keys,tick)}catch{}
      send(row.route,'settings.ack',row.ack)
    }
  }
  return {apply,read,boundary,reconcile}
}
