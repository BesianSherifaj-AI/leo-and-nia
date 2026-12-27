import {Vector3} from '../../web/vendor/three.module.min.js'

// Use the room lab's three stationary camera slots without advancing the pose.
export default function(s,{engine,room,query,report}){
  const who=query.get('who')==='leo'?'Leo':'Nia',other=who==='Leo'?'Nia':'Leo'
  s.people[other].away=true
  Object.assign(s.people[who],{x:0,z:2.2,yaw:0,away:false})
  engine.snapPose(s,who)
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
      const side=shot.fov===43,top=shot.fov===51||query.has('overhead')
      const dir=side?[1,.025,0]:top?[.09,Math.sqrt(3),-1]:[.67,.08,-1]
      pos.set(...dir).normalize().multiplyScalar(side?1.5:top?.51:.4).add(at)
      at.y-=side?.105:top?0:.014
      set({pos,target:at,fov:side?29:top?43:49,focus:pos.distanceTo(at),kind:'Live'})
    }else set(shot)
  }
}
