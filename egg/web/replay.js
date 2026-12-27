import {between} from './remote.js'

// Keep only moving public fields. Terrain, large documents and audio are live-only.
export function replayBuffer(){
  let samples=[],clip=[],start=0,last=-Infinity,serial
  function clear(){samples=[];clip=[];last=-Infinity}
  return {
    get active(){return clip.length>1},
    get size(){return samples.length},
    update(s,now,program){
      if(program.screen!=='live'){if(samples.length||clip.length)clear();serial=program.replay;return s}
      if(serial!==program.replay){
        if(serial!==undefined&&samples.length>1){clip=samples.slice();start=now}
        serial=program.replay
      }
      if(now-last>=80){
        last=now
        const {people,items,time,caption,minds}=s
        samples.push({now,people,items,time,caption,minds})
        while(samples.length>101||samples[0].now<now-8000)samples.shift()
      }
      if(!clip.length)return s
      const t=clip[0].now+Math.max(0,now-start)
      if(t>=clip.at(-1).now){clip=[];return s}
      const i=clip.findIndex(x=>x.now>t),a=clip[i-1],b=clip[i]
      return {...s,...between(a,b,(t-a.now)/(b.now-a.now)),gear:s.gear,minds:a.minds}
    },
    clear
  }
}

