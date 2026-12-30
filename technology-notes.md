# Technology notes

Tool and language notes — like platform notes. Append findings under the matching section; fix a wrong note in place.

## Bloodshot
- Repo `anomalyco/bloodshot` `dev` (31 Dec 2026 @ `b5e6d4b`), targets Blood 0.0.23. Local clone `~/Documents/bloodshot-film`. Prebuilt CLI: macOS arm64 (15+) and Linux x86_64 — works on the current arm64 Mac (2026-12-29: `./scripts/bloodshot verify probe_vertical` CLEAN, 90 frames, 64 ms); unavailable on the earlier Intel host. Reference films in repo: `videos/001-next-please/film.blood`, `videos/002-ticket-a001/film.blood`.
- Commands: `./scripts/bloodshot setup | verify NAME | render NAME out.mp4 --backend ffmpeg --crf 14..17 | qa --frames DIR --fps 30 --audio decoded.wav`.
- Vertical: set `Scene.spec` to `CanvasSpec { width_px: EvenPx(1080), height_px: EvenPx(1920), fps: Fps(30), scale: BackingScale.OneX, shutter_samples: SubSamples(1), shutter_deg: ShutterDeg(0), .. }`. Never pass `--preset master|master-10bit|social-x|twitter|web-vp9|draft|previs` (forces 1920×1080@60 or drops audio).
- Shader: `CustomShaderSpec { id, name, entry, msl, data_map }` in a `ShaderTable`; entry `kernel void NAME(device half4 *img [[buffer(0)]], constant BmCustomUni &u [[buffer(1)]], texture2d<float, access::read> map [[texture(0)]], uint2 gid [[thread_position_in_grid]])`; guard `gx>=u.w||gy>=u.h`; `u.w,u.h,u.time_s,u.params[16]`.
- Text: `register_font_file` / `register_font_face` + `FontSpec { slot, spec }`; `.ttc` → `spec` is the PostScript name only; PT Sans Narrow Bold + PT Mono Bold verified with Cyrillic.
- Sound: `MixGraph` (`add_voice`, `add_music`, `foley.chime/.sweep`, reverb, `target_lufs`, `max_dbtp`, `bounce_report`); `read_wav` for Silero WAVs; `AudioClip.single(WAV)`.
- Gates: audio −24..−12 LUFS, true peak ≤ −1.0 dBTP, 0 clipped, first/last 20 ms < −45 dBFS; ≤3 flashes/s. `verify` clean ≠ `qa` clean — run `qa` on the decoded mp4.
- Gotchas: `?` on every fallible call; `let` immutable; strict numeric types (`f32`/`f64` suffixes); TTC font errors appear only at render (`--still` first); audio builds even for `--help`.
- Still/clip media in 2D films: upload RGBA8 assets (`Scene.images`, 1-based slots) and draw with `Stage.image(slot, rect, alpha)` / `Stage.image_clipped`; `Stage.video_clipped` or `VideoSource.plate` for clips; layers, `LayerTransform` and effects apply to images too. Project CLI has `track`, `pin`, `occluder`, `clone`. Docs checked at b5e6d4b, not yet used in a film.

## Blood
- Target 0.0.23. `let` immutable, `mut` only on mutable params; `fails { bloodshot.Error }` + `?`; qualified literals `bloodshot.EvenPx/Fps/...`; numeric literals need suffixes where ambiguous.
- Film at `src/examples/<group>/<name>.blood`, namespace `bloodshot.<name>`; outputs under `target/<name>_data/`; `main()`: `provide { bloodshot.FilmHost } { try { bloodshot.run_cli(scene()?) } catch { … } }`.
- Boilerplate to copy: `rain_on_moon.blood` (629 lines: MSL, MixGraph, Painter, Scene, main); probe `src/examples/studies/probe_vertical.blood`.

