"""Audience input. Reads chat, never posts, and needs no account, key or password.

Twitch allows anonymous read-only chat connections. Other platforms can post messages to
the local /push address. Everything passes the filter before it reaches the residents."""
import re
import threading
import time

from safety import allowed, tidy
from stagechat import safe_wish, steers

COMMANDS = {
    "draw": "draw", "paint": "draw", "sketch": "draw", "build": "build", "make": "build", "play": "music", "music": "music", "song": "music",
    "piano": "music", "dance": "dance", "plant": "garden", "garden": "garden", "weather": "weather", "lights": "lights", "light": "lights",
    "hoops": "hoops", "shoot": "hoops", "game": "game", "highfive": "highfive", "snack": "snack", "nap": "nap", "stars": "stargaze",
    "ask": "ask", "say": "ask", "cheer": "emote", "clap": "emote", "laugh": "emote", "bow": "emote"}
NEEDS_IDEA = {"draw", "build", "ask"}
QUICK = {"emote", "lights", "weather", "highfive", "snack"}
TAG_ESCAPES = {"s": " ", ":": ";", "\\": "\\", "r": "\r", "n": "\n"}
TAG_ESCAPE = re.compile(r"\\(.|$)")


def parse_irc(line):
    """Split one IRC line into tags, sender, command, target and text."""
    tags, prefix = {}, ""
    if line.startswith("@"):
        head, _, line = line[1:].partition(" ")
        for pair in head.split(";"):
            key, _, value = pair.partition("=")
            tags[key] = TAG_ESCAPE.sub(lambda m: TAG_ESCAPES.get(m[1], m[1]), value)
    if line.startswith(":"):
        prefix, _, line = line[1:].partition(" ")
    body, _, text = line.partition(" :")
    parts = body.split()
    return {"tags": tags, "nick": prefix.split("!")[0], "command": parts[0] if parts else "",
            "target": parts[1] if len(parts) > 1 else "", "text": text}


