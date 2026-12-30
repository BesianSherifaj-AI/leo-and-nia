import {h,text,controls,group,note} from './ui.js'
import {msg,number} from './lang.js'

// Draws the whole place into the container it is given. It reaches the game only through `api`:
// get(name), set(name,value) and info(). A later window can pass its own.
// Names: step, detail, shadows, effects, surfaces, size, world, auto.
export function graphicsPanel(root,api){
  const refreshers=[],c=controls(refreshers),live=h('p.note'),card=h('p.note'),stepLine=h('p.note'),detailLine=h('p.note')
  let timer,previous=null,previousAt=0,lastAsked,lastDrawn
  const changed=async answer=>{
    // Another window may answer later. This one paints the pressed button first, so show the real state after it.
    const result=await answer
    if(!result.ok){
      if(!result.invalid)api.toast?.(msg('This card cannot draw picture detail ×{count} in this window. It stays at ×{now}.',{count:result.asked,now:result.now??api.get('detail')}))
    }
    refresh()
  }
  const quality=c.segments(
    ['low','medium','high'].map(v=>[v,msg(v[0].toUpperCase()+v.slice(1))]),
    ()=>api.get('step'),v=>changed(api.set('step',v)),msg('Overall quality'))
  const detail=c.segments(
    [1,2,3,4,5].map(v=>[v,'×'+v]),
    ()=>{
      const d=api.info()?.detail
      return d&&d.asked===api.get('detail')&&d.drawn!==undefined?d.drawn:api.get('detail')
    },v=>changed(api.set('detail',v)),msg('Picture detail'))
  // Five buttons in one row of the narrow side panel.
  for(const b of detail.children)b.style.setProperty('padding','4px 7px')
  const pick=(label,key,values,description)=>c.pick(
    label,values.map(([v,t])=>[v,msg(t)]),()=>api.get(key),
    v=>changed(api.set(key,v)),msg(description))
  const rootContent=[
    h('h2',null,msg('Graphics')),
    group(msg('Overall quality'),quality,stepLine),
    group(msg('Picture detail'),detail,detailLine,note(msg('Draws more points and shrinks the picture: cleaner edges, hair and leaves. Every step costs speed.'))),
    group(null,
      pick(msg('Shadows'),'shadows',[
        ['off','Off'],['low','Low'],['medium','Medium'],['high','High']
      ],'Off is fastest. Low has no distant shadows. High is sharpest.'),
      note(msg('Only the sun and the moon cast shadows: in the evening and at night you may see no difference.')),
      pick(msg('Light effects'),'effects',[['low','Low'],['medium','Medium'],['high','High']],'Soft dark corners, glow and reflections.'),
      pick(msg('Surface patterns'),'surfaces',[['low','Low'],['medium','Medium'],['high','High']],'Wood, stone and cloth seen from close by.'),
      pick(msg('Picture size limit'),'size',[['low','Low'],['medium','Medium'],['high','High']],'Only matters for large or finely scaled screens.'),
      pick(msg('Grass and bodies'),'world',[['simple','Simple'],['full','Full detail']],'Changes at the next start of the game.')),
    group(null,c.toggle(
      msg('Lower the picture by itself when it gets slow'),()=>api.get('auto'),
      v=>changed(api.set('auto',v)),
      msg('Off: what you choose stays, even when the game gets slow.'))),
    group(msg('What it costs now'),live,card)
  ]
  card.hidden=true
  root.replaceChildren(...rootContent)
  function refresh(){
    const step=api.get('step')
    const d=api.info()?.detail,asked=api.get('detail')
    refreshers.forEach(f=>f())
    detailLine.hidden=!(d&&d.asked===asked&&d.drawn<d.asked)
    if(!detailLine.hidden)text(detailLine,msg('Picture detail ×{asked} does not fit this window. Drawn at ×{drawn}.',{asked:d.asked,drawn:d.drawn}))
    // Without the automatic lowering medium looks like the start, but is not quite the game as it starts.
    stepLine.hidden=step!=='custom'&&!(step==='medium'&&api.get('auto'))
    if(!stepLine.hidden)text(stepLine,step==='custom'?msg('Custom'):msg('Medium is the game as it starts.'))
  }
  function tick(){
    const info=api.info(),time=performance.now(),count=info.pictures||0
    const detail=info.detail
    if(detail?.asked!==lastAsked||detail?.drawn!==lastDrawn){lastAsked=detail?.asked;lastDrawn=detail?.drawn;refresh()}
    const rate=previous===null?0:Math.max(0,(count-previous)*1000/Math.max(1,time-previousAt))
    previous=count;previousAt=time
    text(live,msg('{rate} pictures per second · {points} million points in each picture',{
      rate:number(Math.round(rate)),points:number(((info.detail?.points||0)/1e6).toFixed(2))
    }))
    if(info.gpuMs?.total!=null){text(card,msg('Card time: {ms} ms',{ms:number(info.gpuMs.total.toFixed(1))}));card.hidden=false}else card.hidden=true
  }
  function open(){clearInterval(timer);previous=null;previousAt=0;tick();timer=setInterval(tick,1000)}
  function close(){clearInterval(timer);timer=null}
  refresh()
  return {open,close,refresh,dispose:close}
}
