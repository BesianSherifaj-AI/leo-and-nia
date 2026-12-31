"""Checks the Egg's own manager of the computers with the two real machines, about a minute. Close the Egg first.
    py -3.11 egg/linux/check_egg.py"""
import base64, pathlib, sys, tempfile, threading, time
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1])); sys.stdout.reconfigure(encoding='utf8')
from computers import Computers, HOME, desks
# The profile goes to a scratch folder, the machines are the ones of the Egg's own data folder.
tmp = tempfile.mkdtemp(); t0 = time.time(); c = Computers(tmp, desks_of=lambda _data: desks(HOME)); bad = []
def ok(name, good, told=''):
    print(('  ok   ' if good else '  FAIL ') + name + (f' · {told}' if told != '' else ''), flush=True); good or bad.append(name)
def ask(op, pc='leo', res=False, **f):
    t = time.time(); r = c.handle({'op': op, 'pc': pc, **f}, resident=res); r['took'] = round(time.time() - t, 2); return r
h = c.handle({'op': 'hello'}); ok('hello answers at once while Linux wakes up', time.time() - t0 < 4 and h['ok'], f"{time.time() - t0:.1f} s, {h.get('why')}")
ok('installed and setup known', h['installed'] is not False and 'setup.py' in h['setup'], h['setup'])
def day(pc):
    r = ask('start', pc); ok(f'{pc} starts', r['ok'], f"{r['took']} s {r.get('why', '')}")
    if not r['ok']: return
    for _ in range(100):
        x = c.monitor(pc, 4)
        if x['n']: break
        time.sleep(.1)
    j = c.jpeg(pc, x['n']); ok(f'{pc}: live picture for the desk', bool(j), f"{x['w']}x{x['h']}, {len(j or b'') // 1024} KB")
    r = ask('context', pc, True); ok(f'{pc}: own credential is available without its text', r['ok'] and r.get('hasPassword') is True and 'password' not in r and r['freeDisk'], f"free {r.get('freeDisk')} MB")
    g = ask('context', pc, True, guest=True); ok(f'{pc}: a guest cannot enter the credential', 'password' not in g and not g.get('hasPassword') and not ask('credential', pc, True, guest=True)['ok'])
    r = ask('run', pc, True, command='cd /drive/world && echo $((6*7)) && exit_code_test=1 && false', wait=8); ok(f'{pc}: command', r['done'] and r['code'] == 1 and '42' in r['text'], str(r)[:120])
    r = ask('run', pc, True, command='sleep 4; echo late', wait=.5); j = r.get('job'); ok(f'{pc}: a long command goes on alone', r['done'] is False and len(j or '') == 24, str(r)[:90])
    for _ in range(40):
        time.sleep(.3); r = ask('job', pc, True, job=j)
        if r.get('done'): break
    ok(f'{pc}: and tells when it is finished', r.get('done') and r['code'] == 0 and 'late' in r['text'], str(r)[:120])
    r = ask('open', pc, True, what='mousepad'); ok(f'{pc}: opens the editor', r['ok'] and 'ousepad' in str(r.get('window')), str(r)[:150])
    r = ask('type', pc, True, text='Përshëndetje, 你好! ', rate=0); k = ask('key', pc, True, keys='a', seconds=.6); ok(f'{pc}: types and holds a key', r['ok'] and k['ok'] and k['took'] >= .5, f"{k['took']} s")
    a = ask('keydown', pc, key='shift'); b = ask('key', pc, keys='b'); d = ask('keyup', pc, key='shift'); ok(f'{pc}: host holds a key', a['ok'] and b['ok'] and d['ok'], str((a, d))[:120])
    ok(f'{pc}: holding keys is not for the free worker', not ask('keydown', pc, True, key='a')['ok'])
    w = ask('windows', pc, True); ok(f'{pc}: windows', w['ok'] and any('ousepad' in str(x) for x in w['windows']), str(w['windows'])[:140])
    r = ask('shot', pc, True); ok(f'{pc}: picture for the eyes', r['ok'] and r['changed'] and len(r['image']) > 20000, f"{r.get('w')}x{r.get('h')}, {len(r.get('image', '')) // 1024} KB, {r['took']} s")
    again = ask('shot', pc, True, n=r['n']); ok(f'{pc}: the same picture is not sent twice', again['ok'] and (not again['changed'] or again['n'] > r['n']), again['changed'])
    data = base64.b64encode(bytes(range(256)) * 900).decode(); r = ask('put', pc, path='/drive/world/egg.bin', data=data); q = ask('get', pc, path='/drive/world/egg.bin'); ok(f'{pc}: file in and out', r['ok'] and q.get('data') == data)
    ok(f'{pc}: outside the drive refused', not ask('get', pc, path='/etc/passwd')['ok'])
    ask('privacy', pc, hidden=True); r = ask('shot', pc, True, publicOnly=True)
    ok(f'{pc}: private screen stays outside the model view', r.get('hidden') and 'image' not in r); ask('privacy', pc, hidden=False)
    s = ask('stats', pc); ok(f'{pc}: numbers', s['ok'] and s['limit'] > 1500, str({k: s.get(k) for k in ('cpu', 'memory', 'limit', 'diskFree', 'programs')}))
ts = [threading.Thread(target=day, args=(pc,)) for pc in ('leo', 'nia')]; [t.start() for t in ts]; [t.join() for t in ts]
t = time.time(); c.close(); ok('everything closes', time.time() - t < 25, f'{time.time() - t:.1f} s')
print('ALL GOOD' if not bad else 'FAILED: ' + '; '.join(bad), f'· {time.time() - t0:.0f} s')
