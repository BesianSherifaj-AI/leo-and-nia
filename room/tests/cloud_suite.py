"""Exercise the unchanged browser fixtures on Linux using the rental's actual renderer."""
from pathlib import Path
import sys,runpy,os,subprocess,time,json
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
os.environ.setdefault('TEMP',os.getenv('TMPDIR','/tmp'))
sys.path.insert(0,str(ROOT))
if sys.argv[1:2]==['--case']:
    from playwright.sync_api import BrowserType
    from cloud_browser import browser_args
    original=BrowserType.launch
    def launch(browser,**kwargs):
        args=[v for v in kwargs.get('args',[]) if not v.startswith(('--use-angle','--disable-gpu','--enable-unsafe-swiftshader'))]
        kwargs['args']=list(dict.fromkeys(args+browser_args()))
        return original(browser,**kwargs)
    BrowserType.launch=launch
    sys.argv=sys.argv[2:]
    runpy.run_path(sys.argv[0],run_name='__main__')
else:
    out=Path(sys.argv[1]).resolve()
    out.mkdir(exist_ok=True,parents=True)
    def check(test):
        start=time.monotonic()
        with (out/test).open('wb') as log:
            try:
                file='tests/'+test
                args=['node',file] if test.endswith('.mjs') else [sys.executable,'-B',__file__,'--case',file]
                code=subprocess.run(args,stdout=log,stderr=subprocess.STDOUT,timeout=240).returncode
            except subprocess.TimeoutExpired: code=124
        result=dict(test=test,code=code,seconds=round(time.monotonic()-start,2))
        print(test,code,result['seconds'],flush=True)
        return result
    with ThreadPoolExecutor(max_workers=int(os.getenv("EGG_WORKERS","4"))) as pool:
        results=list(pool.map(check,sys.argv[2:]))
    (out/'summary.json').write_text(json.dumps(results,indent=2))
    sys.exit(any(r['code'] for r in results))
