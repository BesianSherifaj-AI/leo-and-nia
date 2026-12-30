class MicRoom extends AudioWorkletProcessor {
  constructor(){super();this.ref=new Float32Array(32000);this.mic=new Float32Array(32000);this.at=0;this.blocks=0;this.loud=0}
  process(inputs){
    const game=inputs[0],mic=inputs[1]
    const size=game?.[0]?.length||mic?.[0]?.length||128
    for(let i=0;i<size;i++){
      const g=game?.[0]?.[i]||0,m=mic?.[0]?.[i]||0
      this.ref[this.at]=g;this.mic[this.at]=m;this.at++
      if(this.at%160===0){let sum=0;for(let j=this.at-160;j<this.at;j++)sum+=this.ref[j]*this.ref[j];this.blocks++;if(Math.sqrt(sum/160)>.01)this.loud++}
      if(this.at===32000){if(this.loud>=80){const ref=this.ref,mic=this.mic;this.port.postMessage({ref,mic},[ref.buffer,mic.buffer])}this.ref=new Float32Array(32000);this.mic=new Float32Array(32000);this.at=0;this.blocks=0;this.loud=0}
    }
    return true
  }
}
registerProcessor('mic-room',MicRoom)
