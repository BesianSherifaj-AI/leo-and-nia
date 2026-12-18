"""Check chat controls, room acoustics and queued commands with no live socket."""
from isolated import fixture
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route('**/*',fixture)
    p.goto('http://sim.test/')
    p.evaluate("""async()=>{
      const {sims,player,world,snapshot,command}=rig;
      const check=(value,message)=>{if(!value)throw Error(message)};
      const $=id=>document.getElementById(id);
      const {mountChat}=await import('./chat.js');
      const [leo,nia]=sims;
      command({type:'restore'});
      player.pos.set(0,0,0);
      leo.pos.set(0,0,8);nia.pos.set(0,0,8.01);
      const view={...world,connected:true,send(data){command(data);return true}};
      const residents=sims.map(a=>({name:a.name,pos:a.pos,online:true,brain:{}}));
      const chat=mountChat(player,residents,view);
      const update=()=>{
        const f=snapshot(true);
        residents.forEach((a,i)=>a.brain=f.people[i+1].brain);
        chat.receive(f);chat.update(null);
        return f;
      };
      const submit=(channel,text)=>{
        $(channel).click();$('message').value=text;$('talk').requestSubmit();
        return update();
      };
      update();
      const counts=()=>sims.map(a=>a.brain.snapshot().queued).join(',');
      submit('room','boundary');
      check(counts()==='1,0','wrong hearing range');
      submit('Nia','direct message');
      check(counts()==='1,1'&&$('range').textContent.includes('queued'),'distant private queue');
      check(!JSON.stringify(leo.brain.snapshot()).includes('direct message'),'wrong recipient');
      command({type:'chat',to:'stranger',text:'drop'});
      command({type:'chat',text:'  '});
      check(update().serial===2,'bad input accepted');
      command({type:'pause',value:true});view.paused=true;
      submit('Leo','draft');
      check(counts()==='1,1'&&$('message').value==='draft','pause discarded a draft');
      command({type:'pause',value:false});view.paused=false;
      submit('Leo','<b>not html</b>');
      check(!$('log').querySelector('b'),'message markup executed');
      for(let i=0;i<120;i++)command({type:'chat',text:'burst '+i,to:'Nia'});
      update();update();
      check($('log').childElementCount===100&&counts()==='2,121','history truncation changed the queue');
      $('history').click();$('log').scrollTop=0;
      command({type:'chat',text:'newest',to:'Nia'});update();
      check($('log').scrollTop<50,'lost place while reading history');
      command({type:'reset',scope:'room'});update();
      check(counts()==='2,122','room reset lost a question');
      command({type:'reset',scope:'minds'});update();
      check(counts()==='0,0'&&!$('log').childElementCount,'minds reset retained text');
    }""")
    browser.close()
print('Chat controls, routing, boundary, queue, pause, reset and scroll passed')