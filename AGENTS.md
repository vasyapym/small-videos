# AGENTS.md
Feedback for every video.
- Do not turn it into something wholesome or feel-good by default — it reads as cheap.
- Follow the meme's own tone: dark or bleak is fine when the meme is.
- Read `feedback/<id>-<slug>.md` before touching a film.
- Keep feedback minimal and well written — the owner's verdict, never raw notes.
- When the owner explicitly states a tech, style, or stack like/dislike/reference (in chat or feedback), record or update it in `STACK.md` — never infer tech taste from plot/joke ratings.
- Image/video generation via the `opencode` provider is paid (separate from the opencode-go subscription): check model prices, ask the owner before a generation run, reuse saved raw images in `_work/` where possible (`generative-assets-notes.md`).
- How we work: `playbook.md` · jokes — craft, LLM pitfalls, diagnosis (read before concept or joke work): `humour.md` (owner's good/bad examples: `humour-examples.md`) · tech map & owner preferences (read before picking tools): `STACK.md` · deep tool guides (open only for chosen tech): `technology-notes.md` (Bloodshot: `bloodshot-notes.md`; generative assets: `generative-assets-notes.md`) · workflow refinement: `improve.md`.
## Improve the workflow
- Refine this repo as you work so future videos go smoother without bloating the docs (`improve.md`).
- **Do without asking:** small, verified, cumulative improvements — especially tool findings, fixes, recipes, and gotchas in `technology-notes.md`, `bloodshot-notes.md`, and `generative-assets-notes.md`, plus minor clarifications or stale-text cleanup in existing docs. You may raise a doc cap when needed (report which cap, old → new, and why). Commit, push, and mention the change in 1 line.
- **Ask the owner first:** anything dramatic or structural — process or format changes, folder/layout changes, new core docs/scripts/checks, broad rewrites, or overriding settled rules.
- Keep it simple and text minimal — edit in place instead of piling on notes. Workflow fixes go into this repo's docs, never into the orchestrate skill (`~/Documents/orchestrate` / `~/.config/opencode/skills/orchestrate`; owner, 2026-12-29).
