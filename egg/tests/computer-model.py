"""Run with py -3.11 ../tools/slot.py model -- py -3.11 -B egg/tests/computer-model.py"""
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "egg"))
import act

client = build_opener(ProxyHandler({}))
base = "http://127.0.0.1:1234"


def main():
    try:
        with client.open(base + "/api/v0/models", timeout=4) as f:
            loaded = [m for m in json.load(f)["data"] if m.get("state") == "loaded"]
    except OSError as exc:
        print("Unavailable local model endpoint.", exc)
        return 2
    candidates = [m for m in loaded if "35b" in (str(m.get("id", "")) + str(m.get("params_string", ""))).lower()]
    if not candidates:
        print("No loaded 35B model. Loaded count", len(loaded))
        return 2
    manual, prompt, fields, config = act.request("code", {"_room": 48000, "files": "", "computer": {}})
    messages = [{"role": "system", "content": manual},
                {"role": "user", "content": prompt + "\nPlease invent and run an original, all-ages keyboard game. Choose the idea and controls yourself. Include instructions in the picture. No existing games or characters."}]
    schema = {"type": "object", "properties": fields, "required": ["do"], "additionalProperties": False}
    args = {"model": candidates[0]["id"], "messages": messages, "stream": False,
            "max_tokens": config["tokens"], "temperature": config["temperature"],
            "response_format": {"type": "json_schema", "json_schema": {"name": "decision", "strict": True, "schema": schema}}}
    folder = ROOT / "work" / ("model-test-" + datetime.now().strftime("%Y%m%d-%H%M%S-%f"))
    folder.mkdir(parents=True)
    (folder / "question.json").write_text(json.dumps(args, ensure_ascii=False), encoding="utf8")
    request = Request(base + "/v1/chat/completions", json.dumps(args).encode(), {"Content-Type": "application/json"})
    with client.open(request, timeout=165) as response:
        raw = response.read()
    (folder / "raw.json").write_bytes(raw)
    reply = json.loads(json.loads(raw)["choices"][0]["message"]["content"])
    print(folder, reply.get("do"))
    if reply.get("do") != "run" or not reply.get("program"):
        return 1
    source = reply["program"]
    (folder / "source.txt").write_text(source, encoding="utf8")
    result = subprocess.run(["node", "egg/tests/computer-replay.mjs"], input=source.encode(), cwd=ROOT,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=25)
    (folder / "replay.log").write_bytes(result.stdout)
    print(result.stdout.decode("utf8", "replace")[:700])
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
