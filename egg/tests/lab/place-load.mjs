// Deliberately dense synthetic load. No save files, minds or persistent world involved.
import {spawnThing,gadgets} from '../../web/kits.js'
import {key} from '../../web/grid.js'
export default function(s,{room}={}){
  for(let y=0;y<10;y++)for(let x=-80;x<20;x++)for(let z=-85;z<-25;z++)
    s.grid.cells[key(x,y,z)]=[y===9?'wood':'stone',0,0,0]
  for(let i=0;i<400;i++){
    const x=-32+(i%20)*1.25,z=-28+Math.floor(i/20)*.74
    const t=spawnThing(s,gadgets['foam blaster'],{x,z,y:5.2},i*.17)
    s.items[t.id].y=5.2
  }
  if(!room)return
  window.placeLoad=async()=>{
    const {blocks,models}=room.decor.wild,draw=[]
    for(let i=0;i<550&&(blocks.waiting||models.size+(models.batched||0)<400);i++){
      await new Promise(requestAnimationFrame)
      const start=performance.now();window.lab.step(0);draw.push(performance.now()-start)
    }
    draw.sort((a,b)=>a-b)
    const frames=[]
    for(let i=0;i<91;i++){frames.push(await new Promise(requestAnimationFrame));window.lab.step(0)}
    const intervals=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b)
    return {fps:90000/(frames[90]-frames[0]),frameP95:intervals[85],frameMax:intervals.at(-1),blocks:blocks.size,pending:blocks.waiting,things:models.size+(models.batched||0),instanced:models.batched,slices:draw.length,loadingP95:draw[Math.floor(draw.length*.95)],max:draw.at(-1),steady:await window.lab.speed(120),calls:window.lab.info().calls}
  }
}
