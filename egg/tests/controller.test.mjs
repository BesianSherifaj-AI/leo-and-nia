// Synthetic async turns only. No browser, model, disk state or server required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick } from '../web/engine.js';
import { controller } from '../web/controller.js';

const walk = {op:'walk', amount:1};
const turn = {op:'turn', amount:50};
const decision = (actions=[], reply='', intent='Activity', checkAgain=false) =>
  ({actions, reply, intent, checkAgain});

function rig(t, s=createWorld()) {
  t.mock.timers.enable({apis:['setTimeout']});
  const calls = [], speech = [];
  function api(path, data) {
    assert.equal(path,'turn');
    const pending = Promise.withResolvers();
    calls.push({...pending, ...structuredClone(data)});
    return pending.promise;
  }
  const c = controller(s,api,n=>'frame-'+n,()=>{},(who,text)=>speech.push({who,text}));
  c.setModel({ready:true,model:'test'});
  function find(n, i=0) {
    const call = calls.filter(x=>x.context.name===n)[i];
    assert.ok(call,'missing call '+i+' for '+n);
    return call;
  }
  async function complete(n, data, i=0) {
    const call = find(n,i);
    call.resolve(data);
    await call.promise;
    await Promise.resolve();
  }
  return {s,c,calls,speech,find,complete};
}

for (const name of ['Leo','Nia']) {
  const peer = name==='Leo'?'Nia':'Leo';
  test(name+' private turn cannot publish, move or answer after room interruption', async t=>{
    const {s,c,speech,find,complete}=rig(t);
    const first = c.chat(name,'reject-private-1');
    c.step();
    const newer = c.chat('Room','current-public-2');
    assert.notEqual(first.id,newer.id);
    assert.equal(first.at,newer.at);
    await complete(name,decision([walk],'discard-late-1'));
    assert.equal(s.people[name].queue.length,0);
    assert.equal(s.chat.length,2);
    c.step();
    assert.equal(c.frames[name].trace.requestId,newer.id);
    for (const call of [find(name,1),find(peer)]) {
      assert.equal(call.context.request.text,newer.text);
      assert.equal(call.context.channel,'Room');
      assert.doesNotMatch(JSON.stringify(call.context),/reject-private-1|discard-late-1/);
    }
    await complete(name,decision([],'room response'),1);
    assert.deepEqual(speech.map(r=>r.text),['room response']);
    assert.equal(s.minds[name].requests[name].status,'interrupted');
  });

  test(name+' private replies and activity labels stay out of both public prompts and speech',async t=>{
    const {s,c,speech,find,complete}=rig(t);
    c.chat(name,'private-synthetic-question');
    c.step();
    await complete(name,decision([],'private-synthetic-answer','private-synthetic-label'));
    assert.equal(s.chat.at(-1).channel,name);
    assert.equal(s.chat.at(-1).text,'private-synthetic-answer');
    assert.deepEqual(speech,[]);
    c.chat('Room','Public');
    c.step();
    for(const call of [find(peer),find(name,1)]) {
      assert.doesNotMatch(JSON.stringify(call.context),/private-synthetic/);
    }
  });

  test(name+' stop rejects a late success and leaves no pending movement',async t=>{
    const {s,c,complete}=rig(t);
    c.chat(name,'Cancel this');
    c.step();
    c.stop(name);
    await complete(name,decision([turn],'late answer'));
    c.step();
    assert.equal(s.minds[name].requests[name].status,'stopped');
    assert.equal(s.people[name].queue.length,0);
    assert.equal(s.chat.length,1);
  });

  test(name+' stop during execution cannot be classified from an earlier result',async t=>{
    const {s,c,complete}=rig(t);
    c.chat(name,'Stop mid-turn');
    c.step();
    await complete(name,decision([turn]));
    tick(s,.05);
    assert.equal(s.people[name].action.op,'turn');
    c.stop(name);
    c.step();
    assert.equal(s.minds[name].requests[name].status,'stopped');
    assert.equal(s.people[name].action,null);
  });

  test(name+' correction during execution closes the superseded direct request',async t=>{
    const {s,c,complete}=rig(t);
    c.chat(name,'Private activity');
    c.step();
    await complete(name,decision([turn]));
    tick(s,.05);
    c.chat('Room','Replace that');
    c.step();
    assert.equal(s.people[name].action,null);
    assert.equal(s.minds[name].requests[name].status,'interrupted');
  });
}

