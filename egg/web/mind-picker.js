// Host-only view. A check lists already loaded models. Only the final button
// submits a provider-scoped ID, never a display name or any composer state.
import {h,text,button,group,note,icon} from './ui.js'
import {msg,number} from './lang.js'

const names={vast:'Vast',local:'Local'}
const provider=p=>p==='vast'||p==='local'
const label=v=>typeof v==='string'?v.trim():''
const vision=v=>v===true?'Vision':v===false?'Text only':'Vision unknown'
const context=n=>Number.isSafeInteger(n)&&n>0?number(n)+' tokens / slot':''
const facts=(eyes,tokens,slots)=>[vision(eyes),context(tokens),
  Number.isSafeInteger(slots)&&slots>0?slots+(slots===1?' slot':' slots'):''].filter(Boolean).join(' · ')

// Room-wide timing can include calls made before the current selection.
function timing({samples,meanModelMs}={}){
  if(!(samples>0)||!Number.isFinite(meanModelMs)||meanModelMs<0)return ''
  return 'Room latency · '+number(meanModelMs)+' ms model average over the last minute'
}

export function mindState(status){
  if(!status)return {title:'Mind status unknown',badge:'Mind unknown'}
  const p=status.provider
  if(p==='manual'&&status.link?.trying)return {title:'Taking up the same link again · Quick orders available',badge:'Mind reconnecting',mode:'trying'}
  if(status.ready!==true){
    if(status.demo===true)return {title:'Demo mode · Quick orders available',badge:'Mind offline',mode:'demo'}
    if(p==='manual'&&status.manualOrders===false)return {title:'Link lost · Orders wait for a model',badge:'Mind offline',mode:'lost'}
    if(p==='manual')return {title:'Manual mode · Quick orders available',badge:'Mind offline',mode:'manual'}
    if(provider(p))return {title:names[p]+' · disconnected'+(label(status.detail)?' · '+label(status.detail):''),badge:'Mind offline',mode:'disconnected'}
    return {title:(label(status.detail)||'Offline')+' · Quick orders available',badge:'Mind offline',mode:'offline'}
  }
  if(!provider(p))return {title:'Mind status unknown',badge:'Mind unknown'}
  const model=label(status.label)||label(status.model)||'Model selected'
  return {active:p,title:names[p]+' · '+model,badge:names[p]+' · '+model,
    facts:facts(status.sees,status.context,status.slots)}
}

export function orderHelp(status){
  if(!status)return 'Mind status unknown. Ask needs a connected model.'
  if(status.link?.trying)return 'The link to the model is being taken up again. Ask needs a connected model.'
  if(!status.ready&&status.manualOrders===false)return 'Messages wait for a model. Choose manual mode to use built-in controls for new orders.'
  return status.ready?'Order gives an instruction. Ask lets them decide. Both use the active model.':
    'Offline. Ask needs a connected model. Use Order for built-in controls.'
}

function readList(result,p){
  if(result?.provider!==p||!Array.isArray(result.models))throw Error()
  const ids=new Set()
  for(const m of result.models){
    if(!label(m?.id)||!label(m.label)||ids.has(m.id))throw Error()
    ids.add(m.id)
  }
  return result.models
}

