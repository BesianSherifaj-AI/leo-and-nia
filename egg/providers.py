"""Process-local model selection. Only the numbered worker can infer."""
from contextlib import contextmanager
from dataclasses import asdict, dataclass
import http.client
import json
import re
import secrets
import socket
import threading
import time
import unicodedata

import inference as inf
import repair

HOST = "127.0.0.1"
VAST = 21239
MANUAL = "Manual controls. Select a loaded model in Mind."
UNAVAILABLE = {"local": "No verified loaded LM Studio instance. Check the local server.",
               "vast": "No approved, live Vast session with the expected vision model."}


# Self-contained checks for the pinned Vast profile and both final-answer formats.
CHAT = "/v1/chat/completions"
MODEL = "Qwen4-35B-A3B-Uncensored"
QUANT = "AD-Q4_K_M"
NATIVE_ALIAS = "qwen4-35b-a3b-uncensored-ad"
LOGICAL_CONTEXT = 144000
PADDED_CONTEXT = 144128
LABEL = "Cloud · " + MODEL + " " + QUANT
LIMIT = 4_000_000


class Offline(RuntimeError):
    pass


class Rejected(RuntimeError):
    pass


class LocalDecisionError(RuntimeError):
    """A verified prediction ended without a usable decision. Never retry."""


def strict_json(data):
    """No duplicate keys or non-finite numbers, including escaped duplicate spellings."""
    def unique(pairs):
        row = dict(pairs)
        if len(row) != len(pairs):
            raise ValueError("Duplicate JSON field.")
        return row

    value = json.loads(data, object_pairs_hook=unique)
    # Catch infinities (including 1e999) and unpaired surrogates after decoding.
    json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
    return value


@dataclass(frozen=True)
class Instance:
    key: str
    ident: str
    slots: int
    context: int
    size: float
    native_context: int = LOGICAL_CONTEXT


def compact(text):
    return re.sub("[^a-z0-9]", "", str(text).lower())


def identify(data):
    live = [(m, i) for m in data["models"] if m.get("type", "llm") == "llm"
            for i in m["loaded_instances"]]
    if len(live) != 1:
        raise Offline("Expected exactly one loaded LLM instance.")
    m, i = live[0]
    key, ident = m["key"], i["id"]
    if not all(isinstance(s, str) and 0 < len(s) <= 200 and s.isprintable() for s in (key, ident)):
        raise Offline("Invalid model key or instance ID.")
    if key != NATIVE_ALIAS or ident != key:
        raise Offline("Manual catalog mismatch.")
    names = [compact(key), compact(m.get("display_name", ""))]
    if not any(compact(MODEL) in n for n in names):
        raise Offline("Missing the requested Qwen4 model name.")
    quant = m.get("quantization") or ""
    quant = compact(quant.get("name", "") if isinstance(quant, dict) else quant)
    if quant not in ("q4km", "adq4km"):
        raise Offline("Different quantization reported.")
    if (m.get("capabilities") or {}).get("vision") is not True:
        raise Offline("Vision capability missing.")
    cfg = i["config"]
    slots, ctx = cfg["parallel"], cfg["context_length"]
    if type(slots) is not int or type(ctx) is not int or slots != 4 or ctx not in (LOGICAL_CONTEXT, PADDED_CONTEXT):
        raise Offline("Require 4 sessions and 144000 context (only native 144128 padding accepted).")
    # These attributes are not universally exported by native LM Studio.
    for field, expected in (("cpu_experts", .5), ("offload", 1), ("threads", 12),
                            ("moe_cache_mib", 2048)):
        if field in cfg and (type(cfg[field]) not in (int, float) or cfg[field] != expected):
            raise Offline("Remote profile mismatch: " + field)
    for obj in (m, i, cfg):
        for field in ("projector", "mmproj"):
            if field in obj and str(obj[field]).replace(chr(92), "/").split("/")[-1] != "mmproj-Qwen4-35B-A3B-F16.gguf":
                raise Offline("Unexpected vision projector.")
    # Keep native allocation in equality checks, never in the Egg budget.
    return Instance(key, ident, slots, LOGICAL_CONTEXT,
                    round((m.get("size_bytes") or 0) / 2**30, 1), native_context=ctx)


def read_json(response):
    raw = response.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise Offline("Oversized LM Studio reply.")
    if response.length:
        raise Offline("Incomplete cloud reply.")
    return strict_json(raw)


