import {leaf,pathFor,store,split} from './deskdrive.js'
import {menu} from './deskshell.js'
import {dateText,clockText} from './clock.js'
import {worldLandmarks} from './places.js'
import {sheet,editCell} from './apps/table.js'
import {queryRows} from './apps/database.js'
import {deskPower} from './deskstate.js'

export const writers=['text','table','wiki','diary','database','slides','notes','maker']
export function documentAction(s,p,app,body,by,literal){
  const tab={...p.tabs[app]},[op,arg]=split(body)
  let text=tab.text||'',message='',save='',extra={}
  if(app==='notes'&&body&&!literal){
    if(body.length>3000)throw Error('Notes hold 3,000 characters.')
    p.notes=[...(p.notes||[]),{by,text:body,at:s.time}].slice(-30)
    text=body;delete tab.path
  }else if(op==='new'){text='';delete tab.path;tab.page=0;tab.filter=''}
  else if(op==='save'){save=arg?pathFor(p,arg):tab.path;if(!save)throw Error('Give a file name.')}
  else if(op==='copy'){p.clip=text;p.clipType=app;message='Copied '+text.length+' characters.'}
  else if(op==='paste'){if(!p.clip)throw Error('Clipboard empty.');text+=p.clip}
  else if(op==='write')text=arg
  else if(op==='append')text+=(text?'\n':'')+arg
  else if(op==='page'){
    if(!/^\d{1,5}$/.test(arg)||app==='table'&&+arg>4)throw Error(app==='table'?'Use page 0–4.':'Give a page number starting at 0.')
    tab.page=+arg
  }
  else if(op==='line'){
    const [n,value]=split(arg),rows=text.split('\n')
    if(!/^\d+$/.test(n)||n<1||n>rows.length+1)throw Error('Choose line 1–'+(rows.length+1)+'.')
    rows.splice(+n-1,1,...(value?[value]:[]));text=rows.join('\n')
  }else if(app==='table'&&op==='focus'&&/^[A-H]([1-9]|[1-4]\d|50)$/i.test(arg)){
    tab.focus=arg.toUpperCase();tab.page=Math.floor((+arg.slice(1)-1)/10)
  }
  else if(app==='table'&&body){text=editCell(text,body);tab.focus=body.replace(/^set /i,'').split(/\s/)[0].toUpperCase()}
  else if(app==='database'&&op==='add')text+=(text?'\n':'')+arg
  else if(app==='database'&&['find','sort'].includes(op))tab[op]=arg
  else if(app==='diary'&&body){
    const stamp=s.sky?dateText(s)+'   '+clockText(s):'World time '+Math.floor(s.time)
    text=('# '+stamp+'\n'+(op==='entry'?arg:body)+'\n\n'+text).trimEnd()
    save=tab.path||pathFor(p,'/Diary')
  }else if(app==='wiki'&&op==='read'){
    const f=p.files.find(f=>f.type==='wiki'&&leaf(f.path).toLowerCase()===arg.toLowerCase())
    const info=Object.entries(worldLandmarks(s)).find(([name])=>name.toLowerCase()===arg.toLowerCase())
    if(f){tab.path=f.path;text=f.text}
    else if(info){delete tab.path;text='# '+info[0]+'\n'+info[1].about+'\n> East '+info[1].x+' m   ·   South '+info[1].z+' m'}
    else throw Error('No article named '+arg+'.')
    tab.page=0
  }else if(app==='slides'&&['present','next','back','stop','show'].includes(op)){
    const last=text.split(/\n---\n/).length-1
    const n=op==='show'?Number(arg)-1:(tab.page||0)+(op==='next'?1:op==='back'?-1:0)
    if(!Number.isInteger(n)||n<0||n>last)throw Error('Choose a slide from 1 to '+(last+1)+'.')
    tab.page=n
    if(op==='present'&&!text.trim())throw Error('Write a slide first.')
    if(op==='stop'||op==='present')tab.live=op==='present'
  }else if(app==='notes'&&op==='show'){
    const note=allNotes(s,p)[Number(arg)]
    if(!note)throw Error('Note missing.')
    text=note.text||String(note)
  }else if(body)throw Error('Use write, append, line, new, save, copy or paste.')
  if(text.length>32000)throw Error('A document holds 32,000 characters.')
  if(app==='table')extra=sheet(text)
  if(app==='database')extra=queryRows(text,tab)
  if(save){
    const f=store(p,save,app,text,s.time,tab.path===save)
    tab.path=f.path;message='Saved '+leaf(f.path)+' · v'+f.version+'.'
  }
  if(app==='wiki'){
    extra.links=[...text.matchAll(/\[\[([^\]\n]{1,56})\]\]/g)].slice(0,7).map(m=>m[1])
    extra.articles=[...new Set([...extra.links,...p.files.filter(f=>f.type==='wiki').map(f=>leaf(f.path)),...Object.keys(worldLandmarks(s))])].slice(0,11)
    extra.picture=/!\[([^\]]+)\]/.exec(text)?.[1]
  }
  if(app==='slides'){
    const pages=text.split(/\n---\n/)
    tab.page=Math.min(pages.length-1,tab.page||0)
    const pc=deskPower(s,true)
    if(op==='stop')delete pc.slide
    if(tab.live&&body)pc.slide={by,at:s.time,page:tab.page,total:pages.length,text:pages[tab.page].slice(0,1700)}
    extra.pages=pages.map(t=>t.split('\n')[0].slice(0,45))
  }
  if(app==='notes')extra.notes=allNotes(s,p)
  if(app==='table'&&tab.focus&&op==='focus')message=tab.focus+' · '+(extra.grid[+tab.focus.slice(1)-1]?.['ABCDEFGH'.indexOf(tab.focus[0])]??'Empty')
  const changed=text!==tab.text
  if(changed&&app!=='slides')tab.page=app==='table'&&tab.focus?Math.floor((+tab.focus.slice(1)-1)/10):0
  tab.text=text;p.tabs[app]=tab
  const title=tab.path?leaf(tab.path):menu[app]
  const doc={...tab,...extra,by,title,summary:extra.summary||(app==='wiki'?text.replace(/!\[[^\]]+\]/g,'').replace(/\[\[|\]\]/g,''):text).slice(0,900)}
  if(!message&&body)message=doc.summary?.slice(0,200)||'Updated '+title+'.'
  return {doc,title,message}
}
function allNotes(s,p){return [...(s.notes2||[]),...(s.deskNotes||[]),...(p.notes||[])].reverse().slice(0,30)}
