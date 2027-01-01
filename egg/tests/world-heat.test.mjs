import assert from 'node:assert/strict'
import {test} from 'node:test'
import {create,step,read} from '../web/world/heat.js'
import {materialSI} from '../web/world/materials-si.js'

const body=(id,heatCapacityJK,tempC)=>({id,heatCapacityJK,tempC})
const link=(a,b,conductanceWK)=>({a,b,conductanceWK})
const source=(id,powerW)=>({id,powerW})
const ambient=(tempC,conductanceWK)=>({tempC,conductanceWK})
const temp=(state,id)=>read(state,id).tempC
const close=(got,want,tolerance)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const book=(r,moved)=>close(r.storedJ,r.inJ-r.outJ,1e-6*moved)

test('an isolated pair converges monotonically to the capacity-weighted mean',()=>{
  const state=create({
    bodies:[body('a',materialSI('copper').specificHeatJkgK,100),body('b',300,20)],
    links:[link('a','b',25)]
  })
  const mean=(temp(state,'a')*read(state,'a').heatCapacityJK+20*300)/(read(state,'a').heatCapacityJK+300)
  for(const dt of [0,.001,.1,1,10,1e3,1e6]){
    const r=step(state,{},dt), a=temp(r.state,'a'), b=temp(r.state,'b')
    assert.ok(a<=100&&a>=mean-1e-10&&b>=20&&b<=mean+1e-10&&a>=b-1e-10)
    book(r,Math.max(1,300*(b-20)))
    assert.equal(r.inJ,0)
    assert.equal(r.outJ,0)
    if(dt>=1e3){close(a,mean,1e-9);close(b,mean,1e-9)}
  }
  assert.equal(temp(state,'a'),100)
  assert.equal(temp(state,'b'),20)
})

test('isolated ambient cooling follows the exponential and accounts for lost energy',()=>{
  const state=create({bodies:[body('a',200,100)],ambient:ambient(20,8)})
  const r=step(state,{},10)
  const want=20+80*Math.exp(-8*10/200)
  close(temp(r.state,'a'),want,.01*(100-want))
  close(r.outJ,200*(100-want),1e-6)
  assert.equal(r.inJ,0)
  book(r,r.outJ)
})

test('ten seconds agree with small steps for linked bodies with ambient and sources',()=>{
  const state=create({
    bodies:[body('a',120,90),body('b',60,15),body('c',30,45)],
    links:[link('a','b',18),link('b','c',9)],
    sources:[source('a',40),source('c',-10)]
  })
  const view=Object.freeze({ambient:Object.freeze(ambient(20,6))})
  const whole=step(state,view,10)
  let small=state, inJ=0, outJ=0
  for(let i=0;i<1000;i++){
    const r=step(small,view,.01)
    small=r.state;inJ+=r.inJ;outJ+=r.outJ
  }
  for(const id of ['a','b','c']){
    close(temp(whole.state,id),temp(small,id),.01*Math.abs(temp(small,id)-temp(state,id)))
  }
  close(whole.inJ,inJ,.01*inJ)
  close(whole.outJ,outJ,.01*outJ)
  book(whole,whole.inJ+whole.outJ)
})

test('power and ambient both contribute signed joules and ambient follows the view',()=>{
  const state=create({bodies:[body('a',100,10),body('b',200,60)],
    sources:[source('a',20),source('b',-5)],ambient:ambient(30,2)})
  const override={ambient:ambient(40,2)}
  const r=step(state,override,5)
  const a=50+(10-50)*Math.exp(-2*5/100)
  const b=37.5+(60-37.5)*Math.exp(-2*5/200)
  close(temp(r.state,'a'),a,1e-9)
  close(temp(r.state,'b'),b,1e-9)
  close(r.inJ,100*(a-10),1e-9)
  close(r.outJ,200*(60-b),1e-9)
  book(r,r.inJ+r.outJ)
  assert.deepEqual(r.state.ambient,state.ambient)
  assert.equal(step(state,{ambient:null},5).inJ,100)
})

test('a body crossing ambient includes heat exchanged in both directions',()=>{
  const state=create({bodies:[body('a',100,10)],sources:[source('a',200)],ambient:ambient(20,10)})
  const r=step(state,{},10)
  const crossing=10*Math.log(1.5)
  const warmIn=100*(20-10)-200*crossing
  const final=40-30*Math.exp(-1)
  close(temp(r.state,'a'),final,1e-9)
  close(r.inJ,2000+warmIn,1e-9)
  close(r.outJ,2000+warmIn-100*(final-10),1e-9)
  assert.ok(warmIn>0&&r.outJ>0)
  book(r,r.inJ+r.outJ)
})

test('a stiff pair with unequal power inputs agrees with the coupled analytical solution',()=>{
  const state=create({bodies:[body('a',2,30),body('b',2,10)],links:[link('a','b',80)],
    sources:[source('a',100)],ambient:ambient(20,5)})
  const r=step(state,{},10)
  const mean=30-10*Math.exp(-25),difference=100/165+(20-100/165)*Math.exp(-825)
  close(temp(r.state,'a')-temp(r.state,'b'),difference,.01*difference)
  close((temp(r.state,'a')+temp(r.state,'b'))/2,mean,1e-7)
  book(r,r.inJ+r.outJ)
})

test('passive links and ambient keep all temperatures within the initial bounds',()=>{
  const state=create({bodies:[body('a',45,100),body('b',15,0),body('c',90,10)],
    links:[link('a','b',55),link('b','c',20)],ambient:ambient(15,3)})
  for(const dt of [0,.01,1,10,1000]){
    const r=step(state,{},dt)
    for(const {tempC} of r.state.bodies)assert.ok(tempC>=0&&tempC<=100)
    book(r,Math.max(1,r.inJ+r.outJ))
  }
})

test('serializing the heat state preserves its future and reads do not mutate it',()=>{
  const state=create({bodies:[body('a',300,15),body('b',700,30)],links:[link('a','b',14)],
    sources:[source('a',5)],ambient:ambient(20,2)})
  const first=step(state,{},2).state
  const saved=JSON.stringify({worldSim:{version:1,heat:first}})
  const loaded=JSON.parse(saved).worldSim.heat
  read(loaded,'a').tempC=100
  assert.equal(read(loaded,'absent'),undefined)
  assert.deepEqual(step(loaded,{},8),step(first,{},8))
  assert.equal(JSON.stringify({worldSim:{version:1,heat:first}}),saved)
})

test('invalid thermal data is refused without changing the input state',()=>{
  const state=create({bodies:[body('a',100,0)]})
  for(const config of [
    {bodies:[body('a',0,0)]},{bodies:[body('a',100,NaN)]},{bodies:[body('a',100,-274)]},
    {bodies:[body('a',100,0),body('a',100,0)]},{bodies:state.bodies,links:[link('a','b',3)]},
    {bodies:state.bodies,links:[link('a','a',3)]},{sources:[source('wrong',5)]},
    {bodies:state.bodies,sources:[source('a',Infinity)]},{ambient:ambient(20,-1)}
  ])assert.throws(()=>create(config))
  for(const dt of [-1,NaN,Infinity])assert.throws(()=>step(state,{},dt))
  assert.throws(()=>step(state,{ambient:ambient(NaN,1)},0))
  const cold=create({bodies:state.bodies,sources:[source('a',-1e5)]})
  assert.throws(()=>step(cold,{},1))
  assert.equal(temp(cold,'a'),0)
})
