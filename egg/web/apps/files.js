import {paintPiece} from '../ink.js'
const previews=new WeakMap()
export function thumbnail(g,item,x,y,w,h,ui){
  if(item.lines&&Array.isArray(item.lines)){
    let canvas=previews.get(item.lines)
    if(!canvas){
      canvas=document.createElement('canvas');canvas.width=360;canvas.height=210
      paintPiece(canvas,item.lines);previews.set(item.lines,canvas)
    }
    g.drawImage(canvas,x,y,w,h)
  }else if(item.preview){
    item.preview.split('\n').slice(0,4).forEach((l,i)=>ui.code(l,x+18,y+31+i*27,21,w-36))
  }else if(item.parts?.length){
    const pts=item.parts.slice(0,64).filter(p=>p.at&&p.size)
    const scale=Math.min(w,h)*.33/Math.max(.01,...pts.flatMap(p=>p.at.map((a,i)=>Math.abs(a)+p.size[i]/2)))
    for(const p of pts){
      const [a,b,c]=p.at,[u,v]=p.size
      ui.panel(x+w/2+(a-c*.4-u/2)*scale,y+h/2-(b-c*.2+v/2)*scale,scale*u,scale*v,ui.colors.blue,3,ui.colors.line)
    }
  }else ui.text(item.kind||'Document',x+20,y+h*.65,33,ui.colors.accent)
}
export default {
  id:'files',title:'Files',icon:'▤',
  draw(g,{w},q,ui){
    const items=q.items||[]
    ui.text('Library',52,87,54,ui.colors.ink,{weight:600})
    ui.text(items.length+' items',w-54,83,30,ui.colors.muted,{align:'right'})
    items.slice(q.offset||0,(q.offset||0)+12).forEach((f,i)=>{
      const x=52+i%4*460,y=125+Math.floor(i/4)*264
      ui.panel(x,y,432,243);ui.panel(x+14,y+14,404,122,'#0d1825',9)
      ui.view3d(x+14,y+14,404,122,ctx=>thumbnail(ctx,f,0,0,404,122,ui))
      ui.text(f.name||f.title,x+22,y+181,33,ui.colors.ink,{max:386})
      ui.text((f.by||'')+(f.version?'   ·   v'+f.version:'')+'   /   '+(f.kind||'Python'),x+22,y+221,25,ui.colors.muted,{max:386})
    })
    if(!items.length)ui.text('No saved work yet.',54,204,36,ui.colors.muted)
  },
  host:{
    pointer(e,q,send){
      const f=q.items[(q.offset||0)+Math.floor((e.x-52)/460)+4*Math.floor((e.y-125)/264)]
      if(e.type==='pointerdown'&&e.x>=52&&e.y>=125&&f?.version)send('program','open','',f.name)
    },
    wheel(e,q,send){send('program','page',Math.max(0,Math.min(12*Math.floor((q.items.length-1)/12),(q.offset||0)+12*Math.sign(e.deltaY))))}
  }
}
