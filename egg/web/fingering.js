// Dimensions are metres in each instrument's frame. +X is the player's right,
// +Z is toward the player at a keyboard. A guitar's soundboard faces out.
const black=m=>[1,3,6,8,10].includes(m%12)
const layoutsFor=(label,min,max,home,jumpSpeed,portable=false)=>({label,min,max,home,jumpSpeed,portable,notes:{}})
export const layouts={
  piano:layoutsFor('Upright piano',21,108,[-5.45,0,.9,Math.PI/2],2.6),
  guitar:layoutsFor('Steel-string acoustic',40,83,[-5.89,.354,2.005,1.9,-Math.PI/2],2,true),
  bass:layoutsFor('Four-string bass',28,67,[-5.73,.354,2.438,1.975,-Math.PI/2],2,true),
  accordion:layoutsFor('Piano accordion',53,89,[-5.48,0,2.955,2.07],1.9,true),
  drums:layoutsFor('Compact drum kit',35,51,[-4.267,0,4.522,2.38],5.8),
  marimba:layoutsFor('Three octave marimba',48,84,[-5.00,0,3.71,2.21],4.8),
  synth:layoutsFor('Compact synthesizer',48,84,[-1.19,0,6.16,2.906],2.6,true),
  clap:layoutsFor('Clap',0,127,[0,0,0,0],4),
  voice:layoutsFor('Voice',0,127,[0,0,0,0],1)
}
for(const id of ['piano','synth','accordion','marimba']){
  const l=layouts[id],step=l.step={piano:.0235,synth:.021,accordion:.019,marimba:.043}[id]
  let i=0
  for(let m=l.min;m<=l.max;m++)if(!black(m))i++
  l.width=i*step
  let x=-l.width/2
  for(let m=l.min;m<=l.max;m++){
    const b=black(m),k=b?x:x+step/2
    const at=id==='marimba'?[k,b?.95:.91,b?-.105:.115]:
      id==='accordion'?[.202+(b?-.023:.014),.716-k,.148+(b?.012:0)]:
      id==='synth'?[k,.86+(b?.011:0),b?.04:.103]:[k,.776+(b?.013:0),b?.167:.242]
    l.notes[m]=[{at,key:m-l.min+1,black:b}]
    if(!b)x+=step
  }
}
for(const id of ['guitar','bass']){
  const l=layouts[id],bass=id==='bass',tuning=l.tuning=bass?[28,33,38,43]:[40,45,50,55,59,64]
  l.scale=bass?.864:.648
  l.bridge=bass?.15:.145
  l.spacing=bass?.013:.0087
  l.frets=bass?24:19
  for(let i=0;i<tuning.length;i++)for(let fret=0;fret<=l.frets;fret++){
    const m=tuning[i]+fret,x=l.bridge-l.scale*2**(-Math.max(0,fret-.26)/12)
    const y=(tuning.length/2-.5-i)*l.spacing
    ;(l.notes[m]??=[]).push({string:tuning.length-i,fret,at:[x,y,.065],pluck:[.05,y,.065]})
  }
}
const pads={
  kick:[0,.07,.26],snare:[-.23,.67,.17],hat:[-.45,.88,.04],
  low:[.33,.62,.02],high:[.085,.81,-.12],crash:[-.32,1.12,-.25],ride:[.38,1.04,-.2]
}
for(const [pad,keys] of Object.entries({kick:[35,36],snare:[37,38,39,40],hat:[42,44,46],low:[41,43,45],high:[47,48,50],crash:[49],ride:[51]}))
  for(const m of keys)layouts.drums.notes[m]=[{pad,at:pads[pad]}]

