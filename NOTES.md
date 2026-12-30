# Notes

## Standing rules

- Animated people and action/events in every film.
- Understandable muted and without meme knowledge: labels on screen, speech bubbles, no abstract imagery.
- Respect meme facts and dates: the «расстрел» is 1 January, not New Year's Eve.
- Docs minimal; repo scales to hundreds of videos: text, thumbs and `voice.csv` in git, MP4/cover/voice in Releases.
- Creative model decides; two briefs per round — thinker, then design-only code designer.
- Silero voice: personal, non-monetised, credited CC BY-NC-SA 4.0.
- Before touching a video, read `AGENTS.md` and its `feedback/<id>-<slug>.md`.
- Workflow fixes go into this repo's docs — never edit the orchestrate skill (owner, 2026-12-29).

## Log

Newest first; quotes are the owner verbatim.

### 2026-12-30 — «Нерпа по делу»

- 1080×1920, 26 s — вертикальное новогоднее поздравление для Катерины: балтийская нерпа на замёрзшей Неве стирает 6 и сама становится 7 на льду; в финале «Кацярына, с наступающим Новым годом!». Bloodshot (`film.blood`) + MSL shader + Python synth (`sound.py`) + Silero v5_ru (`eugene`); 780 frames, 1080×1920@30. Оценка 6/10: нормально, но смысл и шутка не заходят.

### 2026-12-29 — «Где верх?»

- 16:9, 33 s — поздравление «Службе поддержки и развития Битрикс24» (ГК «Трактородеталь»): пятеро дают ИИ последнюю задачу 2026 года; ёлка приезжает вверх ногами («В задаче не указано, где у ёлки верх»), «Переверни» переворачивает офис; в финале голоса называют службу и компанию. Canvas2D (`film.html`, `film.js`) + Python synth (`sound.py`) + Silero v5_6_ru (`aidar`, `baya`, `kseniya`, `eugene`); 990 frames, 1920×1080@30.

### 2026-12-29 — «Вы проспали.»

- 1 января 11:47 — доставка Госрасстрела на дом: курьер в бахилах, окно № 1 на планшете, фото 3×4, ипотека, тройная хлопушка, конфетти, веник и 499 ₽, «Живите. Одиннадцатого — на работу.». Canvas2D (`film.html`, `film.js`) + Python synth (`sound.py`) + Silero v5_6_ru (`eugene`, `aidar`, `kseniya`); 30 s, 1080×1920@30.

### 2026-12-29 — draft archive

- «"Гадание на валенке" - remove this video and its files from small-viedos repo. or rather create an archive of drafts and put it there»
- Film 003 moved out of the collection: `drafts/003-valenok/` holds its source, thumb, voice.csv and the release assets (MP4, cover, voice tar); `videos/003-valenok/` and release `v003-valenok` are gone.

### 2026-12-29 — «Гадание на валенке»

- «i want you to come up with a new video. new idea, etc.»
- Film 003: 1 января, 10:00 — святочное гадание: валенок летит за ворота, «Ой!», возврат («Ваш?»), второй бросок — «Вы это нарочно?», «Суженый!», «Я?», «Я же говорила!». Холст + JS (`film.html`, `film.js`) и синтез звука на Python (`sound.py`), голос Silero v5_ru.

### 2026-12-28 — «Талон А001»

- «second output is from smarter model. so let's do as it says»

### 2026-12-27 — round 2

- «i want this public repository to be scalable, i.e. dozens, maybe hundreds of videos will be created like this»
- «also "расстрел" is planned for 1 january, not on new year's eve. so the concept is wrong»
- «text for docs should be very minimal. there will be added many videos»
- «let's make this public repo a repo for small videos like this. and record somewhere my notes too - for overall consideration»
- «proceed with this project the same workflow. new round. i want there to be animated people there. some action. it is not understandable as of now. people like mostly if there some action / events which has to do with people (even if it is just walking around»
