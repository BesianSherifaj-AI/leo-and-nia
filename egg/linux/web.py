#!/usr/bin/env python3
"""egg-web: the visible browser of this computer, in words.
egg-web go URL · egg-web read [URL] [from] · egg-web search WORDS   prints one JSON object
The page is always the one on the screen, nothing is fetched behind its back. A page that asks for proof
of a human is reported as it is, never solved."""
import asyncio, json, os, subprocess, sys, time, urllib.parse, urllib.request
import websockets

PORT = 9222
READ = """(()=>{const v=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1};
const main=document.querySelector('article,main,[role=main]')||document.body;let t=(main?.innerText||'').trim();if(t.length<400)t=(document.body?.innerText||'').trim();
const links=[],seen=new Set();for(const a of (main||document).querySelectorAll('a[href^="http"]')){const s=(a.innerText||'').trim().replace(/\\s+/g,' ').slice(0,90);if(s.length<3||seen.has(a.href)||!v(a))continue;seen.add(a.href);links.push({text:s,url:a.href.slice(0,400)});if(links.length>=20)break}
return JSON.stringify({title:document.title,url:location.href,text:t.replace(/\\n{3,}/g,'\\n\\n'),links,state:document.readyState})})()"""
FOUND = """(()=>{const out=[],seen=new Set(),add=(a,t,x)=>{if(!a||!/^http/.test(a.href)||seen.has(a.href)||/duckduckgo\\.com|bing\\.com\\/(ck|aclick)|mojeek\\.com/.test(a.href))return;seen.add(a.href);out.push({title:(t||a.innerText||'').trim().slice(0,140),url:a.href.slice(0,400),text:(x||'').trim().replace(/\\s+/g,' ').slice(0,300)})};
for(const r of document.querySelectorAll('article[data-testid=result],li.b_algo,.result,ul.results-standard li')){const a=r.querySelector('h2 a,a[data-testid=result-title-a],a.result__a,a.title');add(a,a?.innerText,r.querySelector('[data-result=snippet],.b_caption p,.result__snippet,p.s')?.innerText)}
return JSON.stringify({found:out.slice(0,8),state:document.readyState,body:(document.body?.innerText||'').slice(0,300)})})()"""


def tabs():
    with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json", timeout=2) as r:
        return [t for t in json.load(r) if t.get("type") == "page" and not t["url"].startswith("devtools")]


def browser():
    """The running browser, or a new one on the screen."""
    try:
        return tabs()
    except OSError:
        pass
    subprocess.Popen(["chromium", "--window-size=1160,660", "--window-position=60,30", "--disable-gpu", "--disable-features=Translate",
                      "file:///usr/local/share/egg/start.html"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    end = time.time() + 60  # the first start on a busy PC reads 400 MB from the disk
    while time.time() < end:
        time.sleep(.25)
        try:
            t = tabs()
            if t:
                return t
        except OSError:
            continue
    raise SystemExit(json.dumps({"ok": False, "why": "The browser did not open within a minute"}))


async def talk(tab, job):
    n = 0
    async with websockets.connect(tab["webSocketDebuggerUrl"], max_size=2**25, open_timeout=5) as ws:
        async def call(method, **params):
            nonlocal n
            n += 1; me = n
            await ws.send(json.dumps({"id": me, "method": method, "params": params}))
            while True:
                m = json.loads(await asyncio.wait_for(ws.recv(), 20))
                if m.get("id") == me:
                    if "error" in m:
                        raise RuntimeError(m["error"].get("message", "The browser refused"))
                    return m["result"]

        async def look(js):
            r = await call("Runtime.evaluate", expression=js, returnByValue=True)
            return json.loads(r["result"].get("value") or "{}")

        async def go(url):
            await call("Page.bringToFront")
            r = await call("Page.navigate", url=url)
            if r.get("errorText"):
                raise RuntimeError("The page did not open: " + r["errorText"])
            end = time.time() + 18; last = None
            while time.time() < end:
                await asyncio.sleep(.35)
                try:
                    s = await look("JSON.stringify({s:document.readyState,n:(document.body?.innerText||'').length,u:location.href})")
                except (RuntimeError, asyncio.TimeoutError):
                    continue
                if s.get("s") == "complete" and s.get("n") == last and (last or 0) > 0:
                    break
                last = s.get("n") if s.get("s") in ("complete", "interactive") else None
        return await job(go, look)


def main():
    what, args = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if what not in ("go", "read", "search"):
        raise SystemExit(__doc__)
    tab = browser()[0]

    async def read(go, look):
        start = 0
        rest = list(args)
        if rest and not rest[0].isdigit():
            url = rest.pop(0)
            if "://" not in url:
                url = "https://" + url
            if not url.startswith(("http://", "https://", "file:///drive", "file:///shared")):
                raise RuntimeError("Only http, https and files of the drive open in the browser")
            await go(url)
        if rest and rest[0].isdigit():
            start = int(rest[0])
        p = await look(READ); t = p.get("text", "")
        return {"ok": True, "title": p.get("title", ""), "url": p.get("url", ""), "text": t[start:start + 6000], "from": start, "more": max(0, len(t) - start - 6000), "links": p.get("links", [])}

    async def search(go, look):
        words = " ".join(args).strip()[:300]
        if not words:
            raise RuntimeError("No words to search for")
        q = urllib.parse.quote_plus(words); why = ""
        for name, url in (("DuckDuckGo", f"https://duckduckgo.com/?q={q}&kp=1&ia=web"), ("Bing", f"https://www.bing.com/search?q={q}&adlt=strict"), ("Mojeek", f"https://www.mojeek.com/search?q={q}&safe=1")):
            try:
                await go(url)
                for _ in range(8):
                    p = await look(FOUND)
                    if p.get("found"):
                        return {"ok": True, "engine": name, "results": p["found"]}
                    await asyncio.sleep(.5)
                why += f"{name}: no results on the page. "
            except (RuntimeError, asyncio.TimeoutError, OSError) as e:
                why += f"{name}: {str(e)[:120] or 'too slow'}. "
        return {"ok": False, "why": why.strip()}

    try:
        out = asyncio.run(talk(tab, search if what == "search" else read))
    except (RuntimeError, OSError, asyncio.TimeoutError, websockets.WebSocketException) as e:
        out = {"ok": False, "why": str(e)[:300] or "The browser did not answer in time"}
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
