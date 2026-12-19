"""Run without changing the saved room or any LM Studio instance."""
import sys, asyncio, unittest, json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch,Mock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import gpu_budget as g
import server

class Guard(unittest.TestCase):
    def test_interrupted_turn(self):
        import threading
        release=threading.Event()
        def think(data):
            if data['name']=='Leo':release.wait(2)
            return data['name']
        async def check():
            leo=asyncio.create_task(server.resident_turn({'name':'Leo'}))
            await asyncio.sleep(0)
            leo.cancel()
            with self.assertRaises(asyncio.CancelledError):await leo
            try:
                retry=asyncio.create_task(server.resident_turn({'name':'Leo'}))
                self.assertEqual(await server.resident_turn({'name':'Nia'}),'Nia')
                self.assertFalse(retry.done())
            finally:release.set()
            self.assertIsNone(await retry)
            self.assertEqual(await server.resident_turn({'name':'Leo'}),'Leo')
            self.assertFalse(server.in_flight)
        with patch.object(server,'think',side_effect=think) as call:
            asyncio.run(check())
            self.assertEqual(call.call_count,3)
    def test_reserve(self):
        self.assertEqual(g.placement(12000*g.MIB),'max')
        self.assertEqual(g.placement(14000*g.MIB),'off')
        self.assertEqual(g.placement(g.LIMIT),'off')
    def test_alias(self):
        with patch.object(g,'_run',return_value=json.dumps([{"identifier":g.ALIAS,"modelKey":"another"}])) as call:
            self.assertRaises(RuntimeError,g._cpu)
            self.assertEqual(call.call_count,1)
    def test_high(self):
        gpu=Mock()
        gpu.used.return_value=g.LIMIT-550*g.MIB
        with patch.object(g,'Nvidia',return_value=gpu),patch.object(g,'_existing',return_value={'identifier':g.ALIAS}),patch.object(g,'_run') as run:
            asyncio.run(g.watch())
            self.assertEqual(run.call_count,2)
            self.assertEqual(run.call_args_list[0].args,('unload',g.ALIAS))
            self.assertEqual(run.call_args_list[1].args[3],'off')
            gpu.close.assert_called_once()
    def test_invalid_report_isolated(self):
        with TemporaryDirectory() as directory, patch.object(server,'SOLO',''), patch.object(server,'ROOT',Path(directory)), patch.dict(server.os.environ,SIM_MOVEMENT='1'):
            folder=Path(directory)/'training'
            folder.mkdir()
            (folder/'motion-Nia.json').write_text('{"owner":"Nia","peak":1e500}')
            (folder/'motion-Leo.json').write_text('{"owner":"Leo","version":1}')
            self.assertEqual(set(server.movement_reports()),{'Leo'})
    def test_memory_owner(self):
        with TemporaryDirectory() as directory, patch.object(server,'SOLO',''):
            f=Path(directory)/'egg-v1.json'
            with patch.object(server,'DATA',f):
                def record(owner):
                    return dict(owner=owner,brain=dict(experience=dict(version=1,owner=owner,private=owner+' secret')))
                state=dict(session=3,now=2,people=[record('Leo'),record('Nia')])
                raw=json.dumps(state)
                server.write_state(raw)
                for owner,other in [('Leo','Nia'),('Nia','Leo')]:
                    p=f.with_name(owner+'.json')
                    self.assertEqual(json.loads(p.read_text())['private'],owner+' secret')
                    self.assertNotIn(other,p.read_text())
                    if server.os.name=='posix':self.assertEqual(p.stat().st_mode & 0o777,0o600)
                state['people'][0]['owner']='Nia'
                with self.assertRaises(ValueError):server.write_state(json.dumps(state))
                self.assertEqual(f.read_text(),raw)
    def test_busy_file(self):
        with TemporaryDirectory() as directory:
            f=Path(directory)/'save.json'
            f.write_text('old')
            replace=server.os.replace
            def replace_after_two(src,dest):
                self.assertEqual(f.read_text(),'old')
                if swap.call_count<3:raise PermissionError()
                return replace(src,dest)
            with patch.object(server,'DATA',f),patch.object(server.os,'replace',side_effect=replace_after_two) as swap:
                raw=json.dumps({'type':'full','people':[]})
                server.write_state(raw)
                self.assertEqual(f.read_text(),raw)
                self.assertEqual(swap.call_count,3)
                self.assertFalse(f.with_suffix('.pending').exists())
if __name__=='__main__': unittest.main()
