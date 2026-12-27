// The capture context resamples to 16 kHz before this processor.
class MicPCM extends AudioWorkletProcessor {
  constructor(){
    super()
    this.frame=new ArrayBuffer(8192)
    this.view=new DataView(this.frame)
    this.at=0
    this.generation=0
    this.port.onmessage=({data})=>{
      this.generation=data
      this.at=0
    }
  }
  process(inputs){
    for(const sample of inputs[0]?.[0]||[]){
      this.view.setInt16(this.at,Math.max(-32768,Math.min(32767,sample*32768)),true)
      this.at+=2
      if(this.at===this.frame.byteLength){
        this.port.postMessage({generation:this.generation,pcm:this.frame},[this.frame])
        this.frame=new ArrayBuffer(8192)
        this.view=new DataView(this.frame)
        this.at=0
      }
    }
    return true
  }
}
registerProcessor('mic-pcm',MicPCM)
