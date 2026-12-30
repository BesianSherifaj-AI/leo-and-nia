import ast
import json
import unittest
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_computer as pc
import life
import manual
import mind


class DesktopAbility(unittest.TestCase):
    def test_window_scoped_help_and_choices(self):
        self.assertLessEqual(len(pc.MENU), 160)
        self.assertEqual(len(set(pc.APPS)), 28)
        self.assertIn('table', pc.app_name(lambda names: names))
        self.assertIn('SUM', manual.program('table'))
        self.assertNotIn('pc.window', manual.program('table'))
        self.assertIn('pc.window', manual.program('code'))
        self.assertIn('send Name', manual.program('messages'))

    def test_forgiving_bridge_shapes_in_order(self):
        self.assertEqual(pc.parse_steps([
            {'do': 'double-click', 'coords': '[24, 850]'}, {'click': [1, 1000]},
            {'op': 'drag', 'start': '12 30', 'end': [150, '50'], 'duration': '.1'},
            {'op': 'press', 'key': 'CTRL-SHIFT-enter'}, {'op': 'scroll', 'lines': '3'},
            {'op': 'window', 'action': 'focus', 'id': '42'}, {'op': 'type', 'text': '\n'}, 'terminal 5',
        ]), [
            {'op': 'click', 'x': 24, 'y': 850, 'button': 'left', 'times': 2},
            {'op': 'click', 'x': 1, 'y': 1000, 'button': 'left', 'times': 1},
            {'op': 'drag', 'from': [12, 30], 'to': [150, 50], 'seconds': .1},
            {'op': 'key', 'keys': 'ctrl+shift+Return'},
            {'op': 'scroll', 'x': 500, 'y': 500, 'amount': 3},
            {'op': 'focus', 'window': '42'}, {'op': 'type', 'text': '\n', 'rate': 0, 'private': False},
            {'op': 'terminal', 'lines': 5},
        ])
        self.assertEqual(pc.parse_steps({'op': 'read', 'offset': '900'}), [{'op': 'read', 'from': 900}])
        self.assertEqual(pc.parse_steps('bring world/stool.glb size 0.9 "My Stool" floor'), [
            {'op': 'bring', 'path': '/drive/world/stool.glb', 'size': .9, 'name': 'My Stool', 'place': 'floor'}])
        self.assertEqual(pc.parse_steps('export "My Stool" to world/stool.glb'), [
            {'op': 'export', 'path': '/drive/world/stool.glb', 'name': 'My Stool'}])

    def test_invalid_inputs_have_bounded_private_errors(self):
        bad = ([], ['start'] * 9, {'op': 'settings'}, {'op': 'click', 'x': True, 'y': 4},
               {'op': 'drag', 'from': [1, 2], 'to': [float('nan'), 3]}, 'bring world/../escape.png',
               'bring /drive/world//escape.png', {'op': 'type', 'text': 'a' * 4001},
               {'op': 'window', 'action': 'move', 'id': []}, 'export', 'switch docs',
               {'op': 'wait', 'seconds': 'inf'}, {'op': 'run', 'command': 'echo 2', 'wait': 121})
        for choice in bad:
            with self.subTest(choice=str(choice)[:45]):
                error, = pc.parse_steps(choice)
                self.assertEqual(error['op'], 'error')
                self.assertLess(len(error['why']), 100)
        self.assertEqual([r['op'] for r in pc.parse_steps(['start', 'wait -1', 'restart'])], ['start', 'error'])

    def test_only_private_type_retains_the_credential(self):
        credential = 'fixture-only-credential'
        prompts = []
        context = dict(name='Leo', agency=2, channel='Room', attention={},
                       linux=dict(pc='leo', input='linux', state='on', hasPassword=True, password=credential))
        choice = {'do': 'PC', 'steps': {'op': 'type', 'text': credential + '\n'}, 'say': credential,
                  'note': credential, 'nextStep': credential, 'lesson': credential}

        def decide(messages, *_args, **_options):
            prompts.append(messages)
            return choice

        with patch.object(life.inference, 'room', return_value=4096), patch.object(life.inference, 'decide', decide):
            result = life.think('code', context)
        # Team R requires credentials to stay outside the model input.
        self.assertNotIn(credential, json.dumps(prompts[0]))
        self.assertIn('"op":"credential"', prompts[0][-1]['content'])
        self.assertEqual(result.pop('steps'), [{'op': 'type', 'text': credential + '\n', 'private': True, 'rate': 0}])
        self.assertNotIn(credential, json.dumps(result))
        for step in ({'op': 'run', 'command': 'echo ' + credential}, 'open ' + credential,
                     {'op': 'type', 'text': 'echo ' + credential, 'private': True}):
            error, = pc.parse_steps(step, credential)
            self.assertEqual(error['op'], 'error')
            self.assertNotIn(credential, error['why'])

    def test_linux_prompt_with_one_screen_and_room_limits(self):
        messages = []
        def decide(prompt, *_args, **_options):
            messages[:] = prompt
            return {'do': 'leave'}

        fake = 'data:image/jpeg;base64,/9j/2Q=='
        for room, limit in ((4096, 7000), (48000, 10500)):
            with patch.object(life.inference, 'room', return_value=room), patch.object(life.inference, 'decide', decide):
                life.think('code', dict(name='Nia', agency=2, attention={}, linux=dict(pc='nia', input='linux',
                           state='on', user='nia', text='exit code 0\n' + 'x' * 6000), image=fake, app='workshop',
                           typed=['old window output'], workshop=dict(rev=0, kind='assembly')))
            content = messages[-1]['content']
            pictures = [part['image_url']['url'] for part in content if part['type'] == 'image_url']
            text = messages[0]['content'] + ''.join(part['text'] for part in content if part['type'] == 'text')
            self.assertEqual(pictures, [fake])
            self.assertLess(len(text), limit)
            self.assertIn('exit code 0', text)
            self.assertIn('leo.lan', text)
            self.assertNotIn('old window output', text)

    def test_the_linux_screen_tells_what_is_done_and_how_the_task_closes(self):
        messages = []
        steps = [{'op': 'run', 'command': 'uname -r'}]
        def decide(prompt, *_args, **_options):
            messages[:] = prompt
            return {'do': 'linux', 'steps': steps, 'then': 'finished'}

        with patch.object(life.inference, 'room', return_value=48000), patch.object(life.inference, 'decide', decide):
            answer = life.think('code', dict(name='Leo', agency=2, attention={}, linux=dict(pc='leo', input='linux', state='on'),
                                task='Run echo hello from leo.', linuxDone=['run echo hello from leo (3 times) → Terminal exit code 0, last line: hello from leo']))
        text = messages[-1]['content'] if isinstance(messages[-1]['content'], str) else ''.join(p.get('text', '') for p in messages[-1]['content'])
        self.assertIn('Already done here for this task', text)
        self.assertIn('echo hello from leo (3 times)', text)
        # The session ends, not the Order behind it: that one gets its own closing turn.
        self.assertIn('"then":"finished" ends the desk session once they succeeded, {"do":"leave"} at once.', text)
        self.assertNotIn('closes the task', text)
        self.assertNotIn('You already said', text)
        self.assertEqual(answer['then'], 'finished')
        self.assertEqual(answer['steps'][0]['command'], 'uname -r')

    def test_the_linux_screen_tells_what_the_host_already_heard(self):
        # Leo answered at his desk, was sent there again by the same Order and ran the command 26 times.
        for must in (True, False):
            words = 'You already said: “It printed hello from leo.”'
            messages = []
            def decide(prompt, *_args, **_options):
                messages[:] = prompt
                return {'do': 'leave'}

            with patch.object(life.inference, 'room', return_value=48000), patch.object(life.inference, 'decide', decide):
                answer = life.think('code', dict(name='Leo', agency=2, attention={}, source='host' if must else 'self', must=must, linux=dict(pc='leo', input='linux', state='on'),
                                    task='Run echo hello from leo and tell me the result.', told='It printed hello from leo.',
                                    linuxDone=['run echo hello from leo → Terminal exit code 0, last line: hello from leo']))
            text = messages[-1]['content'] if isinstance(messages[-1]['content'], str) else ''.join(p.get('text', '') for p in messages[-1]['content'])
            self.assertIn(words, text)
            self.assertLess(text.index('Already done here for this task'), text.index(words))
            self.assertLess(text.index(words), text.index('{"do":"linux","steps":[...]}'))
            self.assertEqual(answer['do'], 'leave')

    def test_a_resident_can_explicitly_choose_either_desk(self):
        context = dict(name='Leo', agency=2, attention={}, available=['computer'], options=['computer'],
                       targetsByActivity={'computer': ['leo computer', 'nia computer']})
        prompts = []
        for target in context['targetsByActivity']['computer']:
            def decide(prompt, *_args, **_options):
                prompts.append(prompt)
                return {'do': 'computer', 'target': target}

            with patch.object(life.inference, 'room', return_value=4096), patch.object(life.inference, 'decide', decide):
                self.assertEqual(life.think('choose', context)['target'], target)
        self.assertIn('Arch Linux', prompts[-1][-1]['content'])
        step = {'do': 'start', 'activity': 'computer', 'target': 'nia computer'}
        with patch.object(life.inference, 'room', return_value=4096), patch.object(life.inference, 'decide',
                              return_value={'steps': [step], 'then': 'keep going'}):
            self.assertEqual(life.think('act', context)['steps'], [step])

    def test_manual_examples_are_self_contained(self):
        blender = manual.linux_help('linux blender')
        ast.parse(blender.split('\n\n', 1)[1])
        self.assertIn('bpy.ops.export_scene.gltf', blender)
        self.assertIn('/drive/world/stool.glb', blender)

    def test_screen_shortcuts_and_installed_app_routing(self):
        context = dict(name='Leo', agency=2, attention={}, app='home',
                       linux=dict(pc='leo', input='egg', installed=True))
        cases = [
            ({'do': 'linux'}, {'do': 'linux'}),
            ({'do': 'linux', 'steps': [{'op': 'run', 'command': 'uname -r'}]},
             {'do': 'linux', 'steps': [{'op': 'run', 'command': 'uname -r', 'wait': 5}]}),
            ({'do': 'egg'}, {'do': 'egg'}),
            ({'do': 'open app', 'name': 'terminal'},
             {'do': 'linux', 'steps': [{'op': 'open', 'what': 'terminal'}]}),
            ({'do': 'open app', 'name': 'browser'},
             {'do': 'linux', 'steps': [{'op': 'open', 'what': 'browser'}]}),
            ({'do': 'open app', 'name': 'files-of-linux'},
             {'do': 'linux', 'steps': [{'op': 'open', 'what': '/drive'}]}),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw), patch.object(life.inference, 'room', return_value=48000), patch.object(
                    life.inference, 'decide', return_value=raw):
                answer = life.think('code', context)
                self.assertEqual({key: answer[key] for key in expected}, expected)
        context['linux']['installed'] = False
        with patch.object(life.inference, 'room', return_value=48000), patch.object(
                life.inference, 'decide', return_value={'do': 'open app', 'name': 'terminal'}):
            answer = life.think('code', context)
            self.assertEqual(answer['do'], 'open app')
            self.assertEqual(answer['name'], 'terminal')

    def test_rebudget_linux_receipt_preserves_redaction_and_counts_original_rows(self):
        rows = ["first\x00 secret", *[f"output row {i}" for i in range(100)], "final secret"]
        desk = dict(pc="leo", installed=False, password="secret",
                    text="\n".join([*rows, "Linux is not installed. Run installer."]))
        for small in (True, False):
            lead = mind._unicode(pc.linux_facts(desk, small, owner=True)) + "\n" + pc.LINUX_MENU
            limit = len(lead) - 170
            result = pc.fit_linux_receipt(lead, desk, small, limit, mind._unicode)
            self.assertLessEqual(len(result), limit)
            self.assertTrue(result.endswith(pc.LINUX_MENU))
            self.assertNotRegex(result, "secret|installer|\x00")
            visible = result.split("first [private]\n")[1].split("\nfinal [private]")[0].splitlines()
            self.assertIn(f"[{len(rows)-len(visible)-1} output line(s) left out]", visible)
            self.assertEqual(sum("left out" in line for line in visible), 1)

    def test_linux_result_omits_whole_lines_and_reports_the_count(self):
        rows = ['Newest result', *[str(j) + ' abcd' * 30 for j in range(20)], 'Last line']
        excerpt = pc._output('\n'.join(rows), 420).splitlines()
        self.assertEqual(excerpt[0], rows[0])
        self.assertEqual(excerpt[-1], rows[-1])
        self.assertIn(f'[{len(rows)-len(excerpt)+1} output line(s) left out]', excerpt)
        self.assertTrue(all(line in rows for line in excerpt if not line.startswith('[')))
        page = manual.linux_help('linux page')
        self.assertIn('addEventListener', page)
        self.assertNotRegex(page, 'https?://|fetch\\(|XMLHttpRequest')


if __name__ == '__main__':
    unittest.main()
