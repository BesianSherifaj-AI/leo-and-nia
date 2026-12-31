"""OpenAI-compatible loopback streams. Drafts never contain a tool dispatch."""
import http.client
import json
import re
import time


LISTS = {"steps", "poses", "strokes", "moves", "blocks", "notes", "parts", "ops",
         "place", "remove", "shapes", "unshape", "keys", "changes"}


class Partial(dict):
    """Complete JSON values only. Missing fields never become instructions."""
    def __init__(self, data, field, count):
        super().__init__(data)
        self.cut = {"field": field, "count": count}


def partial(draft, *, nested=False):
    """Walk an unfinished object, retaining only individually closed entries."""
    decoder = json.JSONDecoder()
    left, row, last = draft.lstrip(), {}, None
    if not left.startswith("{"):
        return
    left = left[1:].lstrip()
    while left.startswith('"'):
        try:
            key, end = decoder.raw_decode(left)
            left = left[end:].lstrip()
            if key in row or not left.startswith(":"):
                return
            left = left[1:].lstrip()
        except ValueError:
            break
        if key in LISTS and left.startswith("["):
            items = row[key] = []
            left = left[1:].lstrip()
            while not left.startswith("]"):
                try:
                    value, end = decoder.raw_decode(left)
                except ValueError:
                    if not nested and key in ("steps", "moves"):
                        child = partial(left, nested=True)
                        if child and child.cut["field"] in ("poses", "keys", "changes"):
                            items.append(dict(child))
                            return Partial(row, child.cut["field"], child.cut["count"])
                    break
                if isinstance(value, (str, dict, list)):
                    items.append(value)
                else:
                    return
                left = left[end:].lstrip()
                if not left.startswith(","):
                    break
                left = left[1:].lstrip()
            if items:
                last = (key,len(items))
            if not left.startswith("]"):
                if not items:
                    row.pop(key)
                break
            left = left[1:]
        else:
            try:
                row[key], end = decoder.raw_decode(left)
                left = left[end:]
            except ValueError:
                if key == "abc" and left.startswith('"'):
                    # Only a closed bar can be considered for playback.
                    end = left.rfind("|")
                    if end>0:
                        try:
                            row[key] = json.loads(left[:end+1]+'"')
                            last = ("bars",len(re.findall(r"\|+",row[key])))
                        except ValueError:
                            pass
                break
            if key == "abc" and isinstance(row[key],str) and "|" in row[key]:
                last = ("bars",len(re.findall(r"\|+",row[key])))
        left = left.lstrip()
        if not left.startswith(","):
            break
        left = left[1:].lstrip()
    if last:
        return Partial(row,*last)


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
    sentence_pending = False
    for line in response:
        size += len(line)
        if size > 4_000_000 or time.monotonic() > deadline:
            raise TimeoutError("Local model stream exceeded its budget.")
        if not line.startswith(b"data:"):
            continue
        data = line[5:].strip()
        if data == b"[DONE]":
            break
        try:
            event = json.loads(data)
        except ValueError:
            if data.startswith(b"{"):  # A piece of the answer is lost. The rest must not pass as complete.
                raise RuntimeError("Local model stream was damaged.") from None
            continue
        if not isinstance(event, dict):
            continue
        if event.get("error"):
            raise RuntimeError("Local model stream failed.")
        usage = event.get("usage") or usage
        for choice in event.get("choices") or []:
            delta = (choice.get("delta") or {}) if isinstance(choice, dict) else None
            if not isinstance(delta, dict):
                raise RuntimeError("Local model stream was damaged.")
            if delta.get("reasoning_content"):
                thoughts.append(delta["reasoning_content"])
            if chunk := delta.get("content"):
                parts.append(chunk)
                if draft:
                    boundary = any(mark in chunk for mark in '.!?。！？"')
                    if (boundary or sentence_pending and bool(chunk.strip())) and draft("".join(parts)):
                        draft = None
                    sentence_pending = boundary or sentence_pending and not chunk.strip()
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
