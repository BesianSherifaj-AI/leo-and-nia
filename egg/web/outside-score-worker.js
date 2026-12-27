self.onmessage=({data})=>{
  const {id,red,blue,goal}=data,c=new OffscreenCanvas(512,192).getContext('2d')
  c.fillStyle='#222c29';c.fillRect(0,0,512,192);c.textAlign='center';c.textBaseline='middle'
  for(const u of [44,296]){
    c.fillStyle='#131c1a';c.beginPath();c.roundRect(u,14,172,164,11);c.fill()
    c.strokeStyle='#6d715c';c.lineWidth=2;c.stroke()
    c.fillStyle='#343a30';c.fillRect(u,95,172,2)
  }
  c.font='600 125px Georgia,sans-serif';c.fillStyle='#edac84';c.fillText(red,130,104);c.fillStyle='#a7ccda';c.fillText(blue,382,104);c.fillStyle='#fff6df';c.font='600 40px "Segoe UI",sans-serif';c.fillText(goal?'GOAL':':',256,100)
  const bitmap=c.canvas.transferToImageBitmap()
  self.postMessage({id,bitmap},[bitmap])
}
