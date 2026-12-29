# Playbook

How a film gets made here.

## Rules
- Read `AGENTS.md` and the film's `feedback/<id>-<slug>.md` first.
- No default wholesome or feel-good turn — it reads cheap. Follow the meme's register; dark or bleak is fine when the meme is. No low-hanging jokes. (A film the owner explicitly asks to be wholesome follows the brief — the owner's word overrides this default.)
- Every film: animated people and action; readable on mute; correct meme dates (1 January).
- Format: 1080×1920 vertical, or 1920×1080 horizontal when the film is a desktop greeting; 30 fps, 26–30 s, H.264 High yuv420p + AAC 48 kHz stereo + faststart, cover = frame 0; thumb 540×960 (or 960×540 horizontal), ≤80 KB.

## Process
1. **Thinker brief** (Fable 5.2): concept, plot, script, look, sound, voice, route → accepted `decisions` + `script`.
2. **Probe** the host (`technology-notes.md`): headless Canvas JPEG, fonts, Silero, FFmpeg.
3. **Code-designer brief** (Fable 5.2): design spec + design-only code — constants, tables, geometry, recipes, DSP; never a whole program.
4. **Build** mechanically: `film.html`, `film.js`, `sound.py`, voices, `voice.csv`; review stills before the full render.
5. **QA**: every gate in `technology-notes.md`, key stills, decoded mp4.
6. **Publish**: `videos/NNN-slug/`, catalog entry, `sync_readme.py`, NOTES entry, commit + push, release `vNNN-slug` (mp4, cover, voice tar), vault copies.
7. **Feedback**: rewrite the owner's verdict minimally in `feedback/NNN-slug.md`; a rejected film moves to `drafts/NNN-slug/` (out of catalog, release removed).

## Notes
- Small changes can be done directly without a relay when the owner asks.
- Recurring friction → `correction.md`.
- Files: `AGENTS.md` (rules) · `playbook.md` (this) · `technology-notes.md` (per-tool notes) · `NOTES.md` (log) · `feedback/` · `correction.md` · `drafts/`.
