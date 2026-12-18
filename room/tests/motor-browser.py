"""Run motor/physics in Chromium, intercepting imports locally so no live room is touched."""
from pathlib import Path
from urllib.parse import urlsplit
import json
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
origin = 'http://127.0.0.1:19941'
page_html = """<!doctype html><script type="importmap">
{"imports":{"three":"/vendor/three.module.min.js"}}</script>"""

def local_module(route):
    url = urlsplit(route.request.url)
    path = (root / url.path[1:]).resolve()
    if url.path == '/':
        route.fulfill(status=200, content_type='text/html', body=page_html)
    elif path.is_relative_to(root) and path.suffix == '.js' and path.is_file():
        route.fulfill(status=200, content_type='application/javascript', path=path)
    else:
        route.abort()

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.route('**/*', local_module)
    page.goto(origin)
    result = page.evaluate("""async () => {
      const {run}=await import('/tests/motor-browser.js');
      return await run();
    }""")
    print(json.dumps(result, indent=2))
    browser.close()
