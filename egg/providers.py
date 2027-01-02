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
from collections import deque

import inference as inf
import repair

HOST = "127.0.0.1"
VAST = 21239
MANUAL = "Manual controls. Select a loaded model in Mind."
SELECTED = "Selected. Checked before every request."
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
AGAIN = (.5, 2, 5, 10, 20, 30, 30, 30)
AWAY = 180


def answer_time(tokens):
    return min(300, 45 + tokens / 7)


class Offline(RuntimeError):
    pass


class Rejected(RuntimeError):
    pass


class DecisionError(RuntimeError):
    """A verified response contained no applicable decision."""


class LocalDecisionError(DecisionError):
    """A verified prediction ended without a usable decision. Never retry."""


class ModelChanged(RuntimeError):
    """The selected instance is gone or is not the one the host chose."""


FAILURES = {
    "limit": ("Incomplete model decision.", "The answer reached its length limit and was cut off. Nothing of it was used.",
              "reached its length limit and was cut off"),
    "empty": ("Empty model decision.", "The model gave an empty answer.", "was empty"),
    "invalid": ("Invalid model decision.", "The model's answer could not be used.", "could not be used"),
    "timeout": ("The model took too long.", "The model took too long.", "took too long"),
    "silent": ("The model took too long. It stopped sending.", "The model stopped sending before the answer was complete. Nothing of it was used.", "was not completed, because the model sent nothing more"),
    "crash": ("Model request stopped. The model program stopped during this turn.", "The model program stopped during this turn.",
              "was lost, because the model program stopped"),
}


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


def checked_choice(result, *, local_decision=False, remote_decision=False, allow_thinking=False):
    """Return a new envelope with only final answer text. Never forward reasoning."""
    choice = primary(result)
    message = choice and choice.get("message")
    if (result.get("error") or not choice or not isinstance(message, dict)
            or message.get("role", "assistant") != "assistant"):
        raise Rejected("No usable cloud answer.")
    check_flags(message)
    usage = result.get("usage") or {}
    counts = ("completion_tokens", "prompt_tokens")
    if not isinstance(usage, dict) or any(
            type(usage.get(k, 0)) is not int or not 0 <= usage.get(k, 0) <= PADDED_CONTEXT for k in counts):
        raise Rejected("Invalid cloud usage.")
    content = message.get("content")
    failure = LocalDecisionError if local_decision else DecisionError
    recoverable = local_decision or remote_decision
    if recoverable and choice.get("finish_reason") == "length":
        raise failure("limit")
    if choice.get("finish_reason") != "stop":
        raise Rejected("No usable cloud answer.")
    if recoverable and (content is None or isinstance(content, str) and not content.strip()):
        raise failure("empty")
    if not isinstance(content, str) or not content.strip():
        raise Rejected("No usable cloud answer.")
    if allow_thinking:
        content = re.sub(r"<think>[\s\S]*?(?:</think>|\Z)", "", content, flags=re.I).strip()
    if not content or reasoning_tag(content):
        if local_decision:
            raise LocalDecisionError("invalid")
        raise Rejected("No usable cloud answer.")
    return dict(choices=[dict(message=dict(content=content), finish_reason="stop")],
                usage={k: usage[k] for k in counts if k in usage})


def checked_decision(message, schema=None, *, cut=False, choice_decoder=None):
    """Reject ambiguous, incomplete or malformed JSON before Egg's permissive repair."""
    try:
        raw = strict_json(message["content"])
        if cut or not isinstance(raw, dict) or reasoning_tag(json.dumps(raw, ensure_ascii=False)):
            raise ValueError
        if choice_decoder is not None:
            if "activity" in raw:
                # Unpack only the exact advertised shape. Never overwrite a
                # sibling or discard an unrecognised field.
                branch = next((b for b in choice_decoder["anyOf"] if "activity" in b["required"]), None)
                if not branch or not isinstance(raw["activity"], dict) or not raw.keys() <= branch["properties"].keys():
                    raise ValueError
                activity = raw.pop("activity")
                if not repair._fits(activity, branch["properties"]["activity"]) or activity.keys() & raw.keys():
                    raise ValueError
                if "targetIndex" in activity:
                    # One-based position in this activity's own displayed list.
                    matches = [r["properties"]["target"]["enum"] for r in schema["anyOf"]
                               if "do" in r["required"] and "target" in r["properties"]
                               and activity["do"] in r["properties"]["do"]["enum"]]
                    index = activity.pop("targetIndex")
                    if len(matches) != 1 or not 1 <= index <= len(matches[0]):
                        raise ValueError
                    activity["target"] = matches[0][index - 1]
                raw.update(activity)
            if (not raw or ("wait" in raw and not raw["wait"].strip())
                    or "do" in raw and ("wish" in raw or "accept" in raw)
                    or "wish" in raw and (not raw["wish"] or "screen" in raw)):
                raise ValueError
        if schema is not None and not repair._fits(raw, schema):
            raise ValueError
    except (KeyError, TypeError, ValueError, RecursionError, OverflowError):
        raise Rejected("Expected one complete cloud decision.") from None
    if schema is None:
        return raw
    result = repair.read(raw, schema)
    if choice_decoder is not None and (result.problem or result.cut or result != raw):
        raise Rejected("Expected one complete cloud decision.")
    return result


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


