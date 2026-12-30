const twiddleCache=new Map()
function twiddles(n){
  if(!twiddleCache.has(n)){const cos=new Float64Array(n/2),sin=new Float64Array(n/2);for(let i=0;i<n/2;i++){const a=2*Math.PI*i/n;cos[i]=Math.cos(a);sin[i]=Math.sin(a)}twiddleCache.set(n,[cos,sin])}
  return twiddleCache.get(n)
}
function fft(re,im,inverse=false){
  const n=re.length
  for(let i=1,j=0;i<n;i++){let bit=n>>1;while(j&bit){j^=bit;bit>>=1}j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
  const [cs,ss]=twiddles(n)
  for(let len=2;len<=n;len*=2){const half=len>>1,step=n/len;for(let base=0;base<n;base+=len)for(let j=0;j<half;j++){const k=j*step,c=cs[k],s=(inverse?1:-1)*ss[k],u=base+j,v=u+half,tr=re[v]*c-im[v]*s,ti=re[v]*s+im[v]*c;re[v]=re[u]-tr;im[v]=im[u]-ti;re[u]+=tr;im[u]+=ti}}
  if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n}
}
export function compare(ref,mic,rate=16000){
  if(!ref||!mic||ref.length!==mic.length)return null
  let er=0,em=0;for(let i=0;i<ref.length;i++){if(!Number.isFinite(ref[i])||!Number.isFinite(mic[i]))return null;er+=ref[i]*ref[i];em+=mic[i]*mic[i]}
  const len=ref.length;if(Math.sqrt(er/len)<1e-5||Math.sqrt(em/len)<1e-5)return null
  let n=1;while(n<2*len)n*=2
  const pr=new Float64Array(n),pi=new Float64Array(n),qr=new Float64Array(n),qi=new Float64Array(n)
  pr.set(ref);qr.set(mic);fft(pr,pi);fft(qr,qi)
  for(let i=0;i<n;i++){const hz=Math.min(i,n-i)*rate/n;if(hz<=200||hz>=6000){pr[i]=pi[i]=0;continue}const r=qr[i]*pr[i]+qi[i]*pi[i],im=qi[i]*pr[i]-qr[i]*pi[i],den=Math.hypot(qr[i],qi[i])*Math.hypot(pr[i],pi[i])+1e-9;pr[i]=r/den;pi[i]=im/den}
  fft(pr,pi,true)
  const low=Math.ceil(-.05*rate),high=Math.floor(.8*rate),samples=[]
  for(let lag=low;lag<=high;lag++)samples.push([lag,pr[(n+lag)%n]])
  let best=samples[0]
  for(const row of samples)if(Math.abs(row[1])>Math.abs(best[1]))best=row
  const rest=samples.filter(([lag])=>Math.abs(lag-best[0])>40).map(row=>row[1])
  const avg=rest.reduce((a,b)=>a+b,0)/rest.length
  const sd=Math.sqrt(rest.reduce((a,b)=>a+(b-avg)**2,0)/rest.length)
  return {peak:sd?Math.abs(best[1])/sd:0,lag:best[0]*1000/rate}
}
export function createRoomJudge(){
  let results=[],calm=0,state={clear:false,found:false,delay:0,windows:0}
  return {get state(){return {...state}},add(result){if(result===null)return {...state};results.push(result);if(results.length>5)results.shift();const hit=result.peak>15||results.filter(x=>x.peak>6&&Math.abs(x.lag-result.lag)<=3).length>=2
    let next={...state,windows:state.windows+1};if(hit){calm=0;next={...next,clear:false,found:true,delay:Math.max(0,result.lag)}}else if(++calm>=6){next={...next,clear:true,found:false}}
    state=next;return {...state}},reset(){results=[];calm=0;state={clear:false,found:false,delay:0,windows:0}}}
}
export function createRoomCheck({sound,change=()=>{},media=()=>navigator.mediaDevices,makeContext=options=>new AudioContext(options),makeNode=(ctx,name,options)=>new AudioWorkletNode(ctx,name,options),makeWorker=()=>new Worker(new URL('./microom-worker.js',import.meta.url),{type:'module'}),setTimer=setTimeout,clearTimer=clearTimeout}){
  const judge=createRoomJudge();let generation=0,stream,context,node,worker,rawSource,gameSource,timer,busy=false,stopped=true
  const publish=next=>{const old=judge.state;const value=judge.add(next);if(value.clear!==old.clear||value.found!==old.found||Math.abs(value.delay-old.delay)>5)change(value)}
  async function start(){const own=++generation;stopped=false;busy=false;try{
    await release()
    if(stopped||own!==generation)return
    worker=makeWorker();worker.onerror=()=>{busy=false};worker.onmessage=({data})=>{busy=false;if(!stopped&&own===generation)publish(data)}
    stream=await media().getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}})
    if(stopped||own!==generation){stream.getTracks().forEach(t=>t.stop());return}
    context=makeContext({sampleRate:16000});context.resume?.()?.catch?.(()=>{});await context.audioWorklet.addModule('/mic-room.js');if(stopped||own!==generation)return
    rawSource=context.createMediaStreamSource(stream);node=makeNode(context,'mic-room',{numberOfInputs:2,numberOfOutputs:1,outputChannelCount:[1]});rawSource.connect(node,0,1);node.connect(context.destination)
    stream.getAudioTracks?.()[0]?.addEventListener?.('ended',()=>{if(own===generation){stop();reset() }},{once:true})
    node.port.onmessage=({data})=>{if(!busy&&!stopped){busy=true;worker.postMessage(data,[data.ref.buffer,data.mic.buffer])}}
    connectSound();timer=setTimer(poll,2000)
  }catch{if(own===generation){await release();judge.reset();change(judge.state)}}}
  function connectSound(){if(!node||gameSource)return;const s=sound();if(s){gameSource=context.createMediaStreamSource(s);gameSource.connect(node,0,0)}}
  function poll(){if(stopped)return;connectSound();timer=setTimer(poll,2000)}
  async function release(){if(timer)clearTimer(timer);timer=null;node?.disconnect();rawSource?.disconnect();gameSource?.disconnect();node=null;rawSource=null;gameSource=null;stream?.getTracks?.().forEach(t=>t.stop());stream=null;worker?.terminate();worker=null;const old=context;context=null;try{await old?.close()}catch{}}
  async function stop(){stopped=true;generation++;await release()}
  function reset(){judge.reset();change(judge.state)}
  return {start,stop,reset,get state(){return judge.state}}
}