for(const kind of ['Minds','Everything']){
  test(kind+' reset drops old trace, pending answer, documents and speech',async t=>{
    const {s,c,speech,complete}=rig(t);
    const before=s.session;
    c.chat('Leo','old-session-private');
    c.step();
    c.change(kind);
    await complete('Leo',decision([turn],'old-session-private-reply'));
    c.step();
    assert.notEqual(s.session,before);
    assert.equal(c.frames.Leo,undefined);
    assert.doesNotMatch(JSON.stringify(s),/old-session-private/);
    assert.deepEqual(speech,[]);
    assert.equal(s.people.Leo.queue.length,0);
  });
}

test('environment reset preserves the outcome of completed requests',async t=>{
  const {s,c,complete}=rig(t);
  c.chat('Nia','Hi');
  c.step();
  await complete('Nia',decision([],'Hi'));
  const done=s.minds.Nia.requests.Nia.status;
  assert.equal(done,'answered');
  c.change('Environment');
  assert.equal(s.minds.Nia.requests.Nia.status,done);
});

test('deferred error from old request cannot override new request',async t=>{
  const {s,c,find,complete}=rig(t);
  c.chat('Leo','first');
  c.step();
  c.chat('Leo','replacement');
  find('Leo').reject(new Error('stale failure'));
  await Promise.resolve();
  c.step();
  assert.equal(find('Leo',1).context.request.text,'replacement');
  await complete('Leo',decision([],'Okay, no problem.'),1);
  assert.equal(s.minds.Leo.requests.Leo.status,'answered');
  assert.equal(s.chat.at(-1).text,'Okay, no problem.');
  assert.doesNotMatch(JSON.stringify(s),/stale failure/);
});

test('pause drops outdated response and resumes the same pending request once',async t=>{
  const {s,c,calls,find,complete}=rig(t);
  const first=c.chat('Leo','pause pending');
  c.step();
  c.pause(true);
  await complete('Leo',decision([walk],'late'));
  c.step();
  assert.equal(calls.length,1);
  assert.equal(s.chat.length,1);
  c.pause(false);
  c.step();
  c.step();
  assert.equal(calls.length,2);
  assert.equal(find('Leo',1).context.request.text,first.text);
  assert.equal(c.frames.Leo.trace.requestId,first.id);
  await complete('Leo',decision([],'resumed'),1);
  assert.equal(s.chat.at(-1).text,'resumed');
});

test('an invalid action batch does not run its valid prefix',async t=>{
  const {s,c,complete}=rig(t);
  c.chat('Leo','test invalid');
  c.step();
  await complete('Leo',decision([turn,{op:'invalid'}],'should not be published'));
  assert.equal(s.minds.Leo.requests.Leo.status,'error');
  assert.equal(s.chat.length,1);
  assert.equal(s.people.Leo.queue.length,0);
});

test('owner evidence survives actual history trimming and restore before first model call',t=>{
  const s=createWorld();
  const initial=controller(s,()=>assert.fail('unexpected API call'),()=>null,()=>{},()=>{});
  const privateIds={};
  for(const n of ['Leo','Nia']) privateIds[n]=initial.chat(n,'retained-only-'+n).id;
  for(let i=0;i<905;i++) initial.chat('Room','room '+i);
  assert.ok(!s.chat.find(m=>Object.values(privateIds).includes(m.id)),'must actually trim');
  const restored=JSON.parse(JSON.stringify(s));
  const {c,find}=rig(t,restored);
  tick(restored,1);
  c.step();
  for(const n of ['Leo','Nia']) {
    assert.equal(restored.minds[n].requests[n].id,privateIds[n]);
    assert.equal(restored.minds[n].requests[n].text,'retained-only-'+n);
    assert.equal(restored.minds[n].requests[n].status,'interrupted');
    assert.doesNotMatch(JSON.stringify(find(n).context),/retained-only-/);
    assert.equal(find(n).context.request.text,'room 904');
  }
});

test('a follow-up decision waits for a measured result and the repeated sequence is bounded',async t=>{
  const {s,c,calls,find,complete}=rig(t);
  c.chat('Nia','Turn around');
  c.step();
  for(let i=0;i<2;i++){
    await complete('Nia',decision([turn],'','turn',true),i);
    c.step();
    assert.equal(calls.length,i+1);
    tick(s,.65);
    c.step();
    tick(s,.45);
    c.step();
    const result=find('Nia',i+1).context.practice.at(-1);
    assert.equal(result.op,'turn');
    assert.equal(result.ok,true);
  }
  await complete('Nia',decision([turn],'','turn',true),2);
  tick(s,.65);
  c.step();
  assert.equal(calls.length,3);
  assert.equal(s.minds.Nia.requests.Nia.status,'limit reached');
  assert.equal(s.skills.Nia.turn.ok,2);
});
