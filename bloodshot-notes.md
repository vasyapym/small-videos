# Bloodshot notes

Verified on CLI **0.1.1** / repo dev **b5e6d4b** (2026-12-31, macOS arm64); targets Blood 0.0.23. Source clone `~/Documents/bloodshot-film`. Prebuilt CLI macOS arm64 (15+) and Linux x86_64; unavailable on Intel Macs. Reusable probe film (canvas, RGBA image layers, LayerTransform, MSL shader + data map, Cyrillic faces, MixGraph WAV): task probe `probe_family_ny.blood`.
Reference films in repo: `videos/001-next-please/film.blood`, `videos/002-ticket-a001/film.blood`. Generic boilerplate: `rain_on_moon.blood`; `probe_vertical.blood` predates the `StyledTextSpec` change (see Gotchas).

## Keeping current (read before any Bloodshot session)
- Bloodshot and Blood are pre-1.0 (no backward compatibility before 1.0) and change often. Treat the verified pin above as a starting point, not the truth.
- Start of every Bloodshot session/task: `cd ~/Documents/bloodshot-film && git fetch origin dev && git log --oneline -1 HEAD..origin/dev`; fast-forward when the tree is clean and note the new commits. Re-read `skills/bloodshot/SKILL.md`, the matching `skills/bloodshot/references/*.md` and `docs/`; verify any type/signature taken from these notes in the source (`grep`) or a small probe render.
- If an API, signature or behaviour changed, fix these notes in place and update the verified pin; never leave a contradiction. If a section grows large, split it into its own doc and link it from `technology-notes.md`.
- Checked 2026-12-31: upstream dev moved `b5e6d4b` → `03a11b0` (5 commits: SVG project import, MP4 audio guard, wgpu/vulkan AOV/fog features); `src/stage`, `src/shading`, `src/audio`, `src/core` untouched — 2D probe code still valid.

## Commands & measured timings (macOS arm64, 1080×1920)
- `./scripts/bloodshot setup | build NAME | verify NAME | render NAME out.mp4 --backend ffmpeg --crf 14..17 | qa --frames DIR --fps 30 --audio decoded.wav`.
- Built binary: `./target/NAME --lint` → `CLEAN (frames, findings, ms)`; `--stills DIR --at f0,f5`; `-o out.mp4 --from f0 --to f10 --backend ffmpeg --crf 16`. Never pass `--preset master|master-10bit|social-x|twitter|web-vp9|draft|previs` (forces 1920×1080@60 or drops audio). Bare numbers after `--at` are milliseconds; use `f0,f75,…` for frames.
- First film build ~118 s (engine relink), incremental film rebuild ~9.5 s; lint ~1 s; 10 stills 0.5 s warm; 10-frame 1080×1920 H.264+AAC ~0.7–0.8 s (~16–18 fps) — encoding dominates, not frame render.

## Canvas
```blood
spec: bloodshot.CanvasSpec {
    width_px: bloodshot.EvenPx(1080u32), height_px: bloodshot.EvenPx(1920u32),
    fps: bloodshot.Fps(30u32), scale: bloodshot.BackingScale.OneX,
    shutter_samples: bloodshot.SubSamples(1u8), shutter_deg: bloodshot.ShutterDeg(0u16),
}
```
- `BackingScale.OneX` at 1080×1920 → 1 pt = 1 px; default Retina2x would give a 960×540 pt grid at 1920×1080.
- Frame count ceils: 10 frames at 30 fps needs `duration_ns = 333_333_333u64` (`333_333_334` gives 11).
- Gates: audio −24..−12 LUFS, true peak ≤ −1.0 dBTP, 0 clipped, first/last 20 ms < −45 dBFS; ≤3 flashes/s. `verify` clean ≠ `qa` clean — run `qa` on the decoded mp4.
- **Canvas strokes composite above all fills in the same pass**, regardless of call order (probe + full film): any line/curve meant to sit under a later fill must be a filled capsule/polygon, not a canvas stroke. Split fill and stroke groups into separate boxes when fills must occlude strokes.

## Images & layers (RGBA8 2D compositing)
```blood
// Scene { images: [ImageSpec { slot: 1u32, path: "/abs/card.png" }, ...] }   // 1-based slot, max 64
stage.image(1u32, ui.Rect.new(x, y, w, h), alpha)
stage.image_clipped(2u32, rect, clip_rect, alpha, false)   // overlay=true bypasses CameraRig

let xf = bloodshot.gpu.LayerTransform.about(540.0, 860.0)
    .scaled(0.86 + 0.14 * p).rotated(-5.0 + 10.0 * p).faded(0.55 + 0.45 * p).moved(0.0, 26.0 - 26.0 * p)
stage.layer_begin(v, xf)
stage.image(1u32, rect, 1.0)                               // content drawn at rest pose
stage.layer_end(v)
```
- PNG/JPEG/WebP/HEIC paths resolve from process cwd — use absolute paths or run from repo root. Straight-alpha RGBA8; transparent texels are colour-bled on upload. Alpha ≤0.001 / zero-size rect silently dropped. Slots are 1-based (0 rejected).
- Layers are non-nesting, composite in open order above unlayered art, max 64; take images, text, shader stamps, tri/lights. `LayerTransform` builders: `identity/about/scaled/rotated/moved/faded/blurred/blended/lerp`.
- **Layer rest-pose clipping (0.1.1).** A `LayerTransform` layer rasterises its rest-pose content into the 1080×1920 canvas, so anything larger/outside is clipped before the transform runs. Workaround: split content into layers sharing one transform (e.g. paper / clipped image / stamp) or draw at a reduced rest scale with the transform compensated; verify geometry at the stills.

