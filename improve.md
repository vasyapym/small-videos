# Improve the workflow

This repo will hold many videos. Refine it as you work so each film goes smoother than the last — without adding complexity or bloat.

Most agents working here are smaller models. Prefer small, obvious, verified improvements over clever redesigns.

## Do without asking

Make these improvements directly, commit, and push as you go:

- **Tool guides (`technology-notes.md`, `bloodshot-notes.md`, `generative-assets-notes.md`)** — highest cumulative value. Add or update verified gotchas, working commands, safe parameter ranges, host quirks, shader/audio/TTS recipes, and QA checks learned during a real build.
- **Small doc fixes (`playbook.md`, `STACK.md`, `AGENTS.md`, `feedback/README.md`)** — fix wrong or outdated lines, clarify a step you just tripped over, remove superseded text, and update `STACK.md` per `playbook.md` rules.
- **Light upkeep** — fix broken links or typos; trim notes that no longer match how the repo works.
- **Raising a doc cap** (`STACK.md`, `NOTES.md`, `humour.md`, `humour-examples.md`): if trimming still needs room, raise the cap constant in `scripts/sync_readme.py` for STACK/NOTES or the cap in the humour file's own header, then report which cap, old → new, and why in your 1-line report.

## Ask the owner first

Stop and ask before making any change that is structural or a bit dramatic:

- Changing the film-making process, brief flow, or roles in `playbook.md`.
- Changing video format, quality gates, file naming, release layout, or folder structure (e.g., moving root docs).
- Adding new core docs, scripts, automated checks, ledgers, or workflow conventions.
- Changing `scripts/sync_readme.py` behavior beyond a tiny bug or link fix.
- Changing or loosening a settled rule (tone default, paid generation gate, orchestrate skill lock, minimal feedback style).
- Broadly rewriting an existing doc when a targeted edit would do.

When unsure whether a change is too dramatic, treat it as dramatic: finish your current task, mention the idea in 1–2 lines to the owner, and wait.

## Where notes belong

- **Tool facts, commands, limits, recipes, QA checks** → the matching guide (`technology-notes.md`, `bloodshot-notes.md`, or `generative-assets-notes.md`).
- **Selectable tools, proven combos, explicit owner tech preferences** → `STACK.md` (stay within its 4,096 B cap).
- **Step-by-step film process** → `playbook.md`.
- **Repo-wide rules** → `AGENTS.md` (keep tiny).
- **Humour craft and examples** → `humour.md` (tighten from the owner's verified verdicts, within the cap in its header); `humour-examples.md` is owner-led: add, replace or drop entries only on his word.
- **Per-film log and verdict** → `NOTES.md` and `feedback/<id>-<slug>.md`. Do not leave reusable tool lessons buried only inside a film folder or `NOTES.md`.

## Keep it light

- **Verified reality only.** Record what you actually ran or observed — never guesses, theory, or hypothetical advice.
- **One film's quirk stays local.** Only promote a lesson to shared docs if it helps future films.
- **Edit in place; do not append diaries.** Update the existing section or bullet instead of adding dated addenda. If a new fact replaces an old one, delete the old line.
- **Fix the source, not a warning.** If an error came from stale or conflicting text in a doc, fix that line instead of stacking a new warning below it.
- **Merge and prune as you add.** Before adding a bullet, check if the topic is already covered and merge cleanly. If a guide starts feeling messy or oversized, tell the owner and ask before doing a major reorganization.
- **Keep `AGENTS.md` small.** Tool-specific details belong in that tool's guide, never in `AGENTS.md`.

## Landing an improvement

- Keep workflow edits small and clean — in their own commit when unrelated to a single film, or alongside the film's doc updates when discovered during a build.
- Run `python3 scripts/sync_readme.py` if you touched `STACK.md`, `NOTES.md`, or README links.
- Never edit the orchestrate skill (`~/Documents/orchestrate` / `~/.config/opencode/skills/orchestrate`); workflow fixes belong in this repo's docs only.
- Mention any autonomous doc improvement in 1 line in your reply to the owner so nothing changes silently.
