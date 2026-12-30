import test from 'node:test'
import assert from 'node:assert/strict'
import {makeDocument} from './screen-dom.mjs'
import {dressingRoom} from '../web/wearpanel.js'
import {looks} from '../web/cast.js'
import {hairStyles} from '../web/hair-choice.js'

test('Dressing room explains fixed hair next to every unavailable cut and still saves it with dye',async()=>{
  globalThis.document=makeDocument('<head><title>Studio</title></head><body></body>')
  globalThis.IntersectionObserver=class{observe(){} disconnect(){}}
  const sent=[],cast={Leo:{look:{...looks.Leo}},Nia:{look:{...looks.Nia}},Mira:{look:{body:'woman',style:'bob'}}}
  const room={h:{cast},send:async(...a)=>{
    sent.push(a);Object.assign(cast[a[2]].look,a[3].look);return {ok:true}
  }}
  for(const who of Object.keys(cast)){
    const panel=dressingRoom(room,who,false,false)
    try{
      const hair=panel.root.querySelector('details'),cut=hair.querySelector('select'),message=`${who}'s own hair keeps its shape. The colour applies.`
      assert.equal(cut.querySelectorAll('option').length,hairStyles.length)
      assert.ok(!hair.textContent.includes(message))
      for(const style of hairStyles){
        cut.value=style;cut.onchange()
        assert.equal(hair.textContent.includes(message),who!=='Mira'&&style!==looks[who]?.style,`${who} ${style}`)
      }
      if(who==='Mira')continue
      cut.value='bald';cut.onchange()
      const dye=hair.querySelectorAll('input')[0],apply=hair.querySelector('button')
      dye.value='#287bff';dye.oninput()
      assert.equal(apply.disabled,false)
      await apply.onclick()
      assert.deepEqual(sent.at(-1),['resident','edit',who,{look:{style:'bald',hair:'#287bff'}}])
      panel.refresh()
      assert.ok(hair.textContent.includes(message),'saved cut keeps the explanation')
      cut.value=looks[who].style;cut.onchange()
      assert.ok(!hair.textContent.includes(message),'supported cut clears the explanation')
      cut.value='bald';cut.onchange()
      cast[who].look.body=who==='Leo'?'woman':'man';panel.refresh()
      assert.ok(!hair.textContent.includes(message),'a different, configurable body can show the cut')
    }finally{panel.dispose()}
  }
})

for(const who of ['Leo','Nia','Mira'])test('Dressing room natural colour · '+who,async()=>{
  globalThis.document=makeDocument('<head><title>Studio</title></head><body></body>')
  globalThis.IntersectionObserver=class{observe(){} disconnect(){}}
  const cast={[who]:{look:{...looks[who],hair:'#287bff'}}},sent=[]
  const panel=dressingRoom({h:{cast},send:async(...a)=>{sent.push(a);Object.assign(cast[who].look,a[3].look);return {ok:true}}},who,false,false)
  try{
    const hair=panel.root.querySelector('details'),[dye]=hair.querySelectorAll('input')
    const restore=[...hair.querySelectorAll('button')].find(b=>b.getAttribute('data-hair')==='natural')
    if(who==='Mira'){assert.equal(restore,undefined);return}
    assert.ok(restore,'missing Natural colour button')
    const apply=hair.querySelector('button')
    restore.onclick()
    assert.equal(dye.value,looks[who].hair)
    assert.equal(cast[who].look.hair,'#287bff','the edit is a draft until applied')
    assert.equal(apply.disabled,false)
    await apply.onclick()
    assert.deepEqual(sent,[['resident','edit',who,{look:{hair:looks[who].hair}}]])
    assert.equal(cast[who].look.hair,looks[who].hair)
  }finally{panel.dispose()}
})

test('Dressing room explains unavailable roots separately from the cut',()=>{
  globalThis.document=makeDocument('<head><title>Studio</title></head><body></body>')
  globalThis.IntersectionObserver=class{observe(){} disconnect(){}}
  const cast={Leo:{look:{...looks.Leo}},Nia:{look:{...looks.Nia,roots:'#eee1c7'}},Mira:{look:{style:'bob'}}}
  for(const [who,{look}] of Object.entries(cast)){
    const panel=dressingRoom({h:{cast}},who,false,false)
    try{
      const hair=panel.root.querySelector('details'),[,roots,natural]=hair.querySelectorAll('input')
      const notice=`${who}'s hair uses the dye from root to tip.`
      assert.equal(hair.textContent.includes(notice),who==='Nia','stored tint')
      roots.value='#eee1c7';roots.oninput()
      assert.equal(hair.textContent.includes(notice),who!=='Mira','draft tint')
      assert.ok(!hair.textContent.includes('keeps its shape'),'default cut needs no notice')
      natural.checked=true;natural.onchange()
      assert.ok(!hair.textContent.includes(notice),'cleared tint needs no notice')
      if(who==='Mira')continue
      look.body=who==='Leo'?'woman':'man';panel.refresh()
      roots.value='#3f5fa8';roots.oninput()
      assert.ok(!hair.textContent.includes(notice),'a configurable body can show the tint')
    }finally{panel.dispose()}
  }
})
