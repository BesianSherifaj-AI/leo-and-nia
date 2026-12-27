"""Aggregate paired runs. Never infer an intentional withdrawal from keywords."""
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path
import re
from statistics import median, pstdev
import sys

WORK = Path(__file__).resolve().parents[3] / "work"


def load(path):
    return [json.loads(line) for line in path.read_text("utf8").splitlines()] if path.exists() else []


def middle(values):
    numbers = [v for v in values if isinstance(v,(float,int))]
    return round(median(numbers),1) if numbers else None


def conversation(lines, topic):
    words = [re.findall(r"[^\W_]+",text.lower()) for text in lines]
    starts = [tuple(w[:2]) for w in words if w]
    lengths = [len(w) for w in words]
    # A transparent lexical proxy only. Semantic grounding and genuine
    # interest need review alongside the unabridged transcript.
    content = [{v for v in w if len(v)>4} for w in words]
    pairs = list(zip(content,content[1:]))
    return dict(spoken=len(starts), repeated_openings=len(starts)-len(set(starts)),
                recurring_content_words=Counter(w for row in content for w in row).most_common(6),
                adjacent_topic_overlap=sum(bool(a & b) for a,b in pairs),
                questions=sum("?" in t for t in lines), min_words=min(lengths,default=0),
                max_words=max(lengths,default=0), sd_words=round(pstdev(lengths),2) if lengths else 0,
                scene_term_matches=sum(any(w in text.lower() for w in topic) for text in lines))


def report(folder, live):
    rows = load(folder/"results.jsonl")
    if not rows:
        return {}
    assert all(r["live"] is live for r in rows)
    assert len(set(r["id"] for r in rows)) == len(rows)
    grouped = defaultdict(list)
    for r in load(folder/"raw.jsonl"):
        assert r["live"] is live
        grouped[r["kind"]].append(r)
    if not live:
        return {k:dict(chars=middle(t["chars"] for r in group for t in r["traces"]),
                       grammar_bytes=middle(t["grammar"] for r in group for t in r["traces"]))
                for k,group in grouped.items()}
    for r in rows:
        if r["kind"]!="talk":
            continue
        transcript = [f'{n+1:02} {c["name"]}: '+((c.get("reply") or {}).get("say") or "[silent]")
                      for n,c in enumerate(r["calls"]) if c["kind"]=="line"]
        heard = [f'{q["at"]:.1f}s {q["who"]}: {q["text"]}' for q in r["words"]]
        (folder/(r["id"]+".txt")).write_text("Decisions\n"+"\n".join(transcript)+"\n\nCaptions\n"+"\n".join(heard)+"\n","utf8")
    verdicts = folder/"review.json"
    review = json.loads(verdicts.read_text("utf8")) if verdicts.exists() else {}
    table = {}
    for k,group in grouped.items():
        usage = [t["usage"] for r in group for t in r["traces"]]
        spoken = [r for r in group if any((r.get("reply") or {}).get(key) for key in ("say","reply"))]
        table[k] = dict(calls=len(group), model_calls=len(usage), streamed=sum("preview" in r for r in group),
                        prompt_tokens=middle(t.get("prompt_tokens") for t in usage), output_tokens=middle(t.get("completion_tokens") for t in usage),
                        first_words_ms=middle(r.get("preview",r)["ms"] for r in spoken), result_ms=middle(r["ms"] for r in group))
    goals, skills, talks = {}, {}, {}
    for kind in ("jump","lever","order","computer","blocks","printer","drawing","music","talk"):
        selected = [r for r in rows if r["kind"]==kind]
        if kind in ("jump","lever"):
            status = {r["id"]:("kept" if r["proof"] is True else review.get(r["id"],"unreviewed")) for r in selected}
            if any(v not in ("kept","dropped","forgotten","unreviewed") for v in status.values()):
                raise ValueError("Unknown verdict")
            goals.update(status)
        elif kind=="talk":
            for r in selected:
                topics = [("rain","terrace","wet"),("peak","gallery","painting"),("ocean","blue","light")][int(r["id"][-1])]
                lines = [(c.get("reply") or {}).get("say") or "" for c in r["calls"] if c["kind"]=="line"]
                clips = r["words"]
                talks[r["id"]] = dict(turns=len(lines), **conversation(lines,topics),
                                      gap_ms=middle(1000*(b["at"]-a["until"]) for a,b in zip(clips,clips[1:]) if a["who"]!=b["who"]))
        else:
            skills[kind] = dict(success=sum((r["proof"] is True or review.get(r["id"])=="kept") and not r["errors"] for r in selected), trials=len(selected))
    score = Counter(goals.values())
    return dict(model=rows[0]["model"], room=rows[0]["room"], decisions=sum(len(r["calls"]) for r in rows),
                timings=table, promises=score, review=[k for k,v in goals.items() if v=="unreviewed"],
                resolved_percent=round(100*(score["kept"]+score["dropped"])/len(goals),1) if goals and not score["unreviewed"] else None,
                skills=skills, conversations=talks)


if __name__ == "__main__":
    tag = sys.argv[1] if len(sys.argv)>1 else "mind-live"
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}",tag):
        raise SystemExit("Use a simple run name.")
    folder = WORK/tag
    paired = {name:report(folder/name, tag!="mind-offline") for name in ("before","after")}
    if not any(paired.values()):
        raise SystemExit("No trials in this run.")
    (folder/"summary.json").write_text(json.dumps(paired, indent=2, ensure_ascii=False),"utf8")
    records = []
    for profile, result in paired.items():
        for section in (["prompts"] if tag=="mind-offline" else ["timings","promises","skills","conversations"]):
            data = result if section=="prompts" else result.get(section,{})
            if section=="promises" and data:
                data = {"all":dict(data, resolved_percent=result["resolved_percent"])}
            for kind, values in data.items():
                records.append(dict(profile=profile, section=section, kind=kind, **values))
    if records:
        with (folder/"comparison.csv").open("w", encoding="utf8", newline="") as out:
            writer = csv.DictWriter(out, fieldnames=list(dict.fromkeys(k for row in records for k in row)))
            writer.writeheader()
            writer.writerows(records)
    print(folder/"summary.json")
