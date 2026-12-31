// The host's desk shows its own labels in the chosen language.
// Names of files, pictures and printers, errors and program output stay as they were written.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {setLanguage,t} from '../web/lang.js'
import {musicHelp} from '../web/deskshell.js'
import {deskConsole,glance,localizeDeskglance,workshopStatus} from '../web/deskglance.js'

const node={nodeType:1,setAttribute(){},hasAttribute(){return false},nodes:[]}
globalThis.document={documentElement:node,querySelectorAll:()=>[],createTreeWalker:()=>({nextNode:()=>undefined})}
globalThis.localStorage={getItem:()=>null,setItem(){}}
const realFetch=globalThis.fetch
globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})

const p={folder:'',files:[],windows:['notes','files'],tabs:{},theme:'Forest',side:'Notes',quiet:true,pins:['Notes backup'],events:[],installed:[],packages:[]}
const s={files:{'Notes backup':{text:'x=1'},'Ocean':{text:'y=2'}},gallery:[{title:'Dusk'}],things:[],work:{shelf:{}},
  songbook:{songs:[{title:'Forest'}],drafts:{}},grid:{makes:[{name:'Alerts'}]},deskWindows:{},
  monitor:{graphic:true,title:'',running:false}}
const texts={
  home:glance(s,'Nia',p,'home'),
  settings:glance(s,'Nia',p,'settings'),
  code:glance(s,'Nia',p,'code'),
  games:glance(s,'Nia',p,'games'),
  paint:glance(s,'Nia',p,'paint',{board:'wall',lines:[1,2,3]}),
  blocks:glance(s,'Nia',p,'blocks'),
  music:glance(s,'Nia',p,'music'),
  monitor:glance(s,'Nia',p,'monitor',{watts:12,machines:[{name:'Screen'}],radio:[['down',1]]}),
  pictures:glance(s,'Nia',p,'pictures',{feeds:[]}),
  workshop:workshopStatus(s)
}
assert.equal(texts.code,'Open: none. Saved: Notes backup, Ocean. Installed: none. Inbox: none.')
assert.equal(texts.games,'Screen · stopped. Saved: none.')
assert.equal(texts.blocks,'Block: oak. Built: Alerts.')
assert.equal(texts.monitor,'12 W. Machines: Screen. Radio: down = 1.')
assert.equal(texts.pictures,'Showing Dusk. Pictures: Dusk.')

// English keeps every colon and every word.
for(const [app,text] of Object.entries(texts)){
  assert.equal(localizeDeskglance(text),text,app+' is unchanged in English')
  assert.equal(localizeDeskglance('Opened '+app+'. '+text+' open name · save name'),'Opened '+app+'. '+text+' open name · save name')
}
assert.equal(localizeDeskglance('Open: none.'),'Open: none.')

