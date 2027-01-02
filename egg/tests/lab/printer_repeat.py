"""Hearing an implicit repeat at work beside the printer. See NOTES.md for bench use."""

# Swap chronology while holding location, words and the two completed jobs fixed.
JOBS = {"planks-last": (("limestone", 3), ("oak plank", 2)),
        "limestone-last": (("oak plank", 2), ("limestone", 3))}


def hearing(case, base):
    older, latest = JOBS[case]
    return {**base, "text": "Do that again.", "atWork": True, "doing": "checking supplies",
            "where": "You are beside the printer.", "stations": [
                {"id": "printer", "near": True,
                 "state": "Filament 100+120, reserve 720. Tray empty. Queue empty."}],
            "history": [f"You: Print a batch of {count} {name}."
                        for name, count in (older, latest)],
            "feedback": f"Took {latest[1]} {latest[0]} from the tray into my bag."}


def judge(case, answer):
    name, count = JOBS[case][-1]
    expected = {"do": "operate", "what": "printer", "op": "print", "name": name, "count": count}
    return answer.get("steps") == [expected], f"Expected one printer batch of {count} {name}"


if __name__ == "__main__":
    for case, (stale, latest) in JOBS.items():
        for (name, count), intended in ((latest, True), (stale, False)):
            answer = {"steps": [{"do": "operate", "what": "printer", "op": "print",
                                 "name": name, "count": count}]}
            if judge(case, answer)[0] != intended:
                raise AssertionError((case, answer))
    print("2 intended batches accepted; 2 stale batches rejected")