def required_first(schema):
    """Order Vast decoder keys without dropping any optional controls or changing validation."""
    def ordered(branch):
        fields = branch.get("properties", {})
        required = branch.get("required", ())
        if not required:
            return branch
        # Put activity parameters next to their selector, ahead of optional prose.
        params = [k for k in ("target", "screen") if "do" in required and k in fields]
        return {**branch, "properties": {k: fields[k] for k in (*required, *params, *fields)}}

    if "anyOf" in schema:
        return {**schema, "anyOf": [ordered(b) for b in schema["anyOf"]]}
    return ordered(schema)


def short_choice(schema):
    """Keep each native activity and its dependent fields in one alternative."""
    def obj(required, props):
        return dict(type="object", properties=props, required=required, additionalProperties=False)

    options = []
    for branch in schema.get("anyOf", []):
        required = branch["required"]
        fields = branch["properties"]
        props = {k: fields[k] for k in (*required, *fields)}
        if "do" in required:
            props.pop("wish", None)
            props.pop("accept", None)
        elif "wish" in required:
            props.pop("do", None)
            props.pop("screen", None)
            props["wish"] = dict(props["wish"], enum=[v for v in props["wish"]["enum"] if v])
        options.append(obj(required, props))
    require(options)
    wire = dict(type="object", anyOf=options)

    def fits():
        return len(json.dumps(wire)) <= 4096

    # The full original schema remains authoritative for every nested control.
    for key in ("together", "think", "focus", "timed"):
        if fits():
            return wire
        for row in options:
            props = row["properties"]
            if key in props:
                props[key] = {"type": props[key].get("type", "object")}
    if fits():
        return wire

    # Factor common optional fields once, outside a closed activity union.
    actions = [row for row in options if "do" in row["required"]]
    if actions:
        common = {k: v for k, v in actions[0]["properties"].items()
                  if k not in ("do", "target", "screen", "minutes")
                  and all(r["properties"].get(k) == v for r in actions)}
        for row in actions:
            for k in common:
                del row["properties"][k]
        outer = obj(["activity"], {"activity": {"anyOf": actions}, **common})
        wire["anyOf"] = [outer] + [r for r in options if "do" not in r["required"]]
    if not fits():
        # Keep string lengths in the authoritative schema when wishes
        # would otherwise crowd out exact target enums.
        for row in wire["anyOf"]:
            for k, rule in row["properties"].items():
                if "maxLength" in rule:
                    row["properties"][k] = {"type": "string"}
    # A large world can have hundreds of targets. Bind a bounded
    # position to its own activity instead of allowing arbitrary text.
    for row in sorted(actions, key=lambda r: len(json.dumps(r["properties"].get("target"))), reverse=True):
        if fits():
            return wire
        if "target" in row["properties"]:
            props = row["properties"]
            index = dict(type="integer", minimum=1, maximum=len(props["target"]["enum"]))
            if len(json.dumps(index)) + 5 < len(json.dumps(props["target"])):
                del props["target"]
                props["targetIndex"] = index
    if not fits():
        raise DecisionError("invalid")
    return wire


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
        self.catalog = False
        self.checking = False
        self.stopped = threading.Event()
        self.sock = None
        self.eye_stamp = None
        self.eye_answered = self.correcting = False
        self.choice_sent = False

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
        context["_timedEye"] = True  # A requested camera view can replace even a drawing sheet.
        self.eye_deadline = start + (2000 - age) / 1000

    @contextmanager
    def text_correction(self, messages):
        # Only a reply from a dispatched visual request permits this. An
        # expired initial frame or a new picture always keeps its deadline.
        self.correcting = self.eye_answered and all(isinstance(m["content"], str) for m in messages)
        try:
            yield
        finally:
            self.correcting = False

    def eye_expired(self):
        return self.eye_stamp is not None and not self.correcting and (
            time.monotonic() >= self.eye_deadline or
            not 0 <= int(time.time() * 1000) - self.eye_stamp < 2000)

    def check_eye(self):
        if self.eye_expired():
            raise Superseded

    def queue_timeout(self, timeout):
        if self.eye_stamp is None or self.correcting:
            return timeout
        self.check_eye()
        return min(timeout, self.eye_deadline - time.monotonic())

    def watch(self, sock, *, catalog=False):
        with self.io:
            if catalog and self.stopped.is_set():
                return False
            require(not self.cancelled)
            self.catalog = catalog
            self.sock = sock
            return True

    @contextmanager
    def controller_check(self):
        # Never hold io across a lease callback. The controller can revoke
        # under its own lock and its reservation callback also requires io.
        with self.io:
            self.checking = True
        try:
            yield
        finally:
            with self.io:
                self.checking = False
            if self.stopped.is_set():
                self.cancel()

    def cancel(self):
        self.stopped.set()
        with self.io:
            # The stop signal is immediate. Finish an in-progress guard
            # before retiring its turn so it cannot look like lost authority.
            if self.checking:
                return
            super().cancel()
            # A cancelled prediction must not tear down an authenticated GET.
            # The supervisor still owns the socket and interrupts it on revoke.
            if not self.catalog:
                interrupt(self.sock)
            self.sock = None


