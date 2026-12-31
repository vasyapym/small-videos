# Stack & Tech Preferences

Bounded tech map and explicit owner preferences (hard cap: 4,096 B, checked by `scripts/sync_readme.py`). How-to stays in linked guides; per-film verdicts stay in `feedback/`.

## Tech map

Role: `main` | `secondary` | `plumbing` · Use: `default` (every film) | `heavy` (4+) | `repeat` (2–3) | `one-off` (1) | `trial` (0) | `retired` · Refs: ≤3 best IDs (`+` if more). One row = one selectable choice.

| Area | Tech | Role | Use | For | Refs | Guide |
|---|---|---|---|---|---|---|
| Visual | Canvas2D (HTML/JS+Puppeteer) | main | heavy | 2D motion, UI, text, deterministic frames | 007, 005, 004 + | technology-notes.md |
| Visual | Bloodshot (`film.blood`) | main | heavy | GPU vector/layer scenes, fast render | 008, 006, 002 + | bloodshot-notes.md |
| Visual | Metal / MSL shaders | secondary | heavy | custom GPU FX inside Bloodshot | 008, 006, 002 + | bloodshot-notes.md |
| Audio | `sound.py` (numpy/scipy/sf) | secondary | heavy | procedural SFX, synth music, mix/duck | 008, 007, 006 + | technology-notes.md |
| Audio | Bloodshot MixGraph | secondary | repeat | in-film synth/mix without Python | 001, 002 | bloodshot-notes.md |
| Voice | Silero TTS | secondary | heavy | Russian VO (personal CC BY-NC-SA) | 007, 005, 006 + | technology-notes.md |
| Assets | Nano Banana 3 + Vision keying | secondary | one-off | paid raster art + clean alpha cutouts | 008 | generative-assets-notes.md |
| Assets | Local / bundled fonts | plumbing | default | RU/UI type (`fonts/` for custom) | 007, 006, 001 + | technology-notes.md |
| Post | FFmpeg 6 | plumbing | default | H.264/AAC encode, loudnorm, cover/thumb | 008, 007, 006 + | technology-notes.md |

## Proven combos

- `Canvas2D + sound.py + Silero` — default for 2D/UI/text/character scenes (`004`, `005`, `007`; rejected draft `003`).
- `Bloodshot + MSL + sound.py + Silero` — GPU vector/shader-led pieces (`006`).
- `Bloodshot + MSL + MixGraph + Silero` — self-contained Bloodshot audio (`001`, `002`).
- `Bloodshot + MSL + sound.py + Nano Banana layers` — wordless generated-layer piece (`008`).

## Owner preferences

Record ONLY explicit owner likes, dislikes, or reference callouts (never infer from plot/joke ratings). Replace superseded lines in place. Format: `- [like|avoid|ref] <tech/combo> — <owner's point> (<id|chat>, YYYY-MM-DD)`.

- (none yet — add when the owner states a tech, style, or stack preference)
