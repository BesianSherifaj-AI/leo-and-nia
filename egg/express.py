"""Placeholder until team 3 delivers. The interface is in docs/CONTRACT.md."""
RULES = "express: what your face, eyes and hands do. Empty is fine."


def fields(c):
    part = {"type": "array", "minItems": 0, "maxItems": 0, "items": {"type": "string"}}
    return {"express": part, "tone": part}


def parse(reply):
    return {"express": list(reply.get("express") or []), "tone": list(reply.get("tone") or [])}
