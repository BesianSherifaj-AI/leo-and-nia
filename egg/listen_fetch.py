"""Install the local microphone models with pinned, resumable downloads."""

import argparse
from contextlib import contextmanager
import hashlib
import http.client
import json
import os
from pathlib import Path
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from listen_sources import MODELS


ROOT = Path(__file__).resolve().parents[1] / "work" / "models"
DEFAULT_MODELS = ("omni", "rapsod", "small")
CHUNK = 1024 * 1024
CT2_FILES = ("config.json", "LICENSE", "preprocessor_config.json",
             "tokenizer.json", "vocabulary.json", "model.bin")
INSTALL_COMMAND = "py -3.11 -X utf8 egg/listen_fetch.py"


class InstallError(RuntimeError):
    pass


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verified(path, size, digest):
    return path.is_file() and path.stat().st_size == size and sha256(path) == digest


def _receive(url, part, size, offset, open_url):
    headers = {"Accept-Encoding": "identity"}
    if offset:
        headers["Range"] = f"bytes={offset}-"
    with open_url(Request(url, headers=headers), timeout=45) as response:
        if response.status == 200:
            offset = 0
        elif (response.status != 206 or not offset or
              response.headers.get("Content-Range") != f"bytes {offset}-{size-1}/{size}"):
            raise InstallError("Invalid download range.")
        remaining = size - offset
        with part.open("ab" if offset else "wb") as out:
            while remaining:
                chunk = response.read(min(CHUNK, remaining))
                if not chunk:
                    raise InstallError("Download stopped early.")
                out.write(chunk)
                remaining -= len(chunk)
        if response.read(1):
            part.unlink()
            raise InstallError("Download exceeded its pinned size.")


def fetch(url, path, size, digest, *, open_url=urlopen, wait=time.sleep):
    if verified(path, size, digest):
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    for attempt in range(3):
        offset = part.stat().st_size if part.is_file() else 0
        try:
            if offset >= size:
                if verified(part, size, digest):
                    part.replace(path)
                    return
                part.unlink()
                offset = 0
            _receive(url, part, size, offset, open_url)
            if not verified(part, size, digest):
                part.unlink()
                raise InstallError("SHA-256 verification failed.")
            part.replace(path)
            return
        except HTTPError as exc:
            reason = f"HTTP {exc.code}"
            exc.close()
            if exc.code == 416 and offset:
                part.unlink(missing_ok=True)
            elif exc.code < 500 or exc.headers.get("Retry-After"):
                # Leave the partial file intact if the server limits requests.
                break
        except InstallError as exc:
            reason = str(exc)
        except (URLError, OSError, http.client.HTTPException) as exc:
            reason = type(exc).__name__
        if attempt < 2:
            wait(attempt + 1)
    raise InstallError(f"{path.parent.name}/{path.name}: {reason}")


@contextmanager
def install_lock(root):
    root.mkdir(parents=True, exist_ok=True)
    with (root / ".listen-install.lock").open("a+b") as stream:
        stream.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise InstallError("Another microphone model installer is running.") from None
        # Closing the file also releases the lock after interruption.
        yield


def _conversion_ready(dest, revision):
    try:
        stamp = json.loads((dest / "conversion.json").read_text(encoding="utf-8"))
        return (stamp["source_revision"] == revision and stamp["quantization"] == "int8" and
                all(verified(dest / name, *stamp["files"][name]) for name in CT2_FILES))
    except (OSError, ValueError, TypeError, KeyError):
        return False


def _convert(source, build):
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    import ctranslate2
    from ctranslate2.converters import TransformersConverter
    from faster_whisper import WhisperModel
    import torch
    import transformers

    class RapsodConverter(TransformersConverter):
        def load_tokenizer(self, tokenizer_class, model_name_or_path, **kwargs):
            if int(transformers.__version__.split(".")[0]) < 5:
                # Transformers 4 expects a mapping. Token IDs are in tokenizer.json.
                kwargs["extra_special_tokens"] = {}
            return super().load_tokenizer(tokenizer_class, model_name_or_path, **kwargs)

    torch.set_num_threads(4)
    RapsodConverter(str(source), copy_files=["tokenizer.json", "preprocessor_config.json", "LICENSE"],
                    trust_remote_code=False).convert(str(build), quantization="int8", force=True)
    model = WhisperModel(str(build), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
    if model.hf_tokenizer.token_to_id("<|sq|>") is None:
        raise InstallError("Converted Rapsod tokenizer is missing Albanian.")
    return ctranslate2.__version__


def convert_rapsod(root, *, convert=_convert):
    dest = root / "rapsod-ct2"
    _, revision, _, _ = MODELS["rapsod"]
    if _conversion_ready(dest, revision):
        return
    build = root / "rapsod-ct2.partial"
    print("Converting Rapsod to CPU int8. Allow about 260 MB for the output.", flush=True)
    try:
        version = convert(root / "rapsod", build)
    except InstallError:
        raise
    except (RuntimeError, ValueError, AttributeError) as exc:
        raise InstallError(f"Rapsod conversion failed ({type(exc).__name__}).") from None
    stamp = {
        "source_revision": revision, "quantization": "int8", "ctranslate2": version,
        "files": {name: [(build / name).stat().st_size, sha256(build / name)]
                  for name in CT2_FILES},
    }
    (build / "conversion.json").write_text(json.dumps(stamp, indent=2) + "\n", encoding="utf-8", newline="\n")
    if not dest.exists():
        build.replace(dest)
    else:
        # Remove the receipt first so an interrupted repair is verified again.
        (dest / "conversion.json").unlink(missing_ok=True)
        for name in (*CT2_FILES, "conversion.json"):
            (build / name).replace(dest / name)
        try:
            build.rmdir()
        except OSError:
            pass


def install(models, root=ROOT):
    models = tuple(dict.fromkeys(models))
    total = sum(size for model in models for _, size, _ in MODELS[model][3])
    print(f"Model download total: {total:,} bytes ({total / 1_000_000:.1f} MB) for {', '.join(models)}.",
          flush=True)
    with install_lock(root):
        for model in models:
            repo, revision, license_name, files = MODELS[model]
            print(f"Checking {model} ({license_name}).", flush=True)
            for name, size, digest in files:
                fetch(f"https://huggingface.co/{repo}/resolve/{revision}/{name}",
                      root / model / name, size, digest)
        if "rapsod" in models:
            convert_rapsod(root)
    print(f"Verified models are in {root}.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", nargs="+", choices=MODELS, default=DEFAULT_MODELS,
                        help="model packs to install (default: omni rapsod small)")
    args = parser.parse_args()
    try:
        install(args.models)
    except KeyboardInterrupt:
        print("Interrupted. Run the same command to resume.", file=sys.stderr)
        return 130
    except (InstallError, OSError) as exc:
        print(f"Microphone model install failed: {exc}", file=sys.stderr)
        return 1
    except ImportError as exc:
        print(f"Rapsod conversion could not import {exc.name}. It needs the installed CPU ASR tools.",
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