class Audience:
    def __init__(self, deliver, clock=time.monotonic):
        self.deliver, self.clock = deliver, clock
        self.last, self.counts = {}, {"messages": 0, "requests": 0, "blocked": 0}
        self.people = {}
        self.channel, self.state = "", "off"
        self.told = False
        self.lock = threading.RLock()
        self.session = 0
        self.socket = None
        self.stage = None

    def status(self):
        now = self.clock()
        with self.lock:
            self.people = {k: v for k, v in self.people.items() if now - v < 600}
            return {"channel": self.channel, "state": self.state, "active": len(self.people), **self.counts}

    def _tell(self):
        """Pass on, once per change, whether viewers can be heard. Call it outside the lock."""
        with self.lock:
            live = self.state == "live"
            if live == self.told:
                return
            self.told = live
        self.deliver("chatLive", live)

    # One message from any platform.
    def handle(self, user, text, bits=0, supporter=False, platform="twitch", viewer_id=None, message_id=None):
        original = user, text
        user, text = tidy(user, 26), tidy(text, 220)
        if not user or not text:
            return None
        now = self.clock()
        with self.lock:
            self.counts["messages"] += 1
            self.people[platform + user.lower()] = now
        if self.stage is not None:
            result = self.stage.handle(*original, platform, viewer_id, message_id)
            if result is not None:
                return result
        if not allowed(user):
            user = "a viewer"
        if re.fullmatch(r"!?(?:vote\s*)?[123]", text.lower()):
            self.deliver("vote", {"user": platform + ":" + user, "choice": int(text[-1])})
            return "vote"
        weight = (10 + min(80, bits / 25) if bits else 0) + (3 if supporter else 0)
        if bits:
            self.deliver("thanks", {"user": user, "what": f"{bits} bits"})
            text = re.sub(r"\b[A-Za-z]+\d+\b", "", text).strip()  # Cheermotes such as Cheer100
        match = re.match(r"!(\w+)\s*(.*)", text)
        kind = COMMANDS.get(match[1].lower()) if match else None
        if match and match[1].lower() in ("game", "cheer") and re.fullmatch(r"[\w-]{1,30}", match[2]) and allowed(match[2]):
            self.deliver("request", {"kind": "arena", "user": platform + ":" + user, "idea": text})
            return "arena"
        if not kind:
            return None
        idea = tidy(match[2], 110)
        who = None
        named = re.match(r"@?(leo|nia)\b[,:]?\s*", idea, re.I)
        if named:
            who, idea = named[1].capitalize(), idea[named.end():]
        if not allowed(idea) or steers(idea):
            with self.lock:
                self.counts["blocked"] += 1
            return "blocked"
        if kind in NEEDS_IDEA and len(idea) < 2:
            return None
        if kind == "emote":
            idea = match[1].lower()
        # A calm queue: one creative request a minute for each person, faster for quick ones.
        gap = 20 if kind in QUICK else 60
        with self.lock:
            if not bits and now - self.last.get(user, -1e9) < gap * (.5 if supporter else 1):
                return "cooldown"
            self.last[user] = now
            if len(self.last) > 4000:
                self.last = dict(sorted(self.last.items(), key=lambda t: -t[1])[:2000])
            self.counts["requests"] += 1
        self.deliver("request", {"kind": kind, "idea": idea, "user": user, "who": who, "weight": weight})
        return kind

    def thank(self, user, what):
        """A gift, follow or subscription that a local bridge reports."""
        user, what = tidy(user, 26), tidy(what, 60)
        if not user:
            return None
        # The detail is shown on the stream, so it passes the stricter filter too.
        self.deliver("thanks", {"user": user if allowed(user) else "a viewer", "what": what if allowed(what) and safe_wish(what) else ""})
        return "thanks"

    def overhear(self, rows, platform="other"):
        """A few plain chat lines for the residents to read. Nobody asked for them to be passed on, so the stricter filter applies."""
        kept, now = [], self.clock()
        for row in rows[:3]:
            user, text = tidy(row.get("user"), 26), tidy(row.get("text"), 120)
            if not user or not text:
                continue
            safe = safe_wish(text)
            with self.lock:
                self.counts["messages"] += 1
                self.people[platform + user.lower()] = now
                self.counts["blocked"] += not safe
            if safe:
                kept.append({"user": user if allowed(user) else "a viewer", "text": text})
        if kept:
            self.deliver("overheard", {"rows": kept})
        return len(kept)

    def line(self, raw, session=None):
        """Handle one raw IRC line. Returns a reply for the server when needed."""
        msg = parse_irc(raw)
        tags, command = msg["tags"], msg["command"]
        with self.lock:
            if session is not None and session != self.session:
                return None
            if command == "366":
                self.state = "live"
        if command == "PING":
            return "PONG :" + (msg["text"] or "tmi.twitch.tv")
        if command == "RECONNECT":
            raise ConnectionError("Server asked for a reconnect")
        if command == "366":
            self._tell()
        name = tags.get("display-name") or msg["nick"]
        if command == "PRIVMSG":
            bits = int(tags["bits"]) if tags.get("bits", "").isdigit() else 0
            self.handle(name, msg["text"], bits, tags.get("subscriber") == "1" or tags.get("vip") == "1",
                        viewer_id=tags.get("user-id"), message_id=tags.get("id"))
        elif command == "USERNOTICE" and tags.get("msg-id") in ("sub", "resub", "subgift", "submysterygift", "giftpaidupgrade"):
            user = tidy(name, 26)
            what = {"resub": "subscribed again", "subgift": "gifted a sub", "submysterygift": "gifted subs"}.get(tags["msg-id"], "subscribed")
            self.deliver("thanks", {"user": user if allowed(user) else "a viewer", "what": what})
        return None

    def connect(self, channel, url="wss://irc-ws.chat.twitch.tv:443"):
        channel = str(channel or "").strip().lower().removeprefix("https://").removeprefix("www.").removeprefix("twitch.tv/").strip("#/ ")
        if not re.fullmatch(r"[a-z0-9_]{2,25}", channel):
            raise ValueError("Enter a Twitch channel name.")
        self.disconnect()
        with self.lock:
            self.channel, self.state = channel, "connecting"
            self.session += 1
            threading.Thread(target=self._run, args=(self.session, channel, url), daemon=True).start()

    def disconnect(self):
        with self.lock:
            self.session += 1
            self.state, self.channel = "off", ""
            sock, self.socket = self.socket, None
        self._tell()
        if sock:
            try:
                sock.close()
            except Exception:
                pass

    def _run(self, session, channel, url):
        from websockets.sync.client import connect
        pause = 2
        while session == self.session:
            try:
                with connect(url, open_timeout=10, close_timeout=2, max_size=200_000) as sock:
                    with self.lock:
                        if session != self.session:
                            return
                        self.socket = sock
                    sock.send("CAP REQ :twitch.tv/tags twitch.tv/commands")
                    sock.send("NICK justinfan%d" % (10000 + int(time.time()) % 80000))
                    sock.send("JOIN #" + channel)
                    for packet in sock:
                        if session != self.session:
                            return
                        pause = 2
                        for raw in str(packet).split("\r\n"):
                            if raw:
                                reply = self.line(raw, session)
                                if reply:
                                    sock.send(reply)
            except Exception:
                pass
            with self.lock:
                if session != self.session:
                    return
                self.state, self.socket = "reconnecting", None
            self._tell()
            time.sleep(pause)
            pause = min(60, pause * 2)
