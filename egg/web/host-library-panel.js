import {h,button,group,note,text} from './ui.js'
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
    text(status,msg('Loading…'))
    try{
      const r=await room.api('computer',{op:'libraryList'})
      if(!r?.ok)throw Error(r?.why||'unavailable')
      models.replaceChildren(...r.models.map(m=>h('li',null,h('div',null,m.name,h('small',null,msg('{count} triangles',{count:m.triangles}))),
        button(msg('Place'),()=>room.send('libraryPlace',m.id)))))
      text(status,msg('Place near you, or near a present resident when you are outside the world.'))
      loaded=true
    }catch(e){
      text(status,'')
      status.append(h('span',null,msg(e.message||'unavailable')),' ',button(msg('Reload'),load))
    }
    finally{loading=false}
  }
  c.onOpen(load)
  return group(msg('Model library'),status,models,placed)
}
