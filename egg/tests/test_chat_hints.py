"""Every chat command on the stream page must do what the page says, and only show while chat is read."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from audience import COMMANDS, Audience, parse_irc
from public_view import public_view

WEB = Path(__file__).resolve().parents[1] / "web"


class ChatHints(unittest.TestCase):
    def test_every_advertised_command_exists_and_does_what_it_says(self):
        js = "import {hints} from './chathints.js';process.stdout.write(JSON.stringify(hints.map(([a,b,c])=>[a,String(b),c])))"
        rows = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], cwd=WEB))
        self.assertGreater(len(rows), 5)
        for i, (line, words, kind) in enumerate(rows):
            with self.subTest(line=line):
                self.assertEqual(COMMANDS.get(line[1:].split()[0]), kind)
                self.assertTrue(words)
                out = []
                self.assertEqual(Audience(lambda k, d: out.append((k, d))).handle(f"viewer{i}", line), kind)
                self.assertEqual([(k, d["kind"]) for k, d in out], [("request", kind)])

    def test_the_world_hears_once_when_chat_connects_and_drops(self):
        out = []
        chat = Audience(lambda k, d: out.append((k, d)))
        chat.disconnect()
        self.assertEqual(out, [])
        for _ in range(2):
            chat.line(":justinfan1.tmi.twitch.tv 366 justinfan1 #egg :End of /NAMES list")
        self.assertEqual(out, [("chatLive", True)])
        chat.disconnect()
        self.assertEqual(out, [("chatLive", True), ("chatLive", False)])

    def test_irc_tags_decode_once_and_old_sessions_cannot_reopen_chat(self):
        raw = r"@display-name=Mia\sR;copy=keeps\\s;escaped=\:\r\n;x=\q;tail=\ :nick PRIVMSG #egg :!draw a cat"
        self.assertEqual(parse_irc(raw)["tags"], {
            "display-name": "Mia R", "copy": r"keeps\s", "escaped": ";\r\n", "x": "q", "tail": ""})
        out = []
        chat = Audience(lambda k, d: out.append((k, d)))
        old = chat.session
        chat.disconnect()
        notice = ":server 366 guest #egg :End of /NAMES list"
        chat.line(notice, old)
        chat.line(raw, old)
        self.assertEqual(chat.status()["state"], "off")
        self.assertEqual(out, [])
        chat.line(notice, chat.session)
        self.assertEqual(out, [("chatLive", True)])

    def test_viewers_only_learn_yes_or_no(self):
        for value, seen in ((True, {"chatLive": True}), (False, {"chatLive": False}), ("my_channel", {}), (1, {})):
            body = json.dumps({"snap": {"show": {"chatLive": value, "channel": "my_channel"}}})
            self.assertEqual(json.loads(public_view("A", body))["snap"]["show"], seen)


if __name__ == "__main__":
    unittest.main()
