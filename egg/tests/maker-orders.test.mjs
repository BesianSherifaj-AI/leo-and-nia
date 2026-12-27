// Ordinary commands, including mixed units and the two orders of part ID and kind.
import test from 'node:test'
import assert from 'node:assert/strict'
import {apply} from '../web/workshop.js'
import {runProgram} from '../web/chips.js'
import {compile} from '../web/strokes.js'
import {openApp} from '../web/deskapps.js'
const cases={
  machine:[
    'frame deck 50cm 12mm 0.28m','add motor drive at (0,0,0)','add roller tire size=[3cm,12cm,12cm]',
    'add battery pack; add glow lamp; power pack to glow; wire pack.plus = glow.in',
    'add rim wheel; add engine motor; fit engine to rim',
    'add cell battery; add dial slider; wire cell.minus dial.minus; wire cell.plus dial.plus',
    'add axle rod; add wheel right on rod.b; add wheel left on rod.a',
    'add motor m; add fanBlade propeller; snap m.shaft fanBlade.shaft',
    'add beam frame size=(300mm, 15mm, 40cm); add led bulb on beam top',
    'add g gear ratio=3; set g ratio=4', 'add t Tank fill=.5; add p pump; wire t.out -> p.in',
    'add left tyre at [-15cm,0,0]; mirror left right x','frame bench .25 .03 .28; move bench (1cm, 2cm, -3cm)',
    'add p propeller pitch=-1; rotate p (0,90,0)','add ax axle size=(200mm,1cm,1cm); add wh wheel; fit ax.b wh.shaft'
  ],
  site:[
    "shape('gable', 19.5, 5, 21.5, 14, 4, 14, material='slate', color='#555566')",
    "shape('gable roof',10,6,10,14,3,12)","shape('sphere',6,0,6,2)","shape('cylinder',4,0,8,2,4,2)",
    "shape('cube',2,0,3,'50cm')","shape('wedge',3,0,1,2,1,3)","shape('plank',6,0,4,5,.2,2,turn=90)",
    "place('red brick',1,0,1)","fill('wood',1,0,1,5,0,6)","place('stone',15,9,10,21,9,21)",
    "fill('stone',10,1,10,21,8,21,hollow=True)\nclear(15,1,21,17,4,21)",
    "shape('column',3,0,3,1,4,1,color='white')","print(cell(5,0,2))","see(10,0,10,21,13,21)","see()"
  ],
  drawing:[
    'M0 12H150','M30 2V98','line(0,0,100,75)','rect [10,12,30,4]','ellipse(80,33,18,16)',
    'circle cx=75 cy=40 r=9','polygon 5,8 22,50 4,10','M1,1L55,48 100,12 Z',
    '<path d="M2 2L9 9" stroke="navy"/>','M10 10 C14 15 18 22 30 20','M5 4 l10 0 v8 h-10 z',
    '<rect x="1" y="2" width="5" height="9"/>','ellipse cx 75 cy 33 rx 18 ry 16','M9 23Q50 2 91 22','line 2 1 138 1'
  ],
  app:[
    ['files','mkdir Engines'],['files','cd Engines'],['files','up'],['terminal','pwd'],['terminal','echo hello'],
    ['text','write Front axle'],['text','save Measurements'],['text','open Measurements'],['notes','Buy blue paint'],
    ['calendar','5m Check lamp'],['calculator','12 * (3 + 2)'],['code','write print(42)'],['code','save Counter'],
    ['workshop','tools'],['games','help']
  ]
}
test('60 ordinary orders to four tools',()=>{
  const s={time:0,people:{Leo:{}},files:{},things:[]}
  const errors=[]
  for(const [tool,orders] of Object.entries(cases)){
    for(const order of orders)try{
      if(tool==='machine'){
        const r=apply({},'You',{rev:0,ops:[{op:'sheet',text:'new assembly trial; '+order+'; test'}]})
        assert.ok(r.ok,r.text)
      }else if(tool==='site'){
        const r=runProgram(s,'Leo',order)
        assert.ok(r.ok,r.error)
        assert.ok(r.design.forms.length||r.design.cells.size||r.out)
        if(order.includes('50cm'))assert.equal(r.design.forms[0].w,.5)
      }else if(tool==='drawing')assert.equal(compile([{d:order,fill:'#2d1b4e'}]).length,1)
      else assert.ok(openApp(s,'Leo',...order))
    }catch(e){errors.push([order,e.message])}
  }
  console.log(Object.entries(cases).map(([k,v])=>k+' '+v.length).join(', '),'refused',errors.length)
  assert.equal(Object.values(cases).flat().length,60)
  assert.deepEqual(errors,[])
})