try{
  assert.equal(await setLanguage('de',{save:false}),true)
  assert.equal(t('Saved:'),'Gespeichert:')
  // Labels are translated with their colon. The names after them are not touched.
  assert.equal(localizeDeskglance(texts.code),'Geöffnet: none. Gespeichert: Notes backup, Ocean. Installiert: none. '+t('Inbox:')+' none.')
  assert.equal(localizeDeskglance(texts.home).split('. ')[0],'Fenster: notes, files')
  assert.match(localizeDeskglance(texts.home),/\. Wald, Notizen, ruhig ein\. /)
  assert.match(localizeDeskglance(texts.settings),/Notes backup\.$/)
  assert.equal(localizeDeskglance(texts.games),'Bildschirm · '+t('stopped')+'. Gespeichert: none.')
  assert.equal(localizeDeskglance(texts.paint),'wall · '+t('{count} strokes.',{count:3})+' Gespeichert: Dusk.')
  assert.equal(localizeDeskglance(texts.blocks),'Block: oak. '+t('Built:')+' Alerts.')
  assert.equal(localizeDeskglance(texts.music),'Geöffnet: none. Gespeichert: Forest.')
  assert.equal(localizeDeskglance(texts.monitor),'12 W. Maschinen: Screen. Radio: down = 1.')
  assert.equal(localizeDeskglance(texts.pictures),t('Showing {name}.',{name:'Dusk'})+' '+t('Pictures:')+' Dusk.')
  assert.equal(localizeDeskglance(texts.workshop),t('No design saved yet.')+' '+t('No device or machine exists yet.'))
  assert.equal(localizeDeskglance('Opened code. Not run. '+texts.code+' open name'),'Opened code. Not run. '+localizeDeskglance(texts.code)+' open name')
  for(const [app,text] of Object.entries(texts))if(/: /.test(text)){
    const shown=localizeDeskglance(text)
    assert.equal((shown.match(/: /g)||[]).length,(text.match(/: /g)||[]).length,app+' keeps every colon in German')
  }
  for(const label of ['Windows:','Open:','Files:','Machines:','Radio:','Block:'])assert.match(t(label),/[:：]$/,label+' keeps its colon')

  // What people and programs wrote is shown as it is.
  for(const text of ['Notes backup','Notes backup, Ocean, Dusk','The server is down and stopped running','Screen down: cable Forest',
    'Traceback: Overview is not defined. down','a (unsaved) file, Alerts','Showing off. Not running.','Saved by Leo: Files and Notes'])
    assert.equal(localizeDeskglance(text),text)
  const file={desk:{summary:'Notes backup, Ocean'}},broken={desk:{summary:texts.code}}
  assert.equal(deskConsole(file,null,'Ready'),'Notes backup, Ocean')
  assert.equal(deskConsole(broken,{error:'Line 3: the Screen went down, Open: stopped'},'Ready'),'Line 3: the Screen went down, Open: stopped')
  assert.equal(deskConsole({printer:{name:'Notes Forest printer'},desk:{summary:texts.code}},null,'Ready'),'Notes Forest printer')
  assert.equal(deskConsole({desk:{}},{out:'Saved: 3 rows\nrunning down'},'Ready'),'Saved: 3 rows\nrunning down')
  assert.equal(deskConsole({desk:{}},null,'Open: stopped'),'Open: stopped')
  assert.equal(deskConsole(broken,null,'Ready'),localizeDeskglance(texts.code))

  // A name its owner chose stays that name, also when it begins like one of the desk's labels.
  const strokes=t('{count} strokes.',{count:3})
  for(const name of ['Saved: draft','Open: draft','Files: list','Windows: notes']){
    const other=name==='Open: draft'?'Saved: draft':'Open: draft'
    const q={...p,tabs:{text:{path:name,text:''}},files:[{type:'text',path:name,text:''},{type:'text',path:other,text:'x'}]}
    const state=glance(s,'Nia',q,'text')
    assert.equal(state,name+' · blank. Saved: '+name+', '+other+'.')
    const shown=name+' · blank. Gespeichert: '+name+', '+other+'.'
    assert.equal(localizeDeskglance(state,'text'),shown,name+' as the name of a document')
    assert.equal(localizeDeskglance(state),shown,name+' without knowing the app')
    assert.equal(localizeDeskglance('Opened text. '+state+' write text · save name'),'Opened text. '+shown+' write text · save name')
    assert.equal(deskConsole({desk:{app:'text',summary:state}},null,'Ready'),shown)
    const edited=glance(s,'Nia',{...q,tabs:{text:{path:name,text:'Open: the door. Saved: nothing'}}},'text')
    assert.equal(localizeDeskglance(edited,'text'),name+' '+t('(unsaved)')+' · Open: the door. Saved: nothing. Gespeichert: '+name+', '+other+'.','what is written in a document is not a label either')
    const board=glance(s,'Nia',p,'paint',{board:name,lines:[1,2,3]})
    assert.equal(board,name+' · 3 strokes. Saved: Dusk.')
    assert.equal(localizeDeskglance(board,'paint'),name+' · '+strokes+' Gespeichert: Dusk.',name+' as the name of a board')
    assert.equal(localizeDeskglance(board),name+' · '+strokes+' Gespeichert: Dusk.')
    const game=glance({...s,files:{[name]:{text:'screen.clear()'}},screen:{title:name},monitor:null},'Nia',p,'games')
    assert.equal(game,name+' open in Code. Saved: '+name+'.')
    assert.equal(localizeDeskglance(game,'games'),t('{name} open in Code.',{name})+' Gespeichert: '+name+'.',name+' as the name of a game')
    assert.equal(localizeDeskglance(game),t('{name} open in Code.',{name})+' Gespeichert: '+name+'.')
    // The text of a note, a list of files and a search result are their owner's from the first word on.
    for(const app of ['notes','text','files','terminal','paint','calculator','printer','monitor','sky'])
      assert.equal(deskConsole({desk:{app,summary:name+', milk and bread'}},null,'Ready'),name+', milk and bread',app+' shows '+name)
  }
  // Where the app itself begins with a label, it is still translated, with and without the app's name.
  const program={...s,screen:{title:'draft',program:'x=1'},files:{draft:{text:'x=2'}}}
  const code=glance(program,'Nia',p,'code')
  assert.equal(code,'Open: draft (unsaved) · x=1. Saved: draft. Installed: none. Inbox: none.')
  for(const shown of [localizeDeskglance(code),localizeDeskglance(code,'code'),deskConsole({desk:{app:'code',summary:code}},null,'Ready')])
    assert.equal(shown,'Geöffnet: draft '+t('(unsaved)')+' · x=1. Gespeichert: draft. Installiert: none. '+t('Inbox:')+' none.')
  assert.equal(localizeDeskglance('Saved: none.','games'),'Gespeichert: none.')
  assert.equal(localizeDeskglance(texts.games,'games'),'Bildschirm · '+t('stopped')+'. Gespeichert: none.')
  assert.equal(localizeDeskglance(texts.home,'home').split('. ')[0],'Fenster: notes, files')
  assert.equal(localizeDeskglance(texts.music,'music'),'Geöffnet: none. Gespeichert: Forest.')
  assert.equal(localizeDeskglance(texts.workshop,'workshop'),t('No design saved yet.')+' '+t('No device or machine exists yet.'))
  // An answer of the Music app stands before its state, and its command list may follow.
  const answer='Write or open a part first.',hint=musicHelp()
  assert.notEqual(t(answer),answer)
  assert.equal(localizeDeskglance(answer+' '+texts.music),t(answer)+' Geöffnet: none. Gespeichert: Forest.')
  assert.equal(localizeDeskglance('Opened music. '+texts.music+' '+hint.english),'Opened music. Geöffnet: none. Gespeichert: Forest. '+hint)
  assert.equal(localizeDeskglance('Opened music. '+texts.music+' play'),'Opened music. Geöffnet: none. Gespeichert: Forest. play')
}finally{
  await setLanguage('en',{save:false});globalThis.fetch=realFetch
}
console.log('Desk labels keep their colon and leave names, errors and program output alone')
