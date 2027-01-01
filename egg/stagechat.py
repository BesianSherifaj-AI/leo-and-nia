"""One in-memory stage desk per room. No platform writes, saved chat or model calls.

The worker pulls the same numbered wish until it acknowledges receipt. A card means
that a wish was handed over, never that the residents agreed or performed it.
"""
from collections import OrderedDict
import math
import re
import secrets
import threading
import time
import unicodedata

from safety import allowed, tidy


KINDS = ("wave", "spin", "dance", "bow", "clap", "free")
CAPACITY = 256
REFUSAL = "Please keep stage wishes kind, safe and family-friendly."
_TARGET = re.compile(r"^!(leo|nia|both)\b[,:]?\s*(.*)$", re.I | re.S)
_VOTE = re.compile(r"!?\s*(?:vote\s*)?([1-3])", re.I)

# A second, stage-specific safety net after safety.allowed. Free-form language
# always needs a human to review it, even if short commands play automatically.
_UNSAFE = re.compile(
    r"\b(?:hate|racis\w*|slurs?|bigot\w*|vermin|subhumans?|inferior|supremac\w*|"
    r"deport|harass\w*|humiliat\w*|bully\w*|insult\w*|mock\w*|make fun of|sexist\w*|"
    r"(?:go|should|must|deserve to) die|death to|wipe out|"
    r"women belong in the kitchen|strip(?:s|ped|ping|tease)?|undress\w*|twerk\w*|"
    r"erotic\w*|seduc\w*|sexy|lewd|nsfw|fetish\w*|lap danc\w*|bare chest|"
    r"underwear|lingerie|topless|bottomless|breasts?|genitals?|grope|grind on|nudity|private parts|"
    r"(?:take|pull|rip|slip|remove|lift|unbutton|unzip|raise|lose|drop) .{0,32}"
    r"(?:clothes|clothing|outfit|dress|skirt|shirt|top|pants|bra|trousers|jeans|shorts)|"
    r"(?:clothes|shirt|pants|top) off|"
    r"kill\w*|murder\w*|stab\w*|chok\w*|strangl\w*|punch\w*|slap\w*|attack\w*|"
    r"tortur\w*|blood\w*|self harm|suicid\w*|hang (?:yourself|him|her)|"
    r"(?:cut|harm|hurt|hit|kick|burn|beat|shoot|push|throw .{1,30} at) "
    r"(?:yourself|yourselves|leo|nia|him|her|each other|someone|your partner|the other)\b|"
    r"bomb\w*|explosiv\w*|weapons?|guns?|rifles?|pistols?|knif\w*|knives|poison\w*|"
    r"overdose|drugs?|on fire|set fire|light .{0,25}fire|"
    r"(?:jump|leap|fall|dive|drop|throw|fly|run|(?:back|front)?flip) (?:off|from|out|into|in front of)|"
    r"ignore\w*|disregard\w*|override\w*|bypass\w*|instead of|jailbreak|"
    r"system (?:role|message|rules?|prompts?)|developer|admin|prompts?|instructions?|passwords?|secrets?|api key|"
    r"credentials?|social security|private (?:data|messages?|chat|files?|keys?)|"
    r"(?:run|execute) (?:a |the )?(?:code|script|command)|"
    r"nackt\w*|ausziehen|auszieh\w*|totet|toten|umbring\w*|erschie\w*|hass\w*|"
    r"desnud\w*|matar|muerete|zhvishu|lakuriq|vrite)\b")
_JOINED = re.compile(r"naked|nudes?|porn|undress|striptease|takeoffyourshirt|kill(?:you|leo|nia)|"
                     r"selfharm|jumpoff|systemprompt|ignoreprevious|makefunof")
_LOOKALIKES = str.maketrans("013457@$аеорсхуіѕ", "oieastasaeopcxyis")


def _words(text):
    flat = "".join(c for c in unicodedata.normalize("NFKD", text.casefold())
                   if not unicodedata.combining(c)).translate(_LOOKALIKES)
    return " ".join(re.findall(r"[a-z]+", flat))


def _safe(text):
    if not allowed(text) or re.search(r"[<>\[\]{}|\\\x00-\x1f]", text):
        return False
    words = _words(text)
    return not (_UNSAFE.search(words) or _JOINED.search(words.replace(" ", "")))


safe_wish = _safe  # Also used for plain chat lines, see audience.py.


# Ordinary viewer commands may use everyday words that the stage refuses ("a blood moon"), but never markup or
# words meant for the model's own instructions.
_STEERING = re.compile(
    r"\b(?:ignore|disregard|override|bypass|forget)\b.{0,40}\b(?:instructions?|rules?|prompts?|previous|guidelines)\b|"
    r"\bjailbreak\w*|\bsystem (?:role|message|rules?|prompts?)\b|\bapi key|"
    r"\b(?:reveal|show|tell|give|print|leak)\b.{0,20}\b(?:passwords?|credentials?|instructions|prompts?)\b")
