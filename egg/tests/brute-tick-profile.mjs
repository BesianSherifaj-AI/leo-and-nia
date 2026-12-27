import {createWorld,housing,tick} from '../web/engine.js'
import {addResident} from '../web/cast.js'

const s=createWorld(),home=housing(s)
for(let i=3;i<=8;i++)addResident(s,'R'+i,{},home)
for(let i=0;i<2500;i++)tick(s,.15)
console.log('profiled 2500 idle frames at eight residents and 10x world time')
