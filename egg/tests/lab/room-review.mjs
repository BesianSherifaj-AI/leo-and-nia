// Static lighting fixtures. Only imported by tests/lab/room.html?series=...
// @0,1,2,3 selects successive named cameras without moving the world.
export const views={
  room:[[0,1.88,5.68],[0,1.13,0],56],
  table:[[1.93,1.26,2.54],[3.42,.87,1.02],43],
  board:[[-.65,1.52,-.75],[0,1.45,-4.1],51],
  piano:[[-3.78,1.35,1.6],[-5.36,.93,.91],47],
  computer:[[-4.38,1.37,-.77],[-5.88,1.08,-1.14],45],
  kitchen:[[1.85,1.42,3.82],[3.22,.98,5.24],47],
  people:[[0,1.57,1.83],[0,1.37,.15],40],
  window:[[-3.84,1.57,3.55],[-3.84,1.51,2.35],40],
  dusk:[[10.7,3.15,18.75],[0,2.92,0],36,'Valley'],
  meadow:[[10.6,4.45,17.1],[0,2.89,0],39,'Valley'],
  village:[[.7,8.4,14.6],[10,2.6,30.7],48],
  glass:[[5.57,2.76,-.24],[6.47,4.38,-.6],54],
  stage:[[0,1.6,12.3],[0,1.05,9.2],42,'Stage']
}
// Deterministic sub-pixel camera and sun movement. Photometric check only,
// never include synchronous pixel reads in the timing sample.
export async function sweep(room,s,Vector3){
  const {gl}=room.picture,w=gl.domElement.width,h=gl.domElement.height
  const ctx=gl.getContext(),pixels=new Uint8Array(w*h*4)
  let min=Infinity,max=-Infinity,previous=null,step=0,exposure=0
  const saved={...s.sky}
  for(let i=0;i<12;i++){
    await new Promise(requestAnimationFrame)
    room.setShot({pos:new Vector3(i*.001,1.88,5.68),target:new Vector3(0,1.13,0),fov:56})
    s.sky.hour=s.sky.light=14+i*.001
    room.render(s,'Live',1/60)
    ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.UNSIGNED_BYTE,pixels)
    let sum=0
    for(let k=0;k<pixels.length;k+=4)sum+=.2126*pixels[k]+.7152*pixels[k+1]+.0722*pixels[k+2]
    const l=sum/(w*h)
    if(previous!==null)step=Math.max(step,Math.abs(l-previous))
    previous=l;min=Math.min(l,min);max=Math.max(l,max)
    exposure=room.picture.info().light.exposure
  }
  Object.assign(s.sky,saved)
  return {frames:12,min,max,step,exposure,glError:ctx.getError()}
}

export async function checkCapture(room,s){
  const i=new Image()
  i.src=room.capture(s,'Leo')
  await i.decode()
  const c=document.createElement('canvas')
  c.width=i.width;c.height=i.height
  const g=c.getContext('2d')
  g.drawImage(i,0,0)
  const bytes=g.getImageData(0,0,c.width,c.height).data
  let green=0
  for(let j=1;j<bytes.length;j+=4)green+=bytes[j]
  return {width:c.width,height:c.height,green:Math.round(green*4/bytes.length),glError:room.picture.gl.getContext().getError()}
}
export function fixture(s,list,engine){
  if(list.includes('window')){
    for(const [name,dx] of [['Leo',-.35],['Nia',.35]]){
      Object.assign(s.people[name],{x:-3.84+dx,z:2.35,yaw:Math.PI+dx*.51})
      engine.snapPose(s,name)
    }
  }
  if(list.includes('village')){
    // The stock world has no saved buildings. Use only the existing cell
    // format, including actual emissive window blocks. Never publish a save.
    s.world=[0,1,2,12,13,14].map(lot=>{
      const cells=[]
      const wall=['#bb7751','#c2ad85','#dfd0b1'][lot%3]
      for(let x=1;x<=8;x++)for(let z=1;z<=8;z++){
        const edge=x===1||x===8||z===1||z===8
        const roof=4+Math.min(x-1,8-x)
        for(let y=0;y<=roof;y++){
          if(!edge&&y!==roof&&y!==0)continue
          if(z===8&&x===4&&y<3)continue
          const window=y===2&&([2,6].includes(x)||[3,5].includes(z))
          cells.push([x,y,z,y===roof?'#5e4940':window?'#fff1a8':y===0?'#706761':wall])
        }
      }
      return {id:'sample'+lot,name:'House '+lot,lot,cells,at:-50}
    })
  }
  if(list.includes('stage'))s.stage={active:true,light:.72,backdrop:'tide'}
  if(list.includes('people')||list.includes('stage')){
    for(const [name,x] of [['Leo',-.48],['Nia',.48]]){
      Object.assign(s.people[name],{x,z:list.includes('stage')?9.18:.15,yaw:Math.PI+x*.45})
      engine.snapPose(s,name)
    }
  }
}
