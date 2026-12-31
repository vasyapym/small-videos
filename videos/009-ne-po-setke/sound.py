#!/usr/bin/env python3
"""Sound design + mix renderer v2 for «Не по сетке» (ne-po-setke), 30.000 s.

Implements the accepted v2 audio deltas (harvest/100-natalia-new-year-story-audio/
audio-deltas.md) on top of the v1 baseline:

  * 30.000 s (1_440_000 samples) @ 48 kHz stereo, PCM24 WAV
  * 11 voice2 lines (NARR=xenia chain, CAT=aidar chain), exact placements from
    voice2/voice_log.json, anchors ruler_snap_s / tangerine_bonk_s from the log
  * 120 BPM score from MUSIC_T0=0.40 s: M1 grid + ticks, M2 syncopated build,
    stop hit, M3 silence + button, M4 cold ticks + cold_glass, M5 waltz, Fmaj9
  * full v2 SFX cue table, ducking (-7 dB music, -3.5 dB SFX over 11 lines),
    reverb bus, 22 Hz HPF, calibrated static gain, 4x lookahead limiter
    (ceiling -1.8 dBTP), TPDF dither then hard-zero [0,0.120) and [29.750,30).

CLI:
    sound.py [voice_dir] [out.wav] [gain_db]

Defaults: voice_dir="voice", out.wav="mix.wav".
Optional gain_db overrides CALIBRATED_GAIN_DB (two-pass ffmpeg calibration).
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import minimum_filter1d

# ---------------------------------------------------------------------------
# Constants (audio-deltas.md v2)
# ---------------------------------------------------------------------------
SR = 48000
CHANNELS = 2
TOTAL_SAMPLES = 1_440_000
DUR_S = 30.0
BPM = 120.0
BEAT_S = 60.0 / BPM
MUSIC_T0 = 0.40
SEED_MASTER = 20270101

SILENCE_HEAD_N = 5760        # 0.120 s
SILENCE_TAIL_N = 1_428_000   # 29.750 s
TARGET_LUFS = -16.0
CEILING_DBTP = -1.8

DUCK_DEPTH_DB = -7.0
DUCK_ATK_S = 0.120
DUCK_REL_S = 0.280
SFX_DUCK_DEPTH_DB = -3.5
MASTER_HPF_HZ = 22.0

VOICE_TARGET_RMS = {"NARR": -18.5, "CAT": -18.0}

# Calibrated static master gain (dB) — two-pass ffmpeg ebur128 calibration:
# 0.0 dB -> -21.4 LUFS; +5.40 -> -16.3 (loudnorm -16.24); +6.00 -> -15.8;
# +5.70 -> -16.0 LUFS (loudnorm -16.02). Do not reuse v1's +2.95 dB.
CALIBRATED_GAIN_DB = 5.70

# Mix trims kept from v1 (audio-deltas §4).
MUSIC_TRIM_DB = -5.0
SFX_TRIM_DB = -2.5

# Optional local extra music attenuation inside specific line windows (max 2.0 dB
# each, applied strictly within the window, per audio-deltas §6 clarity rule).
LOCAL_MUSIC_DIPS = {
    # Proactive use of the allowed local dip (<= 2 dB, inside window only) for
    # the two lines flagged as expected weakest in audio-deltas §6.
    "C03": 1.5,
    "C06": 1.5,
}

# Global program fade to satisfy "Everything ends by 29.65" including reverb tails
# (on top of the specified W5 pad cosine fade 28.70–29.65 s).
PROGRAM_FADE_START_S = 29.45
PROGRAM_FADE_END_S = 29.65

# Fallback voice table if voice_log.json is absent (v2 audio-deltas line table).
FALLBACK_LINES = [
    ("N01", "NARR", 0.450, 2.710),
    ("C01", "CAT", 3.100, 4.144),
    ("N02", "NARR", 5.050, 7.062),
    ("C02", "CAT", 7.550, 8.091),
    ("C03", "CAT", 12.000, 13.210),
    ("N03", "NARR", 13.500, 15.215),
    ("C04", "CAT", 17.500, 18.512),
    ("N04", "NARR", 18.800, 20.220),
    ("C05", "CAT", 21.450, 23.393),
    ("N05", "NARR", 23.850, 26.687),
    ("C06", "CAT", 27.250, 28.788),
]
FALLBACK_ANCHORS = {"ruler_snap_s": 3.40, "tangerine_bonk_s": 15.35}

# MIDI note map (v2 additions included)
NOTE = {
    "D2": 38, "F2": 41, "G2": 43, "A2": 45, "Bb2": 46, "C3": 48, "D3": 50,
    "E3": 52, "F3": 53, "G3": 55, "A3": 57, "Bb3": 58, "C4": 60, "D4": 62,
    "E4": 64, "F4": 65, "F#4": 66, "G4": 67, "A4": 69, "Bb4": 70, "C5": 72,
    "C#5": 73, "D5": 74, "E5": 76, "F5": 77, "G5": 79, "A5": 81, "Bb5": 82,
    "C6": 84, "D6": 86, "E6": 88, "F6": 89, "G6": 91, "A6": 93, "C7": 96,
}

# ---------------------------------------------------------------------------
# DSP helpers
# ---------------------------------------------------------------------------

def db_lin(db: float) -> float:
    return 10.0 ** (db / 20.0)


def lin_db(x: float) -> float:
    return 20.0 * np.log10(max(float(x), 1e-15))


def rng_for(salt: int) -> np.random.Generator:
    return np.random.default_rng(SEED_MASTER + int(salt))


def mtof(midi: float) -> float:
    return 440.0 * 2.0 ** ((midi - 69.0) / 12.0)


def beat_t(beat: float) -> float:
    return MUSIC_T0 + beat * BEAT_S


def pan_gains(pan: float):
    p = float(np.clip(pan, -1.0, 1.0))
    th = (p + 1.0) * 0.25 * np.pi
    return float(np.cos(th)), float(np.sin(th))


def new_bus() -> np.ndarray:
    return np.zeros((2, TOTAL_SAMPLES), dtype=np.float64)


def add_at(bus: np.ndarray, sig: np.ndarray, start_sample: int) -> None:
    if sig.ndim == 1:
        sig = np.stack([sig, sig], axis=0)
    m = sig.shape[1]
    if start_sample >= TOTAL_SAMPLES or start_sample + m <= 0:
        return
    s0 = max(0, -start_sample)
    d0 = max(0, start_sample)
    ln = min(m - s0, TOTAL_SAMPLES - d0)
    if ln > 0:
        bus[:, d0:d0 + ln] += sig[:, s0:s0 + ln]


def add_mono(bus: np.ndarray, sig: np.ndarray, start_s: float, gain_db: float,
             pan: float) -> None:
    gl, gr = pan_gains(pan)
    g = db_lin(gain_db)
    st = np.stack([sig * (gl * g), sig * (gr * g)], axis=0)
    add_at(bus, st, int(round(start_s * SR)))


def add_stereo(bus: np.ndarray, sig: np.ndarray, start_s: float,
               gain_db: float) -> None:
    add_at(bus, sig * db_lin(gain_db), int(round(start_s * SR)))


def normalize_peak(x: np.ndarray, peak: float = 1.0) -> np.ndarray:
    m = np.max(np.abs(x))
    return x * (peak / m) if m > 0 else x


def apply_fade_out(x: np.ndarray, n_fade: int) -> None:
    n = min(n_fade, x.shape[-1])
    if n > 0:
        x[..., -n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, n, endpoint=False)))


def apply_fade_in(x: np.ndarray, n_fade: int) -> None:
    n = min(n_fade, x.shape[-1])
    if n > 0:
        x[..., :n] *= 0.5 * (1.0 - np.cos(np.linspace(0.0, np.pi, n, endpoint=False)))


def butter_sos(order: int, cutoff, btype: str):
    return signal.butter(order, cutoff, btype=btype, fs=SR, output="sos")


def peaking_eq(x: np.ndarray, f0: float, gain_db: float, q: float) -> np.ndarray:
    """RBJ peaking EQ biquad (constant 0 dB peak gain)."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * f0 / SR
    alpha = np.sin(w0) / (2.0 * q)
    cw = np.cos(w0)
    a0 = 1.0 + alpha / A
    b = np.array([1.0 + alpha * A, -2.0 * cw, 1.0 - alpha * A]) / a0
    a = np.array([1.0, -2.0 * cw / a0, (1.0 - alpha / A) / a0])
    a[0] = 1.0
    return signal.lfilter(b, a, x)


def rbj_low_shelf(x: np.ndarray, f0: float, gain_db: float, s: float = 1.0) -> np.ndarray:
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * f0 / SR
    cw, sw = np.cos(w0), np.sin(w0)
    alpha = sw / 2.0 * np.sqrt((A + 1.0 / A) * (1.0 / s - 1.0) + 2.0)
    sq = 2.0 * np.sqrt(A) * alpha
    b = np.array([
        A * ((A + 1.0) - (A - 1.0) * cw + sq),
        2.0 * A * ((A - 1.0) - (A + 1.0) * cw),
        A * ((A + 1.0) - (A - 1.0) * cw - sq),
    ])
    a = np.array([
        (A + 1.0) + (A - 1.0) * cw + sq,
        -2.0 * ((A - 1.0) + (A + 1.0) * cw),
        (A + 1.0) + (A - 1.0) * cw - sq,
    ])
    return signal.lfilter(b / a[0], a / a[0], x)


def rbj_high_shelf(x: np.ndarray, f0: float, gain_db: float, s: float = 1.0) -> np.ndarray:
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * f0 / SR
    cw, sw = np.cos(w0), np.sin(w0)
    alpha = sw / 2.0 * np.sqrt((A + 1.0 / A) * (1.0 / s - 1.0) + 2.0)
    sq = 2.0 * np.sqrt(A) * alpha
    b = np.array([
        A * ((A + 1.0) + (A - 1.0) * cw + sq),
        -2.0 * A * ((A - 1.0) + (A + 1.0) * cw),
        A * ((A + 1.0) + (A - 1.0) * cw - sq),
    ])
    a = np.array([
        (A + 1.0) - (A - 1.0) * cw + sq,
        2.0 * ((A - 1.0) - (A + 1.0) * cw),
        (A + 1.0) - (A - 1.0) * cw - sq,
    ])
    return signal.lfilter(b / a[0], a / a[0], x)


