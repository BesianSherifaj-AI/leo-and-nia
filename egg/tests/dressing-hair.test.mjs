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
