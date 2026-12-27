# small-videos
Short vertical films (1080×1920, 30 fps) written in code with [Bloodshot](https://github.com/anomalyco/bloodshot); rules and notes are in [NOTES.md](NOTES.md).
<!-- videos:start -->
| # | Title | Date | Length | Video | Source |
|---:|:---|:---:|---:|:---:|:---|
| 001 | Следующий. | 2026-12-27 | 29.5 s | [MP4](https://github.com/vasyapym/small-videos/releases/download/001-next-please/next-please.mp4) | [film.blood](videos/001-next-please/film.blood) |
<!-- videos:end -->
1. **Add a video:** put `film.blood`, `cover.jpg` and `voice.csv` in `videos/NNN-slug/`.
2. Add a row to `videos.tsv`, then create GitHub release `NNN-slug` with `<slug>.mp4` and `voice-NNN.zip`.
3. Run `python3 tools/index.py` to regenerate this table.

Voice: Silero TTS, CC BY-NC-SA 4.0 (non-commercial).
