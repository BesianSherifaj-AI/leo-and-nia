import {compile} from '../../web/strokes.js'
import {record} from '../../web/board.js'
import {attention,applyAttention} from '../../web/attention.js'
import {stepFocus} from '../../web/focus.js'
import {prepareTrial} from './vision-trials.mjs'
import {eyePoint} from '../../web/senses.js'

export default function fixture(s,{query,engine}){
  const face=query.has('face')
  Object.assign(s.people.Leo,{x:0,z:Number(query.get('z')||.3),yaw:query.has('rear')?Math.PI:0,pitch:face?0:-.04})
  Object.assign(s.people.Nia,{x:face?0:2.15,z:-1.55,yaw:Math.PI,pitch:0})
  const packet=query.has('packet')?JSON.parse(atob(query.get('packet').replaceAll('-','+').replaceAll('_','/'))):null
  const trial=packet?.trial??Number(query.get('trial')??-1)
  if(trial>=0)prepareTrial(s,trial)
  if(packet){
    for(const n of ['Leo','Nia'])Object.assign(s.people[n],packet[n])
    Object.assign(s.items,{ball:packet.ball,cube:packet.cube})
    s.time=packet.at;window.trialView=packet.request
    if(packet.request.scope)s.scope=packet.request.scope
  }
  for(const n of ['Leo','Nia'])engine.snapPose(s,n)
  const p=s.people.Leo,eye=eyePoint(s,'Leo')
  if(query.get('cmd')==='mirror')p.mirror={x:eye.x,y:eye.y,z:eye.z-.72,yaw:Math.PI,width:.54,height:.46}
  if(query.get('cmd')==='phone')p.phone={lens:{x:p.x+.22,y:1.39,z:p.z-.37,yaw:0,pitch:.06}}
  if(query.get('cmd')==='telescope'){
    Object.assign(p,{x:5.02,z:-.75,yaw:Math.PI/2});engine.snapPose(s,'Leo')
    s.scope={az:Number(query.get('az')||90),alt:4,fov:17}
  }
  s.lines=compile([
    {d:'polygon 34 12 56 28 34 60 12 28',color:'#912932',fill:'#e03137'},
    {d:'M34 12 L34 60 M12 28 L56 28 M34 60 Q29 72 39 81',color:'#34273b',width:1.1},
    {d:'M28 64 L38 69 L38 63 L28 70 Z M31 73 L40 77 L40 71 L31 78 Z',color:'#8e1a2b',fill:'#e03137'},
    {d:'polygon 111 12 117 28 134 28 121 39 126 56 111 46 96 56 101 39 88 28 105 28',fill:packet?.changed||query.has('changed')?'#129665':'#1664c2',color:'#12366a'},
    {d:trial===3?'text 51 73 7 MEADOW 82':'text 50 73 10 '+(query.get('word')||'WEST 47'),width:1.2,color:'#151d27'}
  ]).map(op=>record(op.strokes))
  if(query.has('mutual')){
    for(const n of ['Leo','Nia']){
      const other=n==='Leo'?'Nia':'Leo'
      const errors=applyAttention(s,n,[{eyes:'contact '+other}],attention(s,n,true),engine.enqueue)
      if(errors.length)throw Error(errors.join())
    }
    for(let i=0;i<72;i++){
      s.time+=1/60
      for(const n of ['Leo','Nia'])stepFocus(s,n,1/60)
    }
    if(query.has('aside'))s.people.Nia.face.gaze={yaw:Math.PI-.31,pitch:0}
  }else if(query.has('cmd')){
    const errors=applyAttention(s,'Leo',[{eyes:decodeURIComponent(query.get('cmd')).replaceAll('_',' ')}],attention(s,'Leo',true),engine.enqueue)
    if(errors.length)throw Error(errors.join())
    for(let i=0;i<65;i++){s.time+=1/60;stepFocus(s,'Leo',1/60)}
  }
}