## Custom MSL shader + data map
```blood
// kernel void NAME(device half4 *img [[buffer(0)]], constant BmCustomUni &u [[buffer(1)]],
//   texture2d<float, access::read> map [[texture(0)]], uint2 gid [[thread_position_in_grid]])
// guard: uint gx = u.x0 + gid.x; uint gy = u.y0 + gid.y; if (gx >= u.w || gy >= u.h) return;
// img[gy * u.stride + gx] = half4(col.r, col.g, col.b, 1.0f);
let shaders = bloodshot.gpu.ShaderTable {}
let shader = shaders.add(bloodshot.gpu.CustomShaderSpec {
    id: 0u32, name: "slug", entry: "NAME", msl: MSL, data_map: "/abs/table.png"   // data_map optional
})?
stage.full_frame(shader.stamp(params), bloodshot.secs(sample.t_ns))
```
- `CustomShaderSpec { id, name, entry, msl, data_map = "", denoise = false }`; `BmCustomUni` exposes `w,h,x0,y0,stride,time_s,params[16]` (+ helpers `bm_to_lin/bm_to_srgb/bm_hash/bm_u01`). `CustomParams.zero().set(i, v)` / `.color/.vec2/.vec4`.
- `data_map` binds an RGBA8 texture at `texture(0)`; read with `map.read(uint2(col,row))` (0..1 unorm, row 0 top). Without data_map omit the texture param.
- `half4` full-frame kernels draw the linear HDR plate beneath ink — shader bg + images + text is the natural stack. `uchar4` is BGRA and wraps on top of unlayered art.
- **`half4` full-frame MSL plate is tone-mapped by default** (`CinemaGrade.none()`): measured gray ramp linear→8-bit sRGB 0→0, 0.1→100, 0.2→133, 0.3→152, 0.4→164, 0.5→174, 0.6→182, 0.7→188, 0.8→194, 0.9→198, 1.0→202; `(0.98,0.96,0.90)`→`(200,200,198)`. Pre-compensate shader inputs against this ramp; vector `ui.Color.srgb` fills/strokes/text are exact sRGB.
- **`uchar4` + `LayerTransform` gotcha (verified 0.1.1, «Тот же кадр» 2026-12-31).** A full-frame `uchar4` stamp is applied to the base raster *before* `LayerTransform` layers composite, so with all art in layers it renders underneath them (f0 showed only bg_room; unlayered control was exact). Top-over-layers fallback: render the INK pass only as PNG stills (skip the GPU stamp) and apply the kernel 1:1 in a numpy port (float32, BGRA) + FFmpeg. GPU MSL vs the numpy port matched ≤1/255 (only a transient 1-px Voronoi tie seam); numpy compose ≈0.9–1.3 s/frame, 660 frames ≈10–14 min with 6 workers. Keep preflight V1/V2 before any look work.

## Fonts + Cyrillic text
```blood
let _ = bloodshot.register_font_face("/System/Library/Fonts/Supplemental/PTSans.ttc", "PTSans-Bold", FACE_B)
let _ = bloodshot.register_font_face("/System/Library/Fonts/Supplemental/PTMono.ttc", "PTMono-Bold", FACE_M)
// Scene.fonts MUST include every user face slot 16..=255:
fonts.push(bloodshot.FontSpec { slot: FACE_B, spec: "PTSans-Bold" })
// measure in scene builder (needs bloodshot.TextHost):
540.0 - bloodshot.exact_advance(s, size_pt, face) * 0.5
// draw:
let style = bloodshot.TypeStyle.new(92.0, FACE_B, ink).tracking(0.0)
stage.type_line(mut v, "title", T, bloodshot.StyledTextSpec { x, y, style })
```
- Verified macOS faces: `PTSans-Bold`, `PTSans-Regular`, `PTSans-NarrowBold`, `PTSans-Italic` in `PTSans.ttc`; `PTMono-Bold` in `PTMono.ttc`. `.ttc` `FontSpec.spec` is the PostScript name only.
- Verified macOS PT faces (`PTSans-Bold/Regular`, `PTMono-Bold`) lack U+2713 ✓ (cmap checked): draw checks as canvas `c.line` polylines; Cyrillic/«»/—/…/·/° are present.
- **`Stage.type_line` at b5e6d4b takes `StyledTextSpec { x, y, style }`** (old 6-arg calls in `probe_vertical.blood`/`probe_next_fonts.blood` no longer compile). `(x, y)` is the line-box top-left.
- **`tracking(0.0)` on a registered face.** Nonzero `.tracking()` makes `type_line` use per-glyph fallback advances (~30% too wide in probe). For tracked custom type use `FaceTable.measure`/`exact_char_offsets` + `draw_text_tracked_at`.
- **Rotated custom-face text** inside a `LayerTransform` can trip `--lint jiggle` (punctuation); keep text layers unrotated or review stills.
- `register_font_*` only feeds metrics; renderer binds only `Scene.fonts` — missing slot fails capture closed. Wrap custom-face text in `stage.bleed_begin(v)`/`stage.bleed_end(v)` so verifier fallback advance boxes don't flag overflow.
- `Stage.place_at` signature (0.1.1): `stage.place_at(mut v, key, ui.Rect.new(x, y, w, h))` — 4 args; old 6-number calls are stale.

