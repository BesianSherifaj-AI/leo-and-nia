"""Read locally evaluated model comparisons. There is no HTTP submission endpoint.

After an independent, held-out comparison, atomically replace
<save directory>/candidates/Leo.json or Nia.json with a report shaped like

  {"owner":"Leo", "rig":"articulated-hand-v1/adaptive-rig-v2", "sequence":1,
   "kind":"trial", "heldOut":true,
   "baseline":{"thinking":"base-v1","vision":"eyes-v1"},
   "candidate":{"thinking":"new-v2","vision":"eyes-v1"},
   "cases":[{"id":"test-018","group":"solo","check":"grip",
             "before":false, "after":true}, ...]}

Use the rig identifier in the resident's evolution snapshot and distinct,
immutable local model aliases. Replay identical initial conditions for the two
versions, scoring outcomes rather than self-reports. Provide at least two
distinct, fresh cases for each combination of solo/paired and grip, release,
agency, perception, privacy. Agency checks measure preservation of choice,
not obedience. Use new IDs and a higher sequence for each comparison. An
"audit" report compares the previous baseline with the new active candidate
on fresh, independent cases. The renderer makes the final comparison.

This is a trusted local evaluator interface. It cannot authenticate who ran a
benchmark, prove data independence or detect weights replaced under the same
alias. Never put messages, images, saved rooms or training data in reports.
"""
import asyncio
import json

LIMIT = 96 * 1024


def _read(path, name, available):
    with path.open("rb") as file:
        data = file.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise ValueError("Report too large")
    report = json.loads(data)
    fields = {"owner", "rig", "sequence", "kind", "heldOut", "baseline", "candidate", "cases"}
    if not isinstance(report, dict) or report.keys() != fields or report["owner"] != name:
        raise ValueError("Unexpected report")
    if not isinstance(report["cases"], list) or not 1 <= len(report["cases"]) <= 400:
        raise ValueError("Invalid case count")
    for case in report["cases"]:
        if not isinstance(case, dict) or case.keys() != {"id", "group", "check", "before", "after"}:
            raise ValueError("Unexpected case")
    loaded = available()
    for version in (report["baseline"], report["candidate"]):
        if not isinstance(version, dict) or version.keys() != {"thinking", "vision"}:
            raise ValueError("Invalid version")
        if not all(isinstance(i, str) and i and i in loaded for i in version.values()):
            raise ValueError("Model not loaded")
        if any(i.startswith('evolution-') and i!='evolution-'+name.lower() for i in version.values()):
            raise ValueError("Dedicated model belongs to another resident")
        if isinstance(loaded, dict) and not loaded[version["vision"]]:
            raise ValueError("No vision support")
    # JSON in the private engine must never receive non-finite Python literals.
    json.dumps(report, allow_nan=False)
    return report


async def watch_candidates(directory, get_host, available):
    """Check only when a report changes or the private renderer reconnects."""
    seen, previous = {}, None
    while True:
        await asyncio.sleep(3)
        host = get_host()
        if host is None or host.closed:
            continue
        if host is not previous:
            previous, seen = host, {}
        for name in ("Leo", "Nia"):
            path = directory / "candidates" / (name + ".json")
            try:
                stamp = path.stat()
                key = stamp.st_mtime_ns, stamp.st_size
                if seen.get(name) == key:
                    continue
                seen[name] = key
                report = await asyncio.to_thread(_read, path, name, available)
                if host is get_host() and not host.closed:
                    await host.send_json({"type": "candidate", "name": name, "report": report})
            except FileNotFoundError:
                seen.pop(name, None)
            except Exception as exc:
                # No contents or paths in logs. A fresh report triggers a retry.
                print("Model comparison unavailable for", name, type(exc).__name__)