const sides=['left','right']
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
export function jumpTime(id,a,b){
  return Math.max(0,dist(a,b)-(id==='drums'||id==='marimba'?0:.12))/layouts[id].jumpSpeed
}
// Pick a split that preserves held fingers and the requested hand. A warning
// never changes a note's duration, removes a key or transposes the music.
export function fingering(notes){
  const targets=[],issues=[],groups=new Map()
  for(let i=0;i<notes.length;i++){
    const [t,midi,d,,instrument='piano',voice='1',o={}]=notes[i],by=o.by||'',layout=layouts[instrument]
    if(o.count)continue
    if(o.studio||o.count)continue
    const key=JSON.stringify([by,instrument])
    if(!layout||!Number.isInteger(midi)||midi<layout.min||midi>layout.max){
      issues.push(instrument+' at '+t+'s: '+midi+' outside '+(layout?layout.min+' to '+layout.max:'known instruments'))
      continue
    }
    if(instrument==='voice')continue
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push({i,t,midi,d,instrument,voice,by,hand:o.hand})
  }
  for(const rows of groups.values()){
    rows.sort((a,b)=>a.t-b.t||a.midi-b.midi)
    const id=rows[0].instrument,l=layouts[id],last={}
    let held=[]
    for(let i=0;i<rows.length;){
      const start=i,t=rows[i].t
      while(i<rows.length&&rows[i].t-t<.0001)i++
      const chord=rows.slice(start,i),warn=why=>issues.push(id+' at '+(+t.toFixed(3))+'s: '+why)
      held=held.filter(q=>q.t+q.d>t+.0001)
      const add=(r,pos,hand,finger,role)=>{
        const q={...r,...pos,hand,finger,role}
        if(!last[hand]||last[hand].t!==t){
          const prev=last[hand],need=prev?jumpTime(id,prev.at,q.at):0
          if(prev&&t-prev.t+.004<need)warn(hand+' jump needs '+Math.ceil(1000*need)+' ms')
          last[hand]=q
        }
        targets.push(q)
        return q
      }
      if(id==='clap'){
        for(const hand of sides)add(chord[0],{at:[hand==='left'?-.015:.015,1.18,-.32]},hand,3,'clap')
      }else if(l.tuning){
        const used=new Set(held.map(q=>q.string)),frets=held.map(q=>q.fret).filter(Boolean)
        for(const row of chord){
          const options=l.notes[row.midi].filter(o=>!used.has(o.string)).sort((a,b)=>a.fret-b.fret)
          const pos=options.find(o=>!o.fret||!frets.length||Math.max(...frets,o.fret)-Math.min(...frets,o.fret)<=4)
          if(!pos){warn('no free string within a four-fret stretch for '+row.midi);continue}
          used.add(pos.string)
          if(pos.fret)frets.push(pos.fret)
          const picked=add(row,{...pos,at:pos.pluck},'right',pos.string>=4?1:5-pos.string,'pluck')
          held.push(picked)
          if(pos.fret)add(row,pos,'left',Math.min(5,2+pos.fret-Math.min(...frets)),'fret')
        }
      }else if(id==='drums'||id==='marimba'){
        const used=new Set()
        for(const row of chord){
          const pos=l.notes[row.midi][0]
          let hand=pos.pad==='kick'?'foot':row.hand|| (pos.at[0]<0?'left':'right')
          if(used.has(hand)&&!row.hand&&hand!=='foot')hand=hand==='left'?'right':'left'
          if(used.has(hand)){warn('too many strikes for '+hand);continue}
          used.add(hand);add(row,pos,hand,3,'strike')
        }
      }else{
        if(chord.length+held.length>10){warn('more than ten keys at once');continue}
        let best=null,cost=Infinity
        for(let k=0;k<=chord.length;k++){
          if(id==='accordion'&&k)continue
          const halves=[chord.slice(0,k),chord.slice(k)]
          let score=0
          for(let j=0;j<2;j++){
            const hand=sides[j],part=halves[j],all=[...held.filter(q=>q.hand===hand),...part]
            if(part.some(q=>q.hand&&q.hand!==hand)||all.length>5){score=Infinity;break}
            if(!all.length)continue
            const keys=all.map(q=>l.notes[q.midi][0].at)
            if(keys.some(a=>keys.some(b=>dist(a,b)>.214))){score=Infinity;break}
            const mid=keys.reduce((s,k)=>s+k[0],0)/keys.length
            score+=part.length*Math.abs(mid-(j?.135:-.135))
            if(part.length&&last[hand])score+=Math.abs(last[hand].at[0]-mid)
          }
          if(score<cost){best=halves;cost=score}
        }
        if(!best){warn('cannot reach these keys with the available hands');continue}
        for(let j=0;j<2;j++){
          const hand=sides[j],free=[1,2,3,4,5].filter(f=>!held.some(q=>q.hand===hand&&q.finger===f))
          if(!j)free.reverse()
          const a=best[j]
          for(let n=0;n<a.length;n++){
            const f=free[Math.round((free.length-1)*(a.length===1?.5:n/(a.length-1)))]
            held.push(add(a[n],l.notes[a[n].midi][0],hand,f,'key'))
          }
        }
      }
    }
  }
  return {targets,issues}
}

