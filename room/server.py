"""Single local egg. Only the private renderer runs minds, time and physics."""
import asyncio
import json
import os
from pathlib import Path
import secrets
import sys
import time
import traceback

from aiohttp import web, WSMsgType
from playwright.async_api import async_playwright
from intelligence import think
import speech
import gpu_budget

ROOT = Path(__file__).resolve().parent
PORT = int(os.getenv('SIM_PORT', '18755'))
if PORT in (18742,18749):
    raise RuntimeError('Use a separate port for the awareness build')
ORIGIN = f'http://127.0.0.1:{PORT}'
BASE = ROOT.parent / 'data'
DATA = Path(os.getenv('SIM_DATA', BASE if PORT == 18755 else ROOT.parent / f'trial-{PORT}')).resolve() / 'egg-v1.json'
if not DATA.resolve().is_relative_to(ROOT.parent.resolve()):
    raise RuntimeError('The awareness save must stay in its own workspace')
SOLO = os.getenv('SIM_SOLO') == 'Leo'
if SOLO and (PORT != 18743 or DATA.parent == BASE):
    raise RuntimeError('Use port 18743 and a fresh trial folder for solo runs')
os.environ.setdefault('SIM_MODEL','egg-awareness')
telemetry = {'used': 0, 'peak': 0, 'at': 0, 'samples': 0}
KEY = secrets.token_urlsafe(32)
PUBLIC = set(('navigate.js steering.js strideWeights.js scene.js mind.js attention.js reflex.js spatial.js fixtures.js chat.js voice.js physical.js hands.js board.js motor.js '
              'dexterity.js lowReach.js floorPolicy.js floorGrip.js toolPolicy.js recover.js exchange.js fruitPolicy.js lab.js study.js workbench.js sight.js retina.js policy.js body.js runtime.js room.css lab.css index.html vendor/OrbitControls.js '
              'vendor/three.core.min.js vendor/three.module.min.js').split())
HOST = None
PUBLIC.update({'profiles.js','console.js','evolution.js','transfers.js','studio.css','roleMemory.js'})
PUBLIC.update('avatars/'+p.name for p in (ROOT/'avatars').glob('*.js'))
VIEWERS = set()
saved = None
last = 0
MAX = 32 * 1024 * 1024


def version():
    return str(max((ROOT / f).stat().st_mtime_ns for f in PUBLIC if (ROOT / f).is_file()))


def write_state(payload):
    DATA.parent.mkdir(parents=True, exist_ok=True)
    temp = DATA.with_suffix('.pending')
    with temp.open('w', encoding='utf-8') as fp:
        fp.write(payload)
        fp.flush()
        os.fsync(fp.fileno())
    # Windows briefly blocks replacement while a reader has the old save open.
    # Retry the same atomic rename, keeping the old save intact on a hard error.
    for delay in (.02, .04, .08, .16, .32, None):
        try:
            os.replace(temp, DATA)
            return
        except PermissionError:
            if delay is None:
                raise
            time.sleep(delay)


@web.middleware
async def local(request, handler):
    if request.host not in {f'127.0.0.1:{PORT}', f'localhost:{PORT}'} or request.headers.get(
            'Origin', 'http://' + request.host) != 'http://' + request.host:
        raise web.HTTPForbidden()
    response = await handler(request)
    if not response.prepared:
        response.headers.update({'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
                                 'Cross-Origin-Resource-Policy': 'same-origin'})
    return response


async def static(request):
    path = request.match_info['path'] or 'index.html'
    if path == 'board-run.webm':
        replay = ROOT / 'tests' / 'evidence' / 'board-run.webm'
        if not replay.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(replay, headers={'Content-Type': 'video/webm'})
    if path == 'memory':
        return web.json_response(telemetry)
    if path == 'models':
        from intelligence import available_models
        try:
            return web.json_response(await asyncio.to_thread(available_models, True))
        except RuntimeError as error:
            return web.json_response({'error':str(error)},status=503)
    if path == 'version':
        return web.Response(text=version())
    if path not in PUBLIC or not (ROOT / path).is_file():
        raise web.HTTPNotFound()
    if path == 'index.html':
        return web.Response(content_type='text/html', text=(ROOT/path).read_text('utf8').replace('__VERSION__', version()))
    return web.FileResponse(ROOT / path)


