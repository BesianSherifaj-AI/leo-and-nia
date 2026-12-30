"""Mock default, manual and explicit demo startup paths."""
import sys, runpy, unittest
from pathlib import Path
from unittest.mock import patch, Mock

suite=runpy.run_path('egg/tests/test_manual_model.py')
server=suite['server']
manual=suite['ManualModel']
tests=unittest.TestSuite(manual('test_'+name) for name in [
    'startup_does_not_schedule_loading','guard_has_no_loading_callback_when_memory_frees_up'])
if not unittest.TextTestRunner(verbosity=2).run(tests).wasSuccessful(): sys.exit(1)


def start(args,room):
    paths={'return_value.resolve.return_value.__truediv__.return_value.exists.return_value':False}
    with patch('worlds.Path',side_effect=AssertionError('startup touched the real world path')), \
            patch.object(server,'running',return_value=None) as running,patch.object(server,'hold') as hold, \
            patch.object(server,'Room',return_value=room) as create,patch.object(server,'Path',**paths) as path, \
            patch.object(server.threading,'Thread'),patch.object(server,'open_window') as window, \
            patch.object(sys,'argv',['server','--no-window',*args]),patch('builtins.print'):
        assert server.main()==0
        data=path.return_value.resolve.return_value
        running.assert_called_once_with(data)
        hold.assert_called_once_with(data/'.writer.lock')
        hold.return_value.close.assert_called_once_with()
        window.assert_not_called()
        room.start_model.assert_not_called()
        return create.call_args.kwargs['routed']


for args,demo in [([],False),(['--model','manual'],False),(['--model','none'],True)]:
    room=Mock(studio_url='mock',live_url='mock')
    start(args,room)
    assert room.demo is demo
    room.runtime.start.assert_called_once()
    room.close_all.assert_called_once()
print('default, manual and explicit demo mocked startup passed')
if Path('egg/providers.py').is_file():
    import providers, loaded_session, inference
    with patch.object(inference,'discover',return_value={}) as discover, patch.object(loaded_session,'list_loaded',side_effect=AssertionError('discovery')):
        state=providers.Router().status()
        assert state['isolated'] and state['provider']=='manual' and not state['ready']
        for args,routed in [([],True),(['--model','manual'],True),(['--model','none'],False),(['--legacy-mind'],False)]:
            room=Mock(studio_url='mock',live_url='mock')
            assert start(args,room) is routed
            if '--legacy-mind' not in args: discover.assert_not_called()
    print('manual idle and all four route choices passed')
