"""Offline desktop tests. No HTTP listener, renderer, GUI, GPU or real LM Studio."""
import asyncio
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import cloud_replica
import desktop
import gpu_budget as gpu
import intelligence
import local_duet
import server


class Placement(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.models = local_duet.Models(tmp.name)
        self.enterContext(patch.object(local_duet, 'active', None))
        self.live = {'evolution-leo':dict(identifier='evolution-leo',modelKey=gpu.MODEL),
                     'someone-else':dict(identifier='someone-else',modelKey=local_duet.TEXT)}
        self.gpu = self.enterContext(patch.object(gpu,'Nvidia')).return_value
        self.gpu.memory.return_value = (24564*gpu.MIB,1000*gpu.MIB)
        self.gpu.used.return_value = 1000*gpu.MIB
        self.cli = self.enterContext(patch.object(gpu,'_run',side_effect=self.command))

    def command(self,*args):
        if args[0]=='ls':
            return json.dumps([dict(modelKey=gpu.MODEL,vision=True),dict(modelKey=local_duet.TEXT)])
        if args[0]=='ps':
            return json.dumps(list(self.live.values()))
        if args[0]=='load':
            key=args[1]
            name=args[args.index('--identifier')+1]
            self.assertNotIn(name,self.live)
            self.live[name]=dict(identifier=name,modelKey=key,vision=key==gpu.MODEL,
                                 parallel=int(args[args.index('--parallel')+1]),
                                 contextLength=int(args[args.index('-c')+1]))
        elif args[0]=='unload':
            self.assertTrue(args[1].startswith('leo-nia-'))
            del self.live[args[1]]
        else:
            self.fail(args)

    def test_shared_speech_separate_sight(self):
        self.assertFalse(cloud_replica.duet())
        self.models.prepare(Mock())
        self.assertTrue(cloud_replica.duet())
        self.assertEqual(len(self.live),5)
        catalog = self.models.catalog({name:item.get('vision',False) for name,item in self.live.items()})
        self.assertEqual(catalog,{'evolution-leo':True,'evolution-nia':True,'someone-else':False})
        with patch.object(intelligence,'HTTPConnection') as factory:
            client=factory.return_value
            response=client.getresponse.return_value
            response.status=200
            for name in ('leo','nia'):
                for schema in ('dialogue','speech','focus','movement','thinking','self','coordinates'):
                    target=self.models.alias('speech' if schema in ('dialogue','speech','focus') else name)
                    response.read.return_value=json.dumps(dict(model=target,choices=[
                        dict(finish_reason='stop',message=dict(content='ok'))])).encode()
                    payload=dict(model='evolution-'+name,messages=[],max_tokens=120,
                                 response_format=dict(json_schema=dict(name=schema)))
                    self.assertEqual(intelligence._completion(payload),'ok')
                    self.assertEqual(json.loads(client.request.call_args.args[2])['model'],target)
                    self.assertEqual(payload['model'],'evolution-'+name)
            response.read.return_value=b'{"model":"other"}'
            with self.assertRaisesRegex(RuntimeError,'Unexpected'):
                intelligence._completion(payload)
        self.models.release()
        self.assertEqual(set(self.live),{'someone-else','evolution-leo'})
        self.assertFalse(cloud_replica.duet())
        self.assertFalse(self.models.record.exists())

    def test_busy_gpu_does_not_load_or_evict(self):
        self.gpu.memory.return_value=(24564*gpu.MIB,24000*gpu.MIB)
        with self.assertRaisesRegex(RuntimeError,'busy'):
            self.models.prepare(Mock())
        self.assertEqual([c.args[0] for c in self.cli.call_args_list],['ls'])
        self.assertFalse(self.models.record.exists())

    def test_partial_setup_and_interrupted_launch(self):
        self.gpu.used.side_effect=[1000*gpu.MIB,5000*gpu.MIB,16000*gpu.MIB]
        with self.assertRaisesRegex(RuntimeError,'busy'):
            self.models.prepare(Mock())
        self.assertEqual(len(self.live),3)
        recovered=local_duet.Models(self.models.record.parent)
        recovered.release()
        self.assertEqual(set(self.live),{'someone-else','evolution-leo'})

    def test_changed_alias_never_removed(self):
        self.models.prepare(Mock())
        alias=self.models.alias('leo')
        self.live[alias]['modelKey']='changed'
        with self.assertRaisesRegex(RuntimeError,'verify'):
            self.models.release()
        self.assertTrue(self.models.record.exists())
        self.assertIn(alias,self.live)
        self.assertEqual(len(self.live),3)

    def test_invalid_lease_does_not_touch_lms(self):
        self.models.record.write_text('evolution-leo')
        with self.assertRaisesRegex(RuntimeError,'Invalid'):
            self.models.release()
        self.cli.assert_not_called()


class Controller(unittest.IsolatedAsyncioTestCase):
    async def test_simulated_start_and_stop(self):
        # No Tk, browser, socket or model process may start in this test.
        tk = self.enterContext(patch.object(desktop,'tk'))
        self.enterContext(patch.object(desktop,'messagebox'))
        models = self.enterContext(patch.object(desktop,'Models')).return_value
        models.record.exists.return_value=False
        endpoint = Mock()
        events = []
        models.prepare.side_effect = lambda progress: events.append('prepared')
        models.release.side_effect = lambda: events.append('offloaded')
        async def fake_main(control):
            ready = control.ready
            events.append('saved')
            ready.set()
            await control.closed.wait()
        self.enterContext(patch.object(server,'main',fake_main))
        host=AsyncMock()
        host.closed=False
        self.enterContext(patch.object(server,'HOST',host))
        real_control = server.DesktopControl
        def configure(m):
            control = real_control(m)
            async def checkpoint(msg):
                events.append(msg['type'])
                control.flushed.set_result(True)
            host.send_json.side_effect=checkpoint
            return control
        self.enterContext(patch.object(server,'DesktopControl',side_effect=configure))
        def fake_open():
            events.append('opened')
            tk.Tk.return_value.protocol.call_args.args[1]()
        self.enterContext(patch.object(desktop,'open_room',side_effect=fake_open))
        await asyncio.wait_for(desktop.controller(endpoint),3)
        endpoint.assert_called_once()
        self.assertEqual(events,['prepared','saved','opened','checkpoint','offloaded'])
        tk.Tk.return_value.destroy.assert_called_once()

    async def test_simulated_load_failure_cleans_up(self):
        self.enterContext(patch.object(desktop,'tk'))
        self.enterContext(patch.object(desktop,'messagebox'))
        load = self.enterContext(patch.object(desktop,'Models')).return_value
        load.prepare.side_effect=RuntimeError('failed startup')
        opened = self.enterContext(patch.object(desktop,'open_room'))
        room = self.enterContext(patch.object(server,'main'))
        with self.assertRaisesRegex(RuntimeError,'failed startup'):
            await desktop.controller(Mock())
        load.release.assert_called_once()
        opened.assert_not_called()
        room.assert_not_called()


class Shutdown(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp=self.enterContext(TemporaryDirectory())
        self.path=Path(tmp)/'egg-v1.json'
        self.enterContext(patch.object(server,'DATA',self.path))
        self.enterContext(patch.object(server,'HOST',None))
        self.enterContext(patch.object(server,'saved',None))
        self.enterContext(patch.object(server,'VIEWERS',set()))
        self.enterContext(patch.object(server.traceback,'print_exc'))
        self.control=server.DesktopControl(Mock())
        self.request=SimpleNamespace(headers={'X-SIM':'desktop','Origin':server.ORIGIN},
                                     app={server.CONTROL:self.control})

    async def test_commit_before_offload(self):
        state=dict(type='full',people=[],now=42,paused=False)
        ws=AsyncMock()
        ws.closed=False
        ws.receive_json.return_value={'type':'engine','key':server.KEY}
        event=asyncio.Event()
        async def send(msg):
            if msg['type']=='checkpoint':
                event.set()
        ws.send_json.side_effect=send
        async def frames():
            await event.wait()
            yield SimpleNamespace(type=server.WSMsgType.TEXT,
                data=json.dumps(dict(type='checkpoint',state=state),separators=(',',':')))
        ws.__aiter__.side_effect=frames
        commits=[]
        self.control.models.release.side_effect=lambda:commits.append(json.loads(self.path.read_text()))
        with patch.object(server.web,'WebSocketResponse',return_value=ws):
            engine=asyncio.create_task(server.sync(self.request))
            await asyncio.sleep(0)
            result=await asyncio.wait_for(self.control.offload(self.request),2)
            await engine
        self.assertEqual(result.status,200)
        self.assertTrue(self.control.closed.is_set())
        self.assertEqual(commits,[state])
        self.assertEqual((await self.control.offload(self.request)).status,409)

    async def test_failed_save_resumes_and_preserves_models(self):
        host=AsyncMock()
        host.closed=False
        async def respond(msg):
            if msg['type']=='checkpoint':
                self.control.flushed.set_exception(OSError('disk full'))
        host.send_json.side_effect=respond
        with patch.object(server,'HOST',host):
            result=await self.control.offload(self.request)
        self.assertEqual(result.status,503)
        self.assertFalse(self.control.frozen)
        self.control.models.release.assert_not_called()
        host.send_json.assert_called_with({'type':'resumeEngine'})

    async def test_cross_origin_or_missing_header_rejected(self):
        for headers in ({'Origin':server.ORIGIN},{'Origin':'http://other','X-SIM':'desktop'}):
            self.request.headers=headers
            with self.assertRaises(server.web.HTTPForbidden):
                await self.control.offload(self.request)
        self.control.models.release.assert_not_called()

    async def test_retry_after_unload_failure(self):
        self.control.models.release.side_effect=[RuntimeError('busy'),None]
        self.assertFalse(await self.control.stop(use_last_save=True))
        self.assertFalse(self.control.closed.is_set())
        self.assertTrue(self.control.frozen)
        self.assertTrue(await self.control.stop())
        self.assertTrue(self.control.closed.is_set())


if __name__=='__main__':
    unittest.main()
