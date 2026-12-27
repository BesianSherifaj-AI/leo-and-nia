"""Install on explicit request. Pin model data, language rules and native source archives."""
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile
import argparse
from contextlib import contextmanager, ExitStack
import hashlib
import json
import os

ROOT=Path(__file__).resolve().parents[1]/"data"/"voice"
BUNDLE=Path(__file__).resolve().parents[3]/"share"/"dl"/"voice"
K="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/"
P="https://huggingface.co/rhasspy/piper-voices/resolve/main/sq/sq_AL/edon/medium/"
M="https://files.pythonhosted.org/packages/82/ec/0ee4110ddb54278b8f21c40a140370ae8f687036c4edf578316602697c56/"
WHEEL="misaki/misaki-0.9.4-py3-none-any.whl"
DICTIONARY=(3617774,"90e2eeb169786c014c429e5058d2ea6bcd02d651f2a24450ba6c9ffc0f8da15a")
HOSTS={"kokoro":K,"albanian":P,"misaki":M}
LABELS={"kokoro":"Kokoro English · Apache 2.0","albanian":"Edon Albanian · MIT, CC0 data",
        "misaki":"Misaki dictionaries · Apache 2.0"}
FILES={name:(int(size),digest) for name,size,digest in
       (line.split() for line in Path(__file__).with_name("files.txt").read_text().splitlines())}
GRAPHS=(("kokoro/onnx/model.onnx","kokoro/onnx/encoder.onnx","encoder"),
        ("kokoro/onnx/model.onnx","kokoro/onnx/decoder.onnx","decoder"),
        ("albanian/sq_AL-edon-medium.onnx","albanian/sq_AL-edon-medium_control.onnx",None))


def sources(root,english=False,bundle=BUNDLE):
    local=root.parent/"voice-pack"
    if not local.is_dir():
        local=bundle
    missing={}
    for name,info in FILES.items():
        if english and name.startswith("albanian/") or (root/name).is_file():
            continue
        if name.startswith("misaki/") and not (local/name).is_file():
            name,info=WHEEL,DICTIONARY
        group,tail=name.split("/",1)
        origin=local/name if (local/name).is_file() else HOSTS[group]+tail
        missing[name]=(origin,*info)
    return missing


def offer(root=ROOT,english=False,bundle=BUNDLE):
    files=sources(root,english,bundle)
    rows={}
    for name,(origin,size,_) in files.items():
        group=name.split("/")[0]
        src=str(origin.parent) if isinstance(origin,Path) else HOSTS[group]
        row=rows.setdefault(src,dict(name=LABELS[group],source=src,bytes=0,local=isinstance(origin,Path)))
        row["bytes"]+=size
    # Bind the click to the sources shown. A removed local pack must not silently become a download.
    token=hashlib.sha256(repr(files).encode()).hexdigest()
    need=any(not (root/out).is_file() for _,out,_ in GRAPHS if not english or out.startswith("kokoro/"))
    return dict(needed=bool(rows) or need,files=list(rows.values()),token=token)


def verify(path,size,digest):
    with path.open("rb") as f:
        if path.stat().st_size!=size or hashlib.file_digest(f,"sha256").hexdigest()!=digest:
            raise ValueError("Unexpected contents of "+path.name)


