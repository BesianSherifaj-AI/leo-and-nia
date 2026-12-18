"""Disposable room only. Introduce one impulse per tool during real marking."""
from pathlib import Path
import os,sys,asyncio
root=Path(__file__).resolve().parents[1]
def perturb(source,trial=0):
    target='      b.marking=true;\n'
    assert source.count(target)==1 and type(trial)==int
    return source.replace(target,target+'      knock(b);\n')+"""
const hits={},trial="""+str(trial)+""";
function knock(b){
  const key=b.o.key;
  const h=b.supports[0];
  if(!h||!['pen','eraser'].includes(key))return;
  hits[key]=(hits[key]||0)+1;
  if(hits[key]!==2*(key==='pen'?65+trial*13%95:8+trial%5))return;
  b.v.x-=3.9+.25*(trial%5);
  b.v.z+=(key==='pen'?1:-1)*(2.35+.2*(trial%4));
  b.w.z+=(trial%3-1)*2.35;
  console.log('Isolated drop impulse: '+key);
}
"""
if __name__=='__main__':
    sys.path.insert(0,str(root))
    os.environ['SIM_PORT']='18743'
    os.environ['SIM_DATA']=str(root.parent/'SIM-data'/'trial-18743')
    import server
    assert server.PORT==18743 and server.DATA.parent.name=='trial-18743'
    original=server.static
    async def fixture(request):
        if request.match_info['path']!='physical.js':
            return await original(request)
        source=perturb((root/'physical.js').read_text('utf8'),int(os.environ.get('DROP_TRIAL','0')))
        return server.web.Response(content_type='application/javascript',text=source)
    server.static=fixture
    asyncio.run(server.main())
