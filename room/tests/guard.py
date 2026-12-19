"""Run without changing the saved room or any LM Studio instance."""
import sys, asyncio, unittest, json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch,Mock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import gpu_budget as g
import server

class Guard(unittest.TestCase):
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
                server.write_state('new')
                self.assertEqual(f.read_text(),'new')
                self.assertFalse(f.with_suffix('.pending').exists())
if __name__=='__main__': unittest.main()