async def inference(request):
    if not secrets.compare_digest(request.headers.get('X-Engine', ''), KEY):
        raise web.HTTPForbidden()
    try:
        data = await request.json()
        if SOLO and data.get('name') != 'Leo':
            raise web.HTTPForbidden()
        if (time.monotonic() - telemetry['at'] > .5 or
                not 0 < telemetry['used'] < gpu_budget.LIMIT-gpu_budget.RESERVE):
            raise RuntimeError('Waiting for fresh GPU headroom')
        return web.json_response(await asyncio.to_thread(think, data))
    except (TypeError, ValueError) as e:
        return web.json_response({'error':str(e)}, status=400)
    except (RuntimeError, TimeoutError) as e:
        print('LM Studio:', str(e)[:180], flush=True)
        return web.json_response({'error':str(e)}, status=503)


async def transcribe(request):
    if request.headers.get('X-SIM') != 'eyes':
        raise web.HTTPForbidden()
    audio = await request.read()
    if not audio or len(audio) > speech.MAX_AUDIO or len(audio) % 2:
        raise web.HTTPBadRequest()
    try:
        return web.json_response({'text': await asyncio.to_thread(speech.transcribe, audio)})
    except (TimeoutError, ValueError, RuntimeError) as error:
        return web.json_response({'error':str(error)}, status=503)


async def relay(view, data):
    if view.closed or view.get_extra_info('peername') is None:
        return
    try:
        await asyncio.wait_for(view.send_str(data), 1)
    except (ConnectionError, RuntimeError, asyncio.TimeoutError):
        VIEWERS.discard(view)
        await view.close()


async def sync(request):
    global HOST, saved, last
    ws = web.WebSocketResponse(heartbeat=12, max_msg_size=MAX)
    await ws.prepare(request)
    try:
        hello = await ws.receive_json(timeout=5)
        if hello.get('type') == 'engine' and hello.get('key') == KEY:
            if HOST is not None and not HOST.closed:
                await HOST.close()
            HOST = ws
            last = time.monotonic()
            await ws.send_str('{"type":"restore","state":' + (saved or 'null') + '}')
            await ws.send_json({'type':'audience','value':bool(VIEWERS)})
            async for m in ws:
                if m.type != WSMsgType.TEXT or HOST is not ws:
                    break
                last = time.monotonic()
                if m.data.startswith('{"type":"full",'):
                    saved = m.data
                    try:
                        await asyncio.to_thread(write_state, saved)
                    except OSError:
                        traceback.print_exc()
                        await ws.send_json({'type':'saveError'})
                if VIEWERS:
                    await asyncio.gather(*(relay(v,m.data) for v in list(VIEWERS)))
        elif hello.get('type') == 'viewer':
            VIEWERS.add(ws)
            if HOST is not None and not HOST.closed:
                await HOST.send_json({'type':'join'})
            else:
                await ws.send_json({'type':'offline'})
            async for m in ws:
                if m.type != WSMsgType.TEXT or len(m.data) > 2048:
                    break
                cmd = json.loads(m.data)
                if not isinstance(cmd,dict) or cmd.get('type') not in ('profile','player','pause','chat','practice','challenge','inviteOffer','stopStudy','reset','speed','assist'):
                    continue
                if cmd['type']=='profile':
                    # Model files and API destinations are never accepted from a viewer.
                    from intelligence import available_models
                    try:
                        cmd['catalog']=await asyncio.to_thread(available_models, True)
                    except RuntimeError:
                        cmd['catalog']={}
                if HOST is not None and not HOST.closed:
                    await HOST.send_json(cmd)
                else:
                    await ws.send_json({'type':'offline'})
    except (ConnectionError, ValueError, asyncio.TimeoutError, AttributeError, TypeError, RuntimeError):
        pass
    finally:
        was_viewer = ws in VIEWERS
        VIEWERS.discard(ws)
        if was_viewer and not VIEWERS and HOST is not None and not HOST.closed:
            try:
                await HOST.send_json({'type':'audience','value':False})
            except (ConnectionError, RuntimeError):
                pass
        if HOST is ws:
            HOST = None
            await asyncio.gather(*(relay(v,'{"type":"offline"}') for v in list(VIEWERS)))
        await ws.close()
    return ws


