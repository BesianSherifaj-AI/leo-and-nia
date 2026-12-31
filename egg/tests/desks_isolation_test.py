"""An Egg uses only the Linux system that is kept in its own data folder. No real WSL is touched here."""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
import computers
from computers import COMMAND, Computers, HOME, NO_DESKS, bridge_command, desks, distribution, owned, same_folder

TMP = HERE.parents[2] / 'work' / 'tmp'


def never(*_args, **_more):
    raise AssertionError('No program may be started and nothing may be asked of WSL.')


class Resolution(unittest.TestCase):
    def setUp(self):
        TMP.mkdir(parents=True, exist_ok=True)
        folder = tempfile.TemporaryDirectory(prefix='desks-', dir=TMP)
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name) / 'egg' / 'data'
        self.other = Path(folder.name) / 'soak' / 'run' / 'data'
        for path in (self.home / 'linux', self.other):
            path.mkdir(parents=True)
        self.owner = {'leonia': str(self.home / 'linux'), 'ubuntu-26.04': r'C:\Users\someone\wsl\{1}'}
        self.asked = []

    def probe(self, name):
        self.asked.append(name)
        return True

    def resolve(self, data, table):
        return desks(data, home=self.home, registry=lambda: table, probe=self.probe)

    def test_names_follow_the_folder(self):
        self.assertEqual(distribution(self.home, self.home), 'LeoNia')
        self.assertEqual(distribution(HOME), 'LeoNia')
        mine = distribution(self.other, self.home)
        self.assertRegex(mine, r'^LeoNia-[0-9a-f]{10}$')
        self.assertEqual(mine, distribution(str(self.other).upper() + '\\', self.home) if sys.platform == 'win32' else mine)
        self.assertNotEqual(mine, distribution(self.other.parent, self.home))

    def test_another_data_folder_never_gets_the_owners_system(self):
        for table in (self.owner, {}, None):
            found = self.resolve(self.other, table)
            self.assertFalse(found.on)
            self.assertIsNone(found.command)
            self.assertFalse(found.probe())
            self.assertEqual(found.why, NO_DESKS)
            self.assertIn('off', found.label())
        self.assertEqual(self.asked, [])

    def test_a_linux_folder_alone_is_not_enough(self):
        (self.other / 'linux').mkdir()
        self.assertFalse(self.resolve(self.other, self.owner).on)
        self.assertFalse(self.resolve(self.other, None).on)

    def test_a_name_registered_elsewhere_is_not_used(self):
        name = distribution(self.other, self.home)
        self.assertFalse(self.resolve(self.other, {**self.owner, name.casefold(): str(self.home / 'linux')}).on)
        self.assertFalse(self.resolve(self.other, {name.casefold(): str(self.other.parent / 'linux')}).on)

    def test_another_data_folder_uses_its_own_system(self):
        name = distribution(self.other, self.home)
        found = self.resolve(self.other, {**self.owner, name.casefold(): '\\\\?\\' + str(self.other / 'linux')})
        self.assertTrue(found.on)
        self.assertEqual(found.command, bridge_command(name))
        self.assertNotIn('LeoNia', found.command)
        self.assertTrue(found.probe())
        self.assertEqual(self.asked, [name])
        self.assertEqual(found.label(), 'Linux computers: ' + name)

    def test_the_own_data_folder_is_as_before(self):
        for table in (self.owner, None, {}, {'ubuntu': 'C:\\x'}):
            found = self.resolve(self.home, table)
            self.assertTrue(found.on)
            self.assertEqual(found.command, COMMAND)
            self.assertEqual(found.command, ('wsl.exe', '-d', 'LeoNia', '-u', 'root', '--cd', '/', '--exec', '/opt/egg/bridge'))
            self.assertTrue(found.probe())
        self.assertEqual(self.asked, ['LeoNia'] * 4)

    def test_an_existing_install_whose_disk_lies_elsewhere_keeps_its_computers(self):
        # The installed game runs from a newer folder than the one the setup once built the disk in.
        # Nothing marks that install. Its Linux computers must work as they always did.
        found = desks(self.other, home=self.other, registry=lambda: self.owner, probe=self.probe)
        self.assertTrue(found.on)
        self.assertEqual(found.command, COMMAND)
        self.assertTrue(found.probe())
        self.assertEqual(self.asked, ['LeoNia'])

    def test_the_worlds_inside_the_own_data_folder_share_its_computers(self):
        # The start file always passes --data with one world below egg/data.
        for world in ('playtests/0123-abc', 'playtests/new-one'):
            for table in (self.owner, None, {}, {'leonia': r'Z:\older\egg\data\linux'}):
                found = self.resolve(self.home / world, table)
                self.assertTrue(found.on)
                self.assertEqual(found.command, COMMAND)
        self.assertTrue(owned(HOME / 'playtests' / 'x'))
        self.assertFalse(owned(str(self.home) + '-copy', self.home), 'a folder with a longer name is another folder')
        self.assertFalse(owned(self.home.parent, self.home))

    def test_an_older_setup_for_another_data_folder_keeps_its_name(self):
        table = {'leonia': str(self.other / 'linux')}
        found = self.resolve(self.other, table)
        self.assertTrue(found.on)
        self.assertEqual(found.command, COMMAND)
        self.assertEqual(distribution(self.other, self.home, table), 'LeoNia')

    def test_folder_spellings(self):
        self.assertTrue(same_folder('\\\\?\\' + str(self.home), self.home))
        self.assertTrue(same_folder(str(self.home) + '\\.', self.home))
        if sys.platform == 'win32':
            self.assertTrue(same_folder(str(self.home).upper(), str(self.home).lower()))
        self.assertFalse(same_folder(self.home, self.other))

    def test_a_registry_that_fails_counts_as_unknown(self):
        def broken():
            raise OSError('no registry')
        self.assertFalse(desks(self.other, home=self.home, registry=broken, probe=self.probe).on)
        self.assertTrue(desks(self.home, home=self.home, registry=broken, probe=self.probe).on)