def rbj_bpf(x: np.ndarray, f0: float, q: float) -> np.ndarray:
    w0 = 2.0 * np.pi * f0 / SR
    alpha = np.sin(w0) / (2.0 * q)
    cw = np.cos(w0)
    a0 = 1.0 + alpha
    b = np.array([alpha, 0.0, -alpha]) / a0
    a = np.array([1.0, -2.0 * cw / a0, (1.0 - alpha) / a0])
    return signal.lfilter(b, a, x)


def svf_sweep(x: np.ndarray, f_arr: np.ndarray, q: float, mode: str = "bp") -> np.ndarray:
    """Time-varying TPT state-variable filter (per-sample frequency array)."""
    n = len(x)
    f = np.clip(np.asarray(f_arr, dtype=float), 10.0, 0.45 * SR)
    g = np.tan(np.pi * f / SR)
    k = 1.0 / q
    a1 = 1.0 / (1.0 + g * (g + k))
    a2 = g * a1
    a3 = g * a2
    y = np.empty(n, dtype=float)
    ic1 = 0.0
    ic2 = 0.0
    if mode == "bp":
        for i in range(n):
            v3 = x[i] - ic2
            v1 = a1[i] * ic1 + a2[i] * v3
            v2 = ic2 + a2[i] * ic1 + a3[i] * v3
            ic1 = 2.0 * v1 - ic1
            ic2 = 2.0 * v2 - ic2
            y[i] = v1
    elif mode == "lp":
        for i in range(n):
            v3 = x[i] - ic2
            v1 = a1[i] * ic1 + a2[i] * v3
            v2 = ic2 + a2[i] * ic1 + a3[i] * v3
            ic1 = 2.0 * v1 - ic1
            ic2 = 2.0 * v2 - ic2
            y[i] = v2
    else:
        for i in range(n):
            v3 = x[i] - ic2
            v1 = a1[i] * ic1 + a2[i] * v3
            v2 = ic2 + a2[i] * ic1 + a3[i] * v3
            ic1 = 2.0 * v1 - ic1
            ic2 = 2.0 * v2 - ic2
            y[i] = x[i] - k * v1 - v2
    return y


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    w = rng.standard_normal(n)
    spec = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, d=1.0 / SR)
    f[0] = f[1] if len(f) > 1 else 1.0
    spec /= np.sqrt(f)
    y = np.fft.irfft(spec, n=n)
    return y / (np.max(np.abs(y)) + 1e-15)


def compress_signal(x: np.ndarray, thresh_db: float, ratio: float,
                    knee_db: float = 6.0, atk_s: float = 0.010,
                    rel_s: float = 0.100, makeup_db: float = 0.0) -> np.ndarray:
    """Soft-knee peak compressor (sample-by-sample gain computer)."""
    slope = 1.0 - 1.0 / ratio
    ca = 1.0 - np.exp(-1.0 / (atk_s * SR))
    cr = 1.0 - np.exp(-1.0 / (rel_s * SR))
    gr = 0.0
    out = np.empty_like(x)
    half_knee = knee_db * 0.5
    for i in range(len(x)):
        ax = abs(x[i])
        lev = 20.0 * np.log10(ax + 1e-12)
        over = lev - thresh_db
        if over <= -half_knee:
            gr_t = 0.0
        elif over < half_knee:
            gr_t = slope * (over + half_knee) ** 2 / (2.0 * knee_db)
        else:
            gr_t = slope * over
        if gr_t > gr:
            gr += (gr_t - gr) * ca
        else:
            gr += (gr_t - gr) * cr
        out[i] = x[i] * 10.0 ** ((makeup_db - gr) / 20.0)
    return out


def deess_narr(x: np.ndarray) -> np.ndarray:
    """De-esser: sidechain 5.5-9 kHz 4th-order BPF, thresh -30 dBFS, 4:1,
    max reduction 4 dB, attack 2 ms, release 60 ms, applied to the >5 kHz band only."""
    low = signal.sosfilt(butter_sos(4, 5000.0, "low"), x)
    high = x - low
    sc = signal.sosfilt(butter_sos(4, [5500.0, 9000.0], "bandpass"), x)
    ca = 1.0 - np.exp(-1.0 / (0.002 * SR))
    cr = 1.0 - np.exp(-1.0 / (0.060 * SR))
    env = 0.0
    gr = 0.0
    gain = np.empty(len(x))
    slope = 1.0 - 1.0 / 4.0
    for i in range(len(x)):
        p = sc[i] * sc[i]
        env += (p - env) * (ca if p > env else cr)
        lev = 10.0 * np.log10(env + 1e-12)
        over = lev - (-30.0)
        gr_t = min(4.0, max(0.0, over * slope))
        gr += (gr_t - gr) * (ca if gr_t > gr else cr)
        gain[i] = 10.0 ** (-gr / 20.0)
    return low + high * gain


def active_rms(x: np.ndarray) -> float:
    """RMS of samples above 5% of peak (same definition as voice_build_v2.py)."""
    pk = float(np.max(np.abs(x)))
    act = np.abs(x) >= max(pk * 0.05, 1e-6)
    if not act.any():
        act = np.ones_like(x, dtype=bool)
    return float(np.sqrt(np.mean(x[act] ** 2)))


# ---------------------------------------------------------------------------
# Instruments (recipes unchanged unless noted)
# ---------------------------------------------------------------------------

def gen_pizz(midi: int, dur: float = 0.80, salt: int = 0) -> np.ndarray:
    rng = rng_for(salt)
    f = mtof(midi)
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    weights = [1.0, 0.55, 0.28, 0.14, 0.07, 0.03]
    for k, w in enumerate(weights, start=1):
        tau = 0.26 / (k ** 0.75)
        ph = rng.uniform(0.0, 2.0 * np.pi)
        y += w * np.sin(2.0 * np.pi * k * f * t + ph) * np.exp(-t / tau)
    apply_fade_in(y, int(0.002 * SR))
    m = int(0.004 * SR)
    noise = rng.standard_normal(m)
    burst = signal.sosfilt(butter_sos(2, [1200.0, 3500.0], "bandpass"), noise)
    burst = burst / (np.max(np.abs(burst)) + 1e-15)
    burst *= np.max(np.abs(y)) * db_lin(-14.0) * np.hanning(m)
    y[:m] += burst
    y = peaking_eq(y, 240.0, 3.0, 1.5)
    apply_fade_out(y, int(0.025 * SR))
    return normalize_peak(y)


def gen_cel(midi: int, dur: float = 2.6, salt: int = 0,
            tau_scale: float = 1.0) -> np.ndarray:
    rng = rng_for(salt)
    f = mtof(midi)
    n = int(dur * SR)
    t = np.arange(n) / SR
    ratios = [1.0, 2.0, 3.01, 4.03]
    weights = [1.0, 0.34, 0.11, 0.04]
    taus = [0.75, 0.36, 0.16, 0.08]
    y = np.zeros(n)
    for r, w, tau in zip(ratios, weights, taus):
        ph = rng.uniform(0.0, 2.0 * np.pi) * 0.15
        y += w * np.sin(2.0 * np.pi * f * r * t + ph) * np.exp(-t / (tau * tau_scale))
    apply_fade_in(y, int(0.003 * SR))
    m = int(0.003 * SR)
    imp = rng.standard_normal(m) * np.exp(-np.arange(m) / (0.0012 * SR))
    imp = signal.sosfilt(butter_sos(2, 2400.0, "low"), imp)
    imp = imp / (np.max(np.abs(imp)) + 1e-15)
    imp *= np.max(np.abs(y)) * db_lin(-18.0) * np.hanning(m)
    y[:m] += imp
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


def gen_bass(midi: int, dur: float = 0.85, salt: int = 0,
             tau0: float = 0.48) -> np.ndarray:
    rng = rng_for(salt)
    f = mtof(midi)
    n = int(dur * SR)
    t = np.arange(n) / SR
    weights = [1.0, 0.42, 0.12]
    taus = [tau0, tau0 * 0.22 / 0.48, tau0 * 0.10 / 0.48]
    y = np.zeros(n)
    for k, (w, tau) in enumerate(zip(weights, taus), start=1):
        y += w * np.sin(2.0 * np.pi * k * f * t) * np.exp(-t / tau)
    apply_fade_in(y, int(0.004 * SR))
    m = int(0.008 * SR)
    th = rng.standard_normal(m)
    th = signal.sosfilt(butter_sos(2, 260.0, "low"), th)
    th = th / (np.max(np.abs(th)) + 1e-15)
    th *= np.max(np.abs(y)) * db_lin(-13.0) * np.hanning(m)
    y[:m] += th
    y = signal.sosfilt(butter_sos(2, 380.0, "low"), y)
    apply_fade_out(y, int(0.060 * SR))
    return normalize_peak(y)


_PAD_SOS_LO = butter_sos(4, 900.0, "low")
_PAD_SOS_HI = butter_sos(4, 1650.0, "low")


def gen_pad_note(midi: int, dur: float, salt: int = 0) -> np.ndarray:
    """Warm string pad note (v2: attack 0.45 s, LPF sweep 900->1650 over note dur)."""
    rng = rng_for(salt)
    attack = 0.45
    release = 1.10
    n = int((dur + release + 0.02) * SR)
    t = np.arange(n) / SR
    env = np.ones(n)
    na = int(attack * SR)
    env[:na] = 0.5 * (1.0 - np.cos(np.pi * np.arange(na) / na))
    ns = int(dur * SR)
    nr = n - ns
    if nr > 0:
        env[ns:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, nr, endpoint=True)))
    cents = [-7.0, 0.0, 7.0]
    pans = [-0.55, 0.0, 0.55]
    delays = [int(0.004 * SR), 0, int(0.008 * SR)]
    f0 = mtof(midi)
    vib_depth = (5.0 / 1200.0) * np.log(2.0)
    sweep_u = np.clip(t / max(dur, 1e-3), 0.0, 1.0)
    sweep_u = sweep_u * sweep_u * (3.0 - 2.0 * sweep_u)
    stereo = np.zeros((2, n))
    for c, pan, d in zip(cents, pans, delays):
        fv = f0 * 2.0 ** (c / 1200.0)
        phi = rng.uniform(0.0, 2.0 * np.pi)
        cyc = fv * (t - vib_depth / (2.0 * np.pi * 5.2) * (
            np.cos(2.0 * np.pi * 5.2 * t + phi) - np.cos(phi)))
        saw = 2.0 * (cyc - np.floor(cyc)) - 1.0
        lo = signal.sosfilt(_PAD_SOS_LO, saw)
        hi = signal.sosfilt(_PAD_SOS_HI, saw)
        y = (1.0 - sweep_u) * lo + sweep_u * hi
        y *= env
        if d:
            y = np.concatenate([np.zeros(d), y])[:n]
        gl, gr = pan_gains(pan)
        stereo[0] += gl * y
        stereo[1] += gr * y
    return normalize_peak(stereo)