async def supervise():
    async with async_playwright() as pw:
        while True:
            browser = None
            try:
                browser = await pw.chromium.launch(headless=True, args=[
                    '--enable-webgl','--ignore-gpu-blocklist','--disable-background-timer-throttling',
                    '--disable-renderer-backgrounding','--enable-unsafe-swiftshader','--use-angle=d3d11'])
                page = await browser.new_page(viewport={'width':640,'height':360})
                page.on('pageerror', lambda e: print('Host exception', e.stack, flush=True))
                page.on('console', lambda m: print('Host',m.text[:300],flush=True) if m.type in ('error','log') else None)
                await page.add_init_script('window.__SIM_ENGINE=' + json.dumps(KEY))
                if not SOLO:
                    await page.add_init_script('window.__SIM_MODELS='+json.dumps(gpu_budget.RESIDENT_MODELS))
                    initial=json.loads((ROOT/'training'/'grips.json').read_text('utf8'))
                    await page.add_init_script('window.__SIM_GRIPS='+json.dumps(initial))
                if SOLO:
                    seed = json.loads((BASE/'egg-v1.json').read_text('utf8'))['people'][1]['skill']
                    await page.add_init_script("window.__SIM_SOLO='Leo';window.__SIM_SKILL="+json.dumps(seed))
                await page.goto(ORIGIN)
                started = time.monotonic()
                while not page.is_closed() and time.monotonic() - max(started,last) < 24:
                    await asyncio.sleep(2)
                print('Reopening engine', flush=True)
            except Exception:
                traceback.print_exc()
            finally:
                if browser:
                    await browser.close()
            await asyncio.sleep(2)


async def monitor():
    device = gpu_budget.Nvidia()
    try:
        while True:
            used = device.used()
            telemetry.update(used=used, peak=max(telemetry['peak'],used),
                             at=time.monotonic(), samples=telemetry['samples']+1)
            await asyncio.sleep(.05)
    finally:
        device.close()


async def main():
    global saved
    from candidates import watch_candidates
    from intelligence import available_models
    if DATA.exists():
        saved = DATA.read_text('utf8')
        if json.loads(saved).get('type') != 'full':
            raise ValueError('Unrecognized save file')
    app = web.Application(middlewares=[local],client_max_size=MAX)
    app.add_routes([web.get('/sync',sync), web.post('/api/think',inference),
                    web.post('/transcribe',transcribe), web.get('/{path:.*}',static)])
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    await web.TCPSite(runner,'127.0.0.1',PORT).start()
    print('Egg', ORIGIN, 'state', DATA, flush=True)
    if PORT == 18742 or os.environ.get('SIM_WARM_SPEECH')=='1':
        asyncio.create_task(asyncio.to_thread(speech.warmup))
    guard = asyncio.create_task(monitor())
    reviews = asyncio.create_task(watch_candidates(DATA.parent,lambda:HOST,lambda:available_models(True)))
    try:
        await supervise()
    finally:
        reviews.cancel()
        await asyncio.gather(reviews,return_exceptions=True)
        if guard:
            guard.cancel()
            await asyncio.gather(guard,return_exceptions=True)
        await runner.cleanup()


if __name__ == '__main__':
    if sys.platform == 'win32':
        asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
    asyncio.run(main())
