"""Run under the browser slot. The project photo service hosts the real Web Audio module.
Give paths to JSON arrays of notes or {notes, levels}. Each WAV stays beside its score.
"""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import json
import secrets
import subprocess
import sys
import threading


def render(paths):
    root = Path(__file__).resolve().parents[2]
    shot = root.parent / "tools" / "shot.py"
    scores = [Path(p).resolve() for p in paths]
    work = root / "work" / "music"
    if any(not p.is_relative_to(work) or p.suffix != ".json" for p in scores):
        raise ValueError("Use JSON scores in work/music.")
    token = secrets.token_hex(16)
    queued = {}
    done = set()

    class Receiver(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, data=b""):
            self.send_response(200)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path != "/" + token:
                return self.send_error(404)
            self.reply(json.dumps([json.loads(p.read_text(encoding="utf-8-sig"))
                                   for p in queued.values()]).encode())

        def do_POST(self):
            if self.path not in queued or self.path in done:
                return self.send_error(404)
            size = int(self.headers["Content-Length"])
            if not 44 < size < 107000000:
                return self.send_error(400)
            data = self.rfile.read(size)
            if data[:4] != b"RIFF" or data[8:12] != b"WAVE" or len(data) != size:
                return self.send_error(400)
            path = queued[self.path].with_suffix(".wav")
            path.write_bytes(data)
            done.add(self.path)
            print(path.name, size)
            self.reply()

    with HTTPServer(("127.0.0.1", 0), Receiver) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for offset in range(0, len(scores), 4):
                done.clear()
                queued = {f"/{token}/{i}": p for i, p in enumerate(scores[offset:offset + 4])}
                out = scores[offset].with_suffix(".wave.jpg").relative_to(root)
                subprocess.run([sys.executable, str(shot), ".", out.as_posix(),
                                "--page", "tests/audio-browser.html", "--size", "1280x720",
                                "--js", "window.metrics", f"port={server.server_port}&receipt={token}"],
                               cwd=root, check=True)
                if len(done) != len(queued):
                    raise RuntimeError("The browser did not return every WAV.")
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    render(sys.argv[1:])
