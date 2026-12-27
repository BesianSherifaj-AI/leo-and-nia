const report=data=>fetch('/result',{method:'POST',body:JSON.stringify(data)})
const fail=async e=>{
  const error=String(e.stack||e)
  await report({error})
  parent.postMessage({error},'*')
}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function init(){
  for(let i=0;i<200 && !window.gateSocket;i++)await wait(25)
  const {scene,room}=egg, engine=await import('/engine.js'), {Vector3:V}=await import('/vendor/three.module.min.js')
  const {wear,garments}=await import('/wardrobe.js'), kinds=new Map(garments().map(g=>[g.id,g.kinds[0]]))
  const names=['Leo','Nia'], raw=engine.createWorld()
  raw.people.You.away=true
  for(const [i,n] of names.entries()){
    Object.assign(raw.people[n],{x:i?.32:-.80,z:i?-.87:.15,yaw:Math.PI})
    engine.snapPose(raw,n)
  }
  Object.assign(raw.sky,{hour:14,light:14,sync:false,weather:'clear',rate:0})
  Object.assign(raw,{blocks:raw.grid.cells,sheets:{wall:raw.lines,garden:raw.boards.garden.lines},shots:[],gear:{},show:{...raw.show,bodies:'real',names:false}})
  gateSocket.onmessage({data:JSON.stringify({full:true,snap:raw})})
  const s=room.s
  let now=performance.now()+100
  function model(n){
    return scene.people[n].root.parent.children.find(o=>o.userData.name===n && o!==scene.people[n].root && o.getObjectByName('pelvis'))
  }
  const pieces=n=>{
    const list=[]
    model(n)?.traverseVisible(o=>{if(o.name.startsWith('Wear_'))list.push(o.name.slice(5))})
    return [...new Set(list)]
  }
  function draw({who='Leo',distance=3,view='front',area,pose,film}={}){
    const p=s.people[who], h=who==='Leo'?1.8:1.68, side=-1
    let angle=view==='side'?side*Math.PI/2:view==='back'?Math.PI:view==='three'?-.55:0
    let center=new V(p.x,h*.506,p.z),height=2.06
    if(distance===1.2){center.y=h*.682;height=1.13}
    if(distance===.4){
      const x=side*(area==='sleeve'?.249:area==='shoe'||area==='knee'?.105:area==='hem'?.058:0)
      const y={collar:.804,sleeve:.719,hem:.536,knee:.272,shoe:.06}[area]*h
      const z=area==='shoe'?.052:0
      center.set(p.x+x,y,p.z+z)
      // Aim at the visible face of the seam to retain the camera-to-cloth distance.
      const offset=view==='side'?{collar:.085,sleeve:.064,hem:.12,knee:.053,shoe:.058}[area]:
        {collar:.103,sleeve:.067,hem:.115,knee:.088,shoe:.128}[area]
      center.addScaledVector(new V(Math.sin(angle),0,Math.cos(angle)),offset)
      height=area==='shoe'?.49:.445
    }
    if(pose){
      angle=Math.PI-p.yaw+({sitting:.82,squat:1.08,running:1.18,overhead:.27,walking:.38,lying:.58,kneel:.7}[pose])
      center.y=pose==='overhead'?1.11:pose==='sitting'?.67:pose==='squat'?.68:.9
      height=pose==='overhead'?2.56:pose==='running'?2.24:pose==='sitting'?1.97:1.80
    }
    if(distance===1.6){
      // W3 uses the same camera aim for both versions, including the seated poses.
      const subject=model(who)
      const joint=key=>subject?.getObjectByName(key)?.getWorldPosition(new V())
      const hip=joint('pelvis')
      if(hip){
        const knees=joint('calf_l').lerp(joint('calf_r'),.5)
        const chest=joint('upperarm_l').lerp(joint('upperarm_r'),.5)
        angle=Math.PI-p.yaw+(view==='side'?-Math.PI/2:view==='back'?Math.PI:view==='three'?-.55:0)
        if(area==='knee'){
          center.copy(hip).lerp(knees,.78)
          height=.99
        }else if(area==='waist'){
          center.copy(hip).lerp(chest,.24)
          height=.89
        }else if(area==='lap'){
          center.copy(hip).lerp(knees,.48)
          height=1.23
          if(film==='run'&&view==='side'){
            // Keep the front of the dress in frame at peak knee lift.
            center.addScaledVector(new V(Math.sin(p.yaw),0,-Math.cos(p.yaw)),.085)
            height=1.36
          }
        }else{
          center.copy(chest)
          center.y-=area==='neck'?.044:area==='arm'?.092:.184
          height=area==='neck'?.71:area==='arm'?1.32:1.08
        }
      }
    }
    const direction=new V(Math.sin(angle),area==='shoe'?.24:pose==='lying'?.77:area==='lap'?.18:pose?.07:0,Math.cos(angle)).normalize()
    const pos=center.clone().addScaledVector(direction,distance)
    scene.setShot({pos,target:center,fov:2*Math.atan(height/(2*distance))*180/Math.PI,kind:'Live',type:'portrait'})
    // A comparison batch runs hundreds of simulation draws. Keep the
    // requested quality on both exposures even under shared GPU load.
    if(shotsHigh)scene.picture.setQuality('high')
    gateFrame(now+=1000/(film?60:50))
  }
  const shotsHigh=new URLSearchParams(location.search).has('fixedQuality')
  await scene.ready
  draw()
  await scene.picture.settled()
  for(let i=0;i<300;i++){
    await wait(60);draw()
    if(names.every(n=>scene.bodyReady(n)))break
  }
  if(!names.every(n=>scene.bodyReady(n)&&model(n)))throw Error('One or both real bodies failed to load')
  const original=structuredClone(s.cast), defaults=Object.fromEntries(names.map(n=>[n,pieces(n)]))
  await report({defaults})
  const shots=await (await fetch('/shots')).json()
  let reel,reelId
  async function capture(spec){
    const {who,ids,colours={},hour=14,pose}=spec
    if(!spec.film&&!pose && (s.people[who].x!==-.80||spec.distance===1.6)){
      if(spec.distance===1.6){
        s.people=structuredClone(raw.people)
        s.cast=structuredClone(original)
        s.castRev=(s.castRev||0)+1
      }
      for(const n of names){
        const p=s.people[n]
        Object.assign(p,n===who?{x:-.8,z:.15,yaw:Math.PI}:{x:.32,z:-.87,yaw:Math.PI})
        engine.snapPose(s,n)
      }
      for(let i=0;i<14;i++){
        draw(spec)
        if(i%3===0)await new Promise(requestAnimationFrame)
      }
    }
    const change=s.sky.light!==hour
    s.sky.hour=s.sky.light=hour
    if(change)scene.picture.light.cut()
    let expected=defaults[who]
    if(spec.film){
      const key=JSON.stringify([spec.film,ids,who,spec.view])
      if(reelId!==key||spec.step<=reel.frame){
        const {sequence}=await import('/sequence.js')
        reel=sequence(engine,who,spec.film)
        reelId=key
        Object.assign(s.people[who==='Leo'?'Nia':'Leo'],{x:4,z:4})
        const r=wear(s.cast[who],ids,colours)
        if(!r.ok)throw Error(r.text)
        s.castRev=(s.castRev||0)+1
        s.people[who]=reel.p
        for(let i=0;i<100;i++){
          draw(spec)
          if(i>=14&&ids.every(id=>pieces(who).includes(id)))break
          if(i%4===0)await wait(18)
        }
        await scene.picture.settled()
      }
      expected=ids
      while(reel.frame<spec.step){
        reel.step();s.people[who]=reel.p;s.time=reel.s.time
        draw(spec)
      }
    }else if(ids){
      const r=wear(s.cast[who],ids,colours)
      if(!r.ok)throw Error(r.text)
      expected=ids.filter(id=>!(ids.some(k=>kinds.get(k)==='outer') && kinds.get(id)==='top'))
      s.castRev=(s.castRev||0)+1
    }
    if(pose&&!spec.film){
      if(!ids){
        s.cast=structuredClone(original)
        s.castRev=(s.castRev||0)+1
      }
      Object.assign(s.people[who==='Leo'?'Nia':'Leo'],{x:4,z:4})
      const tmp=engine.createWorld(),p=tmp.people[who]
      for(const [n,other] of Object.entries(tmp.people))if(n!==who)Object.assign(other,{away:true,x:4,z:4})
      Object.assign(p,pose==='sitting'?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
      engine.snapPose(tmp,who)
      const [act,steps]={
        sitting:[{op:'sit',target:'bench'},72],
        squat:[{op:'crouch',amount:.54},43],
        overhead:[null,30],
        walking:[{op:'walk',amount:2},spec.step||49],
        kneel:[null,30],lying:[{op:'sitdown'},170],
        running:[{op:'go',run:true,to:{x:0,z:-2},near:.1},who==='Leo'?44:52]
      }[pose]
      if(act)engine.enqueue(tmp,who,pose==='lying'?[act,{op:'lie'}]:[act])
      for(let step=1;step<=steps;step++){
        engine.tick(tmp,1/60)
        if(step>steps-16){
          // The same world-space palm and normal targets as gate2-poses.
          if(pose==='kneel'){
            const leo=who==='Leo'
            const crouch=leo?.442:.417
            const q={...p,crouch,motor:{lean:.08,advance:.194*crouch/.64},feet:{},knees:{}}
            for(const sign of [-1,1]){
              const side=sign===1?'right':'left'
              const at=(x,y,z)=>({x:p.x+x*sign,y,z:p.z-z})
              q.feet[side]={...at(.12,.18,leo?-.545:-.497),yaw:0,roll:-1.83}
              q.knees[side]=at(.117,.053,.03)
              q[sign===1?'hand':'left']=at(.31,(leo?1.415:1.302)-crouch-.503,.151)
              q.motor[side]={busy:true,normal:{x:-sign,y:0,z:0}}
            }
            s.people[who]=q
          }else if(pose==='overhead'){
            const q={...p,motor:{...p.motor},elbows:{}}
            for(const sign of [-1,1]){
              q[sign>0?'hand':'left']={x:p.x+sign*(who==='Leo'?.24:.21),y:p.y+(who==='Leo'?2.17:2.03),z:p.z-.036}
              q.motor[sign>0?'right':'left']={busy:true,normal:{x:-sign,y:0,z:0}}
            }
            s.people[who]=q
          }else s.people[who]=p
          s.time=tmp.time;draw(spec)
        }
      }
      if(pose==='sitting'&&!p.seated||pose==='squat'&&p.crouch<.48||pose==='running'&&!p.action?.run)
        throw Error('Pose did not settle: '+pose+' '+JSON.stringify([p.seated,p.crouch,p.action?.op,p.action?.run]))
    }
    if(!spec.film){
      draw(spec)
      await scene.picture.settled()
      await new Promise(requestAnimationFrame)
      for(let i=0;i<120;i++){
        if(scene.bodyReady(who)&&expected.every(id=>pieces(who).includes(id)))break
        await wait(40);draw(spec)
      }
      if(!scene.bodyReady(who)||!expected.every(id=>pieces(who).includes(id)))throw Error('Missing pieces: '+who+' '+expected+' actual '+pieces(who))
      if(change||ids||pose)for(let i=0;i<3;i++)draw(spec)
      draw(spec)
      if(pose==='overhead'){
        for(const side of ['l','r']){
          const hand=model(who).getObjectByName('hand_'+side).getWorldPosition(new V())
          if(hand.y<1.64)throw Error('Insufficient overhead reach '+who+' '+side+' '+hand.y)
        }
      }
    }
    if(!expected.every(id=>pieces(who).includes(id)))throw Error('Film outfit did not load')
    const img=document.querySelector('#world').toDataURL('image/jpeg',.975)
    const metrics=[]
    const {motionMap}=await import('/wearMotion.js')
    model(who).traverseVisible(o=>{
      if(!o.name.startsWith('Wear_'))return
      const q=new V(),c=new V(),ps=o.geometry.attributes.position
      let count=0
      for(let j=0;j<ps.count;j+=23){
        q.fromBufferAttribute(ps,j);o.applyBoneTransform(j,q);o.localToWorld(q);c.add(q);count++
      }
      const row=o.geometry.attributes.seamAO.getX(0)>>8
      const offset=row*motionMap.image.width*4
      const sample=motionMap.image.data.slice(offset,offset+(o.name==='Wear_summer-dress'?52:12))
      metrics.push([o.name,o.geometry.index.count,o.frustumCulled,c.divideScalar(count).toArray().map(v=>+v.toFixed(3)),
        Array.from(sample,v=>+v.toFixed(3))])
    })
    const {quality,gpuMs}=scene.picture.info()
    await report({img,spec,pieces:pieces(who),quality,gpuMs,metrics})
  }
  const panel=async()=>{
    const {dressingRoom}=await import('/wearpanel.js')
    const host=document.createElement('div')
    host.style='position:fixed;inset:0;overflow:auto;z-index:10000;background:#fff;color:#111;padding:20px;font:15px Arial'
    document.body.append(host)
    const calls=[],stub={s:structuredClone(raw),h:{},send(...args){calls.push(args)}}
    const before=JSON.stringify(stub.s.cast)
    const panel=dressingRoom(stub,'Leo',true)
    const root=panel.root
    host.append(root)
    const pick=root.querySelector('select[aria-label="Resident"]')
    for(const who of names){
      pick.value=who;pick.onchange()
      const search=root.querySelector('input[type=search]')
      search.value='hoodie';search.oninput()
      const card=root.querySelector('button[data-id=hoodie]')
      if(card.hidden)throw Error('Missing filtered hoodie')
      card.click()
      await wait(200)
      const save=[...root.querySelectorAll('button[data-en-label]')].find(b=>b.dataset.enLabel==='Apply outfit')
      if(!save||save.disabled)throw Error('Draft could not be applied')
      save.click()
      if(calls.at(-1)?.[2]!==who||!calls.at(-1)[3]?.look?.wear?.ids?.includes('hoodie'))throw Error('No hoodie in draft')
    }
    if(JSON.stringify(stub.s.cast)!==before||calls.length!==2)throw Error('Draft modified state before host approval')
    await wait(500)
    await report({panel:'passed',residents:names})
  }
  let cursor=0
  addEventListener('message',async e=>{
    if(e.source!==parent||e.data!=='capture')return
    try{
      const last=Math.min(cursor+24,shots.length)
      while(cursor<last){
        const spec=shots[cursor++]
        if(spec.panel)await panel()
        else await capture(spec)
      }
      parent.postMessage('done','*')
    }catch(e){await fail(e)}
  })
  parent.postMessage('ready','*')
}
init().catch(fail)
