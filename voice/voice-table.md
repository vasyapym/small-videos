# next_please voice table — round 1 (2026-12-27)

Model: Silero `v5_6_ru`, 48 kHz mono s16 WAV; speakers `kseniya` (default) and `xenia` (ready swap). 13 lines each, one Python process, model loaded once. Stress marks (`+`) were sent to Silero only, never spoken; `text` is the clean caption text.

Date check (decision 7): **confirmed** — 1 January 2027 is a Friday; the official 2027 production calendar (Постановление Правительства РФ от 17.09.2026 № 1187; ConsultantPlus calendar, duma.gov.ru) gives New Year holidays 31 Dec 2026 – 10 Jan 2027, so the first working day is **Monday 11 January 2027**. L13 stays «Одиннадцатого — на работу.»; no fallback line was needed or synthesized.

## Definitions

- `raw_dur_s` — full duration of the trimmed RAW WAV (speech onset at ~3 ms, 80 ms tail, no EQ/saturation/atempo).
- `final_dur_s` — **speech end** inside the final processed WAV, in seconds from file start: time of the last sample above −45 dBFS (`(last_index+1)/48000`). The processed file itself is 80 ms longer (`file_dur_s` in CSV).
- `peak_dbfs` — sample peak of the processed WAV: `20·log10(max|x_int16| / 32767)`.
- `pass_end_by` — `yes` when `start_s + final_dur_s <= end_by_s` (speech ends by the hard limit; if the file is placed at `start_s`, the speech onset lands ~3 ms later because of the 3 ms pre-roll).
- `rate_or_tempo_used` — `none`, `ssml:fast` (`<prosody rate="fast">`), or `ssml:fast + atempo=N` (ffmpeg, capped at 1.12).
- Onset check: first sample above −45 dBFS in every file is ≤ 10 ms from file start (measured 3.00 ms unless the signal starts at frame 0).
- The `end by` limit is judged on the **processed** take (the line as heard in the film). Note: `kseniya`'s raw v5_6_ru takes end with ~0.2 s of sub-80 Hz rumble (97–100 % of that tail's energy is below 80 Hz, RMS around −40 dBFS); the highpass removes it, so kseniya's processed speech ends earlier than the raw tail suggests. Raw files keep that rumble. `ssml:fast` was used only where the processed normal-rate line still exceeded `end_by`.

## Processing

- **L01–L11, L13 (intercom band):** `highpass=f=220:poles=2, lowpass=f=6000:poles=2, asoftclip=type=tanh:threshold=0.8` (mild saturation; ffmpeg 6.0).
- **L12 «Живите.» (close, unfiltered):** `highpass=f=80:poles=2` only.
- Order: trim (3 ms pre-roll / 80 ms tail) → atempo if needed → EQ + saturation → re-trim head (3 ms) + pad tail to 80 ms. No global level normalisation; peaks reported as measured.
- `+` stress marks used for synthesis: L03 `Патроны сво+и?`, L13 `Од+иннадцатого — на работу.` (all other lines plain text; `synth_text` column in CSV).

## `kseniya` (default)

| line | speaker | text | start_s | end_by_s | raw_dur_s | final_dur_s | peak_dbfs | rate_or_tempo_used | pass_end_by |
|---|---|---|---|---|---|---|---|---|---|
| L01 | kseniya | «Следующий.» | 0.20 | 1.20 | 1.145 | 0.845 | -5.78 | none | yes |
| L02 | kseniya | «На расстрел? Встаньте ровно.» | 1.50 | 3.90 | 2.218 | 2.113 | -5.59 | none | yes |
| L03 | kseniya | «Патроны свои?» | 4.30 | 5.50 | 1.065 | 0.961 | -3.73 | none | yes |
| L04 | kseniya | «Понятно. Опять за счёт бюджета.» | 6.30 | 8.60 | 2.032 | 1.929 | -5.52 | ssml:fast | yes |
| L05 | kseniya | «Подбородок ниже. Не улыбайтесь.» | 8.90 | 11.40 | 2.577 | 2.306 | -4.46 | none | yes |
| L06 | kseniya | «Ипотека есть?» | 11.80 | 12.90 | 1.184 | 0.948 | -5.45 | none | yes |
| L07 | kseniya | «Сочувствую.» | 13.70 | 14.70 | 1.092 | 0.788 | -6.94 | none | yes |
| L08 | kseniya | «Загадывайте желание.» | 15.20 | 16.80 | 1.475 | 1.372 | -4.43 | none | yes |
| L09 | kseniya | «Три.» | 17.00 | 17.80 | 0.526 | 0.244 | -5.24 | none | yes |
| L10 | kseniya | «Два.» | 18.00 | 18.80 | 0.546 | 0.266 | -3.72 | none | yes |
| L11 | kseniya | «С наступившим.» | 22.00 | 23.40 | 1.269 | 0.957 | -5.41 | none | yes |
| L12 | kseniya | «Живите.» | 24.30 | 25.30 | 0.929 | 0.632 | -6.61 | none | yes |
| L13 | kseniya | «Одиннадцатого — на работу.» | 26.00 | 28.10 | 1.870 | 1.758 | -4.07 | none | yes |

