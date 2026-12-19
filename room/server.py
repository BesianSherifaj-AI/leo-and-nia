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
from cloud_browser import browser_args
from intelligence import think
import speech
import gpu_budget
from cloud_replica import replica

ROOT = Path(__file__).resolve().parent
PORT = int(os.getenv('SIM_PORT', '18785'))
if PORT in (18742,18749):
    raise RuntimeError('Use a separate port for the awareness build')
ORIGIN = f'http://127.0.0.1:{PORT}'
BASE = ROOT.parent / 'data'
DATA = Path(os.getenv('SIM_DATA', BASE if PORT == 18785 else ROOT.parent / f'trial-{PORT}')).resolve() / 'egg-v1.json'
if not DATA.resolve().is_relative_to(ROOT.parent.resolve()):
    raise RuntimeError('The awareness save must stay in its own workspace')
SOLO = os.getenv('SIM_SOLO') or None
if SOLO and (SOLO not in ('Leo','Nia') or DATA.parent == BASE):
    raise RuntimeError('Choose Leo or Nia and a separate trial folder for solo runs')
os.environ.setdefault('SIM_MODEL','egg-awareness')
telemetry = {'used': 0, 'peak': 0, 'at': 0, 'samples': 0}
KEY = secrets.token_urlsafe(32)
PUBLIC = set(('navigate.js steering.js strideWeights.js scene.js mind.js attention.js reflex.js spatial.js fixtures.js chat.js voice.js physical.js hands.js board.js motor.js '
              'dexterity.js lowReach.js floorPolicy.js floorGrip.js toolPolicy.js recover.js exchange.js fruitPolicy.js lab.js study.js workbench.js sight.js retina.js policy.js body.js runtime.js room.css lab.css index.html vendor/OrbitControls.js '
              'vendor/three.core.min.js vendor/three.module.min.js').split())
HOST = None
PUBLIC.update({'profiles.js','console.js','evolution.js','transfers.js','studio.css','roleMemory.js'})
PUBLIC.update('avatars/'+p.name for p in (ROOT/'avatars').glob('*.js'))
PUBLIC.update({'experience.js','arena.js','athletics.js'})
VIEWERS = set()
saved = None
in_flight = {}
last = 0
MAX = 32 * 1024 * 1024
CONTROL = web.AppKey('desktop', object)


class DesktopControl:
    """Stop new work, commit a final engine snapshot, then free only our models."""
    def __init__(self, models):
        self.models = models
        self.ready = asyncio.Event()
        self.closed = asyncio.Event()
        self.flushed = None
        self.frozen = False
        self.busy = False
        self.error = ''

    async def stop(self, *, use_last_save=False):
        if self.busy or self.closed.is_set():
            return False
        self.busy = True
        self.error = ''
        host = HOST
        try:
            if not self.frozen and not use_last_save:
                if host is None or host.closed:
                    raise RuntimeError('Renderer disconnected. Wait for it to reconnect and retry.')
                self.flushed = asyncio.get_running_loop().create_future()
                await host.send_json({'type':'checkpoint'})
                await asyncio.wait_for(self.flushed, timeout=12)
            self.frozen = True
            if in_flight:
                await asyncio.wait(list(in_flight.values()), timeout=12)
            await asyncio.to_thread(self.models.release)
            await asyncio.gather(*(relay(v,'{"type":"offloaded"}') for v in list(VIEWERS)))
            self.closed.set()
            return True
        except Exception:
            traceback.print_exc()
            self.error = ('Check LM Studio and retry offload.' if self.frozen else
                          'Could not confirm a final save. Check the drive and retry.')
            if not self.frozen and host is not None and not host.closed:
                try:
                    await host.send_json({'type':'resumeEngine'})
                except (RuntimeError, ConnectionError):
                    pass
            return False
        finally:
            self.flushed = None
            self.busy = False

    async def offload(self, request):
        if request.headers.get('X-SIM') != 'desktop' or request.headers.get('Origin') not in (
                ORIGIN, f'http://localhost:{PORT}'):
            raise web.HTTPForbidden()
        if self.busy or self.closed.is_set():
            return web.json_response({'error':'Offload already in progress.'},status=409)
        ok = await self.stop()
        return web.json_response({'offloaded':ok,'error':self.error},status=200 if ok else 503)


def version():
    return str(max((ROOT / f).stat().st_mtime_ns for f in PUBLIC if (ROOT / f).is_file()))


