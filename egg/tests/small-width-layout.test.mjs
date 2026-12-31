import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gridRange} from '../web/panels.js'
import {catalogColumns,catalogRowHeight,catalogRowGap} from '../web/catalog-layout.js'
import {extendPanels} from '../web/inspectorpanel.js'
import {computerPanel} from '../web/deskpanel.js'
import {stagePanel} from '../web/stagepanel.js'
import {controls} from '../web/ui.js'
import {languages,setLanguage} from '../web/lang.js'
import {cascade,element,read} from './layout-cascade.mjs'
const checks=[
  ['animal rows','animalpanel.js',/ul\.rows\.animal-roster/,'style.css',/\.rows\.animal-roster li>div,\.rows\.vehicle-roster li>div,\.rows\.animal-roster li>input\{flex:1 1 100%/],
  ['resident actions','studio.css',/#people \.quick-cameras\{[^}]*flex-wrap:wrap/,'app.js',/localize\(r\.what,activity,'title'\)/],
  ['stage reflow','stagepanel.css',/\.stage-console \.segments\{[^}]*flex-wrap:wrap/,'stagepanel.css',/\.stage-console \.segments button\{[^}]*flex:1 0 auto/],
  ['build dimensions','panels.js',/div\.two\.build-dimensions/,'studio.css',/\.two\.build-dimensions\{grid-template-columns:repeat\(auto-fit/],
  ['dressing grid','wearpanel.js',/wear-grid/,'style.css',/\.wear-grid\{grid-template-columns:repeat\(auto-fit/],
  ['vehicle rows','inspectorpanel.js',/ul\.rows\.vehicle-roster/,'style.css',/\.rows\.animal-roster li,\.rows\.vehicle-roster li\{flex-wrap:wrap/],
  ['viewer switch','stagepanel.js',/stage-mode-row/,'stagepanel.css',/\.stage-mode-row \.segments\{flex:0 0 auto/],
  ['resident status titles','app.js',/localize\(r\.mood,mood,'title'\)/,'control-app.js',/localize\(card\.mood,mood,'title'\)/]
]
for(const [name,file,pattern,css,rule] of checks)test(name,()=>{assert.ok(pattern.test(read(file)));assert.ok(rule.test(read(css)))})
test('catalog ranges track the columns and fixed stride',()=>{
  assert.equal(catalogRowHeight-catalogRowGap,84)
  assert.deepEqual([164,171,232,241,431].map(catalogColumns),[1,1,2,2,2])
  assert.deepEqual(gridRange(100,920,368,catalogRowHeight,catalogColumns(171),3),{start:7,end:17,before:644,after:7636})
  assert.deepEqual(gridRange(100,920,368,catalogRowHeight,catalogColumns(241),3),{start:14,end:34,before:644,after:3036})
})

function fakeNode(tag){
  const attrs={},classes=new Set()
  return {
    tag,attrs,children:[],style:{setProperty(key,value){this[key]=value}},
    classList:{add:key=>classes.add(key),remove:key=>classes.delete(key),contains:key=>classes.has(key),toggle(){}},
    append(...kids){this.children.push(...kids.flat().map(kid=>typeof kid==='object'?kid:{nodeType:3,data:String(kid)}))},
    setAttribute(key,value){attrs[key]=String(value)},getAttribute(key){return attrs[key]},
    replaceChildren(...kids){this.children=[];this.append(...kids)},
    get firstChild(){return this.children[0]},get lastChild(){return this.children.at(-1)},
    get textContent(){return this.children.map(child=>child.nodeType===3?child.data:child.textContent).join('')},
    set textContent(value){this.replaceChildren(value)},
    addEventListener(){},getContext(){return {}}
  }
}
const fakeDocument=()=>({createElement:fakeNode,createElementNS:(_,tag)=>fakeNode(tag),getElementById:fakeNode})
const find=(node,match)=>match(node)?node:node.children?.map(child=>find(child,match)).find(Boolean)

function withCatalog(run){
  const events=[],open=[],close=[],refresh=[]
  globalThis.document=fakeDocument()
  globalThis.ResizeObserver=class{
    constructor(notify){this.notify=notify;this.targets=new Set();events.push(this)}
    observe(target){this.targets.add(target)}
    disconnect(){this.targets.clear()}
  }
  try{
    const base={make:{},list:['build','things','mind','boards'].map(id=>[id,id,id])}
    extendPanels(base,{room:{}},{show(){}})
    const [,root]=base.make.more({onOpen:fn=>open.push(fn),onClose:fn=>close.push(fn),bind:fn=>refresh.push(fn)})
    run({root,open:()=>open.forEach(fn=>fn()),close:()=>close.forEach(fn=>fn()),refresh:()=>refresh.forEach(fn=>fn()),resize:()=>{
      const observers=events.filter(event=>event.targets.has(root))
      for(const event of observers)event.notify([{target:root}])
      return observers.length
    }})
  }finally{
    delete globalThis.document
    delete globalThis.ResizeObserver
  }
}

test('opening All tools subscribes its list to resize, and closing disconnects it',()=>{
  withCatalog(({root,open,close,refresh,resize})=>{
    assert.equal(resize(),0)
    refresh()
    assert.equal(root.children.filter(child=>child.tag==='button').length,17,'an unmeasured list still shows all tools')
    const materials=find(root,child=>child.tag==='button'&&child.value==='materials')
    assert.equal(materials.attrs.title,'Surface library')
    assert.equal(find(materials,child=>child.tag==='b').attrs.title,'Materials')
    open()
    assert.equal(resize(),1,'the open hook must observe the real list')
    close()
    assert.equal(resize(),0)
  })
})

test('All tools keeps the bottom card at 300, 370 and 560 px panel widths',()=>{
  withCatalog(({root,open,resize})=>{
    const cards=()=>root.children.filter(child=>child.tag==='button').map(child=>child.value)
    const height=360,scrollBottom=columns=>Math.ceil(17/columns)*catalogRowHeight-catalogRowGap-height
    Object.assign(root,{clientHeight:height,scrollTop:scrollBottom(1)})
    open()
    for(const [side,columns] of [[300,1],[370,2],[560,2]]){
      root.clientWidth=side-129
      resize()
      assert.equal(root.style.gridTemplateColumns,`repeat(${columns},minmax(0,1fr))`,side+'px')
      assert.equal(cards().at(-1),'recorder','the widening draw must include the last tool')
      assert.equal(root.scrollTop,scrollBottom(columns))
    }
    root.scrollTop=0
    root.onscroll()
    assert.equal(cards()[0],'build')
  })
})

test('All tools writes its grid columns only when the count changes',()=>{
  withCatalog(({root,open,refresh,resize})=>{
    const writes=[]
    Object.defineProperty(root.style,'gridTemplateColumns',{set:value=>writes.push(value)})
    Object.assign(root,{clientWidth:171,clientHeight:360,scrollTop:0})
    open();resize();refresh();root.onscroll()
    assert.equal(writes.length,1)
    root.clientWidth=431
    resize();refresh();resize()
    assert.deepEqual(writes,['repeat(1,minmax(0,1fr))','repeat(2,minmax(0,1fr))'])
  })
})

function fixture(page,repair,id,viewport={}){
  const html=element('html',{classes:page==='control.html'?'director':'',attrs:repair?{'data-gui':'2'}:{}})
  const body=element('body',{parent:html}),panel=element(page==='control.html'?'main':'div',{id:'panel',attrs:{'data-id':id},parent:body})
  return {body,panel,value:cascade(page,viewport)}
}
const hosts=['index.html','control.html']
for(const page of hosts)for(const repair of [false,true]){
  const label=page+' with Repaired layout '+(repair?'on':'off')
  test('Stage Backdrop and Stream camera reflow labels in '+label,()=>{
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
      assert.equal(value(control,'white-space'),'normal')
      const label=element('span',{classes:'stage-label',parent:control})
      assert.equal(value(label,'text-overflow'),'ellipsis')
    }
  })

  test('Stage Direct uses whole buttons in '+label,()=>{
    const {panel,value}=fixture(page,repair,'stage',{width:700})
    const stage=element('div',{classes:'stage-console',parent:panel})
    for(const [tag,classes] of [['h2',''],['div','segments'],['div','stage-strip'],['div','stage-cast']]){
      const row=element(tag,{classes,parent:stage}),button=element('button',{parent:row})
      if(classes==='stage-cast')element('button',{parent:row})
      assert.equal(value(row,'flex-wrap'),'wrap',classes||tag)
      assert.equal(value(button,'white-space'),'normal',classes||tag)
      assert.equal(value(button,'overflow-wrap'),'normal',classes||tag)
      assert.equal(value(button,'word-break'),'normal',classes||tag)
      const label=element(classes==='stage-cast'?'small':'span',{classes:'stage-label',parent:button})
      assert.equal(value(label,'overflow'),'hidden',classes||tag)
      assert.equal(value(label,'text-overflow'),'ellipsis',classes||tag)
    }
  })

  test('Stage heading and cast keep their own widths in '+label,()=>{
    const {panel,value}=fixture(page,repair,'stage')
    const stage=element('div',{classes:'stage-console',parent:panel})
    const heading=element('h2',{parent:stage}),cast=element('div',{classes:'stage-cast',parent:stage})
    const strip=element('div',{classes:'stage-strip',parent:stage})
    const headingButton=element('button',{parent:heading}),main=element('button',{classes:'main',parent:strip})
    element('button',{parent:cast});const both=element('button',{parent:cast})
    assert.equal(value(headingButton,'flex'),'0 0 auto')
    assert.equal(value(both,'flex'),'0 0 48px')
    assert.equal(value(main,'flex'),'1.45 0 auto')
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

  test('Egg tools wraps the controls and shows only one visible file status in '+label,()=>{
    const {panel,value}=fixture(page,repair,'code',{width:700})
    const group=element('section',{classes:'group',parent:panel})
    const row=element('div',{classes:'upload-row',parent:group}),status=element('p',{classes:'note upload-status',parent:row})
    const input=element('input',{attrs:{type:'file'},parent:row})
    const chooser=element('input',{attrs:{type:'file'},pseudo:'file-selector-button',parent:row})
    assert.equal(value(row,'display'),'flex')
    assert.equal(value(row,'flex-wrap'),'wrap')
    assert.equal(value(input,'color'),'transparent')
    assert.equal(value(chooser,'color'),'var(--ink)')
    assert.equal(value(status,'flex'),'0 0 100%')
    assert.equal(value(status,'white-space','normal'),'normal')
    assert.equal(value(status,'overflow-wrap','normal'),'normal')
    assert.equal(value(status,'text-overflow'),'ellipsis')
  })

  for(const [id,classes,widths] of [['build','two build-dimensions',[153,213,223,500]],['dressing','cards wear-grid',[139,192,209,500]]]){
    test(id+' stays at one or two columns in '+label,()=>{
      const {panel,value}=fixture(page,repair,id)
      const group=element('section',{classes:'group',parent:panel}),grid=element('div',{classes,parent:group})
      const gap=Number.parseFloat(value(grid,'gap'))
      const tracks=value(grid,'grid-template-columns')
      const [,floor,halfGap]=/^repeat\(auto-fit,minmax\(min\(100%,(?:max\()?([\d]+)px(?:,calc\(50% - ([\d]+)px\)\))?\),1fr\)\)$/.exec(tracks)||[]
      assert.ok(Number(floor)>0,tracks)
      const columns=width=>Math.floor((width+gap)/(Math.min(width,Math.max(Number(floor),halfGap?width/2-Number(halfGap):0))+gap))
      assert.deepEqual(widths.map(columns),[1,2,2,2],tracks)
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

  test('All tools contains German and Dutch compounds in '+label,()=>{
    const {panel,value}=fixture(page,repair,'more',{width:1100})
    const catalog=element('div',{classes:'catalog',parent:panel}),card=element('button',{parent:catalog})
    const copy=element('span',{parent:card}),title=element('b',{parent:copy}),subtitle=element('small',{parent:copy})
    assert.equal(value(catalog,'overflow-x'),'hidden')
    for(const text of [title,subtitle]){
      assert.equal(value(text,'hyphens'),'auto')
      assert.equal(value(text,'overflow'),'hidden')
      assert.equal(value(text,'text-overflow'),'ellipsis')
    }
    for(const code of ['de','nl']){
      const catalog=JSON.parse(read('lang/'+code+'.json'))
      for(const key of ['Surface library','Diagnose recent simulation events'])assert.ok(catalog[key].match(/\p{L}{20,}/u),code+' '+key)
    }
  })
}

function checkStatus(status,value,width){
  assert.equal(value(status,'display'),'-webkit-box',width)
  assert.equal(value(status,'-webkit-box-orient'),'vertical',width)
  assert.equal(value(status,'-webkit-line-clamp'),'2',width)
  assert.equal(value(status,'block-size'),'2lh',width)
  assert.equal(value(status,'white-space'),'normal',width)
  assert.equal(value(status,'overflow'),'hidden',width)
  assert.equal(value(status,'text-overflow'),'ellipsis',width)
}

for(const repair of [false,true])for(const [name,classes] of [['activity','resident-status'],['energy','mood resident-status']]){
  test('Studio '+name+' stays readable with Repaired layout '+(repair?'on':'off'),()=>{
    for(const width of [600,720,721,1000]){
      const {body,value}=fixture('index.html',repair,'',{width})
      const crew=element('aside',{id:'crew',parent:body}),people=element('ul',{id:'people',parent:crew})
      const card=element('li',{parent:people}),pick=element('button',{parent:card})
      const status=element('small',{classes,parent:pick})
      const cameras=element('div',{classes:'quick-cameras',parent:card}),follow=element('button',{parent:cameras})
      checkStatus(status,value,width+'px')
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
  const activity=element('span',{classes:'resident-status',parent:pick}),energy=element('small',{classes:'resident-status',parent:pick})
  const follow=element('button',{parent:card})
  checkStatus(activity,value,'activity');checkStatus(energy,value,'mood')
  assert.equal(value(card,'flex-wrap'),'wrap')
  assert.equal(value(follow,'white-space'),'nowrap')
})

test('Stage keeps the full translated mirror and armed queue labels',async()=>{
  const originalFetch=globalThis.fetch,originalTimeout=globalThis.setTimeout
  globalThis.document=fakeDocument()
  globalThis.fetch=async url=>({ok:true,json:()=>JSON.parse(read('lang/'+url.pathname.split('/').at(-1)))})
  try{
    for(const code of ['uk','nl','tr','hi','sq']){
      await setLanguage(code,{save:false})
      const strings=JSON.parse(read('lang/'+code+'.json')),refresh=[]
      const [root]=stagePanel(controls(refresh),{room:{s:{},h:{}},tone:()=>'',status:()=>({})})
      const mirror=find(root,node=>node.tag==='button'&&node.textContent===strings['Leo follows Nia'])
      const clear=find(root,node=>node.tag==='button'&&node.textContent===strings['Clear queue'])
      assert.ok(mirror&&clear,code+' controls')
      let expire
      globalThis.setTimeout=fn=>(expire=fn,0)
      const now=Date.now
      clear.onclick()
      globalThis.setTimeout=originalTimeout
      assert.equal(clear.textContent,strings['Sure? Click again'],code)
      assert.equal(clear.attrs.title,clear.textContent,code)
      assert.equal(mirror.attrs.title,mirror.textContent,code)
      try{Date.now=()=>now()+3501;expire()}finally{Date.now=now}
      assert.equal(clear.attrs.title,strings['Clear queue'],code)
    }
  }finally{
    await setLanguage('en',{save:false})
    globalThis.setTimeout=originalTimeout
    globalThis.fetch=originalFetch
    delete globalThis.document
  }
})

test('the native file input updates the one visible status and sends the selected file for both workspaces',async()=>{
  globalThis.document=fakeDocument()
  try{
    for(const pc of ['leo','nia']){
      const sent=[],room={send:(...args)=>sent.push(args)}
      const root=computerPanel({bind(){}},room,{},()=>{},pc)
      const row=find(root,node=>node.className==='upload-row')
      const input=find(row,node=>node.type==='file'),status=find(row,node=>node.className==='note upload-status')
      const give=find(row,node=>node.tag==='button'&&node.textContent==='Give file')
      assert.equal(input.attrs['aria-label'],'Choose a text file')
      assert.equal(input.attrs.hidden,undefined)
      assert.equal(status.attrs.role,'status')
      assert.equal(status.textContent,'No file chosen')
      const name='Quarterly rehearsal notes for both residents December 2026.txt'
      input.files=[{name,size:5,text:async()=>'notes'}]
      input.onchange()
      assert.equal(status.textContent,name)
      assert.equal(status.title,name)
      find(row,node=>node.tag==='select').value='Nia'
      await give.onclick()
      assert.deepEqual(sent,[['program','app',{kind:'handoff',to:'Nia',name,text:'notes'},'files',undefined,pc]])
      input.files=[];input.onchange()
      assert.equal(status.textContent,'No file chosen')
    }
  }finally{delete globalThis.document}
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

const studioCss=read('studio.css'),repairCss=read('gui-repair.css')
test('F5/F6/F7: CSS declares a floating Studio row, narrow grids and a stage-relative cap',()=>{
  assert.match(studioCss,/#stage #world\{height:calc\(100% - var\(--tray\)\)\}/)
  assert.match(studioCss,/#stage #body:not\(\[hidden\]\)\{width:max-content;max-width:100%;max-height:40cqh;overflow:auto/)
  assert.match(studioCss,/#stage #body button\{min-height:32px;[^}]*font-size:13px/)
  assert.match(studioCss,/#stage #body #seat-status\{grid-column:1\/-1/)
  assert.match(studioCss,/@container\(max-width:759px\)\{\s*#stage:not\(:has\(>\.stage-grips\)\) #body:not\(\[hidden\]\)\{display:grid;width:100%;grid-template-columns:repeat\(5,/)
  assert.match(studioCss,/@container\(max-width:299px\)\{\s*#stage #body:not\(\[hidden\]\)\{grid-template-columns:repeat\(3,/)
  assert.doesNotMatch(studioCss+repairCss,/--step-space|--compact-step-tray/)
  assert.match(repairCss,/#crew\{max-height:min\(214px,22dvh\)\}/)
})
test('F6/F7: CSS declares a full-width New screen grid only at narrow widths',()=>{
  const css=read('screen.css')
  assert.match(css,/#bottom #body\{[^}]*width:max-content;max-height:40dvh;overflow:auto/)
  assert.match(css,/@media\(max-width:759px\)\{\s*#bottom #body:not\(\[hidden\]\)\{display:grid;width:100%;grid-template-columns:repeat\(5,/)
  for(const rules of [read('style.css'),css]){
    assert.match(rules,/#seat-status\{[^}]*flex:0 0 100%[^}]*overflow-wrap:anywhere/)
    assert.match(rules,/#body button\{(?=[^}]*white-space:normal)(?=[^}]*min-width:0)[^}]*overflow-wrap:anywhere/)
  }
})
test('Plain Studio keeps the Step in dock above the composer and clear of panel controls',()=>{
  assert.match(studioCss,/:root:not\(\[data-gui="2"\]\) body:not\(\.clean,\.layout-crew-full,\.layout-side-full\) #stage:has\(#body:not\(\[hidden\]\)\)\{\s*display:grid;grid-template-columns:minmax\(0,1fr\);grid-template-rows:minmax\(0,1fr\) auto auto;align-content:end/)
  assert.match(studioCss,/#stage:has\(#body:not\(\[hidden\]\)\)>#dock\{position:relative;inset:auto;grid-row:2\}/)
  assert.match(studioCss,/#stage:has\(#body:not\(\[hidden\]\)\)>#command\{position:relative;inset:auto;grid-row:3\}/)
  assert.match(studioCss,/layout-awake[^{}]*>#command\{bottom:auto;margin-block-end:12px\}/)
  assert.match(studioCss,/#stage #dock\{margin-bottom:var\(--ask-space,0px\)\}/)
  assert.match(studioCss,/\.layout-crew-closed #stage\{--step-grip-start:42px\}/)
  assert.match(studioCss,/\.layout-side-closed #stage\{--step-grip-end:42px\}/)
  assert.match(studioCss,/max-width:calc\(100% - var\(--step-grip-start,0px\) - var\(--step-grip-end,0px\)\)/)
  assert.match(studioCss,/\.layout-edge\.crew\{inset-inline:97px auto\}/)
  assert.match(studioCss,/\.layout-edge\.side\{inset-inline:auto 2px\}/)
  assert.match(studioCss,/\.layout-side-normal:not\(\.clean\) #stage\{--step-grip-end:42px\}/)
  assert.match(studioCss,/#side\{\s*bottom:min\(calc\(var\(--tray\) \+ var\(--ask-space,0px\) \+ var\(--step-panel-gap,228px\)\),calc\(100dvh - 112px\)\)/)
  assert.match(studioCss,/@media\(max-width:620px\)\{\s*[^{}]+#top\{max-height:104px\}\s*[^{}]+#side\{--step-panel-gap:262px\}/)
})
// The panel and the grip are both fixed to the window, so their rules alone give their places.
function fixedPlace(target,property,{width,height,ask}){
  const list=[]
  for(const [,limit,block] of studioCss.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/@media\(max-width:(\d+)px\)\{((?:[^{}]|\{[^{}]*\})*)\}/g))
    if(width<=+limit)for(const [,selector,body] of block.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      if(selector.includes('layout-side-normal')&&selector.includes(target)&&(ask||!selector.includes('#ask-guide')))list.push(...body.split(';').map(d=>d.trim()))
  const value=name=>list.findLast(d=>d.startsWith(name+':'))?.slice(name.length+1)
  const vars={'--tray':studioCss.match(/:root\{--tray:([^}]+)\}/)[1]}
  const expression=value(property)
  assert.ok(expression,target+' has no '+property+' at '+width)
  const source=expression.replace(/var\((--[\w-]+)(?:,([^)]*))?\)/g,(_,name,fallback)=>value(name)??vars[name]??fallback)
    .replace(/([\d.]+)dvh/g,(_,n)=>n*height/100).replace(/([\d.]+)px/g,'$1').replaceAll('calc','').replaceAll('min','Math.min')
  assert.match(source,/^(?:Math.min|[\d.\s+()*,-])+$/)
  return {at:Function('return '+source)(),value}
}
test('Step in with Settings open keeps the right grip below the tab buttons at every window height',()=>{
  for(const width of [320,390,620,621,800,980])for(const ask of [false,true])for(let height=300;height<=1600;height+=20){
    const view={width,height,ask},panel=height-fixedPlace('#side','bottom',view).at,grip=fixedPlace('.layout-edge.side','top',view)
    assert.ok(grip.at>=panel&&grip.at<=panel+8,JSON.stringify({...view,panel,grip:grip.at}))
    assert.equal(grip.value('transform'),'none')
    assert.ok(grip.at+126<=height,'the grip leaves the window at '+height)
  }
  assert.match(studioCss,/#stage:has\(#body:not\(\[hidden\]\)\) #newScreen\{inset-inline-end:max\(12px,var\(--step-grip-end,0px\)\)\}/)
})
test('F12: Studio idle controls fade separately from the seat line',()=>{
  assert.match(studioCss,/body\.layout-empty:not\(\.layout-awake\):not\(\.clean\) #stage #body>button:not\(\.seat-flash\)\{opacity:0;pointer-events:none\}/)
  assert.match(studioCss,/body\.layout-empty #stage #world\{height:100%\}/)
})

test('7: the Studio flash rule follows the base and hover button rules',()=>{
  const css=read('style.css')
  assert.ok(css.indexOf('#body button.seat-flash')>css.indexOf('#body button:hover'))
})
test('1: compact Studio offsets the crosshair and picture by the same tray',()=>{
  const css=read('studio.css'),compact=css.split('@container (max-width:700px)')[1]?.split('@container')[0]
  assert.match(css,/#stage #world\{height:calc\(100% - var\(--tray\)\)\}/)
  assert.match(css,/#stage #cross\{top:calc\(50% - var\(--tray\)\/2\)\}/)
  assert.match(compact,/#stage>:is\(#world,#hud,#tube,#cross\)\{--tray:144px\}/)
})