def gen_sleigh(salt: int, dur: float = 0.95) -> np.ndarray:
    """Brushed sleigh-bell shimmer (unchanged)."""
    rng = rng_for(salt)
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.exp(-np.maximum(t - 0.025, 0.0) / 0.180)
    na = int(0.025 * SR)
    env[:na] *= 0.5 * (1.0 - np.cos(np.pi * np.arange(na) / na))
    base = np.geomspace(4800.0, 11200.0, 12)
    freqs = base * (1.0 + rng.uniform(-0.04, 0.04, 12))
    amps = rng.uniform(0.35, 1.0, 12)
    amps /= np.max(amps)
    st = np.zeros((2, n))
    for i, (fr, am) in enumerate(zip(freqs, amps)):
        ph = rng.uniform(0.0, 2.0 * np.pi)
        s = am * np.sin(2.0 * np.pi * fr * t + ph)
        gl, gr = pan_gains(-0.42 if i % 2 == 0 else 0.42)
        st[0] += gl * s
        st[1] += gr * s
    st *= env
    hp_sos = butter_sos(2, 6500.0, "high")
    for ch, p in ((0, -0.42), (1, 0.42)):
        nz = rng.standard_normal(n)
        nz = signal.sosfilt(hp_sos, nz)
        nz = nz / (np.max(np.abs(nz)) + 1e-15)
        nenv = np.exp(-np.maximum(t - 0.025, 0.0) / 0.105)
        nenv[:na] *= 0.5 * (1.0 - np.cos(np.pi * np.arange(na) / na))
        gl, gr = pan_gains(p)
        mono = nz * nenv
        if ch == 0:
            st[0] += 0.55 * gl * mono
            st[1] += 0.55 * gr * mono
        else:
            st[0] += 0.35 * gl * mono
            st[1] += 0.35 * gr * mono
    apply_fade_out(st, int(0.020 * SR))
    return normalize_peak(st)


def gen_tick(is_even: bool, salt: int) -> np.ndarray:
    """NEW tick (the grid): 3 ms noise burst -> RBJ BPF 3000 Q5 at -6 dB relative
    + sine f_t tau 7 ms + sine f_t/2 * 0.5 tau 12 ms."""
    rng = rng_for(salt)
    f_t = 2093.0 if is_even else 1760.0
    n = int(0.060 * SR)
    t = np.arange(n) / SR
    y = (np.sin(2.0 * np.pi * f_t * t) * np.exp(-t / 0.007)
         + 0.5 * np.sin(2.0 * np.pi * (f_t / 2.0) * t) * np.exp(-t / 0.012))
    y = normalize_peak(y)
    m = int(0.003 * SR)
    x0 = np.zeros(n)
    x0[:m] = rng.standard_normal(m) * np.hanning(m)
    nb = rbj_bpf(x0, 3000.0, 5.0)
    nb = normalize_peak(nb)
    y += db_lin(-6.0) * nb
    apply_fade_in(y, int(0.0005 * SR))
    apply_fade_out(y, int(0.008 * SR))
    return normalize_peak(y)


def gen_cold_glass(salt: int = 0, dur: float = 3.2) -> np.ndarray:
    """NEW cold_glass: sines 880.0 and 1318.5 Hz each with +0.7 Hz detuned copy;
    attack 0.8 s, release 1.0 s raised-cosine; low partial left, high partial right."""
    rng = rng_for(salt)
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.ones(n)
    na = int(0.8 * SR)
    env[:na] = 0.5 * (1.0 - np.cos(np.pi * np.arange(na) / na))
    nr = int(1.0 * SR)
    env[-nr:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, nr, endpoint=True)))
    p1 = rng.uniform(0.0, 2.0 * np.pi)
    p2 = rng.uniform(0.0, 2.0 * np.pi)
    low = (np.sin(2.0 * np.pi * 880.0 * t + p1)
           + np.sin(2.0 * np.pi * 880.7 * t + p1)) * env
    high = (np.sin(2.0 * np.pi * 1318.5 * t + p2)
            + np.sin(2.0 * np.pi * 1319.2 * t + p2)) * env
    gl_l, gr_l = pan_gains(-0.30)
    gl_h, gr_h = pan_gains(0.30)
    st = np.stack([gl_l * low + gl_h * high, gr_l * low + gr_h * high], axis=0)
    return normalize_peak(st)


# ---------------------------------------------------------------------------
# SFX synthesis v2
# ---------------------------------------------------------------------------

def sfx_paw_tap(salt: int, sine_freq: float = 820.0) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    m = int(0.012 * SR)
    nz = signal.sosfilt(butter_sos(2, [900.0, 2200.0], "bandpass"), rng.standard_normal(m))
    nz = nz / (np.max(np.abs(nz)) + 1e-15) * np.hanning(m)
    y = np.sin(2.0 * np.pi * sine_freq * t) * np.exp(-t / 0.014)
    y[:m] += 0.9 * nz
    apply_fade_in(y, int(0.0005 * SR))
    apply_fade_out(y, int(0.010 * SR))
    return normalize_peak(y)


