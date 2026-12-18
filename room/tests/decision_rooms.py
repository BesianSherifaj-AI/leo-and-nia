"""Isolated paired ordinary-chat room trials. Leaves the live room untouched.

Run in the staged project, with egg-shared already loaded:
  python -B tests/decision_rooms.py --snapshot ../baseline.json --arm on --limit 1
  python -B tests/decision_rooms.py --output ../paired.jsonl

Only verified motor skills cross from the save. Fresh browser pages use the
selected engine and ordinary intelligence.think, with no server or live socket.
The simulated clock freezes for model calls. Wall time is diagnostic only.
"""
import argparse
import asyncio
from collections import Counter
import importlib.util
import json
import os
from pathlib import Path
import sys
from time import perf_counter
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
BEFORE = ROOT.parent / 'before'
OBSERVER = Path(__file__).with_suffix('.js')
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT))


def cases():
    def put(i, text, x, dx, **flags):
        return dict(id=i, seed=85723+i, giver='Leo' if i%2 else 'Nia',
                    text=text, playerX=x, offset=dx, **flags)
    return [
        put(1, 'Leo come here, grab the apple and give it to Nia', 0, 0),
        put(2, 'Nia, come over to me first, then pick up the apple and hand it to Leo.', .24, -.13),
        put(3, 'Leo, walk over to me. Then get the apple and give it to Nia.', -.28, .21, away=True),
        put(4, 'Nia, come here, grab the apple and give it to Leo.', -.43, .18, away=True),
        put(5, 'Leo, come to me first, then pick up the fallen apple and pass it to Nia.', .45, -.19, floor=1.36),
        put(6, 'Nia, come here, take the apple from the floor and hand it to Leo.', -.19, -.16, floor=-1.48),
        put(7, 'Leo, no, come here first. Then grab the apple and give it to Nia.', .18, .11,
            correction='Leo, go to the blue triangle.'),
        put(8, 'Nia, change of plan. Come over to me, get the apple and pass it to Leo.', -.37, -.23,
            correction='Nia, go to the red sphere.'),
        put(9, 'Leo, come here, grab the apple, then give it to Nia.', -.32, -.12,
            busy='Nia, pick up the pen and hold it.'),
        put(10, 'Nia, come to me first. Then grab the apple and give it to Leo.', .41, -.15,
            busy='Leo, pick up the pen and hold it.'),
        put(11, 'Leo, please come here before you pick up the apple and hand it to Nia.', .33, .09, away=True),
        put(12, 'Nia, walk up to me, pick up the apple and pass it to Leo.', -.55, .21, away=True),
    ]


class Guard:
    """Whole-device readings. Block further decisions on any sampling failure or breach."""
    def __init__(self):
        from gpu_budget import Nvidia, LIMIT, RESERVE
        self.device = Nvidia()
        self.limit, self.thresh = LIMIT, LIMIT-RESERVE
        self.fault = None
        self.peak = self.arm_peak = self.samples = 0

    def sample(self):
        if self.fault:
            raise RuntimeError(self.fault)
        try:
            used = self.device.used()
            self.samples += 1
            self.peak, self.arm_peak = max(used, self.peak), max(used, self.arm_peak)
            if used >= self.limit:
                raise RuntimeError(f'GPU budget reached ({used} bytes)')
            return used
        except Exception as exc:
            self.fault = str(exc)
            raise

    async def allow(self):
        until = perf_counter()+1.5
        while self.sample() >= self.thresh:
            if perf_counter() >= until:
                self.fault = 'GPU reserve unavailable'
                raise RuntimeError(self.fault)
            await asyncio.sleep(.1)

    async def poll(self):
        while not self.fault:
            try:
                self.sample()
            except Exception:
                return
            await asyncio.sleep(.1)


async def trial(browser, model, guard, arm, test, skills, limits):
    guard.arm_peak = 0
    samples = guard.samples
    await guard.allow()
    root = BEFORE if arm == 'original' else ROOT
    os.environ['SIM_DECISIONS'] = 'on' if arm == 'on' else 'off'
    entry = (root/'index.html').read_text('utf-8').replace('setTimeout(checkVersion, 900);', '')
    code = (root/'runtime.js').read_text('utf-8')
    if code.count('  connect();') != 1 or code.count('if(key)setInterval(tick,8);') != 1:
        raise RuntimeError('Unsupported runtime fixture')
    code = code.replace('  connect();', '  window.rig={...env,body,advance,world,snapshot,command,exchange};')
    code = code.replace('if(key)setInterval(tick,8);', '')
    errors = []

    async def route(req):
        url = urlsplit(req.request.url)
        if url.netloc != 'sim.test':
            return await req.abort()
        if url.path == '/':
            return await req.fulfill(content_type='text/html', body=entry)
        path = (root/url.path.lstrip('/')).resolve()
        if not path.is_relative_to(root) or path.suffix not in {'.css', '.js'}:
            return await req.abort()
        if path.name == 'runtime.js':
            return await req.fulfill(content_type='application/javascript', body=code)
        mime = 'text/css' if path.suffix == '.css' else 'application/javascript'
        return await req.fulfill(content_type=mime, path=path)

    async def decide(state):
        start = perf_counter()
        try:
            await guard.allow()
            value = await asyncio.to_thread(model.think, state)
            guard.sample()
            return dict(ms=round((perf_counter()-start)*1000), value=value)
        except Exception as exc:
            return dict(ms=round((perf_counter()-start)*1000), error=str(exc)[:240])

    page = await browser.new_page()
    try:
        page.on('pageerror', lambda exc: errors.append(str(exc)[:240]))
        await page.route('**/*', route)
        await page.add_init_script("window.__SIM_ENGINE='isolated';window.WebSocket=class{constructor(){throw Error('No live socket')}};")
        await page.expose_function('decideReal', decide)
        await page.goto('http://sim.test/', timeout=12000)
        await page.wait_for_function('!!window.rig', timeout=8000)
        payload = dict(test=test, skills=skills, limits=limits)
        row = await asyncio.wait_for(page.evaluate(OBSERVER.read_text('utf-8'), payload), limits['wall']+15)
        if errors or guard.fault:
            row['errors'].extend(errors + ([guard.fault] if guard.fault else []))
            row.update(reason='infrastructure', complete=False)
        return dict(arm=arm, test=test, limits=limits, peakBytes=guard.arm_peak,
                    gpuSamples=guard.samples-samples, **row)
    except Exception as exc:
        raise RuntimeError(f'case {test["id"]} {arm} {exc} {errors}') from exc
    finally:
        await page.close()


