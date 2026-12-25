// Original tunes only. A small composer keeps every performance new and free of
// third-party recordings. Notes are [seconds, midi, seconds, velocity].
const major=[0,2,4,5,7,9,11],minor=[0,2,3,5,7,8,10],penta=[0,2,4,7,9]
const names={C:0,D:2,E:4,F:5,G:7,A:9,B:11}
const styles={
  calm:{bpm:74,scale:major,roots:[[0,4,5,3],[0,5,3,4],[3,4,2,5]],rest:.22,words:['Slow Window','Warm Floorboards','Late Light','Tea for Two']},
  happy:{bpm:116,scale:major,roots:[[0,3,4,0],[0,4,5,3],[0,5,1,4]],rest:.12,words:['Skipping Stones','Good Morning, Egg','Bright Side Up','Two Left Feet']},
  sad:{bpm:68,scale:minor,roots:[[0,5,2,6],[0,3,5,4],[0,6,5,4]],rest:.25,words:['Rain on the Shell','The Empty Lot','Letters to Nobody']},
  epic:{bpm:100,scale:minor,roots:[[0,5,2,6],[0,6,5,6],[0,2,5,4]],rest:.08,words:['Towers Rising','The Long Bridge','March of the Blocks']},
  dreamy:{bpm:84,scale:penta,roots:[[0,2,1,3],[0,3,2,1],[2,0,3,1]],rest:.18,words:['Aurora Lullaby','Glass Hills','Moon in the Telescope']}
}
export const styleNames=Object.keys(styles)
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
export function compose(style,random=Math.random){
  const t=styles[style]||styles.happy,pick=l=>l[Math.floor(random()*l.length)]
  const beat=60/(t.bpm*(.94+random()*.12)),tonic=57+Math.floor(random()*7),chords=pick(t.roots),n=t.scale.length
  const tone=d=>tonic+12*Math.floor(d/n)+t.scale[((d%n)+n)%n],out=[]
  // One short motif is stated, answered, varied and brought home.
  const rhythm=pick([[1,.5,.5,1,1],[.5,.5,1,.5,.5,1],[1.5,.5,1,1],[.5,.5,.5,.5,1,1],[1,1,.5,.5,1]])
  const steps=rhythm.map(()=>pick([-2,-1,-1,1,1,2]))
  let degree=n,bar=0
  for(const section of [0,1,0,2])for(let k=0;k<2;k++,bar++){
    const root=chords[bar%chords.length],start=bar*4*beat
    const triad=[root,root+2,root+4]
    // Left hand. Broken chords keep moving while the melody breathes.
    const pattern=section===2?[0,2,1,2,0,2,1,2]:[0,1,2,1]
    pattern.forEach((v,i)=>out.push([start+i*4*beat/pattern.length,tone(triad[v])-12,4*beat/pattern.length*.95,v?.34:.5]))
    let at=start
    const last=bar===7
    rhythm.forEach((len,i)=>{
      const strong=i===0||i===rhythm.length-1
      degree+=steps[i]*(section===1?-1:1)+(section===2&&i===1?2:0)
      degree=clamp(degree,n-2,2*n+1)
      if(strong){
        // Land on a chord tone at the edges of each bar.
        let best=degree,d=9
        for(let q=degree-2;q<=degree+2;q++){const e=Math.min(...triad.map(r=>Math.abs((((q-r)%n)+n)%n)));if(e*3+Math.abs(q-degree)<d){d=e*3+Math.abs(q-degree);best=q}}
        degree=best
      }
      if(last&&i===rhythm.length-1)degree=n
      if(strong||random()>t.rest)out.push([at,tone(degree),len*beat*.92,strong?.82:.68])
      at+=len*beat
    })
  }
  for(const q of [0,2,4,n])out.push([bar*4*beat,tone(q),2.2,.55])
  return {title:pick(t.words),notes:finish(out)}
}
const finish=list=>list.map(([t,p,d,v])=>[+t.toFixed(3),clamp(p,33,96),+clamp(d,.08,6).toFixed(3),+v.toFixed(2)]).sort((a,b)=>a[0]-b[0]).slice(0,420)
const midi=text=>{
  const m=/^([A-Ga-g])([#b♭♯]?)(-?\d)$/.exec(String(text).trim())
  if(!m)return null
  return names[m[1].toUpperCase()]+(m[2]==='#'||m[2]==='♯'?1:m[2]?-1:0)+12*(Number(m[3])+1)
}
// A model writes note names with beats and one chord per bar. Invalid notes are
// dropped, and fewer than eight usable ones means the tune is not accepted.
export function arrange(score){
  const beat=60/clamp(Number(score.bpm)||100,56,168),out=[]
  let at=0
  for(const item of (score.melody||[]).slice(0,96)){
    const [name,length]=String(item).trim().split(/[\s:]+/),len=clamp(Number(length)||1,.25,4),p=midi(name)
    if(p!==null)out.push([at*beat,clamp(p,55,91),len*beat*.93,.78])
    else if(!/^(r|rest|-)$/i.test(name))continue
    at+=len
    if(at*beat>26)break
  }
  if(out.length<8)throw Error('The melody was too short.')
  // A stuck model repeats one key. That is not a tune.
  const count={};for(const n of out)count[n[1]]=(count[n[1]]||0)+1
  if(Object.keys(count).length<4||Math.max(...Object.values(count))>out.length*.55)throw Error('The melody kept repeating one note.')
  const bars=Math.ceil(at/4),chords=(score.chords||[]).map(text=>{
    const m=/^([A-G])([#b]?)(m(?!aj)|min)?/.exec(String(text).trim())
    if(!m)return null
    const root=48+(names[m[1]]+(m[2]==='#'?1:m[2]?-1:0)+12)%12
    return [root,root+(m[3]?3:4),root+7]
  }).filter(Boolean)
  if(chords.length)for(let b=0;b<bars;b++){
    const c=chords[b%chords.length]
    ;[0,2,1,2].forEach((v,i)=>out.push([(b*4+i)*beat,c[v],beat*.95,v?.32:.46]))
  }
  return finish(out)
}
