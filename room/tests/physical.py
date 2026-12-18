"""Run the physical contact harness with real Chromium canvases. No running app required."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = '<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>'

def fixture(route):
    url = urlsplit(route.request.url)
    path = (root / url.path.lstrip('/')).resolve()
    if url.path == '/':
        route.fulfill(content_type='text/html', body=html)
    elif path.is_relative_to(root) and path.suffix == '.js' and path.is_file():
        route.fulfill(content_type='application/javascript', path=path)
    else:
        route.abort()

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.route('**/*', fixture)
    page.goto('http://sim.test/')
    cases = page.evaluate("async()=> (await import('/tests/physical.js')).run()")
    print(f"Passed {len(cases)} checks:", ', '.join(cases))
    browser.close()
