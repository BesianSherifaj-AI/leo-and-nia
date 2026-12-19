"""Fixed workload, no model access or network. Pass a room directory to compare."""
import json
import sys
from pathlib import Path
import isolated
from explore_awareness import run

def bench(folder):
    isolated.root=folder.resolve(strict=True)
    for count in (1,2):
        result=run("""count=>{
          const {sims,world,advance,command,scene,body}=rig;
          command({type:'restore'});
          const residents=sims.slice(0,count);
          const trial=n=>{
            const samples=[];
            const start=performance.now();
            for(let i=0;i<n;i++){
              const s=performance.now();
              if(i%90===0)for(const a of residents)
                world.act(a,{type:'walk',forward:i%180===0?-.6:.6,right:0});
              advance(1/60);
              if(i%8===0){scene.updateMatrixWorld();for(const a of sims)body.sense(a)}
              samples.push(performance.now()-s);
            }
            const ms=performance.now()-start;
            samples.sort((a,b)=>a-b);
            return {seconds:n/60,p95ms:+samples[Math.floor(n*.95)].toFixed(2),
              overBudget:samples.filter(s=>s>1000/60).length,speed:+(1000*n/60/ms).toFixed(2)};
          };
          trial(360);
          const before=residents.map(a=>a.distance||0);
          const timing=trial(3600);
          return {...timing,travel:residents.map((a,i)=>+(a.distance-before[i]).toFixed(1))};
        }""",count)
        print(folder.parent.name,count,json.dumps(result),flush=True)
        assert min(result['travel'])>20

if __name__=='__main__':
    current=isolated.root
    if len(sys.argv)>1:bench(Path(sys.argv[1]))
    bench(current)
