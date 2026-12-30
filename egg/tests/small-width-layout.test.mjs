import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gridRange} from '../web/panels.js'
import {catalogColumns,catalogRowHeight,catalogRowGap} from '../web/catalog-layout.js'
import {extendPanels} from '../web/inspectorpanel.js'
import {languages} from '../web/lang.js'
import {cascade,element,read} from './layout-cascade.mjs'
const checks=[
  ['animal rows','animalpanel.js',/ul\.rows\.animal-roster/,'style.css',/\.rows\.animal-roster li>div,\.rows\.vehicle-roster li>div,\.rows\.animal-roster li>input\{flex:1 1 100%/],
  ['resident actions','studio.css',/#people \.quick-cameras\{[^}]*flex-wrap:wrap/,'studio.css',/#people small\{white-space:normal;overflow:visible/],
  ['stage reflow','stagepanel.css',/\.stage-console \.segments\{[^}]*flex-wrap:wrap/,'stagepanel.css',/\.stage-console \.segments button\{[^}]*white-space:nowrap/],
  ['build dimensions','panels.js',/div\.two\.build-dimensions/,'studio.css',/\.two\.build-dimensions\{grid-template-columns:repeat\(auto-fit/],
  ['catalog resize','inspectorpanel.js',/ResizeObserver\(draw\)/,'inspectorpanel.js',/root.onscroll=draw/],
  ['dressing grid','wearpanel.js',/wear-grid/,'style.css',/\.wear-grid\{grid-template-columns:repeat\(auto-fit/],
  ['vehicle rows','inspectorpanel.js',/ul\.rows\.vehicle-roster/,'style.css',/\.rows\.animal-roster li,\.rows\.vehicle-roster li\{flex-wrap:wrap/],
  ['viewer switch','stagepanel.js',/stage-mode-row/,'stagepanel.css',/\.stage-mode-row \.segments\{flex:0 0 auto/],
  ['file status','deskpanel.js',/uploadStatus\.title=name;text\(uploadStatus,name\|\|msg\('No file chosen'\)\)/,'style.css',/\.upload-row\{display:grid/]
]
for(const [name,file,pattern,css,rule] of checks)test(name,()=>{assert.ok(pattern.test(read(file)));assert.ok(rule.test(read(css)))})
test('catalog ranges track the columns and fixed stride',()=>{
  assert.equal(catalogColumns(327),1);assert.equal(catalogColumns(328),2);assert.equal(catalogRowHeight,144)
  assert.deepEqual(gridRange(100,1440,432,catalogRowHeight,catalogColumns(200),3),{start:7,end:16,before:1008,after:12096})
  assert.deepEqual(gridRange(100,1440,432,catalogRowHeight,catalogColumns(400),3),{start:14,end:32,before:1008,after:4896})
})

test('widening at the bottom of All tools draws cards on the first resize notification',()=>{
  const node=tag=>({
    tag,children:[],style:{setProperty(key,value){this[key]=value}},
    append(...kids){this.children.push(...kids)},setAttribute(){},
    replaceChildren(...kids){this.children=kids},
    get firstChild(){return this.children[0]}
  })
  let resize
  globalThis.document={createElement:node,createElementNS:(_,tag)=>node(tag)}
  globalThis.ResizeObserver=class{constructor(draw){resize=draw}}
  try{
    const base={make:{},list:['build','things','mind','boards'].map(id=>[id,id,id])}
    extendPanels(base,{room:{}},{show(){}})
    const [,root]=base.make.more({onOpen(){},onClose(){},bind(){}})
    const cards=()=>root.children.filter(child=>child.tag==='button').map(child=>child.value)
    Object.assign(root,{clientWidth:200,clientHeight:540,scrollTop:1900})
    resize()
    assert.equal(root.style.gridTemplateColumns,'repeat(1,minmax(0,1fr))')
    assert.equal(cards().at(-1),'recorder')
    root.clientWidth=400
    resize()
    assert.equal(root.style.gridTemplateColumns,'repeat(2,minmax(0,1fr))')
    assert.equal(cards().at(-1),'recorder','the widening draw must include the last tool')
    assert.equal(root.scrollTop,748)
    root.scrollTop=0
    root.onscroll()
    assert.equal(cards()[0],'build')
  }finally{
    delete globalThis.document
    delete globalThis.ResizeObserver
  }
})

function fixture(page,repair,id,viewport={}){
  const html=element('html',{classes:page==='control.html'?'director':'',attrs:repair?{'data-gui':'2'}:{}})
  const body=element('body',{parent:html}),panel=element(page==='control.html'?'main':'div',{id:'panel',attrs:{'data-id':id},parent:body})
  return {body,panel,value:cascade(page,viewport)}
}
const hosts=['index.html','control.html']
for(const page of hosts)for(const repair of [false,true]){
  const label=page+' with Repaired layout '+(repair?'on':'off')
  test('Stage Backdrop reflows whole buttons in '+label,()=>{
    const {panel,value}=fixture(page,repair,'stage',{width:700})
    const console=element('div',{classes:'stage-console',parent:panel})
    const group=element('section',{classes:'group',parent:console})
    const looks=element('div',{classes:'stage-looks',parent:group})
    const button=element('button',{attrs:{value:'tide'},parent:looks})
    const camera=element('div',{classes:'segments',parent:group})
    const cameraButton=element('button',{parent:camera})
    assert.equal(value(looks,'flex-wrap','nowrap'),value(camera,'flex-wrap','nowrap'))
    for(const control of [button,cameraButton]){
      assert.equal(value(control,'flex'),'1 0 auto')
      assert.equal(value(control,'white-space'),'nowrap')
    }
  })

  test('Stage Direct uses whole buttons in '+label,()=>{
    const {panel,value}=fixture(page,repair,'stage',{width:700})
    const stage=element('div',{classes:'stage-console',parent:panel})
    for(const [tag,classes] of [['h2',''],['div','segments'],['div','stage-strip'],['div','stage-cast']]){
      const row=element(tag,{classes,parent:stage}),button=element('button',{parent:row})
      assert.equal(value(row,'flex-wrap'),'wrap',classes||tag)
      assert.equal(value(button,'flex'),'1 0 auto',classes||tag)
      assert.equal(value(button,'white-space'),'nowrap',classes||tag)
    }
  })

  test('Viewers keeps the label readable and moves the switch as a unit in '+label,()=>{
    const {panel,value}=fixture(page,repair,'stage',{width:700})
    const console=element('div',{classes:'stage-console',parent:panel})
    const mode=element('div',{classes:'row stage-mode-row',parent:console})
    const name=element('span',{classes:'grow',parent:mode})
    const switcher=element('div',{classes:'segments',parent:mode})
    const order=element('button',{attrs:{value:'order'},parent:switcher})
    assert.equal(value(mode,'flex-wrap'),'wrap')
    assert.equal(value(name,'flex'),'1 1 min-content')
    assert.equal(value(name,'overflow-wrap',value(mode,'overflow-wrap')),'normal')
    assert.equal(value(switcher,'flex'),'0 0 auto')
    assert.equal(value(switcher,'flex-wrap','nowrap'),'nowrap')
    assert.equal(value(order,'white-space'),'nowrap')
  })

  test('Egg tools can wrap a filename containing spaces in '+label,()=>{
    const {panel,value}=fixture(page,repair,'code',{width:700})
    const group=element('section',{classes:'group',parent:panel})
    const row=element('div',{classes:'upload-row',parent:group}),status=element('p',{classes:'note upload-status',parent:row})
    assert.equal(value(row,'display'),'grid')
    assert.equal(value(row,'grid-template-columns'),'minmax(0,1fr)')
    assert.equal(value(status,'white-space','normal'),'normal')
    assert.equal(value(status,'overflow-wrap','normal'),'normal')
    assert.equal(value(status,'text-overflow'),'ellipsis')
  })

  for(const [id,classes,min] of [['build','two build-dimensions',145],['dressing','cards wear-grid',140]]){
    test(id+' stays at one or two columns in '+label,()=>{
      const {panel,value}=fixture(page,repair,id)
      const group=element('section',{classes:'group',parent:panel}),grid=element('div',{classes,parent:group})
      const gap=Number.parseFloat(value(grid,'gap'))
      const tracks=value(grid,'grid-template-columns')
      const [,floor,halfGap]=/^repeat\(auto-fit,minmax\(min\(100%,(?:max\()?([\d]+)px(?:,calc\(50% - ([\d]+)px\)\))?\),1fr\)\)$/.exec(tracks)||[]
      assert.equal(Number(floor),min,tracks)
      const columns=width=>Math.floor((width+gap)/(Math.min(width,Math.max(Number(floor),halfGap?width/2-Number(halfGap):0))+gap))
      assert.deepEqual([180,2*min+gap-1,2*min+gap,500,850].map(columns),[1,1,2,2,2],tracks)
      if(id==='dressing'){
        const filters=element('div',{classes:'row wear-filters',parent:group})
        assert.equal(value(filters,'flex-wrap'),'wrap')
        for(const tag of ['input','select'])assert.equal(value(element(tag,{parent:filters}),'flex'),'1 1 140px')
      }
    })
  }

  test('roster names take a full row and catalog card height matches its stride in '+label,()=>{
    for(const [id,cls] of [['animals','animal-roster'],['vehicles','vehicle-roster']]){
      const {panel,value}=fixture(page,repair,id,{width:700})
      const list=element('ul',{classes:'rows '+cls,parent:panel}),row=element('li',{parent:list})
      const name=element('div',{parent:row}),action=element('button',{parent:row})
      if(id==='animals'){
        const field=element('input',{parent:row})
        assert.equal(value(field,'flex'),'1 1 100%')
        // An input keeps its built-in width unless told otherwise: at the narrowest panel that pushed the row past the list's right edge.
        assert.equal(value(field,'min-width'),'0')
      }
      // The list's one column may never be wider than the list itself.
      assert.equal(value(list,'grid-template-columns'),'minmax(0,1fr)')
      assert.equal(value(row,'flex-wrap'),'wrap')
      assert.equal(value(name,'flex'),'1 1 100%')
      assert.equal(value(name,'overflow-wrap'),'normal')
      assert.equal(value(action,'white-space'),'nowrap')
    }
    const {panel,value}=fixture(page,repair,'more',{width:700})
    const catalog=element('div',{classes:'catalog',parent:panel}),card=element('button',{parent:catalog})
    assert.equal(value(catalog,'gap'),catalogRowGap+'px')
    assert.equal(value(card,'height'),catalogRowHeight-catalogRowGap+'px')
    assert.equal(value(card,'overflow-wrap'),'normal')
  })
}

for(const repair of [false,true])for(const [name,classes] of [['activity',''],['energy','mood']]){
  test('Studio '+name+' stays readable with Repaired layout '+(repair?'on':'off'),()=>{
    for(const width of [600,720,721,1000]){
      const {body,value}=fixture('index.html',repair,'',{width})
      const crew=element('aside',{id:'crew',parent:body}),people=element('ul',{id:'people',parent:crew})
      const card=element('li',{parent:people}),pick=element('button',{parent:card})
      const status=element('small',{classes,parent:pick})
      const cameras=element('div',{classes:'quick-cameras',parent:card}),follow=element('button',{parent:cameras})
      assert.equal(value(status,'display','inline'),'inline',width+'px')
      assert.equal(value(status,'white-space'),'normal',width+'px')
      assert.equal(value(status,'overflow'),'visible',width+'px')
      assert.equal(value(status,'text-overflow'),'clip',width+'px')
      assert.equal(value(cameras,'flex-wrap'),'wrap')
      assert.equal(value(follow,'white-space'),'nowrap')
    }
  })
}

for(const repair of [false,true])test('Director activity and camera controls reflow with Repaired layout '+(repair?'on':'off'),()=>{
  const {body,value}=fixture('control.html',repair,'',{width:600})
  const cards=element('div',{id:'cards',parent:body}),card=element('div',{classes:'resident-card',parent:cards})
  const pick=element('button',{classes:'resident-pick',parent:card})
  element('span',{classes:'face',parent:pick})
  element('b',{parent:pick})
  const activity=element('span',{parent:pick}),energy=element('small',{parent:pick})
  const follow=element('button',{parent:card})
  assert.equal(value(activity,'white-space'),'normal')
  assert.equal(value(activity,'overflow'),'visible')
  assert.equal(value(energy,'display','inline'),'inline')
  assert.equal(value(card,'flex-wrap'),'wrap')
  assert.equal(value(follow,'white-space'),'nowrap')
})

test('Egg tools has a translated empty file status in every language',()=>{
  for(const {code} of languages){
    const status=JSON.parse(read('lang/'+code+'.json'))['No file chosen']
    assert.ok(status?.trim(),code+' is missing the empty file status')
    if(code!=='en')assert.notEqual(status,'No file chosen',code)
  }
})

test('Stage and catalog refinements follow their base rules without duplicated Stage rules',()=>{
  const stage=read('stagepanel.css'),studio=read('studio.css')
  const base=stage.indexOf('.stage-strip,.stage-looks,.stage-cast{')
  const stripRules=[...stage.matchAll(/[^{}]*\.stage-strip>button[^{}]*\{[^{}]*flex:1 0 auto/g)]
  const castRules=[...stage.matchAll(/[^{}]*\.stage-cast>button[^{}]*\{[^{}]*flex:1 0 auto/g)]
  assert.equal(stripRules.length,1)
  assert.equal(castRules.length,1)
  assert.ok(stripRules[0].index>=base&&castRules[0].index>=base)
  assert.ok(studio.indexOf('.catalog>button{')>studio.indexOf('.catalog button,.layout-grid button{'))
})