class OffMeansOff(unittest.TestCase):
    """A manager whose data folder has no Linux system starts nothing, whatever is asked of it."""

    def setUp(self):
        TMP.mkdir(parents=True, exist_ok=True)
        folder = tempfile.TemporaryDirectory(prefix='desks-off-', dir=TMP)
        self.addCleanup(folder.cleanup)
        for name in ('Popen', 'run'):
            spy = patch.object(computers.subprocess, name, never)
            spy.start()
            self.addCleanup(spy.stop)
        self.folder = Path(folder.name)

    def check_off(self, pcs):
        self.addCleanup(pcs.close)
        self.assertFalse(pcs.desks.on)
        hello = pcs.handle({'op': 'hello'})
        self.assertTrue(hello['ok'])
        self.assertIs(hello['installed'], False)
        self.assertIsNone(hello['setup'])
        self.assertIn('off', hello['why'])
        self.assertEqual({row['state'] for row in hello['pcs'].values()}, {'off'})
        for resident in (False, True):
            context = pcs.handle({'op': 'context', 'pc': 'leo'}, resident=resident)
            self.assertIs(context['installed'], False)
            self.assertEqual(context['state'], 'off')
            for ask in ({'op': 'start', 'pc': 'nia'}, {'op': 'run', 'pc': 'leo', 'command': 'id'},
                        {'op': 'shot', 'pc': 'leo'}, {'op': 'open', 'pc': 'nia', 'what': 'firefox'}):
                answer = pcs.handle(ask, resident=resident)
                self.assertFalse(answer['ok'])
                self.assertIn('off', answer['why'])
        self.assertFalse(pcs.handle({'op': 'settings', 'startWithEgg': True})['ok'])
        # The private switch also covers the Egg's own screens, so it works without Linux.
        self.assertEqual(pcs.handle({'op': 'privacy', 'pc': 'leo', 'hidden': True}), {'ok': True, 'hidden': True})
        self.assertTrue(pcs.handle({'op': 'hello'})['pcs']['leo']['hidden'])
        seen = pcs.monitor('leo', 3)
        self.assertEqual((seen['state'], seen['installed'], seen['setup'], seen['n']), ('off', False, None, 0))
        self.assertIn('off', seen['why'])
        self.assertFalse(pcs.transfer('get', 'leo', 'world/a.txt')[0]['ok'])
        self.assertIsNone(pcs.bridge.proc)
        self.assertIsNone(pcs.supervisor)

    def test_with_the_real_table_of_this_pc(self):
        # Reads where Windows keeps its distributions; a fresh folder owns none of them.
        self.check_off(Computers(self.folder))

    def test_start_with_the_egg_is_ignored_when_off(self):
        (self.folder / 'computers.json').write_text('{"startWithEgg":true}', encoding='utf-8')
        self.check_off(Computers(self.folder, desks_of=lambda data: desks(data, registry=lambda: {'leonia': str(HOME / 'linux')})))

    def test_the_server_gives_only_its_data_folder(self):
        source = (HERE.parents[1] / 'server.py').read_text(encoding='utf-8')
        self.assertEqual(source.count('Computers('), 1)
        self.assertIn('self.computers = Computers(self.data)', source)


if __name__ == '__main__':
    unittest.main()
