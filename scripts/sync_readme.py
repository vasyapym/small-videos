#!/usr/bin/env python3
"""Regenerate README.md from catalog.json (standard library only).

Usage: python3 scripts/sync_readme.py

Also fails while NOTES.md is past its 4 KB retire limit.

catalog.json is a JSON list, newest first. Each entry is one compact object:
  id      3-digit string, e.g. "002"
  slug    short name, e.g. "ticket-a001"
  title   display title
  date    YYYY-MM-DD
  seconds duration in seconds (number)
  status  "active" or "archived"
  release GitHub release tag, e.g. "v002-ticket-a001"
  file    MP4 asset name in that release
  cover   cover PNG asset name in that release
  source  path to film.blood in git
  thumb   540x960 JPEG (<=80 KB) path in git
  note    short free-text note

The table is sorted newest-first and written between <!-- CATALOG:START -->
and <!-- CATALOG:END -->. Everything outside the markers is kept; if the
markers are missing, the minimal README template below is used. Running the
script twice changes nothing.
"""

import datetime
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "catalog.json"
README = ROOT / "README.md"
NOTES = ROOT / "NOTES.md"
NOTES_LIMIT = 4096
START = "<!-- CATALOG:START -->"
END = "<!-- CATALOG:END -->"
REPO = "https://github.com/vasyapym/small-videos"
REQUIRED = [
    "id", "slug", "title", "date", "seconds", "status", "release",
    "file", "cover", "source", "thumb", "note",
]
STATUSES = ["active", "archived"]

TEMPLATE = """# small-videos
Short videos made in code and generated media (vertical and horizontal); sources are in `videos/NNN-slug/`; docs: [AGENTS.md](AGENTS.md), [playbook.md](playbook.md), [STACK.md](STACK.md), [technology-notes.md](technology-notes.md), [bloodshot-notes.md](bloodshot-notes.md), [generative-assets-notes.md](generative-assets-notes.md), [NOTES.md](NOTES.md), [feedback/](feedback/), [correction.md](correction.md).
{start}
{table}{end}
1. **Add a video:** put the film source (`film.blood`, or `film.html` + its scripts), `thumb.jpg` (540×960 vertical or 960×540 horizontal JPEG, ≤80 KB) and `voice.csv` (voiced films) in `videos/NNN-slug/`; create GitHub release `vNNN-slug` with `<slug>.mp4`, `<slug>-cover.png` (and `<slug>-voice.tar.gz` when voiced).
2. Add one entry to `catalog.json`.
3. Run `python3 scripts/sync_readme.py`, then commit and push.

Voice (where used): Silero TTS, CC BY-NC-SA 4.0 (non-commercial).
"""


def fail(message):
    sys.exit("scripts/sync_readme.py: " + message)


def load_entries():
    if not CATALOG.exists():
        fail("catalog.json not found in " + str(ROOT))
    try:
        data = json.loads(CATALOG.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"catalog.json is not valid JSON: {exc}")
    if not isinstance(data, list) or not data:
        fail("catalog.json must be a non-empty JSON list")
    entries = []
    seen = {"id": set(), "slug": set(), "release": set()}
    for number, raw in enumerate(data, start=1):
        if not isinstance(raw, dict):
            fail(f"catalog.json entry {number}: must be an object")
        missing = [key for key in REQUIRED if key not in raw]
        if missing:
            fail(f"catalog.json entry {number}: missing keys: {', '.join(missing)}")
        entry = {}
        for key in REQUIRED:
            value = raw[key]
            if isinstance(value, str):
                value = value.strip()
                if not value:
                    fail(f"catalog.json entry {number}: empty {key!r}")
            entry[key] = value
        if not isinstance(entry["id"], str) or len(entry["id"]) != 3 or not entry["id"].isdigit():
            fail(f"catalog.json entry {number}: id must be exactly 3 digits (001 … 999)")
        if entry["status"] not in STATUSES:
            fail(f"catalog.json entry {number}: status must be one of {STATUSES}")
        try:
            datetime.date.fromisoformat(entry["date"])
        except (TypeError, ValueError):
            fail(f"catalog.json entry {number}: date must be YYYY-MM-DD, got {entry['date']!r}")
        if isinstance(entry["seconds"], bool) or not isinstance(entry["seconds"], (int, float)):
            fail(f"catalog.json entry {number}: seconds must be a number")
        for key in ("id", "slug", "release"):
            if entry[key] in seen[key]:
                fail(f"catalog.json entry {number}: duplicate {key} {entry[key]!r}")
            seen[key].add(entry[key])
        for key in ("source", "thumb"):
            if not (ROOT / entry[key]).is_file():
                fail(f"catalog.json entry {number}: missing file for {key!r}: {entry[key]}")
        entries.append(entry)
    return entries


def cell(text):
    return str(text).replace("\\", "\\\\").replace("|", "\\|")


def render_table(entries):
    lines = [
        "| # | Title | Date | Dur | Watch | Source | Note |",
        "|---:|:---|:---:|---:|:---|:---|:---|",
    ]
    newest_first = sorted(entries, key=lambda e: (e["date"], e["id"]), reverse=True)
    for e in newest_first:
        url = f"{REPO}/releases/download/{e['release']}/{e['file']}"
        watch = f"[MP4]({url}) · [thumb]({e['thumb']})"
        source = f"[{Path(e['source']).name}]({e['source']})"
        lines.append(
            f"| {e['id']} | {cell(e['title'])} | {e['date']} | {e['seconds']:g} s "
            f"| {watch} | {source} | {cell(e['note'])} |"
        )
    return "\n".join(lines) + "\n"


def check_notes():
    for name, limit, hint in (
        ("NOTES.md", NOTES_LIMIT, "retire it to archive/ by its own rule"),
        ("STACK.md", NOTES_LIMIT, "compact it in place; ask the owner before raising the cap"),
    ):
        path = ROOT / name
        if path.exists():
            size = path.stat().st_size
            if size > limit:
                fail(f"{name} is {size} B (limit {limit}): {hint}")


def main():
    check_notes()
    entries = load_entries()
    table = render_table(entries)
    text = README.read_text(encoding="utf-8") if README.exists() else ""
    if (START in text) != (END in text):
        fail(f"README.md must contain both {START!r} and {END!r}")
    if START in text:
        head, rest = text.split(START, 1)
        _, tail = rest.split(END, 1)
        new_text = head + START + "\n" + table + END + tail
    else:
        new_text = TEMPLATE.format(start=START, table=table, end=END)
    if new_text != text:
        README.write_text(new_text, encoding="utf-8")
    print(f"README.md: {len(entries)} video(s), {len(new_text.splitlines())} line(s)")


if __name__ == "__main__":
    main()