async def run(opts, tests, report):
    from playwright.async_api import async_playwright
    import intelligence
    saved = json.loads(opts.snapshot.read_text('utf-8-sig'))
    skills = [p['skill'] for p in saved['people'][1:]]
    if [s['owner'] for s in skills] != ['Leo', 'Nia'] or not all(s['version'] for s in skills):
        raise ValueError('Need a trained save for Leo and Nia')
    arms = {'both':['off','on'], 'all':['original','off','on']}.get(opts.arm, [opts.arm])
    models = dict(off=intelligence, on=intelligence)
    if 'original' in arms:
        spec = importlib.util.spec_from_file_location('original_intelligence', BEFORE/'intelligence.py')
        models['original'] = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(models['original'])
    limits = dict(seconds=opts.seconds, wall=opts.wall, idle=opts.idle, calls=opts.calls)
    counts = {a:Counter() for a in arms}
    start = perf_counter()
    guard = Guard()
    poll = asyncio.create_task(guard.poll())
    try:
        await guard.allow()
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(headless=True, args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle='+opts.angle])
            try:
                for test in tests:
                    for arm in (arms if test['id']%2 else reversed(arms)):
                        row = await trial(browser, models[arm], guard, arm, test, skills, limits)
                        if report:
                            print(json.dumps(row, ensure_ascii=False), file=report, flush=True)
                        counts[arm]['trials'] += 1
                        counts[arm]['complete'] += int(row['complete'])
                        counts[arm][row['reason']] += 1
                        if not report:
                            print(json.dumps(row), flush=True)
                        else:
                            print(arm, test['id'], row['complete'], row['reason'], row['markers'],
                                  len(row['calls']), 'calls', row['wall'], 's', row['peakBytes'], 'bytes', flush=True)
                        if row['errors']:
                            raise RuntimeError(str(row['errors']))
            finally:
                await browser.close()
        guard.sample()
    finally:
        poll.cancel()
        guard.device.close()
        print(json.dumps(dict(summary=counts, peakBytes=guard.peak, samples=guard.samples,
                              wall=round(perf_counter()-start, 2), fault=guard.fault)), flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--arm', choices=['original','off','on','both','all'], default='both')
    ap.add_argument('--snapshot', type=Path, default=ROOT.parent/'baseline.json')
    ap.add_argument('--output', type=Path, help='Append one detailed JSON line per arm. Defaults to stdout.')
    ap.add_argument('--start', type=int, default=1)
    ap.add_argument('--limit', type=int, default=12)
    ap.add_argument('--seconds', type=float, default=55)
    ap.add_argument('--wall', type=float, default=30)
    ap.add_argument('--idle', type=int, default=4)
    ap.add_argument('--calls', type=int, default=28)
    ap.add_argument('--angle', choices=['d3d11','swiftshader'], default='d3d11')
    ap.add_argument('--fresh',action='store_true',help='Second, independent layout series')
    ap.add_argument('--distant',action='store_true',help='Test an apple beyond normal hearing distance')
    ap.add_argument('--list', action='store_true')
    opts = ap.parse_args()
    if opts.start > 12 or min(opts.limit, opts.start, opts.seconds, opts.wall, opts.calls, opts.idle) <= 0:
        ap.error('Choose a valid starting case and positive limits.')
    tests = cases()[opts.start-1:opts.start-1+opts.limit]
    if opts.fresh:
        for t in tests:
            t.update(seed=t['seed']+1703,playerX=-.81*t['playerX']+.035,offset=-.64*t['offset']+.04)
            if 'floor' in t:t['floor']*=.91
    if opts.distant:
        for t in tests:t['distant']=True
    if opts.list:
        print(json.dumps(tests, indent=2))
    elif opts.output:
        with opts.output.open('a', encoding='utf-8') as report:
            asyncio.run(run(opts, tests, report))
    else:
        asyncio.run(run(opts, tests, None))


if __name__ == '__main__':
    main()
