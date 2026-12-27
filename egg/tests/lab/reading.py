"""Measure 24 live resident prompts against the already loaded local model."""
import argparse
from collections import defaultdict
import ctypes
import http.client
from inspect import signature
import json
from pathlib import Path
from statistics import median
import sys
import time
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(EGG))
# Use the running HTTP endpoint directly, without discovering local model files.
with patch.object(Path, "home", return_value=EGG):
    import inference
import life

MODEL = "qwen4-35b-a3b-uncensored"
HOST, PORT = "127.0.0.1", 1234
DECIDE = signature(inference.decide)
# A synthetic 1x1 JPEG exercises the multimodal request without any town images.
IMAGE = ("data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0o"
         "OjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/wAALCAABAAEBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAA"
         "AAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AKt//9k=")


def connection():
    return http.client.HTTPConnection(HOST, PORT, timeout=50)


def check_loaded():
    conn = connection()
    try:
        conn.request("GET", "/api/v1/models")
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"Cannot verify loaded models (HTTP {response.status}).")
        models = json.loads(response.read(500_000))["models"]
        if not any(i["id"] == MODEL for m in models for i in m.get("loaded_instances", ())):
            raise RuntimeError(f"{MODEL} is not loaded. No model was requested.")
    finally:
        conn.close()


