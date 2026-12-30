// Geometry is shared by hit testing and painting, including restored windows.
import {menu} from './deskshell.js'
import {t} from './lang.js'
const gold='#f5c16c',mint='#99d9b8',blue='#9ecfee',rose='#ef9b83'
const icons={
  maker:[rose,'M4 8h24l2 16-5 2-6-6h-6l-6 6-5-2zM7 14h7M10.5 10.5v7M21 15h1M25 12h1'],
  files:[mint,'M2 7h9l3 3h16v17H2z M3 12h26'],text:[mint,'M6 3h14l6 6v20H6z M11 14h10M11 19h10M11 24h6'],
  code:['#edcf97','M10 8l-8 8 8 8M22 8l8 8-8 8M19 4l-6 24'],paint:[rose,'M9 20L26 3l3 3-16 18M5 22q10-4 5 5l-8 2z'],
  music:[gold,'M11 24V8l17-4v16M11 13l17-4M11 24a4 4 0 1 1 0-1M28 20a4 4 0 1 1 0-1'],
  pictures:[mint,'M3 5h26v22H3z M3 22l7-7 7 6 5-5 7 7M20 11a2 2 0 1 1 0 .1'],
  table:[mint,'M3 5h26v22H3z M3 12h26M3 20h26M12 5v22'],
  notes:[gold,'M5 3h22v20l-6 6H5z M10 10h12M10 16h12M10 22h6'],
  terminal:[blue,'M3 5h26v22H3z M8 11l5 5-5 5M16 21h7'],map:[mint,'M2 7l9-4 10 4 9-4v22l-9 4-10-4-9 4zM11 3v22M21 7v22'],
  calendar:[rose,'M4 6h24v22H4z M4 13h24 M10 3v6M22 3v6M10 20h4M19 20h3'],
  messages:[blue,'M3 5h26v18H14l-7 6v-6H3zM9 12h14M9 17h8'],workshop:[gold,'M16 2l13 7v14l-13 7-13-7V9z M3 9l13 7 13-7M16 16v14'],
  home:[mint,'M3 3h9v9H3zM20 3h9v9h-9zM3 20h9v9H3zM20 20h9v9h-9z'],
  monitor:[mint,'M2 5h28v18H2zM9 29h14M16 23v6M6 15h5l3-5 4 9 3-4h5'],
  slides:[rose,'M2 4h28v19H2zM16 23v6M10 30l6-5 6 5M12 10l8 4-8 4z'],
  calculator:[gold,'M6 3h20v26H6zM11 9h10M11 16h2M19 16h2M11 22h2M19 22h2']
}
for(const [id,key] of Object.entries({model:'workshop',blocks:'workshop',wiki:'text',diary:'notes',database:'table',camera:'pictures',games:'slides',printer:'text',settings:'monitor',sky:'pictures'}))icons[id]=icons[key]
const paths=new Map()
// A newer or redacted desk may have no usable app ID. Never translate the raw value.
export const appName=id=>typeof id==='string'&&Object.hasOwn(menu,id)?menu[id]:menu.home
export const appLabel=id=>t(appName(id))
export function symbol(g,id,x,y,k=1){
  const [color,path]=typeof id==='string'&&Object.hasOwn(icons,id)?icons[id]:icons.home
  if(typeof Path2D==='undefined'){g.fillStyle=color;g.fillRect(x,y,24*k,24*k);return}
  if(id==='files'){
    g.save();g.translate(x,y);g.scale(k,k)
    g.fillStyle='#589675';g.beginPath();g.roundRect(1,4,13,18,3);g.roundRect(1,8,30,20,3);g.fill()
    g.fillStyle=mint;g.beginPath();g.roundRect(1,11,30,17,3);g.fill();g.restore();return
  }
  if(!paths.has(path))paths.set(path,new Path2D(path))
  g.save();g.translate(x,y);g.scale(k,k);g.lineWidth=id==='code'?3.4:2.8;g.strokeStyle=color;g.lineCap=g.lineJoin='round'
  if(['files','notes','pictures','text','table','calendar','terminal','database'].includes(id)){
    g.fillStyle=color;g.fill(paths.get(path));g.strokeStyle='#123a31';g.lineWidth=1.65
  }
  g.stroke(paths.get(path));g.restore()
}
export function windowMenu(id){
  return 222+Math.min(202,appName(id).length*15)
}
export function bounds(d){
  const full=d.app==='games'||d.app!=='home'&&(d.ui?.max??['code','music','workshop','blocks','paint','wiki','table','terminal','database','map'].includes(d.app))
  const file=d.app==='files',k=file ? .735 : .825,caption=file?76:58
  const [x,y]=d.ui?.position||(file?[254,135]:[168,86])
  return full?{x:0,y:70,k:1,full}:{x,y:y+caption,k,caption,full}
}
export function frameKit(g,ui,invalidate){
  const {text,panel,colors:c}=ui
  let img
  if(typeof Image!=='undefined'){
    img=new Image();img.onload=invalidate;img.src=new URL('./apps/ridges.png',import.meta.url).href
  }
  function background(d,b){
    g.fillStyle='#36564a';g.fillRect(0,0,1920,1080)
    if(img?.naturalWidth)g.drawImage(img,0,0,1920,1080)
    const tint={Forest:'#1e3c3152',Ocean:'#164a72a0',Dusk:'#53283c9a'}[d.ui?.theme]
    if(tint){g.fillStyle=tint;g.fillRect(0,0,1920,1080)}
    if(d.app==='home')return
    const {x,k,caption}=b
    let y=b.y
    g.save();g.shadowColor='#04150dc0';g.shadowBlur=32;g.shadowOffsetY=10
    panel(x-1,y-caption-1,1920*k+2,938*k+caption+2,'#1b2a21',18,'#ffffff44')
    g.restore()
    if(d.app==='files'){
      panel(x+408*k,y-1,1512*k,1,'#ffffff26',0)
      y-=(caption-58)/2
      for(const [i,color] of [rose,gold,mint].entries()){
        g.beginPath();g.arc(x+35+i*34,y-28,10,0,Math.PI*2);g.fillStyle=color;g.fill()
      }
      const path=d.doc?.recent?'Recent':d.doc?.folder||''
      g.save();g.translate(x+354,y-29);g.lineWidth=3;g.strokeStyle=c.muted;g.lineCap=g.lineJoin='round'
      g.beginPath();g.moveTo(10,-10);g.lineTo(0,0);g.lineTo(10,10)
      g.moveTo(50,-1);g.lineTo(60,-11);g.lineTo(70,-1);g.moveTo(60,-10);g.lineTo(60,11);g.stroke();g.restore()
      text(t('Home'),x+473,y-17,27,path?c.muted:c.ink,{weight:path?430:600})
      if(path){
        text('›',x+570,y-18,31,c.muted)
        text(path.split('/').join('   ›   '),x+608,y-17,27,c.ink,{max:460,weight:600})
      }
      const right=x+1920*k
      panel(right-(d.doc?.list?223:283),y-52,54,46,'#345548',10)
      symbol(g,'home',right-271,y-44,.94)
      text('☰',right-209,y-19,28,c.ink)
      g.beginPath();g.arc(right-118,y-34,11,0,Math.PI*2);g.moveTo(right-110,y-26);g.lineTo(right-99,y-15)
      g.lineWidth=3;g.strokeStyle=c.ink;g.stroke()
      text('•••',right-69,y-20,26,c.ink)
      return
    }
    text(appLabel(d.app),x+30,y-18,30,c.ink,{weight:600})
    text(d.title!==appName(d.app)&&d.title!==d.app?d.title:'',x+300,y-19,26,c.muted,{max:900})
    controls(x+1920*k,y-58)
  }
  function controls(right,y){
    for(const [i,t] of ['–','□','×'].entries())text(t,right-148+i*58,y+40,34,i===2?rose:c.ink,{align:'center'})
  }
  function bar(d,b,now,load,notice){
    panel(0,0,1920,b.full?70:60,'#0d1c19',0)
    symbol(g,'home',34,15,.94)
    text(t('Start'),80,40,23,c.muted,{weight:400})
    const active=appLabel(d.app)
    text(active,172,42,28,c.ink,{weight:600,max:202})
    panel(172,b.full?65:56,Math.min(202,active.length*13),4,mint,2)
    const windows=windowMenu(d.app)
    text(t('Windows'),windows,40,24,c.muted,{weight:420})
    text(t('Search'),windows+145,40,24,c.muted,{weight:420})
    if(notice)text(notice,b.full?780:760,42,26,c.accent,{max:475})
    const shift=b.full?0:203
    text(d.by||t('Guest'),1372+shift,41,24,c.muted,{align:'right',max:130})
    if(load===t('Idle')&&d.ui?.watts){
      g.save();g.translate(1398+shift,17);g.beginPath()
      for(const pt of [[13,0],[0,15],[9,15],[4,29],[21,10],[12,10]])g.lineTo(...pt)
      g.fillStyle=c.accent;g.fill();g.restore()
      text(d.ui.watts+' W',1428+shift,41,23,c.muted)
    }else text(load,1408+shift,42,24,c.muted,{max:118})
    text(now,1675+shift*.67,41,26,c.ink,{weight:450,align:'right'})
    if(b.full)controls(1920,0)
    else{
      g.save();g.translate(1868,30);g.lineWidth=3;g.strokeStyle=c.ink;g.beginPath()
      for(const [y,a] of [[-9,-5],[0,6],[9,-3]]){
        g.moveTo(-13,y);g.lineTo(a-3,y);g.moveTo(a+3,y);g.lineTo(13,y)
        g.moveTo(a+3,y);g.arc(a,y,3,0,Math.PI*2)
      }
      g.stroke();g.restore()
    }
  }
  function dock(d,b){
    const ids=[...new Set([...(d.ui?.pins||[]),'files','text','code','pictures','music','notes'])].slice(0,6)
    if(!ids.includes(d.app)&&d.app!=='home')ids.push(d.app)
    const size=b.full?242:139,x=960-ids.length*size/2,y=b.full?1008:944
    if(b.full)panel(0,y,1920,72,'#0d1c19',0)
    else{
      const shade=g.createLinearGradient(x,y,x+ids.length*size,y+95)
      shade.addColorStop(0,'#21352bf2');shade.addColorStop(1,'#0e211bec')
      g.save();g.shadowColor='#03130eda';g.shadowBlur=22;g.shadowOffsetY=7
      panel(x-12,y,ids.length*size+24,116,shade,24,'#ffffff20')
      g.restore()
    }
    ids.forEach((id,i)=>{
      const a=x+i*size,on=d.app===id
      if(on&&b.full)panel(a+4,y+6,size-8,58,'#28493f',14)
      symbol(g,id,a+(b.full?16:46),y+(b.full?15:13),b.full?1.34:1.46)
      text(appLabel(id),a+(b.full?146:69),y+(b.full?47:89),b.full?33:24,on?c.accent:c.ink,{align:'center',max:b.full?158:132,weight:on?560:410})
      if(on)panel(a+size/2-30,y+(b.full?65:104),60,5,mint,2)
      else if(d.windows?.includes(id))panel(a+size/2-4,y+(b.full?62:102),8,8,c.muted,4)
    })
    return {ids,x,y,size}
  }
  function launcher(list,query,windows){
    panel(269,91,1382,831,'#112420',25,'#ffffff42')
    text(t(windows?'Open windows':'Applications'),323,169,48,c.ink,{weight:600})
    panel(846,119,754,66,'#263b36',15);text(query||t('Type to search apps and files'),874,164,29,query?c.ink:c.muted,{max:700})
    list.slice(0,30).forEach((a,i)=>{
      const x=313+i%5*261,y=224+Math.floor(i/5)*110
      symbol(g,a.id,x+9,y+22,1.17);text(a.action?a.title:t(a.title||appName(a.id)),x+66,y+53,28,c.ink,{max:176})
    })
    if(!list.length)text(t('Enter to find files containing “{query}”',{query}),330,292,32,mint,{max:1120})
  }
  return {background,bar,dock,launcher}
}
