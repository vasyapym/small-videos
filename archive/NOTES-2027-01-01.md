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

### 2026-12-31 — «Тот же кадр»

- 1080×1920, 22 s — вертикальное новогоднее поздравление семье: семейное фото становится живописной комнатой, искра-кисть облетает семью, Владик встаёт в рост и кладёт руку маме на плечо; вспышка, финал — два принта на стене с гирляндой и верёвкой, искра пишет «2027» и «С наступающим Новым 2027 годом!» — «Ваш Вася». Bloodshot (`film.blood`, MSL) + Python synth (`sound.py`) + FFmpeg; 660 frames, 1080×1920@30; без голоса (wordless, «В лесу родилась ёлочка»). Оценка 8/10.

### 2026-12-30 — «Главная деталь»

- 16:9, 30 s — новогоднее поздравление «Трактородеталь Групп»: Женя с табуретки почти дотягивается до верхушки, Игорь зовёт Сашу по рации, большой жёлтый погрузчик с крюком опускает звезду на ёлку; в финале «Главная деталь — это вы.» и общее «С Новым годом!». Canvas2D (`film.html`, `film.js` с логотипом на борту) + Python synth (`sound.py`) + Silero v5_6_ru (`eugene`, `xenia`, `aidar`, `baya`); 900 frames, 1920×1080@30. Оценка 9/10: принято после ревизии.

### 2026-12-30 — «Нерпа по делу»

- 1080×1920, 26 s — вертикальное новогоднее поздравление для Катерины: балтийская нерпа на замёрзшей Неве стирает 6 и сама становится 7 на льду; в финале «Кацярына, с наступающим Новым годом!». Bloodshot (`film.blood`) + MSL shader + Python synth (`sound.py`) + Silero v5_ru (`eugene`); 780 frames, 1080×1920@30. Оценка 8/10: в целом нормально, шутка неплохая.

### 2026-12-29 — «Где верх?»

- 16:9, 33 s — поздравление «Службе поддержки и развития Битрикс24» (ГК «Трактородеталь»): пятеро дают ИИ последнюю задачу 2026 года; ёлка приезжает вверх ногами («В задаче не указано, где у ёлки верх»), «Переверни» переворачивает офис; в финале голоса называют службу и компанию. Canvas2D (`film.html`, `film.js`) + Python synth (`sound.py`) + Silero v5_6_ru (`aidar`, `baya`, `kseniya`, `eugene`); 990 frames, 1920×1080@30.
