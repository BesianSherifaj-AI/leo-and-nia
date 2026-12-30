import {$,text} from './ui.js'
import {msg,localize,clearMessage} from './lang.js'
import {mindState,orderHelp} from './mind-picker.js'

export function createMind({room,toast,refresh,hold,guide,voices}){
  let mindMode='pending',status=null,loading=false,polling=null,selection=null,generation=-1
  let mindEpoch=0,attachment,hostSnapshot,lastPanelStatus=''
  const panelStatus=s=>JSON.stringify([s?.provider,s?.generation,s?.sees,s?.model,s?.latency?.meanModelMs,(s?.voices||[]).join('|'),s?.voiceSetup?.needed,s?.voiceSetup?.busy,!!s?.voiceSetup?.error,s?.current?.key,s?.current?.name,s?.current?.engine,s?.current?.gpu,s?.ready,s?.detail,s?.label,s?.engine,s?.device,s?.slots,s?.context,s?.minute,s?.speed,s?.busy,s?.memory?.ramLimit,s?.memory?.vramLimit,!!s?.liveUrl,s?.audience?.state,s?.audience?.channel,s?.audience?.active,s?.audience?.requests,s?.audience?.blocked,s?.windows?.stream,s?.stage?.enabled,s?.stage?.current?.id,s?.stage?.poll?.id,s?.stage?.poll?.options?.map(o=>o.votes),s?.stage?.queue?.map(q=>[q.id,q.status])])
  const mindText=t=>text($('mindText'),t)
  function meter(id,used,limit){
    const width=Math.min(100,100*used/limit)+'%',bar=$(id),high=used>limit
    if(bar.style.width!==width)bar.style.width=width
    text($(id+'Text'),used.toFixed(1)+' / '+limit)
    const node=bar.closest('.meter')
    if(node.classList.contains('high')!==high)node.classList.toggle('high',high)
  }
  function mindBadge(label,title,tone){
    const b=$('mind')
    clearMessage(b,'title')
    b.title=title
    b.setAttribute('aria-label','Mind · '+title)
    b.firstElementChild.className='dot '+tone
    mindText(label)
    for(const control of $('manner').children)control.title=orderHelp(status)
  }
  function cancelPoll(){polling?.abort();polling=null}
  function unknownStatus(){
    status=null;lastPanelStatus='';guide()
    if(mindMode==='providers'){hold();mindBadge('Mind unknown','Waiting for room status','')}
    else{mindText(msg('Status unknown'));$('mind').firstElementChild.className='dot'}
    refresh()
  }
  function resetMind(){
    mindEpoch++;cancelPoll();selection?.abort();selection=null;loading=false;generation=-1
    mindMode='pending';unknownStatus();hold()
  }
  async function poll(){
    const r=room()
    if(!r?.live||loading||polling)return
    const request=polling=new AbortController(),connection=r.connection
    const timer=setTimeout(()=>request.abort(),5000)
    let next
    try{next=await r.api('status',{},request.signal)}catch{}
    finally{clearTimeout(timer)}
    if(polling!==request)return
    polling=null
    if(!r.live||connection!==r.connection)return
    if(request.signal.aborted||typeof next?.ready!=='boolean')return unknownStatus()
    if(next.generation<generation)return
    showStatus(next)
    return status===next
  }
  function showStatus(next){
    const r=room(),isolated=next.isolated===true||next.provider!=null
    if(isolated&&(!Number.isSafeInteger(next.generation)||!['manual','local','vast'].includes(next.provider)||next.ready!==(next.provider!=='manual')))return unknownStatus()
    if(!isolated&&mindMode==='providers')return unknownStatus()
    mindMode=isolated?'providers':'legacy';status=next;guide()
    if(isolated&&generation!==next.generation){generation=next.generation;hold()}
    const key=panelStatus(status),panelsChanged=key!==lastPanelStatus;lastPanelStatus=key
    voices(status.voiceSetup,r,toast)
    const m=status.memory||{}
    if(m.gpu)meter('vram',m.gpu.used,m.vramLimit);else text($('vramText'),msg('none'))
    if(Number.isFinite(m.ram))meter('ram',m.ram,m.ramLimit)
    if(isolated){
      const state=mindState(status)
      mindBadge(state.badge,[state.title,state.facts,status.detail].filter(Boolean).join(' · '),state.active?'selected':'off')
    }else if(!loading){
      $('mind').removeAttribute('aria-label')
      const title=status.detail,dot=$('mind').firstElementChild,cls='dot '+(status.ready?'on':'off')
      if(title){clearMessage($('mind'),'title');$('mind').title=title}
      else localize($('mind'),msg('Open model controls'),'title')
      if(dot.className!==cls)dot.className=cls
      mindText(status.ready?msg('{model} · {count} thoughts a minute',{model:status.label,count:status.minute}):status.demo?msg('Demo mode'):msg('Model offline'))
    }else mindText(status.detail||msg('Loading the model…'))
    refresh(panelsChanged)
  }
  async function switchMind({provider,id}){
    const r=room()
    if(mindMode!=='providers'||!r?.live||r.role!=='host')return false
    const off=provider==='manual'
    if(off){if(selection?.off)return false;selection?.abort()}
    else if(loading||!status||!['local','vast'].includes(provider)||typeof id!=='string'||!id)return false
    const request=selection=new AbortController(),connection=r.connection
    request.off=off
    let confirmed=false
    const timer=setTimeout(()=>request.abort(),15000)
    loading=true;cancelPoll();hold();guide()
    const active=mindState(status).active,action=off?'Disconnecting…':'Switching…'
    mindBadge(active?(active==='local'?'Local':'Vast')+' · '+action:action,action,'')
    refresh()
    try{
      const next=await r.api('select',off?{provider}:{provider,id},request.signal)
      if(request!==selection||request.signal.aborted||!r.live||connection!==r.connection||next?.provider!==provider||next.ready!==(!off)||!Number.isSafeInteger(next.generation)||next.generation<=generation)return false
      showStatus(next);confirmed=true;return true
    }catch(error){
      if(request===selection){
        if(request.signal.aborted)throw Error('The room did not confirm the change in time.')
        if(error.message==='Selection expired. Refresh Mind.')throw Error('The model list expired.')
        if(error.message==='Loaded model changed or unavailable. Refresh Mind.')throw Error('The model changed or is unavailable.')
      }
      return false
    }finally{
      clearTimeout(timer)
      if(request===selection){selection=null;loading=false;guide();refresh();if(!confirmed){unknownStatus();void poll()}}
    }
  }
  async function load(arg){
    const r=room()
    if(mindMode!=='legacy'||!status||loading||!r?.live)return
    const epoch=mindEpoch
    cancelPoll();loading=true;refresh()
    mindText(arg?msg('Loading the model…'):msg('Unloading the model…'))
    try{if(arg)await r.api('model',arg);else await r.api('unload')}
    catch(e){if(epoch===mindEpoch)toast(e.message)}
    finally{if(epoch===mindEpoch){loading=false;await poll()}}
  }
  function state(v){
    const r=room()
    if(v!=='live'||attachment!==r?.connection||hostSnapshot!==r?.h){
      attachment=v==='live'?r?.connection:null;hostSnapshot=r?.h;resetMind()
    }
    if(v==='live')void poll()
  }
  const interval=setInterval(()=>void poll(),3000)
  function dispose(){selection?.abort();selection=null;cancelPoll();clearInterval(interval)}
  return {status:()=>status,loading:()=>loading,poll,cancelPoll,switchMind,load,reset:resetMind,
    get mode(){return mindMode},get epoch(){return mindEpoch},get selecting(){return !!selection},state,dispose}
}