// The renderer and hand rig use this same transform. Euler order YXZ.
export function placement(s,id,by){
  const item=s.instruments?.[id],l=layouts[id]
  const p=s.people?.[id==='clap'?by:item?.by]
  if(p&&(l.portable||id==='clap')){
    const f=id==='clap'?0:id==='synth'?.39:.26
    const height={guitar:1,bass:1,accordion:.39,synth:.052,clap:0}[id]
    const string=!!l.tuning
    return [p.x+Math.sin(p.yaw)*f,p.y+height-(p.crouch||0),p.z-Math.cos(p.yaw)*f,
      -p.yaw+(string||id==='accordion'?Math.PI:0),string?.23:0,string||id==='accordion'?-1:1]
  }
  if(item&&Number.isFinite(item.x)&&Number.isFinite(item.z))return [item.x,item.y||0,item.z,item.yaw||0,0]
  return l.home
}
export const pianoStool={depth:.69,width:.70,halfDepth:.1625,stand:.355}
export function pianoReady(s={},lateral=0){
  const at=placement(s,'piano'),p=worldPoint([lateral,0,pianoStool.stand],at)
  return {...p,yaw:-at[3]}
}
export function worldPoint([x,y,z],[px,py,pz,yaw,roll=0,mirror=1]){
  x*=mirror
  const r=x*Math.cos(roll)-y*Math.sin(roll)
  return {x:px+r*Math.cos(yaw)+z*Math.sin(yaw),y:py+x*Math.sin(roll)+y*Math.cos(roll),z:pz-r*Math.sin(yaw)+z*Math.cos(yaw)}
}
const cache=new WeakMap()
export function playingFingers(s,n){
  const tune=s.tune
  if(!tune||tune.over||tune.studio||!tune.notes)return []
  if(tune.by!==n&&!tune.players?.includes(n))return []
  let players=cache.get(tune.notes)
  if(!players){
    players=new Map()
    for(const q of fingering(tune.notes).targets){
      const name=q.by||tune.by
      if(!players.has(name))players.set(name,[])
      players.get(name).push(q)
    }
    for(const group of players.values())group.sort((a,b)=>a.t-b.t)
    cache.set(tune.notes,players)
  }
  const now=s.time-tune.at,out=[]
  for(const q of players.get(n)||[]){
    if(q.t>now+.115)break
    const elapsed=now-q.t,d=q.role==='strike'||q.role==='pluck'?Math.min(.09,q.d):q.d
    if(elapsed<-.115||elapsed>d+.065)continue
    const down=Math.max(0,Math.min(1,elapsed/.022+1,1+(d-elapsed)/.05))
    const point=worldPoint(q.at,placement(s,q.instrument,n))
    point.y+=.045-down*(q.role==='key'?.054:.045)
    out.push({...q,point,down})
  }
  return out
}
export function playingHands(s,n){
  const active=playingFingers(s,n),hands={},p=s.people[n]
  for(const side of sides){
    const a=active.filter(q=>q.hand===side)
    if(!a.length)continue
    const hand={x:0,y:0,z:0}
    let total=0
    for(const q of a){
      const w=.05+q.down
      total+=w
      for(const k of ['x','y','z'])hand[k]+=q.point[k]*w
    }
    const keys=a[0].role==='key'&&a[0].instrument!=='accordion'
    const yaw=keys?placement(s,a[0].instrument,n)[3]:-p.yaw
    // Palm-to-pad distances measured on the two bind meshes, in the
    // playing curl. A cast member scales the same skeleton uniformly.
    const look=s.cast?.[n]?.look||{}
    const small=look.body?look.body==='woman':n==='Nia'||(n!=='Leo'&&['long','bun','bob','curly'].includes(look.style))
    const scale=(look.size||1)*(small?.887:1)
    const reach=keys?.114*scale:.076
    hands[side]={x:hand.x/total+reach*Math.sin(yaw),y:hand.y/total+(keys?.062*scale:.052),z:hand.z/total+reach*Math.cos(yaw)}
  }
  return hands
}
// Preserve the limb solver's measured palm centre. Orient only a playing
// hand, and let the selected digits articulate independently of the wrist.
const digits=['thumb','index','middle','ring','pinky']
export function applyMusicPose(s,n,side,h){
  if(h.musicAim)delete h.musicAim
  const tune=s.tune
  if(!tune||tune.over||tune.studio||(tune.by!==n&&!tune.players?.includes(n)))return
  const actor=s.people?.[n]
  if(!actor||actor.asleep||actor.away||actor.action&&!['perform','idle'].includes(actor.action.op))return
  const a=playingFingers(s,n).filter(q=>q.hand===side&&q.role==='key'&&q.instrument!=='accordion')
  if(!a.length)return
  const yaw=placement(s,a[0].instrument,n)[3]
  h.musicAim={x:-Math.sin(yaw),y:0,z:-Math.cos(yaw)}
  h.normal={x:0,y:-1,z:0}
  h.spread=.22
  for(let j=0;j<5;j++){
    const q=a.find(q=>q.finger===j+1)
    h.curl[digits[j]]=q ? .17+.14*q.down : j===0?.06:.16
  }
}
