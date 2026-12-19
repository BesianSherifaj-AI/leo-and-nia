"""Record two paired requests through the ordinary chat UI in a paused cloud room."""
import json,sys,time,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from cloud_browser import browser_args

def run(port,folder):
    folder.mkdir(exist_ok=True,parents=True)
    video=folder/'chat.mp4'
    if video.exists():raise FileExistsError(video)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=browser_args())
        size={'width':1280,'height':720}
        context=browser.new_context(viewport=size,record_video_dir=str(folder.parent/'raw'),record_video_size=size)
        page=context.new_page()
        page.set_default_timeout(8000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        page.goto(f'http://127.0.0.1:{port}/')
        live=page.locator('#live')
        page.locator('#live[aria-label*="Resume"]').wait_for()
        page.locator('#overview').click()
        for _ in range(8):page.locator('#in').click()
        page.wait_for_timeout(450)
        log=page.locator('#log .message')
        live.click()
        page.locator('#live[aria-label*="Pause"]').wait_for()
        start=time.monotonic()
        results=[]
        try:
            for group in [[('Leo','salute','Completed salute'),('Nia','wave','Completed wave')],
                          [('Nia','jump','Landed after rising'),('Leo','point','Completed point')]]:
                prior=log.count()
                for name,task,_ in group:
                    page.locator('#'+name).click()
                    page.locator('#message').fill(f'{name}, please {task}.')
                    page.locator('#send').click()
                end=time.monotonic()+15
                while True:
                    rows=log.all_text_contents()[prior:]
                    ok=all(any(row.startswith(name) and phrase in row for row in rows)
                           for name,_,phrase in group)
                    if ok or time.monotonic()>end:break
                    page.wait_for_timeout(150)
                results.append(dict(success=ok,rows=rows,elapsed=round(time.monotonic()-start,2)))
                page.wait_for_timeout(700)
        finally:
            live.click()
            page.locator('#live[aria-label*="Resume"]').wait_for()
            page.wait_for_timeout(700)
            context.close()
            src=page.video.path()
            browser.close()
        print(results,errors)
        (folder/'chat.json').write_text(json.dumps(dict(rounds=results,errors=errors),indent=2))
        subprocess.run(['ffmpeg','-loglevel','error','-i',str(src),'-an','-c:v','libx264','-pix_fmt','yuv420p',
                        '-preset','fast','-crf','18','-movflags','+faststart',str(video)],check=True)
        assert not errors and all(group['success'] for group in results)
if __name__=='__main__':run(int(sys.argv[1]),Path(sys.argv[2]))
