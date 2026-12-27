// Metres in local X,Z. Heights start at the current level. Transform the finished drawing once.
import {frameOf,inside,shapes} from './forms.js'
const rad=Math.PI/180,round=v=>Math.round(v*1000)/1000||0
const rotate=(x,z,t)=>[x*Math.cos(t*rad)-z*Math.sin(t*rad),z*Math.cos(t*rad)+x*Math.sin(t*rad)]
const fail=text=>{throw Error(text)}
const count=v=>Number.isInteger(v)&&v>0&&v<=240?v:fail('Use 1 to 240 repeats.')
const material=id=>/^[\w-]{1,48}$/.test(id)&&!['constructor','prototype','__proto__'].includes(id)?id:fail('Use a material name.')
const tools='room tower wall hollow floor foundation fill box roof gable flat pyramid dome door window cut stairs column columns arches bridge fence path street hedge lights tree trees furniture hill pond cone tube ball model level repeat circle copy mirror replace'
const skin=id=>['glass','glow','water','grass','wood','stone','brick','metal','cloth','plain'].includes(id)?id:'plain'
export function planBounds(forms){
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v)
  for(const f of forms){
    const b=frameOf(f)
    for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],b.lo[i]);hi[i]=Math.max(hi[i],b.hi[i])}
  }
  return {lo,hi,size:hi.map((v,i)=>round(v-lo[i]))}
}
// Subtract an aligned box in the wall's own axes. The six disjoint leftovers remain editable.
function subtract(f,cut){
  if(f.shape!=='box'||f.tilt||f.roll||Math.abs(Math.sin((f.turn-cut.turn)*2*rad))>.0001)return [f]
  const [x,z]=rotate(cut.x-f.x,cut.z-f.z,-f.turn),swap=Math.abs(Math.sin((f.turn-cut.turn)*rad))>.5
  const ext=swap?[cut.d,cut.h,cut.w]:[cut.w,cut.h,cut.d],mid=[x,cut.y-f.y,z]
  const lo=[-f.w/2,-f.h/2,-f.d/2],hi=lo.map(v=>-v)
  const a=mid.map((v,i)=>Math.max(lo[i],v-ext[i]/2)),b=mid.map((v,i)=>Math.min(hi[i],v+ext[i]/2))
  if(a.some((v,i)=>b[i]-v<.0001))return [f]
  const out=[]
  function side(l,r){
    const [w,h,d]=r.map((v,i)=>v-l[i]);if(Math.min(w,h,d)<.03999)return
    const [dx,dz]=rotate((l[0]+r[0])/2,(l[2]+r[2])/2,f.turn)
    out.push({...f,x:f.x+dx,z:f.z+dz,y:f.y+(l[1]+r[1])/2,w,h,d})
  }
  for(let i=0;i<3;i++){
    side(lo,hi.with(i,a[i]));side(lo.with(i,b[i]),hi)
    lo[i]=a[i];hi[i]=b[i]
  }
  return out
}
export function compilePlan(source,{x=0,z=0,y=0,scale=1,turn=0}={}){
  if(typeof source!=='string'||source.length>16000||!source.trim())fail('Write a plan up to 16000 characters.')
  if(![x,y,z,turn,scale].every(Number.isFinite)||scale<=0||scale>20)fail('Use finite coordinates and a scale above 0 up to 20.')
  let level=0,forms=[],last=[],line=0
  const doors=[],rooms=[],warnings=[],lines=source.split(/[;\n]/)
  if(lines.length>400)fail('Split the plan into sections of at most 400 lines.')
  for(const raw of lines){
    line++
    const words=raw.replace(/#.*/,'').trim().split(/\s+/)
    const op=words.shift().toLowerCase()
    if(!op)continue
    try{
      if(op==='replace'){
        if(words.length!==2)fail('Use replace old new.')
        const [old,id]=words.map(material)
        let found=false
        for(const f of forms)if(f.finish===old){f.finish=id;f.mat=skin(id);found=true}
        if(!found)fail('No '+old+' in the drawing yet.')
        continue
      }
      const ref=op==='model'?words.shift():null
      const finish=words.length&&isNaN(Number(words.at(-1)))?material(words.pop()):null
      const args=words.map(Number)
      if(args.some(v=>!Number.isFinite(v)||Math.abs(v)>500))fail('Use finite numbers between -500 and 500.')
      const need=(n,max=n)=>{if(args.length<n||args.length>max)fail(op+' needs '+n+(max!==n?' to '+max:'')+' numbers.')}
      const [a,b,c,d,e,g,j,k]=args
      if(op==='level'){need(1);level=a;continue}
      const made=[]
      function push(f){
        if(forms.length>=1200)fail('Split the plan into sections of at most 1200 pieces.')
        if(![f.x,f.y,f.z,f.w,f.h,f.d,f.turn].every(Number.isFinite)||Math.min(f.w,f.h,f.d)<=0)fail('Use positive dimensions. '+op+' came out '+round(f.w)+' wide, '+round(f.d)+' deep, '+round(f.h)+' high.')
        forms.push(f);made.push(f)
      }
      function part(X,Z,w,D,h,base=0,id=finish||'oak',angle=0,shape='box',extra={}){
        push({shape,x:X,y:level+base+h/2,z:Z,w,d:D,h,turn:angle,tilt:0,roll:0,finish:id,mat:skin(id),color:id==='glow'?'cream':id==='water'?'teal':'white',role:op,line,...extra})
      }
      const cut=(q,wall=false)=>{
        let changed=false
        forms=forms.flatMap(f=>{
          if(wall&&!['room','tower','wall','fill','hollow','box'].includes(f.role))return [f]
          const pieces=subtract(f,q);if(pieces[0]!==f)changed=true
          return pieces
        })
        if(forms.length>1200)fail('Cut creates more than 1200 pieces.')
        if(!changed)warnings.push('Line '+line+' has no matching box to cut.')
      }
      if(['repeat','circle','copy','mirror'].includes(op)){
        if(!last.length)fail('Draw something to repeat first.')
        const circle=op==='circle',mirror=op==='mirror'
        if(mirror)need(1);else if(op==='copy')need(2,3);else need(3,4)
        const n=['repeat','circle'].includes(op)?count(a):2
        for(let i=1;i<n;i++)for(const f of last){
          const t=circle?360*i/n:0,[u,v]=rotate(f.x-b,f.z-c,t)
          const X=circle?b+u:mirror?2*a-f.x:f.x+i*(op==='copy'?a:b)
          const Z=circle?c+v:mirror?f.z:f.z+i*(op==='copy'?b:c)
          if(mirror&&f.shape==='custom')fail('Mirror the custom mesh in the modeller first.')
          push({...f,x:X,z:Z,y:f.y+i*((op==='copy'?c:d)||0),turn:mirror?-f.turn:f.turn+t,roll:mirror?-f.roll:f.roll,line})
        }
      }else if(['room','tower','hollow'].includes(op)){
        need(5,6)
        const t=g??.16
        if(c<=2*t||d<=2*t||e<=2*t)fail('Make the room larger than twice its wall thickness.')
        for(const sign of [-1,1]){
          part(a,b+sign*(d-t)/2,c,t,e)
          part(a+sign*(c-t)/2,b,t,d-2*t,e)
        }
        if(op==='hollow'){part(a,b,c-2*t,d-2*t,t);part(a,b,c-2*t,d-2*t,t,e-t)}
        else rooms.push({x:a,z:b,w:c,d,h:e,y:level,line})
      }else if(op==='cut'){
        need(5,6);if(Math.min(c,d,e)<=0)fail('Use a positive cut size.')
        cut({x:a,z:b,w:c,d,h:e,y:level+e/2,turn:g||0})
      }else if(['door','window','doors','windows'].includes(op)){
        need(4,8)
        const door=op.startsWith('door'),bottom=e??(door?0:.85),t=g||0,n=count(j??1),step=k??c+.6
        if(Math.min(c,d)<.25||n>1&&step<c+.12)fail('Leave enough space between openings.')
        for(let i=0;i<n;i++){
          const [u,v]=rotate(i*step,0,t),X=a+u,Z=b+v
          cut({x:X,z:Z,y:level+bottom+d/2,w:c+.12,h:d+.06+(door?0:.06),d:.72,turn:t},true)
          const trim=(off,h,w,base,depth=.24,id=finish||'steel')=>{
            const [dx,dz]=rotate(off,0,t);part(X+dx,Z+dz,w,depth,h,base,id,t)
          }
          for(const sign of [-1,1])trim(sign*(c+.06)/2,d,.055,bottom,.2)
          trim(0,.06,c+.12,bottom+d,.21)
          if(!door){trim(0,.06,c+.12,bottom-.06,.29);trim(0,d,c,bottom,.045,'glass')}
          else {
            trim(0,.04,c,bottom,.36,'steel')
            for(const lift of [.17,d-.32])trim(-c/2+.022,.14,.045,bottom+lift,.258,'steel')
            doors.push({x:X,z:Z,w:c,h:d,y:level+bottom,turn:t,line})
          }
        }
      }else if(['wall','fence','path','street','bridge','hedge','lights','columns','arches','trees'].includes(op)){
        need(4,7)
        const L=Math.hypot(c-a,d-b),t=Math.atan2(d-b,c-a)/rad
        if(L<.05)fail('Choose different endpoints.')
        const along=(u,off,w,depth,h,base,id,shape,extra)=>{
          const [dx,dz]=rotate(u,off,t);part(a+dx,b+dz,w,depth,h,base,id,t,shape,extra)
        }
        const row=(n,fn)=>{for(let i=0;i<n;i++)fn(n===1?L/2:L*i/(n-1),i)}
        const span=(off,depth,h,base,id)=>{
          const n=Math.ceil(L*scale/23.99)
          for(let i=0;i<n;i++)along(L*(i+.5)/n,off,L/n,depth,h,base,id)
        }
        if(op==='wall')span(0,g??.16,e??2.5,0,finish||'oak')
        else if(op==='hedge')span(0,g??.65,e??1.2,0,finish||'grass')
        else if(op==='street'||op==='path'){
          const road=op==='street',w=e??(road?5:1.2)
          span(0,w,.09,0,finish||(road?'slate':'limestone'))
          if(road){
            for(const sign of [-1,1])span(sign*(w/2+.1),.2,.16,0,'concrete')
            const n=Math.max(1,Math.floor(L/3))
            for(let i=0;i<n;i++)along((i+.5)*L/n,0,Math.min(L,1.4),.1,.04,.052,'plain')
          }
        }else if(op==='bridge'||op==='fence'){
          const bridge=op==='bridge',w=e??(bridge?2:1),base=bridge?1.14:0,h=bridge?1:w,id=finish||'oak'
          if(bridge){
            span(0,w,.2,base-.2,id)
            for(const u of [.17,L-.17])for(const side of [-1,1])along(u,side*(w/2-.23),.24,.24,base-.19,0,'granite')
            for(const sign of [-1,1]){
              const [dx,dz]=rotate(sign*.95,0,t)
              for(let step=0;step<6;step++){
                const [tx,tz]=rotate(sign*(step+.5)*1.9/6,0,t)
                part((sign<0?a:c)+tx,(sign<0?b:d)+tz,w,1.9/6,.085,(6-step)*base/6-.085,id,t+90)
              }
              for(const side of [-1,1]){
                const [sx,sz]=rotate(0,side*(w/2-.22),t)
                part((sign<0?a:c)+dx+sx,(sign<0?b:d)+dz+sz,2.18,.13,.19,.45,'walnut',t,'box',{roll:-sign*31})
              }
              span(sign*(w/2-.11),.14,.24,base-.44,'walnut')
            }
            const planks=Math.ceil(L/.26)
            for(let i=0;i<planks;i++)along((i+.5)*L/planks,0,L/planks-.006,w,.045,base-.005,i%3===0?'oak':id)
          }
          for(const sign of bridge?[-1,1]:[0]){
            const off=sign*(w-.11)/2
            row(count(Math.ceil(L/1.65)+1),u=>along(u,off,.095,.095,h,base,id))
            for(const f of [.36,.96])span(off,.078,.08,base+h*f-.04,id)
          }
        }else row(count(e??3),u=>{
          const h=g??(op==='trees'?4:2.4),id=finish||'limestone'
          if(op==='lights'){
            along(u,0,.09,.09,h,0,finish||'steel','tube');along(u,0,.26,.26,.32,h,'glow','tube');along(u,0,.33,.33,.055,h+.32,'steel','tube')
          }else if(op==='trees'){
            along(u,0,.24,.24,h*.75,0,'walnut','tube')
            for(let i=0;i<4;i++)along(u,0,h*(.47-.08*i),h*(.45-.08*i),h*.38,h*(.23+.13*i),finish||'grass','cone')
          }else if(op==='arches')along(u,0,j??L/Math.max(1,(e??3)-1),.35,h,0,id,'arch')
          else along(u,0,j??.3,j??.3,h,0,id,'tube')
        })
      }else if(op==='furniture'){
        need(2)
        for(const [off,w,D,h] of [[0,1.8,.85,.76],[-.8,1.6,.36,.46],[.8,1.6,.36,.46]]){
          part(a,b+off,w,D,.085,h-.085)
          for(const sign of [-1,1])part(a+sign*w*.36,b+off,.09,D*.82,h-.085,0,'steel')
        }
      }else if(op==='tree'){
        need(2,3);const h=c??4
        part(a,b,.25,.25,h*.72,0,'walnut',0,'tube')
        for(let i=0;i<4;i++)part(a,b,h*(.49-i*.08),h*(.47-i*.08),h*.38,h*(.23+i*.13),finish||'grass',0,'cone')
      }else if(op==='gable'){
        need(5)
        const rise=e,angle=Math.atan2(rise,c/2)/rad
        part(a,b,c,d,rise,0,finish||'oak',0,'roof')
        for(const sign of [-1,1])part(a+sign*(c/4+.09),b,Math.hypot(c/2,rise)*1.1+.045,d+.48,.125,rise/2+.022-.18*rise/c,'slate',0,'box',{roll:-sign*angle})
        part(a,b,.115,d+.48,.075,rise+.056,'slate')
      }else{
        const alias={foundation:'box',floor:'box',fill:'box',flat:'box',hill:'dome',pond:'tube',model:'custom',column:'tube'}
        const shape=Object.hasOwn(alias,op)?alias[op]:op
        if(!Object.hasOwn(shapes,shape)&&op!=='model')fail('Unknown tool “'+op+'”. '+(op==='material'?'A material is the last word of a piece, e.g. wall 0 0 6 0 2.8 .2 brick. ':'')+'Tools: '+tools+'.')
        need(5,6)
        const id=finish||({hill:'grass',pond:'water',foundation:'concrete',flat:'slate'})[op]||'oak'
        if(op==='model'&&!/^[\w-]{1,64}$/.test(ref||''))fail('Give the model reference first.')
        part(a,b,c,d,e,0,id,g||0,shape,ref?{ref}:{})
        if(op==='stairs'&&e/d>.8)warnings.push('Line '+line+' stairs are too steep. Try a run of at least '+round(e*1.4)+' m.')
      }
      if(made.length)last=made
      else if(op==='cut')last=[]
    }catch(e){fail('Line '+line+' · '+e.message)}
  }
  if(!forms.length)fail('The drawing has no pieces.')
  for(const q of rooms)if(!forms.some(f=>['gable','roof','flat','pyramid','dome','floor'].includes(f.role)&&Math.abs(f.x-q.x)<=f.w/2&&Math.abs(f.z-q.z)<=f.d/2&&Math.abs(f.y-f.h/2-q.y-q.h)<.18))
    warnings.push('Line '+q.line+' room has no roof at '+round(q.y+q.h)+' m.')
  for(const p of doors){
    if(p.w*scale<.76||p.h*scale<1.9)warnings.push('Line '+p.line+' doorway is too small for a person.')
    if(forms.some(f=>[-.3,0,.3].some(v=>{
      const [dx,dz]=rotate(0,v,p.turn)
      return [.28,1,1.7].some(h=>inside(f,p.x+dx,p.y+h/scale,p.z+dz,.11/scale))
    })))warnings.push('Line '+p.line+' door is blocked. Clear its approach.')
  }
  for(const f of forms){
    const [u,v]=rotate(f.x,f.z,turn)
    Object.assign(f,{x:round(x+scale*u),y:round(y+scale*f.y),z:round(z+scale*v),turn:round((f.turn+turn)%360)})
    for(const k of ['w','h','d']){
      f[k]=round(f[k]*scale)
      if(f[k]<.04||f[k]>24)fail('Line '+f.line+' dimension '+k+' is outside 0.04–24 m after scaling.')
    }
    if(Math.abs(f.x)>80||Math.abs(f.z)>80||f.y<0||f.y>40)fail('Line '+f.line+' is outside the build volume.')
  }
  return {forms,warnings,bounds:planBounds(forms)}
}
