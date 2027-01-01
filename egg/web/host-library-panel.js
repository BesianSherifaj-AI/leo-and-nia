import {h,button,group,note} from './ui.js'
import {msg} from './lang.js'

export function modelLibraryPanel(c,room){
  const models=h('ul.rows'),status=note(),placed=c.list(()=>{
    return (room.s.things||[]).filter(t=>t.made).map(t=>h('li',null,h('div',null,t.name),
      button(msg('Remove'),()=>room.send('thing','drop',t.id))))
  },()=>JSON.stringify((room.s.things||[]).filter(t=>t.made).map(t=>[t.id,t.name])))
  let loading=false,loaded=false
  async function load(){
    if(loading||loaded)return
    loading=true
    status.textContent='Loading models…'
    try{
      const r=await room.api('computer',{op:'libraryList'})
      if(!r?.ok)throw Error(r?.why||'The library is unavailable.')
      models.replaceChildren(...r.models.map(m=>h('li',null,h('div',null,m.name,h('small',null,m.triangles.toLocaleString('en')+' triangles')),
        button(msg('Place'),()=>room.send('libraryPlace',m.id)))))
      status.textContent='Place near you, or near a present resident when you are outside the world.'
      loaded=true
    }catch(e){status.replaceChildren(e.message,' ',button(msg('Retry'),load))}
    finally{loading=false}
  }
  c.onOpen(load)
  return group(msg('Model library'),status,models,placed)
}
