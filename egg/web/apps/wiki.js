import {paper,pages} from './text.js'
import {picture} from './pictures.js'
export default {id:'wiki',title:'Wiki',icon:'W',draw(g,a,q,ui){
  const {text,colors:c}=ui
  text('Field guide',53,104,52,c.ink,{weight:600})
  ui.list(q.articles||[],35,156,405,61,q.articles.indexOf(q.title))
  const source=q.text||'# Local knowledge\nChoose a place to see its coordinates and description.\n\n> Write articles with [[links]] and ![picture titles].'
  const clean=source.replace(/!\[[^\]]+\]/g,'').replace(/\[\[([^\]]+)\]\]/g,'↗ $1')
  paper(g,{...q,text:clean},ui)
  if(q.picture&&!q.page){
    const item=q.images?.find(it=>(it.title||it.name)===q.picture)
    if(item){
      const y=Math.max(284,185+clean.trim().split('\n').length*54)
      if(y<720)picture(g,item,589,y,1158,808-y,ui,q.invalidate)
    }
    else text('Picture unavailable',574,765,31,'#825440')
  }
},host:{...pages('wiki'),pointer(e,q,send){
  const item=q.articles[Math.floor((e.y-156)/61)]
  if(e.type==='pointerdown'&&e.x<440&&item)send('program','app','read '+item,'wiki')
}}}
