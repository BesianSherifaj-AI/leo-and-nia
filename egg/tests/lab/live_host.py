"""Use anonymous Python pipes on Windows where libuv's named pipes are restricted."""
from pathlib import Path
import subprocess
import sys


def main():
    root = Path(__file__).resolve().parents[3]
    py = [sys.executable, "-B", "-u", "-X", "utf8"]
    pipes = dict(stdin=subprocess.PIPE, stdout=subprocess.PIPE, cwd=root)
    variant = ["--require-finished"] if "--require-finished" in sys.argv[2:] else []
    node = subprocess.Popen([sys.argv[1], "--max-old-space-size=640", "egg/tests/live_all.mjs",
                             "--hosted", *sys.argv[2:]], **pipes)
    batch = None
    try:
        for msg in node.stdout:
            if msg == b"open\n" and batch is None:
                batch = subprocess.Popen([*py, "../tools/slot.py", "model", "--",
                                          *py, "egg/tests/lab/live_bridge.py", *variant], **pipes)
            elif msg == b"close\n" and batch:
                batch.stdin.close()
                node.stdin.write(str(batch.wait()).encode()+b"\n")
                node.stdin.flush()
                batch = None
                continue
            elif msg.startswith(b"{") and batch:
                batch.stdin.write(msg)
                batch.stdin.flush()
            else:
                sys.stdout.buffer.write(msg)
                sys.stdout.flush()
                continue
            response = batch.stdout.readline()
            if not response:
                raise RuntimeError("Model batch closed early. No automatic retry.")
            node.stdin.write(response)
            node.stdin.flush()
        return node.wait()
    finally:
        node.stdin.close()
        if batch:
            batch.stdin.close()
            batch.wait()


if __name__ == "__main__":
    sys.exit(main())
