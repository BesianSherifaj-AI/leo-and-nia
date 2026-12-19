"""Independent actions at the model boundary. No network, renderer uses CPU."""
import json
import sys
from playwright.sync_api import sync_playwright
from isolated import fixture, root

cases = sys.argv[1:] or ['Leo', 'Nia', 'Leo-player', 'Nia-player', 'Leo-floor', 'Nia-floor',
                         'Leo-first-return', 'Nia-first-return', 'Leo-first-floor', 'Nia-first-floor',
                         'Leo-refusal', 'Nia-timeout', 'Leo-reload', 'Nia-interrupt', 'Leo-drop', 'Leo-lab',
                         'Nia-first-busy','Leo-retry','Nia-retry-refuse']
skills = json.loads((root / 'training/grips.json').read_text())
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu'])
    page = browser.new_page()
    page.on('pageerror', lambda e: print(e.stack, flush=True))
    page.add_init_script("window.__SIM_ENGINE='isolated'")
    page.route('**/*', fixture)
    for case in cases:
        page.goto('http://sim.test/')
        result = page.evaluate("""([skills,scenario])=>{
          const {sims,people,player,physical,body,objects,advance,snapshot,world,command}=rig;
          const fruit=objects.find(o=>o.key==='apple'), outcomes=[], steps=[], heard=[];
          const a=sims.find(p=>scenario.startsWith(p.name)), b=sims.find(p=>p!==a);
          const check=(test,msg)=>{if(!test)throw new Error(msg+' '+JSON.stringify({steps,outcomes}))};
          for(const [i,p] of sims.entries()){
            check(p.motor.load(skills[i]),'No grip');
            const outcome=p.brain.outcome, listen=p.brain.listen;
            p.brain.outcome=(...args)=>{outcomes.push([p.name,...args]);return outcome(...args)};
            p.brain.listen=(from,...args)=>{heard.push([p.name,from.name,...args]);return listen(from,...args)};
          }
          if(scenario.includes('floor'))fruit.pos.set(.19,.092,-.37);
          if(scenario.includes('first')){
            const nia=a.name==='Nia',floor=scenario.includes('floor');
            player.pos.x=floor?(nia?-.19:.45):(nia?.24:0);
            a.pos.x+=floor?(nia?-.16:-.19):(nia?-.13:0);
            if(floor)fruit.pos.set(nia?-1.48:1.36,.48,1.72);
            for(const p of people)body.pose(p,0);
          }
          const sample=p=>[p.pos.x,p.pos.z,p.angle,p.sensation.right.grip].map(n=>+Number(n).toFixed(3));
          const tick=()=>advance(1/60), exchange=()=>snapshot(false).exchange;
          const step=(i,text)=>steps.push([i,text,sample(a),sample(b),fruit.pos.toArray().map(x=>+x.toFixed(3))]);
          for(let i=0;i<90;i++)tick();
          const act=(p,type,peer=p===a?b:a)=>world.act(p,{type,target:peer.name,item:'apple'});
          if(scenario.includes('lab')){
            world.act(a,{type:'offer_apple'});
            check(!world.senses(b).sensedOffer&&heard[0].at(-1)==='handoff','Lab should have its own invitation');
            check(!act(b,'accept'),'Ordinary accept cannot enter lab');
            world.act(b,{type:'receive_apple'});
            for(let i=0;i<5000;i++){
              tick();
              if(i%10===0&&!exchange().active)break;
            }
            check(exchange().ok&&exchange().shared&&exchange().solo>=60&&b.sensation.right.holding==='apple','Lab failed');
            return {lab:exchange().status};
          }
          if(scenario.includes('refusal')){
            check(!act(a,'offer')&&!a.study.active&&!heard.length,'Empty hand cannot fetch automatically');
            check(!act(b,'accept')&&!act(b,'decline'),'Missing offer accepted or declined');
          }
          function approachPlayer(){
            world.act(a,{type:'approach',target:'You'});
            for(let i=0;i<1800&&a.nav.active;i++)tick();
            step(0,'After approach');
            check(outcomes.some(([,_,ok,k])=>ok&&k==='approach')&&a.sight.You&&a.pos.distanceTo(player.pos)<1.54,'Unable to approach player');
          }
          if(scenario.includes('busy')){
            world.act(b,{type:'pickup',target:'pen'});
            for(let i=0;i<4300&&b.study.active;i++)tick();
            check(b.sensation.right.holding==='pen'&&!b.study.active,'Busy setup failed');
          }
          if(scenario.includes('first')){
            approachPlayer();
            check(!a.sensation.right.grip&&!a.study.active&&!heard.length,'Unexpected early pickup or offer');
          }
          world.act(a,{type:'pickup',target:'apple'});
          for(let i=0;i<4300&&a.study.active;i++){
            tick();
            if(a.study.status().status!==steps.at(-1)?.[1])step(i,a.study.status().status);
          }
          for(let i=0;i<60;i++)tick();
          check(!a.study.active&&a.sensation.right.holding==='apple','Pickup failed');
          check(!exchange()?.active&&!heard.length,'Pickup created an offer');
          if(scenario.includes('busy')){
            check(!act(a,'offer')&&exchange().code==='busy'&&!heard.length,'Unrequested handoff');
            for(let i=0;i<90;i++)tick();
            check(a.sensation.right.holding==='apple'&&b.sensation.right.holding==='pen','Forced release while busy');
            check(world.act(a,{type:'offer',target:b.name,item:'apple',askWhileMoving:true}),'Could not ask busy partner');
            check(heard.length===1&&world.senses(b).sensedOffer,'Offer unheard while carrying');
            check(act(b,'decline')&&exchange().code==='declined','Busy hand cannot decline');
            check(a.sensation.right.holding==='apple'&&b.sensation.right.holding==='pen','Refusal disturbed grip');
            check(world.act(a,{type:'offer',target:b.name,item:'apple',askWhileMoving:true}),'Second invitation failed');
            check(!act(b,'accept')&&exchange().code==='busy','Transfer with occupied hand');
            check(b.sensation.right.holding==='pen','Accept forced release');
            return {code:exchange().code};
          }
          if(scenario.includes('player')){
            approachPlayer();
            check(a.sensation.right.holding==='apple','Grip lost on approach');
          }
          if(scenario.includes('refusal')){
            const pos=b.pos.clone();
            b.pos.set(.4,.016,-6.6);
            check(!act(a,'offer')&&!heard.length&&exchange().status.includes('hearing'),'Out of range offer');
            b.pos.copy(pos);
            world.act(b,{type:'approach',target:'You'});
            check(!act(a,'offer')&&!heard.length&&exchange().code==='busy'&&b.nav.active,'Busy actor interrupted');
            b.nav.end('End test navigation');
          }
          if(scenario.includes('retry')){
            world.act(b,{type:'approach',target:'You'});
            check(!act(a,'offer')&&exchange().code==='busy'&&!heard.length,'First try while moving');
            check(world.act(a,{type:'offer',target:b.name,item:'apple',askWhileMoving:true}),'Retry missing');
            check(b.nav.active&&heard.length===1&&world.senses(b).sensedOffer,'Offer interrupted recipient');
            if(scenario.includes('refuse')){
              check(act(b,'decline')&&b.nav.active&&exchange().code==='declined','Decline changed navigation');
            }else{
              check(act(b,'accept')&&!b.nav.active&&exchange().code==='accepted','Consent while moving');
            }
            return {code:exchange().code};
          }
          const before=[...a.pos.toArray(),...b.pos.toArray()];
          check(act(a,'offer'),'Offer failed');
          check(world.senses(b).sensedOffer?.from===a.name&&!world.senses(a).sensedOffer,'Offer sensors');
          check(snapshot(true).people[people.indexOf(b)].senses.sensedOffer.item==='apple','Offer snapshot');
          for(let i=0;i<90;i++)tick();
          const offer=world.senses(b).sensedOffer;
          check(!b.task&&a.task&&heard.length===1&&heard[0][7]===offer.id&&!heard[0][3]&&heard[0][4],'Offer propagation');
          check(offer.secondsLeft>0&&offer.secondsLeft<22&&world.senses(a).coordination.phase==='offered'&&
            !world.senses(b).coordination,'Pending offer scope');
          if(scenario.includes('refusal')){
            check(!world.act(b,{type:'accept',target:a.name,item:'apple',offerId:offer.id-1})&&
              world.senses(b).sensedOffer.id===offer.id,'Stale response must not bind');
          }
          check([...a.pos.toArray(),...b.pos.toArray()].every((x,i)=>x===before[i]),'Movement before acceptance');
          if(scenario.includes('refusal')||scenario.includes('timeout')||scenario.includes('reload')){
            world.onAnswer(b,{type:'wait'});
            check(exchange().active,'An unrelated response cannot decide consent');
            world.act(b,{type:'receive_apple'});
            check(!b.task&&world.senses(b).sensedOffer,'Lab cannot accept ordinary offers');
            if(scenario.includes('refusal')){
              check(act(b,'decline')&&exchange().code==='declined','Decline failed');
              check(outcomes.some(([,_,ok,k])=>k==='decline'&&ok),'Decline outcome');
            }else if(scenario.includes('reload')){
              command({type:'restore',state:JSON.parse(JSON.stringify(snapshot(true)))});
              check(exchange().code==='interrupted','Reload should not reuse consent');
            }else{
              for(let i=0;i<1400;i++)tick();
              check(exchange().code==='timeout','Timeout missing');
            }
            check(!world.senses(b).sensedOffer&&!exchange().active&&!a.task&&!b.task,'Stale pending offer');
            check(!act(b,'accept'),'Delayed response incorrectly accepted');
            for(let i=0;i<100;i++)tick();
            check(heard.length===1&&a.sensation.right.holding==='apple'&&!b.sensation.right.grip,'Unsolicited transfer');
            check(outcomes.some(([,_,ok,k])=>k==='offer'&&ok===false),'Missing offer outcome');
            return {code:exchange().code};
          }
          check(act(b,'accept'),'Accept failed');
          check(!world.senses(b).sensedOffer,'Stale offer');
          if(scenario.includes('drop')){
            for(let i=0;i<30;i++)tick();
            // One lateral impulse to the apple, preserving all positions.
            const state=physical.snapshot(false),v=state.bodies.find(o=>o.key==='apple').v;
            v[0]-=4.3*Math.cos(a.angle);v[2]+=4.3*Math.sin(a.angle);
            physical.restore(state);
            for(let i=0;i<300;i++)tick();
            const x=exchange();
            check(!x.active&&!x.ok&&x.drops===1&&x.retries===0,'Unexpected recovery');
            check(!b.task&&!a.task&&!a.study.active&&!b.study.active&&heard.length===1,'Unrequested continuation');
            check(fruit.pos.y<.11&&!a.sensation.right.grip&&!b.sensation.right.grip,'Failed to knock apple free');
            for(const kind of ['offer','accept'])check(outcomes.filter(([,_,ok,k])=>k===kind&&!ok).length===1,kind);
            return {code:x.code,drops:x.drops,retries:x.retries};
          }
          if(scenario.includes('interrupt')){
            for(let i=0;i<30;i++)tick();
            world.act(b,{type:'stop'});
            for(let i=0;i<200;i++)tick();
            check(!exchange().active&&exchange().code==='failed','Stop ignored');
            check(!b.task&&!a.task&&!a.study.active&&!b.study.active,'Unrequested continuation');
            check(a.sensation.right.holding==='apple'&&!b.sensation.right.grip,'Unexpected transfer after stop');
            return {code:exchange().code};
          }
          let shared=0,solo=0,seen=false;
          for(let i=0;i<4050;i++){
            tick();
            const h=a.sensation.right,q=b.sensation.right;
            if(b.sight.apple)seen=true;
            if(h.shared===b.name&&q.shared===a.name)shared++;
            if(q.holding==='apple'&&!h.grip)solo++;else solo=0;
            if(i%10===0){
              const info=exchange();
              if(steps.at(-1)?.[1]!==info.status||i%500===0)step(i,info.status);
              if(!info.active)break;
            }
          }
          check(exchange().ok&&shared&&solo>=58&&seen,'Transfer failed');
          for(const kind of ['pickup','offer','accept'])check(outcomes.filter(([,_,ok,k])=>k===kind&&ok).length===1,kind);
          for(let i=0;i<120;i++)tick();
          check(b.sensation.right.holding==='apple'&&!a.sensation.right.grip,'Unstable grip');
          if(scenario.includes('return')){
            check(act(b,'offer')&&act(a,'accept'),'Return offer failed');
            for(let i=0;i<4050;i++){
              tick();
              if(i%20)continue;
              const e=exchange();
              if(steps.at(-1)?.[1]!==e.status||i%500===0)step(i,e.status);
              if(!e.active)break;
            }
            check(exchange().ok&&exchange().shared&&exchange().solo>=60&&a.sensation.right.holding==='apple','Return failed');
          }
          return {shared,solo,steps:steps.length,outcomes};
        }""", [skills, case])
        print(case, result, flush=True)
    browser.close()
