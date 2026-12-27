import {phoneAction} from '../../web/phone.js'
import {send} from '../../web/messages.js'
export default function(s,{engine,query,room,report}){
  const n=query.get('who')||'Leo',other=n==='Leo'?'Nia':'Leo'
  s.people[other].away=true
  Object.assign(s.people[n],{x:0,y:0,z:0,yaw:0})
  engine.snapPose(s,n)
  phoneAction(s,n,'take')
  if(!query.has('home')){
    send(s,'You',n,'How about a walk by the lake?')
    phoneAction(s,n,'send You Yes, after lunch.')
    send(s,'You',n,'Meet at the gate at two?')
    if(query.has('photo')){
      const canvas=document.createElement('canvas');canvas.width=400;canvas.height=230
      const g=canvas.getContext('2d')
      g.fillStyle='#e8e5c8';g.fillRect(0,0,400,230)
      for(const [i,c] of ['#859889','#4c7672','#15464b','#172d39'].entries()){
        g.fillStyle=c;g.beginPath();g.moveTo(0,230)
        for(let x=0;x<=400;x++)g.lineTo(x,75+i*39+40*Math.sin(.018*x+i*1.8)+4*Math.sin(x*.23))
        g.lineTo(400,230);g.fill()
      }
      send(s,'You',n,'A sketch of the lake.',canvas.toDataURL('image/jpeg'))
    }
    phoneAction(s,n,'read You')
  }
  engine.snapPose(s,n)
  engine.tick(s,.9)
  if(query.has('table')){
    Object.assign(s.people[n],{x:3.45,z:2.1,yaw:0})
    engine.snapPose(s,n)
    if(query.has('flip'))phoneAction(s,n,'flip')
    engine.enqueue(s,n,[{op:'place',target:'table'}])
    for(let k=0;k<6;k++)engine.tick(s,.5)
    report.at=s.items[s.phones[n].id]
  }
  if(query.has('real')){
    const render=room.render
    let done=false
    room.render=(...args)=>{
      if(!done&&room.bodyReady(n)){
        done=true
        const photo=room.capture(s,n,{phone:query.get('real')||'selfie'})
        report.photoBytes=photo.length
        send(s,'You',n,'At the Egg.',photo)
        phoneAction(s,n,'read You')
      }
      return render(...args)
    }
  }
}