def _download(origin,dst,size,digest,progress,name):
    """Keep bounded partial downloads so a later explicit install can resume."""
    part=dst.with_name(dst.name+".part")
    meta=part.with_name(part.name+".json")
    identity=dict(source=str(origin),bytes=size,sha256=digest)
    if dst.is_file():
        try:
            verify(dst,size,digest)
            if progress:
                progress(name,size,size)
            return
        except ValueError:
            dst.unlink()
    if part.exists():
        try:
            if json.loads(meta.read_text(encoding="utf-8"))!=identity or part.stat().st_size>size:
                raise ValueError("stale partial")
        except (OSError,ValueError,json.JSONDecodeError):
            part.unlink(missing_ok=True)
            meta.unlink(missing_ok=True)
    if not part.exists():
        meta.write_text(json.dumps(identity),encoding="utf-8")
    offset=part.stat().st_size if part.exists() else 0
    if offset==size:
        try:
            verify(part,size,digest)
        except ValueError:
            part.unlink(missing_ok=True)
            meta.unlink(missing_ok=True)
            return _download(origin,dst,size,digest,progress,name)
        part.replace(dst)
        meta.unlink(missing_ok=True)
        if progress:
            progress(name,size,size)
        return
    headers={"Range":f"bytes={offset}-"} if offset and not isinstance(origin,Path) else {}
    stream=origin.open("rb") if isinstance(origin,Path) else urlopen(Request(origin,headers=headers),timeout=60)
    with stream as src:
        if isinstance(origin,Path) and offset:
            src.seek(offset)
        status=getattr(src,"status",None)
        if status is None and hasattr(src,"getcode"):
            status=src.getcode()
        if offset and not isinstance(origin,Path):
            if status==206:
                content_range=src.headers.get("Content-Range","")
                if not content_range.startswith(f"bytes {offset}-"):
                    raise ValueError("Unexpected resume range for "+dst.name)
            else:
                offset=0
        elif not isinstance(origin,Path) and status==206:
            raise ValueError("Unexpected partial response for "+dst.name)
        if progress:
            progress(name,offset,size)
        mode="ab" if offset else "wb"
        with part.open(mode) as out:
            while data:=src.read(256*1024):
                if out.tell()+len(data)>size:
                    raise ValueError("Unexpected size of "+dst.name)
                out.write(data)
                if progress:
                    progress(name,out.tell(),size)
    verify(part,size,digest)
    part.replace(dst)
    meta.unlink(missing_ok=True)


def _copy_install(src,dst,limit,expected=None):
    """Copy through a size-limited sibling, then expose a complete file atomically."""
    tmp=dst.with_name(dst.name+".voice-install")
    total=0
    with src.open("rb") as inp,tmp.open("wb") as out:
        while data:=inp.read(256*1024):
            total+=len(data)
            if total>limit:
                raise ValueError("Unexpected size of "+src.name)
            out.write(data)
    if expected:
        verify(tmp,*expected)
    elif not total:
        raise ValueError("Empty prepared graph "+src.name)
    os.replace(tmp,dst)


