"""Offline relay and private voice authorization regressions."""
import sys,types,unittest
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

with patch.dict(sys.modules):
    for name in ['websockets','websockets.exceptions','websockets.sync','websockets.sync.server']:
        sys.modules[name]=types.ModuleType(name)
    sys.modules['websockets.exceptions'].ConnectionClosed=type('ConnectionClosed',(Exception,),{})
    def forbid(*a): raise AssertionError("offline")
    sys.modules['websockets.sync.server'].serve=forbid
    from egg.tests.test_window_feeds import WindowFeeds,runtime


class MoreChecks(unittest.TestCase):
    def test_search(self):
        from egg.archive import Archive
        import threading
        db=Archive.__new__(Archive)
        db.lock=threading.RLock()
        db._rows=lambda:iter([dict(owner='Leo',id='row1',text='Your host told only you, private: flower Orchid778',at=1,private=True)])
        for secret in [False,True]:
            out=db.handle(dict(op='search',owner='Leo',word='flower',includePrivate=secret))
            self.assertEqual('Orchid778' in str(out),secret)
    def test_voice_access(self):
        import ast, secrets
        from urllib.parse import urlsplit,parse_qs
        from types import SimpleNamespace as NS
        tree=ast.parse(Path('egg/server.py').read_text())
        handler=next(c for c in tree.body if getattr(c,'name',None)=='Handler')
        ns=dict(secrets=secrets,urlsplit=urlsplit,parse_qs=parse_qs)
        for fn in handler.body:
            if getattr(fn,'name',None) in ['_key','do_GET']:
                exec(compile(ast.Module(body=[fn],type_ignores=[]),'egg/server.py','exec'),ns)
        voice=NS(look=lambda k:(b'private clip' if k==key else None,None,False))
        room=NS(voice=voice,host_key='owner',stream_key='viewer',runtime=NS(worker_key='worker'))
        conn=NS(server=room,_local=lambda:True,respond=lambda body,kind=None:(body,kind))
        conn._key=lambda k:ns['_key'](conn,k)
        for prefix in ('note-', 'preview-'):
            for suffix in ('.wav', '.json'):
                key = prefix + '12345678'
                conn.path = '/voice/' + key + suffix + '?k=viewer'
                self.assertEqual(ns['do_GET'](conn),({},403))
    def test_gap(self):
        import threading
        from types import SimpleNamespace as NS
        from unittest.mock import MagicMock
        f=runtime.Runtime.__new__(runtime.Runtime)
        f.room=NS()
        f.closed,f.lock=threading.Event(),threading.RLock()
        f.windows,f.pending=set(),[]
        original=MagicMock()
        f.worker=original
        connection=MagicMock()
        receipt = '12345678-1234-1234-1234-123456789abc'
        def pause(_):
            f.worker=None
            yield '["chat","Room","public hello","Leo"]'
            yield '["stop","everyone"]'
            yield '["deliver","' + receipt + '",{},["chat","Leo","private","Leo"]]'
        connection.__iter__=pause
        with patch.object(runtime,'Window') as w:
            f.window(connection,True,'D')
            responses = [c.args[0] for c in w.return_value.put.call_args_list]
            self.assertEqual(responses, ['{"error":"Not connected right now."}'] * 2 +
                             ['{"receipt":"' + receipt + '","ok":false}'])
        restarted=MagicMock()
        f.engine(restarted)
        self.assertEqual([c.args[0] for c in original.send.call_args_list],['["attach"]'])
        restarted.send.assert_not_called()

    def test_closed_public_projection(self):
        import json
        for audience in "ASHPX":
            for packet in [
                {"snap":{"time":3,"minds":{"Leo":{"feeling":"SECRET"}},"future":"SECRET",
                         "desk":{"app":"messages","doc":{"messages":["SECRET"]}}}},
                {"host":{"chat":["SECRET"],"phone":{"names":["Leo"],"messages":["SECRET"]}}},
                {"note":"SECRET"},{"error":"SECRET"},{"ran":{"text":"SECRET"}},
                {"settings.read":{"active":{"language":"SECRET"},"revision":999}},
                {"settings.ack":{"opId":"SECRET","revisionAfter":999}},
                {"future":"SECRET"}]:
                out=runtime.public_view(audience,json.dumps(packet))
                self.assertNotIn("SECRET",str(out))
        self.assertEqual(json.loads(runtime.public_view("A",'{"snap":{"time":3}}'))["snap"]["time"],3)
        metadata = dict.fromkeys(
            ("revision", "revisionAfter", "sampleSeq", "ownerTick", "appliedTick", "deadline",
             "ownerEpoch", "opId", "readId", "active", "pending", "ops", "resumeToken"), 999)
        metadata.update({"settings.read": 999, "settings.ack": 999, "settings.session": 999})
        allowed = {
            "A": {"snap": {"time": 3}},
            "S": {"host": {"inside": True, "settings": {"speed": 2}}},
            "P": {"host": {"phone": {"names": ["Leo"]}}},
            "H": {"note": "Stop first."},
            "X": None,
        }
        for audience, expected in allowed.items():
            self.assertIsNone(runtime.public_view(audience, json.dumps(metadata)))
            dirty = json.loads(json.dumps(expected or {}))
            branch = dirty.get("snap") or dirty.get("host")
            if branch:
                branch.update(metadata)
                for key in ("settings", "phone"):
                    if key in branch:
                        branch[key].update(metadata)
            dirty.update(metadata)
            out = runtime.public_view(audience, json.dumps(dirty))
            self.assertEqual(json.loads(out) if out else None, expected)

    def test_ink_packets_allow_geometry_and_drop_private_brushes(self):
        import json
        meta = dict(id=1, by="Nia", opacity=.4, layer="details", contactStep=True,
                    shape=[[[1, 2], [3, 4]]], trace=[0, 1], brush="Secret lavender")
        mark = [.2, .4, .7, .4, "#ffffff", .012, "marker", meta]
        rows = dict(wall=[mark], garden=[mark])
        piece = dict(id=2, lines=[mark])
        packet = dict(sheets=rows, inks=rows, inkTail=rows, snap=dict(gallery=[piece], featured=piece, artShow=2))
        reply = runtime.public_view("A", json.dumps(packet))
        self.assertNotIn("Secret lavender", reply)
        projected = json.loads(reply)
        safe = [*mark[:-1], {k: v for k, v in meta.items() if k != "brush"}]
        for key in ("sheets", "inks", "inkTail"):
            for support in ("wall", "garden"):
                self.assertEqual(projected[key][support], [safe])
        self.assertEqual(projected["snap"]["gallery"][0]["lines"], [safe])
        self.assertEqual(projected["snap"]["featured"]["lines"], [safe])

    def test_acknowledgement_only_reaches_sender(self):
        import threading
        from types import SimpleNamespace
        from unittest.mock import MagicMock
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker = None
        relay.room = SimpleNamespace()
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.pending = []
        receipt = '12345678-1234-1234-1234-123456789abc'
        owner, stage, phone = (MagicMock(host=True, feed=feed, receipts=set()) for feed in 'DSP')
        owner.receipts.add(receipt)
        relay.windows = {owner, stage, phone}
        worker = MagicMock()
        worker.__iter__ = lambda _: iter(['H{"receipt":"' + receipt + '","ok":true}'])
        relay.engine(worker)
        owner.put.assert_called_once()
        stage.put.assert_not_called()
        phone.put.assert_not_called()


if __name__ == "__main__":
    unittest.main()
