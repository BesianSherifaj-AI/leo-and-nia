"""Run a separate demo room with a single physical knock to a held apple."""
from pathlib import Path
import sys, os, asyncio
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
os.environ['SIM_PORT']='18743'
os.environ['SIM_DATA']=str(root.parent/'SIM-data'/'trial-18743')
import server
assert server.PORT==18743 and server.DATA.parent.name=='trial-18743'
original=server.static
async def fixture(request):
    if request.match_info['path']!='physical.js':
        return await original(request)
    source=(root/'physical.js').read_text('utf8')
    hook='    physicalKnock(b);'
    target='      if(b.points.length)wideContact(b,t);'
    assert source.count(target)==1
    # Perturb velocity once. Do not set position, grip, decisions or actions.
    code="""
let knocked=false, supported=0;
function physicalKnock(b){
  if(knocked||b.o.key!=='apple'||b.p.y<1.21)return;
  const donor=b.supports[0];
  if(!donor||++supported<105)return;
  const angle=donor.a.angle;
  knocked=true;
  b.v.x-=4.3*Math.cos(angle);
  b.v.z+=4.3*Math.sin(angle);
  console.log("Isolated trial applied one impulse to the apple.");
}
"""
    source=source.replace(target,target+'\n'+hook)
    return server.web.Response(content_type='application/javascript',text=source+code)
if __name__=='__main__':
    server.static=fixture
    asyncio.run(server.main())
