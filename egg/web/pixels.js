// Display lists cross the worker boundary. Never interpret text as markup or a URL.
const numeric=v=>{
  if(!Number.isFinite(v)||Math.abs(v)>65536)throw Error('Use a finite coordinate between -65536 and 65536.')
  return Math.round(v*100)/100
}
function positive(n,max,what){
  if(!(numeric(n)>0&&n<=max))throw Error(what+' must be above 0 and at most '+max+'.')
  return n
}
function color(c='#e5f5ff'){
  if(Array.isArray(c)&&c.length===3&&c.every(x=>Number.isInteger(x)&&x>=0&&x<=255))return 'rgb('+c.join(',')+')'
  if(typeof c==='string'&&/^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]{1,20})$/i.test(c))return c
  throw Error('Use a colour like "#65dcb4" or [101,220,180].')
}
function image([rows,palette={}]) {
  if(typeof rows==='string')rows=rows.split('\n')
  if(!Array.isArray(rows)||rows.length>64||!rows.length||rows.some(r=>typeof r!=='string'||r.length>64))throw Error('An image needs 1 to 64 rows of at most 64 letters.')
  const colors={}
  for(const l of new Set(rows.join('')))if(Object.hasOwn(palette,l))colors[l]=color(palette[l])
  else if(!'. '.includes(l))colors[l]='#ffffff'
  return {rows,colors}
}
export function displayAPI(frame) {
  let bytes=0
  const emit=(...a)=>{
    if(frame.ops.length>=512||(bytes+=JSON.stringify(a).length)>24576)throw Error('Picture full. Use screen.clear() each frame, up to 512 commands and 24 KB.')
    frame.ops.push(a)
  }
  const clear=([c='#101821'])=>{frame.bg=color(c);frame.ops=[];bytes=0}
  return {
    size:([w,h])=>{
      if(!Number.isInteger(w)||!Number.isInteger(h))throw Error('screen.size(width,height) needs two whole numbers.')
      frame.w=positive(w,1920,'Width');frame.h=positive(h,1080,'Height');clear([])
    },clear,image,
    pixel:([x,y,c])=>emit('p',numeric(x),numeric(y),color(c)),
    line:([x,y,u,v,c,d],kw)=>emit('l',...[x,y,u,v].map(numeric),color(c),positive(d??kw.width??1,64,'Line width')),
    rect:([x,y,w,h,c,f],kw)=>emit('r',...[x,y,w,h].map(numeric),color(c),!!(f??kw.fill??true)),
    circle:([x,y,r,c,f],kw)=>emit('o',numeric(x),numeric(y),positive(r,4096,'Radius'),color(c),!!(f??kw.fill??true)),
    text:([x,y,t,c,z],kw)=>{
      if(typeof x==='string'&&typeof t==='number')[x,y,t]=[y,t,x]
      if(String(t).length>256)throw Error('Use up to 256 characters per text command.')
      emit('t',numeric(x),numeric(y),String(t),color(c),positive(z??kw.size??16,256,'Font size'))
    },
    sprite:([a,b,c,d],kw)=>{
      const [x,y,p]=typeof a==='number'?[a,b,c]:[b,c,a]
      const img=image([p?.rows??p,p?.colors])
      emit('s',numeric(x),numeric(y),img,positive(d??kw.scale??1,128,'Scale'))
    }
  }
}
export function viewport(q,w,h){
  const k=Math.min(w/q.w,h/q.h)
  return {x:(w-q.w*k)/2,y:(h-q.h*k)/2,k}
}
export function drawPixels(g,q,w,h){
  if(!q?.w||!q.h)return
  const {x,y,k}=viewport(q,w,h)
  g.save();g.translate(x,y);g.scale(k,k);g.beginPath();g.rect(0,0,q.w,q.h);g.clip()
  g.fillStyle=q.bg;g.fillRect(0,0,q.w,q.h);g.textBaseline='top';g.textAlign='left'
  for(const [kind,x,y,a,b,c,d] of q.ops){
    g.lineWidth=1
    switch(kind){
      case 'p':g.fillStyle=a;g.fillRect(x,y,1,1);break
      case 'l':g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.lineWidth=d;g.strokeStyle=c;g.stroke();break
      case 'r':g.fillStyle=g.strokeStyle=c;d?g.fillRect(x,y,a,b):g.strokeRect(x,y,a,b);break
      case 'o':g.beginPath();g.arc(x,y,a,0,2*Math.PI);g.fillStyle=g.strokeStyle=b;c?g.fill():g.stroke();break
      case 't':g.font=c+'px Consolas, monospace';g.fillStyle=b;g.fillText(a,x,y);break
      case 's':a.rows.forEach((row,j)=>{
        for(let i=0;i<row.length;i++)if(a.colors[row[i]]){
          g.fillStyle=a.colors[row[i]];g.fillRect(x+i*b,y+j*b,b,b)
        }
      });break
    }
  }
  g.restore()
}
