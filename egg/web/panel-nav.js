// Pure navigation data and command matching for the host surface.
// Keeping this separate makes the navigation contract testable without a DOM.
// Groups are listed in the order the rail draws them. Settings is last, at the bottom of the rail.
const groups=[
  ['residents','Residents',['chat','person']],
  ['world','World',['stage','world','animals']],
  ['studio','Studio',['recorder','build','things','boards']],
  ['computers','Computers',['computers','code']],
  ['stream','Stream',['stream']],
  ['more','All tools',['more']],
  ['settings','Settings',['mind','settings','graphics']]
]

const normal=v=>String(v??'').toLowerCase().trim()

export const navigationGroups=groups.map(([id,label])=>({id,label}))

export function rememberPanel(prefs,id,save=()=>{}){
  if(prefs.panel===id)return false
  prefs.panel=id;save();return true
}

export function navigationMap(railIds,catalogIds=[]){
  const rail=[...new Set(railIds)],ids=[...new Set([...rail,...catalogIds])]
  const direct=new Set(rail),available=new Set(ids),known=new Set(groups.flatMap(([,,panels])=>panels)),map=[]
  // A panel that no group names belongs to “All tools”.
  for(const [group,groupLabel,panels] of groups)
    for(const id of group==='more'?[...panels,...ids.filter(id=>!known.has(id))]:panels)if(available.has(id))
      map.push({id,group,groupLabel,entry:direct.has(id)?'rail':'catalog',clicks:direct.has(id)?1:2,shortcut:undefined})
  // Alt+1 to Alt+9 belong to the first nine buttons, counted from the top of the rail.
  map.filter(item=>item.entry==='rail').slice(0,9).forEach((item,i)=>{item.shortcut=`Alt+${i+1}`})
  return map
}

// Up, Down, Home and End move through one flat list of buttons and wrap at the ends.
export function arrowTarget(count,index,key){
  if(!count)return -1
  if(key==='Home')return 0
  if(key==='End')return count-1
  if(index<0)return key==='ArrowUp'?count-1:0
  return (index+(key==='ArrowUp'?-1:1)+count)%count
}

export function filterCommands(items,query){
  const terms=normal(query).split(/\s+/).filter(Boolean)
  if(!terms.length)return [...items]
  return items.filter(item=>terms.every(term=>normal(item.index??[item.name,item.kind,item.tags].join(' ')).includes(term)))
    .sort((a,b)=>Number(normal(b.name).startsWith(terms[0]))-Number(normal(a.name).startsWith(terms[0])))
}

export function commandTarget(items,query){
  const wanted=normal(query)
  if(!wanted)return null
  return items.find(item=>normal(item.id??item.target)===wanted||normal(item.name)===wanted)||filterCommands(items,wanted)[0]||undefined
}