def sfx_cap_tip_chime(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(1.3 * SR)
    t = np.arange(n) / SR
    f1, f2 = 1046.502, 1567.982
    y = 0.85 * np.sin(2.0 * np.pi * f1 * t + rng.uniform(0, 0.2)) * np.exp(-t / 0.18)
    y += 0.55 * np.sin(2.0 * np.pi * f2 * t + rng.uniform(0, 0.2)) * np.exp(-t / 0.14)
    y += 0.18 * np.sin(2.0 * np.pi * 2.0 * f1 * t) * np.exp(-t / 0.08)
    apply_fade_in(y, int(0.002 * SR))
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


def sfx_res_clack(salt: int, ping_freq: float | None = None) -> np.ndarray:
    """Baseline two_clack (resonant 1150 Hz, tau 28 ms) with optional -10 dB ping."""
    rng = rng_for(salt)
    n = int(0.70 * SR)
    t = np.arange(n) / SR
    y = np.sin(2.0 * np.pi * 1150.0 * t) * np.exp(-t / 0.028)
    # resonant BPF 1150 Q9 excitation (impulse)
    imp = np.zeros(n)
    imp[0] = 1.0
    res = rbj_bpf(imp, 1150.0, 9.0)
    res = normalize_peak(res) * np.exp(-t / 0.028)
    y = normalize_peak(y + 0.5 * res)
    m = int(0.004 * SR)
    click = signal.sosfilt(butter_sos(2, [700.0, 2400.0], "bandpass"), rng.standard_normal(m))
    click = click / (np.max(np.abs(click)) + 1e-15) * np.hanning(m)
    y[:m] += 0.35 * click
    y = normalize_peak(y)
    if ping_freq is not None:
        ping = np.sin(2.0 * np.pi * ping_freq * t) * np.exp(-t / 0.060)
        ping = normalize_peak(ping)
        y = y + db_lin(-10.0) * ping
        y = normalize_peak(y)
    apply_fade_in(y, int(0.0005 * SR))
    apply_fade_out(y, int(0.020 * SR))
    return normalize_peak(y)


def sfx_seven_boing(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    dur = 0.280
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0, f1 = 174.614, 349.228
    f_inst = f0 * (f1 / f0) ** (t / dur) * (1.0 + 0.030 * np.sin(2.0 * np.pi * 14.0 * t))
    ph = 2.0 * np.pi * np.cumsum(f_inst) / SR
    sine = np.sin(ph)
    tri = 2.0 / np.pi * np.arcsin(np.sin(ph))
    y = (0.68 * sine + 0.32 * tri) * (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.20)
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


def sfx_marimba(salt: int, midi: int, tau: float = 0.095, dur: float = 0.55) -> np.ndarray:
    rng = rng_for(salt)
    f = mtof(midi)
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.sin(2.0 * np.pi * f * t + rng.uniform(0, 0.1))
    y += 0.08 * np.sin(2.0 * np.pi * 4.0 * f * t + rng.uniform(0, 0.2)) * np.exp(-t / (tau * 0.45))
    y *= np.exp(-t / tau)
    apply_fade_in(y, int(0.002 * SR))
    apply_fade_out(y, int(0.020 * SR))
    return normalize_peak(y)


def sfx_ratchet_click(salt: int, f_center: float, q: float = 12.0,
                      dur: float = 0.08) -> np.ndarray:
    rng = rng_for(salt)
    n = int(dur * SR)
    m = int(0.008 * SR)
    x = np.zeros(n)
    x[:m] = rng.standard_normal(m) * np.hanning(m)
    y = rbj_bpf(x, f_center, q)
    y[:m] += 0.25 * x[:m] / (np.max(np.abs(x)) + 1e-15)
    apply_fade_out(y, int(0.010 * SR))
    return normalize_peak(y)


def sfx_magnetic_ding(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(2.2 * SR)
    t = np.arange(n) / SR
    f1, f2 = 1046.502, 1396.913
    y = 0.85 * np.sin(2.0 * np.pi * f1 * t + rng.uniform(0, 0.15)) * np.exp(-t / 0.380)
    y += 0.62 * np.sin(2.0 * np.pi * f2 * t + rng.uniform(0, 0.15)) * np.exp(-t / 0.320)
    apply_fade_in(y, int(0.002 * SR))
    apply_fade_out(y, int(0.040 * SR))
    return normalize_peak(y)


def sfx_bulb_pop(midi: int, salt: int) -> np.ndarray:
    """6 ms bubble chirp (sine 900->2400 Hz exp sweep, tau 8 ms) + cel note tau 0.75."""
    rng = rng_for(salt)
    cel = gen_cel(midi, dur=2.6, salt=salt, tau_scale=1.0)
    n_ch = int(0.08 * SR)
    t = np.arange(n_ch) / SR
    u = np.clip(t / 0.006, 0.0, 1.0)
    fb = 900.0 * (2400.0 / 900.0) ** u
    ph = 2.0 * np.pi * np.cumsum(fb) / SR
    chirp = np.sin(ph) * np.exp(-t / 0.008) * (1.0 - np.exp(-t / 0.0004))
    apply_fade_out(chirp, int(0.010 * SR))
    chirp = normalize_peak(chirp)
    y = cel.copy()
    y[:n_ch] += 0.80 * chirp
    return normalize_peak(y)


def sfx_tangerine_bounce(salt: int, pitch_mult: float = 1.0) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.24 * SR)
    t = np.arange(n) / SR
    u = np.clip(t / 0.110, 0.0, 1.0)
    f_inst = 165.0 * pitch_mult * (95.0 / 165.0) ** u
    ph = 2.0 * np.pi * np.cumsum(f_inst) / SR
    thump = np.sin(ph) * np.exp(-t / 0.075) * (1.0 - np.exp(-t / 0.004))
    nz = rng.standard_normal(n)
    nz = signal.sosfilt(butter_sos(2, 700.0, "low"), nz)
    nz = nz / (np.max(np.abs(nz)) + 1e-15) * np.exp(-t / 0.030)
    y = thump + 0.20 * nz
    y = signal.sosfilt(butter_sos(2, 260.0, "low"), y)
    apply_fade_in(y, int(0.003 * SR))
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


def sfx_tumble_poof(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.60 * SR)
    t = np.arange(n) / SR
    nz = pink_noise(n, rng)
    env = (1.0 - np.exp(-t / 0.012)) * np.exp(-t / (0.180 / 3.0))
    body = signal.sosfilt(butter_sos(2, 380.0, "low"), nz * env)
    body = body / (np.max(np.abs(body)) + 1e-15)
    thump = np.sin(2.0 * np.pi * 92.0 * t) * np.exp(-t / 0.085) * (1.0 - np.exp(-t / 0.006))
    y = 0.8 * body + 0.55 * thump
    y = signal.sosfilt(butter_sos(2, 380.0, "low"), y)
    apply_fade_out(y, int(0.040 * SR))
    return normalize_peak(y)


def sfx_confirm_bell(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(3.0 * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for f, w, ph in ((698.456, 1.0, 0.0), (880.0, 0.82, 0.5), (1046.502, 0.72, 1.0)):
        y += w * np.sin(2.0 * np.pi * f * t + rng.uniform(0, 0.2) + ph) * np.exp(-t / 0.720)
        y += 0.10 * w * np.sin(2.0 * np.pi * 2.0 * f * t) * np.exp(-t / 0.300)
    y *= 1.0 - np.exp(-t / 0.005)
    apply_fade_out(y, int(0.050 * SR))
    return normalize_peak(y)


def sfx_ruler_flick(salt: int) -> np.ndarray:
    """120 ms whoosh BPF 800->2500 Hz Q2 raised-cosine + wood tick at end."""
    rng = rng_for(salt)
    n = int(0.120 * SR) + int(0.090 * SR)
    t = np.arange(n) / SR
    nz = rng.standard_normal(n)
    f_arr = 800.0 * (2500.0 / 800.0) ** np.clip(t / 0.120, 0.0, 1.0)
    y = svf_sweep(nz, f_arr, 2.0, "bp")
    env = np.where(t < 0.120, np.sin(np.pi * np.clip(t / 0.120, 0.0, 1.0)) ** 2, 0.0)
    y = normalize_peak(y * env)
    # wood tick at end: BPF 1400 Hz Q8 tau 10 ms
    mt = int(0.080 * SR)
    tt = np.arange(mt) / SR
    imp = np.zeros(mt)
    imp[0] = 1.0
    tick = normalize_peak(rbj_bpf(imp, 1400.0, 8.0)) * np.exp(-tt / 0.010)
    tick = normalize_peak(tick)
    i_end = int(0.120 * SR)
    y[i_end:i_end + mt] += 0.70 * tick
    return normalize_peak(y)


def sfx_tangerine_plop(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.36 * SR)
    t = np.arange(n) / SR
    u = np.clip(t / 0.090, 0.0, 1.0)
    f_inst = 180.0 * (110.0 / 180.0) ** u
    ph = 2.0 * np.pi * np.cumsum(f_inst) / SR
    th = np.sin(ph) * np.exp(-t / 0.070) * (1.0 - np.exp(-t / 0.003))
    th = signal.sosfilt(butter_sos(2, 300.0, "low"), th)
    th = normalize_peak(th)
    mr = int(0.025 * SR)
    ru = signal.sosfilt(butter_sos(2, [2000.0, 4000.0], "bandpass"),
                        rng.standard_normal(mr)) * np.hanning(mr)
    ru = normalize_peak(ru) * db_lin(-12.0)
    y = th.copy()
    y[:mr] += ru
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


def gen_zip_tick(freq: float, salt: int) -> np.ndarray:
    n = int(0.035 * SR)
    t = np.arange(n) / SR
    y = np.sin(2.0 * np.pi * freq * t) * np.exp(-t / 0.004)
    apply_fade_in(y, int(0.0003 * SR))
    apply_fade_out(y, int(0.006 * SR))
    return normalize_peak(y)


def sfx_pine_rustle(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.180 * SR)
    t = np.arange(n) / SR
    nz = signal.sosfilt(butter_sos(2, [3000.0, 6000.0], "bandpass"), rng.standard_normal(n))
    nz = normalize_peak(nz)
    amps = rng.uniform(0.25, 1.0, 12)
    env = np.zeros(n)
    for i, a in enumerate(amps):
        tc = 0.005 + 0.170 * i / 11.0
        env += a * np.exp(-0.5 * ((t - tc) / 0.009) ** 2)
    y = nz * env
    apply_fade_in(y, int(0.003 * SR))
    apply_fade_out(y, int(0.010 * SR))
    return normalize_peak(y)


def sfx_tangerine_bonk(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.60 * SR)
    t = np.arange(n) / SR
    imp = np.zeros(n)
    imp[0] = 1.0
    tok = normalize_peak(rbj_bpf(imp, 520.0, 4.0)) * np.exp(-t / 0.045) * (1.0 - np.exp(-t / 0.0005))
    tok = normalize_peak(tok)
    u = np.clip(t / 0.080, 0.0, 1.0)
    f_inst = 330.0 + (300.0 - 330.0) * u
    ph = 2.0 * np.pi * np.cumsum(f_inst) / SR
    sine = np.sin(ph) * np.exp(-t / 0.080) * (1.0 - np.exp(-t / 0.003))
    y = tok + 0.8 * normalize_peak(sine)
    apply_fade_out(y, int(0.040 * SR))
    return normalize_peak(y)


def sfx_ruler_sweep(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.300 * SR)
    t = np.arange(n) / SR
    nz = rng.standard_normal(n)
    f_arr = 500.0 * (1800.0 / 500.0) ** (t / 0.300)
    y = svf_sweep(nz, f_arr, 1.5, "bp")
    env = np.sin(np.pi * np.clip(t / 0.300, 0.0, 1.0)) ** 2
    return normalize_peak(y * env)


def sfx_bulb_off(salt: int, f_note: float) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.55 * SR)
    t = np.arange(n) / SR
    u = np.clip(t / 0.120, 0.0, 1.0)
    f_inst = f_note * (0.5 ** u)
    ph = 2.0 * np.pi * np.cumsum(f_inst) / SR
    y = np.sin(ph) * np.exp(-t / 0.060) * (1.0 - np.exp(-t / 0.002))
    y = normalize_peak(y)
    m = int(0.005 * SR)
    click = rbj_bpf(rng.standard_normal(m) * np.hanning(m), 2000.0, 5.0)
    click = normalize_peak(click)
    y[:m] += 0.45 * click
    y = signal.sosfilt(butter_sos(2, 3000.0, "low"), y)
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


def sfx_tangerine_roll(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.350 * SR)
    t = np.arange(n) / SR
    w = rng.standard_normal(n)
    brown = np.cumsum(w)
    brown -= np.linspace(brown[0], brown[-1], n)
    brown = normalize_peak(brown)
    brown *= 1.0 + 0.70 * np.sin(2.0 * np.pi * 9.0 * t + rng.uniform(0, 2 * np.pi))
    y = signal.sosfilt(butter_sos(2, 400.0, "low"), brown)
    env = (1.0 - np.exp(-t / 0.010)) * np.cos(0.5 * np.pi * np.clip(t / 0.350, 0, 1)) ** 2
    y *= env
    apply_fade_out(y, int(0.015 * SR))
    return normalize_peak(y)


def sfx_cold_wind(salt: int, dur: float = 3.5) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f_center = 600.0 + (1100.0 - 600.0) * (t / dur) + 150.0 * np.sin(2.0 * np.pi * 0.23 * t)
    env = np.ones(n)
    ni = int(0.6 * SR)
    no = int(0.5 * SR)
    env[:ni] = 0.5 * (1.0 - np.cos(np.pi * np.arange(ni) / ni))
    env[-no:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, no, endpoint=True)))
    st = np.zeros((2, n))
    for ch in range(2):
        rng = rng_for(salt + ch)
        pn = pink_noise(n, rng)
        y = svf_sweep(pn, f_center, 1.2, "bp")
        st[ch] = y * env
    return normalize_peak(st)


def sfx_frost_crackle(salt_base: int):
    """Yield (time_offset_s, pan, tick) for 10 seeded ice ticks over 1.1 s."""
    out = []
    rng = rng_for(salt_base)
    times = np.sort(rng.uniform(0.01, 1.07, 10))
    for i in range(10):
        sub = rng_for(salt_base + 100 + i)
        pan = float(rng.uniform(-0.40, 0.40))
        n = int(0.050 * SR)
        t = np.arange(n) / SR
        m = int(0.0015 * SR)
        nz = signal.sosfilt(butter_sos(2, 6000.0, "high"), sub.standard_normal(m)) * np.hanning(m)
        y = np.zeros(n)
        y[:m] += 0.6 * normalize_peak(nz)
        f = float(rng.uniform(4000.0, 7000.0))
        y += np.sin(2.0 * np.pi * f * t + rng.uniform(0, 0.2)) * np.exp(-t / 0.004) * (1.0 - np.exp(-t / 0.0003))
        apply_fade_out(y, int(0.008 * SR))
        out.append((float(times[i]), pan, normalize_peak(y)))
    return out


def sfx_teeth_click(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.060 * SR)
    t = np.arange(n) / SR
    m = int(0.003 * SR)
    x0 = np.zeros(n)
    x0[:m] = rng.standard_normal(m) * np.hanning(m)
    y = normalize_peak(rbj_bpf(x0, 3200.0, 8.0))
    y += 0.8 * np.sin(2.0 * np.pi * 2400.0 * t) * np.exp(-t / 0.006)
    apply_fade_out(y, int(0.012 * SR))
    return normalize_peak(y)


def sfx_ruler_down(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(0.50 * SR)
    t = np.arange(n) / SR
    m = int(0.020 * SR)
    nz = signal.sosfilt(butter_sos(2, 1800.0, "low"), rng.standard_normal(m)) * np.hanning(m)
    nz = normalize_peak(nz)
    thump = np.sin(2.0 * np.pi * 420.0 * t) * np.exp(-t / 0.040) * (1.0 - np.exp(-t / 0.002))
    thump = normalize_peak(thump)
    tick = np.sin(2.0 * np.pi * 1150.0 * t) * np.exp(-t / 0.015)
    tick = normalize_peak(tick)
    y = thump.copy()
    y[:m] += 0.55 * nz
    y += db_lin(-8.0) * tick
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


def sfx_warm_glow(salt: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(2.5 * SR)
    t = np.arange(n) / SR
    # fwoomp: noise -> LPF sweep 300->2200 over 0.35 s, swell then 0.8 s decay
    f_arr = 300.0 + (2200.0 - 300.0) * np.clip(t / 0.35, 0.0, 1.0)
    noise = rng.standard_normal(n)
    lp = svf_sweep(noise, f_arr, 0.85, "lp")
    env = np.zeros(n)
    i1 = int(0.35 * SR)
    i2 = int((0.35 + 0.80) * SR)
    env[:i1] = 0.5 * (1.0 - np.cos(np.pi * np.arange(i1) / i1))
    env[i1:i2] = 0.5 * (1.0 + np.cos(np.pi * np.arange(i2 - i1) / (i2 - i1)))
    fwoomp = normalize_peak(lp * env)
    cel_f5 = gen_cel(NOTE["F5"], dur=2.3, salt=salt + 1, tau_scale=1.0)
    cel_c6 = gen_cel(NOTE["C6"], dur=2.3, salt=salt + 2, tau_scale=1.0)
    y = fwoomp.copy()
    mm = min(len(y), len(cel_f5))
    y[:mm] += 0.42 * cel_f5[:mm]
    y[:mm] += 0.36 * cel_c6[:mm]
    apply_fade_out(y, int(0.060 * SR))
    return normalize_peak(y)


def sfx_frost_melt(salt: int, midi: int) -> np.ndarray:
    rng = rng_for(salt)
    n = int(1.0 * SR)
    t = np.arange(n) / SR
    f = mtof(midi)
    blip = np.clip(1.0 - t / 0.010, 0.0, 1.0)
    f_inst = f * (1.0 + 0.06 * blip)
    ph = 2.0 * np.pi * np.cumsum(f_inst) / SR
    y = np.sin(ph) * np.exp(-t / 0.120) * (1.0 - np.exp(-t / 0.001))
    apply_fade_out(y, int(0.030 * SR))
    return normalize_peak(y)


# ---------------------------------------------------------------------------
# Reverb IR
# ---------------------------------------------------------------------------

def build_reverb_ir(salt: int = 7700):
    rt60 = 1.25
    predelay = 0.018
    lpf_hz = 5200.0
    length_s = 1.70
    n_pre = int(round(predelay * SR))
    n_tail = int(length_s * SR)
    n = n_pre + n_tail
    t = np.arange(n_tail) / SR
    env = 10.0 ** (-3.0 * t / rt60)
    lpf = butter_sos(2, lpf_hz, "low")
    hpf = butter_sos(2, 110.0, "high")
    ir = np.zeros((2, n))
    for ch in range(2):
        rng = rng_for(salt + ch)
        nz = rng.standard_normal(n_tail)
        nz = signal.sosfilt(hpf, nz)
        nz = signal.sosfilt(lpf, nz)
        nz *= env
        apply_fade_in(nz, int(0.004 * SR))
        apply_fade_out(nz, int(0.050 * SR))
        nz /= np.sqrt(np.sum(nz ** 2))
        ir[ch, n_pre:] = nz
    return ir


def reverb_wet(rev_send: np.ndarray, ir: np.ndarray, wet_db: float = -13.0) -> np.ndarray:
    wet = np.zeros_like(rev_send)
    for ch in range(2):
        full = signal.fftconvolve(rev_send[ch], ir[ch], mode="full")
        wet[ch] = full[:TOTAL_SAMPLES]
    return wet * db_lin(wet_db)


# ---------------------------------------------------------------------------
# Score v2 + SFX cue table
# ---------------------------------------------------------------------------

def build_music_and_sfx(anchors):
    music = new_bus()
    sfx = new_bus()
    rev_send = new_bus()
    pad_dry = new_bus()
    pad_send = new_bus()
    sleigh_dry = new_bus()
    sleigh_send = new_bus()
    salt_counter = {"n": 100}

    def next_salt():
        salt_counter["n"] += 1
        return salt_counter["n"]

    counter = {"pizz": 0, "tick": 0}

    def add_pizz(time_s: float, names, gain_db: float, pan=None, dur: float = 0.80):
        if isinstance(names, str):
            names = [names]
        midis = [NOTE[n] for n in names]
        if pan is None:
            if len(midis) > 1:
                pans = np.linspace(-0.28, 0.28, len(midis))
                counter["pizz"] += 1
            else:
                pans = [0.28 if counter["pizz"] % 2 == 0 else -0.28]
                counter["pizz"] += 1
        else:
            pans = [pan] * len(midis)
        for midi, p in zip(midis, pans):
            y = gen_pizz(midi, dur=dur, salt=next_salt())
            add_mono(music, y, time_s, gain_db, p)
            add_mono(rev_send, y, time_s, gain_db - 16.0, p)

    def add_cel(time_s: float, names, gain_db: float, tau_scale: float = 1.0,
                dur: float = 2.6, pan=None):
        if isinstance(names, str):
            names = [names]
        for name in names:
            midi = NOTE[name]
            y = gen_cel(midi, dur=dur, salt=next_salt(), tau_scale=tau_scale)
            p = float(np.clip((midi - 66) / 24.0, -0.45, 0.45)) if pan is None else pan
            add_mono(music, y, time_s, gain_db, p)
            add_mono(rev_send, y, time_s, gain_db - 10.0, p)

    def add_bass(time_s: float, name: str, gain_db: float, dur: float = 0.85,
                 tau0: float = 0.48):
        y = gen_bass(NOTE[name], dur=dur, salt=next_salt(), tau0=tau0)
        add_mono(music, y, time_s, gain_db, -0.06)
        add_mono(rev_send, y, time_s, gain_db - 28.0, -0.06)

    def add_pad(time_s: float, names, dur: float, gain_db: float):
        chord = None
        for name in names:
            y = gen_pad_note(NOTE[name], dur=dur, salt=next_salt())
            chord = y if chord is None else chord + y
        chord = normalize_peak(chord)
        add_stereo(pad_dry, chord, time_s, gain_db)
        add_stereo(pad_send, chord, time_s, gain_db - 9.0)

    def add_sleigh(time_s: float, gain_db: float, salt: int):
        y = gen_sleigh(salt)
        add_stereo(sleigh_dry, y, time_s, gain_db)
        add_stereo(sleigh_send, y, time_s, gain_db - 8.0)

    def add_tick(beat: int, gain_db: float, time_s=None, downbeat=False):
        t_s = beat_t(beat) if time_s is None else time_s
        is_even = (beat % 2 == 0)
        y = gen_tick(is_even, salt=6100 + beat)
        g = gain_db + (2.0 if downbeat else 0.0)
        pan = 0.06 if is_even else -0.06
        add_mono(music, y, t_s, g, pan)
        add_mono(rev_send, y, t_s, g - 24.0, pan)

    # ================= M1 «Сетка» b0–b16 (0.40–8.40) =================
    for b in range(0, 16):
        add_tick(b, -25.0, downbeat=(b in (0, 4, 8, 12)))
    # Bar 1 (b0–4)
    add_bass(beat_t(0), "F2", -14.0)
    add_bass(beat_t(2), "C3", -14.0)
    add_pizz(beat_t(0), ["F4", "A4"], -15.0)
    add_pizz(beat_t(1), "C5", -15.0)
    add_pizz(beat_t(2), ["F4", "A4"], -15.0)
    add_pizz(beat_t(3), "C5", -15.0)
    # Bar 2 (b4–8)
    add_bass(beat_t(4), "D3", -14.0)
    add_bass(beat_t(6), "G2", -14.0)
    add_bass(beat_t(7), "C3", -14.0)
    add_pizz(beat_t(4), ["D4", "F4", "A4"], -15.0)
    add_pizz(beat_t(5), "A4", -15.0)
    add_pizz(beat_t(6), ["G4", "Bb4"], -15.0)
    add_pizz(beat_t(7), ["E4", "Bb4", "C5"], -15.0)
    # Bar 3 (b8–12)
    add_bass(beat_t(8), "F2", -14.0)
    add_bass(beat_t(10), "D3", -14.0)
    add_pizz(beat_t(8.5), ["A4", "C5"], -15.0)
    add_pizz(beat_t(9.5), "E5", -15.0)
    add_pizz(beat_t(10), ["F#4", "C5"], -15.0)
    add_pizz(beat_t(11), ["A4", "D5"], -15.0)
    add_cel(beat_t(8), "F5", -16.0)
    # Bar 4 (b12–16)
    add_bass(beat_t(12), "G2", -14.0)
    add_bass(beat_t(14), "C3", -14.0)
    add_pizz(beat_t(12), ["G4", "Bb4"], -15.0)
    add_pizz(beat_t(13), "D5", -15.0)
    add_pizz(beat_t(14), ["E4", "Bb4", "C5"], -15.0)
    add_pizz(beat_t(15), "C5", -15.0)

    # ================= M2 «Огоньки» b16–b26 (8.40–13.40) =================
    # Bar 5 (b16–20)
    add_bass(beat_t(16), "F2", -14.0)
    add_bass(beat_t(17.5), "C3", -14.0)
    add_bass(beat_t(18), "Bb2", -14.0)
    add_bass(beat_t(19.5), "F2", -14.0)
    add_pizz(beat_t(16.5), ["A4", "C5"], -15.0)
    add_pizz(beat_t(17.5), "E5", -15.0)
    add_pizz(beat_t(18.5), ["Bb4", "D5"], -15.0)
    add_pizz(beat_t(19.5), "F5", -15.0)
    add_sleigh(beat_t(18), -30.0, salt=5301)
    # Bar 6 (b20–24)
    add_bass(beat_t(20), "G2", -14.0)
    add_bass(beat_t(21.5), "D3", -14.0)
    add_bass(beat_t(22), "C3", -14.0)
    add_bass(beat_t(23.5), "G2", -14.0)
    cascade = [(20.0, "G4"), (20.5, "Bb4"), (21.0, "D5"), (21.5, "F5"),
               (22.0, "E5"), (22.5, "G5"), (23.0, "Bb5"), (23.5, "C6")]
    for i, (b, name) in enumerate(cascade):
        g = -15.0 + 3.0 * i / (len(cascade) - 1)  # linear -15 -> -12 dB
        add_pizz(beat_t(b), name, g)
    add_cel(beat_t(22), "G5", -16.0)
    add_cel(beat_t(23), "Bb5", -16.0)
    for k, b in enumerate((21.0, 22.0, 22.5, 23.0, 23.5)):
        add_sleigh(beat_t(b), -26.0, salt=5310 + k)
    # Bar 7 (b24–26)
    add_bass(beat_t(24), "A2", -14.0, dur=0.9)
    for i, b in enumerate((24.0, 24.5, 25.0, 25.5)):
        add_pizz(beat_t(b), ["A4", "C#5", "E5"], -16.0 + i)
    # STOP HIT b26 (13.40)
    t_stop = beat_t(26)
    add_bass(t_stop, "D2", -11.0)
    add_pizz(t_stop, ["D4", "A4", "F5"], -11.0)
    add_cel(t_stop, "D6", -14.0)
    add_sleigh(t_stop, -24.0, salt=5320)

    # ================= M3 stop-time button (15.40 / 15.65) =================
    add_pizz(15.40, "C4", -16.0)
    add_pizz(15.65, "F3", -16.0)

    # ================= M4 «Холодно» b31–b41 (15.90–20.90) =================
    for b in range(31, 41):
        add_tick(b, -25.0, downbeat=(b in (31, 35, 39)))
    cg = gen_cold_glass(salt=6400, dur=3.2)
    add_stereo(music, cg, 17.40, -30.0)
    add_stereo(rev_send, cg, 17.40, -30.0 - 10.0)

    # ================= M5 «Теплее» waltz 3/4 from b42 (21.40) =================
    # W1 b42–45 (21.40, Fmaj7)
    add_bass(beat_t(42), "F2", -15.0)
    add_pad(beat_t(42), ["F3", "C4", "E4", "A4"], 3.2, -15.0)
    for b in (43, 44):
        add_pizz(beat_t(b), ["A3", "C4", "E4"], -19.0)
    for b, n in ((42, "A4"), (43, "C5"), (44, "F5")):
        add_cel(beat_t(b), n, -13.0)
    # W2 b45–48 (22.90, Bbmaj7)
    add_bass(beat_t(45), "Bb2", -15.0)
    add_pad(beat_t(45), ["Bb2", "F3", "A3", "D4"], 3.2, -15.0)
    for b in (46, 47):
        add_pizz(beat_t(b), ["A3", "D4", "F4"], -19.0)
    add_cel(beat_t(46), "C6", -13.0)
    add_sleigh(beat_t(45), -26.0, salt=5401)
    # W3 b48–51 (24.40, Gm9)
    add_bass(beat_t(48), "G2", -15.0)
    add_pad(beat_t(48), ["G2", "F3", "Bb3", "D4", "A4"], 3.2, -15.0)
    for b in (49, 50):
        add_pizz(beat_t(b), ["Bb3", "D4", "F4"], -19.0)
    for b, n in ((48, "Bb4"), (49, "D5"), (50, "G5")):
        add_cel(beat_t(b), n, -13.0)
    add_sleigh(beat_t(48), -26.0, salt=5402)
    # W4 b51–54 (25.90, C9sus4 -> C9)
    add_bass(beat_t(51), "C3", -15.0)
    add_pad(beat_t(51), ["C3", "G3", "Bb3", "D4", "F4"], 1.7, -15.0)
    add_pad(beat_t(52.5), ["C3", "G3", "Bb3", "E4"], 1.7, -15.0)
    add_pizz(beat_t(52), ["Bb3", "D4", "F4"], -19.0)
    add_pizz(beat_t(53), ["Bb3", "E4"], -19.0)
    add_cel(beat_t(51), "F5", -13.0, dur=2 * BEAT_S)  # 2 beats
    add_cel(beat_t(53), "E5", -13.0)
    add_sleigh(beat_t(51), -26.0, salt=5403)
    # W5 b54 (27.40, Fmaj9)
    add_bass(beat_t(54), "F2", -15.0, dur=3.0, tau0=0.9)
    add_pad(beat_t(54), ["F2", "C3", "G3", "A3", "C4", "E4"], 4.4, -15.0)
    # cel rolled chord [F4,A4,C5,E5,G5,A5], 30 ms roll, -13
    for i, name in enumerate(["F4", "A4", "C5", "E5", "G5", "A5"]):
        add_cel(beat_t(54) + 0.030 * i, name, -13.0)
    add_cel(beat_t(56), "C6", -18.0)
    add_sleigh(beat_t(54), -26.0, salt=5404)
    add_sleigh(28.15, -30.0, salt=5405)

    # W5 pad cosine fade 28.70–29.65 to 0
    i_f0 = int(round(28.70 * SR))
    i_f1 = int(round(29.65 * SR))
    u = np.linspace(0.0, 1.0, i_f1 - i_f0, endpoint=False)
    fade = 0.5 * (1.0 + np.cos(np.pi * u))
    for buf in (pad_dry, pad_send):
        buf[:, i_f0:i_f1] *= fade
        buf[:, i_f1:] = 0.0
    music += pad_dry
    rev_send += pad_send
    music += sleigh_dry
    rev_send += sleigh_send

    # ================= SFX cue table v2 =================
    # Each cue row/occurrence is peak-normalised as a unit (pre-pan mono sum),
    # then placed with its table gain and per-hit pan/relative gain.
    def sfx_add(y, t_s, gain_db, pan, send_db=None):
        add_mono(sfx, y, t_s, gain_db, pan)
        if send_db is not None:
            add_mono(rev_send, y, t_s, gain_db + send_db, pan)

    def add_cue(events, gain_db, send_db=None):
        """events: list of (mono_waveform, time_s, pan, rel_gain_db)."""
        if not events:
            return
        t_min = min(t for _, t, _, _ in events)
        t_max = max(t + len(y) / SR for y, t, _, _ in events)
        n = int(np.ceil((t_max - t_min) * SR)) + 4
        mono = np.zeros(n)
        for y, t, pan, rel in events:
            i = int(round((t - t_min) * SR))
            mono[i:i + len(y)] += db_lin(rel) * y
        pk = float(np.max(np.abs(mono)))
        scale = (1.0 / pk) if pk > 0 else 1.0
        stereo = np.zeros((2, n))
        for y, t, pan, rel in events:
            i = int(round((t - t_min) * SR))
            gl, gr = pan_gains(pan)
            g = db_lin(rel) * scale
            stereo[0, i:i + len(y)] += gl * g * y
            stereo[1, i:i + len(y)] += gr * g * y
        st = stereo * db_lin(gain_db)
        i0 = int(round(t_min * SR))
        add_at(sfx, st, i0)
        if send_db is not None:
            add_at(rev_send, st * db_lin(send_db), i0)

    # B1–B2
    sfx_add(sfx_paw_tap(4001, sine_freq=820.0), 1.400, -16.0, 0.10)          # ruler_tap
    sfx_add(sfx_cap_tip_chime(4002), 1.900, -19.0, 0.30)                    # cap_chime
    add_cue([(gen_pizz(m, dur=0.60, salt=4100 + i), t_w, 0.25 + 0.40 * i / 2.0, 0.0)
             for i, (t_w, m) in enumerate(zip((1.900, 2.400, 2.900), (72, 69, 65)))],
            -14.5)                                                           # six_waddle
    rs = anchors["ruler_snap_s"]
    sfx_add(sfx_res_clack(4015, ping_freq=1046.5), rs, -14.0, -0.10)        # ruler_snap
    sfx_add(sfx_seven_boing(4004), 4.450, -12.5, 0.40)                      # seven_boing
    sfx_add(sfx_res_clack(4005), 4.900, -13.5, 0.10)                        # two_clack
    add_cue([(sfx_marimba(4006, NOTE["G4"]), 5.150, 0.25, 0.0),
             (sfx_marimba(4007, NOTE["E4"]), 5.290, 0.25, 0.0)], -16.0)     # angle_bonk
    add_cue([(sfx_ratchet_click(4200 + i, fc, 12.0), t_r, 0.15, 0.0)
             for i, (t_r, fc) in enumerate(zip((6.400, 6.900, 7.400),
                                               (1600.0, 1850.0, 2100.0)))],
            -15.0)                                                           # ruler_ratchet
    sfx_add(sfx_magnetic_ding(4008), 7.450, -14.0, 0.20)                    # magnetic_ding

    # B3
    add_cue([(gen_pizz(NOTE["A5"], dur=0.45, salt=4300), 8.400, 0.32, 0.0),
             (gen_pizz(NOTE["C6"], dur=0.45, salt=4301), 8.445, 0.32, 0.0)],
            -15.5)                                                           # wink_pluck
    sfx_add(sfx_bulb_pop(NOTE["F5"], 4350), 8.900, -14.0, 0.30)             # bulb_pop_1
    for i, t_f in enumerate((9.400, 10.400)):
        sfx_add(sfx_ruler_flick(4360 + i), t_f, -17.0, -0.15 if i == 0 else 0.35)  # ruler_flick
    sfx_add(sfx_tangerine_plop(4370), 9.900, -15.0, 0.25)                   # tangerine_plop
    # garland_zip: 10 micro-ticks over 0.22 s, spacing prop 0.85^k
    spacings = 0.22 * 0.15 / (1.0 - 0.85 ** 9) * 0.85 ** np.arange(9)
    tz = [10.900]
    for sp in spacings:
        tz.append(tz[-1] + float(sp))
    add_cue([(gen_zip_tick(1500.0 + 2500.0 * k / 9.0, 4400 + k), tz[k],
              -0.40 + 0.80 * k / 9.0, 0.0) for k in range(10)], -20.0)       # garland_zip
    # garland_pops 11.000..12.000 (step 0.25)
    add_cue([(sfx_bulb_pop(NOTE[n], 4410 + i), t_p, -0.35 + 0.70 * i / 4.0, 0.0)
             for i, (t_p, n) in enumerate(zip((11.000, 11.250, 11.500, 11.750, 12.000),
                                              ("F5", "A5", "C6", "E6", "G6")))],
            -14.5)                                                           # garland_pops
    # tangerine_bounce 11.100..12.100
    bounces = [(11.100, 1.00, 0.0), (11.350, 1.12, -1.0), (11.600, 0.94, -2.0),
               (11.850, 1.06, -3.0), (12.100, 0.89, -4.0)]
    add_cue([(sfx_tangerine_bounce(4420 + i, pitch_mult=mult), t_b,
              0.25 if i % 2 == 0 else -0.25, rel)
             for i, (t_b, mult, rel) in enumerate(bounces)], -15.0)          # tangerine_bounce
    sfx_add(sfx_pine_rustle(4430), 11.700, -22.0, -0.45)                    # pine_rustle
    sfx_add(sfx_tumble_poof(4011), 11.950, -16.0, -0.10)                    # pile_poof
    # 13.400 stop_hit is music only (in score above)
    tb = anchors["tangerine_bonk_s"]
    sfx_add(sfx_tangerine_bonk(4016), tb, -13.0, 0.0)                       # tangerine_bonk

    # B4
    for i, t_sw in enumerate((15.950, 16.450, 16.950)):
        sfx_add(sfx_ruler_sweep(4500 + i), t_sw, -16.0, (-0.35, 0.35, -0.15)[i])
    add_cue([(sfx_bulb_off(4510 + i, mtof(NOTE[n])), t_bo, 0.35 - 0.70 * i / 4.0, 0.0)
             for i, (t_bo, n) in enumerate(zip((16.150, 16.400, 16.650, 16.900, 17.150),
                                               ("G6", "E6", "C6", "A5", "F5")))],
            -18.0)                                                           # bulb_off
    for i, t_tr in enumerate((16.200, 16.700)):
        sfx_add(sfx_tangerine_roll(4520 + i), t_tr, -20.0, 0.45 if i == 0 else -0.45)
    sfx_add(sfx_res_clack(4017, ping_freq=880.0), 17.400, -14.0, 0.0)       # ruler_click
    # cold_wind 17.300–20.800 (-30 dB, send -14 dB, wide stereo)
    cw = sfx_cold_wind(4530 + 0, dur=3.5)
    add_stereo(sfx, cw, 17.300, -30.0)
    add_stereo(rev_send, cw, 17.300, -30.0 - 14.0)
    # frost_crackle 17.500–18.600
    add_cue([(tick, 17.500 + toff, pan_c, 0.0) for (toff, pan_c, tick) in sfx_frost_crackle(4550)],
            -27.0)                                                           # frost_crackle
    # teeth_chatter 18.620, 6 clicks 70 ms apart, -1 dB per click
    add_cue([(sfx_teeth_click(4570 + k), 18.620 + 0.070 * k, -0.05, -1.0 * k)
             for k in range(6)], -20.0)                                      # teeth_chatter

    # B5
    sfx_add(gen_cel(NOTE["E6"], dur=1.5, salt=4600, tau_scale=0.4), 20.450, -19.0, 0.30)  # seven_offer tau .30
    sfx_add(sfx_ruler_down(4601), 20.900, -16.0, -0.30)                     # ruler_down
    sfx_add(sfx_warm_glow(4602), 21.400, -15.0, 0.0, send_db=-8.0)          # warm_glow
    add_cue([(sfx_frost_melt(4610 + k, NOTE[n]), 21.600 + 0.160 * k,
              -0.30 + 0.60 * k / 5.0, 0.0)
             for k, n in enumerate(("C6", "D6", "F6", "G6", "A6", "C7"))],
            -21.0)                                                           # frost_melt
    # spiral_gliss 22.500–23.500, 12 notes
    gliss = ["F4", "G4", "A4", "C5", "D5", "F5", "G5", "A5", "C6", "D6", "F6", "A6"]
    add_cue([(gen_cel(NOTE[n], dur=1.8, salt=4700 + i, tau_scale=0.65),
              22.500 + 1.000 * i / (len(gliss) - 1),
              -0.45 + 0.90 * i / (len(gliss) - 1), 0.0)
             for i, n in enumerate(gliss)], -15.0, send_db=-7.0)             # spiral_gliss
    sfx_add(sfx_confirm_bell(4014), 23.400, -14.0, 0.20)                    # approve_chime

    return music, sfx, rev_send


# ---------------------------------------------------------------------------
# Voice chains v2
# ---------------------------------------------------------------------------

def process_voice_take(x: np.ndarray, role: str):
    target = VOICE_TARGET_RMS[role]
    rms_in = active_rms(x)
    trim_db = target - lin_db(rms_in)
    y = x * db_lin(trim_db)
    if role == "NARR":
        y = signal.sosfilt(butter_sos(2, 70.0, "high"), y)
        y = rbj_low_shelf(y, 220.0, 1.5, 0.8)
        y = peaking_eq(y, 450.0, -2.0, 1.0)
        y = peaking_eq(y, 3500.0, 1.5, 1.0)
        y = rbj_high_shelf(y, 9000.0, -1.0, 1.0)
        y = deess_narr(y)
        y = compress_signal(y, thresh_db=-18.0, ratio=2.0, knee_db=6.0,
                            atk_s=0.015, rel_s=0.140, makeup_db=0.0)
        send_db = -20.0
    else:  # CAT (cat_lift already baked into voice2 WAV)
        y = signal.sosfilt(butter_sos(2, 90.0, "high"), y)
        y = rbj_low_shelf(y, 180.0, 2.0, 0.8)
        y = peaking_eq(y, 3200.0, 2.0, 1.2)
        y = rbj_high_shelf(y, 8500.0, -1.5, 1.0)
        y = compress_signal(y, thresh_db=-16.0, ratio=2.5, knee_db=6.0,
                            atk_s=0.008, rel_s=0.090, makeup_db=0.0)
        send_db = -30.0
    return y, send_db, trim_db


def load_voice_lines(voice_dir: str):
    log_path = os.path.join(voice_dir, "voice_log.json")
    if os.path.isfile(log_path):
        with open(log_path, "r", encoding="utf-8") as f:
            log = json.load(f)
        lines = []
        for ln in log["lines"]:
            vid = ln["id"]
            lines.append({
                "id": vid,
                "role": ln["role"],
                "speaker": ln.get("speaker", ""),
                "start_s": float(ln["target_start_s"]),
                "end_s": float(ln["target_end_s"]),
                "window_start_s": float(ln.get("window_start_s", ln["target_start_s"])),
                "window_end_s": float(ln.get("window_end_s", ln["target_end_s"])),
                "wav": os.path.join(voice_dir, f"{vid}.wav"),
            })
        anchors = {
            "ruler_snap_s": float(log.get("anchors", {}).get("ruler_snap_s", FALLBACK_ANCHORS["ruler_snap_s"])),
            "tangerine_bonk_s": float(log.get("anchors", {}).get("tangerine_bonk_s", FALLBACK_ANCHORS["tangerine_bonk_s"])),
        }
        return lines, anchors
    lines = [{"id": v, "role": r, "speaker": "", "start_s": s, "end_s": e,
              "window_start_s": s, "window_end_s": e,
              "wav": os.path.join(voice_dir, f"{v}.wav")}
             for (v, r, s, e) in FALLBACK_LINES]
    return lines, dict(FALLBACK_ANCHORS)


def build_voice(voice_dir: str, lines):
    voice_bus = new_bus()
    voice_send = new_bus()
    info = []
    for ln in lines:
        x, sr = sf.read(ln["wav"], dtype="float64", always_2d=False)
        if sr != SR:
            raise ValueError(f"{ln['wav']}: expected {SR} Hz, got {sr}")
        if x.ndim > 1:
            x = x[:, 0]
        y, send_db, trim_db = process_voice_take(x, ln["role"])
        i0 = int(round(ln["start_s"] * SR))
        add_at(voice_bus, np.stack([y, y], axis=0), i0)
        add_at(voice_send, np.stack([y, y], axis=0) * db_lin(send_db), i0)
        info.append({
            "id": ln["id"], "role": ln["role"], "speaker": ln["speaker"],
            "start_s": ln["start_s"], "end_s": ln["end_s"],
            "placed_start_s": i0 / SR, "placed_end_s": (i0 + len(y)) / SR,
            "dur_s": len(y) / SR, "trim_db": trim_db,
            "processed_active_rms_db": lin_db(active_rms(y)),
            "processed_full_rms_db": lin_db(float(np.sqrt(np.mean(y ** 2)))),
        })
    return voice_bus, voice_send, info


# ---------------------------------------------------------------------------
# Ducking
# ---------------------------------------------------------------------------

def duck_shape(windows):
    shape = np.zeros(TOTAL_SAMPLES)
    for ts, te in windows:
        i0 = max(0, int(round((ts - DUCK_ATK_S) * SR)))
        i1 = int(round(ts * SR))
        i2 = int(round(te * SR))
        i3 = min(TOTAL_SAMPLES, int(round((te + DUCK_REL_S) * SR)))
        if i1 > i0:
            u = np.arange(i1 - i0) / float(i1 - i0)
            shape[i0:i1] = np.maximum(shape[i0:i1], 0.5 * (1.0 - np.cos(np.pi * u)))
        if i2 > i1:
            shape[i1:i2] = 1.0
        if i3 > i2:
            u = np.arange(i3 - i2) / float(i3 - i2)
            shape[i2:i3] = np.maximum(shape[i2:i3], 0.5 * (1.0 + np.cos(np.pi * u)))
    return shape


def local_music_dip_curve(windows_by_id, dips):
    """Extra music attenuation (dB, positive number) strictly inside line windows."""
    curve = np.zeros(TOTAL_SAMPLES)
    for vid, extra_db in dips.items():
        if extra_db <= 0 or vid not in windows_by_id:
            continue
        ts, te = windows_by_id[vid]
        i0 = int(round(ts * SR))
        i1 = int(round(te * SR))
        w = i1 - i0
        if w <= 8:
            continue
        ramp = min(int(round(0.050 * SR)), w // 4)
        env = np.ones(w)
        if ramp > 0:
            r = 0.5 * (1.0 - np.cos(np.pi * np.arange(ramp) / ramp))
            env[:ramp] = r
            env[-ramp:] = r[::-1]
        curve[i0:i1] = np.maximum(curve[i0:i1], extra_db * env)
    return curve


# ---------------------------------------------------------------------------
# Limiter / master
# ---------------------------------------------------------------------------

def lookahead_limiter(x: np.ndarray, ceiling_db: float = CEILING_DBTP,
                      os_factor: int = 4, look_ms: float = 5.0,
                      rel_ms: float = 60.0) -> np.ndarray:
    ceil = db_lin(ceiling_db)
    fs4 = SR * os_factor
    x4 = signal.resample_poly(x, os_factor, 1, axis=1)
    peak = np.max(np.abs(x4), axis=0)
    g_t = np.minimum(1.0, ceil / np.maximum(peak, 1e-12))
    if np.min(g_t) >= 1.0:
        return x.copy()
    L = int(round(look_ms / 1000.0 * fs4))
    if L % 2:
        L += 1
    g_la = minimum_filter1d(g_t, size=L + 1, origin=-(L // 2), mode="nearest")
    ca = 1.0 - np.exp(-1.0 / ((look_ms / 1000.0) / 4.0 * fs4))
    cr = 1.0 - np.exp(-1.0 / (rel_ms / 1000.0 * fs4))
    g = np.empty_like(g_la)
    prev = 1.0
    for i in range(len(g_la)):
        tgt = g_la[i]
        if tgt < prev:
            prev += (tgt - prev) * ca
        else:
            prev += (tgt - prev) * cr
        g[i] = prev
    g = np.minimum(g, g_t)
    y4 = x4 * g
    y = signal.resample_poly(y4, 1, os_factor, axis=1)
    return np.clip(y, -ceil, ceil)


# ---------------------------------------------------------------------------
# Clarity measurement
# ---------------------------------------------------------------------------

def voice_band(x: np.ndarray) -> np.ndarray:
    sos = butter_sos(4, [300.0, 4000.0], "bandpass")
    return signal.sosfiltfilt(sos, x, axis=1)


def rms_db(x: np.ndarray) -> float:
    return 20.0 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-15)


def clarity_margins(voice_bus, comp_bus, lines):
    vb = voice_band(voice_bus)
    cb = voice_band(comp_bus)
    rows = []
    for ln in lines:
        a = int(round(ln["start_s"] * SR))
        b = int(round(ln["end_s"] * SR))
        v = rms_db(vb[:, a:b])
        m = rms_db(cb[:, a:b])
        rows.append((ln["id"], ln["start_s"], ln["end_s"], v, m, v - m))
    return rows


# ---------------------------------------------------------------------------
# Main render
# ---------------------------------------------------------------------------

def render(voice_dir: str, out_path: str, gain_db: float | None = None,
           verbose: bool = True):
    if gain_db is None:
        gain_db = CALIBRATED_GAIN_DB

    lines, anchors = load_voice_lines(voice_dir)
    music, sfx, rev_send_music_sfx = build_music_and_sfx(anchors)
    music *= db_lin(MUSIC_TRIM_DB)
    sfx *= db_lin(SFX_TRIM_DB)

    voice_bus, voice_send, placements = build_voice(voice_dir, lines)
    rev_send = rev_send_music_sfx + voice_send
    ir = build_reverb_ir()
    rev_wet = reverb_wet(rev_send, ir, wet_db=-13.0)

    windows = [(ln["start_s"], ln["end_s"]) for ln in lines]
    windows_by_id = {ln["id"]: (ln["start_s"], ln["end_s"]) for ln in lines}
    shape = duck_shape(windows)
    extra_curve = local_music_dip_curve(windows_by_id, LOCAL_MUSIC_DIPS)
    music_duck_db = DUCK_DEPTH_DB * shape - extra_curve
    music_gain = 10.0 ** (music_duck_db / 20.0)
    sfx_gain = 10.0 ** (SFX_DUCK_DEPTH_DB * shape / 20.0)
    music_ducked = music * music_gain[None, :]
    sfx_ducked = sfx * sfx_gain[None, :]

    master = voice_bus + music_ducked + sfx_ducked + rev_wet

    # Program fade to zero by 29.65 s (reverb tails included)
    i_p0 = int(round(PROGRAM_FADE_START_S * SR))
    i_p1 = int(round(PROGRAM_FADE_END_S * SR))
    if i_p1 > i_p0:
        u = np.linspace(0.0, 1.0, i_p1 - i_p0, endpoint=False)
        master[:, i_p0:i_p1] *= 0.5 * (1.0 + np.cos(np.pi * u))
        master[:, i_p1:] = 0.0

    # DC high-pass 22 Hz, static gain
    master = signal.sosfilt(butter_sos(2, MASTER_HPF_HZ, "high"), master, axis=1)
    master *= db_lin(gain_db)

    # True-peak limiter
    master = lookahead_limiter(master, ceiling_db=CEILING_DBTP)

    # TPDF dither (±1 LSB @ 24-bit), then hard-zero edges AFTER dither
    rng_d = rng_for(9001)
    lsb = 1.0 / 8388608.0
    dither = (rng_d.random((TOTAL_SAMPLES, 2)) - rng_d.random((TOTAL_SAMPLES, 2))) * lsb
    out = master.T + dither
    out[:SILENCE_HEAD_N, :] = 0.0
    out[SILENCE_TAIL_N:, :] = 0.0

    out_dir = os.path.dirname(os.path.abspath(out_path))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    sf.write(out_path, out, SR, subtype="PCM_24")

    comp = music_ducked + sfx_ducked
    margins = clarity_margins(voice_bus, comp, lines)

    if verbose:
        print(f"gain_db={gain_db:+.3f}  music_trim={MUSIC_TRIM_DB:+.2f}  "
              f"sfx_trim={SFX_TRIM_DB:+.2f}  local_dips={LOCAL_MUSIC_DIPS}")
        print(f"anchors: ruler_snap={anchors['ruler_snap_s']:.3f} s, "
              f"tangerine_bonk={anchors['tangerine_bonk_s']:.3f} s")
        print("voice placements (processed):")
        for p in placements:
            print(f"  {p['id']} {p['role']:4s} {p['speaker']:6s} "
                  f"placed {p['placed_start_s']:.3f}-{p['placed_end_s']:.3f} s "
                  f"(log {p['start_s']:.3f}-{p['end_s']:.3f}) trim {p['trim_db']:+.2f} dB  "
                  f"active-rms {p['processed_active_rms_db']:+.2f}  full-rms {p['processed_full_rms_db']:+.2f} dBFS")
        print("stem RMS dBFS (full 30 s):")
        print(f"  voice {rms_db(voice_bus):+.2f}   music raw {rms_db(music):+.2f}   "
              f"music ducked {rms_db(music_ducked):+.2f}")
        print(f"  sfx raw {rms_db(sfx):+.2f}   sfx ducked {rms_db(sfx_ducked):+.2f}   "
              f"rev wet {rms_db(rev_wet):+.2f}")
        print("voice-band (300-4000 Hz) clarity margins inside line windows:")
        for vid, ts, te, v, m, margin in margins:
            flag = "PASS" if margin >= 4.5 else "FAIL"
            print(f"  {vid} [{ts:.3f}-{te:.3f}]: voice {v:+.2f} dB, "
                  f"music+sfx {m:+.2f} dB, margin {margin:+.2f} dB {flag}")
        print(f"mix pre-dither peak (dBFS): {lin_db(np.max(np.abs(master))):+.2f}")

    rb, sr_rb = sf.read(out_path, dtype="float64", always_2d=True)
    checks = {
        "sr": sr_rb == SR,
        "channels": rb.shape[1] == 2,
        "samples": rb.shape[0] == TOTAL_SAMPLES,
        "duration_30s": abs(rb.shape[0] / sr_rb - DUR_S) < 1e-12,
        "zero_head": bool(np.all(rb[:SILENCE_HEAD_N, :] == 0.0)),
        "zero_tail": bool(np.all(rb[SILENCE_TAIL_N:, :] == 0.0)),
        "no_clip": bool(np.max(np.abs(rb)) < 1.0),
    }
    if verbose:
        print("read-back:", ", ".join(f"{k}={'PASS' if v else 'FAIL'}" for k, v in checks.items()))
        print(f"  max |sample| = {np.max(np.abs(rb)):.6f} "
              f"({lin_db(np.max(np.abs(rb))):+.2f} dBFS)")
    return checks, margins


def main(argv):
    voice_dir = argv[1] if len(argv) > 1 else "voice"
    out_path = argv[2] if len(argv) > 2 else "mix.wav"
    gain_db = None
    if len(argv) > 3:
        gain_db = float(argv[3])
    elif os.environ.get("SOUND_GAIN_DB"):
        gain_db = float(os.environ["SOUND_GAIN_DB"])
    checks, margins = render(voice_dir, out_path, gain_db)
    all_ok = all(checks.values()) and all(m[5] >= 4.5 for m in margins)
    sys.exit(0 if all_ok else 2)


if __name__ == "__main__":
    main(sys.argv)