## Sound (`MixGraph` + WAV)
```blood
let mg = bloodshot.MixGraph.new(DUR_NS, 48000u32)
let tone = bloodshot.read_wav(TONE_WAV)?                 // mono 44.1k 16-bit OK
mg.add_voice(tone, at_ns, src_in, src_out, trim_db)      // active speech −18 dBFS, resampled
mg.foley.chime(at_ns, 660.0, 900.0, 0.10, 0.0, 0.12)     // at, freq_hz, dur_ms, harm2, pan, gain
mg.reverb = bloodshot.AuxReverbConfig { flush_tail: false }   // else +~1.82 s tail!
mg.set_reverb_sends(0.10, 0.0, 0.0)                      // voice, music, foley
mg.target_lufs = -16.5; mg.max_dbtp = -1.6
let bounce = mg.bounce_report()
bloodshot.write_wav_i16(MIX_WAV, bounce.buffer)?
// Scene.audio: [bloodshot.AudioClip.single(MIX_WAV)]
```
- `AuxReverbConfig` defaults `decay_s=1.8`, `predelay_ms=24`, `flush_tail=true`; `flush_tail=true` appends decay+predelay (~1.82 s) to the bounce (probe_vertical 3.0 s → 4.824 s; 0.333 s → 2.157 s). Set `flush_tail: false` to keep `mix.wav` exactly `duration_ns`.
- `MixGraph`: `add_voice/add_music`, `set_reverb_sends`, `target_lufs/max_dbtp`, `bounce_report` → `MixBounce { buffer, report }`; `read_wav(path)`, `write_wav_i16(path, buf)`; `AudioClip.single(path)` (`AudioClip { start_ns, gain_db, src_in_ns, src_out_ns, fade_in_ns, fade_out_ns, gain_keys }`). Foley helpers: `Track.chime/sweep`, `Track.mix_buffer`, `Track.modal_pop`, `Track.add_studio_bed`.

## Blood language gotchas
- `?` on every fallible call; `let` immutable; strict numeric types (`f32`/`f64`); audio builds even for `--help`.
- Film at `src/examples/<group>/<name>.blood`, namespace `bloodshot.<name>`; outputs under `target/<name>_data/`; `main()`: `provide { bloodshot.FilmHost } { try { bloodshot.run_cli(scene()?) } catch { … } }`.
- Local clone `~/Documents/bloodshot-film` can hold untracked stale probe files referencing removed names; `blood load` fails on them. Move the offending `src/examples/...` files aside (then restore), or delete them if your own.
- TTC font errors appear only at render (`--still` first).
- **`--lint` false positives on text over images inside layers.** Contrast check samples the theme base behind the run and ignores the image under it (a stamp over cream paper was flagged 50× at real 7:1); clip warnings on breathing/moving images are cleared with `stage.bleed_begin/end` metadata. Raw renders then need `--no-verify`; do not change valid art to silence it.
- **Contrast audit also ignores custom full-frame `half4` MSL plates** (assumes the dark base under bare text): orange lettering on shader paper still reports `contrast_low`; judge real contrast on stills or add opaque washes, not lint alone.
- **Lint speed gates** (`BlurStrobeRisk`, `Jump`): unblurred motion >48 px/frame or >~2400 px/s flags; a 1080 px sweep in 0.45 s (~120 px/frame) trips `jump`/`blur_strobe_risk` — lengthen the sweep, add scene motion blur, or document the accepted residual with `--no-verify` (measured luma showed no flash).

## Python DSP venv (sound.py)
```sh
~/.local/bin/uv venv --python 3.11 .venv
~/.local/bin/uv pip install --python .venv/bin/python numpy scipy soundfile
```
- Verified: Python 3.11.18, numpy 2.4.6, scipy 1.17.1, soundfile 0.14.0 (libsndfile 1.2.2); no torch/omegaconf needed for `sound.py`. `sf.read` gives `(frames, 2)` float64; PCM_24 roundtrip and `scipy.signal.butter/sosfilt` OK. Run `sound.py` with `.venv/bin/python`.