## Canvas2D — headless Chrome + puppeteer-core (003, 004)
- `film.html` (`<canvas id="c" width="1080" height="1920">`) + `film.js` defining `window.renderAt(t)` (seconds); draws `t=0` on load; no `Math.random`, seeded PRNG.
- Render via puppeteer-core: viewport 1080×1920, deviceScaleFactor 1; per frame `window.renderAt(t)` then `canvas.toDataURL('image/jpeg', 0.95)` → `%04d.jpg`. Stills for key beats first; full 900-frame run ~134 ms/frame on the current host (load-dependent).
- Speed: pre-render static sprites (backdrop, tree, glows, grain, settled confetti); avoid per-frame pixel loops; static grain (not animated) is smaller and faster.
- Glyphs: draw ★ ✓ ₽ (and any symbol outside the font) as paths; text width: measure and shrink to `maxW`, never below class min.
- Camera: world via `sx=540+(x-cx)*s, sy=960+(y-cy)*s` + rotation about (540,960); screen overlays (clock, bubbles, stamps, cards) unaffected. Lock final frames (clamp t at 29.60) for identical tail.
- Check stills at 390 px wide for mute readability.
- Horizontal 16:9 (1920×1080, 780 frames = 26.000 s; 2026-12-29): same `film.html`/`film.js`; viewport 1920×1080; room/room-group matrix + screen-space bubbles; 24 ms/frame ≈ 19 s for 780 frames on the current host. Free zones x 60–640 / 1280–1860, y 60–470 (pre-flip) and 560–1030 (post); stills checked at 480 px wide; cover 1920×1080 PNG, thumb 960×540 ≤80 KB.
- Windows host (2026-12-30, 007): Chrome `C:\Program Files\Google\Chrome\Application\chrome.exe`, puppeteer-core from the portfolio `node_modules`; local `file://` fonts and images need `--allow-file-access-from-files`; no PT Sans Narrow/PT Mono installed — download the TTFs and load by local `@font-face`; viewport 1920×1080; 900 frames in 56–85 s (62–83 ms/frame). Embed small logos/PNGs as base64 data URIs (no async load) and gate readiness on their decode.
- Determinism: pre-rasterise large text (e.g. 200+ px year) into a layer once after `document.fonts.ready` — otherwise Skia glyph-cache AA differs by render order (41 px × 1/255).
- Text painted on a moving body (loader flank/name/logo) must be drawn inside the same save/translate/rotate/scale block as the body; if it sits near the rock pivot it moves <1 px while the cab moves 3 px and reads as static (drive-in bob 0.9 px, rock 0.8°). Put it higher on the body or accept the read.
- Hat vs eyebrow draw order: beanie drawn before brows lets brows show through the hat — draw hats after the eyes/brows loop.

## Silero TTS
- `torch.hub.load(repo_or_dir='snakers4/silero-models', model='silero_tts', language='ru', speaker='v5_ru', trust_repo=True)`; cached v5_ru.pt (~145 MB); torch 2.2.2 / 2.16.0 CPU; 48 kHz mono; `model.apply_tts(text=..., speaker=..., sample_rate=48000)` or `ssml_text='<speak><prosody rate="fast">…</prosody></speak>'` (~1.2× faster).
- Fresh venv also needs `omegaconf` (`uv pip install ... torch omegaconf`): without it `torch.hub.load` fails `ModuleNotFoundError: omegaconf`. Cold load incl. the ~139 MB `v5_ru.pt` download ≈ 20 s; `model.speakers` is a list of strings; all five voices incl. `baya` work (2026-12-29).
- Russian v5_6_ru voices: `aidar` (m), `baya` (f), `kseniya` (f), `eugene` (m), `xenia` (f). ~0.4–0.6 s per phrase warm; loading 2–6 s warm (cold with download ~20 s).
- Fit a line: plain if trimmed speech ≤ slot → SSML fast → FFmpeg `atempo` ≤1.10 → start nudge ≤0.15 s. Trim at −40 dB below peak (+10 ms head / 30 ms tail); RMS-normalise ~−20 dBFS active, cap peak −7 dBFS.
- TTS quirks: write `госту` / `г+осту` (not `ГОСТ`); auto-stress is usually right — check `Госрасстрел`, `оливье`, `ипотека`, `наступившим`, `одиннадцатого`.
- Warmth: natural speed beats fast SSML — full stops and squeezing make lines sound sad/dry. Lift pitch+formants with a small resample ratio r (`asetrate 48000*r` → resample 48000 → `atempo 1/r`, length unchanged): male 1.05, baya 1.04, xenia 1.02; alternative `<speak><prosody pitch="high">TEXT</prosody></speak>`. Choose the take with the wider voiced-F0 range (P90−P10) and no metallic sound; favour exclamation/question endings. v5_6_ru accepts literal `+` stress marks. On Windows py3.13 `torch.hub` download can fail `SSLCertVerificationError: Missing Authority Key Identifier` — relax `VERIFY_X509_STRICT` for the download only.
- Licence: v5_6_ru CC BY-NC-SA 4.0 (personal non-monetised, credit in README); MIT alt `v5_cis_base` (29 ru speakers, manual `+` stress).
- English: local Kokoro‑82M (Apache 2.0, CPU, 54 voices) is the usual upgrade; Piper / Chatterbox (MIT) also local; cloud free tiers: ElevenLabs 10k credits/mo (non-commercial, attribution), Google Cloud TTS / Azure F0 monthly allowances.

