// A deterministic editor fixture. This file is never imported by the world.
import {runComputer,showProgram,saveFile} from '../../web/deskprogram.js'
import {fileIndex} from '../../web/deskedit.js'
export default function setup(s,{query,engine}){
  const source=['import math','','radius = 12','sides = 8','points = []','','for i in range(sides):','    angle = 2 * math.pi * i / sides','    x = radius * math.cos(angle)','    y = radius * math.sin(angle)','    points.append((x, y))','','print(f"{len(points)} vertices")'].join('\n')
  saveFile(s,'Octagon.py',source,'Nia')
  saveFile(s,'Measure.py','print(2 * 3.14 * 12)','Leo')
  s.fileIndex=fileIndex(s)
  const res=runComputer(s,'Nia',source,{title:'Octagon.py'})
  showProgram(s,'Nia','Octagon.py',source,res.error||res.out)
  if(query.has('sit')){
    const p=s.people.Nia
    Object.assign(p,{x:-5.22,z:-1.15,yaw:-Math.PI/2})
    engine.snapPose(s,'Nia')
    if(query.has('keys'))s.desk.doc={typing:{head:source.slice(0,107),text:source.slice(107),tail:'',rate:15}}
    engine.enqueue(s,'Nia',[{op:'sit',target:'computer'},{op:'type',seconds:6}])
  }
}
