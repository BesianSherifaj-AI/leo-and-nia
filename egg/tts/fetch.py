"""Install only on an explicit host request. No voice pack code is ever imported."""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile
import argparse
import hashlib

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


def install(root=ROOT,english=False,bundle=BUNDLE,token=None):
    from .graph import prepare
    root.parent.mkdir(parents=True,exist_ok=True)
    files=sources(root,english,bundle)
    if token!=hashlib.sha256(repr(files).encode()).hexdigest():
        raise ValueError("Voice sources changed. Review the updated offer.")
    with TemporaryDirectory(dir=root.parent,prefix="voice-stage-") as tmp:
        stage=Path(tmp)
        for name,(origin,size,digest) in files.items():
            dst=stage/name
            dst.parent.mkdir(parents=True,exist_ok=True)
            stream=origin.open("rb") if isinstance(origin,Path) else urlopen(origin,timeout=60)
            with stream as src,dst.open("xb") as out:
                while data:=src.read(256*1024):
                    if out.tell()+len(data)>size:
                        raise ValueError("Unexpected size of "+dst.name)
                    out.write(data)
            verify(dst,size,digest)
            if name==WHEEL:
                with ZipFile(dst) as z:
                    for kind in ("silver","gold"):
                        key="misaki/us_"+kind+".json"
                        if not (root/key).exists():
                            (stage/key).write_bytes(z.read("misaki/data/us_"+kind+".json"))
                            verify(stage/key,*FILES[key])
                dst.unlink()
        for key,out,mode in GRAPHS:
            if english and not key.startswith("kokoro/") or (root/out).exists():
                continue
            src=stage/key if (stage/key).exists() else root/key
            if src==root/key:
                verify(src,*FILES[key])
            (stage/out).parent.mkdir(parents=True,exist_ok=True)
            prepare(src,stage/out,mode)
        if not root.exists():
            stage.rename(root)
        else:
            for f in stage.rglob("*"):
                if f.is_file():
                    dst=root/f.relative_to(stage)
                    dst.parent.mkdir(parents=True,exist_ok=True)
                    if not dst.exists():
                        f.rename(dst)


if __name__=="__main__":
    import sys
    if not __package__:
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
        __package__="tts"
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install",action="store_true")
    parser.add_argument("--english-only",action="store_true")
    options=parser.parse_args()
    info=offer(english=options.english_only)
    for file in info["files"]:
        print(file["name"],file["bytes"],"bytes",file["source"])
    if options.install:
        install(english=options.english_only,token=info["token"])