def atomic_write(path,payload):
    path.parent.mkdir(parents=True, exist_ok=True,mode=0o700)
    temp = path.with_suffix('.pending')
    with temp.open('w', encoding='utf-8') as fp:
        if os.name=='posix':
            os.fchmod(fp.fileno(),0o600)
        fp.write(payload)
        fp.flush()
        os.fsync(fp.fileno())
    # Windows briefly blocks replacement while a reader has the old save open.
    # Retry the same atomic rename, keeping the old save intact on a hard error.
    for delay in (.02, .04, .08, .16, .32, None):
        try:
            os.replace(temp, path)
            return
        except PermissionError:
            if delay is None:
                raise
            time.sleep(delay)

def projections(state):
    for person in state['people']:
        name=person.get('owner')
        book=person.get('brain',{}).get('experience')
        if name not in ('Leo','Nia') or not book or (SOLO and name!=SOLO):
            continue
        if book.get('owner')!=name or book.get('version')!=1:
            raise ValueError('Incompatible memory record')
        record=dict(book,roomSession=state['session'],roomTime=state['now'])
        yield DATA.parent/(name+'.json'),json.dumps(record,ensure_ascii=False)

def write_state(payload):
    pending=list(projections(json.loads(payload)))
    atomic_write(DATA,payload)
    for path,text in pending:
        atomic_write(path,text)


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
        html = (ROOT/path).read_text('utf8').replace('__VERSION__', version())
        if CONTROL in request.app:
            html = html.replace('<body>', '<body data-desktop="true">')
        return web.Response(content_type='text/html', text=html)
    return web.FileResponse(ROOT / path)


async def resident_turn(data):
    name=data.get('name')
    if name not in ('Leo','Nia'):
        raise ValueError('Unknown resident')
    prior=in_flight.get(name)
    if prior and not prior.done():
        # An interrupted browser fetch cannot cancel the worker thread. Wait
        # for the slot and let the engine capture a fresh view before retrying.
        # Never execute two decisions on different snapshots for one owner.
        await asyncio.wait([prior],timeout=2.5)
        return None
    task=asyncio.create_task(asyncio.to_thread(think,data))
    in_flight[name]=task
    def release(finished):
        if in_flight.get(name) is finished:
            in_flight.pop(name)
        if not finished.cancelled():
            finished.exception()  # Also collect errors if the HTTP client went away.
    task.add_done_callback(release)
    return await asyncio.shield(task)


async def inference(request):
    if not secrets.compare_digest(request.headers.get('X-Engine', ''), KEY):
        raise web.HTTPForbidden()
    control = request.app.get(CONTROL)
    if control and (control.busy or control.frozen):
        raise web.HTTPServiceUnavailable()
    try:
        data = await request.json()
        if not isinstance(data,dict):
            raise ValueError('Invalid perception')
        if SOLO and data.get('name') != SOLO:
            raise web.HTTPForbidden()
        if (time.monotonic() - telemetry['at'] > .5 or
                not 0 < telemetry['used'] < telemetry.get('ceiling',gpu_budget.LIMIT-gpu_budget.RESERVE)):
            raise RuntimeError('Waiting for fresh GPU headroom')
        result=await resident_turn(data)
        if result is None:
            return web.json_response({'refresh':True},status=202)
        return web.json_response(result)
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
    control = request.app.get(CONTROL)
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
                if control and m.data.startswith('{"type":"checkpoint",'):
                    pending = control.flushed
                    if pending is not None and not pending.done():
                        try:
                            state = json.loads(m.data)['state']
                            if state['type'] != 'full':
                                raise ValueError('Incomplete checkpoint')
                            payload = json.dumps(state,ensure_ascii=False,separators=(',',':'))
                            await asyncio.to_thread(write_state,payload)
                            saved = payload
                            if not pending.done():
                                pending.set_result(True)
                        except Exception as error:
                            if not pending.done():
                                pending.set_exception(error)
                    continue
                if m.data.startswith('{"type":"full",'):
                    saved = m.data
                    try:
                        await asyncio.to_thread(write_state, saved)
                        if control:
                            control.ready.set()
                    except (OSError,ValueError):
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
                if control and (control.busy or control.frozen):
                    continue
                cmd = json.loads(m.data)
                if not isinstance(cmd,dict) or cmd.get('type') not in ('profile','player','pause','chat','practice','challenge','inviteOffer','stopStudy','reset','speed','assist','rollbackMovement','applyMovement'):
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


