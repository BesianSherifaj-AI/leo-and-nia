// Site units are half metres. Sample inside each intersected cell, including thin
// panels whose centre plane lies between two grid centres. Never fill a rotated AABB.
import {B,TOP,kinds,isSolid,cell} from './grid.js'
import {frameOf,inside} from './forms.js'

export function raster(forms,m,visit){
  for(const f of forms||[]){
    const {lo,hi,R}=frameOf(f)
    const from=(i,o)=>Math.max(o,Math.floor(lo[i]/B+1e-6))
    const to=(i,o)=>Math.min(o,Math.ceil(hi[i]/B-1e-6))
    const x0=from(0,m.x),x1=to(0,m.x+m.w),z0=from(2,m.z),z1=to(2,m.z+m.d)
    if(x1<=x0||z1<=z0)continue
    const y0=from(1,0),y1=to(1,TOP)
    const mid=(i,v)=>(Math.max(lo[i],v*B)+Math.min(hi[i],(v+1)*B))/2
    const name=f.finish||f.mat||f.shape
    for(let z=z0;z<z1;z++)for(let x=x0;x<x1;x++){
      const a=mid(0,x),c=mid(2,z)
      // Separating axes for vertical boxes catch slivers crossing a cell away
      // from its centre, without padding the empty corners of a diagonal wall.
      const dx=(x+.5)*B-f.x,dz=(z+.5)*B-f.z
      const crosses=f.shape==='box'&&!f.tilt&&!f.roll&&
        Math.abs(dx*R[0]+dz*R[6])<(f.w+B*(Math.abs(R[0])+Math.abs(R[6])))/2-1e-7&&
        Math.abs(dx*R[2]+dz*R[8])<(f.d+B*(Math.abs(R[2])+Math.abs(R[8])))/2-1e-7
      for(let y=y0;y<y1;y++){
        if(crosses||inside(f,a,mid(1,y),c)||inside(f,a,Math.max(lo[1],y*B)+.00001,c))
          visit(x-m.x,y,z-m.z,name,f)
      }
    }
  }
}
const wall=1,glass=2,door=4,shut=16
const pane=k=>kinds[k]?.clear||k==='window'||k==='pane'||k==='glass'
const flags=k=>pane(k)?glass|wall:k==='door'||kinds[k]?.form==='gate'?door:0
const count=(n,word)=>n+' '+word+(n===1?'':'s')
function groups(set,stride,layer=0){
  let total=0
  for(const i of set){
    total++
    const stack=[i];set.delete(i)
    while(stack.length){
      const j=stack.pop()
      for(const k of [j-1,j+1,j-stride,j+stride,j-layer,j+layer])if(set.delete(k))stack.push(k)
    }
  }
  return total
}
// The ways into a building in metres, with the direction that leads inside.
export function doorways(s,m){
  const blocks=[],ways=[]
  for(const [key,c] of Object.entries(s.grid.cells)){
    const [x,y,z]=key.split(',').map(Number)
    if(x>=m.x&&x<m.x+m.w&&z>=m.z&&z<m.z+m.d)blocks.push([x-m.x,y,z-m.z,c])
  }
  survey(s,m,blocks,ways)
  return ways.map(({side,closed,cells})=>{
    const mid=k=>cells.reduce((sum,c)=>sum+c[k],0)/cells.length+.5
    return {side,closed,x:(m.x+mid(0))*B,z:(m.z+mid(1))*B,yaw:{north:Math.PI,south:0,west:Math.PI/2,east:-Math.PI/2}[side]}
  })
}
// Where the nearest way in lies, as seen by somebody who stands at a wall.
export function wayIn(s,p){
  const m=s.grid.makes.find(m=>p.x>m.x*B-1.5&&p.x<(m.x+m.w)*B+1.5&&p.z>m.z*B-1.5&&p.z<(m.z+m.d)*B+1.5)
  if(!m)return ''
  const far=q=>Math.hypot(q.x-p.x,q.z-p.z),way=doorways(s,m).sort((a,b)=>far(a)-far(b))[0]
  if(!way)return ''
  const dx=way.x-p.x,dz=way.z-p.z,ahead=dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw),right=dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw)
  return ' The way in on the '+way.side+' side is '+Math.abs(ahead).toFixed(1)+' m '+(ahead<0?'behind':'ahead of')+' you and '+Math.abs(right).toFixed(1)+' m to the '+(right<0?'left':'right')+'.'
}
export function survey(s,m,blocks,ways){
  if(!blocks.length&&!s.forms?.length)return ''
  const stride=m.w+2,n=stride*(m.d+2),idx=(x,z)=>x+1+(z+1)*stride
  const vox=new Uint8Array(n*TOP),open=new Set(),windows=new Set(),sides=[],low=new Map()
  const high=new Uint8Array(n),walls=new Uint8Array(n),rays=new Uint8Array(n)
  const mark=(x,y,z,f)=>{
    const i=idx(x,z)
    vox[i+y*n]|=f
    if(f&wall)high[i]=Math.max(high[i],y)
    if(f&glass)windows.add(i+y*n)
  }
  // A closed door is still a way in, it only has to be opened.
  for(const [x,y,z,c] of blocks){const f=flags(c[0]);mark(x,y,z,f|(isSolid(c)?f&door?shut:wall:0))}
  raster(s.forms,m,(x,y,z,k)=>mark(x,y,z,wall|flags(k)))
  // Count connected overhead surfaces. A separate beam well above an open
  // roof cannot close a hole in that roof.
  const roof=new Uint8Array(n),stack=[]
  for(let i=0;i<n;i++)if(vox[3*n+i]&wall)stack.push(3*n+i)
  while(stack.length){
    const j=stack.pop()
    if(!(vox[j]&wall)||vox[j]&8)continue
    vox[j]|=8
    const i=j%n
    if(j>=4*n)roof[i]=Math.max(roof[i],Math.floor(j/n))
    stack.push(j-1,j+1,j-stride,j+stride,j+n)
    if(j>=4*n)stack.push(j-n)
  }
  // Wall shadows bound the room independently of roof overhangs. Three opposing
  // sight lines still enclose a floor when looking through one open doorway.
  for(let i=0;i<n;i++)walls[i]=((vox[i+n]|vox[i+2*n]|vox[i+3*n])&wall)?1:0
  const scan=(p,step,len)=>{
    let left=-1,right=-1
    for(let k=0;k<len;k++)if(walls[p+k*step]){
      if(left<0)left=k
      right=k
    }
    for(let k=0;k<len;k++)rays[p+k*step]+=Number(k>left&&left>=0)+Number(k<right)
  }
  for(let z=0;z<m.d;z++)scan(idx(0,z),1,m.w)
  for(let x=0;x<m.w;x++)scan(idx(x,0),stride,m.d)
  const insideRoom=new Uint8Array(n),floor=new Uint8Array(n),covered=new Uint8Array(n)
  let space=0,under=0
  for(let i=stride;i<n-stride;i++){
    if(walls[i]||rays[i]<3)continue
    // An opening on the wall line has jambs on two sides but no room beyond.
    if(rays[i]===3&&[i-1,i+1,i-stride,i+stride].some(j=>!walls[j]&&rays[j]<3))continue
    const base=floor[i]=vox[i]&wall?1:0
    if(vox[i+(base+3)*n]&wall)continue
    insideRoom[i]=1;space++
    if(roof[i]>=base+4){covered[i]=1;under++}
    else open.add(i)
  }
  for(const [side,step,along,len,rows] of [['north',-stride,1,m.w,m.d],['south',stride,1,m.w,m.d],
    ['west',-1,stride,m.d,m.w],['east',1,stride,m.d,m.w]]){
    for(let r=0;r<rows;r++){
      const start=along===1?idx(0,r):idx(r,0)
      let run=null
      for(let k=0;k<len;k++){
        const i=start+k*along,j=i-step
        if(insideRoom[i]||!insideRoom[j]||insideRoom[i+step]||walls[i+step]||walls[i]){run=null;continue}
        let base=floor[j],h=0,hasDoor=false,closed=false
        if(vox[i]&wall&&base===0){run=null;continue}
        const outside=i+step
        let blocked=false
        for(let y=base;y<base+4;y++)if(vox[outside+y*n]&wall)blocked=true
        if(blocked){run=null;continue}
        for(let y=base;y<TOP&&!(vox[i+y*n]&wall);y++){
          h++;if(vox[i+y*n]&door)hasDoor=true;if(vox[i+y*n]&shut)closed=true
        }
        // Without a lintel it counts when a wall stands on both sides of the gap.
        const jamb=dir=>{for(let q=k+dir,t=0;q>=0&&q<len&&t<16;q+=dir,t++)if(walls[start+q*along])return true;return false}
        // A doorway that would do from the ground, but not from a floor laid inside, is named with what is left.
        if(h>1&&h<4&&jamb(-1)&&jamb(1)){
          const key=[side,r,base,h].join(),q=low.get(key)||{side,h,base,cells:[]}
          q.cells.push([i%stride-1,Math.floor(i/stride)-1]);low.set(key,q)
        }
        if(h<4||high[i]<base+4&&!(jamb(-1)&&jamb(1))){run=null;continue}
        if(!run){run={side,w:0,h,hasDoor,closed,bare:0,cells:[]};sides.push(run)}
        run.cells.push([i%stride-1,Math.floor(i/stride)-1]);run.w++;if(!covered[j])run.bare++;run.h=Math.min(run.h,h);run.hasDoor||=hasDoor;run.closed||=closed
      }
    }
  }
  ways?.push(...sides)
  // Where it is, in the numbers of this ground: x 19..22, z 25.
  const range=cells=>[0,1].map(k=>{const v=cells.map(c=>c[k]),a=Math.min(...v),b=Math.max(...v);return 'xz'[k]+' '+a+(b>a?'..'+b:'')}).join(', ')
  const bare=[...open].map(i=>[i%stride-1,Math.floor(i/stride)-1])
  const leaves=blocks.filter(([,,,c])=>flags(c[0])&door).length
  const holes=groups(open,stride),panes=groups(windows,stride,n)
  return count(sides.length,'opening')+' to walk through'+(sides.length?': '+sides.slice(0,6).map(o=>
    o.w+' wide, '+(o.h>TOP-8?'open above':o.h+' tall')+', '+o.side+' side. '+(o.closed?'Door closed, it opens by hand.':o.hasDoor?'Door open.':'No door block in it.')+' At '+range(o.cells)+'.'+(o.bare===o.w?' No roof behind it.':'')).join(' '):space?
      ', '+count(leaves,'door block')+'.'+(low.size?'':leaves?' A person needs 4 free cells in height.':' The walls are solid all round, no way in or out at floor level.'):'.')+
    [...low.values()].slice(0,3).map(q=>' Too low to walk through: '+q.cells.length+' wide, '+q.side+' side, at '+range(q.cells)+'. '+q.h+' free cells above the floor inside'+(q.base?', which has blocks at y 0':'')+', a person needs 4.').join('')+
    ' Inside '+space+' floor cells, '+under+' covered. Roof '+(space?Math.round(100*under/space)+'%':'unmeasured')+
    ', '+count(holes,'gap')+' ('+(space-under)+' cells)'+(bare.length?' at '+range(bare):'')+'. '+count(panes,'window')+' of glass.'
}

