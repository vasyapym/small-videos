# Следующий. / Next, please

![cover](next-please-cover.png)

A 29.5-second vertical film (1080×1920, 30 fps) written in code with [Bloodshot](https://github.com/anomalyco/bloodshot), with a Russian voice by [Silero TTS](https://github.com/snakers4/silero-models). It is an Instagram Reel built on the December 2026 meme «Расстрел 1 января» — from the other side of window No. 1.

The object is a cardboard party-popper tube from frame 0: in the cold, dim light its spiral-wound inner wall reads as rifling and the foil rim as worn steel. A bored clerk runs the procedure through an intercom, counts down… and at 00:00:00 it fires — confetti. It was a New Year party popper all along. «С наступившим.» «Живите.» «Одиннадцатого — на работу.»

**Watch:** [next-please.mp4](next-please.mp4) — 1080×1920, 30 fps, 885 frames, 29.5 s, H.264/AAC with stereo sound. Frame 0 is designed to work as the cover ([next-please-cover.png](next-please-cover.png)); aim to post by 30 December.

## Script

| # | start | end | line |
|---|---|---|---|
| L01 | 0.20 | 1.045 | Следующий. |
| L02 | 1.50 | 3.613 | На расстрел? Встаньте ровно. |
| L03 | 4.30 | 5.261 | Патроны свои? |
| L04 | 6.30 | 8.229 | Понятно. Опять за счёт бюджета. |
| L05 | 8.90 | 11.206 | Подбородок ниже. Не улыбайтесь. |
| L06 | 11.80 | 12.748 | Ипотека есть? |
| L07 | 13.70 | 14.488 | Сочувствую. |
| L08 | 15.20 | 16.572 | Загадывайте желание. |
| L09 | 17.00 | 17.244 | Три. |
| L10 | 18.00 | 18.266 | Два. |
| — | 20.000 | — | BANG — cardboard pop; clock flips to 1 ЯНВАРЯ 2027 00:00:00 |
| L11 | 22.00 | 22.957 | С наступившим. |
| L12 | 24.30 | 24.932 | Живите. |
| L13 | 26.00 | 27.758 | Одиннадцатого — на работу. |

Light off 28.30; the clock rewinds over 28.40–28.90 to 31 ДЕКАБРЯ 23:59:40; end 29.50. Captions are hard on/off with the voice; L01 «Следующий.» is visible from frame 0 as the cover. Numerals 3 and 2 appear inside the hole for L09 and L10. Shield line from 21.00 to 28.30: «Выдано: хлопушка новогодняя, 1 шт.»

## How it works

- **Picture:** one full-frame Metal (MSL) shader draws everything: the tube (same geometry in both lights — foil rim, folded lip, spiral-wound kraft wall, closed far end), the cold/warm light change at 20.00 s and the light-off at 28.30 s, the clerk's gaze keyed to the voice cues, 141 analytic confetti pieces, and static garland bokeh. No 3D path tracing, no external textures.
- **Overlay:** PT Sans Narrow Bold captions and PT Mono Bold clock, registered from macOS system fonts; text drawn via Bloodshot's native text path.
- **Sound:** all sound is synthesized in Bloodshot except the voice — constant air bed, office hum (stops at 19.00), clock ticks, intercom clicks, a custom cardboard pop at 20.000, paper flutter, a distant bell, an original G-major celesta phrase choked by the light-switch clack at 28.30, and rewind ticks. Mastered to −16.5 LUFS, true peak −1.7 dBTP.
- **Voice:** Silero `v5_6_ru`, speaker `kseniya` (a complete `xenia` swap exists); a light intercom band on L01–L11 and L13, L12 «Живите.» left close and unfiltered. 13 processed 48 kHz mono WAVs are in `voice/kseniya/processed/`; timings in `voice/voice-table.md`.

**Voice credit:** Voice: Silero TTS, CC BY-NC-SA 4.0. This is a personal, non-monetised post; the model licence is non-commercial and share-alike (see [VOICE.md](VOICE.md)).

## Rebuild

Requires macOS on Apple Silicon with Xcode Command Line Tools (Metal), ffmpeg, Bloodshot 0.1.1 / Blood 0.0.23.

```sh
git clone --depth 1 --branch dev https://github.com/anomalyco/bloodshot
git clone --depth 1 https://github.com/vasyapym/next-please
cd bloodshot
./scripts/bloodshot setup
cp ../next-please/src/examples/studies/next_please.blood src/examples/studies/
mkdir -p target/next_please_data/voice/kseniya
cp -R ../next-please/voice/kseniya/processed target/next_please_data/voice/kseniya/
./scripts/bloodshot verify next_please
./scripts/bloodshot render next_please target/next_please_data/next_please.mp4 --backend ffmpeg --crf 15
```

## Files

- `next-please.mp4` — the final film, 1080×1920, 30 fps, 29.5 s
- `next-please-cover.png` — frame 0 (cover)
- `src/examples/studies/next_please.blood` — the complete film source (MSL shader, scoring, overlay, scene)
- `voice/kseniya/processed/L01.wav … L13.wav` — the 13 processed voice lines
- `voice/voice-table.md`, `voice/voice-table.csv` — measured timings, processing, peaks
- `VOICE.md` — voice details and licence
