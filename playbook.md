# Playbook

How a film gets made here.

## Rules
- Read `AGENTS.md`, `STACK.md`, and (when revising or referencing a past film) the film's `feedback/<id>-<slug>.md` first. Open deep tool guides (`technology-notes.md`, `bloodshot-notes.md`, `generative-assets-notes.md`) only for the stack you choose — do not scan `archive/`, all `feedback/`, or `videos/*/` to discover tech history.
- No default wholesome or feel-good turn — it reads cheap. Follow the meme's register; dark or bleak is fine when the meme is. No low-hanging jokes. (A film the owner explicitly asks to be wholesome follows the brief — the owner's word overrides this default.)
- Comic films: settle the joke before the look. Craft, pitfalls and diagnosis: `humour.md`; the owner's good/bad bank: `humour-examples.md`. Paste both whole into every concept-scouting or thinker brief and every joke-fix revision brief (relays have no repo access); pitches come back in the `humour.md` pitch format.
- Every film: animated people and action; readable on mute; correct meme dates (1 January).
- Format: 1080×1920 vertical, or 1920×1080 horizontal when the film is a desktop greeting; 30 fps, 26–30 s, H.264 High yuv420p + AAC 48 kHz stereo + faststart, cover = frame 0; thumb 540×960 (or 960×540 horizontal), ≤80 KB.

## Process
1. **Thinker brief** (Fable 5.2): concept, plot, script, look, sound, voice, route → accepted `decisions` + `script`. Check `STACK.md` for available technologies, proven combos, and explicit owner preferences before choosing a stack.
2. **Probe** the host (`technology-notes.md`; Bloodshot: follow "Keeping current" in `bloodshot-notes.md` against `~/Documents/bloodshot-film`): headless Canvas JPEG, fonts, Silero, FFmpeg.
3. **Code-designer brief** (Fable 5.2): design spec + design-only code — constants, tables, geometry, recipes, DSP; never a whole program.
4. **Build** mechanically: `film.html`, `film.js`, `sound.py`, voices, `voice.csv`; review stills before the full render.
5. **QA**: every gate in `technology-notes.md`, key stills, decoded mp4.
6. **Publish**: `videos/NNN-slug/`, catalog entry, `sync_readme.py`, NOTES entry, commit + push, release `vNNN-slug` (mp4, cover; voice tar when voiced), vault copies. Record a 1-line `Stack:` summary in `feedback/<id>-<slug>.md` (`Stack: main: ... | secondary: ... | plumbing: ...`). Update `STACK.md` only when a film adds a new selectable tech/combo, crosses a `Use` tier (`trial→one-off→repeat→heavy` or `retired`), beats an existing ref (max 3), or logs a new owner preference; `python3 scripts/sync_readme.py` enforces its 4,096 B cap.
7. **Feedback**: rewrite the owner's verdict minimally in `feedback/NNN-slug.md`; a rejected film moves to `drafts/NNN-slug/` (out of catalog, release removed). If the owner explicitly praises, rejects, or calls out a tech, effect, voice, or stack as reference (in feedback or chat), add or replace one bullet in `STACK.md` → `## Owner preferences`. Never infer tech taste from story/joke scores. Compact `STACK.md` before hitting 4,096 B in this order: move out how-to prose → drop unreferenced `retired` rows → trim `Refs` to ≤3 → merge overlapping preferences → group plumbing variants; ask the owner before raising the cap.

## Notes
- Small changes can be done directly without a relay when the owner asks.
- Workflow refinement & cumulative notes → `improve.md`.
- **Revision round** (owner critique of a finished cut): one Creative reviser brief carries the owner's notes verbatim, the current specs/scripts, and the measured voice log; it returns revised decisions + full script + `visual-deltas` + `audio-deltas` (design-only tables, not programs). Patch the build mechanically; a further design brief only if the reviser says so. Two models on the same brief can be compared and one chosen.
- **Split design**: when one code-designer brief is too heavy, split into two parallel design briefs — visual (spec/scene/cast/loader/props/motion) and audio (spec/voice/music/sfx) — sharing the measured `voice_log.json` → `TALK` contract fixed before they start.
- **TTS overrun**: if a line cannot fit its window at max atempo (≤1.04), measure shorter wordings with the same voice/take and pick the fullest that fits; update the caption to match; never exceed the atempo cap or move picture/SFX contacts.
- **Repaint bugs**: text on a moving body goes inside the body's transform; hats draw after brows; check stills at the critical moments before the full render.
- Files: `AGENTS.md` (rules) · `playbook.md` (this) · `humour.md` (comic craft, LLM pitfalls, diagnosis; cap in header) · `humour-examples.md` (owner's good/bad bank; cap in header) · `STACK.md` (bounded tech map by job/role/usage, proven combos, explicit owner tech preferences; ≤4,096 B cap) · `technology-notes.md` (per-tool notes) · `bloodshot-notes.md` (Bloodshot API + gotchas) · `generative-assets-notes.md` (photo → painted asset kit) · `NOTES.md` (log) · `feedback/` · `improve.md` (workflow refinement) · `drafts/`.