## Python audio — numpy / scipy / soundfile
- `sound.py [voice_dir] [out.wav]`: numpy/scipy/soundfile only; reads `voice/L01.wav…`; writes 48 kHz stereo 30.000 s = 1,440,000 samples (PCM24, TPDF dither, forced-zero edges after dither).
- Synth: float64 buses; scipy Butterworth SOS, RBJ peaking biquads, `fftconvolve` reverb; per-cue deterministic seeds; sum buses → master.
- Voice chain: hp/lp + peaking EQ + `tanh(drive·x)/tanh(drive)`; intercom = bandpass 450–3200 Hz (order 4) → EQ → `tanh(2.2·x)` → bandpass; close = hp/lp + light drive, no intercom; send to room reverb.
- Intercom clicks on/off around lines (not L16 close); schedule off ≥ voice end + 0.02 s.
- Master: DC hp 22 Hz → static gain to −16.0 LUFS ±0.5 → 4× oversampled lookahead limiter, ceiling −1.8 dBTP (target ≤ −1.5) → verify; 0 clipped; strict zeros 0.000–0.180 s and 29.750–30.000 s.
- Verify: `ffmpeg -i mix.wav -filter_complex ebur128=peak=true -f null -`; decode the final mp4 and check edges/clipping/stereo correlation.
- Ducking is a dB depth, not an amplitude: `gain = 10**(depth_db * shape / 20)` where `shape` is 0..1. Multiplying the raw 0..1 shape as gain silently misses the intended depth (0.75 linear = −2.5 dB instead of −6 dB) while every loudness/clarity gate can still PASS — verify RMS under a line vs no duck before calibrating trims.
- Clarity margin: band 300–4000 Hz, voice RMS minus music+sfx+bed RMS inside each audible line window (target ≥7–9 dB). A big SFX reverb tail (star bell) can mask the line after it: duck that SFX (dry + sends + return) for the line window instead of dropping the whole music bus; log core margin and the literal one (own voice reverb counted) separately.
- FFmpeg encode of JPEG frames: full-range JPEG encodes as `yuvj420p(pc)` unless forced — always `-vf "scale=in_range=full:out_range=tv,format=yuv420p" -color_range tv` and check the stream says `yuv420p(tv)`.

## FFmpeg 6 (`~/.local/bin`; 6.0 here, 6.1.1 on the earlier host)
- Encode: `ffmpeg -framerate 30 -i frames/%04d.jpg -i mix.wav -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -level 4.2 -r 30 -frames:v 900 -c:a aac -b:a 256k -ar 48000 -ac 2 -movflags +faststart out.mp4` (~4 min for 900 frames; 30.000 s; 004 = 34 MB; 780 frames ≈ 19 s render + encode). Do NOT add `-shortest`: with AAC priming it drops the last video frame (780 → 779 at 26.000 s, seen 2026-12-29) — keep `-frames:v N` and check `-count_frames`.
- Loudness in ffmpeg: single-pass `loudnorm` undershoots on short clips (−19.1 LUFS when targeting −16) — use two-pass with `measured_*` + `linear=true`; follow it with `aformat=sample_rates=48000:channel_layouts=stereo` (not `aresample`).
- Check: `ffprobe` streams; `-count_frames` (900/780); `-f null -` full decode; `ebur128=peak=true`; raw luma scan `-vf scale=270:480,format=gray -f rawvideo`; `moov` before `mdat`. AAC decode adds priming (1,440,768 samples for 30 s) but edges stay zero.
- Cover: `ffmpeg -i frames/0000.jpg -frames:v 1 cover.png` (1080×1920 vertical; 1920×1080 horizontal PNG). Thumb: `sips -z 960 540 -s formatOptions 45` → 540×960 ≤80 KB vertical; horizontal `sips -z 540 960 ...` → 960×540 (or `ffmpeg -vf scale=960:540 -q:v 3`).
- `atempo` preserves pitch; use ≤1.10.

## macOS fonts / system
- Confirmed Cyrillic in Chrome: `PT Sans Narrow` 700, `PT Mono` 700, `Arial Black` 900; also Impact, DIN Condensed Bold, DIN Alternate Bold, Georgia, Helvetica Neue, Avenir Next. Files: `/System/Library/Fonts/Supplemental/PTSans.ttc`, `PTMono.ttc`.
- Current host (2026-12-29): macOS 27.2.1 arm64 (Apple A18 Pro, 6 CPUs, 8 GB); Chrome 159.0.8154.113; Node 24 + puppeteer-core 23.11.1 (under `~/Documents/vasyapym.io/portfolio/node_modules`, require by absolute path); Python 3.11 venv (numpy 2.4.6, scipy 1.17.1, soundfile 0.14.0, torch 2.16.0, omegaconf 2.4.0); ffmpeg 6.0; Bloodshot 0.1.1 works.

## Repo / git
- `.gitignore` drops `*.mp4 *.wav *.mov *.zip`: media goes to Releases (`vNNN-slug`: `<slug>.mp4`, `<slug>-cover.png`, `<slug>-voice.tar.gz`); only a draft MP4 is `git add -f` into `drafts/`.
- `catalog.json` newest first → `python3 scripts/sync_readme.py`; `thumb.jpg` 540×960 vertical or 960×540 horizontal, ≤80 KB; `voice.csv`: `id,speaker,processing,duration_ms,tts_text,caption,target_start_s,target_end_s`.
- Sources `videos/NNN-slug/`; drafts `drafts/NNN-slug/`; feedback `feedback/NNN-slug.md`.
