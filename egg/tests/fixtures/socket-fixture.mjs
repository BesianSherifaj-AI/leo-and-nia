export async function socketFixture(run){
  const sockets=[],timers=new Map()
  let id=0
  const names=['fetch','WebSocket','setTimeout','clearTimeout','setInterval','clearInterval']
  const old=Object.fromEntries(names.map(k=>[k,globalThis[k]]))
  const timer=(fn,ms)=>{const key=++id;timers.set(key,{fn,ms});return key}
  const clear=key=>timers.delete(key)
  globalThis.fetch=async()=>({json:async()=>({url:'mock://room',role:'host'})})
  globalThis.WebSocket=class {
    sent=[];readyState=0
    constructor(){sockets.push(this)}
    send(value){this.sent.push(value)}
    open(){this.readyState=1;this.onopen?.()}
    close(){this.readyState=3;this.onclose?.()}
    packet(value){this.onmessage?.({data:JSON.stringify(value)})}
  }
  Object.assign(globalThis,{setTimeout:timer,setInterval:timer,clearTimeout:clear,clearInterval:clear})
  const turn=async()=>{for(let i=0;i<4;i++)await Promise.resolve()}
  const full=(line,time,engineId)=>line.packet({full:true,engineId,snap:{time,people:{},minds:{}}})
  function fire(ms){
    const [key,task]=[...timers].find(([,t])=>t.ms===ms)
    clear(key);task.fn()
  }
  async function retry(){
    fire(700);await turn()
    return sockets.at(-1)
  }
  try{await run({sockets,timers,turn,full,retry,fire})}
  finally{Object.assign(globalThis,old)}
}

