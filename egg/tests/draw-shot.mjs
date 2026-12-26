import {start} from './draw-compare.mjs'
const q=new URLSearchParams(location.search),file=q.get('data')
if(!/^draw-[a-f0-9]+\.json$/.test(file))throw Error('Expected a local comparison job.')
const turns=await (await fetch('./'+file)).json(),apply=start(q.get('mode'))
let image
for(const reply of turns)image=apply(reply)
const [img,look]=document.querySelectorAll('img')
img.src=image.png
look.src=image.feedback
await Promise.all([img.decode(),look.decode()])
window.lab={info:()=>({facts:image.facts,then:image.then})}
document.title='ready'
