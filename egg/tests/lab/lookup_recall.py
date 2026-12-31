"""How well the catalogue's search finds an entry from words a resident might use, and how long it takes.
Run: py -3.11 tests/lab/lookup_recall.py     It prints numbers; it is a measurement, not a pass or fail.
The same list is to be used for any later search method, so the numbers can be compared."""
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import knowledge

# Said differently from the catalogue's own words on purpose.
ASKED = [
    ("printer", "I want twelve wooden boards made for the shed"),
    ("printer", "the machine that makes parts has run out of material"),
    ("printer", "how do I pick up what was made for me"),
    ("printer", "my job is still waiting in the line, can I stop it"),
    ("printer", "fabricate a small gear"),
    ("workshop", "design a little machine with a battery and a light"),
    ("workshop", "the editor says a part has no current"),
    ("workshop", "connect the button to the motor"),
    ("workshop", "I want to invent a device at the computer"),
    ("workshop", "check my assembly before it is built"),
    ("chest", "where can I store the planks I do not need now"),
    ("chest", "get my bricks back out of the box everybody shares"),
    ("chest", "my bag is full, put some blocks away"),
    ("chest", "keep this lamp safe for later"),
    ("chest", "how many things fit in the storage"),
    ("hands", "both my hands are full"),
    ("hands", "put the apple down on the table"),
    ("hands", "hand the ball to Nia"),
    ("hands", "which hand picks things up first"),
    ("hands", "let go of everything I carry"),
]


def main():
    entries = len(knowledge.dump()["topic"]) + len(knowledge.dump()["machine"])
    first = third = 0
    times = []
    missed = []
    for want, words in ASKED:
        start = time.perf_counter()
        found = [row["id"] for row in knowledge.lookup(words, limit=3)]
        times.append((time.perf_counter() - start) * 1000)
        first += found[:1] == [want]
        third += want in found
        if want not in found:
            missed.append(f"  {want}: {words!r} -> {found}")
    times.sort()
    print(f"entries in the catalogue: {entries}")
    print(f"found as first: {first} of {len(ASKED)}; among the first three: {third} of {len(ASKED)}")
    print(f"time per search: median {statistics.median(times):.2f} ms, slowest but one {times[-2]:.2f} ms")
    print("not found:" if missed else "nothing missed")
    print("\n".join(missed))


if __name__ == "__main__":
    main()
