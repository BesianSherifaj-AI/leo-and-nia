// What the host sees while looking through somebody's eyes: the same facts that resident
// knows at this moment. Senses, body, hands, names of things in view, and the last thought.
import {$,h,text,icon} from './ui.js'

const words=v=>(Array.isArray(v)?v:[v]).filter(Boolean).join('. ')
export function createHud(root,scene){
  const clock=h('b'),date=h('span'),who=h('strong'),feel=h('em'),thought=h('p'),goal=h('small'),tags=h('div.tags'),hands=h('ul'),bag=h('small')
  const rows={hear:['sound','Hears'],smell:['smell','Smells'],touch:['hand','Feels'],taste:['taste','Tastes'],body:['person','Body']}
  const senses=h('dl');for(const [k,[pic,label]] of Object.entries(rows)){const dd=h('dd');rows[k]=dd;senses.append(h('dt',{title:label},icon(pic),label),dd)}
  const bars={};const body=h('div.bars',null,[['energy','Energy'],['food','Food'],['warm','Warmth'],['wet','Wet']].map(([k,label])=>{const u=h('u'),b=h('b');bars[k]={u,b};return h('div',null,h('span',null,label,b),h('i',null,u))}))
  root.append(tags,h('div.left',null,h('div.head',null,clock,date),senses),h('div.right',null,h('div.head',null,who,feel),body,hands,bag),h('div.mind',null,thought,goal),h('i.dot'))
  const labels=new Map()
  return {
    update(name,hud,view){
      const on=!!name&&!!hud&&hud.n===name;root.hidden=!on;if(!on)return
      text(clock,hud.clock);text(date,hud.date+', '+hud.air+' °C outside');text(who,name);text(feel,hud.feeling||'')
      for(const k of ['hear','smell','touch','taste','body']){const v=words(hud[k]);text(rows[k],v);rows[k].hidden=rows[k].previousSibling.hidden=!v}
      const level={energy:hud.energy,food:hud.food,warm:(hud.warm+10)/45*100,wet:hud.wet},say={energy:hud.energy+'%',food:hud.food+'%',warm:hud.warm+' °C',wet:hud.wet+'%'}
      for(const [k,{u,b}] of Object.entries(bars)){u.style.width=Math.max(2,Math.min(100,level[k]))+'%';text(b,say[k]);u.className=k==='wet'?(hud.wet>50?'low':''):k==='warm'?(hud.warm<8||hud.warm>32?'low':''):level[k]<25?'low':''}
      const list=hud.held.length?hud.held:['Empty hands'],id=list.join();if(hands.dataset.id!==id){hands.dataset.id=id;hands.replaceChildren(...list.map(t=>h('li',null,t)))}
      const items=Object.entries(hud.bag||{}).filter(([,n])=>n>0);text(bag,items.length?'Bag: '+items.slice(0,6).map(([k,n])=>n+' '+k).join(', '):'')
      text(thought,hud.thought?'“'+hud.thought+'”':'');thought.hidden=!hud.thought;text(goal,hud.goal?'Wants: '+hud.goal:'');goal.hidden=!hud.goal
      // Names stay on what they belong to, also while the head turns between two reports.
      const seen=new Set()
      for(const q of hud.near){
        const live=q.kind==='person'?view.people?.[q.name==='Host'?'You':q.name]:null,p=scene.project(live?.x??q.x,live?(live.y||0)+1.95:q.y,live?.z??q.z),key=q.kind+q.name
        if(!p||p.x<.02||p.x>.98||p.y<.08||p.y>.9)continue
        seen.add(key);let n=labels.get(key);if(!n){n=h('span.'+q.kind,null,h('b',null,q.name),h('small'));labels.set(key,n);tags.append(n)}
        n.style.transform='translate('+(p.x*root.clientWidth).toFixed(1)+'px,'+(p.y*root.clientHeight).toFixed(1)+'px) translate(-50%,-100%)';text(n.lastChild,q.d<10?q.d.toFixed(1)+' m':Math.round(q.d)+' m')
      }
      for(const [k,n] of labels)if(!seen.has(k)){n.remove();labels.delete(k)}
    }
  }
}
