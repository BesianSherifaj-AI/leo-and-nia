import sys,json
from playwright.sync_api import sync_playwright
from isolated import fixture,root
def run(expr, args=None):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu'])
        page=browser.new_page()
        page.on('pageerror',lambda e:print(e.stack,flush=True))
        page.add_init_script("window.__SIM_ENGINE='isolated'")
        page.route('**/*',fixture)
        page.goto('http://sim.test/')
        result=page.evaluate(expr,args)
        browser.close()
        return result
if __name__=='__main__':
    expr=sys.stdin.read()
    print(json.dumps(run(expr,json.loads((root/'training/grips.json').read_text())),indent=1))
