import test from 'node:test'
import assert from 'node:assert/strict'
import {freshGrid,put} from '../web/grid.js'
import {siteReading,siteView,settle,openPolicies,spread} from '../web/agent.js'
import {runProgram} from '../web/chips.js'
import {below} from '../web/siteSurvey.js'
const site=()=>({x:14,z:-45,id:3,w:24,d:24,log:[],open:true})
function world(){
  const m=site(),s={grid:freshGrid(),forms:[],time:0,people:{Leo:{x:0,z:0}},minds:{Leo:{doing:{kind:'site',make:3}}}}
  s.grid.makes.push(m)
  return {s,m}
}
test('see prints to the desktop terminal as well as the site program output',()=>{
  const {s}=world()
  let text=''
  const r=runProgram(s,'Leo','place("stone", 2,0,3)\nsee()',{desktop:{print:t=>text+=t}})
  assert.ok(r.ok,r.error)
  assert.match(text,/stone 1/)
})
function program(s,m,source){
  const r=runProgram(s,'Leo',source)
  assert.ok(r.ok,r.error)
  for(const [x,y,z,k] of r.design.cells.values())put(s,x+m.x,y,z+m.z,k?[k]:null)
  for(const f of r.design.forms)s.forms.push({...f,x:f.x+m.x/2,z:f.z+m.z/2})
  return r.out
}
test('see(10,0,10,21,13,21) reads existing, cleared and newly laid cells',()=>{
  const {s,m}=world()
  program(s,m,"place('stone',10,0,10)")
  const out=program(s,m,`print(cell(10,0,10))
clear(10,0,10,10,0,10)
print(cell(10,0,10))
fill("brick",11,0,10,12,2,12)
see(10,0,10,21,13,21)`)
  console.log(out)
  assert.match(out,/stone\nNone\nSouth view.*brick 18/)
  assert.ok(!s.grid.cells['24,0,-35'])
  assert.match(siteView(s,m),/Last program view.*South view/)
  assert.ok(program(s,m,'see()').length<=900)
  assert.match(program(s,m,'see()'),/brick 18/)
})
test('shape aliases share real occupied cells, material and lower support readings',()=>{
  const {s,m}=world()
  const names={gable:'roof','gable roof':'roof',sphere:'ball',cylinder:'tube',cube:'box',wedge:'ramp',plank:'box'}
  for(const [k,v] of Object.entries(names)){
    const r=runProgram(s,'Leo',`shape('${k}', 12, 5, 12, 6, 3, 4, material='stone',color='red')
see()`)
    assert.equal(r.design.forms[0].shape,v)
    assert.match(r.out,/stone/)
  }
  program(s,m,"place('stone',12,0,12)\nshape('gable',12,5,12,6,3,4)")
  assert.match(below(s.forms[0],s),/4 cells above stone/)
})
const shell="fill('brick', 10,0,10, 21,5,21, hollow=True)\n"
const roof="fill('stone',10,6,10,21,6,21)\n"
const door='clear(15,0,21,17,3,21)\n'
const walls=`shape('box',16,0,10.5,12,6,1)
shape('box',10.5,0,16,12,6,1,turn=90)
shape('box',21.5,0,16,1,6,12)
shape('box',12.5,0,21.5,5,6,1)
shape('box',20,0,21.5,4,6,1)
shape('box',16.5,4,21.5,3,2,1)
`
const through=/1 opening to walk through: 3 wide, 4 tall, south side. No door block in it/
const examples=[
  ['flat',shell+roof+door,through,/Inside 100 floor cells, 100 covered. Roof 100%/],
  ['north',shell+roof+'clear(14,0,10,14,4,10)',/1 wide, 5 tall, north/],
  ['sealed',shell+roof,/0 openings to walk through, 0 door blocks\. The walls are solid all round, no way in or out at floor level\./],
  ['low sill',shell+roof+'clear(13,1,10,14,4,10)',/0 openings/],
  ['without roof',shell+door,through,/At x 15\.\.17, z 21\. No roof behind it/,/Roof 0%, 1 gap \(100 cells\) at x 11\.\.20, z 11\.\.20/],
  ['roof hole',shell+roof+door+'clear(15,6,14,16,6,14)',/Roof 98%, 1 gap \(2 cells\)/],
  ['windows',shell+roof+door+"fill('pane',21,2,14,21,3,15)",/1 window of glass/],
  ['gable',shell+door+"shape('roof',16,6,16,14,4,14)",through,/Roof 100%/],
  ['rotated gable',shell+door+"shape('roof',16,6,16,14,4,14,turn=90)",through,/Roof 100%/],
  ['box walls',walls+roof,through],
  ['all shapes',walls+"shape('roof',16,6,16,14,4,14,turn=90)",through,/Roof 100%/],
  ['floor',shell+roof+"fill('wood',11,0,11,20,0,20)\nclear(15,1,21,17,4,21)",through],
  ['stacked panes',shell+roof+"place('pane',21,1,14)\nplace('pane',21,3,14)",/2 windows/],
  ['beam above hole',shell+roof+'clear(15,6,14,16,6,14)\nfill("wood",15,10,14,16,10,14)',/Roof 98%/],
  ['standalone canopy',roof,/0 openings/,/Inside 0/]
]
for(const [name,src,...tests] of examples)test('survey '+name,()=>{
  const {s,m}=world()
  program(s,m,src)
  const reading=siteReading(s,m)
  console.log(name,reading.split('Block count')[0])
  for(const expected of tests)assert.match(reading,expected)
})
test('partial success names the failed placement, a corrected one no longer blocks closing',()=>{
  const {s,m}=world(),a={make:3,here:true,kind:'site',must:true,then:'finished',jobs:[],log:[]}
  const x=m.x+3,z=m.z+5
  put(s,x,0,z,['brick'])
  const putBatch=()=>{a.job={text:'wall',ops:[{op:'blocks',list:[[x,0,z,'brick'],[x,1,z,'wood']]}]};settle(a,{ok:true,result:'done'},s)}
  putBatch()
  assert.match(a.log.at(-1),/wood \[3,1,5\]/)
  put(s,x,1,z,['wood'])
  putBatch()
  const policies=openPolicies({done:'done',record(){}})
  assert.equal(policies.site(s,'Leo',a),'done')
})

test('a refused large area is checked against subsequent placements',()=>{
  for(const filled of [false,true]){
    const {s,m}=world(),a={make:3,here:true,kind:'site',must:true,then:'finished',jobs:[],log:[],incomplete:true}
    const area={from:[0,0,0],to:[23,1,23],kind:'stone'}
    assert.equal(spread(m,area,701).length,701)
    for(const [x,y,z,k] of spread(m,area,filled?Infinity:700))put(s,x,y,z,[k])
    const policies=openPolicies({done:'done',record(){}})
    const result=policies.site(s,'Leo',a)
    if(filled)assert.equal(result,'done')
    else assert.match(m.log.at(-1),/Not placed: stone \[/)
  }
})
