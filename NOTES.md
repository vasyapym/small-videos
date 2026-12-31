# Notes

Retire this file when an update takes it past 4 KB (4,096 bytes): move it to `archive/NOTES-YYYY-MM-DD.md` (append `-2`, `-3` if that file exists), using that day's date, and start a new `NOTES.md` with the standing rules copied unchanged and the three newest entries. Read the archive only when asked.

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

### 2027-01-01 — «Не по сетке»

- 1080×1920, 30 s — вертикальное новогоднее поздравление для Натальи: Кот-дизайнер верстает открытку строго по сетке, «7» приносит огоньки и мандаринки, после холодной «ровной» сетки появляется тепло без линейки; в финале «Наталья, с новым 2027 годом!» и «И побольше огоньков да мандаринок!». Bloodshot (`film.blood`, MSL) + Python synth (`sound.py`) + Silero v5_ru (`xenia`, `aidar`, CC BY-NC-SA 4.0) + FFmpeg; 900 frames, 1080×1920@30. Оценка 8.5/10: реализация хороша, шутка не заходит, но нормально.

### 2026-12-31 — «Тот же кадр»

- 1080×1920, 22 s — вертикальное новогоднее поздравление семье: семейное фото становится живописной комнатой, искра-кисть облетает семью, Владик встаёт в рост и кладёт руку маме на плечо; вспышка, финал — два принта на стене с гирляндой и верёвкой, искра пишет «2027» и «С наступающим Новым 2027 годом!» — «Ваш Вася». Bloodshot (`film.blood`, MSL) + Python synth (`sound.py`) + FFmpeg; 660 frames, 1080×1920@30; без голоса (wordless, «В лесу родилась ёлочка»). Оценка 8/10.

### 2026-12-30 — «Главная деталь»

- 16:9, 30 s — новогоднее поздравление «Трактородеталь Групп»: Женя с табуретки почти дотягивается до верхушки, Игорь зовёт Сашу по рации, большой жёлтый погрузчик с крюком опускает звезду на ёлку; в финале «Главная деталь — это вы.» и общее «С Новым годом!». Canvas2D (`film.html`, `film.js` с логотипом на борту) + Python synth (`sound.py`) + Silero v5_6_ru (`eugene`, `xenia`, `aidar`, `baya`); 900 frames, 1920×1080@30. Оценка 9/10: принято после ревизии.