## `xenia` (swap)

| line | speaker | text | start_s | end_by_s | raw_dur_s | final_dur_s | peak_dbfs | rate_or_tempo_used | pass_end_by |
|---|---|---|---|---|---|---|---|---|---|
| L01 | xenia | «Следующий.» | 0.20 | 1.20 | 0.869 | 0.788 | -5.18 | none | yes |
| L02 | xenia | «На расстрел? Встаньте ровно.» | 1.50 | 3.90 | 2.018 | 1.931 | -3.98 | none | yes |
| L03 | xenia | «Патроны свои?» | 4.30 | 5.50 | 0.985 | 0.874 | -4.25 | none | yes |
| L04 | xenia | «Понятно. Опять за счёт бюджета.» | 6.30 | 8.60 | 2.267 | 2.190 | -4.87 | none | yes |
| L05 | xenia | «Подбородок ниже. Не улыбайтесь.» | 8.90 | 11.40 | 2.232 | 2.148 | -3.96 | none | yes |
| L06 | xenia | «Ипотека есть?» | 11.80 | 12.90 | 1.092 | 1.011 | -5.81 | none | yes |
| L07 | xenia | «Сочувствую.» | 13.70 | 14.70 | 0.829 | 0.747 | -5.48 | none | yes |
| L08 | xenia | «Загадывайте желание.» | 15.20 | 16.80 | 1.348 | 1.262 | -3.48 | none | yes |
| L09 | xenia | «Три.» | 17.00 | 17.80 | 0.320 | 0.241 | -8.38 | none | yes |
| L10 | xenia | «Два.» | 18.00 | 18.80 | 0.388 | 0.302 | -3.65 | none | yes |
| L11 | xenia | «С наступившим.» | 22.00 | 23.40 | 1.010 | 0.926 | -8.49 | none | yes |
| L12 | xenia | «Живите.» | 24.30 | 25.30 | 0.690 | 0.610 | -4.79 | none | yes |
| L13 | xenia | «Одиннадцатого — на работу.» | 26.00 | 28.10 | 1.714 | 1.634 | -4.73 | none | yes |

## Missed end-by limits

None. Every line in both voices ends at or before its `end by` limit.

Notes: `kseniya` L04 at normal rate ended at 8.621 s, 0.021 s past its 8.60 s limit, so that take was re-synthesised with SSML `rate="fast"` (processed speech end 1.929 s, film end 8.229 s); its `raw_dur_s` is the trimmed raw of the fast take. `xenia` L04 stayed normal rate (film end 8.490 s). No `atempo` was needed for any line. `kseniya` L01/L06/L07 miss only on the raw file because of the sub-80 Hz rumble tail; their processed normal-rate film ends are 1.045 / 12.748 / 14.488 s against limits 1.20 / 12.90 / 14.70 s, so they stay normal rate.

## Files

- `voice/kseniya/raw/L01.wav … L13.wav`, `voice/kseniya/processed/L01.wav … L13.wav`
- `voice/xenia/raw/L01.wav … L13.wav`, `voice/xenia/processed/L01.wav … L13.wav`
- Under `/Users/vasyapym/Documents/bloodshot-film/target/next_please_data/`.
- Scratch (untrimmed model outputs, both plain and the kseniya L04 fast take): `/private/var/folders/jc/bphqww995cldwbbdkd4__54w0000gn/T/opencode/next_please_voice/synth/`.
- No `L13_fallback.wav`: the date was confirmed, so «Одиннадцатого — на работу.» is the line and the fallback was not synthesized.