def local_live(room):
    return getattr(room.runtime, "engine_live", room.runtime.provider_live)()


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
            body["reasoning_effort"] = "high" if turn.kind == "deepthink" and payload.get("_allow_thinking") is True else "none"
        elif turn.kind == "deepthink" and payload.get("_allow_thinking") is False:
            # Leave the short step's budget for its visible note or answer.
            body["reasoning_effort"] = "none"
        raw = json.dumps(body, allow_nan=False).encode()
        require(len(raw) <= 24_000_000)
        try:
            return self.router.send(self, turn, body, raw, timeout)
        except (Superseded, DecisionError):
            raise
        except ModelChanged:
            with inf._control:
                if self.alive():
                    self.router.lose(self, "the chosen model was unloaded or changed",
                                     detail="The chosen model was unloaded or changed. Manual controls. Choose a model in Mind.", again=False)
            raise RuntimeError("Model request stopped.") from None
        except Exception:
            with inf._control:
                if (self.alive() and not turn.cancelled and
                        (self.choice.provider == "vast" or not turn.stopped.is_set())):
                    if self.choice.provider == "local":
                        why = ("the engine went away" if not local_live(self.room)
                               else "the model program gave an answer that could not be verified")
                        self.router.lose(self, why, detail="Model unavailable or response rejected. Manual controls.")
                    else:
                        self.router.disconnect(self.room, "Model unavailable or response rejected. Manual controls.")
            raise RuntimeError("Model request stopped.") from None


