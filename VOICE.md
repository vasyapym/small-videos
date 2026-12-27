# Voice

- **Model:** Silero TTS `v5_6_ru` (repo: https://github.com/snakers4/silero-models), 48 kHz mono WAV
- **Speaker:** `kseniya` (default; a complete `xenia` set was generated as a swap but is not included)
- **Licence:** CC BY-NC-SA 4.0 — non-commercial, share-alike. This is a personal, non-monetised post.
- **Credit:** Voice: Silero TTS, CC BY-NC-SA 4.0

13 lines were synthesized, trimmed (3 ms pre-roll, 80 ms tail) and processed:
L01–L11 and L13 through a light intercom band (`highpass 220 Hz`, `lowpass 6000 Hz`, mild tanh saturation);
L12 «Живите.» only `highpass 80 Hz`, unfiltered and close.
L04 was synthesized with SSML `rate="fast"` so it ends within its 8.60 s limit.

Measured timings, processing and peaks: `voice/voice-table.md` (and `.csv`).
