"""Offline speech from bracket cues to the viewer's WAV and JSON requests."""
import http.client
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import sys
import threading
from types import SimpleNamespace
import unittest

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
import express
import server
from voice_test import Replay


class SpeechIntegration(unittest.TestCase):
    def test_worker_and_viewer_share_one_clip(self):
        replay = Replay()
        line = express.read("[faster, quieter, higher] Hi 🎈 & [pause 0.3s] you?")
        prefix = '<pitch absmiddle="0"><rate speed="3"><volume level="45"><pitch middle="4">'
        before = prefix + 'Hi 🎈 &amp; <silence msec="300"/>'
        char = len(before.encode("utf-16-le")) // 2
        pcm = bytes(44100)
        replay.jobs.append((pcm, [
            ["word", 1, "4410", len(prefix), 2], ["viseme", 1, "4410", 90, 0, 0, 12],
            ["word", 1, "26460", char, 3], ["end", 1, "44100"]]))
        with ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as room:
            room.origin = f"http://127.0.0.1:{room.server_port}"
            room.voice = replay.worker
            room.runtime = SimpleNamespace(worker_key="worker", url="")
            room.host_key, room.stream_key = "host", "viewer"
            thread = threading.Thread(target=room.serve_forever, args=(.02,), daemon=True)
            thread.start()
            conn = http.client.HTTPConnection("127.0.0.1", room.server_port, timeout=3)
            try:
                payload = dict(id="test-1", who="Leo", text=str(line), tone=line.tone)
                conn.request("POST", "/api/speak", json.dumps(payload),
                             {"Origin": room.origin, "X-Room-Key": "worker"})
                reply = json.loads(conn.getresponse().read())
                self.assertTrue(reply["ok"])
                self.assertEqual(replay.calls[0][-1], before + "you?</pitch></volume></rate></pitch>")
                self.assertEqual(reply["timeline"], {"seconds": 1, "shapes": [[.1, 12]],
                                                    "words": [[.1, 0, 2], [.6, 8, 3]]})
                for ext in ("json", "wav"):
                    conn.request("GET", f"/voice/test-1.{ext}?k=viewer")
                    res = conn.getresponse()
                    self.assertEqual(res.status, 200)
                    data = res.read()
                    if ext == "json":
                        self.assertEqual(json.loads(data), reply["timeline"])
                    else:
                        self.assertEqual(res.getheader("Content-Type"), "audio/wav")
                        self.assertEqual(data[44:], pcm)
                    conn.request("GET", f"/voice/test-1.{ext}")
                    res = conn.getresponse()
                    self.assertEqual(res.status, 403)
                    res.read()
            finally:
                conn.close()
                room.shutdown()
                thread.join()

    def test_reused_caption_id_waits_for_new_speech(self):
        replay = Replay()
        worker = replay.worker
        replay.jobs.append((b"12", [["end", 1, "2"]]))
        worker.say("key", "Leo", "First")
        self.assertEqual(worker.clip("key", 1)[44:], b"12")
        replay.gate.clear()
        replay.jobs.append((b"3456", [["word", 1, "0", 21, 4], ["end", 1, "4"]]))
        worker.say("key", "Nia", "Next")
        try:
            self.assertIsNone(worker.clip("key", 0))
            self.assertIsNone(worker.timeline("key", 0))
        finally:
            replay.gate.set()
        self.assertEqual(worker.timeline("key", 1)["words"], [[0, 0, 4]])
        self.assertEqual(worker.clip("key", 0)[44:], b"3456")

    def test_in_flight_result_cannot_overwrite_a_replacement(self):
        replay = Replay()
        replay.gate.clear()
        preparing, release = threading.Event(), threading.Event()

        def second_stream():
            preparing.set()
            release.wait(2)
            yield ["end", 2, "4"]

        replay.jobs.append((b"12", [["word", 1, "0", 21, 2], ["end", 1, "2"]]))
        replay.jobs.append((b"3456", second_stream()))
        replay.worker.say("key", "Leo", "Hi")
        replay.worker.say("key", "Nia", "Bye")
        replay.gate.set()
        try:
            self.assertTrue(preparing.wait(1))
            self.assertIsNone(replay.worker.timeline("key", 0))
            self.assertIsNone(replay.worker.clip("key", 0))
        finally:
            release.set()
        self.assertEqual(replay.worker.clip("key", 1)[44:], b"3456")


if __name__ == "__main__":
    unittest.main()
