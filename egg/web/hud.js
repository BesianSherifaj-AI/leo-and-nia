// What the host sees while looking through somebody's eyes: the same facts that resident
// knows at this moment. Senses, body, hands, names of things in view, and the last thought.
import {button,h,plainText as text,icon} from './ui.js'
import {msg} from './lang.js'

const words=v=>(Array.isArray(v)?v:[v]).filter(Boolean).join('. ')
export function createHud(root,scene){
  const clock=h('b'),date=h('span'),who=h('strong'),feel=h('em'),thought=h('p'),goal=h('small'),tags=h('div.tags'),hands=h('ul'),bag=h('small')
  const rows={hear:['sound','Hears'],smell:['smell','Smells'],touch:['hand','Feels'],taste:['taste','Tastes'],body:['person','Body']}
  const senses=h('dl');for(const [k,[pic,label]] of Object.entries(rows)){const dd=h('dd');rows[k]=dd;senses.append(h('dt',{title:msg(label)},icon(pic),msg(label)),dd)}
  const bars={};const body=h('div.bars',null,[['energy','Energy'],['food','Food'],['warm','Warmth'],['wet','Wet']].map(([k,label])=>{const u=h('u'),b=h('b');bars[k]={u,b};return h('div',null,h('span',null,msg(label),b),h('i',null,u))}))
  const details=h('div.eye-details',{id:'eye-details',role:'region','aria-label':msg('Details')},
    h('div.left',null,h('div.head',null,clock,date),senses),
    h('div.right',null,h('div.head',null,who,feel),body,hands,bag),
    h('div.mind',null,thought,goal))
  const observer=h('bdi'),time=h('span'),action=h('span',null,'Details')
  let width=0,height=0,resident=null,expanded=false,personX=null,lastHud,lastView
  const toggle=button([icon('eye'),observer,time,action],()=>expand(!expanded),'eye-toggle',
    {'aria-controls':details.id,'aria-expanded':'false'})
  function expand(open){
    if(expanded===open)return
    expanded=open
    // Choose the clear edge once. Tracking a moving head would move the
    // scroll target while the host is reading or using the keyboard.
    details.dataset.side=personX!==null&&personX<.5?'right':'left'
    toggle.setAttribute('aria-expanded',String(open))
    text(action,open?'Hide details':'Details')
    if(open){details.tabIndex=0;details.scrollTop=0}
    else details.removeAttribute('tabindex')
  }
  function dismiss(e){
    if(e.currentTarget===details&&['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)){
      e.stopPropagation() // Let native scrolling take priority over camera and pause shortcuts.
    }
    if(expanded&&e.key==='Escape'){
      e.preventDefault();expand(false);toggle.focus({preventScroll:true})
    }
  }
  toggle.onkeydown=details.onkeydown=dismiss
  root.append(tags,toggle,details,h('i.dot'))
  const resize=new ResizeObserver(([entry])=>{
    width=entry.contentRect.width;height=entry.contentRect.height
    if(width>=880)expand(false)
    if(lastHud)project(lastHud,lastView)
  })
  resize.observe(root)
  // CSSOM rounds percentages and rewrites transform whitespace. Compare
  // the input strings so a stationary label never causes a style mutation.
  const labels=new Map(),styles=new WeakMap()
  function style(node,key,value){
    if(styles.get(node)===value)return
    node.style[key]=value;styles.set(node,value)
  }
  function project(hud,view){
      if(!width||!height)return
      // Names stay on what they belong to, also while the head turns between two reports.
      const seen=new Set()
      personX=null
      let nearest=Infinity
      for(const q of hud.near){
        const live=q.kind==='person'?view.people?.[q.name==='Host'?'You':q.name]:null,p=scene.project(live?.x??q.x,live?(live.y||0)+1.95:q.y,live?.z??q.z),key=q.id??[q.kind,q.name,q.x,q.z].join('/')
        if(!p||p.x<.02||p.x>.98||p.y<.08||p.y>.9)continue
        if(q.kind==='person'&&q.name!==hud.n&&q.d<nearest){nearest=q.d;personX=p.x}
        seen.add(key);let n=labels.get(key);if(!n){n=h('span.'+q.kind,null,h('b',null,q.name),h('small'));labels.set(key,n);tags.append(n)}
        const transform='translate('+(p.x*width).toFixed(1)+'px,'+(p.y*height).toFixed(1)+'px) translate(-50%,-100%)';style(n,'transform',transform);text(n.lastChild,q.d<10?q.d.toFixed(1)+' m':Math.round(q.d)+' m')
      }
      for(const [k,n] of labels)if(!seen.has(k)){n.remove();labels.delete(k)}
  }
  return {
    resume(){resize.observe(root)},
    dispose(){resize.disconnect()},
    update(name,hud,view){
      const on=!!name&&!!hud&&hud.n===name
      if(root.hidden===on)root.hidden=!on
      if(!on){resident=null;lastHud=lastView=null;expand(false);return}
      if(resident!==name){resident=name;expand(false);text(observer,name)}
      text(time,hud.clock)
      text(clock,hud.clock);text(date,hud.date+', '+hud.air+' °C outside');text(who,name);text(feel,hud.feeling||'')
      for(const k of ['hear','smell','touch','taste','body']){const v=words(hud[k]),hidden=!v;text(rows[k],v);if(rows[k].hidden!==hidden)rows[k].hidden=hidden;if(rows[k].previousSibling.hidden!==hidden)rows[k].previousSibling.hidden=hidden}
      const level={energy:hud.energy,food:hud.food,warm:(hud.warm+10)/45*100,wet:hud.wet},say={energy:hud.energy+'%',food:hud.food+'%',warm:hud.warm+' °C',wet:hud.wet+'%'}
      for(const [k,{u,b}] of Object.entries(bars)){const width=Math.max(2,Math.min(100,level[k]))+'%',cls=k==='wet'?(hud.wet>50?'low':''):k==='warm'?(hud.warm<8||hud.warm>32?'low':''):level[k]<25?'low':'';style(u,'width',width);text(b,say[k]);if(u.className!==cls)u.className=cls}
      const list=hud.held.length?hud.held:['Empty hands'],id=list.join();if(hands.dataset.id!==id){hands.dataset.id=id;hands.replaceChildren(...list.map(t=>h('li',null,t)))}
      const items=Object.entries(hud.bag||{}).filter(([,n])=>n>0);text(bag,items.length?'Bag: '+items.slice(0,6).map(([k,n])=>n+' '+k).join(', '):'')
      text(thought,hud.thought?'“'+hud.thought+'”':'');if(thought.hidden===!!hud.thought)thought.hidden=!hud.thought;text(goal,hud.goal?'Wants: '+hud.goal:'');if(goal.hidden===!!hud.goal)goal.hidden=!hud.goal
      lastHud=hud;lastView=view;project(hud,view)
    }
  }
}
