import {trials} from './model-trials.js'
import {runModel} from '../../web/modellerRun.js'
import {renderModel} from '../../web/modellerRender.js'
const params=new URLSearchParams(location.search),art=params.get('art'),canvas=document.querySelector('canvas')
const g=params.has('studio')?null:canvas.getContext('2d'),results=[]
window.lab={info:()=>results}
try{
  if(params.has('studio'))await (await import('./model-studio.js')).studio(canvas,results,params)
  else if(params.has('desk')||params.has('mind'))await (await import('./model-check.js')).checks(canvas,results,params)
  else {
  const names=art?[art]:Object.keys(trials)
  canvas.width=innerWidth;canvas.height=innerHeight
  const w=Math.floor(innerWidth/(art?1:3)),h=Math.floor(innerHeight/(art?1:2))
  for(const [i,key] of names.entries()){
    try{
      const model=await runModel({source:trials[key]})
      results.push([key,model.triangles,model.holes,Math.round(model.volume),JSON.stringify(model).length])
      const view={az:+(params.get('az')??({pot:-23,gear:-35,bridge:-41,fox:-49,chair:-38}[key]??33)),el:+(params.get('el')??(({gear:6,bridge:7,lamp:-6,pot:9}[key]??14))),light:params.get('light'),zoom:+(params.get('zoom')||({bridge:1.09,chair:1.06,fox:1.03}[key]||1))}
      const {data}=renderModel(model,w,h,view)
      g.putImageData(new ImageData(data,w,h),i%3*w,Math.floor(i/3)*h)
      if(!art){g.strokeStyle="white";g.lineWidth=7;g.strokeRect(i%3*w,Math.floor(i/3)*h,w,h)}
    }catch(e){results.push([key,e.message])}
  }
  }
}catch(e){results.push(e.stack)}
document.title='ready'