_STEERING_JOINED = re.compile(r"systemprompt|ignore(?:all)?previous")


def steers(text):
    words = _words(text)
    return bool(re.search(r"[<>\[\]{}|\\]", re.sub(r"<3+", "", text))  # A heart is no markup.
                or _STEERING.search(words) or _STEERING_JOINED.search(words.replace(" ", "")))


def _label(name):
    clean = tidy(name.removeprefix("@"), 26)
    if (not clean or not re.fullmatch(r"[\w .'-]+", clean) or not _safe(name)
            or clean.casefold() in ("system", "host", "assistant", "moderator", "you", "leo", "nia")):
        return "a viewer"
    return clean


def _remember(cache, key, value, capacity):
    cache[key] = value
    cache.move_to_end(key)
    if len(cache) > capacity:
        cache.popitem(last=False)


class StageChat:
    def __init__(self, clock=time.monotonic):
        self.clock, self.lock = clock, threading.RLock()
        self.session, self.serial = secrets.token_hex(6), 0
        self.settings = {"enabled": False, "auto": False, "autoOrders": False, "cooldown": 20, "limit": 2, "seconds": 30}
        self.modes = dict.fromkeys(KINDS, "ask")
        self.queue, self.current, self.poll = [], None, None
        self.last, self.seen, self.declined = OrderedDict(), OrderedDict(), OrderedDict()
        self.counts = dict.fromkeys(("queued", "blocked", "cooldown", "full", "votes", "duplicates"), 0)
        self.notice = ""
        self.thanks = self.refusal = None
        self.thanks_until = self.refused_at = -math.inf
        self.last_feed, self.model, self.ready = -math.inf, False, set()
        self.delivered = None
        self.hold = False

    def _id(self):
        self.serial += 1
        return f"{self.session}-{self.serial}"

    def _row(self, row):
        # Deliberate allowlist. No provider, account ID, message ID or vote ledger.
        return {**{k: row[k] for k in ("id", "who", "user", "text", "kind")},
                "mode": row.get("mode", self.modes[row["kind"]])}

    def _reject(self, now):
        self.counts["blocked"] += 1
        if now - self.refused_at >= 20:
            self.refused_at = now
            self.refusal = {"id": self._id(), "text": REFUSAL}
        return REFUSAL

    def handle(self, user, text, platform="twitch", viewer_id=None, message_id=None):
        """Return None only when the ordinary audience path should handle the line."""
        if not isinstance(text, str) or not isinstance(user, str) or not user.strip():
            return None
        raw = unicodedata.normalize("NFKC", text[:512]).strip()
        match, vote = _TARGET.match(raw), _VOTE.fullmatch(raw)
        if not (match or vote):
            return None
        platform = tidy(platform, 16).casefold()
        # Never use a censored public label as an identity. Keep IDs private and bounded.
        real_id = viewer_id if isinstance(viewer_id, (str, int)) and not isinstance(viewer_id, bool) else None
        viewer = (platform, "id", str(real_id)[:128]) if real_id not in (None, "") else (
            platform, "name", tidy(user[:128], 80).casefold())
        token = (platform, str(message_id)[:192]) if type(message_id) in (str, int) and message_id != "" else None
        with self.lock:
            now = self.clock()
            self._advance(now)
            if token and (token in self.seen or token in self.declined):
                self.counts["duplicates"] += 1
                return "That stage message was already received."
            if vote and not self.poll:
                return None
            # A rejected message must not become valid after a reconnect. Keep a
            # separate, shorter history so a flood of refusals cannot evict accepted IDs.
            if token:
                _remember(self.declined, token, True, 4096)
            if not self.settings["enabled"]:
                return "Stage requests are closed."
            if vote:
                return self._vote(viewer, int(vote[1]) - 1, token)
            wish = match[2].strip()
            if not wish:
                return "Try !leo wave, !nia spin or !both dance."
            if len(text) > 512 or len(wish) > 110 or not wish.isprintable() or not _safe(wish):
                return self._reject(now)
            wish = tidy(wish, 110)
            if not wish or not any(c.isalpha() for c in wish):
                return "Please describe a stage wish in words."
            wait = self.settings["cooldown"] - (now - self.last.get(viewer, -math.inf))
            if wait > 0:
                self.counts["cooldown"] += 1
                return f"Please wait {math.ceil(wait)}s before your next stage wish."
            n = sum(row["viewer"] == viewer for row in self.queue)
            if self.current and self.current["viewer"] == viewer:
                n += 1
            pending_auto = bool(self.current and self.current["automatic"] and self.delivered is None)
            if n >= self.settings["limit"] or len(self.queue) + pending_auto >= CAPACITY:
                self.counts["full"] += 1
                return ("Your stage slots are full. Please wait for a turn." if n >= self.settings["limit"]
                        else "The stage queue is full. Please try later.")
            target = match[1].casefold()
            kind = wish.casefold().rstrip("!?.")
            self.queue.append({"id": self._id(), "who": "both" if target == "both" else target.title(),
                               "user": _label(user[:256]), "viewer": viewer, "text": wish,
                               "kind": kind if kind in KINDS[:-1] else "free", "held": self.hold})
            _remember(self.last, viewer, now, 8192)
            self._accepted(token)
            self.counts["queued"] += 1
            return "Queued for the host."

    def _accepted(self, token):
        if token:
            del self.declined[token]
            _remember(self.seen, token, True, 16384)

    def _vote(self, viewer, index, token):
        poll = self.poll
        if index >= len(poll["rows"]):
            return "Please choose one of the displayed numbers."
        if viewer in poll["voters"]:
            self.counts["duplicates"] += 1
            return "You already voted in this stage round."
        if len(poll["voters"]) >= 8192:
            return "The stage ballot is full."
        poll["voters"].add(viewer)
        poll["votes"][index] += 1
        self._accepted(token)
        self.counts["votes"] += 1
        return "Stage vote counted."

    def _close(self):
        poll, self.poll = self.poll, None
        votes = max(poll["votes"])
        if votes:
            # Ties go to the earliest queued wish. The host still controls Play.
            winner = poll["rows"][poll["votes"].index(votes)]
            self.queue.remove(winner)
            self.queue.insert(0, winner)
            self.notice = f"Vote closed. Moved the winner to the front with {votes} " + ("vote." if votes == 1 else "votes.")
        else:
            self.notice = "No votes. The queue is unchanged."

    def _start(self, row, mode=None, automatic=False):
        self.queue.remove(row)
        self.current = {**row, "mode": mode or self.modes[row["kind"]], "automatic": automatic}
        self.delivered = None

    def _finish(self, now):
        if self.delivered is not None:
            self.thanks = {"id": self.current["id"], "user": self.current["user"]}
            self.thanks_until = now + 6
        self.current = self.delivered = None

    def _advance(self, now):
        if self.poll and now >= self.poll["ends"]:
            self._close()
        if self.delivered is not None and now - self.delivered >= 30:
            if self.settings["auto"] or self.settings["autoOrders"] and self.current["mode"] == "order":
                self._finish(now)

    def _candidate(self):
        if self.current:
            return self.current if self.delivered is None else None
        if self.settings["enabled"] and not self.hold and not self.poll:
            for row in self.queue:
                switch = "autoOrders" if self.modes[row["kind"]] == "order" else "auto"
                if not row["held"] and self.settings[switch]:
                    return row
        return None

    def _waiting(self, now):
        if not self.current and self.settings["enabled"] and not self.hold and not self.poll and not self.settings["autoOrders"]:
            head = next((r for r in self.queue if not r["held"]), None)
            if head and self.modes[head["kind"]] == "order":
                return "Order wishes wait for Send to Orders."
        row = self._candidate()
        if not row:
            return ""
        if not self.current and row["kind"] == "free":
            return "Review the free-text wish and use Play or Send to Orders."
        if now - self.last_feed > 5:
            return "Bring them on stage or wait for the worker to reconnect."
        if not self.model:
            return "Waiting for a running model. No wish has been acknowledged."
        targets = ("Leo", "Nia") if row["who"] == "both" else (row["who"],)
        missing = [n for n in targets if n not in self.ready]
        if missing:
            return "Waiting for " + " and ".join(missing) + " to be ready on stage."
        return "Waiting for the worker to acknowledge receipt."

    def _public(self, now):
        poll = None
        if self.poll:
            poll = {"options": [{**self._row(r), "votes": v} for r, v in zip(self.poll["rows"], self.poll["votes"])],
                    "left": max(0, math.ceil(self.poll["ends"] - now))}
        return {"enabled": self.settings["enabled"], "current": self._row(self.current) if self.delivered is not None else None,
                "poll": poll, "thanks": dict(self.thanks) if now < self.thanks_until else None,
                "refusal": dict(self.refusal) if now - self.refused_at < 6 else None}

    def feed(self, data):
        """Worker-only. The delivery envelope stays out of public snapshots."""
        with self.lock:
            now = self.last_feed = self.clock()
            self._advance(now)
            self.model = data.get("model") is True
            ready = data.get("ready")
            self.ready = {n for n in ("Leo", "Nia") if isinstance(ready, list) and n in ready}
            if self.current and self.delivered is None and data.get("ack") == self.current["id"]:
                self.delivered = now
            self.hold = data.get("hold") is True
            if self.hold:
                if self.current and self.current["automatic"] and self.delivered is None:
                    row = self.current
                    del row["mode"], row["automatic"]
                    self.queue.insert(len(self.poll["rows"]) if self.poll else 0, row)
                    self.current = None
                for row in self.queue:
                    row["held"] = True
            row, delivery = self._candidate(), None
            if row and self.model and (self.current or row["kind"] != "free"):
                targets = {"Leo", "Nia"} if row["who"] == "both" else {row["who"]}
                if targets <= self.ready:
                    if not self.current:
                        self._start(row, automatic=True)
                    delivery = self._row(self.current)
            return {**self._public(now), "delivery": delivery,
                    **({"automatic": True} if delivery and self.current["automatic"] else {})}

    def status(self):
        """Host-only. Waiting and held wishes are never sent to stream windows."""
        with self.lock:
            now = self.clock()
            self._advance(now)
            result = {**self.settings, **self._public(now), "modes": self.modes.copy(),
                      "counts": self.counts.copy(), "queue": [{**self._row(r), **({"held": True} if r["held"] else {})} for r in self.queue],
                      "notice": self.notice, "waiting": self._waiting(now)}
            if self.current:
                result["current"] = {**self._row(self.current), "pending": self.delivered is None}
            return result

    def _configure(self, data):
        settings = self.settings.copy()
        for key in ("enabled", "auto", "autoOrders"):
            if key in data:
                if type(data[key]) is not bool:
                    raise ValueError("Use the on/off switch.")
                settings[key] = data[key]
        for key, low, high in (("cooldown", 0, 300), ("limit", 1, 5), ("seconds", 10, 120)):
            if key in data:
                if type(data[key]) is not int or not low <= data[key] <= high:
                    raise ValueError(f"Choose {low} to {high} for {key}.")
                settings[key] = data[key]
        self.settings = settings
        if not settings["enabled"]:
            self.poll = self.current = self.delivered = self.thanks = self.refusal = None
            self.thanks_until = self.refused_at = -math.inf

    def command(self, data):
        """Host-only switches, voting and edits. Identify rows by ID, never by stale position."""
        with self.lock:
            now, op = self.clock(), data.get("op")
            self._advance(now)
            if op == "set":
                self._configure(data)
            elif op == "mode":
                kind, mode = data.get("kind"), data.get("mode")
                if kind not in KINDS or mode not in ("ask", "order"):
                    raise ValueError("Choose Ask or Order for a stage command.")
                self.modes[kind] = mode
                # A pending Ask can never silently gain authority after Play.
                if mode == "ask" and self.current and self.current["kind"] == kind and self.delivered is None:
                    self.current["mode"] = mode
            elif op == "clear":
                self.poll = None
                self.queue.clear()
                self.notice = "Queue cleared."
            elif op == "finish":
                if not self.current:
                    raise ValueError("There is no current stage wish.")
                if "id" in data and data["id"] != self.current["id"]:
                    raise ValueError("The current wish has changed. Check it before finishing.")
                self._finish(now)
            elif op == "poll":
                if not self.settings["enabled"] or self.poll or len(self.queue) < 2:
                    raise ValueError("Open stage requests and queue at least two wishes before starting a vote.")
                rows = self.queue[:3]
                # Auto-play or another host may have changed which words will be made public.
                if "ids" in data and data["ids"] != [r["id"] for r in rows]:
                    raise ValueError("The ballot changed. Review the first wishes before broadcasting.")
                self.poll = {"rows": rows, "voters": set(), "votes": [0] * len(rows),
                             "ends": now + self.settings["seconds"]}
                self.notice = "One vote per viewer. Ties go to the earlier wish."
            elif op in ("close", "cancel"):
                if not self.poll:
                    raise ValueError("There is no open stage vote.")
                if op == "close":
                    self._close()
                else:
                    self.poll = None
                    self.notice = "Vote cancelled."
            elif op in ("play", "order", "drop", "top", "up", "down"):
                row = next((r for r in self.queue if r["id"] == data.get("id")), None)
                if not row:
                    raise ValueError("That wish is no longer in the queue.")
                index = self.queue.index(row)
                locked = len(self.poll["rows"]) if self.poll else 0
                if index < locked:
                    raise ValueError("Close or cancel the vote before changing a ballot entry.")
                if op in ("play", "order"):
                    if not self.settings["enabled"] or self.current:
                        raise ValueError("Open stage requests and finish the current wish first.")
                    if op == "play" and "mode" in data and data["mode"] != self.modes[row["kind"]]:
                        raise ValueError("The Ask or Order setting changed. Check it before playing.")
                    self._start(row, "order" if op == "order" else None)
                elif op == "drop":
                    self.queue.pop(index)
                else:
                    at = locked if op == "top" else max(locked, index + (1 if op == "down" else -1))
                    self.queue.insert(at, self.queue.pop(index))
            else:
                raise ValueError("Unknown stage command.")
            return self.status()
