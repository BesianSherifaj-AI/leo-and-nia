"""Pinned round two voice assets, installed only by the explicit CLI."""
import json
from pathlib import Path

from .fetch import _download, verify


MANIFEST = Path(__file__).with_suffix(".json")


def plan(root, judges=False):
    """Verify installed files so the plan includes damaged downloads."""
    groups = []
    for pack in json.loads(MANIFEST.read_text(encoding="utf-8")):
        if pack["group"] == "evidence" or pack["group"] == "judge" and not judges:
            continue
        files = {}
        for relative, (size, digest) in pack["files"].items():
            name = pack["path"] + relative
            try:
                verify(root / name, size, digest)
            except (FileNotFoundError, ValueError):
                origin = pack["source"] + relative if pack["path"] else pack["source"]
                files[name] = (origin, size, digest)
        groups.append((pack["name"], files))
    return groups


def install_files(root, groups, progress):
    for _, files in groups:
        for name, (origin, size, digest) in files.items():
            dest = root / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            # Keep the existing file until its replacement passes both checks.
            stage = dest.with_name(dest.name + ".incoming")
            try:
                _download(origin, stage, size, digest, progress, name)
            except ValueError:
                part = stage.with_name(stage.name + ".part")
                part.unlink(missing_ok=True)
                part.with_name(part.name + ".json").unlink(missing_ok=True)
                raise
            stage.replace(dest)
