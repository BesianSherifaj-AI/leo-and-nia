import {shaftPoint,partSpec,rotate,checkAssembly,runDevices,setControl,handled} from './circuits.js'
import {sources} from './machineKit.js'
const vec=(v,k)=>v.map(x=>x*k)
export function machineLine(op,tokens,ctx){
  const {parts,find,connect,ops,word,num,vector,shelf}=ctx
  const add=p=>{
    if(parts.has(p.id))throw Error('Choose a fresh ID. Already have '+p.id)
    const item={...p,op:'add'}
    partSpec(item);parts.set(p.id,item);ops.push(item)
  }
  if(op==='connect'&&tokens.length===3&&tokens[1]==='to'){
    const a=word();word();const b=word()
    if(a.includes('.')&&b.includes('.'))connect(a,b)
    else{
      const left=find(a),right=find(b),x=partSpec(left).ports,y=partSpec(right).ports
      if((sources.has(left.kind)||['lead','plug','breadboard'].includes(left.kind)&&!y.in)&&y.plus){
        connect(a+'.plus',b+'.plus');connect(a+'.minus',b+'.minus')
      }else if(x.outlet&&y.inlet)connect(a+'.outlet',b+'.inlet')
      else if(x.out&&y.in)connect(a+'.out',b+'.in')
      else if(x.shaft&&y.shaft){
        tokens.push(a,b)
        return machineLine('snap',tokens,ctx)
      }else if(x.rod)connect(a+'.rod',b+'.mount')
      else throw Error('Choose sockets: connect '+a+'.PIN to '+b+'.PIN. List the part for its pins.')
    }
  }else if(op==='snap'){
    const full=n=>n.includes('.')?n:n+'.shaft'
    const [a,b]=ctx.ends(full(word()),full(word())),[base,from='shaft',badA]=a.split('.'),[id,to='shaft',badB]=b.split('.')
    if(badA!=null||badB!=null)throw Error('Use ID.PIN for each shaft.')
    const left=find(base),right=find(id),l=partSpec(left),r=partSpec(right),x=l.ports[from],y=r.ports[to]
    if(x?.type!=='shaft'||y?.type!=='shaft')throw Error('Snap needs two shafts. Use .a or .b on a transmission.')
    const rot=[...left.rot],a0=shaftPoint(x,to,l.size),b0=shaftPoint(y,from,r.size),u=rotate(a0,rot)
    if(Math.sign(a0[0]||1)*b0[0]>0){
      rot[1]=180-rot[1];rot[2]=-rot[2]
      if(rot[1]>360)rot[1]-=360
    }
    const v=rotate(b0,rot)
    const at=left.at.map((k,i)=>k+u[i]-v[i])
    parts.set(id,{...right,rot,at});ops.push({op:'rotate',id,rot},{op:'move',id,at})
    connect(base+'.'+from,id+'.'+to)
  }else if(op==='copy'||op==='mirror'){
    const p=find(word()),id=word(),axis=op==='mirror'?'xyz'.indexOf(word()):-1
    if(op==='mirror'&&axis<0)throw Error('Mirror across x, y or z.')
    const delta=tokens.length?vector():[0,0,0]
    const at=p.at.map((v,i)=>(axis===i?-v:v)+delta[i])
    const rot=p.rot.map((v,i)=>axis<0||axis===i?v:-v)
    // Reflect the working axis as well as the origin of a shaft.
    if(axis===0&&partSpec(p).ports.shaft)rot[1]=((rot[1]+180)%360)
    add({...p,id,at,rot})
  }else if(op==='scale'){
    const id=word(),k=num(word())
    if(k<=0)throw Error('Scale must be positive.')
    for(const p of id==='all'?parts.values():[find(id)]){
      const size=vec(partSpec(p).size,k),at=id==='all'?vec(p.at,k):p.at
      parts.set(p.id,{...p,size,at});ops.push({op:'resize',id:p.id,size})
      if(id==='all')ops.push({op:'move',id:p.id,at})
    }
  }else if(op==='insert'){
    const ref=word(),prefix=word(),at=tokens.length?vector():[0,0,0],k=tokens.length?num(word()):1
    const obj=Object.hasOwn(shelf,ref)?shelf[ref]:null
    if(!obj||obj.kind!=='assembly'||k<=0)throw Error('Use insert SAVED_ASSEMBLY_ID PREFIX X Y Z [scale].')
    for(const p of obj.data.parts)add({...p,id:prefix+'_'+p.id,at:p.at.map((v,i)=>at[i]+v*k),size:vec(partSpec(p).size,k)})
    for(const l of obj.data.links)connect(prefix+'_'+l.a,prefix+'_'+l.b)
  }else if(op==='stand'){
    let values={}
    while(tokens.length){
      // "stand v.open 1 v.open 0" runs twice, once with each value.
      const name=word(),id=/^([^.]+)\.(?:open|in|out|value|position)$/.exec(name)?.[1]||name,p=find(id)
      if(Object.hasOwn(values,id)){ops.push({op,values});values={...values}}
      values[id]=['joystick','remote'].includes(p.kind)?{x:num(word()),y:num(word())}:num(word())
    }
    ops.push({op,values})
  }else if(op==='finish')ops.push({op,id:word(),material:word()})
  else return false
  return true
}
// Run a private copy without touching the live world's energy, radios, VM or placement.
export function stand(d,s,values={}){
  if(d.kind!=='assembly'||d.thing)throw Error('Open an assembly draft for the test stand.')
  const {parts,links}=checkAssembly(d.data,s.work.shelf)
  if(!parts.length)throw Error('Empty stand. Add parts first.')
  const test={sky:{...s.sky},things:[{id:'bench',v:2,size:d.data.size,x:0,y:1,z:0,done:parts.length,parts,links}],
    work:{devices:{},shelf:s.work.shelf}}
  for(const [id,v] of Object.entries(values)){
    const result=setControl(test,'bench',id,v)
    if(!result.ok){
      const p=parts.find(p=>p.id===id),own=parts.filter(p=>handled({links},p)).map(p=>p.id)
      throw Error(p&&!handled({links},p)&&!/follows its wire/.test(result.text)?id+' is a '+p.kind+' and has no handle. '+(own.length?'Moved by hand here: '+own.join(', ')+'.':'Nothing here is moved by hand.'):result.text)
    }
  }
  runDevices(test,1)
  const dev=test.work.devices.bench
  const rows=Object.entries(dev.signals).map(([id,q])=>id+' '+Object.entries(q).filter(([k])=>!['minus','powered'].includes(k))
    .map(([k,v])=>k+'='+(typeof v==='number'?+v.toFixed(5):v)).join(' '))
  return ['Stand 1 s, fixed in air, no chip files. '+dev.massKg.toFixed(3)+' kg. Centre m '+dev.centreM.map(x=>+x.toFixed(4)).join(','),
    ...dev.faults.map(f=>f.text),...rows].join('\n')
}
