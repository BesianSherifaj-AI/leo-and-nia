import {Vector3} from '../../web/vendor/three.module.min.js'

// Use the room lab's three stationary camera slots without advancing the pose.
export default function(s,{engine,room,query,report}){
  const who=query.get('who')==='leo'?'Leo':'Nia',other=who==='Leo'?'Nia':'Leo'
  s.people[other].away=true
  for(const field of ['hair','roots','style','headwear']){
    if(query.has(field))s.cast[who].look[field]=query.get(field)
  }
  if(query.has('style'))s.castRev=(s.castRev||0)+1
  Object.assign(s.people[who],{x:0,z:2.2,yaw:0,away:false})
  engine.snapPose(s,who)
  // Compare the production contact radius with the proposed close-up
  // value on the same pose. This switch is local to the hair lab.
  if(query.has('contact')){
    const ao=room.picture.post.passes[0].mesh.material
    ao.fragmentShader=ao.fragmentShader.replace('z*.083,.075','z*.083,.03')
    ao.needsUpdate=true
  }
  const set=room.setShot,at=new Vector3(),pos=new Vector3()
  room.setShot=shot=>{
    let root=room.people[who]?.root
    while(root?.parent)root=root.parent
    const hair=root?.getObjectByName('Strand hair')
    if(hair){
      for(const name of (query.get('omit')||'').split(',')){
        if(!name)continue
        const mesh=hair.getObjectByName(name.replaceAll('_',' '))
        if(mesh){mesh.visible=false;report.omitted=mesh.name}
      }
      hair.getWorldPosition(at)
      report.groom=hair.children[0]?.name
      report.count=hair.getObjectByName('Hair fibres')?.geometry.instanceCount
      if(query.has('angles')){
        const i=[56,43,51,47].indexOf(shot.fov)
        const v=query.get('angles').split(',')[i]
        const dirs={front:[0,.06,-1],three:[.71,.09,-1],other:[-.71,.09,-1],side:[1,0,0],
          left:[-1,0,0],back:[0,.14,1],high:[.07,1.732,-1],top:[.01,1,-.07]}
        const close=query.get('frame')==='close',full=query.get('frame')==='full'
        const distance=Number(query.get('distance'))||(close?.44:full?1.18:.64)
        pos.set(...dirs[v]).normalize().multiplyScalar(distance).add(at)
        if(v!=='top'&&v!=='high')at.y-=full?.13:.019
        set({pos,target:at,fov:close?47:full?32:37,focus:pos.distanceTo(at),kind:'Live'})
        return
      }
      const side=shot.fov===43,top=shot.fov===51||query.has('overhead')
      const dir=side?[1,.025,0]:top?[.09,Math.sqrt(3),-1]:[.67,.08,-1]
      pos.set(...dir).normalize().multiplyScalar(side?1.5:top?.51:.4).add(at)
      at.y-=side?.105:top?0:.014
      set({pos,target:at,fov:side?29:top?43:49,focus:pos.distanceTo(at),kind:'Live'})
    }else set(shot)
  }
}
