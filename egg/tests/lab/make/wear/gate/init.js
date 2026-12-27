// Keep /live, its camera and frame callback intact. Supply only a synthetic
// local snapshot and an explicit frame clock for repeatable stills.
window.WebSocket=class {
  constructor(url){
    if(url!=='local-fixture')throw Error('Unexpected socket')
    window.gateSocket=this
    this.readyState=1
    setTimeout(()=>this.onopen(),0)
  }
  send(){}
  close(){}
}
const raf=requestAnimationFrame.bind(window)
window.requestAnimationFrame=fn=>{
  if(fn.name==='frame' && (window.gateFrame===fn || String(fn).includes('room.view()'))){
    window.gateFrame=fn
    return 0
  }
  return raf(fn)
}