def request(messages, schema=None, *, tokens=1, temperature=.35):
    check_loaded()
    payload = {"model": MODEL, "messages": messages, "temperature": temperature,
               "max_tokens": tokens, "stream": True, "stream_options": {"include_usage": True},
               "reasoning_effort": "none"}
    if schema is not None:
        payload["response_format"] = {"type": "json_schema", "json_schema": {
            "name": "decision", "strict": True, "schema": inference._wire(schema)}}
    conn = connection()
    try:
        sent = time.perf_counter()
        conn.request("POST", "/v1/chat/completions", json.dumps(payload, ensure_ascii=False).encode(),
                     {"Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"Model HTTP {response.status}: {response.read(600).decode(errors='replace')}")
        first, pieces, usage, finish = None, [], {}, None
        for line in response:
            if not line.startswith(b"data: ") or line.strip() == b"data: [DONE]":
                continue
            packet = json.loads(line[6:])
            usage = packet.get("usage") or usage
            for choice in packet.get("choices", ()):
                delta = choice.get("delta") or {}
                finish = choice.get("finish_reason") or finish
                chunk = delta.get("content") or delta.get("reasoning_content")
                if chunk:
                    if first is None:
                        first = time.perf_counter() - sent
                    pieces.append(chunk)
        if first is None:
            raise RuntimeError("Model returned no streamed token.")
        return {"first_s": first, "text": "".join(pieces), "finish": finish,
                "tokens": usage.get("prompt_tokens"),
                "cached": (usage.get("prompt_tokens_details") or {}).get("cached_tokens")}
    finally:
        conn.close()


def context(name="Leo"):
    peer = "Nia" if name == "Leo" else "Leo"
    return dict(agency=2, name=name, peer=peer, cast=[peer], persona="An observant, practical adult.",
                channel="Room", source="host", must=True, free=False, attention={"targets": []},
                available=["draw", "music", "computer", "site", "dance", "talk", "rest", "game", "snack"],
                options=["computer", "music", "outside build", "draw", "own steps", "nothing"],
                people=[peer, "You"], places=["table", "piano", "door", "computer", "home"],
                small=["ball", "apple", "pen"], usable=["door"], explicitPause=True,
                where="You are by the table. The door leads outside. The piano and desk are nearby.",
                pages={"self": "I like fixing small things.", "people": [f"{peer} helped me yesterday."],
                       "places": ["The table seats us both."], "skills": ["I can tune a simple stringed instrument."]},
                past="I built a shelf near the door last week.", today=["I wiped the table this morning."],
                story=["08:15 I wiped the table with a cloth."], needs="Energy 64, focus 71", clock="10:09:00")


def contexts():
    kinds = ("choose", "hear", "act", "line", "reply", "code", "asked", "choose", "hear", "act", "line", "reply")
    for turn, kind in enumerate(kinds):
        for name in ("Leo", "Nia"):
            c = context(name)
            c.update(text="What did you see by the front door?", task="Check the table for the pen.",
                     where=f"You are by the table, {turn + 1} metres from the door.", clock=f"10:{turn + 10}:00",
                     story=[*c["story"], *[f"10:{10 + i} I checked the bench ({i + 1})." for i in range(turn)]])
            c["must"] = kind in ("hear", "act")
            if kind == "line":
                c.update(members=[name, c["peer"]], conversation=[f"{c['peer']}: Was the pen on this table?"], turn=1)
            elif kind == "code":
                c.update(linux={"pc": name.lower(), "input": "linux", "state": "on", "installed": True,
                                "text": "Terminal output:\nhello from the desk\nExit 0."})
                if name == "Nia":
                    c["image"] = IMAGE
            elif kind == "asked":
                c.update({"from": c["peer"], "text": "Can you help me set the table?", "source": "peer"})
            if turn == 9 and name == "Nia":
                c.update(private=True, channel="Private", text="A private test request for this resident.")
            yield kind, c


def validate_options(messages, schema, options):
    try:
        DECIDE.bind(messages, schema, **options)
    except TypeError as error:
        raise RuntimeError(f"Invalid inference options: {error}") from error


def capture(kind, c):
    """Take the exact production request without making a model call."""
    captured = []

    def receive(messages, schema, **options):
        validate_options(messages, schema, options)
        captured.extend((messages, schema, options))
        raise StopIteration

    with patch.object(inference, "room", return_value=16384), patch.object(inference, "decide", side_effect=receive):
        try:
            life.think(kind, {**c, "fastThinking": False})
        except StopIteration:
            pass
    if not captured:
        raise RuntimeError(f"No inference request for {kind}.")
    return captured


def letters(messages):
    return sum(len(m["content"]) if isinstance(m["content"], str) else
               sum(len(p["text"]) for p in m["content"] if p["type"] == "text") for m in messages)


def requests():
    for kind, c in contexts():
        messages, schema, _ = capture(kind, c)
        yield {"kind": kind, "resident": c["name"], "messages": messages, "schema": schema}


def low_priority():
    if sys.platform == "win32":
        kernel = ctypes.windll.kernel32
        kernel.SetPriorityClass(kernel.GetCurrentProcess(), 0x00004000)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", type=Path, help="Save the 24 synthetic requests without inference.")
    parser.add_argument("--replay", type=Path, help="Measure the saved synthetic baseline requests.")
    parser.add_argument("--results", type=Path, help="Write per-turn measurements as JSON Lines.")
    args = parser.parse_args()
    low_priority()
    rows = json.loads(args.replay.read_text(encoding="utf-8")) if args.replay else list(requests())
    if args.capture:
        args.capture.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8", newline="\n")
        print(f"Captured {len(rows)} turns.")
        return
    measured, previous, kinds = [], {}, defaultdict(list)
    for i, row in enumerate(rows, 1):
        resident, kind, messages = row["resident"], row["kind"], row["messages"]
        prefix = messages[:2] if len(messages) == 3 else None
        same = prefix is not None and previous.get(resident) == prefix
        previous[resident] = prefix
        sample = request(messages, row["schema"])
        sample = dict(kind=kind, resident=resident, letters=letters(messages), page_continues=same,
                      **{k: v for k, v in sample.items() if k not in ("text", "finish")})
        measured.append(sample)
        kinds[kind].append(sample)
        if args.results:
            with args.results.open("w" if i == 1 else "a", encoding="utf-8", newline="\n") as stream:
                print(json.dumps(sample, ensure_ascii=False), file=stream)
        cached = f"{sample['cached']} cached" if sample["cached"] is not None else "cached-token count unavailable"
        print(f"{i:02d} {resident:3} {kind:6} {sample['first_s']:.3f} s  {sample['letters']} letters  "
              f"{sample['tokens']} tokens ({cached})  page {'same' if same else 'new'}", flush=True)
    print(f"Median {median(s['first_s'] for s in measured):.3f} s. "
          f"Identical system and page on {sum(s['page_continues'] for s in measured)}/{len(measured)} turns.")
    for kind, samples in kinds.items():
        tokens = [s["tokens"] for s in samples if s["tokens"] is not None]
        print(f"{kind}: {median(s['letters'] for s in samples):g} letters, "
              f"{median(tokens) if tokens else '?'} tokens, {median(s['first_s'] for s in samples):.3f} s median")


if __name__ == "__main__":
    main()
