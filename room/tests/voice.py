"""Check the local speech draft flow from a user-supplied audio file. Never sends a chat."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--use-angle=d3d11','--ignore-gpu-blocklist'])
    p=b.new_page()
    p.goto('http://127.0.0.1:18742/')
    p.wait_for_function("document.querySelector('#state').innerText!='Connecting'")
    p.locator('#voiceFile').set_input_files(Path(sys.argv[1]))
    p.wait_for_function("document.querySelector('#message').value.length>0",timeout=45000)
    result=p.locator('#message').input_value()
    print(result,flush=True)
    assert all(t.casefold() in result.casefold() for t in sys.argv[2:])
    b.close()
