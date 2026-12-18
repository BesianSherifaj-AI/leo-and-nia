"""Exercise the viewer only. Does not speak, change rooms or reset a mind."""
from playwright.sync_api import sync_playwright
import sys, os
from pathlib import Path
PORT=int(sys.argv[1]) if len(sys.argv)>1 else 18743
OUT=Path(os.environ.get('TEMP','.'))
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--use-angle=d3d11','--ignore-gpu-blocklist'])
    p=b.new_page(viewport={'width':1240,'height':810})
    errors=[]
    p.on('pageerror',lambda e: (print(e.stack,flush=True),errors.append(e)))
    p.on('console',lambda m:print('CONSOLE',m.text[:180]) if m.type=='error' else None)
    p.goto(f'http://127.0.0.1:{PORT}/?draw=manual-test')
    p.wait_for_function("document.querySelector('#state').innerText!='Connecting'",timeout=15000)
    def shot(name):
        p.wait_for_timeout(420)
        p.screenshot(path=OUT/('egg-'+name+'.jpg'),quality=85)
    shot('start')
    p.locator('[data-person=Leo]').click()
    p.wait_for_selector('#facts .gauge')
    shot('eyes')
    p.locator('#rightEye').click()
    p.locator('#tabs button').nth(1).click()
    shot('mind')
    p.locator('#tabs button').nth(2).click()
    p.locator('#tabs button').nth(3).click()
    p.locator('#back').click()
    p.locator('#top').click()
    p.locator('#labButton').click()
    shot('lab')
    p.set_viewport_size({'width':390,'height':800})
    shot('mobile')
    print(p.locator('#panel').inner_text()[:380],OUT,flush=True)
    assert not errors
    b.close()