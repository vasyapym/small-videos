# Technology notes

Host and pipeline facts for films here. Fix a wrong note in place.

## Host (2026-12-29)
- macOS 13 Intel x86_64, 4 cores, 8 GB; Google Chrome 159; Node; ffmpeg 6.1.1.
- Python 3.11 venv: numpy 1.26.4, scipy 1.17.1, soundfile 0.14.0, torch 2.2.2.
- Bloodshot: not installed; prebuilt CLI is macOS arm64 / Linux x86_64 only.

## Picture — Canvas2D
- `videos/NNN-slug/film.html` + `film.js`; `film.js` defines `window.renderAt(t)` (seconds) and draws `t=0` on load. Deterministic; seeded PRNG; no `Math.random`.
- 1080×1920, 30 fps, 900 frames = 30.00 s. Headless Chrome + puppeteer-core: stills for key beats, then `frames/%04d.jpg`; ~134 ms/frame on this host.
- Fonts confirmed: «PT Sans Narrow» 700, «PT Mono» 700, «Arial Black» 900. Draw ★ ✓ ₽ as paths.
- Safe zone x 90..930, y 250..1460; one speech bubble at a time; cover = frame 0; final lock from 29.60 s.

## Audio
- `videos/NNN-slug/sound.py [voice_dir] [out.wav]`: numpy/scipy/soundfile only; reads `voice/L01.wav…`; writes 48 kHz stereo, 30.000 s (1,440,000 samples).
- Silero `v5_6_ru` via `torch.hub` (`snakers4/silero-models`, ru, `v5_ru`), speakers `eugene`, `aidar`, `kseniya`; 48 kHz mono. Plain, or SSML `rate="fast"` (~1.2×) + FFmpeg `atempo` ≤1.10 to fit; trim −40 dB below peak.
- Master: −16.0 LUFS ±0.5, true peak ≤ −1.5 dBTP, 0 clipped; strict zeros 0.000–0.180 s and 29.750–30.000 s; measure with `ffmpeg -filter_complex ebur128=peak=true`.
- Voice credit: Silero TTS, CC BY-NC-SA 4.0 (personal, non-monetised).

## Encode / QA
- `ffmpeg -framerate 30 -i frames/%04d.jpg -i mix.wav -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -level 4.2 -r 30 -frames:v 900 -c:a aac -b:a 256k -ar 48000 -ac 2 -movflags +faststart -shortest out.mp4` (~4 min; 34 MB for 004).
- Check: 900 frames / 30.000 s; `moov` before `mdat`; full decode; LUFS/TP; silent edges; luma scan (≤3 flashes/s); final lock. Cover = frame 0 PNG 1080×1920; thumb `sips -z 960 540 -s formatOptions 45` ≈77 KB (≤80 KB).
- Usual bug spots: IK bend signs, pose tables, draw order, prop overlaps (bowl/receipt), feet on floor, text wider than its box (fit-to-width).

## Repo
- `.gitignore` drops `*.mp4 *.wav *.mov *.zip`: media goes to Releases (`vNNN-slug`: `<slug>.mp4`, `<slug>-cover.png`, `<slug>-voice.tar.gz`); force-add only into `drafts/`.
- `catalog.json` newest first; `python3 scripts/sync_readme.py`; `thumb.jpg` 540×960 ≤80 KB; `voice.csv`: `id,speaker,processing,duration_ms,tts_text,caption,target_start_s,target_end_s`.
- Sources `videos/NNN-slug/`; drafts `drafts/NNN-slug/`; feedback `feedback/NNN-slug.md`.