// The hand names the cell and what was wrong there, e.g. "At 3,1,60 Nia is standing there."
const reasons=result=>Object.fromEntries([...String(result?.result||'').matchAll(/At (-?\d+,\d+,-?\d+) (.+?)(?= At -?\d+,\d+,-?\d+ |$)/g)].map(m=>[m[1],m[2].trim()]))
// Resolve earlier failures against the actual site, including changes by another maker.
export function placements(a,s,job,result){
  const pending=a.missing??={}
  for(const op of job?.ops||[]){
    if(op.op==='blocks')for(const [x,y,z,k] of op.list){
      const id=[x,y,z].join(',')
      if((cell(s,x,y,z)?.[0]||'')===(k||''))delete pending[id]
      else pending[id]={x,y,z,k:k||'',why:reasons(result)[id]||pending[id]?.why||''}
    }
    if(op.op==='forms')for(const f of op.list){
      // The hand can report success after placing just one member of a batch.
      // A revised height at the same footprint supersedes an earlier attempt.
      const id=[f.shape,f.x,f.z,f.w,f.d].join(',')
      pending[id]={f,why:String(result?.result||'').slice(0,180)}
    }
  }
  for(const [id,p] of Object.entries(pending)){
    if(!p.f?(cell(s,p.x,p.y,p.z)?.[0]||'')===p.k:
      s.forms?.some(q=>q.shape===p.f.shape&&['x','y','z','w','h','d','turn','tilt','roll'].every(k=>Math.abs((q[k]||0)-(p.f[k]||0))<.001)))delete pending[id]
  }
  return Object.values(pending)
}
export function missingText(m,list,s){
  const told=new Set()
  return 'Not placed: '+list.slice(0,5).map(({f,x,y,z,k,why})=>{
    if(!f){
      const first=why&&!told.has(why);told.add(why)
      return (k||'clear')+' ['+[x-m.x,y,z-m.z]+']'+(first?' ('+why.replace(/\.$/,'')+')':'')
    }
    const where=f.shape+' ['+[f.x/B-m.x,(f.y-f.h/2)/B,f.z/B-m.z].map(v=>+v.toFixed(2))+']'
    return where+' '+(/float/i.test(why)?why+' '+below(f,s):String(why||'').replace(/\.$/,''))
  }).filter((t,i,all)=>all.indexOf(t)===i).join(', ')+(list.length>5?' and '+(list.length-5)+' more.':'.')
}
export function below(f,s){
  const {lo,hi}=frameOf(f)
  let top=0,name='ground'
  for(let x=Math.floor(lo[0]/B);x<Math.ceil(hi[0]/B);x++)for(let z=Math.floor(lo[2]/B);z<Math.ceil(hi[2]/B);z++){
    for(let y=Math.min(TOP,Math.floor(lo[1]/B))-1;y>=0&&(y+1)*B>top;y--){
      const c=cell(s,x,y,z)
      if(c){top=(y+1)*B;name=c[0];break}
    }
  }
  for(const q of s.forms||[]){
    const b=frameOf(q)
    if(b.hi[1]>top&&b.hi[1]<=lo[1]&&b.hi[0]>lo[0]&&b.lo[0]<hi[0]&&b.hi[2]>lo[2]&&b.lo[2]<hi[2]){
      top=b.hi[1];name=q.shape
    }
  }
  return 'Bounds gap '+ +((lo[1]-top)/B).toFixed(2)+' cells above '+name+'.'
}

