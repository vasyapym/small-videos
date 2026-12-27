#!/usr/bin/env python3
"""Regenerate the README.md video table from videos.tsv.

Standard library only. Run from anywhere: python3 tools/index.py
The table is written newest-first between <!-- videos:start --> and <!-- videos:end -->.
"""

import datetime
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TSV = ROOT / "videos.tsv"
README = ROOT / "README.md"
START = "<!-- videos:start -->"
END = "<!-- videos:end -->"
REPO = "https://github.com/vasyapym/small-videos"
COLUMNS = ["id", "slug", "title", "date", "seconds"]

TEMPLATE = """# small-videos
Short vertical videos (1080×1920, 30 fps) made in code and generated media; tools per film are in the index. Rules and notes are in [NOTES.md](NOTES.md).
{start}
{table}{end}
1. **Add a video:** put `film.blood`, `cover.jpg` and `voice.csv` in `videos/NNN-slug/`.
2. Add a row to `videos.tsv`, then create GitHub release `NNN-slug` with `<slug>.mp4` and `voice-NNN.zip`.
3. Run `python3 tools/index.py` to regenerate this table.

Voice (where used): Silero TTS, CC BY-NC-SA 4.0 (non-commercial).
"""


def fail(message):
    sys.exit("tools/index.py: " + message)


def load_rows():
    if not TSV.exists():
        fail("videos.tsv not found in " + str(ROOT))
    lines = TSV.read_text(encoding="utf-8").splitlines()
    data = [line for line in lines if line.strip() and not line.startswith("#")]
    if not data:
        fail("videos.tsv is empty")
    header = data[0].split("\t")
    if header != COLUMNS:
        fail("videos.tsv header must be: " + "\t".join(COLUMNS))
    rows = []
    seen = set()
    for number, line in enumerate(data[1:], start=2):
        parts = line.split("\t")
        if len(parts) != len(COLUMNS):
            fail(f"videos.tsv line {number}: expected {len(COLUMNS)} tab-separated fields, got {len(parts)}")
        row = dict(zip(COLUMNS, (part.strip() for part in parts)))
        if not all(row.values()):
            fail(f"videos.tsv line {number}: empty field")
        if len(row["id"]) != 3 or not row["id"].isdigit():
            fail(f"videos.tsv line {number}: id must be exactly 3 digits (001 … 999)")
        if row["id"] in seen:
            fail(f"videos.tsv line {number}: duplicate id {row['id']}")
        seen.add(row["id"])
        try:
            datetime.date.fromisoformat(row["date"])
        except ValueError:
            fail(f"videos.tsv line {number}: date must be YYYY-MM-DD, got {row['date']!r}")
        try:
            row["seconds"] = float(row["seconds"])
        except ValueError:
            fail(f"videos.tsv line {number}: seconds must be a number, got {row['seconds']!r}")
        rows.append(row)
    return rows


def cell(text):
    return text.replace("\\", "\\\\").replace("|", "\\|")


def render_table(rows):
    lines = [
        "| # | Title | Date | Length | Video | Source |",
        "|---:|:---|:---:|---:|:---:|:---|",
    ]
    newest_first = sorted(rows, key=lambda r: (r["date"], r["id"]), reverse=True)
    for row in newest_first:
        tag = row["id"] + "-" + row["slug"]
        video_url = f"{REPO}/releases/download/{tag}/{row['slug']}.mp4"
        source = f"videos/{tag}/film.blood"
        lines.append(
            f"| {row['id']} | {cell(row['title'])} | {row['date']} | {row['seconds']:g} s "
            f"| [MP4]({video_url}) | [film.blood]({source}) |"
        )
    return "\n".join(lines) + "\n"


def main():
    rows = load_rows()
    table = render_table(rows)
    text = README.read_text(encoding="utf-8") if README.exists() else ""
    if (START in text) != (END in text):
        fail(f"{README.name} must contain both {START!r} and {END!r}")
    if START in text:
        head, rest = text.split(START, 1)
        _, tail = rest.split(END, 1)
        new_text = head + START + "\n" + table + END + tail
    else:
        new_text = TEMPLATE.format(start=START, table=table, end=END)
    if new_text != text:
        README.write_text(new_text, encoding="utf-8")
    count = len(new_text.splitlines())
    print(f"{README.name}: {len(rows)} video(s), {count} line(s)")


if __name__ == "__main__":
    main()
