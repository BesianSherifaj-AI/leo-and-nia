// The relay authenticates the window and adds the private reply route.
export const worldScopes=['world.sim','world.sky','world.settings']
export const settingsObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
const lease=120000,history=600000,capacity=4096,queueLimit=64

export function createSettingsTransactions({epoch,now,sample,signature,prepare,available,reply}){
  const scopes=new Map(worldScopes.map(scope=>[scope,{revision:0,signature:signature(scope)}]))
  const ledger=new Map(),grants=new Map(),queue=[]
  let tick=0,seq=0,sweepAt=0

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
  const grantKey=(r,deadline)=>r.clientId+'/'+r.scope+'/'+deadline
  const validLease=(r,deadline,at)=>Number.isSafeInteger(deadline)&&deadline>=at&&grants.has(grantKey(r,deadline))
  const base=r=>({ownerEpoch:epoch,scope:r.scope,ownerTick:tick})
  function receipt(r,code,revision,effective={},appliedTick=null){
    return {...base(r),opId:r.opId,ok:code==='applied'||code==='unchanged',code,
      revisionAfter:revision,appliedTick,effective,pending:{}}
  }
  const send=(route,kind,data)=>reply(route,{[kind]:data})
  function sameOwner(entry,r){return entry.clientId===r.clientId&&entry.scope===r.scope}

  function apply(r,route,feed){
    if(!allowed(r,route,feed)||!uuid(r.opId))return
    const at=now(),revision=reconcile(r.scope)
    const reject=code=>send(route,'settings.ack',receipt(r,code,revision))
    sweep(at)
    if(r.ownerEpoch!==epoch)return reject('wrong_epoch')
    let previous=ledger.get(r.opId)
    if(previous&&!previous.request&&previous.until<at){ledger.delete(r.opId);previous=null}
    const payload=JSON.stringify([r.expectedRevision,r.deadline,r.mode,r.patch])
    if(previous){
      if(!sameOwner(previous,r)||!previous.sealed&&previous.payload!==payload)return reject('id_conflict')
      if(previous.sealed)return reject('expired')
      if(previous.ack)return send(route,'settings.ack',previous.ack)
      // A retry of an admitted write can only change its reply route.
      previous.route=route
      return
    }
    if(!validLease(r,r.deadline,at))return reject('expired')
    if(queue.length>=queueLimit||ledger.size>=capacity||queue.some(row=>sameOwner(row,r)))return reject('busy')
    const row={clientId:r.clientId,scope:r.scope,payload,request:structuredClone(r),route,until:r.deadline+history}
    queue.push(row)
    ledger.set(r.opId,row)
  }
  function allowed(r,route,feed){
    return feed==='D'&&uuid(route)&&settingsObject(r)&&uuid(r.clientId)&&scopes.has(r.scope)
  }
  function read(r,route,feed){
    if(!allowed(r,route,feed)||!uuid(r.readId))return
    const at=now(),revision=reconcile(r.scope)
    sweep(at)
    const ops=[]
    for(const op of (Array.isArray(r.unresolved)?r.unresolved.slice(0,8):[])){
      if(!uuid(op?.opId))continue
      const entry=ledger.get(op.opId)
      let status='outcome_unknown',ack
      if(op.ownerEpoch===epoch){
        if(entry&&sameOwner(entry,r)&&entry.until>=at){
          status=entry.sealed?'not_seen':entry.ack?'terminal':'queued'
          ack=entry.ack
        }else if(!entry&&validLease(r,op.deadline,at)){
          if(ledger.size>=capacity)status='busy'
          else{
            ledger.set(op.opId,{clientId:r.clientId,scope:r.scope,sealed:true,until:op.deadline+history})
            status='not_seen'
          }
        }
      }
      ops.push({opId:op.opId,status,...(ack&&{ack})})
    }
    let deadline=Math.ceil(at)+lease
    const key=grantKey(r,deadline)
    if(grants.size<capacity||grants.has(key))grants.set(key,deadline)
    else deadline=null
    send(route,'settings.read',{...base(r),readId:r.readId,revision,sampleSeq:++seq,
      active:sample(r.scope),pending:{},ops,deadline})
  }
  function boundary(){
    tick++
    for(let count=0;queue.length&&count<8;count++){
      const row=queue.shift(),r=row.request
      let revision=reconcile(r.scope),code,effective={},appliedTick=null
      if(r.ownerEpoch!==epoch)code='wrong_epoch'
      else if(r.deadline<now())code='expired'
      else if(r.expectedRevision!==revision)code='stale_revision'
      else if(!available())code='unavailable'
      else if(r.mode!=='apply')code='unsafe_batch'
      else{
        let candidate
        try{candidate=prepare(r.scope,r.patch)}
        catch{candidate={code:'unavailable'}}
        if(candidate.code)code=candidate.code
        else{
          effective=candidate.effective
          code='unchanged'
          if(candidate.commit){
            candidate.commit()
            revision=reconcile(r.scope,true)
            appliedTick=tick
            code='applied'
          }
        }
      }
      row.ack=receipt(r,code,revision,effective,appliedTick)
      delete row.request
      send(row.route,'settings.ack',row.ack)
    }
  }
  return {apply,read,boundary,reconcile}
}