// The normal turn receipt abbreviates stdout. Keep the last requested drawing
// with the site view for the next reading, outside saves and shared game state.
export const programView=new WeakMap()
export function observer(s,m,design){
  const area=m||{x:0,z:0,w:64,d:64},shapes=new Map()
  const id=(x,y,z)=>x+','+y+','+z
  let added=0,views=0
  const record=(x,y,z,name)=>shapes.set(id(x,y,z),name)
  if(m)raster((s.forms||[]).filter(f=>!design.unforms?.includes(f.id)),m,record)
  function at(x,y,z){
    if(added<design.forms.length){
      raster(design.forms.slice(added),{...area,x:0,z:0},record)
      added=design.forms.length
    }
    const k=id(x,y,z),item=design.cells.get(k)
    const block=item?item[3]:m&&s.grid.cells[id(m.x+x,y,m.z+z)]?.[0]
    return block||shapes.get(k)||null
  }
  function see(args){
    if(++views>8)return 'No more than 8 site views in one run, this one was left out.'
    const max=[area.w-1,TOP-1,area.d-1]
    if(!args.length)args=[0,0,0,...max]
    args=args.map(Number)
    if(args.length!==6||!args.every(Number.isFinite))return 'No view. see() or see(x1,y1,z1,x2,y2,z2), cells up to ['+max+'].'
    // A box that reaches over the edge shows the part inside.
    args=args.map((v,i)=>Math.max(0,Math.min(max[i%3],Math.round(v))))
    const lo=max.map((_,i)=>Math.min(args[i],args[i+3])),hi=max.map((_,i)=>Math.max(args[i],args[i+3]))
    const [x0,y0,z0]=lo,[x1,y1,z1]=hi,w=x1-x0+1,h=y1-y0+1
    const counts=new Map(),sign=new Map(),art=Array.from({length:h},()=>Array(w).fill('.')),near=art.map(()=>Array(w).fill(-1))
    for(let z=z0;z<=z1;z++)for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const name=at(x,y,z)
      if(!name)continue
      if(!sign.has(name))sign.set(name,'#%OX+*=@abcdefghiJKLMNPQRSTUVWYZ'[sign.size]||'?')
      counts.set(name,(counts.get(name)||0)+1);art[y1-y][x-x0]=sign.get(name);near[y1-y][x-x0]=z
    }
    // Blocks far behind both neighbours in a row are seen through an opening.
    let gaps=0,behind=0
    for(let r=0;r<h;r++){
      const line=near[r],left=[],right=[]
      for(let i=0,best=-1;i<w;i++){left[i]=best;best=Math.max(best,line[i])}
      for(let i=w-1,best=-1;i>=0;i--){right[i]=best;best=Math.max(best,line[i])}
      for(let i=0;i<w;i++){
        const depth=Math.min(left[i],right[i])-line[i]
        if(line[i]>=0&&depth>1){art[r][i]=':';gaps++;behind=Math.max(behind,depth)}
      }
    }
    const legend=[...counts].map(([k,v])=>sign.get(k)+' '+k+' '+v).join(', ')||'empty'
    const through=gaps?'. : open in front, the next block stands up to '+behind+' cells behind':''
    let text='South view, x '+x0+'..'+x1+' right, y '+y1+'..'+y0+' down, z '+(z1===z0?z1:z1+' (south, nearest) to '+z0+' (north)')+'. . empty'+through+'. Cells: '+legend
    if(text.length>480)text=text.slice(0,470)+'… (more)'
    const rows=[]
    for(let y=0;y<h;y++){
      const line=art[y].join('')
      if(rows.at(-1)?.line===line)rows.at(-1).last=y1-y
      else rows.push({line,first:y1-y,last:y1-y})
    }
    for(const {first,last,line} of rows){
      const row='\ny'+first+(first===last?'':'..'+last)+' '+line
      if(text.length+row.length>880){text+='\n… lower rows omitted';break}
      text+=row
    }
    return text
  }
  return {at,see}
}
