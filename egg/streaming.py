"""OpenAI-compatible loopback streams. Drafts never contain a tool dispatch."""
import http.client
import json
import re
import time


_END = re.compile(r"""(?<!\b[^\W\d_])(?<!\bMr)(?<!\bMs)(?<!\bDr)(?<!\bMrs)[.!?]+["'”’»]*(?=\s|$|\[)""")
_CUES = re.compile(r"(?:\s*\[[^\[\]]*\])*\s*")


def _opening(value, closed):
    if re.search(r"[<>\ud800-\udfff]", value):
        return
    # A punctuation mark inside a movement isn't part of the speech.
    plain = re.sub(r"\[[^\[\]]*\]", lambda m: " " * len(m[0]), value)
    end = _END.search(plain)
    if not end or "[" in plain[:end.end()] or "]" in plain[:end.end()]:
        return
    rest = value[_CUES.match(value, end.end()).end():]
    if rest and rest[0] not in "[]":
        return value[:end.end()]
    if closed and not rest:
        return value  # Any trailing cues belong to this final word.


def sentence(draft, key):
    """Walk complete top-level string fields. Never search within their contents."""
    if len(draft) > 1800 or not (draft := draft.lstrip()).startswith("{"):
        return
    decoder, seen, left = json.JSONDecoder(), set(), draft[1:].lstrip()
    while left.startswith('"'):
        try:
            name, end = decoder.raw_decode(left)
            left = left[end:].lstrip()
            if not left.startswith(":") or name in seen:
                return
            seen.add(name)
            left = left[1:].lstrip()
            if not left.startswith('"'):
                return
            value, end = decoder.raw_decode(left)
        except ValueError:
            if key in seen:
                try:
                    return _opening(json.loads(left + '"'), False)
                except ValueError:
                    pass  # The draft split a JSON escape.
            return
        if name == key:
            return _opening(value, True)
        left = left[end:].lstrip()
        if not left.startswith(","):
            return
        left = left[1:].lstrip()


def read(response, draft, deadline):
    parts, thoughts, usage, finished, size = [], [], {}, None, 0
    for line in response:
        size += len(line)
        if size > 4_000_000 or time.monotonic() > deadline:
            raise TimeoutError("Local model stream exceeded its budget.")
        if not line.startswith(b"data:"):
            continue
        data = line[5:].strip()
        if data == b"[DONE]":
            break
        event = json.loads(data)
        if event.get("error"):
            raise RuntimeError("Local model stream failed.")
        usage = event.get("usage") or usage
        for choice in event.get("choices") or []:
            delta = choice.get("delta") or {}
            if delta.get("reasoning_content"):
                thoughts.append(delta["reasoning_content"])
            if delta.get("content"):
                parts.append(delta["content"])
                if draft and draft("".join(parts)):
                    draft = None
            finished = choice.get("finish_reason") or finished
    if not finished:
        raise RuntimeError("Local model stream ended before completion.")
    return dict(usage=usage, choices=[dict(message=dict(content="".join(parts), reasoning_content="".join(thoughts)),
                                          finish_reason=finished)])


def post(host, port, path, payload, timeout, draft, headers=None):
    deadline = time.monotonic() + timeout
    conn = http.client.HTTPConnection(host, port, timeout=timeout)
    try:
        body = json.dumps(payload, allow_nan=False).encode()
        conn.request("POST", path, body, {"Content-Type": "application/json", **(headers or {})})
        response = conn.getresponse()
        if response.status != 200:
            # Only a rejected request can fall back. Never repeat a stream
            # which might already have started or lost its connection.
            detail = response.read(4096).decode("utf-8", "replace").lower()
            if response.status in (400, 422) and "stream" in detail:
                return None
            reason = " Unsupported reasoning option." if "reasoning" in detail else ""
            raise RuntimeError(f"Local model HTTP {response.status}." + reason)
        if "text/event-stream" not in response.getheader("Content-Type", ""):
            return json.loads(response.read(4_000_000))
        return read(response, draft, deadline)
    finally:
        conn.close()
