// Synthetic inputs for mind_trials.py --only phone. These are observations,
// not instructions to the model about which actions it should select.
export async function phoneTrial(web,s,n,life,i){
  const {send}=await web('messages'),{connectPhone}=await web('phoneworld')
  if(i===0){
    s.minds[n].initiative=s.settings.auto=true
    send(s,'Nia',n,'I might go out for a walk. Want to come? No rush.')
    return
  }
  if(i===1){
    send(s,'Nia',n,'Would the garden at four work for you?')
    life.hear(n,'Room','Arrange a meeting with Nia by phone. You choose the time and place.',n)
  }else if(i===2){
    s.lines.push([.15,.3,.45,.67,'#184947',.01],[.45,.67,.81,.19,'#184947',.01])
    // Node has no camera. Use the fixture renderer supplied by the Python driver.
    connectPhone(s,{camera:(_,kind)=>kind==='drawing'?s.trialSketch:null})
    life.hear(n,'Room','Send me a picture of the drawing on the wall using your phone.',n)
  }else{
    const chair={id:'t71',name:'Garden chair',by:n,x:1,y:0,z:2,yaw:0,big:true,does:[],parts:[],done:0}
    s.things.push(chair)
    const place=await web('place').catch(()=>null)
    if(place)connectPhone(s,{place})
    life.hear(n,'Room','Use the World app on your phone to move your garden chair to x 2, y 0, z 3.',n)
  }
}
export function phoneProof(s){
  return {messages:s.messages.map(({from,to,text,read,picture})=>({from,to,text,read,hasPicture:!!picture})),
    chair:s.things.find(t=>t.id==='t71'),selected:s.phones.Leo.selected}
}