@contextmanager
def _install_lock(path):
    """Serialize the studio and CLI installers across processes."""
    with path.open("a+b") as lock:
        lock.seek(0,2)
        if lock.tell()==0:
            lock.write(b"\0")
            lock.flush()
        lock.seek(0)
        if os.name=="nt":
            import msvcrt
            try:
                msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            except OSError as exc:
                raise RuntimeError("Another voice install is running.") from exc
            unlock=lambda:msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
        else:
            import fcntl
            try:
                fcntl.flock(lock.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
            except OSError as exc:
                raise RuntimeError("Another voice install is running.") from exc
            unlock=lambda:fcntl.flock(lock.fileno(),fcntl.LOCK_UN)
        try:
            yield
        finally:
            unlock()


def install(root=ROOT,english=False,bundle=BUNDLE,token=None,progress=None):
    root.parent.mkdir(parents=True,exist_ok=True)
    files=sources(root,english,bundle)
    if token!=hashlib.sha256(repr(files).encode()).hexdigest():
        raise ValueError("Voice sources changed. Review the updated offer.")
    with _install_lock(root.parent/(root.name+".install.lock")):
        return _install_locked(root,files,progress,english)


def _install_locked(root,files,progress,english=False):
    from .graph import prepare
    root_created=not root.exists()
    root.mkdir(parents=True,exist_ok=True)
    stage=root/".download"
    stage.mkdir(parents=True,exist_ok=True)
    staged=[]
    for name,(origin,size,digest) in files.items():
        dst=stage/name
        dst.parent.mkdir(parents=True,exist_ok=True)
        try:
            _download(origin,dst,size,digest,progress,name)
        except ValueError:
            part=dst.with_name(dst.name+".part")
            part.unlink(missing_ok=True)
            part.with_name(part.name+".json").unlink(missing_ok=True)
            if root_created:
                for folder in sorted((p for p in stage.rglob("*") if p.is_dir() and not p.is_symlink()),
                                     key=lambda p:len(p.parts),reverse=True):
                    try:
                        folder.rmdir()
                    except OSError:
                        pass
                try:
                    stage.rmdir()
                    root.rmdir()
                except OSError:
                    pass
            raise
        staged.append(name)
        if name==WHEEL:
            with ZipFile(dst) as z:
                for kind in ("silver","gold"):
                    key="misaki/us_"+kind+".json"
                    if not (root/key).exists():
                        extracted=stage/key
                        extracted.parent.mkdir(parents=True,exist_ok=True)
                        try:
                            verify(extracted,*FILES[key])
                        except (FileNotFoundError,ValueError):
                            extracted.write_bytes(z.read("misaki/data/us_"+kind+".json"))
                            verify(extracted,*FILES[key])
                        staged.append(key)
    for key,out,mode in GRAPHS:
        if english and not key.startswith("kokoro/") or (root/out).exists():
            continue
        src=stage/key if (stage/key).exists() else root/key
        if src==root/key:
            verify(src,*FILES[key])
        dst=stage/out
        dst.parent.mkdir(parents=True,exist_ok=True)
        dst.unlink(missing_ok=True)
        limit=FILES[key][0]*2
        prepare(src,dst,mode,limit)
        staged.append(out)
    for name in dict.fromkeys(staged):
        if name==WHEEL:
            continue
        src=stage/name
        if not src.is_file():
            continue
        dst=root/name
        if dst.exists():
            continue
        dst.parent.mkdir(parents=True,exist_ok=True)
        if name in FILES:
            _copy_install(src,dst,FILES[name][0],FILES[name])
        else:
            model_key=next(key for key,out,_ in GRAPHS if out==name)
            _copy_install(src,dst,FILES[model_key][0]*2)
    for name in dict.fromkeys(staged):
        (stage/name).unlink(missing_ok=True)
        part=(stage/name).with_name((stage/name).name+".part")
        part.with_name(part.name+".json").unlink(missing_ok=True)
        part.unlink(missing_ok=True)
    for folder in sorted((p for p in stage.rglob("*") if p.is_dir() and not p.is_symlink()),
                         key=lambda p:len(p.parts),reverse=True):
        try:
            folder.rmdir()
        except OSError:
            pass
    try:
        stage.rmdir()
    except OSError:
        pass


def _cli_progress(name,done,size):
    if done==size or done%(4*1024**2)<256*1024:
        print(f"\r{name}  {done/1e6:.2f}/{size/1e6:.2f} MB",end="\n" if done==size else "",flush=True)


def main(argv=None):
    from subprocess import SubprocessError
    from . import packs

    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=ROOT,help="voice model and build directory")
    parser.add_argument("--install",action="store_true",help="download, verify and build the listed packs")
    parser.add_argument("--legacy-only",action="store_true",help="install only old Kokoro and Edon")
    parser.add_argument("--english-only",action="store_true",help="install only old English Kokoro")
    parser.add_argument("--judges",action="store_true",help="include the optional benchmark ASR models")
    options=parser.parse_args(argv)
    root=options.root.resolve()
    legacy=options.english_only or options.legacy_only
    old_root=root
    if not legacy and (root/"baseline-voices"/"kokoro"/"onnx"/"model.onnx").is_file():
        old_root=root/"baseline-voices"
    bundle=BUNDLE if root==ROOT else root.parent/"voice-pack"
    try:
        with ExitStack() as locks:
            if options.install:
                for path in dict.fromkeys((root,old_root)):
                    path.parent.mkdir(parents=True,exist_ok=True)
                    locks.enter_context(_install_lock(path.parent/(path.name+".install.lock")))
            for name,expected in FILES.items():
                if options.english_only and name.startswith("albanian/"):
                    continue
                if (old_root/name).is_file():
                    verify(old_root/name,*expected)
            info=offer(old_root,options.english_only,bundle)
            groups=[] if legacy else packs.plan(root,options.judges)
            total=sum(file["bytes"] for file in info["files"])
            for name,files in groups:
                size=sum(row[1] for row in files.values())
                print(f"{name}: {size/1e6:.2f} MB" if files else f"{name}: verified")
                total+=size
            for file in info["files"]:
                print(f'{file["name"]}: {file["bytes"]/1e6:.2f} MB from {file["source"]}')
            print(f"Total before resuming: {total/1e6:.2f} MB",flush=True)
            if not options.install:
                return 0
            if info["needed"]:
                files=sources(old_root,options.english_only,bundle)
                _install_locked(old_root,files,_cli_progress,options.english_only)
            if legacy:
                return 0
            packs.install_files(root,groups,_cli_progress)
            from .build_zonos import build
            build(root)
            from .zonos import make_prompts
            make_prompts(root)
    except (OSError,ValueError,RuntimeError,SubprocessError,ImportError) as exc:
        print(f"Voice install incomplete: {exc}\nInstalled voices remain available. Run the same command to resume.")
        return 1
    return 0


if __name__=="__main__":
    import sys
    if not __package__:
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
        __package__="tts"
    raise SystemExit(main())