def check_flags(row):
    """Some providers mark a refusal on the event, choice, or message itself."""
    flags = row.get("content_filter_results") or {}
    if (row.get("refusal") or row.get("filtered") or row.get("tool_calls") or row.get("function_call")
            or not isinstance(flags, dict)
            or any(isinstance(v, dict) and v.get("filtered") for v in flags.values())):
        raise Rejected("Cloud answer withheld.")


def primary(event):
    check_flags(event)
    choices = event.get("choices", [])
    if not isinstance(choices, list):
        raise Rejected("Invalid cloud choices.")
    selected = None
    for index, row in enumerate(choices):
        if not isinstance(row, dict) or type(row.get("index", index)) is not int:
            raise Rejected("Invalid cloud choice.")
        if row.get("index", index) != 0:
            continue
        if selected is not None:
            raise Rejected("Ambiguous cloud answer.")
        check_flags(row)
        selected = row
    return selected


def reasoning_tag(text):
    text = "".join(ch for ch in unicodedata.normalize("NFKC", text) if ch.isprintable())
    return re.search(r"<\s*/?\s*(?:think(?:ing)?|analysis|reasoning)\b|<\|(?:channel|analysis)\|>"
                     r"|\[\s*/?\s*(?:analysis|reasoning|think)\b", text, re.I)


def checked_choice(result, *, local_decision=False):
    """Return a new envelope with only final answer text. Never forward reasoning."""
    choice = primary(result)
    message = choice and choice.get("message")
    if (result.get("error") or not choice or choice.get("finish_reason") != "stop"
            or not isinstance(message, dict) or message.get("role", "assistant") != "assistant"
            or not isinstance(message.get("content"), str) or not message["content"].strip()):
        raise Rejected("No usable cloud answer.")
    check_flags(message)
    usage = result.get("usage") or {}
    counts = ("completion_tokens", "prompt_tokens")
    if not isinstance(usage, dict) or any(
            type(usage.get(k, 0)) is not int or not 0 <= usage.get(k, 0) <= PADDED_CONTEXT for k in counts):
        raise Rejected("Invalid cloud usage.")
    if reasoning_tag(message["content"]):
        if local_decision:
            raise LocalDecisionError("invalid")
        raise Rejected("No usable cloud answer.")
    return dict(choices=[dict(message=dict(content=message["content"]), finish_reason="stop")],
                usage={k: usage[k] for k in counts if k in usage})


def checked_decision(message, schema=None, *, cut=False):
    """Reject ambiguous, incomplete or malformed JSON before Egg's permissive repair."""
    try:
        raw = strict_json(message["content"])
        if (cut or not isinstance(raw, dict) or reasoning_tag(json.dumps(raw, ensure_ascii=False))
                or schema is not None and not repair._fits(raw, schema)):
            raise ValueError
    except (KeyError, TypeError, ValueError, RecursionError, OverflowError):
        raise Rejected("Expected one complete cloud decision.") from None
    return repair.read(raw, schema) if schema is not None else raw


def require(ok):
    if not ok:
        raise ValueError("Provider verification failed.")


