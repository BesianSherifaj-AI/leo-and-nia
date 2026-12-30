// Record an observation only. No retry, substitution or inferred intention.
const examples={
  walk:'walk and sidestep go in a straight line. go finds the way around things, e.g. {"do":"go","to":"pond"}.',
  phone:'Read the current display. With a free hand: phone "take", then "messages" or "world" to list IDs.',
  world:'World uses metres. List with phone "world", then "select ID" before a move.',
  code:'run takes Python source, e.g. print(2+3). Check the reported line and current output.',
  replace:'Match oldText exactly once. Or use {"do":"edit lines","name":"3","program":"print(5)"} and then run.',
  'edit lines':'name is a line number or range, e.g. "3-5". program contains only the replacement lines.',
  key:'Test a running picture program with {"do":"key","name":"left"}. Read its frame count and error.',
  'open app':'To inspect a window, omit program, e.g. {"do":"open app","name":"workshop"}.',
  workshop:'A refused sheet is kept and shown with line numbers. Sheet "revise; 3 NEW TEXT" changes line 3, "revise; 3" deletes it, "revise; + NEW TEXT" adds a line.',
  model:'model inspect reads the last draft. model build takes shape code, e.g. box(3,2,1) in centimetres. Sweep needs 2D profile points then a 3D path, e.g. [[0,0,0],[0,2,0]].',
  'model print':'Use only the library id in name, e.g. "a1". Check queued and placed copies before printing again.',
  games:'The games window shows the display. Execute Python with {"do":"run","program":"print(2+3)"}, then inspect the result.',
  blocks:'Check the site and support below the cell. Use local block coordinates, e.g. [0,0,0] at ground level.',
  site:'Read the site first. A placement uses inclusive block corners, e.g. from [0,0,0] to [0,0,0].',
  'site program':'The calls: fill("stone", x1,y1,z1, x2,y2,z2) with both corners included, clear(x1,y1,z1, x2,y2,z2), place("stone", x,y,z).',
  music:'Use action inspect for a draft. In ABC, M:3/4 sets metre, Q:96 sets tempo. Put swing in a separate JSON field.',
  draw:'A mark on the 150 × 100 sheet looks like {"d":"M10 10L20 20"}. Check the existing marks before adding more.',
  drive:'While driving, {"do":"drive","command":"stop"} brakes before getting off. Check your seat and the road.',
  wear:'Choose a listed outfit, e.g. {"do":"wear","outfit":"casual"}.',
  material:'help material lists the fields.',
  nap:'Sleep is {"do":"start","activity":"sleep","minutes":3}, with target here, bench or floor.',
  rest:'Resting awake is no sleep. Sleep is {"do":"start","activity":"sleep","minutes":3}.',
  control:'Use the exact thing and part IDs in Machine inputs. A released button has value 0.'
}
export function refused(a,tool,reason){
  const text=String(reason||'No result was returned.').slice(0,500)
  const prior=a.refusal
  const count=prior?.tool===tool&&prior.text===text?prior.count+1:1
  a.refusal={tool,text,count}
  a.refusals=(a.refusals||0)+1
  const repeated=count>1?' Same answer as before, tried '+count+' times.':''
  const topic=tool==='site'&&text.startsWith('Your program stopped')?'site program':tool==='sidestep'?'walk':tool
  // Where the reason names the way out, a general hint would only lead away from it.
  const example=/another name of your own/.test(text)?'':Object.hasOwn(examples,topic)?examples[topic]:'Check the current targets and limits, e.g. wait "help '+tool+'".'
  return (text+repeated+' '+example).trim()
}

