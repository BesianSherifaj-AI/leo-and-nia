// Pure navigation data and command matching for the host surface.
// Keeping this separate makes the navigation contract testable without a DOM.
const groups=[
  ['residents','Residents',['chat','person']],
  ['world','World',['stage','world','animals']],
  ['studio','Studio',['recorder','build','things','boards']],
  ['computers','Computers',['computers','code']],
  ['stream','Stream',['stream']],
  ['settings','Settings',['mind','settings','graphics']],
  ['more','All tools',['more']]
]

const normal=v=>String(v??'').toLowerCase().trim()

export const navigationGroups=groups.map(([id,label])=>({id,label}))

export function rememberPanel(prefs,id,save=()=>{}){
  if(prefs.panel===id)return false
  prefs.panel=id;save();return true
}

export function navigationMap(railIds,catalogIds=[]){
  const rail=[...new Set(railIds)],ids=[...new Set([...rail,...catalogIds])]
  const direct=new Set(rail),shortcuts=new Map(rail.slice(0,9).map((id,i)=>[id,`Alt+${i+1}`]))
  const available=new Set(ids),seen=new Set(),map=[]
  for(const [id,label,known] of groups){
    for(const panel of known)if(available.has(panel)){
      seen.add(panel)
      map.push({id:panel,group:id,groupLabel:label,entry:direct.has(panel)?'rail':'catalog',clicks:direct.has(panel)?1:2,shortcut:shortcuts.get(panel)})
    }
  }
  for(const id of ids)if(!seen.has(id))map.push({id,group:'more',groupLabel:'All tools',entry:direct.has(id)?'rail':'catalog',clicks:direct.has(id)?1:2,shortcut:shortcuts.get(id)})
  return map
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
