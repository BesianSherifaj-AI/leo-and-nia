"""Isolated full-renderer tests. All input here stays outside the live simulation."""
from pathlib import Path
from urllib.parse import urlsplit
root=Path(__file__).resolve().parents[1]
def fixture(route):
    url=urlsplit(route.request.url)
    if url.path=='/':
        return route.fulfill(content_type='text/html',body=(root/'index.html').read_text('utf-8').replace('setTimeout(checkVersion, 900);',''))
    path=(root/url.path.lstrip('/')).resolve()
    assert path.is_relative_to(root)
    if path.name=='runtime.js':
        code=path.read_text().replace('  connect();','  window.rig={...env,body,advance,world,snapshot,command};').replace('if(key)setInterval(tick,8);','')
        return route.fulfill(content_type='application/javascript',body=code)
    if path.suffix in ['.js','.css']:
        return route.fulfill(content_type='application/javascript' if path.suffix=='.js' else 'text/css',path=path)
    route.abort()