export function mindPicker(c,app){
  const {room}=app
  let tab='vast',choice=null,request=null,connection=room.connection,opened=false
  let results={},previous,drawn,notice='',switching=null,relinking=false,generation=app.status()?.generation
  const attachment=app.mindEpoch
  const host=()=>app.mindMode==='providers'&&attachment===app.mindEpoch&&room.live&&room.role==='host'&&connection===room.connection
  const active=h('strong.mind-name',{dir:'auto'}),spec=h('small'),detail=note()
  const disconnect=button(msg('Disconnect'),()=>commit(true),'quiet')
  const latency=h('small.mind-latency')
  const relinkBox=h('input',{type:'checkbox'}),relinkFeedback=h('small.mind-relink-feedback',{role:'status'}),relinkLog=h('div.mind-log')
  relinkBox.onchange=async()=>{
    const before=!!app.status()?.link?.again,checked=relinkBox.checked
    relinking=true;relinkBox.disabled=true
    text(relinkFeedback,'')
    try{await room.api('relink',{again:checked});await app.poll()}
    catch{relinkBox.checked=before;text(relinkFeedback,'The switch was not changed.')}
    finally{relinking=false;relinkBox.disabled=!host()}
  }
  const relink=h('div.mind-relink',null,h('label.switch',null,relinkBox,h('span',null,'Take the link up again by itself',h('small',null,'Only the same, already loaded model on this PC. Nothing is loaded and no other model is chosen. A cloud model never comes back by itself.'))),relinkFeedback,relinkLog)
  const current=group(['Active provider',h('span',null,'Both residents')],h('div.mind-current',{role:'status'},active,spec),latency,detail,disconnect,relink)
  current.classList.add('mind-live')
  const tabs=Object.keys(names).map(p=>{
    const summary=h('small')
    const b=button([icon(p==='vast'?'world':'code'),h('span',null,p==='vast'?'Vast cloud':'Local',summary)],()=>{
      if(tab===p||switching||request)return
      tab=p;choice=null;notice='';render()
    },'mind-source')
    return {p,b,summary}
  })
  const check=button('',refresh,'mind-check quiet')
  const info=h('p.note',{role:'status'}),rows=h('div.mind-options',{role:'radiogroup','aria-label':msg('Loaded models')})
  const selected=h('strong.mind-picked',{id:'mind-picked',dir:'auto'}),warning=note()
  warning.id='mind-warning'
  const apply=button('',()=>commit(false),'main',{'aria-describedby':'mind-picked mind-warning'})
  const feedback=h('p.mind-feedback',{role:'status'})
  const picker=group(msg('Model selection'),
    h('div.mind-sources',{role:'group','aria-label':msg('Provider')},tabs.map(t=>t.b)),
    check,info,rows,selected,warning,apply,feedback)
  picker.classList.add('mind-picker')
  const help=note()
  const quick=group(msg('Quick orders'),help,
    note(msg('Try “walk two steps forward”, “turn right” or “jump” in Order.')),
    button(msg('Type a message'),app.focusChat,'quiet'))
  const stopCheck=()=>{request?.abort();request=null}
  // The server drops both lists on every route change and expires each
  // check after one minute. Leave refreshing entirely to the host.
  function invalidate(){
    stopCheck();choice=null;results={};notice=''
  }
  function expire(){
    const now=performance.now()
    let changed=false
    for(const {p} of tabs){
      if(now>=results[p]?.until){
        results[p]={expired:true,models:[]}
        if(tab===p)choice=null
        changed=true
      }
    }
    return changed
  }
  function reset(){
    invalidate()
    connection=room.connection;tab='vast';switching=null;generation=app.status()?.generation
  }
  async function refresh(){
    if(!opened||!host()||switching||request||!app.status())return
    if(app.status().generation!==generation)render()
    const p=tab,job=request=new AbortController(),start=performance.now()
    const timer=setTimeout(()=>job.abort(),12000)
    choice=null;notice='';delete results[p];render()
    try{
      const data=await room.api('providers',{provider:p},job.signal)
      if(job.signal.aborted)throw Error()
      const models=readList(data,p)
      if(job===request&&host())results[p]={models,until:start+60000,detail:label(data.detail),ms:Math.round(performance.now()-start)}
    }catch{
      if(job===request&&host())results[p]={failed:true,models:[]}
    }finally{
      clearTimeout(timer)
      if(job===request){request=null;render()}
    }
  }
  async function commit(off){
    if(!opened||!host()||switching?.off)return
    if(!off&&(request||switching||!app.status()))return
    const p=tab,model=choice,epoch=connection
    if(!off&&app.status().generation!==generation)return render()
    if(expire()&&!off&&!choice)return render()
    if(!off&&(!model||!results[p]?.models.includes(model)))return
    const job=switching={off,p}
    invalidate();render()
    try{
      const ok=await app.switchMind(off?{provider:'manual'}:{provider:p,id:model.id})
      if(!ok)throw Error('The room did not confirm the change.')
      if(switching===job)generation=app.status()?.generation??generation
    }catch(error){
      if(switching===job)notice=(off?'Disconnect':names[p]+' switch')+' failed. '+error.message+
        (off?' Check the active provider.':' Check '+names[p]+' again before retrying.')
    }finally{
      if(switching===job&&epoch===room.connection){switching=null;render()}
    }
  }
  function render(){
    if(connection!==room.connection)reset()
    const status=app.status(),state=mindState(status)
    if(!status||generation!==status.generation){
      invalidate()
      generation=status?.generation
    }
    expire()
    const result=results[tab],models=result?.models
    const locked=!!switching||!!request||!host()
    previous=status
    current.dataset.active=String(!!state.active)
    text(active,state.title)
    text(spec,state.facts||'');spec.hidden=!state.facts
    text(latency,timing(status?.latency||{}));latency.hidden=!latency.textContent
    text(detail,switching?(switching.off?'Disconnecting both residents…':'Checking '+names[switching.p]+' before switching…'):!status?'Waiting for room status.':label(status.detail)||
      (state.active?'The room reports a selection. Check the provider to verify availability.':
        state.mode==='demo'?'Demo mode is running. Ask needs a connected model; Order remains available.':
        state.mode==='manual'?'Manual mode is active. Ask needs a connected model; Order remains available.':
        state.mode==='disconnected'?'The '+names[status.provider]+' provider is selected but disconnected. '+(label(status.detail)||'Check its connection, then reconnect.'):
        'Only models already running can be selected.'))
    disconnect.disabled=!host()||!!switching?.off||!!status&&!state.active&&state.mode!=='trying'&&state.mode!=='lost'&&!switching&&!request
    text(disconnect,switching?.off?'Disconnecting…':state.mode==='trying'?'Stop trying':state.mode==='lost'?'Use manual mode':'Disconnect')
    relink.hidden=!status?.link
    if(status?.link){relinkBox.disabled=!host()||relinking;if(!relinking)relinkBox.checked=!!status.link.again
      const logs=Array.isArray(status.link.log)?status.link.log.slice(-3).reverse():[]
      relinkLog.replaceChildren(...logs.map(row=>h('div',null,textNode(row))))
      relinkLog.hidden=!logs.length
    }
    text(help,switching?'Wait for the provider change before sending.':orderHelp(status))
    for(const {p,b,summary} of tabs){
      const item=results[p],n=item?.models.length
      b.setAttribute('aria-pressed',String(tab===p));b.disabled=locked
      text(summary,request&&p===tab?'Checking…':!item?'Unchecked':item.failed?'Check failed':item.expired?'Expired':n?n+' loaded':'Unavailable')
    }
    text(check,(request?'Checking ':result?'Refresh ':'Check ')+names[tab]+(request?'…':''))
    check.disabled=locked||!status
    text(info,switching?.off?'Waiting for room confirmation.':switching?'Disconnect to cancel the pending change.':!host()?'Waiting for the host connection.':!status?'Waiting for room status.':request?'Checking loaded models…':
      !result?'Check for running models. Nothing will load or switch.':
      result.expired?'The list expired. Refresh to choose a model.':result.failed?'Check failed. Try again.':
      [result.detail||(!models.length?'No loaded models available.':'Choose a model below.'),'Check took '+result.ms+' ms'].join(' · '))
    if(drawn!==models){
      drawn=models
      rows.replaceChildren(...(models||[]).map((m,i)=>{
        const radio=h('input',{type:'radio',name:'mind-model'})
        radio.onchange=()=>{
          if(!radio.checked||!host()||switching||request||results[tab]?.models!==models)return
          choice=m;notice='';render()
        }
        const title=h('bdi',null,m.label)
        return h('label.mind-option',null,radio,h('span',null,title,
          h('small',null,'#'+(i+1)+' · '+facts(m.vision,m.context,m.slots))))
      }))
    }
    rows.hidden=!models?.length
    for(const [i,row] of Array.from(rows.children).entries()){
      row.firstElementChild.disabled=locked
      row.firstElementChild.checked=choice===models[i]
    }
    text(selected,choice?'Selected · '+names[tab]+' #'+(models.indexOf(choice)+1)+' · '+choice.label:'')
    selected.hidden=!choice
    text(warning,tab==='vast'?'Vast receives eligible turns and images from both residents, including private context.':
      'Both residents will use the selected model on this PC.')
    // A label cannot establish identity when the same provider has duplicates.
    const same=state.active===tab&&choice&&[status.label,status.model].includes(choice.label)&&
      models.filter(m=>m.label===choice.label).length===1
    text(apply,switching?(switching.off?'Disconnecting…':'Changing provider…'):(same?'Reconnect to ':state.active?'Switch to ':'Connect to ')+names[tab])
    apply.disabled=locked||!choice||!status
    text(feedback,notice)
  }
  c.onOpen(()=>{opened=true;render()})
  c.onClose(()=>{opened=false;stopCheck()})
  c.bind(()=>{if(previous!==app.status()||connection!==room.connection||expire())render()})
  return [h('h2',null,msg('Mind')),current,picker,quick]
}

function textNode(row){const line=h('span');text(line,(label(row?.at)?row.at+' ':'')+label(row?.text));return line}
