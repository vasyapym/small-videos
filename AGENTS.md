# AGENTS.md

Feedback for every video.

- Do not turn it into something wholesome or feel-good by default — it reads as cheap.
- Follow the meme's own tone: dark or bleak is fine when the meme is.
- Read `feedback/<id>-<slug>.md` before touching a film.
- Keep feedback minimal and well written — the owner's verdict, never raw notes.
- When the owner explicitly states a tech, style, or stack like/dislike/reference (in chat or feedback), record or update it in `STACK.md` — never infer tech taste from plot/joke ratings.
- How we work: `playbook.md` · tech map & owner preferences (read before picking tools): `STACK.md` · deep tool guides (open only for chosen tech): `technology-notes.md` (Bloodshot: `bloodshot-notes.md`; generative assets: `generative-assets-notes.md`) · recurring bugs: `correction.md`.

## Improve the workflow
- Actively improve this repo as you work: it exists to make agents effective and efficient. Notice friction or a better way? Fix it — correct, commit, push as you go. Lasting improvements: `correction.md` (whole).
- Workflow fixes go into this repo's docs (`AGENTS.md`, `playbook.md`, `technology-notes.md`) — never edit the orchestrate skill (`~/Documents/orchestrate` / `~/.config/opencode/skills/orchestrate`); the owner keeps it untouched (owner, 2026-12-29).
- Keep it simple — more complications, more points of failure. Keep text minimal; if you raise a doc budget, tell the user which doc.
- Image/video generation via the `opencode` provider is paid (separate from the opencode-go subscription): check model prices, ask the owner before a generation run, reuse saved raw images in `_work/` where possible (`generative-assets-notes.md`).
