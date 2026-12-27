// The capture context resamples to 16 kHz before this processor.
class MicPCM extends AudioWorkletProcessor {
  constructor(options){
    super()
    this.bytes=options?.processorOptions?.samples===2048?4096:8192
    this.frame=new ArrayBuffer(this.bytes)
    this.view=new DataView(this.frame)
    this.at=0
    this.generation=0
    this.port.onmessage=({data})=>{
      this.generation=data
      this.at=0
    }
  }
  process(inputs){
    const channel=inputs[0]?.[0]
    for(let i=0;i<(channel?.length||0);i++){
      const sample=channel[i]
      this.view.setInt16(this.at,Math.max(-32768,Math.min(32767,sample*32768)),true)
      this.at+=2
      if(this.at===this.frame.byteLength){
        const end=typeof currentTime==='number'?currentTime+(i+1)/sampleRate:undefined
        this.port.postMessage({generation:this.generation,pcm:this.frame,end},[this.frame])
        this.frame=new ArrayBuffer(this.bytes)
        this.view=new DataView(this.frame)
        this.at=0
      }
    }
    return true
  }
}
registerProcessor('mic-pcm',MicPCM)
