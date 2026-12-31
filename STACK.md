# Stack & Tech Preferences

Bounded tech map and explicit owner preferences (hard cap: 4,096 B, checked by `scripts/sync_readme.py`). How-to stays in linked guides; per-film verdicts stay in `feedback/`.

## Tech map

Role: `main` | `secondary` | `plumbing` · Use: `default` (every film) | `heavy` (4+) | `repeat` (2–3) | `one-off` (1) | `trial` (0) | `retired` · Refs: ≤3 best IDs (`+` if more). One row = one selectable choice.

| Area | Tech | Role | Use | For | Refs | Guide |
|---|---|---|---|---|---|---|
| Visual | Canvas2D (HTML/JS+Puppeteer) | main | repeat | 2D motion, UI, text, deterministic frames | 005, 007 | technology-notes.md |
| Visual | Bloodshot (`film.blood`) | main | repeat | GPU vector/layer scenes, fast render | 006, 002 | bloodshot-notes.md |
| Visual | Metal / MSL shaders | secondary | one-off | custom GPU FX inside Bloodshot | 006 | bloodshot-notes.md |
| Audio | `sound.py` (numpy/scipy/sf) | secondary | heavy | procedural SFX, synth music, mix/duck | 005, 007 + | technology-notes.md |
| Voice | Silero TTS (`v5_ru`) | secondary | default | Russian VO (personal CC BY-NC-SA) | all | technology-notes.md |
| Assets | Nano Banana 3 + Vision keying | secondary | trial | paid raster art + clean alpha cutouts | — | generative-assets-notes.md |
| Assets | Local / bundled fonts | plumbing | default | RU/UI type (`fonts/` for custom) | 007 + | technology-notes.md |
| Post | FFmpeg 6 | plumbing | default | H.264/AAC encode, loudnorm, cover/thumb | all | technology-notes.md |

## Proven combos

- `Canvas2D + sound.py + Silero` — default for 2D/UI/text/character scenes (`005`, `007`).
- `Bloodshot + MSL + sound.py + Silero` — GPU vector/shader-led pieces (`006`; without MSL: `002`).

## Owner preferences

Record ONLY explicit owner likes, dislikes, or reference callouts (never infer from plot/joke ratings). Replace superseded lines in place. Format: `- [like|avoid|ref] <tech/combo> — <owner's point> (<id|chat>, YYYY-MM-DD)`.

- (none yet — add when the owner states a tech, style, or stack preference)
