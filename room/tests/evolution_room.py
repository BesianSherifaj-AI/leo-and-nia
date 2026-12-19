"""Real runtime and save/restore checks with controlled aliases, no LM or training."""
from explore_awareness import run

TEST = """async () => {
  const {command,snapshot,advance,world,sims}=window.rig;
  command({type:'restore'});
  const [leo,nia]=sims,frame=()=>advance(1/60);
  for(let i=0;i<10;i++)frame();
  const original={thinking:leo.profile.thinking,vision:leo.profile.vision};
  const trial={owner:'Leo',rig:leo.evolution.snapshot().rig,sequence:1,heldOut:true,
    kind:'trial',baseline:original,candidate:{...original,thinking:'controlled-trial'},cases:[]};
  for(const group of ['solo','paired'])for(const check of ['grip','release','agency','perception','privacy']){
    for(let i=0;i<2;i++)trial.cases.push({id:String(trial.cases.length+1),group,check,
      before:!['grip','perception'].includes(check),after:true});
  }
  command({type:'candidate',name:'Nia',report:trial});frame();
  const unaffected=nia.profile.thinking===original.thinking;
  command({type:'candidate',name:'Leo',report:trial});frame();
  const deployed=leo.profile.thinking==='controlled-trial';
  world.capture=()=>'';
  const called=[];
  world.request=async(_,state)=>{
    called.push([state.name,state.profile.thinking]);
    if(state.profile.thinking==='controlled-trial')throw Error('Model unavailable');
    return {action:{type:'wait'},goal:'keep'};
  };
  world.act(leo,{type:'turn',yaw:15});
  for(let i=0;i<45;i++)frame();
  const saved=JSON.parse(JSON.stringify(snapshot(true)));
  const episode=saved.people.find(p=>p.owner==='Leo').evolution.episodes.find(e=>e.action==='turn');
  command({type:'restore',state:saved});
  const preserved=leo.evolution.snapshot().previous?.thinking===original.thinking;
  for(let n=0;n<4;n++){
    leo.brain.refresh();leo.brain.tick();
    await Promise.resolve();await Promise.resolve();frame();
  }
  return {unaffected,deployed,preserved,archived:!!episode,called,
    restored:leo.profile.thinking===original.thinking&&nia.profile.thinking===original.thinking,
    status:leo.evolution.snapshot().status};
}"""

if __name__ == '__main__':
    result = run(TEST)
    assert all(result[k] for k in ('unaffected', 'deployed', 'preserved', 'archived', 'restored')), result
    assert [alias for _, alias in result['called'][:3]] == ['controlled-trial'] * 3, result
    assert len(result['called']) == 4 and result['called'][-1][1] != 'controlled-trial', result
    print(result)