class Router:
    turn_class = Turn

    def __init__(self, supervision=None, again=True):
        self.vast = Supervision(*supervision) if supervision is not None else None
        self.closed = False
        self.generation = 0
        self.attempt = None
        self.detail = MANUAL
        self.manual_orders = True
        self.failed = {}
        self.offers, self.refreshes, self.turns = {}, {}, set()
        self.choose_pause = {}
        self.again, self.retry = bool(again), None
        self.log, self.returns, self.strikes = deque(maxlen=5), deque(), 0

    def _log(self, text):
        self.log.append({"at": time.strftime("%H:%M:%S"), "text": text})

    def _tell(self):
        if not self.failed:
            self.detail = SELECTED
        else:
            self.detail = " ".join(self.failed.values()) + (" Only this turn failed." if len(self.failed) == 1 else " Only these turns failed.") + " The model stays selected."

    def _bind(self, room, choice):
        self.disconnect(None)
        server = inf._server = Borrowed(self, room, choice)
        self.detail, self.failed, self.strikes = SELECTED, {}, 0
        room.notify_model()
        if choice.provider == "vast":
            threading.Thread(target=self.monitor, args=(server,), daemon=True).start()
        return server

    def prepare(self, messages, schema, tokens):
        turn = inf._turn.get()
        require(turn and turn.server and not turn.cancelled)
        rule = schema
        if turn.server.choice.provider == "vast":
            tokens = min(192, tokens)
            # A semantic rejection must not spend another reservation or
            # reuse the observation in resident's legacy correction pass.
            if turn.choice_sent:
                raise DecisionError("invalid")
            if turn.kind == "choose":
                rule = short_choice(schema)
            if turn.kind in ("act", "hear", "choose"):
                rule = required_first(rule)
            # Correct Egg's local-only identity before the exact-byte transfer check.
            head = messages[0]
            if head["role"] == "system" and isinstance(head["content"], str):
                text = head["content"].replace("with a language model on your host's PC.",
                                               "with a supervised language model on Vast.", 1)
                hint = ""
                if turn.kind == "choose":
                    import mind
                    activity = rule["anyOf"][0]["properties"].get("activity")
                    hint = mind.choice_format(nested=bool(activity))
                    if activity and any("targetIndex" in b["properties"] for b in activity["anyOf"]):
                        hint += " Where offered, targetIndex counts from 1 in that activity’s target list."
                elif turn.kind in ("hear", "act"):
                    hint = (f"\nReturn one short, complete JSON object within {tokens} tokens. "
                             "Omit unused fields. All offered forms remain available. "
                             "Avoid repeating recent speech or promising action. Keep private details private. ")
                    if turn.kind == "hear":
                        fields = schema.get("properties", {})
                        kinds = fields.get("kind", {}).get("enum", [])
                        if kinds == ["cannot"]:
                            hint += "Explain the obstacle briefly in reply."
                        elif any(b.get("required") == ["answer"] for b in schema.get("anyOf", [])):
                            hint += "For a direct question, put your own brief words in answer. "
                        elif "reply" in fields:
                            hint += "For a direct question use kind talk with a brief reply. "
                        if "order" in kinds:
                            hint += "For Order work use kind order with steps and finished."
                        elif "yes" in kinds:
                            hint += "For Ask work you accept use kind yes with steps and finished."
                    else:
                        hint += ("For a body decision include steps and then. Prefer one concrete next step "
                                 "when useful. Use keep going if you need its result. Answer direct questions, "
                                 "report actual results or ask a necessary question briefly.")
                elif turn.kind == "asked":
                    answers = schema.get("properties", {}).get("answer", {}).get("enum")
                    if answers:
                        hint = (f"\nReturn one brief JSON object within {tokens} tokens. "
                                 "For a decision use answer with one exact string from "
                                 + json.dumps(answers) + ". Speech in say is optional. "
                                 "You may instead use another offered form. Omit unused fields.")
                if turn.kind in ("act", "hear", "choose"):
                    hint += (" Put required keys first. Close the object as soon as your choice is complete. "
                             "Skip optional commentary, notes and plans unless needed. Use compact JSON.")
                messages = [{**head, "content": text}, *messages[1:]]
                if hint and messages[-1]["role"] == "user":
                    user = messages[-1]
                    content = user["content"]
                    if isinstance(content, list):
                        content = [*content, {"type": "text", "text": hint}]
                    else:
                        content += hint
                    messages[-1] = {**user, "content": content}
        elif turn.kind == "choose":
            tokens = 512
        return messages, rule, tokens

    def status(self, guard=None, *, refresh=False):
        with inf._control:
            state = inf.status(loaded_only=True)
            server = inf._server
            provider = server.choice.provider if server else "manual"
            job = self.retry
            detail = self.detail
            if job:
                detail = (f"The link to the model was lost: {job['why']}. Waiting for the engine to come back."
                          if job["waiting"] else f"The link to the model was lost: {job['why']}. Taking up the same link again, try {job['number']} of {len(AGAIN)}.")
            return dict(state, provider=provider, isolated=True, generation=self.generation,
                        manualOrders=server is None and self.manual_orders,
                        detail=detail, remoteOnly=provider != "local", current=None,
                        context=state["room"], link={"again": self.again, "trying": bool(job),
                        "try": job["number"] if job else 0, "of": len(AGAIN), "waiting": bool(job and job["waiting"]), "log": list(self.log)},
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
            if turn and not turn.watch(sock, catalog=True):
                yield None, None
                return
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
            self.disconnect(room, manual_orders=True)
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
            if self.retry:
                self._give_up(self.retry, "The host took over. Manual controls. Choose a model in Mind.")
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
            if time.monotonic() >= expires:
                raise ValueError("Selection expired. Refresh Mind.")
            self._bind(room, choice)
            self.returns.clear()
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

    def lose(self, server, why, *, detail=None, again=True, counts=True):
        with inf._control:
            if inf._server is not server:
                return
            text = f"The link to the model was lost: {why}"
            self._log(text)
            print("[link] " + text, flush=True)
            cloud_detail = f"The link to the cloud model was lost: {why}. It is paid for, so only you can take it up again. Manual controls. Choose a model in Mind."
            self.disconnect(None, detail or (text + ". Manual controls. Choose a model in Mind." if server.choice.provider == "local" else cloud_detail))
            if server.choice.provider != "local":
                server.room.notify_model()
                return
            now = time.monotonic()
            while self.returns and now - self.returns[0] >= 600:
                self.returns.popleft()
            job = None
            if again and self.again and (not counts or len(self.returns) < 5):
                job = {"room": server.room, "choice": server.choice, "why": why,
                       "stop": threading.Event(), "number": 1, "waiting": False, "counts": counts}
                self.retry = job
            elif again and self.again:
                self.detail = "The link was lost and taken up again 5 times in 10 minutes. It stays on manual now. Choose a model in Mind."
            server.room.notify_model()
            if job:
                threading.Thread(target=self._take_up, args=(job,), daemon=True).start()

    def _give_up(self, job, detail):
        with inf._control:
            if self.retry is not job:
                return
            self.retry = None
            job["stop"].set()
            self.generation += 1
            self.detail = detail
            self._log(detail)
            print("[link] " + detail, flush=True)
            job["room"].notify_model()

    def set_again(self, room, on):
        if type(on) is not bool:
            raise ValueError("Choose whether the game takes the link up again.")
        with inf._control:
            self.again = on
            if not on and self.retry:
                self._give_up(self.retry, "Taking the link up again was switched off. Manual controls. Choose a model in Mind.")

    def _take_up(self, job):
        for number, pause in enumerate(AGAIN, 1):
            job["number"] = number
            if job["stop"].wait(pause):
                return
            start = time.monotonic()
            while True:
                if self.retry is not job or self.closed:
                    return
                if not local_live(job["room"]):
                    job["waiting"] = True
                    if time.monotonic() - start >= AWAY:
                        self._give_up(job, "No engine came back within 3 minutes. Manual controls. Choose a model in Mind.")
                        return
                    if job["stop"].wait(.25): return
                    continue
                job["waiting"] = False
                try:
                    with self.inspect("local") as (rows, _):
                        pass
                except Exception:
                    break
                if job["choice"] not in rows:
                    self._give_up(job, "The chosen model is no longer loaded, or it was loaded anew. The game does not load or change a model. Choose one in Mind.")
                    return
                with inf._control:
                    if self.retry is not job or self.closed:
                        return
                    if local_live(job["room"]):
                        self.retry = None
                        self._bind(job["room"], job["choice"])
                        self.detail = "The link to the model came back by itself at " + time.strftime("%H:%M") + ". Same model, same address."
                        if job["counts"]:
                            self.returns.append(time.monotonic())
                        text = f"The same link was taken up again (try {number})"
                        self._log(text)
                        print("[link] " + text, flush=True)
                        return
                    job["waiting"] = True
        self._give_up(job, f"The model program did not answer {len(AGAIN)} times. Manual controls. Check LM Studio, then choose a model in Mind.")

    def disconnect(self, room, detail=MANUAL, *, manual_orders=False):
        with inf._control:
            if self.retry:
                self.retry["stop"].set()
                self.retry = None
            if self.closed:
                return
            # A link failure must not reinterpret an in-flight chat as a built-in command.
            # Only a manual start or the host choosing manual mode enables that path.
            if manual_orders or inf._server is not None:
                self.manual_orders = manual_orders
            self.attempt = None
            self.generation += 1
            self.offers.clear()
            self.refreshes.clear()
            self.choose_pause.clear()
            self.strikes = 0
            for turn in self.turns:
                turn.cancel()
            inf.stop()
            self.detail = detail
            self.failed.clear()
            if room is not None:
                room.notify_model()

    def detached(self, room, why=None, *, studio=False):
        """Only an already selected local link may outlive Studio."""
        with inf._control:
            if studio and inf._server is not None and inf._server.choice.provider == "local":
                self.offers.clear()
                self.refreshes.clear()
                self.attempt = None
                return
            if inf._server is not None:
                self.lose(inf._server, why or "the last window closed", counts=False)
            elif self.retry:
                self.offers.clear()
                self.refreshes.clear()
                self.attempt = None
            elif self.attempt or self.offers or self.refreshes:
                self.disconnect(None)

    def close(self):
        with inf._control:
            self.disconnect(None)
            self.closed = True

    def _vast_exchange(self, server, turn, body, raw, timeout, deadline):
        lease = self.vast.session
        # Return normally for stale work. Every real verification or transport
        # failure must still propagate through the supervisor's tracked block.
        with turn.controller_check():
            if turn.stopped.is_set() or turn.eye_expired():
                return Superseded
            inf._require_current()
            require(lease.approve_payload(body) is True and json.dumps(body, allow_nan=False).encode() == raw)
        if turn.stopped.is_set():
            return Superseded
        with self.inspect("vast", turn, timeout) as (rows, conn):
            if conn is None and turn.stopped.is_set():
                return Superseded
            require(server.choice in rows)
            require(self.vast.verify(conn.sock) is True)
            self.route("vast")
            require(time.monotonic() < deadline and server.alive() and server.room.runtime.provider_live())
            with turn.controller_check():
                turn.catalog = False
                if turn.stopped.is_set() or turn.eye_expired():
                    return Superseded
                inf._require_current()
                lease.reserve()
                self.route("vast")
                inf._require_current()
                remaining = deadline - time.monotonic()
                require(remaining > 0 and server.alive())
                conn.sock.settimeout(remaining)
                require(server.room.runtime.provider_live())
                inf._require_current()
                if turn.stopped.is_set() or turn.eye_expired():
                    return Superseded
                turn.choice_sent = turn.kind in ("choose", "asked", "look", "hear", "act")
            if turn.stopped.is_set():
                return Superseded
            conn.request("POST", CHAT, raw, {"Content-Type": "application/json"})
            res = conn.getresponse()
            require(res.status == 200)
            return read_json(res)

    def send(self, server, turn, body, raw, timeout):
        provider = server.choice.provider
        deadline = time.monotonic() + timeout
        inf._require_current()
        self.route(provider)
        # The last host may leave while a question waits for a slot.
        require(local_live(server.room) if provider == "local" else server.room.runtime.provider_live())
        if provider == "local":
            import loaded_session
            turn.check_eye()
            try:
                data = loaded_session.generate(server.choice.profile, body, timeout, turn.stopped)
            except TimeoutError:
                raise LocalDecisionError("timeout") from None
            except loaded_session.HelperFailed:
                raise LocalDecisionError("crash") from None
        else:
            lease = self.vast.session
            turn.check_eye()
            with lease.tracked(turn):
                data = self._vast_exchange(server, turn, body, raw, timeout, deadline)
            if data is Superseded:
                raise Superseded
        if provider == "local" and (data == {"turnError": "changed"} or
                                     data.get("model", server.ident) != server.ident):
            raise ModelChanged("The selected instance is gone or is not the one the host chose.")
        self.route(provider)
        inf._require_current()
        if provider == "vast":
            require(time.monotonic() < deadline)
        local_decision = provider == "local"
        if "turnError" in data:
            require(local_decision and set(data) == {"turnError", "instance"}
                    and data["instance"] == asdict(server.choice.profile)
                    and data["instance"]["vision"] is server.choice.vision
                    and type(data["instance"]["context"]) is int
                    and data["turnError"] in ("limit", "invalid", "empty", "silent"))
            if time.monotonic() >= deadline:
                raise LocalDecisionError("timeout")
        else:
            require(data["model"] == server.ident)
            if provider == "local" and time.monotonic() >= deadline:
                raise LocalDecisionError("timeout")
            require(len(data["choices"]) == 1)
            remote = provider == "vast"
            try:
                answer = checked_choice(data, local_decision=local_decision, remote_decision=remote,
                                        allow_thinking=turn.kind == "deepthink")
            except Rejected:
                # Only final-answer rejection, after transport, lease and
                # identity verification, is recoverable on this connection.
                if remote:
                    raise DecisionError("invalid") from None
                raise
        if "turnError" in data:
            raise LocalDecisionError(data["turnError"])
        if turn.eye_stamp is not None and any(
                part["type"] == "image_url" for m in body["messages"] if isinstance(m["content"], list)
                for part in m["content"]):
            turn.eye_answered = True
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
            autonomous = kind == "choose" and isinstance(turn.name, str)
            paused = autonomous and (
                time.monotonic() < self.choose_pause.get(turn.name, 0)
                or any(t.kind == "choose" and t.name == turn.name for t in self.turns))
            self.turns.add(turn)
        try:
            expired = rejected = False
            failed = None
            other_type = None
            try:
                turn.take_eye_stamp(context)
                if paused:
                    raise DecisionError("paused")
                result = ["thought", number, decide(str(kind), context), None]
            except Exception as exc:
                other_type = type(exc).__name__
                expired = isinstance(exc, Superseded)
                rejected = isinstance(exc, (DecisionError, Rejected)) or turn.choice_sent
                reason = "No decision was applied."
                if expired:
                    reason = "Eye picture expired before inference."
                elif isinstance(exc, (DecisionError, Rejected)):
                    if not paused:
                        failed = exc.args[0] if exc.args and exc.args[0] in FAILURES else "invalid"
                    reason = FAILURES[failed or "invalid"][kind == "deepthink"]
                    if paused:
                        reason = "Autonomous decision paused."
                elif isinstance(exc, TimeoutError):
                    reason = "The model took too long."
                result = ["thought", number, None, reason]
            deliver = False
            with inf._control:
                if not turn.cancelled and turn.server is inf._server and generation == self.generation:
                    deliver = True
                    if expired:
                        # Retire the worker promise even though inference was cancelled.
                        turn.cancel()
                    else:
                        self.route(turn.server.choice.provider)
                        if autonomous and rejected and not paused:
                            self.choose_pause[turn.name] = time.monotonic() + 5
                        if failed:
                            name = turn.name if isinstance(turn.name, str) else "A resident"
                            name += "'s"
                            word = "longer thought" if kind == "deepthink" else "answer"
                            sentence = f"{name} {word} {FAILURES[failed][2]}."
                            self.failed[turn.name if isinstance(turn.name, str) else "A resident"] = sentence
                            self._tell()
                            print(f"[link] {sentence} Only this turn failed ({kind}, question {number}).", flush=True)
                        elif other_type and not paused:
                            print(f"[link] {turn.name if isinstance(turn.name, str) else 'A resident'}'s turn brought no decision ({other_type}; {kind}, question {number}).", flush=True)
                        if turn.server.choice.provider == "local":
                            if failed in ("timeout", "silent", "crash"):
                                self.strikes += 1
                                if self.strikes >= 3:
                                    self.strikes = 0
                                    threading.Thread(target=self._recheck, args=(turn.server,), daemon=True).start()
                            elif failed in ("limit", "empty", "invalid") or result[2] is not None:
                                self.strikes = 0
                        name = turn.name if isinstance(turn.name, str) else "A resident"
                        if result[2] is not None and (name in self.failed or
                                self.detail.startswith("Three answers in a row failed.")):
                            self.failed.pop(name, None)
                            self._tell()
            if deliver and (expired or not turn.cancelled):
                conn.send(json.dumps(result, allow_nan=False))
        finally:
            with inf._control:
                self.turns.discard(turn)

    def _recheck(self, server):
        try:
            with self.inspect("local") as (rows, _):
                error = None
        except Exception:
            rows, error = [], True
        with inf._control:
            if inf._server is not server:
                return
            if error:
                self.lose(server, "the model program does not answer")
            elif server.choice not in rows:
                self.lose(server, "the chosen model is no longer loaded",
                          detail="The chosen model was unloaded or changed. Manual controls. Choose a model in Mind.", again=False)
            else:
                self.detail = "Three answers in a row failed. The chosen model is still loaded, so the link stays. If this goes on, check LM Studio."
                self.failed.clear()
