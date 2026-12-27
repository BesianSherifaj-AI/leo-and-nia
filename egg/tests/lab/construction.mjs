// Reproducible visual fixtures. Never called from the live world.
import {palette,kinds} from '../../web/grid.js'
import {parts,checkAssembly} from '../../web/circuits.js'
import {kit,checkThing} from '../../web/things.js'
import {gadgets} from '../../web/kits.js'
export default function(s,{query,report}){
  for(const p of Object.values(s.people))p.away=true
  const view=query.get('show'),inside=query.has('inside'),X=inside?0:-19,Z=inside?0:4
  const put=(x,y,z,name,d=0,on=0)=>s.grid.cells[[x+X*2,y,z+Z*2]]=[name,d,on,0]
  s.gear={};s.things=[]
  function place(t,id,x,y,z,yaw=0,more={}){
    s.things.push({...t,id,big:true,done:t.parts.length})
    s.gear[id]={x:x+X,y,z:z+Z,yaw,done:t.parts.length,...more}
  }
  if(view==='blocks'){
    report.count=palette.length
    palette.forEach((name,i)=>{
      const row=Math.floor(i/17)
      put(i%17-9,8-row,row-5,name,kinds[name].dir&&kinds[name].part?2:0,['lamp','torch','fan','motor','belt','battery'].includes(name)?1:0)
    })
  }
  if(view==='pieces'){
    const a=Object.keys(parts).filter(k=>k!=='custom')
    a.forEach((kind,i)=>{
      const row=Math.floor(i/8),scale=.36/Math.max(...parts[kind].sizes.medium)
      const size=parts[kind].sizes.medium.map(v=>v*scale)
      place({v:2,parts:[{kind,size,id:'a',at:[0,0,0],rot:[20,kind==='wheel'||kind==='motor'?-65:['usbPlug','usbSocket','usbStick'].includes(kind)?-48:155,0]}],links:[]},'p'+i,(i%8-3.5)*.56,2.85-.45*row,-.8+.49*row,0,{signals:{a:{lit:1,text:'24'}}})
    })
    kit.forEach((shape,i)=>{
      const row=Math.floor(i/10)
      place(checkThing({parts:[{shape,name:shape,at:[5,5,5],size:[5.5,5.5,5.5],color:'#b96b3d',tilt:[15,shape==='gear'||shape==='rim'||shape==='tyre'?56:26,0]}],size:'table'}),'t'+i,(i%10-4.5)*.45,1.14-.45*row,.52+.47*row)
    })
    report.count=a.length+kit.length
  }
  if(view==='fleet'){
    for(const [i,k] of ['car','plane','robot','drone'].entries())place(checkThing(gadgets[k]),k,[-1.75,1.6,-.38,.36][i],i===3?1.15:0,i>1?1.3:0,i===1?2.48:-2.42)
    s.printer={x:-.3+X,y:2.09,z:Z-.7,next:[{c:[2*X-1,1,2*Z-2,'chip',2]}],progress:.66}
    put(-1,0,-2,'limestone')
    const piece={kind:'build',span:.62,cells:[[0,0,0,'red brick'],[1,0,0,'window'],[0,1,0,'roof slope'],[1,1,0,'roof slope']],forms:[]}
    place({printed:piece,parts:[],size:'table'},'print',.53,0,1.3)
  }
  if(view==='details'){
    const rows=[['daylight','clock','counter','toggle','note','bamboo','leaves'],['torch','repeater','and','compare','rocket','gravel','moss']]
    for(const [j,row] of rows.entries())row.forEach((name,i)=>{
      put(i-4,1-j,j,name,name==='clock'?0:2,1)
      if(j===0)put(i-4,0,j,'oak')
    })
    place({v:2,parts:[{kind:'usbCable',size:[.37,.061,.061],at:[0,0,0],id:'lead'}],links:[]},'lead',.7,.068,1.19)
  }
  if(view==='rig'){
    const live=query.has('live')?1:0
    s.time=live?.82:0
    for(let x=-5;x<5;x++)for(let z=0;z<3;z++)put(x,0,z,'oak plank')
    for(const [x,kind,d] of [[-5,'piston',1],[-2,'motor',2],[-1,'fan',2],[0,'belt',2],[1,'chip',2],[2,'battery',0],[3,'lamp',0]])put(x,1,0,kind,d,live)
    if(live)put(-4,1,0,'head',1)
    put(-2,1,2,'button',0,live);put(-1,1,2,'lever',0,live)
    put(1,1,2,'gate',0,live);put(3,1,2,'door',0,live)
    s.spin={'-40,1,8':{dir:2,angle:live*1.4,speed:5,cells:[]}}
    put(-4,1,1,'concrete')
    s.printer={x:X-1.7,y:1.96,z:Z+.45,next:[{c:[2*X-4,2,2*Z+1,'motor',2]}],progress:.58}
  }
  if(view==='house'){
    for(let x=-5;x<5;x++)for(let z=-7;z<=0;z++){
      put(x,0,z,'limestone')
      for(let y=1;y<=5;y++)if(x===-5||x===4||z===0||z===-7){
        const door=z===0&&x===-1&&y<5
        const win=y>=2&&y<=4&&(z===0&&[-4,-3,1,2].includes(x)||x===4&&[-3,-4].includes(z))
        put(x,y,z,door?'door':win?'window':y===5?'oak':'red brick',x===4?1:0)
      }
    }
    for(let x=-6;x<=5;x++)for(let z=-8;z<=1;z++){
      const h=Math.min(x+6,5-x)
      if(z===0||z===-7)for(let y=6;y<6+h;y++)put(x,y,z,'oak plank')
      put(x,6+h,z,'roof slope',x<0?1:3)
    }
    for(let x=-6;x<6;x++)if(x!==-1){
      put(x,0,1,'limestone');put(x,0,2,'limestone')
      if(x===-5||x===4)put(x,1,2,'plant box')
      if(x<-2||x>1)put(x,0,4,'fence')
    }
    put(-1,0,1,'stair');put(-1,0,2,'path')
    for(const x of [-3,2])put(x,3,-2,'lamp',0,1)
  }
  if(view==='machine'){
    const items=[['battery',-.112,-.04],['motor',.046,-.043],['axle',.106,-.043],['lever',-.073,.046],['lamp',.108,.04],['wheel',.137,-.043],['chip',.002,.05]]
    const part=items.map(([kind,x,z])=>({id:kind,kind,at:[x,['axle','motor'].includes(kind)?.06:parts[kind].sizes.medium[1]/2,z],rot:[0,0,0]}))
    part.push({kind:'frame',id:'mount',at:[.046,.0175,-.043],size:[.057,.035,.049]})
    const links=['battery.plus lever.plus','battery.minus lamp.minus','lever.out motor.in','lever.out lamp.in','motor.plus battery.plus','motor.minus battery.minus','battery.plus lamp.plus','battery.minus lever.minus','lever.plus chip.plus','lever.minus chip.minus','motor.shaft axle.a','axle.b wheel.shaft','mount.mount motor.mount'].map(v=>{const [a,b]=v.split(' ');return {a,b}})
    report.faults=checkAssembly({parts:part,links}).faults
    place({v:2,parts:part,links},'unit',3.45,.781,1.12,0,{controls:{lever:1},signals:{lamp:{lit:1}}})
  }
}