def movement_reports():
    reports={}
    if os.getenv('SIM_MOVEMENT','1')=='0':
        return reports
    for owner in ([SOLO] if SOLO else ['Leo','Nia']):
        path=ROOT/'training'/('motion-'+owner+'.json')
        if not path.exists():
            continue
        try:
            if path.stat().st_size>65536:
                raise ValueError('Movement report too large')
            report=json.loads(path.read_text(encoding='utf8'))
            # Reject NaN and overflow here so a single corrupt report cannot
            # prevent Chromium startup for either resident.
            json.dumps(report,allow_nan=False)
            if isinstance(report,dict) and report.get('owner')==owner:
                reports[owner]=report
        except (ValueError,OSError,RecursionError):
            print('Ignored unreadable movement report for',owner,flush=True)
    return reports

async def supervise(control=None):
    async with async_playwright() as pw:
        while True:
            browser = None
            try:
                browser = await pw.chromium.launch(headless=True,args=browser_args())
                page = await browser.new_page(viewport={'width':640,'height':360})
                page.on('pageerror', lambda e: print('Host exception', e.stack, flush=True))
                page.on('console', lambda m: print('Host',m.text[:300],flush=True) if m.type in ('error','log') else None)
                await page.add_init_script('window.__SIM_ENGINE=' + json.dumps(KEY))
                await page.add_init_script('window.__SIM_MODELS='+json.dumps(gpu_budget.RESIDENT_MODELS))
                initial=json.loads((ROOT/'training'/'grips.json').read_text('utf8'))
                await page.add_init_script('window.__SIM_GRIPS='+json.dumps(initial))
                await page.add_init_script('window.__SIM_MOVEMENT='+json.dumps(movement_reports(),allow_nan=False))
                if SOLO:
                    await page.add_init_script("window.__SIM_SOLO="+json.dumps(SOLO))
                renderer=await page.evaluate("""()=>{const g=document.createElement('canvas').getContext('webgl2');
                    return g&&g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}""")
                print('Renderer:',renderer,flush=True)
                if sys.platform.startswith('linux') and (not renderer or 'NVIDIA' not in renderer):
                    raise RuntimeError('Hardware accelerated cloud WebGL required')
                await page.goto(ORIGIN)
                started = time.monotonic()
                while not page.is_closed() and (time.monotonic() - max(started,last) < 24 or
                                                (control and (control.busy or control.frozen))):
                    await asyncio.sleep(2)
                if control and control.frozen:
                    await control.closed.wait()
                    return
                print('Reopening engine', flush=True)
            except Exception:
                traceback.print_exc()
            finally:
                if browser:
                    await browser.close()
            await asyncio.sleep(2)


async def monitor():
    ids=[0,1] if sys.platform.startswith('linux') else [0]
    devices=[gpu_budget.Nvidia(i) for i in ids]
    try:
        if replica() is not None:
            # Paired cloud workers reserve at least 2 GiB on the smaller device.
            capacity=min(device.memory()[0] for device in devices)
            telemetry['ceiling']=capacity-max(2048*gpu_budget.MIB,capacity//12)
        while True:
            telemetry['devices']=[device.used() for device in devices]
            used = max(telemetry['devices'])
            telemetry.update(used=used, peak=max(telemetry['peak'],used),
                             at=time.monotonic(), samples=telemetry['samples']+1)
            await asyncio.sleep(.05)
    finally:
        for device in devices:
            device.close()


async def main(control=None):
    global saved
    from candidates import watch_candidates
    from intelligence import available_models
    if DATA.exists():
        saved = DATA.read_text('utf8')
        state=json.loads(saved)
        if state.get('type') != 'full':
            raise ValueError('Unrecognized save file')
        if (state.get('solo') or None)!=SOLO:
            raise ValueError('Select a separate folder for this roster')
        for path,text in list(projections(state)):
            atomic_write(path,text)
    app = web.Application(middlewares=[local],client_max_size=MAX)
    if control:
        app[CONTROL] = control
        app.add_routes([web.post('/api/offload',control.offload)])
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
    engine = asyncio.create_task(supervise(control))
    try:
        if control:
            end = asyncio.create_task(control.closed.wait())
            try:
                await asyncio.wait([end,engine],return_when=asyncio.FIRST_COMPLETED)
            finally:
                end.cancel()
                await asyncio.gather(end,return_exceptions=True)
            if engine.done():
                await engine
        else:
            await engine
    finally:
        engine.cancel()
        await asyncio.gather(engine,return_exceptions=True)
        await asyncio.gather(*(v.close() for v in list(VIEWERS)),return_exceptions=True)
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