// Async worker errors arrive after the command is issued. Count once per
// submitted edit, even if the resident rereads it or asks for help.
export function computerReceipt(a,monitor){
  if(a.errorTurn===a.turn||!a.log.length)return
  a.errorTurn=a.turn
  // frame() runs after the command. What happened there belongs to this result.
  if(monitor&&!a.computerError&&['run','key','mouse'].includes(a.lastCommand)&&(monitor.running||monitor.error)){
    const last=a.log.at(-1),n=monitor.frames,frames=n+(n===1?' frame':' frames')
    if(monitor.error){
      a.computerError=(a.lastCommand==='run'?'The program started and stopped':'The program has stopped')+' after '+frames+'. '+monitor.error
      a.log[a.log.length-1]=a.computerError
    }else if(a.lastCommand==='run'){
      const keys=monitor.reads||[]
      a.log[a.log.length-1]=last.replace(/^It ran\./,'It is running, '+frames+' so far without an error.'+(keys.length?' It reads '+(keys.length>1?'the keys ':'the key ')+keys.join(', ')+'.':''))
    }else if(a.lastCommand==='key'&&a.pressed){
      const seen=n-a.pressed.frames,changed=(monitor.visual||0)-(a.pressed.visual||0)
      a.log[a.log.length-1]='Pressed '+a.pressed.key+'. The picture changed '+changed+' times in the '+seen+' frames since.'+((monitor.reads||[]).length?' The program reads '+monitor.reads.join(', ')+'.':'')
    }
  }
  delete a.pressed
  if(!a.computerError){
    const last=a.log.at(-1)
    const same=a.lastResult===last&&a.previousCommand===a.lastCommand
    a.previousCommand=a.lastCommand;a.lastResult=last.slice(0,450)
    // Changing windows in turn looks like progress from inside. Count it for them.
    const opened=a.lastCommand==='open app'&&/^Opened ([\w -]+)\./.exec(last)
    a.windows=opened?[...(a.windows||[]),opened[1]].slice(-12):[]
    if(a.windows.length>2&&!same)a.log[a.log.length-1]=last+' You have only changed windows '+a.windows.length+' times in a row ('+a.windows.slice(-4).join(', ')+'). Nothing was run, measured or built in that time.'
    a.sameResult=same?a.sameResult+1:1
    if(same)a.log[a.log.length-1]=last+' Same result '+a.sameResult+' times, nothing has changed in between.'+(a.lastCommand==='open app'?' Opening a window alone runs nothing.':'')
    return
  }
  const op=a.lastCommand||'code'
  const tool=op==='open app'&&['games','workshop','model'].includes(a.lastApp)?a.lastApp:
    Object.hasOwn(examples,op)?op:op.startsWith('model ')?'model':'code'
  const result=a.log.at(-1)||a.computerError
  a.log[a.log.length-1]=refused(a,tool,result)
}

// Read the actual queue. Another print is another copy, even at the same point.
export function printStatus(s,n){
  const queued=(s.prints||[]).filter(j=>j.by===n&&j.layers).map(j=>({
    job:j.id,ref:j.list?.[0]?.f?.ref,x:j.x,z:j.z,layers:j.layers,
    layersDone:Math.floor(j.layers*(j.elapsed||0)/j.seconds)
  }))
  const placed=(s.forms||[]).filter(f=>f.shape==='custom'&&f.by===n).slice(-5)
    .map(({id,ref,x,z})=>({id,ref,x,z}))
  if(queued.length||placed.length)return {queued,placed,
    info:'Print submits a new copy each time. Queued jobs continue when you wait or leave. Placed lists your latest objects.'}
}

// Test the triangles themselves. A single layer can contain several separate
// solids, and overlapping height ranges alone cannot prove contact.
export async function modelSeparation(model){
  if(!model?.parts?.length)return
  const {unpack}=await import('./modellerMesh.js')
  const spans=[],gaps=[]
  for(const part of model.parts){
    const {p,ix}=unpack(part)
    for(let i=0;i<ix.length;i+=3){
      const a=p[3*ix[i]+1],b=p[3*ix[i+1]+1],c=p[3*ix[i+2]+1]
      spans.push([Math.min(a,b,c),Math.max(a,b,c)])
    }
  }
  spans.sort((a,b)=>a[0]-b[0])
  let top=spans[0]?.[1]
  for(const [lo,hi] of spans){
    if(lo-top>0.01)gaps.push(top.toFixed(2)+' to '+lo.toFixed(2))
    if(gaps.length===3)break
    top=Math.max(top,hi)
  }
  if(gaps.length)return 'Last successful mesh: no triangle in ANY layer bridges these gaps (Y, cm): '+gaps.join(', ')+'. A cylinder of height h spans -h/2 to +h/2 before moving. Are the gaps intentional?'
}
// The plain fact after a turn that held only a note, a lesson or a plan. The next step stays theirs.
export const unmade={
  stroke:'Nothing was drawn. The sheet looks as it did before. Marks come only from strokes.',
  phrase:'No music was written or played.',
  blocks:'No blocks were placed.',
  site:'Nothing was built or removed. A note opens no help page, {"wait":"help power"} does.',
  moves:'You did not move.',
  code:'Nothing ran, and no part was changed.',
  invent:'No gadget was made.',
  act:'No step was carried out.'
}
