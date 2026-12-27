import {find,pathFor,listing,split} from '../deskdrive.js'
import {clockText} from '../clock.js'
import {signals} from '../deskdevices.js'
export function terminal(s,p,by,input){
  const [cmd,arg]=split(input)
  let out=''
  switch(cmd){
    case '':break
    case 'clear':p.log=[];break
    case 'ls':out=listing(p).map(f=>f.kind+'  '+f.name).join('\n')||'Empty folder.';break
    case 'pwd':out='/'+p.folder;break
    case 'whoami':out=by;break
    case 'time':out=s.sky?clockText(s):String(s.time);break
    case 'echo':out=arg;break
    case 'files':out=Object.keys(s.files||{}).join('  ')||'No programs.';break
    case 'radio':out=signals(s).map(([k,v])=>k+' = '+v).join('\n')||'No channels.';break
    case 'machines':out=(s.things||[]).map(t=>t.id+'   '+t.name).join('\n')||'No machines.';break
    case 'cat':{
      const f=find(p,pathFor(p,arg))
      if(!f||f.type==='folder')throw Error('Choose a document.')
      out=f.text;break
    }
    case 'help':out='ls   pwd   cat   time   whoami   echo   files   radio   machines   clear\nopen app   run program   /cd folder   /mkdir folder';break
    default:throw Error('Unknown Egg command. Type help.')
  }
  if(cmd&&cmd!=='clear')p.log=[...(p.log||[]),'› '+input.slice(0,260),...out.slice(0,1800).split('\n')].slice(-32)
  return {lines:p.log||[],by,folder:p.folder,summary:out||p.log?.slice(-6).join('\n')||''}
}
export default {id:'terminal',title:'Terminal',icon:'>_',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  panel(0,0,a.w,a.h,'#101b1a',0)
  text(q.by+'    /    '+(q.folder||'Home'),63,88,39,c.accent,{mono:true})
  panel(64,132,1780,2,c.line,0)
  const lines=q.lines.slice(-13)
  lines.forEach((line,i)=>text(line,67,205+i*50,38,line.startsWith('›')?c.warm:c.ink,{mono:true,max:1776}))
  text('›  '+(lines.length?'▏':'help   for available commands'),67,205+lines.length*50,34,c.accent,{mono:true})
},host:{}}
