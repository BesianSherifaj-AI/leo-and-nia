// room.html?setup=body-room.mjs&pose=walk&d=2.5&hour=15&joined
import {DefaultLoadingManager} from '../../web/vendor/three.module.min.js'

export default function(s,{engine,room,query:q,report}){
  const pose=q.get('pose')||'stand',distance=Number(q.get('d')||2.5)
  const frames={stand:36,walk:42,turn:30,sit:60}[pose]
  if(!frames||!(distance>0))throw Error('Use pose=stand|walk|turn|sit and d in metres')
  if(q.has('joined'))DefaultLoadingManager.setURLModifier(url=>{
    const match=url.match(/\/models\/head-(leo|nia)\.glb(?:\?|$)/)
    return match?new URL('./make/joined-'+match[1]+'.glb',import.meta.url).href:url
  })
  // Neutral test world only. The regular engine resolves stance and all contact points.
  for(const [name,side] of [['Leo',-1],['Nia',1]]){
    const p=s.people[name],x=side*(pose==='sit'?.63:.46),front=Math.PI+Math.atan2(x,distance)
    // Leave room for the approach and photograph a live stride, centred near z=0.
    const start=pose==='walk'?.845:0
    Object.assign(p,{x:x-start*Math.sin(front),z:start*Math.cos(front),
      yaw:front+(pose==='turn'?side*Math.PI/4:0)})
    engine.snapPose(s,name)
    const action={walk:{op:'walk',amount:2},turn:{op:'turn',amount:-side*90},sit:{op:'sitdown'}}[pose]
    if(action)engine.enqueue(s,name,[action])
  }
  for(let i=0;i<frames;i++)engine.tick(s,1/60)
  const {Leo,Nia}=s.people,z=(Leo.z+Nia.z)/2
  // Distance is the optical axis setback from the pair's current root plane.
  // At close range a forward foot subtends a much larger angle than the hips.
  // Fit the vertical field between the crown and the nearest toe, with breathing room.
  const seated=pose==='sit',height=seated?.95:1.1
  const foot=Math.max(...[Leo,Nia].flatMap(p=>[p.feet.left.z,p.feet.right.z]))-z
  const top=Math.atan2((seated?1.26:1.84)-height,distance-.10)
  const bottom=Math.atan2(height,distance-foot-.21)
  const aim=height+distance*Math.tan((top-bottom)/2)
  if(!q.has('pos'))q.set('pos',[0,height,z+distance].join(','))
  if(!q.has('at'))q.set('at',[0,aim,z].join(','))
  if(!q.has('fov'))q.set('fov',(top+bottom)*180/Math.PI*(seated?1.15:1.085))
  // Optical comparison only. Preserve all real lighting, materials and shadows.
  if(!q.has('dof'))room.picture.light.focusDistance=()=>0
  report.pair={pose,frames,pos:q.get('pos'),at:q.get('at'),fov:+q.get('fov'),
    roots:[Leo,Nia].map(({x,z,yaw})=>({x,z,yaw}))}
}
