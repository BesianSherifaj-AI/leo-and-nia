"""Interpret the browser's public wire allow-list before queuing a window packet."""
import json
from pathlib import Path
import re

# The ES module exports a single strict JSON literal. Never execute browser code here.
_source = (Path(__file__).parent / "web" / "public-schema.js").read_text("utf8")
_SCHEMA = json.loads(_source.removeprefix("export default "))
_SKIP = object()


def _compile(rule):
    if isinstance(rule, list):
        for child in rule:
            _compile(child)
    elif isinstance(rule, dict):
        for child in rule.values():
            _compile(child)
        for tag in ("$", "@"):
            for name in rule.pop(tag, "").split():
                rule[name] = True if tag == "$" else "geometry"
        if base := rule.pop("+", None):
            for name, field in _SCHEMA[base].items():
                rule.setdefault(name, field)


_compile(_SCHEMA["geometry"])
_compile(_SCHEMA)
_PATTERNS = {name: re.compile(pattern) for name, pattern in _SCHEMA["patterns"].items()}


def _project(rule, value):
    if isinstance(rule, str) and rule in _SCHEMA["ranges"]:
        lo, hi = _SCHEMA["ranges"][rule]
        return value if type(value) in (int, float) and lo <= value <= hi else _SKIP
    if value is None:
        return None
    if rule is True:
        return _SKIP if isinstance(value, (list, dict)) else value
    if rule == "boolean":
        return value if isinstance(value, bool) else _SKIP
    if rule == "number":
        return value if type(value) in (int, float) else _SKIP
    if rule in ("geometry", "inkValue"):
        if isinstance(value, list):
            return [_project(rule, item) for item in value]
        if not isinstance(value, dict):
            return value
    if isinstance(rule, str):
        if rule in _PATTERNS:
            return value if isinstance(value, str) and _PATTERNS[rule].fullmatch(value) else _SKIP
        if rule.startswith("="):
            return value if value in rule[1:].split("|") else _SKIP
        rule = _SCHEMA[rule]
    if type(value) in (int, float) and isinstance(rule, dict) and rule.get("?number"):
        return value
    if isinstance(value, str) and isinstance(rule, dict) and "?string" in rule:
        return _project(rule["?string"], value)
    if isinstance(value, list) and isinstance(rule, dict) and "[]" in rule:
        rule = rule["[]"]
    if isinstance(rule, list):
        if not isinstance(value, list):
            return _SKIP
        return [item for v in value if (item := _project(rule[0], v)) is not _SKIP] if rule else []
    if not isinstance(value, dict) or value.get("hostFile"):
        return _SKIP  # Words about the owner's own files never leave his window.
    result = {}
    for key, child in value.items():
        if key in ("__proto__", "[]", "?string", "?number"):
            continue
        field = rule.get(key, rule.get("*"))
        if isinstance(field, dict) and "?kind" in field:
            kind = value.get("kind")
            field = field["?kind"].get(kind) if isinstance(kind, str) and not value.get("secret") and not value.get("private") else None
        if "*" in rule and field in (True, "geometry") and isinstance(child, str) and not _PATTERNS["color"].fullmatch(child):
            continue
        if field is not None:
            item = _project(field, child)
            if item is not _SKIP:
                result[key] = item
    return result


def owner_phone(body):
    """The owner's own mail and call, for authenticated Phone windows only (audience M)."""
    try:
        out = _project(_SCHEMA["M"], json.loads(body))
        mail = out.get("ownerPhone") if isinstance(out, dict) else None
        if not mail:
            return None
        phone = mail.get("phone") or {}
        if phone.get("messages"):
            phone["messages"] = [m for m in phone["messages"] if m and (m.get("from") == "You" or "You" in (m.get("to") or []))]
        call = phone.get("call") or {}
        if call.get("lines") and "You" not in (call.get("live") or []):
            call["lines"] = []
        return json.dumps(out, separators=(",", ":"), allow_nan=False)
    except (ValueError, RecursionError):
        return None


def public_view(kind, body):
    if kind not in ("A", "S", "P", "H"):
        return None
    try:
        packet = json.loads(body)
        if not isinstance(packet, dict):
            return None
        out = _project(_SCHEMA[kind], packet)
        if kind == "H" and packet.get("error") and not out.get("error"):
            out["error"] = "That did not work. See Director."
        return json.dumps(out, separators=(",", ":"), allow_nan=False) if out else None
    except (ValueError, RecursionError):
        return None
