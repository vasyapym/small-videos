# small-videos
Short videos made in code and generated media (vertical and horizontal); sources are in `videos/NNN-slug/`; docs: [AGENTS.md](AGENTS.md), [playbook.md](playbook.md), [STACK.md](STACK.md), [technology-notes.md](technology-notes.md), [bloodshot-notes.md](bloodshot-notes.md), [generative-assets-notes.md](generative-assets-notes.md), [NOTES.md](NOTES.md), [feedback/](feedback/), [improve.md](improve.md).
<!-- CATALOG:START -->
| # | Title | Date | Dur | Watch | Source | Note |
|---:|:---|:---:|---:|:---|:---|:---|
| 009 | Не по сетке | 2027-01-01 | 30 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v009-ne-po-setke/ne-po-setke.mp4) · [thumb](videos/009-ne-po-setke/thumb.jpg) | [film.blood](videos/009-ne-po-setke/film.blood) | вертикаль · для Натальи |
| 008 | Тот же кадр | 2026-12-31 | 22 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v008-tot-zhe-kadr/tot-zhe-kadr.mp4) · [thumb](videos/008-tot-zhe-kadr/thumb.jpg) | [film.blood](videos/008-tot-zhe-kadr/film.blood) | вертикаль · для семьи |
| 007 | Главная деталь | 2026-12-30 | 30 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v007-glavnaya-detal/glavnaya-detal.mp4) · [thumb](videos/007-glavnaya-detal/thumb.jpg) | [film.html](videos/007-glavnaya-detal/film.html) | 16:9 · Трактородеталь Групп |
| 006 | Нерпа по делу | 2026-12-30 | 26 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v006-nerpa-2027/nerpa-2027.mp4) · [thumb](videos/006-nerpa-2027/thumb.jpg) | [film.blood](videos/006-nerpa-2027/film.blood) | вертикаль · для Катерины |
| 005 | Где верх? | 2026-12-29 | 33 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v005-gde-verh/gde-verh.mp4) · [thumb](videos/005-gde-verh/thumb.jpg) | [film.html](videos/005-gde-verh/film.html) | 16:9 · Службе поддержки и развития Битрикс24 |
| 004 | Вы проспали. | 2026-12-29 | 30 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v004-overslept/overslept.mp4) · [thumb](videos/004-overslept/thumb.jpg) | [film.html](videos/004-overslept/film.html) | 1 января 11:47 · доставка |
| 002 | Талон А001 | 2026-12-28 | 30 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v002-ticket-a001/ticket-a001.mp4) · [thumb](videos/002-ticket-a001/thumb.jpg) | [film.blood](videos/002-ticket-a001/film.blood) | 1 января 09:00 |
| 001 | Следующий. | 2026-12-27 | 29.5 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/v001-next-please/next-please.mp4) · [thumb](videos/001-next-please/thumb.jpg) | [film.blood](videos/001-next-please/film.blood) | архив |
<!-- CATALOG:END -->
1. **Add a video:** put the film source (`film.blood`, or `film.html` + its scripts), `thumb.jpg` (540×960 vertical or 960×540 horizontal JPEG, ≤80 KB) and `voice.csv` (voiced films) in `videos/NNN-slug/`; create GitHub release `vNNN-slug` with `<slug>.mp4`, `<slug>-cover.png` (and `<slug>-voice.tar.gz` when voiced).
2. Add one entry to `catalog.json`.
3. Run `python3 scripts/sync_readme.py`, then commit and push.

Voice (where used): Silero TTS, CC BY-NC-SA 4.0 (non-commercial).