@dataclass(frozen=True)
class Model:
    provider: str
    key: str
    ident: str
    label: str
    slots: int
    context: int
    vision: bool
    profile: object

    def public(self, ticket):
        return dict(id=ticket, label=self.label, slots=self.slots,
                    context=self.context // self.slots, vision=self.vision)


def local_models():
    # Only specific SDK handles are safe if JIT loading is enabled. Never
    # address a local prediction to a model key or a REST endpoint.
    import loaded_session
    rows = loaded_session.list_loaded(timeout=6)
    require(len(rows) <= 128 and len({m.ident.casefold() for m in rows}) == len(rows)
            and len({m.instanceReference for m in rows}) == len(rows))
    return [Model("local", m.key, m.ident, m.label, m.slots, m.context, m.vision, m)
            for m in rows if type(m.slots) is int and m.slots > 0
            and type(m.context) is int and m.context // m.slots >= 2048
            and type(m.vision) is bool and isinstance(m.instanceReference, str) and m.instanceReference.strip()]


def short_choice(schema):
    """Offer only complete, native choices within the supervisor's decoder budget."""
    if len(json.dumps(inf._wire(schema))) <= 4096:
        return schema
    options = []
    for key in ("wait", "social", "iris", "say", "focus"):
        for branch in schema.get("anyOf", []):
            fields = branch.get("properties", {})
            if key in fields and set(branch.get("required", [])) <= {key}:
                option = dict(type="object", properties={key: fields[key]},
                              required=[key], additionalProperties=False)
                if len(json.dumps(dict(type="object", anyOf=[*options, option]))) <= 4096:
                    options.append(option)
                break
    require(options)
    return dict(type="object", anyOf=options)


class Supervision:
    """In-process handoff only. The controller owns the lease, budget and SSH process."""
    def __init__(self, session, authorize, revoked):
        self.session, self.authorize, self.revoked = session, authorize, revoked
        self.window, self.tunnel = session.window, session.c.TUNNEL
        self.adapter, self.verify = session.c, session.verify
        self.approved = session.authorized

    def check(self):
        s = self.session
        require(not self.revoked.is_set() and s.window is self.window
                and not self.window.done.is_set() and not s.failed.is_set()
                and s.authorized is self.approved and self.approved() is True
                and self.authorize() is True and s.c is self.adapter
                and s.c.HOST == HOST and s.c.PORT == VAST
                and s.verify is self.verify is s.c.verify_tunnel and self.tunnel is not None
                and s.c.TUNNEL is self.tunnel and self.tunnel.poll() is None)
        self.window.require(2)


def interrupt(sock):
    if sock is not None:
        try:
            sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


class Superseded(RuntimeError):
    """A room observation expired before dispatch. Never retry as a decoder error."""


class Turn(inf.WorkerTurn):
    def __init__(self):
        super().__init__()
        self.io = threading.Lock()
        self.stopped = threading.Event()
        self.sock = None
        self.eye_stamp = None

    def take_eye_stamp(self, context):
        if "_eyeCapturedAt" not in context:
            return
        stamp = context.pop("_eyeCapturedAt")
        if type(stamp) is not int or stamp <= 0:
            raise Superseded
        start = time.monotonic()
        age = int(time.time() * 1000) - stamp
        if not 0 <= age < 2000:
            raise Superseded
        self.eye_stamp = stamp
        self.eye_deadline = start + (2000 - age) / 1000

    def eye_expired(self):
        return self.eye_stamp is not None and (
            time.monotonic() >= self.eye_deadline or
            not 0 <= int(time.time() * 1000) - self.eye_stamp < 2000)

    def check_eye(self):
        if self.eye_expired():
            raise Superseded

    def queue_timeout(self, timeout):
        if self.eye_stamp is None:
            return timeout
        self.check_eye()
        return min(timeout, self.eye_deadline - time.monotonic())

    def watch(self, sock):
        with self.io:
            require(not self.cancelled)
            self.sock = sock

    def cancel(self):
        self.stopped.set()
        super().cancel()
        with self.io:
            interrupt(self.sock)
            self.sock = None


class Borrowed(inf._Studio):
    """No load, pin, prefill, speculative drafts, retries or unload."""
    def __init__(self, router, room, model):
        super().__init__(model.key, model.ident, model.label, model.slots,
                         model.context, model.vision, False)
        self.router, self.room, self.choice = router, room, model

    def alive(self):
        return not self.detached and inf._server is self

    def request(self, path, payload, timeout, draft=None):
        turn = inf._turn.get()
        require(path == CHAT and turn and turn.server is self
                and turn in self.router.turns and not turn.cancelled)
        # Build a new envelope from Egg's validated messages and decoder only.
        body = dict(model=self.ident, messages=payload["messages"], stream=False,
                    temperature=payload["temperature"], max_tokens=payload["max_tokens"])
        if "response_format" in payload:
            body["response_format"] = payload["response_format"]
        if self.choice.provider == "vast":
            body["reasoning_effort"] = "none"
        raw = json.dumps(body, allow_nan=False).encode()
        require(len(raw) <= 24_000_000)
        try:
            return self.router.send(self, turn, body, raw, timeout)
        except (Superseded, LocalDecisionError):
            raise
        except Exception:
            with inf._control:
                if self.alive() and not turn.cancelled:
                    self.router.disconnect(self.room, "Model unavailable or response rejected. Manual controls.")
            raise RuntimeError("Model request stopped.") from None


class Router:
    turn_class = Turn

    def __init__(self, supervision=None):
        self.vast = Supervision(*supervision) if supervision is not None else None
        self.closed = False
        self.generation = 0
        self.attempt = None
        self.detail = MANUAL
        self.offers, self.refreshes, self.turns = {}, {}, set()
        self.choose_pause = {}

    def prepare(self, messages, schema, tokens):
        turn = inf._turn.get()
        require(turn and turn.server and not turn.cancelled)
        rule = schema
        if turn.server.choice.provider == "vast":
            tokens = min(192, tokens)
            if turn.kind == "choose":
                rule = short_choice(schema)
            # Correct Egg's local-only identity before the exact-byte transfer check.
            head = messages[0]
            if head["role"] == "system" and isinstance(head["content"], str):
                text = head["content"].replace("with a language model on your host's PC.",
                                               "with a supervised language model on Vast.", 1)
                messages = [{**head, "content": text}, *messages[1:]]
        elif turn.kind == "choose":
            tokens = 512
        return messages, rule, tokens

    def status(self, guard=None, *, refresh=False):
        with inf._control:
            state = inf.status(loaded_only=True)
            server = inf._server
            provider = server.choice.provider if server else "manual"
            return dict(state, provider=provider, isolated=True, generation=self.generation,
                        detail=self.detail, remoteOnly=provider != "local", current=None,
                        context=state["room"],
                        fastThinking=False, device="LM Studio" if provider == "local" else "Remote" if server else "")

    def route(self, provider):
        require(not self.closed)
        if provider == "vast":
            require(self.vast is not None)
            self.vast.check()
            return HOST, VAST
        require(provider == "local")
        return None

    @contextmanager
    def inspect(self, provider, turn=None, timeout=6):
        address = self.route(provider)
        if provider == "local":
            require(turn is None)
            yield local_models(), None
            return
        conn = http.client.HTTPConnection(*address, timeout=min(6, timeout))
        conn.auto_open = False
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(conn.timeout)
            if turn:
                turn.watch(sock)
            try:
                sock.connect(address)
                require(sock.getpeername() == address)
                self.vast.session.checked(sock)  # verified PID and registered with lease
                self.route(provider)
                conn.sock = sock
                conn.request("GET", "/api/v1/models")
                res = conn.getresponse()
                require(res.status == 200)
                m = identify(read_json(res))
                rows = [Model(provider, m.key, m.ident, LABEL, m.slots, m.context, True, m)]
                require(not res.will_close and conn.sock is sock)
                self.route(provider)
                yield rows, conn
            finally:
                conn.close()

    def list_models(self, room, data):
        if not isinstance(data, dict) or set(data) != {"provider"} or data["provider"] not in ("local", "vast"):
            raise ValueError("Choose a provider.")
        provider = data["provider"]
        with inf._control:
            self.offers.pop(provider, None)
            serial = self.refreshes[provider] = object()
        try:
            with self.inspect(provider) as (rows, _):
                choices = {secrets.token_urlsafe(18): row for row in rows}
        except Exception:
            choices = {}
        with inf._control:
            if self.closed or self.refreshes.get(provider) is not serial:
                raise ValueError("Refresh Mind again.")
            self.offers[provider] = time.monotonic() + 60, choices
            return dict(provider=provider, models=[m.public(k) for k, m in choices.items()],
                        detail="Already loaded. Select to connect." if choices else UNAVAILABLE[provider])

    def select(self, room, data):
        if data == {"provider": "manual"}:
            self.disconnect(room)
            return room.status()
        if (not isinstance(data, dict) or set(data) != {"provider", "id"}
                or data["provider"] not in ("local", "vast") or not isinstance(data["id"], str)):
            raise ValueError("Choose a loaded model from Mind.")
        provider = data["provider"]
        with inf._control:
            expires, rows = self.offers.get(provider, (0, {}))
            choice = rows.get(data["id"])
            if self.closed or not choice or time.monotonic() >= expires:
                raise ValueError("Selection expired. Refresh Mind.")
            # Keep the current selection until validation succeeds. A disconnect
            # or newer choice wins even when this check finishes last.
            attempt = self.attempt = object()
            self.offers.pop(provider)
        try:
            with self.inspect(provider) as (rows, _):
                require(choice in rows)
        except Exception:
            raise ValueError("Loaded model changed or unavailable. Refresh Mind.") from None
        with inf._control:
            require(self.attempt is attempt and room.runtime.provider_live())
            self.route(provider)
            self.disconnect(None)
            server = inf._server = Borrowed(self, room, choice)
            self.detail = "Selected. Checked before every request."
            room.notify_model()
            if provider == "vast":
                threading.Thread(target=self.monitor, args=(server,), daemon=True).start()
        return room.status()

    def monitor(self, server):
        while server.alive():
            try:
                self.route("vast")
            except Exception:
                with inf._control:
                    if server.alive():
                        self.disconnect(server.room, "Vast supervision ended. Manual controls.")
                return
            time.sleep(.2)

    def disconnect(self, room, detail=MANUAL):
        with inf._control:
            if self.closed:
                return
            self.attempt = None
            self.generation += 1
            self.offers.clear()
            self.refreshes.clear()
            self.choose_pause.clear()
            for turn in self.turns:
                turn.cancel()
            inf.stop()
            self.detail = detail
            if room is not None:
                room.notify_model()

    def detached(self, room):
        """A new worker or a host returning after the last host left starts manual."""
        with inf._control:
            if inf._server is not None or self.attempt or self.offers or self.refreshes:
                self.disconnect(room if inf._server else None)

    def close(self):
        with inf._control:
            self.disconnect(None)
            self.closed = True

    def send(self, server, turn, body, raw, timeout):
        provider = server.choice.provider
        deadline = time.monotonic() + timeout
        inf._require_current()
        self.route(provider)
        # The last host may leave while a question waits for a slot.
        require(server.room.runtime.provider_live())
        if provider == "local":
            import loaded_session
            turn.check_eye()
            data = loaded_session.generate(server.choice.profile, body, timeout, turn.stopped)
        else:
            lease = self.vast.session
            turn.check_eye()
            with lease.tracked(turn):
                require(lease.approve_payload(body) is True and json.dumps(body, allow_nan=False).encode() == raw)
                inf._require_current()
                with self.inspect(provider, turn, timeout) as (rows, conn):
                    require(server.choice in rows)
                    self.vast.verify(conn.sock)
                    inf._require_current()
                    lease.reserve()
                    self.route(provider)
                    inf._require_current()
                    # Unwind the supervisor normally. An exception inside tracked()
                    # revokes the entire lease, even when only one frame expired.
                    expired = turn.eye_expired()
                    if not expired:
                        remaining = deadline - time.monotonic()
                        require(remaining > 0 and server.alive())
                        conn.sock.settimeout(remaining)
                        require(server.room.runtime.provider_live())
                        inf._require_current()
                        expired = turn.eye_expired()
                    if not expired:
                        conn.request("POST", CHAT, raw, {"Content-Type": "application/json"})
                        res = conn.getresponse()
                        require(res.status == 200)
                        data = read_json(res)
            if expired:
                raise Superseded
        local_decision = provider == "local" and "response_format" in body
        if "turnError" in data:
            require(local_decision and set(data) == {"turnError", "instance"}
                    and data["instance"] == asdict(server.choice.profile)
                    and data["instance"]["vision"] is server.choice.vision
                    and type(data["instance"]["context"]) is int
                    and data["turnError"] in ("limit", "invalid"))
        else:
            require(data["model"] == server.ident and len(data["choices"]) == 1)
            answer = checked_choice(data, local_decision=local_decision)
        self.route(provider)
        inf._require_current()
        require(time.monotonic() < deadline)
        if "turnError" in data:
            raise LocalDecisionError(data["turnError"])
        return answer

    def think(self, conn, body, decide):
        """Bind queued work and delivery to the same session and selected object."""
        turn = inf._turn.get()
        packet = json.loads(body)
        if not isinstance(packet, list) or len(packet) != 4 or not turn:
            return
        number, kind, context, generation = packet
        with inf._control:
            if (type(number) is not int or number <= 0 or not isinstance(context, dict)
                    or type(generation) is not int or generation != self.generation or not turn.server
                    or turn.cancelled or turn.server is not inf._server or self.closed
                    or turn.server.router is not self):
                return
            turn.number, turn.generation, turn.name = number, generation, context.get("name")
            turn.kind = kind
            # Bound autonomous attempts even when the room clock runs fast.
            # A conversation or the other resident can still proceed immediately.
            local_choose = (kind == "choose" and turn.server.choice.provider == "local"
                            and isinstance(turn.name, str))
            paused = local_choose and time.monotonic() < self.choose_pause.get(turn.name, 0)
            self.turns.add(turn)
        try:
            expired = rejected = False
            try:
                turn.take_eye_stamp(context)
                if paused:
                    raise LocalDecisionError("paused")
                result = ["thought", number, decide(str(kind), context), None]
            except Exception as exc:
                expired = isinstance(exc, Superseded)
                rejected = isinstance(exc, (LocalDecisionError, Rejected))
                reason = "No decision was applied."
                if rejected and turn.server.choice.provider == "local":
                    reason = "Incomplete model decision." if exc.args == ("limit",) else "Invalid model decision."
                    if paused:
                        reason = "Autonomous decision paused."
                result = ["thought", number, None, reason]
            with inf._control:
                if not turn.cancelled and turn.server is inf._server and generation == self.generation:
                    if expired:
                        # Retire the worker promise even though inference was cancelled.
                        turn.cancel()
                    else:
                        self.route(turn.server.choice.provider)
                        if local_choose and rejected and not paused:
                            self.choose_pause[turn.name] = time.monotonic() + 5
                    conn.send(json.dumps(result, allow_nan=False))
        finally:
            with inf._control:
                self.turns.discard(turn)
