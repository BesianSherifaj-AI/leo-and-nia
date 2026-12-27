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
function folder(g,x,y,ui){
  const gloss=g.createLinearGradient(x,y,x+120,y+116)
  gloss.addColorStop(0,'#f8c162');gloss.addColorStop(.47,'#e6a63f');gloss.addColorStop(1,'#ce882c')
  ui.panel(x+1,y+30,149,92,'#020c0870',12)
  g.beginPath();g.moveTo(x,y+103);g.lineTo(x,y+13)
  g.quadraticCurveTo(x,y,x+13,y);g.lineTo(x+47,y)
  g.bezierCurveTo(x+58,y,x+61,y+17,x+73,y+17)
  g.lineTo(x+138,y+17);g.quadraticCurveTo(x+151,y+17,x+151,y+30)
  g.lineTo(x+151,y+103);g.closePath();g.fillStyle='#d68d2a';g.fill()
  g.lineWidth=1.3;g.strokeStyle='#f7bc59';g.stroke()
  ui.panel(x+1,y+18,149,94,'#ffd689',12)
  ui.panel(x,y+22,151,95,gloss,12,'#efb75a')
}
const divider=n=>Math.max(498,42+Math.min(8,n+2)*70)
const gap=n=>n>8?235:362
const cell=(e,n)=>e.x>=480&&e.x<1880&&e.y>=190&&e.y<915?Math.floor((e.x-480)/350)+4*Math.floor((e.y-(n>8?190:235))/gap(n)):-1
const command=(send,value)=>send('program','app',value,'files')
export default {
  id:'files',title:'Files',icon:'▤',
  draw(g,area,q,ui){
    const {text,panel,colors:c}=ui,items=q.items||[],offset=q.offset||0
    const surface=g.createLinearGradient(420,0,1670,938)
    surface.addColorStop(0,'#19281f');surface.addColorStop(1,'#121f19')
    panel(408,0,1512,938,surface,0)
    panel(0,0,408,938,'#1e3026',0);panel(407,0,1,938,c.line,0)
    const labels=['Home','Recent',...(q.folders||[]).slice(0,6)]
    labels.forEach((v,i)=>{
      const y=28+i*70,on=q.recent?i===1:i===0?!q.folder:i>1&&q.folder===v
      if(on)panel(21,y,366,65,'#94d7b5',10)
      const icon=i===0?'M3 18L20 3l17 15v18H25V24H15v12H3z':i===1?'M20 3a17 17 0 1 1-.1 0M20 10v11l10 5':
        /draw|photo/i.test(v)?'M2 5h36v30H2zM3 29l10-11 9 8 6-6 9 9M29 12a3 3 0 1 1 0 .1':
        /doc/i.test(v)?'M7 2h18l8 8v28H7zM13 16h14M13 23h14M13 30h10':
        /build|plans/i.test(v)?'M2 11L20 2l18 9-18 9zM2 20l18 9 18-9M2 29l18 9 18-9':
        /sound|audio/i.test(v)?'M13 30V9l21-5v22M13 15l21-5M13 30a5 5 0 1 1-.1 0M34 26a5 5 0 1 1-.1 0':
        /archive/i.test(v)?'M2 4h36v9H2zM5 13v23h30V13M15 22h10':'M2 7h14l4 5h18v23H2zM2 16h36'
      if(typeof Path2D!=='undefined'){
        g.save();g.translate(49,y+13);g.strokeStyle=on?'#16342a':c.ink;g.lineWidth=3;g.lineJoin='round';g.stroke(new Path2D(icon));g.restore()
      }
      text(v,112,y+46,36,on?'#12281f':c.ink,{max:249,weight:on?620:400})
    })
    {
      const top=divider(q.folders?.length||0)
      panel(45,top,313,2,c.line,0)
      text('Pinned',51,top+61,30,c.muted)
      const pins=q.favorites||[]
      const rows=Math.min(pins.length,3)
      for(let i=0;i<rows;i++){
        const v=pins[i],y=top+128+i*63
        if(i===0)text('☆',48,y,39,c.accent)
        else{
          g.beginPath();g.moveTo(55,y);g.lineTo(55,y-28);g.lineTo(77,y-28)
          g.lineTo(77,y);g.lineTo(66,y-8);g.closePath();g.strokeStyle=c.accent;g.lineWidth=3;g.stroke()
        }
        text(v.split('/').at(-1),109,y,34,c.ink,{max:259,weight:400})
      }
      if(q.folder){
        const y=top+83+rows*63
        text(pins.includes(q.folder)?'−   Unpin folder':'+   Pin this folder',51,y+45,30,c.muted,{max:285,weight:410})
      }
    }
    text(q.recent?'Recent':q.search?'Search  /  '+q.search:q.folder||'Home',484,110,76,'#f2f4ee',{weight:600,max:715})
    text(items.length+(items.length===1?' item':' items')+(items.length>12?'     ·     '+(offset+1)+'–'+Math.min(items.length,offset+12):''),486,161,31,'#b5c1ae',{weight:400})
    if(q.full){panel(1220,47,218,74,c.panel,13);text('Search',1329,96,32,c.accent,{align:'center'})}
    if(items.length>12)text('‹   Previous       Next   ›',1842,106,31,items.length>12?c.accent:c.muted,{align:'right',max:367})
    items.slice(offset,offset+12).forEach((f,i)=>{
      const x=480+i%4*350,y=(items.length>8?190:235)+Math.floor(i/4)*gap(items.length),isDir=f.kind==='folder'
      if(q.list){
        const row=183+i*60
        if(i%2===0)panel(476,row,1370,59,c.panel,6)
        text(f.name||f.title||f.id,502,row+41,34,c.ink,{max:792})
        text(isDir?'Folder':f.kind||'Python',1330,row+41,30,c.accent,{max:280})
        text(isDir?f.count+' inside':'v'+(f.version||1),1816,row+41,29,c.muted,{align:'right'})
        return
      }
      if(isDir){
        g.save();g.translate(x+48,y-4);g.scale(1.23,1.23);folder(g,0,0,ui);g.restore()
      }
      else{
        panel(x+38,y+3,234,125,'#223832',13,c.line)
        ui.view3d(x+40,y+5,230,121,ctx=>thumbnail(ctx,f,0,0,230,121,ui))
      }
      const label=y+(items.length>8?180:199)
      text(String(f.name||f.title||f.id||f.kind).slice(0,22),x+48,label,37,c.ink,{max:295,weight:460})
      text(isDir?f.count+(f.count===1?' item':' items'):(f.kind||'Python')+(f.version?'   ·   v'+f.version:''),x+48,label+45,32,'#b8c5b6',{max:287,weight:400})
    })
    if(!items.length)text(q.search?'No matches.':'Empty folder. Use mkdir or save a document.',488,281,35,c.muted)
  },
  host:{
    pointer(e,q,send){
      const i=q.list&&e.x>=476?Math.floor((e.y-183)/60):cell(e,q.items.length),f=i<0||i>=12?null:q.items[(q.offset||0)+i]
      if(e.type==='pointerdown'){
        const pinY=e.y-divider(q.folders?.length||0)
        if(e.x<408&&pinY>=83){
          const i=Math.floor((pinY-83)/63),n=Math.min(q.favorites?.length||0,3)
          if(i<n)return command(send,'cd /'+q.favorites[i])
          if(i===n&&q.folder)return command(send,'pin folder')
          return
        }
        if(e.x<408&&e.y>=28&&pinY<0){
          const j=Math.floor((e.y-28)/70),v=['cd /','recent',...(q.folders||[]).slice(0,6).map(v=>'cd /'+v)][j]
          if(v)command(send,v)
        }else if(q.items.length>12&&e.x>1460&&e.y<150)this.wheel({deltaY:e.x>1680?1:-1},q,send)
        else q.drag=f
      }
      if(e.type!=='pointerup'||!q.drag)return
      const src=q.drag;delete q.drag
      const dir=e.x<408&&e.y>=28&&e.y<divider(q.folders?.length||0)?['',null,...(q.folders||[]).slice(0,6)][Math.floor((e.y-28)/70)]:f?.kind==='folder'?f.path:null
      if(src.path&&dir!=null&&src!==f)return command(send,'move /'+src.path+' | /'+(dir?dir+'/':'')+src.path.split('/').at(-1))
      if(src!==f)return
      if(f.path)command(send,'open /'+f.path)
      else if(!f.kind)send('program','open','',f.name)
      else send('program','app',f.kind==='Drawing'?'show '+(f.title||f.name):'',({Drawing:'pictures',Machine:'workshop',Building:'map',Music:'music'})[f.kind]||'model')
    },
    wheel(e,q,send){command(send,'page '+Math.max(0,Math.min(12*Math.floor((q.items.length-1)/12),(q.offset||0)+12*Math.sign(e.deltaY))))}
  }
}
