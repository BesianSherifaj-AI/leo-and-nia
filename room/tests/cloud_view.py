"""Inspect a disposable, already-paused remote room through its normal browser UI."""
import json,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from cloud_browser import browser_args

if __name__=='__main__':
    port=int(sys.argv[1])
    folder=Path(sys.argv[2])
    folder.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=browser_args())
        page=browser.new_page(viewport={'width':1440,'height':900})
        page.set_default_timeout(8000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        page.goto(f'http://127.0.0.1:{port}/')
        page.locator('#live[aria-label*="Resume"]').wait_for()
        page.locator('#overview').click()
        page.locator('#overview[aria-pressed="true"]').wait_for()
        page.screenshot(path=folder/'room.jpg',quality=92)
        checks=[]
        for name in ('Leo','Nia'):
            page.locator(f'#dock [data-person="{name}"]').click()
            page.locator('#inspector').wait_for()
            for label,marker in [('Mind','Personal map'),('Skills','Verified settings')]:
                page.locator('#tabs').get_by_text(label,exact=True).click()
                page.locator('#facts').get_by_text(marker,exact=True).first.wait_for()
                checks.append([name,label,marker])
            page.screenshot(path=folder/f'{name}-skills.jpg',quality=90)
            page.locator('#tabs').get_by_text('Settings',exact=True).click()
            page.locator('#residentSettings').wait_for()
            page.wait_for_function("alias=>[...document.querySelectorAll('#residentSettings select')].some(s=>s.value===alias)",
                                   arg='evolution-'+name.lower())
            checks.append([name,'Settings','dedicated model'])
            page.locator('#hidePanel').click()
        assert not errors,errors
        (folder/'viewer.json').write_text(json.dumps(checks,indent=2))
        print(checks)
        browser.close()
