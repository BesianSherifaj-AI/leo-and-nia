"""Explicit, host-run installer. No application module imports or runs this file."""
from pathlib import Path
import argparse
import json
from urllib.request import urlopen

ROOT=Path(__file__).resolve().parents[1]/"data"/"voice"
K="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/"
M="https://raw.githubusercontent.com/hexgrad/misaki/main/misaki/data/"
P="https://huggingface.co/rhasspy/piper-voices/resolve/main/sq/sq_AL/edon/medium/"
FILES=[
    ("kokoro",K,"onnx/model_quantized.onnx",100_000_000,"Apache-2.0"),
    ("kokoro",K,"tokenizer.json",2_000_000,"Apache-2.0"),
    *(("kokoro",K,"voices/"+name+".bin",530_000,"Apache-2.0")
      for name in ("am_michael","am_fenrir","af_heart","af_bella")),
    *(("misaki",M,f"us_{kind}.json",16_000_000,"Apache-2.0") for kind in ("gold","silver")),
    *(("albanian",P,"sq_AL-edon-medium.onnx"+ext,65_000_000 if not ext else 1_000_000,"MIT / CC0 data")
      for ext in ("",".json"))
]


def install(base,url,target,limit):
    path=ROOT/base/target
    if path.exists():
        print("Kept",target,path.stat().st_size,"bytes")
        return
    path.parent.mkdir(parents=True,exist_ok=True)
    partial=path.with_suffix(path.suffix+".part")
    with urlopen(url+target,timeout=60) as response, partial.open("xb") as f:
        try:
            while chunk:=response.read(256*1024):
                if f.tell()+len(chunk)>limit:
                    raise ValueError("Unexpected file size")
                f.write(chunk)
            size=f.tell()
            if size!=int(response.headers.get("Content-Length",size)):
                raise ValueError("Truncated file")
            f.close()
            if path.suffix==".json":
                json.loads(partial.read_text(encoding="utf-8-sig"))
            elif path.suffix==".bin" and (size<510*1024 or size%1024) or path.suffix==".onnx" and size<50_000_000:
                raise ValueError("Unexpected model or voice size")
            partial.rename(path)
            print("Installed",target,size,"bytes")
        except Exception:
            f.close()
            partial.unlink(missing_ok=True)
            raise


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install",action="store_true",help="Fetch these public files beside the local Egg data")
    parser.add_argument("--english-only",action="store_true")
    options=parser.parse_args()
    for base,url,target,limit,license_name in FILES:
        if base=="albanian" and options.english_only:
            continue
        print(license_name, "up to",limit,"bytes",url+target)
        if options.install:
            install(base,url,target,limit)
