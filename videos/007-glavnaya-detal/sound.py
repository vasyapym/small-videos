#!/usr/bin/env python3
"""«Главная деталь» — 30.000 s sound build, revision 93-opus-high.

Basis: spec.md + music.md + sfx.md (recipes/tables stay) with the deltas of
round-1/harvest/93-opus-high/audio-deltas.md:
  * 7 voice lines (L01..L06 + four-voice chorus L07), one voice chain for all:
    HP 80 male / 100 female, LP 15500, EQ (220,+0.8,0.8)(3000,+2.0,0.8)(9000,+1.0,0.7),
    compressor 1.6:1 / -20 dBFS / max 3 dB, de-ess for baya & xenia, tanh saturation,
    active RMS -20 dBFS, line gain, soft cap -7 dBFS, bay send -17 dB (L07 chorus -13 dB).
  * music notes/chords/motif/F rule/final A5 unchanged; duck -4 dB, attack 80 ms, release 450 ms;
    calibration: music over 20.80-28.65 at V-10 LU +-1, bed 13.20-16.90 at V-16 LU +-2;
    clarity floor 7 dB (core: voice vs music+sfx+bed+reverbs in 300-4000 Hz);
    L04-only S15 duck -6 dB (was 15 dB); S15 level -15 dBFS and glow send -11 dB kept from the
    previous build; S17b exempt from SFX ducking kept.
  * SFX retimed per audio-deltas section 7; snow puff S18 (11.78) and mug clink S19 (27.45)
    appended to the table so existing rng indices do not move; deleted pips S08c/S08d keep
    their table slots as skipped placeholders for the same reason.
  * master unchanged: HP 22 Hz, edge envelope, -16.0 LUFS +-0.5, 4x oversampled lookahead
    limiter -1.8 dBTP, TPDF dither 24-bit, exact-zero edges [0,9600) and [1428000,1440000).

Usage:  sound.py [voice_dir] [out_wav]
Defaults: voice_dir = <this dir>/voice, out_wav = <this dir>/mix.wav
Deps: numpy, scipy, soundfile. Deterministic: SEED=20270, byte-identical repeat.

Buses: voice 0 dB width 1; music MUSIC_TRIM width 1; sfx SFX_TRIM width 0.9;
bed (hush, diesel, tyre roll) BED_TRIM width 1; rev_bay / rev_glow returns 0 dB width 1.
rng(event) = default_rng([SEED, bank, index]): bank 1 voice, 2 music, 3 sfx,
4 reverb IR (index 0 bay, 1 glow; right channel = [SEED,4,index,1]), 5 dither ([SEED,5,0]).
"""
import csv
import json
import math
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import minimum_filter1d
from scipy.signal import fftconvolve

# ----------------------------------------------------------------------------
# Constants
# ----------------------------------------------------------------------------
SR = 48000
N = 1440000                  # 30.000 s exactly
SEED = 20270
ZERO = [(0, 9600), (1428000, 1440000)]   # [0, 0.200 s) and [29.750, 30.000 s)

MUSIC_TRIM = 0.0             # dB, calibration section 8b/8e
BED_TRIM = 0.0               # dB, calibration section 8c
SFX_TRIM = 0.0               # dB, stays 0 unless a listener reports a problem (8d)
MASTER_LUFS = -16.0
CEIL_DBTP = -1.8
GAP_HOLD = 0.40              # spec 7: gap between lines under 0.40 s holds the duck

# Voice lines — revision 93-opus-high audio-deltas sections 1, 5, 6, 8.
# id: line gain dB, pan, gender (HP 80 male / 100 female), bay send dB, de-ess, chorus spread
VOICE_META = {
    "L01": dict(gain=0.0,  pan=+0.14, gender="m", bay=-17.0, deess=False, spread=False),   # Женя / eugene
    "L02": dict(gain=0.0,  pan=+0.04, gender="f", bay=-17.0, deess=True,  spread=False),   # Оля / xenia
    "L03": dict(gain=0.0,  pan=-0.08, gender="m", bay=-17.0, deess=False, spread=False),   # Игорь / aidar
    "L04": dict(gain=+0.5, pan=+0.14, gender="m", bay=-17.0, deess=False, spread=False),   # Женя / eugene
    "L05": dict(gain=+0.5, pan=-0.04, gender="f", bay=-17.0, deess=True,  spread=False),   # Даша / baya
    "L06": dict(gain=+0.5, pan=-0.04, gender="f", bay=-17.0, deess=True,  spread=False),   # Даша / baya
    "L07": dict(gain=-1.0, pan=0.00,  gender="m", bay=-13.0, deess=True,  spread=True),    # all four chorus; authored 0 dB -> -1 dB per spec 9e (limiter GR > 3 dB at 27.49 s)
}
VOICE_ORDER = ["L01", "L02", "L03", "L04", "L05", "L06", "L07"]
VOICE_ROLES = {"L01": "Женя", "L02": "Оля", "L03": "Игорь", "L04": "Женя", "L05": "Даша", "L06": "Даша", "L07": "all"}
# one preset for all (audio-deltas section 5)
VOICE_CHAIN = dict(
    hp_male=80.0, hp_female=100.0, lp=15500.0,
    eq=[(220.0, +0.8, 0.8), (3000.0, +2.0, 0.8), (9000.0, +1.0, 0.7)],
    comp_thr=-20.0, comp_ratio=1.6, comp_knee=6.0, comp_att=0.008, comp_rel=0.120, comp_max_red=3.0,
    drive=1.05, rms_target=-20.0, soft_cap=-7.0,
)
DEESS_SPEAKERS = {"baya", "xenia"}
# chorus spread for L07 (mono chorus WAV): decorrelated side = -12 dB copy delayed 7 ms,
# opposite sign on L/R (mid unchanged -> mono-compatible)
CHORUS_SPREAD_SIDE_DB = -12.0
CHORUS_SPREAD_DELAY_MS = 7.0

# Ducking (audio-deltas section 6: music -4 dB, attack 80 ms, release 450 ms; sfx/bed unchanged)
DUCK = {
    "music": {"db": -4.0, "attack": 0.080, "release": 0.450, "pre": 0.060},
    "sfx": {"db": -2.0, "attack": 0.040, "release": 0.140, "pre": 0.020},
    "bed": {"db": -3.0, "attack": 0.100, "release": 0.300, "pre": 0.060},
}
SFX_NOT_DUCKED = {"S15", "S13", "S08a", "S17b"}   # star, precision пип, first distant пип, bow «тук» (kept from the previous build)

# --- kept clarity fix (previous build) + revision change (audio-deltas section 6) ---
# S15 level -2 dB and glow send -3 dB kept; S17b exemption kept.
# L04-only duck: 15 dB in the previous build -> -6 dB now ("use -6 dB for L04 so the bloom stays joyful").
# Option (per audio-deltas): if «Вот и» is masked, lower only the star's glow tail by up to 3 dB.
S15_LEVEL_DB = -15.0          # authored (sfx.md): -13.0 dBFS peak; previous fix -2 dB kept
S15_GLOW_SEND_DB = -11.0      # authored (sfx.md): -8.0 dB; previous fix -3 dB kept
S15_L04_DUCK_DB = 6.0         # revision: L04-only duck depth on S15 dry + bay/glow sends
S15_GLOW_TAIL_TRIM_DB = 0.0   # extra attenuation of ONLY S15's glow send inside the L04 window (0..3 dB allowance)
S15_L04_DUCK_LEAD_S = 0.150   # duck starts this long before L04's audible start (attack 80 ms), 200 ms release
S15_L04_DUCK_ATT_S = 0.080
S15_L04_DUCK_REL_S = 0.200
# S19 mug clink: authored -20 dBFS peak (audio-deltas section 7).
# Spec section 9e remedy for the limiter reducing > 3 dB at 27.493-27.517 s: first tried
# S19 at -21 dBFS (did not suffice: max GR 3.17 dB) -> reverted to the authored -20 dBFS and
# lowered the event at that moment, the L07 chorus line, by 1 dB (0 -> -1.0 dB, inside the
# +-1.5 dB voice line-gain range).
S19_LEVEL_DB = -20.0
S19_LEVEL_AUTHORED_DB = -20.0
# Distant off-screen pips S08a/S08b: authored peak -31 dBFS (sfx.md S08a) with the revision's
# "distant, bay send +4 dB" treatment. Because L03 (aidar, 6.75-9.552 s) overruns its 8.72 s
# latest end, the pips' bay return (send -4 dB, RT60 0.85 s) rings inside L03's clarity window.
# Spec section 12 safe range allows any SFX level +-2 dB: the two distant pips are set -1 dB
# (peak -32 dBFS) to keep the voice clear; bay send stays -4 dB (+4 dB as authored).
S08_LEVEL_DB = -32.0
S08_LEVEL_AUTHORED_DB = -31.0
# calibration targets (audio-deltas section 6)
MUSIC_TARGET_BELOW_V_LU = 10.0   # music over 20.80-28.65 at V - 10 LU +-1
CLARITY_FLOOR_DB = 7.0           # core margin voice vs music+sfx+bed+reverbs, 300-4000 Hz (was 9)

# Music instrument table (music.md section 3)
INSTR = {
    "piano": {"level_db": -20.0, "pan": -0.12, "bay": -16.0, "glow": None},
    "pizz": {"level_db": -20.0, "pan": +0.18, "bay": -15.0, "glow": None},
    "pizz_m": {"level_db": -20.0, "pan": +0.18, "bay": -15.0, "glow": None},
    "bass": {"level_db": -19.0, "pan": 0.00, "bay": -26.0, "glow": None},
    "celesta": {"level_db": -22.0, "pan": -0.18, "bay": None, "glow": -11.0},
    "glock": {"level_db": -27.0, "pan": +0.24, "bay": None, "glow": -10.0},
    "harp": {"level_db": -23.0, "pan": +0.10, "bay": None, "glow": -12.0},
    "shaker": {"level_db": -37.0, "pan": +0.30, "bay": -18.0, "glow": None},
}
NO_JITTER_TIMES = (0.25, 2.15, 2.36, 16.90, 17.95, 20.65, 28.75, 28.90)


# ----------------------------------------------------------------------------
# Generic helpers
# ----------------------------------------------------------------------------
def db2lin(db):
    return 10.0 ** (np.asarray(db, dtype=np.float64) / 20.0)


def lin2db(x):
    return 20.0 * np.log10(np.maximum(np.asarray(x, dtype=np.float64), 1e-30))


def rms_db(x):
    return float(lin2db(math.sqrt(float(np.mean(np.square(x))))))


def pan_gains(p):
    a = (np.asarray(p, dtype=np.float64) + 1.0) * math.pi / 4.0
    return np.cos(a), np.sin(a)


def pan_mono(x, p):
    l, r = pan_gains(p)
    return np.stack([x * l, x * r], axis=1)


def bp_sos(lo, hi, order=2):
    return signal.butter(order, [lo, hi], btype="bandpass", fs=SR, output="sos")


def lp_sos(fc, order=2):
    return signal.butter(order, fc, btype="lowpass", fs=SR, output="sos")


def hp_sos(fc, order=2):
    return signal.butter(order, fc, btype="highpass", fs=SR, output="sos")


def peaking_sos(f0, gain_db, Q):
    """RBJ peaking EQ biquad as an sos row."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * f0 / SR
    al = math.sin(w0) / (2.0 * Q)
    cw = math.cos(w0)
    b0, b1, b2 = 1.0 + al * A, -2.0 * cw, 1.0 - al * A
    a0, a1, a2 = 1.0 + al / A, -2.0 * cw, 1.0 - al / A
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def attack_env(t, a):
    return 0.5 * (1.0 - np.cos(np.pi * np.clip(t / a, 0.0, 1.0)))


def cosine_up(t, t0, t1):
    u = np.clip((t - t0) / (t1 - t0), 0.0, 1.0)
    return 0.5 * (1.0 - np.cos(np.pi * u))


def cosine_down(t, t0, t1):
    u = np.clip((t - t0) / (t1 - t0), 0.0, 1.0)
    return 0.5 * (1.0 + np.cos(np.pi * u))


def smoothstep(u):
    u = np.clip(u, 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def phase_from_f(f, dt):
    ph = np.zeros_like(f)
    if len(f) > 1:
        ph[1:] = np.cumsum(0.5 * (f[1:] + f[:-1]) * dt)
    return 2.0 * np.pi * ph


def noise_bp(rng, n, lo, hi, order=2, rms=1.0):
    x = rng.standard_normal(n)
    x = signal.sosfilt(bp_sos(lo, hi, order), x)
    s = float(np.std(x))
    return x * (rms / s) if s > 0 else x


def pink_noise(rng, n):
    w = rng.standard_normal(n)
    W = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    shape = 1.0 / np.sqrt(np.maximum(f, 20.0))
    shape[0] = 0.0
    out = np.fft.irfft(W * shape, n=n)
    return out / np.std(out)


def rbj_bp_sos(fc, Q):
    """RBJ bandpass (constant 0 dB peak gain) biquad."""
    w0 = 2.0 * math.pi * fc / SR
    cw = math.cos(w0)
    al = math.sin(w0) / (2.0 * Q)
    a0 = 1.0 + al
    return np.array([[al / a0, 0.0, -al / a0, 1.0, -2.0 * cw / a0, (1.0 - al) / a0]])


def tv_bank(x, centres, kind="bp", Q=1.41, n_grid=25, fade=None):
    """Time-varying filter by blending a grid of fixed filters (centres per sample).
    kind 'bp' -> RBJ bandpass Q; kind 'lp' -> Butterworth order 2 lowpass (Fc = centre)."""
    c = np.asarray(centres, dtype=np.float64)
    cmin, cmax = float(np.min(c)), float(np.max(c))
    if cmax - cmin < 1e-9:
        grid = np.array([cmin])
    else:
        grid = np.geomspace(cmin, cmax, n_grid)
    Y = np.empty((len(grid), len(x)))
    for i, fc in enumerate(grid):
        if kind == "bp":
            Y[i] = signal.sosfilt(rbj_bp_sos(float(fc), Q), x)
        else:
            Y[i] = signal.sosfilt(lp_sos(float(fc), 2), x)
    if len(grid) == 1:
        return Y[0]
    pos = (np.log(c) - math.log(cmin)) / (math.log(cmax) - math.log(cmin)) * (len(grid) - 1)
    pos = np.clip(pos, 0.0, len(grid) - 1)
    i0 = np.minimum(np.floor(pos).astype(int), len(grid) - 2)
    w = pos - i0
    ar = np.arange(len(x))
    return Y[i0, ar] * (1.0 - w) + Y[i0 + 1, ar] * w


def add_at(buf, start_sample, x, gain=1.0):
    """Add x (mono 1D -> both channels, or stereo (m,2)) into buf (N,2) at start_sample."""
    s = int(start_sample)
    if s >= len(buf):
        return
    if s < 0:
        x = x[-s:]
        s = 0
    m = min(len(x), len(buf) - s)
    if m <= 0:
        return
    if x.ndim == 1:
        buf[s:s + m, 0] += gain * x[:m]
        buf[s:s + m, 1] += gain * x[:m]
    else:
        buf[s:s + m] += gain * x[:m]


def active_rms(x, win_s=0.020, hop_s=0.010, below_db=25.0):
    """RMS over windows within below_db of the loudest window (spec convention)."""
    x = np.asarray(x, dtype=np.float64)
    if x.ndim > 1:
        p_all = np.mean(x * x, axis=1)
    else:
        p_all = x * x
    n = len(p_all)
    w = int(round(win_s * SR))
    h = int(round(hop_s * SR))
    if n < w:
        return float(np.sqrt(np.mean(p_all)))
    cs = np.concatenate([[0.0], np.cumsum(p_all)])
    starts = np.arange(0, n - w + 1, h)
    ms = (cs[starts + w] - cs[starts]) / w
    keep = ms >= ms.max() * db2lin(-below_db)
    return float(np.sqrt(np.mean(ms[keep])))


def width(x, w):
    if abs(w - 1.0) < 1e-12:
        return x
    mm = 0.5 * (x[:, 0] + x[:, 1])
    ss = 0.5 * (x[:, 0] - x[:, 1]) * w
    return np.stack([mm + ss, mm - ss], axis=1)


# ----------------------------------------------------------------------------
# Reverb impulse responses (spec section 5)
# ----------------------------------------------------------------------------
def build_ir(kind):
    """bay: index 0; glow: index 1. Independent noise for L (rng [SEED,4,index]) and
    R (rng [SEED,4,index,1]). Each channel normalised to sqrt(sum h^2) = 1."""
    if kind == "bay":
        idx, rt60, pre, length = 0, 0.85, 0.014, 1.10
        bands = [(180.0, 2500.0, 0.0, 1.0), (2500.0, 6500.0, -5.0, 0.55)]
        taps = [(17.0, -9.0, -0.5), (23.0, -11.0, +0.6), (31.0, -13.0, -0.2), (43.0, -15.0, +0.35)]
    elif kind == "glow":
        idx, rt60, pre, length = 1, 1.80, 0.022, 2.20
        bands = [(400.0, 3000.0, 0.0, 1.0), (3000.0, 7500.0, -4.0, 0.60)]
        taps = []
    else:
        raise ValueError(kind)
    n = int(round(length * SR))
    t = np.arange(n) / SR
    tp = t - pre
    active = tp >= 0.0
    tpc = np.where(active, tp, 0.0)
    onset = np.where(active, attack_env(tpc, 0.006), 0.0)
    ir = np.zeros((n, 2))
    for ch in range(2):
        rng = np.random.default_rng([SEED, 4, idx] if ch == 0 else [SEED, 4, idx, 1])
        w = rng.standard_normal(n)
        noise = np.zeros(n)
        for lo, hi, g_db, mul in bands:
            b = signal.sosfilt(bp_sos(lo, hi, 2), w)
            sb = float(np.std(b))
            if sb > 0:
                b = b / sb            # each band at unit RMS at onset; band dB applies to RMS
            dec = np.where(active, np.exp(-6.91 * tpc / (rt60 * mul)), 0.0)
            noise += db2lin(g_db) * b * dec
        h = noise * onset
        for ms, g_db, p in taps:
            i = int(round(ms * 1e-3 * SR))
            if i < n:
                gl, gr = pan_gains(p)
                h[i] += db2lin(g_db) * (gl if ch == 0 else gr)
        e = math.sqrt(float(np.sum(h * h)))
        ir[:, ch] = h / e
    return ir


def reverb(x, ir):
    """Stereo convolution (L x L, R x R), truncated to N."""
    out = np.zeros((N, 2))
    for ch in range(2):
        y = fftconvolve(x[:, ch], ir[:, ch], mode="full")
        m = min(len(y), N)
        out[:m, ch] = y[:m]
    return out


# ----------------------------------------------------------------------------
# Voice bus (spec section 6) + measured timings
# ----------------------------------------------------------------------------
def trim_voice(x):
    """Trim at -40 dB below peak, keep 10 ms head and 30 ms tail; fades 5 ms in, 20 ms out."""
    peak = float(np.max(np.abs(x)))
    thr = peak * db2lin(-40.0)
    above = np.flatnonzero(np.abs(x) >= thr)
    first, last = int(above[0]), int(above[-1])
    s = max(0, first - int(round(0.010 * SR)))
    e = min(len(x), last + 1 + int(round(0.030 * SR)))
    y = x[s:e].copy()
    n = len(y)
    ni = int(round(0.005 * SR))
    no = int(round(0.020 * SR))
    y[:ni] *= 0.5 * (1.0 - np.cos(np.pi * np.arange(ni) / ni))
    y[n - no:] *= 0.5 * (1.0 + np.cos(np.pi * np.arange(no) / no))
    return y, (first - s, last - s + 1)


def deess(x, thr_db=-30.0, ratio=2.0, max_red_db=3.0, att=0.002, rel=0.060):
    """Band 5500-8500 Hz; 5 ms band RMS above -30 dBFS -> 2:1 reduction, max 3 dB."""
    band = signal.sosfilt(bp_sos(5500.0, 8500.0, 2), x)
    w = int(round(0.005 * SR))
    pad = w // 2
    p = band * band
    pp = np.concatenate([np.zeros(pad), p, np.zeros(w - pad)])
    cs = np.concatenate([[0.0], np.cumsum(pp)])
    env = np.sqrt(np.maximum((cs[w:w + len(x)] - cs[:len(x)]) / w, 0.0))
    env_db = 20.0 * np.log10(np.maximum(env, 1e-10))
    over = np.maximum(env_db - thr_db, 0.0)
    target = np.minimum(over * (1.0 - 1.0 / ratio), max_red_db)
    ca = 1.0 - math.exp(-1.0 / (att * SR))
    cr = 1.0 - math.exp(-1.0 / (rel * SR))
    red = np.empty(len(x))
    s = 0.0
    for i, t in enumerate(target.tolist()):
        if t > s:
            s += (t - s) * ca
        else:
            s += (t - s) * cr
        red[i] = s
    g = 10.0 ** (-red / 20.0)
    return x - band + band * g, float(np.max(red))


def compress(x, thr_db=-22.0, ratio=2.0, knee=6.0, att=0.008, rel=0.120, max_red=5.0):
    """Threshold -22 dBFS RMS (10 ms window), 2:1, 6 dB soft knee, attack 8 ms,
    release 120 ms, max reduction 5 dB."""
    w = int(round(0.010 * SR))
    pad = w // 2
    p = x * x
    pp = np.concatenate([np.zeros(pad), p, np.zeros(w - pad)])
    cs = np.concatenate([[0.0], np.cumsum(pp)])
    ms = (cs[w:w + len(x)] - cs[:len(x)]) / w
    lvl_db = 10.0 * np.log10(np.maximum(ms, 1e-20))
    over = lvl_db - thr_db
    red = np.zeros(len(x))
    k = (over > -knee / 2.0) & (over < knee / 2.0)
    a = over >= knee / 2.0
    red[k] = (1.0 - 1.0 / ratio) * (over[k] + knee / 2.0) ** 2 / (2.0 * knee)
    red[a] = (1.0 - 1.0 / ratio) * over[a]
    red = np.minimum(red, max_red)
    ca = 1.0 - math.exp(-1.0 / (att * SR))
    cr = 1.0 - math.exp(-1.0 / (rel * SR))
    grin = np.empty(len(x))
    s = 0.0
    for i, t in enumerate(red.tolist()):
        if t > s:
            s += (t - s) * ca
        else:
            s += (t - s) * cr
        grin[i] = s
    return x * 10.0 ** (-grin / 20.0), float(np.max(grin))


def soft_cap(x, cap_db=-7.0, knee_frac=0.7):
    """Soft-cap peak at cap_db: linear below knee_frac*cap, tanh knee above, max = cap."""
    cap = float(db2lin(cap_db))
    knee = knee_frac * cap
    a = np.abs(x)
    over = a > knee
    out = x.copy()
    out[over] = np.sign(x[over]) * (knee + (cap - knee) * np.tanh((a[over] - knee) / (cap - knee)))
    return out


def load_voice_tables(voice_dir):
    """Read voice.csv (placement, speaker) and voice_log.json (measured audible speech).
    If voice_log.json is missing, measure the start/end from the WAVs themselves."""
    voice_dir = Path(voice_dir)
    rows = {}
    with open(voice_dir / "voice.csv", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            rows[r["id"]] = r
    log_path = voice_dir / "voice_log.json"
    audible = {}
    if log_path.exists():
        for e in json.loads(log_path.read_text(encoding="utf-8")):
            audible[e["id"]] = e
    voices = []
    for vid in VOICE_ORDER:
        r = rows[vid]
        meta = VOICE_META[vid]
        wav = voice_dir / f"{vid}.wav"
        x, fs = sf.read(str(wav), dtype="float64", always_2d=False)
        if fs != SR:
            raise ValueError(f"{wav}: sample rate {fs} != {SR}")
        if x.ndim > 1:
            x = x.mean(axis=1)
        file_start = float(r["target_start_s"])
        # active region inside the delivered take (for verification / fallback log)
        peak = float(np.max(np.abs(x)))
        above = np.flatnonzero(np.abs(x) >= peak * db2lin(-40.0))
        a0, a1 = int(above[0]), int(above[-1]) + 1
        aud_s = file_start + a0 / SR
        aud_e = file_start + a1 / SR
        e = audible.get(vid)
        if e is None:
            e = {"id": vid, "character": VOICE_ROLES[vid], "speaker": r["speaker"],
                 "rung": "", "atempo": 1.0, "start_s": round(aud_s, 3), "end_s": round(aud_e, 3),
                 "duration_ms": int(round((aud_e - aud_s) * 1000))}
        voices.append(dict(id=vid, speaker=r["speaker"], meta=meta, role=e.get("character", VOICE_ROLES[vid]),
                           wav=wav, file_start=file_start, x=x,
                           audible=dict(e), measured_audible=(aud_s, aud_e)))
    return voices


def build_voice(voices):
    """One voice preset for all (audio-deltas section 5). Returns voice_dry (N,2),
    voice_bay_in (N,2), log list."""
    c = VOICE_CHAIN
    dry = np.zeros((N, 2))
    bay_in = np.zeros((N, 2))
    log = []
    for v in voices:
        m = v["meta"]
        y, _ = trim_voice(v["x"])                              # trim -40 dB + 5/20 ms fades (unchanged)
        hp_f = c["hp_female"] if m["gender"] == "f" else c["hp_male"]
        y = signal.sosfilt(hp_sos(hp_f, 2), y)                 # HP 80 male / 100 female, LP 15500
        y = signal.sosfilt(lp_sos(c["lp"], 2), y)
        for f0, g, q in c["eq"]:                               # EQ (220,+0.8,0.8)(3000,+2.0,0.8)(9000,+1.0,0.7)
            y = signal.sosfilt(peaking_sos(f0, g, q), y)
        deess_max = 0.0
        if m["deess"]:                                         # de-ess for baya and xenia (L07 contains both)
            y, deess_max = deess(y)
        y, comp_max = compress(y, thr_db=c["comp_thr"], ratio=c["comp_ratio"], knee=c["comp_knee"],
                               att=c["comp_att"], rel=c["comp_rel"], max_red=c["comp_max_red"])
        y = np.tanh(c["drive"] * y) / math.tanh(c["drive"])    # saturation (unchanged)
        r = active_rms(y, 0.020, 0.010, 25.0)                  # active RMS -> -20 dBFS (unchanged)
        y = y * (db2lin(c["rms_target"]) / r)
        y = y * db2lin(m["gain"])                              # line gain
        y = soft_cap(y, c["soft_cap"])                         # soft cap -7 dBFS
        if m["spread"]:
            # L07 chorus (mono WAV): centre pan + decorrelated side for "spread"
            st = pan_mono(y, 0.0)
            d = int(round(CHORUS_SPREAD_DELAY_MS * 1e-3 * SR))
            side = np.zeros(len(y))
            side[d:] = y[:-d] * db2lin(CHORUS_SPREAD_SIDE_DB)
            st[:, 0] += side
            st[:, 1] -= side
        else:
            st = pan_mono(y, m["pan"])
        s = int(round(v["file_start"] * SR))
        dry[s:s + len(st)] += st
        bay_in[s:s + len(st)] += st * db2lin(m["bay"])
        log.append(dict(id=v["id"], character=v["role"], speaker=v["speaker"], gain_db=m["gain"],
                        pan=("spread" if m["spread"] else m["pan"]), hp_hz=hp_f, bay_send_db=m["bay"],
                        deess=bool(m["deess"]), file_start_s=v["file_start"],
                        audible_start_s=v["audible"]["start_s"], audible_end_s=v["audible"]["end_s"],
                        deess_max_db=round(deess_max, 3), comp_max_db=round(comp_max, 3),
                        peak_db=round(float(lin2db(np.max(np.abs(st)))), 2),
                        rms_active_db=round(float(lin2db(active_rms(y))), 2)))
    return dry, bay_in, log


# ----------------------------------------------------------------------------
# Music (music.md)
# ----------------------------------------------------------------------------
def hz(midi):
    return 440.0 * 2.0 ** ((midi - 69) / 12.0)


def render_piano(f, rng, L):
    rel = 0.12
    n = int(round((L + 6.0 * rel) * SR))
    t = np.arange(n) / SR
    tau1 = float(np.clip(1.5 * math.sqrt(261.6 / f), 0.5, 2.2))
    amps = [1.0, 0.42, 0.20, 0.10, 0.055, 0.03, 0.016, 0.008]
    att = attack_env(t, 0.009)
    rl = np.where(t <= L, 1.0, np.exp(-(t - L) / rel))
    y = np.zeros(n)
    up = 2.0 ** (0.6 / 1200.0)
    for k in range(1, 9):
        fk = k * f * math.sqrt(1.0 + 0.0004 * k * k)
        tauk = tau1 / (1.0 + 0.55 * (k - 1))
        env = att * np.exp(-t / tauk) * rl
        y += amps[k - 1] * 0.5 * (np.sin(2 * np.pi * fk * up * t) + np.sin(2 * np.pi * fk / up * t)) * env
    thump = db2lin(-22.0) * noise_bp(rng, n, 120.0, 500.0) * np.exp(-t / 0.018)
    y = y + thump
    y = signal.sosfilt(lp_sos(2600.0, 2), y)
    return y / float(np.max(np.abs(y)))


def render_pizz(f, rng, L, muted=False):
    rel = 0.06
    n = int(round((L + 6.0 * rel) * SR))
    t = np.arange(n) / SR
    tau1 = 0.26 * (196.0 / f) ** 0.35 * (0.45 if muted else 1.0)
    amps = [1.0, 0.55, 0.34, 0.18, 0.10, 0.05, 0.03]
    att = attack_env(t, 0.0025)
    rl = np.where(t <= L, 1.0, np.exp(-(t - L) / rel))
    y = np.zeros(n)
    for k in range(1, 8):
        tauk = tau1 / (1.0 + 0.7 * (k - 1))
        y += amps[k - 1] * np.sin(2 * np.pi * k * f * t) * np.exp(-t / tauk) * att * rl
    pluck = db2lin(-20.0) * noise_bp(rng, n, 700.0, 2400.0) * np.exp(-t / 0.007)
    y = y + pluck
    y = signal.sosfilt(peaking_sos(280.0, 3.0, 2.0), y)
    y = signal.sosfilt(peaking_sos(450.0, 3.0, 2.0), y)
    y = signal.sosfilt(lp_sos(2200.0 if muted else 3800.0, 2), y)
    return y / float(np.max(np.abs(y)))


def render_bass(f, rng, L):
    rel = 0.09
    n = int(round((L + 6.0 * rel) * SR))
    t = np.arange(n) / SR
    amps = [1.0, 0.60, 0.32, 0.16, 0.08, 0.04]
    att = attack_env(t, 0.007)
    y = np.zeros(n)
    for k in range(1, 7):
        tauk = 0.75 / (1.0 + 0.6 * (k - 1))
        y += amps[k - 1] * np.sin(2 * np.pi * k * f * t) * np.exp(-t / tauk) * att
    finger = db2lin(-22.0) * noise_bp(rng, n, 150.0, 600.0) * np.exp(-t / 0.016)
    y = y + finger
    y = np.tanh(1.3 * y) / math.tanh(1.3)
    y = signal.sosfilt(lp_sos(1400.0, 2), y)
    y = y * np.where(t <= L, 1.0, np.exp(-(t - L) / rel))
    return y / float(np.max(np.abs(y)))


def render_celesta(f, rng, L):
    rel = 0.20
    n = int(round((L + 5.0 * rel) * SR))
    t = np.arange(n) / SR
    ratios = [1.0, 2.003, 4.02, 6.70]
    amps = [1.0, 0.18, 0.12, 0.03]
    taus = [x * (880.0 / f) ** 0.3 for x in (0.90, 0.50, 0.22, 0.08)]
    att = attack_env(t, 0.002)
    rl = np.where(t <= L, 1.0, np.exp(-(t - L) / rel))
    y = np.zeros(n)
    for r, a, tau in zip(ratios, amps, taus):
        y += a * np.sin(2 * np.pi * r * f * t) * np.exp(-t / tau) * att * rl
    y += db2lin(-30.0) * noise_bp(rng, n, 2500.0, 5000.0) * np.exp(-t / 0.005)
    return y / float(np.max(np.abs(y)))


def render_glock(f, rng, L=None):
    ratios = [1.0, 2.756, 5.404, 8.933]
    amps = [1.0, 0.28, 0.10, 0.03]
    taus = [1.10, 0.45, 0.18, 0.07]
    T = 6.0
    n = int(round(T * SR))
    t = np.arange(n) / SR
    y = np.zeros(n)
    for r, a, tau in zip(ratios, amps, taus):
        fr = r * f
        if fr > 16000.0:
            continue
        y += a * np.sin(2 * np.pi * fr * t) * np.exp(-t / tau) * attack_env(t, 0.001)
    y = signal.sosfilt(lp_sos(11000.0, 2), y)
    nf = int(round(0.05 * SR))
    y[n - nf:] *= cosine_down(t[n - nf:], T - 0.05, T)
    return y / float(np.max(np.abs(y)))


def render_harp(f, rng, L=None):
    tau1 = 0.9 * (440.0 / f) ** 0.4
    T = max(1.2, min(5.0, 6.0 * tau1))
    n = int(round(T * SR))
    t = np.arange(n) / SR
    att = attack_env(t, 0.002)
    y = np.zeros(n)
    for k in range(1, 9):
        ak = k ** -1.4
        tauk = tau1 / (1.0 + 0.5 * (k - 1))
        y += ak * np.sin(2 * np.pi * k * f * t) * np.exp(-t / tauk) * att
    y = signal.sosfilt(lp_sos(5500.0, 2), y)
    nf = int(round(0.04 * SR))
    y[n - nf:] *= cosine_down(t[n - nf:], T - 0.04, T)
    return y / float(np.max(np.abs(y)))


def render_shaker(rng, L=None):
    n = int(round(0.16 * SR))
    t = np.arange(n) / SR
    y = noise_bp(rng, n, 3500.0, 9000.0) * attack_env(t, 0.018) * np.exp(-t / 0.045)
    return y / float(np.max(np.abs(y)))


def render_note(instr, midi, rng, L=None):
    if instr == "shaker":
        return render_shaker(rng, L)
    f = hz(midi)
    if instr == "piano":
        return render_piano(f, rng, L)
    if instr == "pizz":
        return render_pizz(f, rng, L, muted=False)
    if instr == "pizz_m":
        return render_pizz(f, rng, L, muted=True)
    if instr == "bass":
        return render_bass(f, rng, L)
    if instr == "celesta":
        return render_celesta(f, rng, L)
    if instr == "glock":
        return render_glock(f, rng, L)
    if instr == "harp":
        return render_harp(f, rng, L)
    if instr == "shaker":
        return render_shaker(rng, L)
    raise ValueError(instr)


def music_events():
    """Full music event table in the exact order of music.md section 4 (row index = rng index)."""
    ev = []

    def add(t, instr, midis, length, rel_db, roll_ms=0.0, harp_idx=None):
        if midis is None:
            midis = []
        elif isinstance(midis, int):
            midis = [midis]
        ev.append(dict(t=float(t), instr=instr, midis=list(midis), length=length,
                       rel_db=float(rel_db), roll_ms=float(roll_ms), harp_idx=harp_idx))

    # A. Curiosity, 0.25-2.50
    for t, m, L, r in [(0.25, 64, .14, -6), (0.40, 69, .40, 0), (0.85, 72, .40, 0),
                       (1.30, 74, .40, 0), (1.75, 76, .38, +1)]:
        add(t, "piano", m, L, r)
    add(0.40, "pizz", 45, .40, -1)
    add(0.85, "pizz", [64, 67], .25, -5)
    add(1.30, "pizz", [64, 67], .25, -6)
    add(2.15, "bass", 41, .19, +2)
    add(2.36, "bass", 40, .40, 0)
    add(2.15, "pizz", 53, .19, -5)
    add(2.36, "pizz", 52, .35, -7)
    # B. Under Женя, 3.10-5.40
    for t, m, L, r in [(3.10, 50, .40, -1), (3.55, [60, 64], .25, -5), (4.00, [60, 64], .25, -6),
                       (4.45, 43, .40, -1), (4.90, [59, 62], .25, -5)]:
        add(t, "pizz", m, L, r)
    add(4.90, "piano", 74, .40, -3)
    add(5.35, "piano", 76, .40, -5)
    # C. Under Оля, 5.80-7.90
    for t, m, L, r in [(5.80, 45, .30, 0), (6.25, [60, 67], .20, -4), (6.55, [60, 67], .15, -8),
                       (6.70, 52, .30, -2), (7.15, 50, .30, 0), (7.30, 57, .15, -5), (7.60, [60, 64], .20, -5)]:
        add(t, "pizz_m", m, L, r)
    # D. Under Игорь, 8.50-9.80
    for t, m, L, r in [(8.50, 48, .40, 0), (8.95, [64, 67], .25, -4), (9.40, [64, 69], .25, -4)]:
        add(t, "pizz", m, L, r)
    # E. The loader knows the tune, 9.85-12.50
    for t, m, L, r in [(9.85, 45, .40, 0), (10.30, 48, .40, 0), (10.75, 50, .40, 0), (11.20, 52, .80, +1)]:
        add(t, "bass", m, L, r)
    for t, m, L, r in [(9.85, 57, .35, -3), (10.30, 60, .35, -3), (10.75, 62, .35, -3),
                       (11.20, 64, .40, -2), (11.65, [67, 72], .25, -5), (12.10, [67, 69], .25, -7)]:
        add(t, "pizz", m, L, r)
    # F. Tiptoe lift, 13.30-17.42
    for t, m in [(13.30, 55), (13.45, 60), (13.90, 62), (14.35, 64), (14.80, 67),
                 (15.25, 69), (15.70, 70), (16.15, 72), (16.60, 74)]:
        add(t, "pizz", m, .25, -5 if t == 13.30 else 0)
    for t, m in [(13.75, 72), (14.20, 74), (14.65, 76), (15.10, 79), (15.55, 81), (16.00, 82), (16.45, 84)]:
        add(t, "celesta", m, .30, -1)
    add(16.75, "celesta", 86, .15, 0)
    add(16.90, "celesta", 88, .52, +1)
    for t, m, L, r in [(13.90, 48, 1.20, -4), (15.25, 48, 1.20, -3), (16.60, 36, .80, -2)]:
        add(t, "bass", m, L, r)
    add(15.25, "piano", [58, 64], 1.20, -7)
    add(16.60, "piano", [58, 64, 67], .80, -6)
    # G. Bloom, bar 13
    for i, (t, m, r) in enumerate([(17.950, 65, -4), (18.005, 69, -3), (18.060, 72, -3), (18.115, 77, -2),
                                   (18.170, 81, -2), (18.225, 84, -1), (18.280, 89, -1), (18.335, 93, 0)]):
        add(t, "harp", m, None, r, harp_idx=i)
    for t, m, L, r in [(18.40, 96, .30, -6), (18.55, 93, .30, -7), (18.70, 89, .30, -9), (18.85, 84, .40, -10)]:
        add(t, "celesta", m, L, r)
    # H. Holiday waltz, bars 13-20
    bars = [
        (17.95, 41, [60, 65, 69], True, False),
        (19.30, 38, [60, 65, 69], False, False),
        (20.65, 46, [62, 65, 69], True, False),
        (22.00, 48, [60, 64, 70], False, False),
        (23.35, 45, [60, 65, 69], False, False),
        (24.70, 46, [62, 65, 69], True, False),
        (26.05, 43, [62, 65, 70], False, False),
        (27.40, 36, [60, 65, 70], False, True),
    ]
    for T, bass, voic, rolled, is20 in bars:
        add(T, "bass", bass, .95, 0)
        if is20:
            add(T, "bass", 48, .95, -4)
        if rolled:
            add(T, "piano", voic, 1.25, -7, roll_ms=15.0)
        elif is20:
            add(T, "piano", [60, 65, 70], .42, -5)
        v2 = [60, 64, 70] if is20 else voic
        add(T + 0.45, "piano", v2, .42, -5)
        add(T + 0.90, "piano", v2, .42, -7)
        add(T + 0.45, "shaker", None, None, 0)
        add(T + 0.90, "shaker", None, None, -2)
        if not is20:
            add(T + 1.20, "shaker", None, None, -6)
    add(22.90, "bass", 46, .40, -3)          # passing note in bar 16
    # I. Melody over H
    for t, m, L, r in [(19.30, 81, .42, -4), (19.75, 84, .42, -4), (20.20, 86, .42, -1),
                       (20.65, 88, .42, 0), (21.10, 89, .90, 0)]:
        add(t, "celesta", m, L, r)
    add(20.65, "glock", 88, None, -3)
    add(21.10, "glock", 89, None, -1)
    for t, m, r in [(22.45, 96, -6), (23.80, 93, -6), (24.25, 96, -8)]:
        add(t, "glock", m, None, r)
    for t, m, L, r in [(24.70, 86, .42, -4), (25.15, 84, .42, -5), (25.60, 81, .42, -6), (26.05, 82, .80, -6)]:
        add(t, "celesta", m, L, r)
    for t, m, L, r in [(26.95, 81, .42, -4), (27.40, 84, .42, -3), (27.85, 86, .42, -3), (28.30, 88, .42, -2)]:
        add(t, "celesta", m, L, r)
    # J. Final chord Fmaj7, 28.75
    add(28.75, "bass", 41, 1.5, 0)
    add(28.75, "piano", [53, 60, 64, 69], 1.5, -3, roll_ms=18.0)
    add(28.75, "celesta", 89, 1.5, 0)
    add(28.75, "glock", 89, None, -4)
    add(28.90, "glock", 81, None, -2)
    return ev


def section_gain_db(t):
    """Section gain curve of the score (dB), applied to music dry + sends."""
    xs = [0.0, 3.09, 3.10, 5.40, 5.41, 5.79, 5.80, 7.90, 7.91,
          13.30, 16.60, 17.42, 17.94, 18.60, 18.80, 27.40, 28.65, 30.0001]
    ys = [0.0, 0.0, -1.0, -1.0, 0.0, 0.0, -1.0, -1.0, 0.0,
          -3.0, 0.0, 0.0, 2.0, 2.0, 0.0, 0.0, 1.5, 1.5]
    return np.interp(t, xs, ys)


def build_music(t):
    dry = np.zeros((N, 2))
    bay_in = np.zeros((N, 2))
    glow_in = np.zeros((N, 2))
    ev = music_events()
    for idx, e in enumerate(ev):
        instr = e["instr"]
        meta = INSTR[instr]
        rng = np.random.default_rng([SEED, 2, idx])
        nojit = (instr == "harp") or any(abs(e["t"] - s) < 1e-6 for s in NO_JITTER_TIMES)
        if nojit:
            dt, dl = 0.0, 0.0
        else:
            dt = float(rng.uniform(-0.005, 0.005))
            dl = float(rng.uniform(-0.7, 0.7))
        t0 = e["t"] + dt
        base_gain = db2lin(meta["level_db"] + e["rel_db"] + dl)
        if instr == "shaker":
            notes = [(None, 0)]
        else:
            notes = [(m, k) for k, m in enumerate(e["midis"])]
        for midi, k in notes:
            y = render_note(instr, midi, rng, e["length"])
            if instr == "harp":
                pan = meta["pan"] + 0.04 * e["harp_idx"]
            else:
                pan = meta["pan"]
            st = pan_mono(y, pan) * base_gain
            s = int(round((t0 + e["roll_ms"] * k / 1000.0) * SR))
            add_at(dry, s, st)
            if meta["bay"] is not None:
                add_at(bay_in, s, st, db2lin(meta["bay"]))
            if meta["glow"] is not None:
                add_at(glow_in, s, st, db2lin(meta["glow"]))
    # music bus treatment: HP 38 Hz order 2; peaking -1.5 dB @ 1800 Hz Q 0.8
    # over 18.60-28.70 with 200 ms crossfades (18.40-18.60 in, 28.70-28.90 out)
    hp = hp_sos(38.0, 2)
    pk = peaking_sos(1800.0, -1.5, 0.8)
    w = np.zeros(N)
    m_in = (t >= 18.40) & (t < 18.60)
    w[m_in] = cosine_up(t[m_in], 18.40, 18.60)
    w[(t >= 18.60) & (t < 28.70)] = 1.0
    m_out = (t >= 28.70) & (t < 28.90)
    w[m_out] = cosine_down(t[m_out], 28.70, 28.90)

    def bus_eq(x):
        y = signal.sosfilt(hp, x, axis=0)
        ye = signal.sosfilt(pk, y, axis=0)
        return y + (ye - y) * w[:, None]

    dry = bus_eq(dry)
    bay_in = bus_eq(bay_in)
    glow_in = bus_eq(glow_in)
    # section gain + breath gate (music and rev_glow input fade 0 over 17.42-17.48, reopen 17.94)
    sg = db2lin(section_gain_db(t))
    gate = np.ones(N)
    m_dn = (t >= 17.42) & (t < 17.48)
    gate[m_dn] = cosine_down(t[m_dn], 17.42, 17.48)
    gate[(t >= 17.48) & (t < 17.94)] = 0.0
    sc = (sg * gate)[:, None]
    dry *= sc
    bay_in *= sc
    glow_in *= sc
    return dry, bay_in, glow_in, ev


# ----------------------------------------------------------------------------
# SFX (sfx.md)
# ----------------------------------------------------------------------------
def modes_spec(t, spec):
    y = np.zeros_like(t)
    for f, a, tau in spec:
        y += a * np.sin(2 * np.pi * f * t) * np.exp(-t / tau)
    return y


def fade_edges(y, fi=0.001, fo=0.005):
    y = np.array(y, dtype=np.float64, copy=True)
    n = len(y)
    ni = min(n, int(round(fi * SR)))
    no = min(n, int(round(fo * SR)))
    if ni > 0:
        y[:ni] *= attack_env(np.arange(ni) / SR, fi)
    if no > 0:
        y[n - no:] *= 0.5 * (1.0 + np.cos(np.pi * np.arange(no) / no))
    return y


def norm_peak(x, db):
    pk = float(np.max(np.abs(x)))
    return x * (db2lin(db) / pk) if pk > 0 else x


def norm_active_rms(x, db):
    r = active_rms(x)
    return x * (db2lin(db) / r) if r > 0 else x


# ---- individual SFX recipes ----
def rec_hush():
    """S01 winter hush: 0.20-29.73 s, stereo (corr 0.5), RMS keys, LP slide, window whistle."""
    dur = 29.53
    n = int(round(dur * SR))
    t = np.arange(n) / SR + 0.20            # absolute time
    rng = np.random.default_rng([SEED, 3, 0])
    c = pink_noise(rng, n)
    il = pink_noise(rng, n)
    ir = pink_noise(rng, n)
    sos = bp_sos(180.0, 1400.0, 2)
    l0 = signal.sosfilt(sos, math.sqrt(0.5) * (c + il))
    r0 = signal.sosfilt(sos, math.sqrt(0.5) * (c + ir))
    # window whistle: same noise through resonant BP Q 8, centre 630 + 70*sin(2*pi*0.07*t), -10 dB
    centre = 630.0 + 70.0 * np.sin(2 * np.pi * 0.07 * t)
    wl = tv_bank(l0, centre, kind="bp", Q=8.0, n_grid=15)
    wr = tv_bank(r0, centre, kind="bp", Q=8.0, n_grid=15)
    st = np.stack([l0 + db2lin(-10.0) * wl, r0 + db2lin(-10.0) * wr], axis=1)
    # LP slides 1400 -> 700 Hz over 17.95-19.20
    prog = np.clip((t - 17.95) / (19.20 - 17.95), 0.0, 1.0)
    cut = 1400.0 * (700.0 / 1400.0) ** prog
    for ch in range(2):
        st[:, ch] = tv_bank(st[:, ch], cut, kind="lp", n_grid=9)
    mod = (1.0 + 0.35 * np.sin(2 * np.pi * 0.11 * t + 0.6)
           + 0.15 * np.sin(2 * np.pi * 0.27 * t + 1.9))
    st *= mod[:, None]
    st /= math.sqrt(float(np.mean(st ** 2)))
    keys_t = [0.20, 17.45, 17.95, 19.20, 29.10, 29.73]
    keys_db = [-45.0, -45.0, -49.0, -52.0, -52.0, -52.0]
    g = db2lin(np.interp(t, keys_t, keys_db))
    st *= g[:, None]
    st[n - int(round(0.005 * SR)):] *= cosine_down(np.arange(int(round(0.005 * SR))) / SR, 0.0, 0.005)[:, None]
    return st, 0.20


def rec_stool(rng):
    dur = 0.20
    n = int(round(dur * SR))
    t = np.arange(n) / SR

    def leg(k):
        y = modes_spec(t, [(310.0 * k, 1.0, .045), (540.0 * k, .7, .030), (870.0 * k, .4, .020), (1460.0 * k, .2, .012)])
        y += db2lin(-12.0) * noise_bp(rng, n, 800.0, 3000.0) * np.exp(-t / 0.004)
        return y

    y = leg(1.0)
    d = int(round(0.055 * SR))
    y[d:] += db2lin(-7.0) * leg(1.06)[:n - d]
    return fade_edges(y)


def rec_step(rng):
    n = int(round(0.18 * SR))
    t = np.arange(n) / SR
    f = 95.0 * (70.0 / 95.0) ** np.clip(t / 0.060, 0.0, 1.0)
    heel = np.sin(phase_from_f(f, 1.0 / SR)) * np.exp(-t / 0.035)
    heel += db2lin(-6.0) * noise_bp(rng, n, 250.0, 1200.0) * np.exp(-t / 0.018)
    d = int(round(0.070 * SR))
    toe = noise_bp(rng, n, 250.0, 1200.0) * np.exp(-t / 0.018) + 0.4 * np.sin(2 * np.pi * 210.0 * t) * np.exp(-t / 0.025)
    y = heel.copy()
    y[d:] += db2lin(-6.0) * toe[:n - d]
    return fade_edges(y)


def rec_pen(rng):
    n = int(round(0.08 * SR))
    t = np.arange(n) / SR
    y = modes_spec(t, [(1150.0, 1.0, .012), (2300.0, .5, .008), (3900.0, .2, .005), (420.0, .5, .020)])
    y += db2lin(-14.0) * noise_bp(rng, n, 2000.0, 6000.0) * np.exp(-t / 0.002)
    return fade_edges(y)


def rec_chirp(rng):
    n = int(round(0.16 * SR))
    y = np.zeros(n)
    # 0-6 ms button click
    n6 = int(round(0.006 * SR))
    t6 = np.arange(n6) / SR
    y[:n6] += db2lin(-8.0) * noise_bp(rng, n6, 1500.0, 4000.0) * np.exp(-t6 / 0.003) * attack_env(t6, 0.001)
    # 10-55 ms 1318.5 Hz, 65-120 ms 1760 Hz, 4 ms edges
    for f, t0, t1 in ((1318.5, 0.010, 0.055), (1760.0, 0.065, 0.120)):
        i0, i1 = int(round(t0 * SR)), int(round(t1 * SR))
        m = i1 - i0
        tt = np.arange(m) / SR
        tone = np.sin(2 * np.pi * f * tt) + 0.15 * np.sin(2 * np.pi * 3.0 * f * tt)
        env = np.ones(m)
        ne = int(round(0.004 * SR))
        env[:ne] = attack_env(tt[:ne], 0.004)
        env[m - ne:] = cosine_down(tt[m - ne:], (m - ne) / SR, m / SR)
        y[i0:i1] += tone * env
    # 120-160 ms squelch
    i0 = int(round(0.120 * SR))
    m = n - i0
    tt = np.arange(m) / SR
    sq = db2lin(-14.0) * noise_bp(rng, m, 900.0, 2800.0) * np.linspace(1.0, 0.0, m)
    y[i0:] += sq * attack_env(tt, 0.002)
    y = signal.sosfilt(bp_sos(500.0, 3400.0, 2), y)
    return fade_edges(y)


def rec_diesel(rng, t0=8.95, t1=20.80):
    """S06 diesel purr, revision timing: 8.95-20.80 s; fade in 0.5 s (8.95-9.45),
    fade to zero 20.00-20.80. Rate/level/pan keys are the original recipe keys shifted
    -0.60 s to the new start, with the tail held until the 20.00-20.80 fade."""
    dur = t1 - t0
    n = int(round(dur * SR))
    t_abs = np.arange(n) / SR + t0
    rk_t = [8.95, 9.40, 11.00, 11.50, 12.60, 13.00, 16.20, 16.40, 18.70, 18.90, 19.30, 19.95, 20.80]
    rk_v = [20, 27, 27, 22, 22, 25, 25, 21, 21, 23, 21, 18, 18]
    lk_t = [8.95, 9.30, 9.70, 11.00, 11.50, 12.60, 13.00, 16.30, 16.85, 17.00, 17.35, 18.00, 18.70, 19.30, 20.80]
    lk_v = [-60, -39, -32, -31, -36, -36, -35, -37, -43, -43, -39, -43, -41, -43, -43]
    pk_t = [8.95, 9.40, 11.40, 20.80]
    pk_v = [-0.80, -0.70, -0.38, -0.38]
    times = []
    amps = []
    tt = 0.0
    idx = 0
    while tt < dur:
        per = 1.0 / float(np.interp(t0 + tt, rk_t, rk_v))
        tf_ = tt + float(rng.uniform(-0.015, 0.015)) * per
        times.append(max(0.0, tf_))
        a = 1.0 + float(rng.uniform(-0.08, 0.08))
        if (idx + 1) % 4 == 0:
            a *= db2lin(+1.0)
        amps.append(a)
        tt += per
        idx += 1
    nf = int(round(0.16 * SR))
    tf = np.arange(nf) / SR
    att = attack_env(tf, 0.003)
    fm = (modes_spec(tf, [(62.0, 1.0, .030), (118.0, .8, .026), (190.0, .5, .020), (310.0, .22, .012)])) * att
    fe = att * np.exp(-tf / 0.030)
    y = np.zeros(n)
    env = np.zeros(n)
    for tfire, a in zip(times, amps):
        s = int(round(tfire * SR))
        if s >= n:
            continue
        m = min(nf, n - s)
        y[s:s + m] += a * fm[:m]
        env[s:s + m] += a * fe[:m]
    nz = db2lin(-18.0) * noise_bp(rng, n, 200.0, 800.0) * env
    y = y + nz
    y = signal.sosfilt(lp_sos(420.0, 2), y)
    y = signal.sosfilt(hp_sos(45.0, 2), y)
    y = y / max(active_rms(y), 1e-12)
    y = y * db2lin(np.interp(t_abs, lk_t, lk_v))
    # revision: fade in 0.5 s at 8.95-9.45; fade to zero 20.00-20.80
    y = y * attack_env(t_abs, 0.50)
    m_out = t_abs >= 20.00
    y[m_out] *= cosine_down(t_abs[m_out], 20.00, 20.80)
    p = np.interp(t_abs, pk_t, pk_v)
    gl, gr = pan_gains(p)
    st = np.stack([y * gl, y * gr], axis=1)
    return st, t0


# loader motion 9.00-11.30 s (visual-deltas D): lx(t) = 440 - 860*(1-x)^2.4, x = clamp((t-9.00)/2.30)
LOADER_T0, LOADER_T1 = 9.00, 11.30


def loader_speed_norm(t_abs):
    """Normalised loader speed v(t)/v_max (1 at 9.00, 0 at 11.30), from lx'(t) ~ (1-x)^1.4."""
    x = np.clip((t_abs - LOADER_T0) / (LOADER_T1 - LOADER_T0), 0.0, 1.0)
    return (1.0 - x) ** 1.4


def rec_tyre(rng):
    """S07 tyre roll, revision: 9.00-11.30 s, level follows loader speed.
    Original recipe (noise BP 120-600 Hz, tread 1 + 0.25*sin(phase), RMS -39) with the
    amplitude envelope = normalised loader speed, tread rate 9 Hz * speed -> 3 Hz floor."""
    t0, t1 = LOADER_T0, LOADER_T1
    dur = t1 - t0
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    t_abs = t + t0
    x = noise_bp(rng, n, 120.0, 600.0)
    v = loader_speed_norm(t_abs)
    rate = 3.0 + 6.0 * v                              # 9 Hz at full speed -> 3 Hz as it stops
    ph = phase_from_f(rate, 1.0 / SR)
    y = x * (1.0 + 0.25 * np.sin(ph)) * v             # level follows loader speed
    fi = int(round(0.25 * SR))
    y[:fi] *= attack_env(t[:fi], 0.25)
    # reference level: full-speed section (first 0.5 s) at active RMS -39 dBFS
    ref = y[:int(round(0.50 * SR))]
    y = y * (db2lin(-39.0) / math.sqrt(float(np.mean(ref ** 2))))
    p = np.interp(t_abs, [8.95, 9.40, 11.40], [-0.80, -0.70, -0.38])   # same pan keys as S06
    gl, gr = pan_gains(p)
    st = np.stack([y * gl, y * gr], axis=1)
    st[-int(round(0.005 * SR)):] *= cosine_down(np.arange(int(round(0.005 * SR))) / SR, 0.0, 0.005)[:, None]
    return st, t0


def rec_snowpuff(rng):
    """S18 snow puff (new, 11.78): noise band 300-1800 Hz, 5 ms attack, 140 ms decay (tau),
    length 0.42 s with 40 ms tail fade. Peak -24 dBFS by the event table."""
    dur = 0.42
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    env = attack_env(t, 0.005) * np.exp(-t / 0.140)
    nf = int(round(0.040 * SR))
    env[n - nf:] *= cosine_down(t[n - nf:], dur - 0.040, dur)
    y = noise_bp(rng, n, 300.0, 1800.0) * env
    return fade_edges(y, 0.001, 0.005)


def rec_mugclink(rng):
    """S19 mug clink (new, 27.45): sines 2093 and 2794 Hz + 3 ms noise tick, decay 220 ms
    (tau), length 0.90 s with 40 ms tail fade. Peak -20 dBFS by the event table."""
    dur = 0.90
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    dec = np.exp(-t / 0.220)
    y = (np.sin(2 * np.pi * 2093.0 * t) + 0.8 * np.sin(2 * np.pi * 2794.0 * t)) * dec * attack_env(t, 0.001)
    tick = noise_bp(rng, n, 2000.0, 7000.0) * np.exp(-t / 0.003) * attack_env(t, 0.0005)
    y = y + 0.22 * tick
    nf = int(round(0.040 * SR))
    y[n - nf:] *= cosine_down(t[n - nf:], dur - 0.040, dur)
    return fade_edges(y, 0.001, 0.005)


def rec_pip(attack, hold, release, lp=None):
    total = attack + hold + release
    n = int(round(total * SR))
    t = np.arange(n) / SR
    env = np.ones(n)
    env = np.where(t < attack, 0.5 * (1.0 - np.cos(np.pi * t / attack)), env)
    tail = t >= attack + hold
    env[tail] = 0.5 * (1.0 + np.cos(np.pi * (t[tail] - (attack + hold)) / release))
    env[t >= total] = 0.0
    y = (np.sin(2 * np.pi * 880.0 * t) + 0.12 * np.sin(2 * np.pi * 1760.0 * t)
         + 0.04 * np.sin(2 * np.pi * 2640.0 * t)) * env
    if lp is not None:
        y = signal.sosfilt(lp_sos(lp, 2), y)
    return y


def rec_sigh(rng):
    dur = 0.42
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    centre = 520.0 * (240.0 / 520.0) ** (t / dur)
    nz = tv_bank(rng.standard_normal(n), centre, kind="bp", Q=math.sqrt(2.0), n_grid=25)
    nz = nz / float(np.std(nz))
    env = attack_env(t, 0.040) * np.exp(-t / 0.14)
    f = 150.0 * (98.0 / 150.0) ** (t / dur)
    tone = db2lin(-10.0) * np.sin(phase_from_f(f, 1.0 / SR))
    return fade_edges((nz + tone) * env)


def rec_star_bucket(rng):
    dur = 0.90
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    tuk = modes_spec(t, [(230.0, 1.0, .030), (410.0, .6, .022), (980.0, .25, .012)]) * attack_env(t, 0.001)
    d = int(round(0.035 * SR))
    tt = np.arange(n - d) / SR
    dz = modes_spec(tt, [(1318.5, .40, .45), (2637.0, 1.0, .50), (5290.0, .22, .18), (7270.0, .08, .09)]) * attack_env(tt, 0.001)
    y = db2lin(-5.0) * tuk
    y[d:] += dz
    return fade_edges(y)


def hum_core(t, f_abs, rng=None, noise_mode="band", noise_db=-16.0, vibrato=True, pump=True, lp=900.0):
    """S12 timbre: harmonics 1-5 (1, .50, .28, .12, .06), vibrato 5.5 Hz +-4 cents,
    pump ripple 14 Hz +-6 %, noise, LP 900 Hz."""
    finst = f_abs
    if vibrato:
        finst = f_abs * 2.0 ** ((4.0 / 1200.0) * np.sin(2 * np.pi * 5.5 * t))
    if np.ndim(finst) == 0:
        ph = 2 * np.pi * float(finst) * t
    else:
        ph = phase_from_f(finst, 1.0 / SR)
    amps = [1.0, 0.50, 0.28, 0.12, 0.06]
    y = np.zeros(len(t))
    for k, a in enumerate(amps, start=1):
        y += a * np.sin(k * ph)
    if pump:
        y *= 1.0 + 0.06 * np.sin(2 * np.pi * 14.0 * t)
    if rng is not None:
        if isinstance(noise_mode, str) and noise_mode == "band":
            nz = noise_bp(rng, len(t), 300.0, 900.0)
        else:
            centre = noise_mode
            nz = tv_bank(rng.standard_normal(len(t)), centre, kind="bp", Q=math.sqrt(2.0), n_grid=21)
            nz = nz / float(np.std(nz))
        y = y + db2lin(noise_db) * nz
    y = signal.sosfilt(lp_sos(lp, 2), y)
    return y


def rec_lift(rng):
    dur = 3.72
    t0 = 13.20
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    p = np.clip(t / 3.70, 0.0, 1.0)
    s = p * p * (3.0 - 2.0 * p)
    f = 130.8 * (196.0 / 130.8) ** s
    y = hum_core(t, f, rng=rng)
    y *= attack_env(t, 0.25)
    fo = int(round(0.17 * SR))            # fade out 16.75-16.92
    y[n - fo:] *= cosine_down(t[n - fo:], dur - 0.17, dur)
    y = norm_active_rms(y, -36.0)
    pan = -0.14 + 0.48 * s
    gl, gr = pan_gains(pan)
    return np.stack([y * gl, y * gr], axis=1), t0


def rec_nudge(rng, dur, f0, f1, edge, db, extra_none=False):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    s = smoothstep(t / dur)
    f = f0 * (f1 / f0) ** s
    y = hum_core(t, f, rng=rng)
    y *= attack_env(t, edge) * cosine_down(t, dur - edge, dur)
    y = norm_active_rms(y, db)
    return fade_edges(y)


def rec_bow_vzh(rng):
    dur = 0.33
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    f = 220.0 * (165.0 / 220.0) ** np.clip(t / 0.30, 0.0, 1.0)
    centre = 700.0 * (350.0 / 700.0) ** np.clip(t / 0.30, 0.0, 1.0)
    y = hum_core(t, f, rng=rng, noise_mode=centre, noise_db=-8.0)
    env = attack_env(t, 0.030) * cosine_down(t, dur - 0.060, dur)
    return fade_edges(y * env)


def rec_bow_tuk(rng):
    n = int(round(0.20 * SR))
    t = np.arange(n) / SR
    y = modes_spec(t, [(140.0, 1.0, .050), (260.0, .6, .035), (520.0, .25, .018)])
    y += db2lin(-14.0) * noise_bp(rng, n, 300.0, 1200.0) * np.exp(-t / 0.006)
    y = signal.sosfilt(lp_sos(1800.0, 2), y)
    return fade_edges(y)


def rec_dzing(rng):
    dur = 2.40
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    spec = [(698.5, .25, .90), (1396.9, 1.0, 1.60), (2793.8, .55, 1.00),
            (3855.0, .20, .60), (5685.0, .10, .30), (7543.0, .05, .15)]
    y = np.zeros(n)
    for i, (f, a, tau) in enumerate(spec):
        y += a * np.sin(2 * np.pi * f * t) * np.exp(-t / tau)
        if i < 3:   # twins at +1.5 Hz, 0.6 amplitude
            y += 0.6 * a * np.sin(2 * np.pi * (f + 1.5) * t) * np.exp(-t / tau)
    y *= attack_env(t, 0.0015)
    seat = modes_spec(t, [(520.0, .18, .018), (1150.0, .10, .010)])
    y = y + seat
    y = signal.sosfilt(lp_sos(10500.0, 2), y)
    return fade_edges(y, 0.0015, 0.010)


def s15_l04_shape(t, win):
    """0..1 shape of the L04-only S15 duck window: (attack_start, attack_end, hold_end, release_end)."""
    a0, a1, r0, r1 = win
    w = np.zeros_like(t, dtype=np.float64)
    m1 = (t > a0) & (t < a1)
    w[m1] = 0.5 * (1.0 - np.cos(np.pi * (t[m1] - a0) / (a1 - a0)))
    w[(t >= a1) & (t <= r0)] = 1.0
    m3 = (t > r0) & (t < r1)
    w[m3] = 0.5 * (1.0 + np.cos(np.pi * (t[m3] - r0) / (r1 - r0)))
    return w


def build_sfx(t, duck_sfx_amp, duck_bed_amp, s15_win, tail_trim_db=None):
    """Render every SFX cue (rng index = row order in the table: existing rows keep their
    indices; S08c/S08d are deleted placeholders; S18/S19 appended at the end).
    Returns dict of components: sfx_dry, bay_sfx, glow_s15, glow_other, bed_dry, bay_bed, cues.
    glow_s15 is the S15 glow send input BEFORE the optional glow-tail trim (applied later
    through the L04 window envelope), glow_other is every other glow send."""
    sfx_dry = np.zeros((N, 2))
    bay_sfx = np.zeros((N, 2))
    glow_s15 = np.zeros((N, 2))
    glow_other = np.zeros((N, 2))
    bed_dry = np.zeros((N, 2))
    bay_bed = np.zeros((N, 2))
    # (id, start, dur, kind, level_type, level_db, pan, sends) — revision 93-opus-high §7
    cues = [
        ("S01", 0.20, 29.53, "hush", None, None, None, {}),
        ("S02", 0.65, 0.20, "stool", "peak", -20.0, +0.22, {"bay": -14.0}),
        ("S03", 5.00, 0.18, "step", "peak", -27.0, +0.20, {"bay": -15.0}),       # was 3.20
        ("S04", 4.25, 0.08, "pen", "peak", -25.0, -0.08, {"bay": -17.0}),        # was 5.20
        ("S05", 6.55, 0.16, "chirp", "peak", -30.0, -0.16, {"bay": -20.0}),      # was 8.00
        ("S06", 8.95, 11.85, "diesel", "rms_keys", None, None, {"bay": -20.0}),  # was 9.55-20.55; fade in 0.5 s, fade out 20.00-20.80
        ("S07", 9.00, 2.30, "tyre", "rms_speed", -39.0, None, {"bay": -20.0}),   # was 10.00-11.95; follows loader speed
        ("S08a", 8.80, 0.18, "pip_dist", "peak", S08_LEVEL_DB, -0.75, {"bay": -4.0}),   # was 9.55; distant, bay -8 -> -4 dB (+4)
        ("S08b", 9.02, 0.18, "pip_dist", "peak", S08_LEVEL_DB, -0.75, {"bay": -4.0}),   # was 10.30; same distant treatment
        ("S08c", None, None, "deleted", None, None, None, {}),                   # pip 10.90 deleted (slot kept: seeds)
        ("S08d", None, None, "deleted", None, None, None, {}),                   # pip 11.50 deleted (slot kept: seeds)
        ("S09", 11.32, 0.42, "sigh", "peak", -28.0, -0.18, {"bay": -15.0}),      # was 11.90
        ("S11", 12.70, 0.90, "bucket", "peak", -22.0, -0.12, {"bay": -16.0, "glow": -10.0}),
        ("S12", 13.20, 3.72, "lift", "rms", -36.0, None, {"bay": -18.0}),
        ("S13", 17.20, 0.10, "pip_prec", "peak", -24.0, -0.30, {"bay": -14.0}),
        ("S14a", 17.15, 0.30, "nudge_a", "rms", -35.0, +0.35, {"bay": -18.0}),
        ("S14b", 17.60, 0.28, "nudge_b", "rms", -39.0, +0.35, {"bay": -18.0}),
        ("S15", 17.90, 2.40, "dzing", "peak", S15_LEVEL_DB, +0.22, {"glow": S15_GLOW_SEND_DB, "bay": -18.0}),
        ("S17a", 19.40, 0.33, "vzh", "peak", -29.0, -0.16, {"bay": -16.0}),
        ("S17b", 19.75, 0.20, "tuk", "peak", -26.0, -0.16, {"bay": -14.0}),
        ("S18", 11.78, 0.42, "snowpuff", "peak", -24.0, -0.35, {"bay": -16.0}),  # NEW snow puff
        ("S19", 27.45, 0.90, "mugclink", "peak", S19_LEVEL_DB, -0.03, {"glow": -14.0}), # NEW mug clink
    ]
    cue_log = []
    for idx, (cid, t0, dur, kind, ltype, ldb, pan, sends) in enumerate(cues):
        if kind == "deleted":
            continue
        rng = np.random.default_rng([SEED, 3, idx])
        mono = None
        if kind == "hush":
            st, t0 = rec_hush()
        else:
            if kind == "stool":
                mono = rec_stool(rng)
            elif kind == "step":
                mono = rec_step(rng)
            elif kind == "pen":
                mono = rec_pen(rng)
            elif kind == "chirp":
                mono = rec_chirp(rng)
            elif kind == "diesel":
                st, t0 = rec_diesel(rng)
            elif kind == "tyre":
                st, t0 = rec_tyre(rng)
            elif kind == "pip_dist":
                mono = rec_pip(0.012, 0.098, 0.070, lp=1800.0)
            elif kind == "pip":
                mono = rec_pip(0.012, 0.098, 0.070)
            elif kind == "pip_prec":
                mono = rec_pip(0.006, 0.049, 0.045)
            elif kind == "sigh":
                mono = rec_sigh(rng)
            elif kind == "bucket":
                mono = rec_star_bucket(rng)
            elif kind == "lift":
                st, t0 = rec_lift(rng)
            elif kind == "nudge_a":
                mono = rec_nudge(rng, 0.30, 196.0, 220.0, 0.060, -35.0)
            elif kind == "nudge_b":
                mono = rec_nudge(rng, 0.28, 220.0, 196.0, 0.050, -39.0)
            elif kind == "dzing":
                mono = rec_dzing(rng)
            elif kind == "vzh":
                mono = rec_bow_vzh(rng)
            elif kind == "tuk":
                mono = rec_bow_tuk(rng)
            elif kind == "snowpuff":
                mono = rec_snowpuff(rng)
            elif kind == "mugclink":
                mono = rec_mugclink(rng)
            else:
                raise ValueError(kind)
            if mono is not None:
                if ltype == "peak":
                    mono = norm_peak(mono, ldb)
                elif ltype == "rms":
                    mono = norm_active_rms(mono, ldb)
                st = pan_mono(mono, pan)
        is_bed = cid in ("S01", "S06", "S07")
        # ducking (after event gain and pan; sends follow the ducked dry)
        s = int(round(t0 * SR))
        if cid == "S15":
            # L04-only duck (revision: -6 dB) on S15 dry, bay send and glow send (reverb inputs)
            w = s15_l04_shape((s + np.arange(len(st))) / SR, s15_win)
            st = st * (10.0 ** (-S15_L04_DUCK_DB * w / 20.0))[:, None]
        if is_bed:
            st = st * duck_bed_amp[s:s + len(st), None]
        elif cid not in SFX_NOT_DUCKED:
            st = st * duck_sfx_amp[s:s + len(st), None]
        if is_bed:
            add_at(bed_dry, s, st)
            if "bay" in sends:
                add_at(bay_bed, s, st, db2lin(sends["bay"]))
        else:
            add_at(sfx_dry, s, st)
            if "bay" in sends:
                add_at(bay_sfx, s, st, db2lin(sends["bay"]))
            if "glow" in sends:
                if cid == "S15":
                    add_at(glow_s15, s, st, db2lin(sends["glow"]))
                else:
                    add_at(glow_other, s, st, db2lin(sends["glow"]))
        cue_log.append(dict(id=cid, start=t0, dur=dur, bus="bed" if is_bed else "sfx",
                            level_db=ldb, level_type=ltype, pan=pan, sends=sends,
                            ducked=(not (cid in SFX_NOT_DUCKED)) if not is_bed else True,
                            peak_db=round(float(lin2db(np.max(np.abs(st)))), 2)))
    return dict(sfx_dry=sfx_dry, bay_sfx=bay_sfx, glow_s15=glow_s15, glow_other=glow_other,
                bed_dry=bed_dry, bay_bed=bay_bed, cues=cue_log)


# ----------------------------------------------------------------------------
# Ducking envelopes (spec section 7)
# ----------------------------------------------------------------------------
def merge_intervals(intervals, gap=GAP_HOLD):
    iv = sorted((float(s), float(e)) for s, e in intervals)
    out = [list(iv[0])]
    for s, e in iv[1:]:
        if s - out[-1][1] < gap:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return [(a, b) for a, b in out]


def duck_amp(intervals, attack, release, pre):
    """Ducking SHAPE 0..1 (not a gain): 0 outside, 0 -> 1 raised-cosine over `attack`
    starting `pre` before speech onset, 1 held through the speech, 1 -> 0 raised-cosine
    over `release` after speech end. Multiply by depth in dB: gain = 10^(db*shape/20)."""
    amp = np.zeros(N)
    t = np.arange(N) / SR
    for s, e in intervals:
        a0 = s - pre
        a1 = a0 + attack
        i0 = max(0, int(math.floor(a0 * SR)) - 2)
        i1 = min(N, int(math.ceil((e + release) * SR)) + 2)
        tt = t[i0:i1]
        seg = np.ones_like(tt)
        m_up = tt < a1
        seg[m_up] = 0.5 * (1.0 - np.cos(np.pi * np.clip((tt[m_up] - a0) / attack, 0.0, 1.0)))
        m_dn = tt > e
        seg[m_dn] = 0.5 * (1.0 + np.cos(np.pi * np.clip((tt[m_dn] - e) / release, 0.0, 1.0)))
        amp[i0:i1] = np.maximum(amp[i0:i1], seg)
    return amp


# ----------------------------------------------------------------------------
# Measurement: BS.1770-4 gated loudness + true peak
# ----------------------------------------------------------------------------
def k_weight(x):
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]
    a2 = [1.0, -1.99004745483398, 0.99007225036621]
    y = signal.lfilter(b1, a1, x, axis=0)
    return signal.lfilter(b2, a2, y, axis=0)


def lufs_integrated(x):
    """BS.1770-4 integrated loudness (400 ms blocks, 100 ms hop, -70 abs / -10 rel gates)."""
    y = k_weight(np.asarray(x, dtype=np.float64))
    if y.ndim == 1:
        y = y[:, None]
    block = int(round(0.4 * SR))
    step = int(round(0.1 * SR))
    n = len(y)
    if n < block:
        return -math.inf
    p = y * y
    cs = np.vstack([np.zeros((1, y.shape[1])), np.cumsum(p, axis=0)])
    starts = np.arange(0, n - block + 1, step)
    z = (cs[starts + block] - cs[starts]) / block
    zs = z.sum(axis=1)
    l = -0.691 + 10.0 * np.log10(np.maximum(zs, 1e-30))
    abs_gate = l > -70.0
    if not np.any(abs_gate):
        return -math.inf
    rel = -0.691 + 10.0 * np.log10(np.mean(zs[abs_gate])) - 10.0
    g = abs_gate & (l > rel)
    return float(-0.691 + 10.0 * np.log10(np.mean(zs[g])))


def true_peak_db(x, os=4):
    up = signal.resample_poly(np.asarray(x, dtype=np.float64), os, 1, axis=0)
    return float(lin2db(np.max(np.abs(up))))


# ----------------------------------------------------------------------------
# Lookahead limiter (4x oversampled, 3 ms lookahead, 80 ms release, latency compensated)
# ----------------------------------------------------------------------------
def limiter_gain(x, ceiling_db, look_ms=3.0, release_ms=80.0, os=4):
    ceil_lin = float(db2lin(ceiling_db))
    n = len(x)
    up = signal.resample_poly(x, os, 1, axis=0)
    pk = np.max(np.abs(up), axis=1)
    gr = np.minimum(1.0, ceil_lin / np.maximum(pk, 1e-12))
    gb = gr[:n * os].reshape(n, os).min(axis=1)
    Lb = int(round(look_ms * 1e-3 * SR))            # 144 samples
    # forward-looking minimum over [i, i + 3*Lb] (lookahead 3 ms + attack room for the smoother)
    g_la = minimum_filter1d(gb, size=4 * Lb + 1, mode="nearest")
    # release smoothing at base rate
    rel_coef = math.exp(-1.0 / (release_ms * 1e-3 * SR))
    s = 1.0
    g_rel = np.empty(n, dtype=np.float64)
    for i, tgt in enumerate(g_la.tolist()):
        if tgt < s:
            s = tgt
        else:
            s = tgt + (s - tgt) * rel_coef
        g_rel[i] = s
    # smooth the attack corners with a centred box over the lookahead (zero added latency)
    Lbox = Lb
    box = np.ones(Lbox) / Lbox
    pad = Lbox // 2
    g_pad = np.concatenate([np.full(pad, g_rel[0]), g_rel, np.full(Lbox - pad - 1, g_rel[-1])])
    g_s = np.convolve(g_pad, box, mode="valid")
    if len(g_s) != n:
        g_s = np.concatenate([g_s, np.full(n - len(g_s), g_s[-1])])[:n]
    return np.clip(g_s, 0.0, 1.0)


def limit(x, ceiling_db, look_ms=3.0, release_ms=80.0):
    g = limiter_gain(x, ceiling_db, look_ms, release_ms)
    y = x * g[:, None]
    # guarantee true peak <= ceiling (intersample peaks); global trim, normally ~0 dB
    trims = []
    for _ in range(6):
        tp = true_peak_db(y)
        if tp <= ceiling_db + 1e-9:
            break
        adj = float(db2lin(ceiling_db - tp))
        trims.append(round(float(lin2db(adj)), 4))
        y = y * adj
    return y, g, trims


# ----------------------------------------------------------------------------
# Master (spec section 9)
# ----------------------------------------------------------------------------
def edge_envelope(t):
    env = np.zeros(N)
    m1 = (t >= 0.200) & (t < 0.230)
    env[m1] = cosine_up(t[m1], 0.200, 0.230)
    env[(t >= 0.230) & (t < 29.100)] = 1.0
    m3 = (t >= 29.100) & (t < 29.730)
    env[m3] = np.cos(0.5 * np.pi * (t[m3] - 29.100) / (29.730 - 29.100)) ** 2
    env[t >= 29.730] = 0.0
    return env


def master(mix, log, ceiling_db=CEIL_DBTP):
    t = np.arange(N) / SR
    # (a) HP 22 Hz order 2
    y = signal.sosfilt(hp_sos(22.0, 2), mix, axis=0)
    # (b) edge envelope
    env = edge_envelope(t)
    y *= env[:, None]
    log["master_pre_gain_lufs"] = round(lufs_integrated(y), 3)
    # (c)-(d) static gain to -16.0 LUFS, lookahead limiter ceiling -1.8 dBTP, up to 4 passes
    gain = float(db2lin(MASTER_LUFS - lufs_integrated(y)))
    hist = []
    best = None
    for p in range(4):
        xg = y * gain
        yl, g, trims = limit(xg, ceiling_db)
        L = lufs_integrated(yl)
        tp = true_peak_db(yl)
        red = float(-lin2db(np.min(g)))
        hist.append(dict(pass_=p + 1, gain_db=round(float(lin2db(gain)), 4), lufs=round(L, 3),
                         true_peak_db=round(tp, 3), max_gr_db=round(red, 3), tp_trims_db=trims))
        cand = (abs(L - MASTER_LUFS), yl, g, gain, L, tp, red)
        if best is None or cand[0] < best[0]:
            best = cand
        if abs(L - MASTER_LUFS) <= 0.1 and tp <= ceiling_db + 1e-6:
            break
        gain *= float(db2lin(MASTER_LUFS - L))
    _, yl, g, gain, L, tp, max_gr = best
    log["master_passes"] = hist
    log["master_gain_db"] = round(float(lin2db(gain)), 4)
    log["master_final_lufs_pre_dither"] = round(float(L), 3)
    log["master_final_true_peak_db"] = round(float(tp), 3)
    log["limiter_max_gr_db"] = round(float(max_gr), 3)
    log["limiter_max_gr_time_s"] = round(float(int(np.argmin(g))) / SR, 3)
    log["limiter_gr_over_3db"] = bool(max_gr > 3.0)
    return yl, g, float(max_gr)


def write_pcm24(path, y, log):
    """TPDF dither at 24 bit (rng [SEED,5,0]), quantise, exact-zero edge ranges, PCM24."""
    rng = np.random.default_rng([SEED, 5, 0])
    lsb = 1.0 / 8388608.0
    d = (rng.random((N, 2)) - rng.random((N, 2))) * lsb
    yd = y + d
    for a, b in ZERO:
        yd[a:b] = 0.0
    n_clip = int(np.sum(np.abs(yd) >= 1.0))
    q = np.clip(np.rint(yd * 8388608.0), -8388608, 8388607).astype(np.int32)
    for a, b in ZERO:
        q[a:b] = 0
    q32 = (q.astype(np.int64) << 8).astype(np.int32)
    sf.write(str(path), q32, SR, subtype="PCM_24", format="WAV")
    log["dither"] = "TPDF 24-bit, rng [SEED,5,0], +-1 LSB triangular"
    log["samples_clipped"] = n_clip


def width_bus(x, w):
    return width(x, w)


def band_rms(x, lo, hi, a, b):
    """Stereo RMS of x[a:b] in band [lo,hi] (order 2 bandpass)."""
    sos = bp_sos(lo, hi, 2)
    seg = signal.sosfilt(sos, x, axis=0)[a:b]
    return float(np.sqrt(np.mean(seg ** 2)))


# ----------------------------------------------------------------------------
# Main build
# ----------------------------------------------------------------------------
def build(voice_dir, out_wav, ceiling_db=CEIL_DBTP, verbose=True):
    global MUSIC_TRIM, BED_TRIM, SFX_TRIM
    log = {}
    t = np.arange(N) / SR

    # --- voices ---
    voices = load_voice_tables(voice_dir)
    voice_dry, voice_bay_in, voice_log = build_voice(voices)
    log["voices"] = voice_log
    v_int = [(v["audible"]["start_s"], v["audible"]["end_s"]) for v in voices]
    for v, (s, e) in zip(voices, v_int):
        logged = (v["audible"]["start_s"], v["audible"]["end_s"])
        meas = v["measured_audible"]
        if abs(logged[0] - meas[0]) > 0.002 or abs(logged[1] - meas[1]) > 0.002:
            log.setdefault("warnings", []).append(
                f"{v['id']}: voice_log {logged} vs measured from WAV {tuple(round(x, 3) for x in meas)}")

    # --- ducking envelopes (from measured voice start/end) ---
    merged = merge_intervals(v_int, GAP_HOLD)
    log["duck_merged_voice_groups"] = [[round(a, 3), round(b, 3)] for a, b in merged]
    log["duck_source_intervals"] = [[round(a, 3), round(b, 3)] for a, b in v_int]
    dk = DUCK
    # duck_amp returns the 0..1 shape (0 = no duck, 1 = full depth); the gain is
    # 10^(depth_db * shape / 20) with a negative depth_db (e.g. -4 dB -> gain 1..0.631)
    shape_music = duck_amp(merged, dk["music"]["attack"], dk["music"]["release"], dk["music"]["pre"])
    shape_sfx = duck_amp(merged, dk["sfx"]["attack"], dk["sfx"]["release"], dk["sfx"]["pre"])
    shape_bed = duck_amp(merged, dk["bed"]["attack"], dk["bed"]["release"], dk["bed"]["pre"])
    duck_music = db2lin(dk["music"]["db"] * shape_music)
    duck_sfx = db2lin(dk["sfx"]["db"] * shape_sfx)
    duck_bed = db2lin(dk["bed"]["db"] * shape_bed)
    log["duck_gains_min"] = dict(music=round(float(db2lin(dk["music"]["db"])), 4),
                                 sfx=round(float(db2lin(dk["sfx"]["db"])), 4),
                                 bed=round(float(db2lin(dk["bed"]["db"])), 4))

    # --- music ---
    m_dry_raw, m_bay_raw, m_glow_raw, m_events = build_music(t)
    m_dry = m_dry_raw * duck_music[:, None]
    m_bay_in = m_bay_raw * duck_music[:, None]
    m_glow_in = m_glow_raw * duck_music[:, None]

    # --- sfx + bed ---
    l04_i = VOICE_ORDER.index("L04")
    l04_start = voices[l04_i]["audible"]["start_s"]
    l04_end = voices[l04_i]["audible"]["end_s"]
    s15_win = (l04_start - S15_L04_DUCK_LEAD_S, l04_start - S15_L04_DUCK_LEAD_S + S15_L04_DUCK_ATT_S,
               l04_end, l04_end + S15_L04_DUCK_REL_S)
    sfx = build_sfx(t, duck_sfx, duck_bed, s15_win)
    log["sfx_cues"] = sfx["cues"]
    controls = dict(
        S15_level_db=S15_LEVEL_DB, S15_level_authored_db=-13.0,
        S15_glow_send_db=S15_GLOW_SEND_DB, S15_glow_send_authored_db=-8.0,
        S15_bay_send_db=-18.0,
        S15_L04_duck_db=S15_L04_DUCK_DB,
        S15_L04_duck_window_s=[round(x, 4) for x in s15_win],
        S17b_exempt_from_sfx_duck=True,
        note=("revision: L04-only S15 duck lowered 15 -> 6 dB; starts 150 ms before L04 audible start "
              "(attack 80 ms), hold through L04 audible end, 200 ms release; nothing before "
              f"{s15_win[0]:.2f} s, so the 17.90-18.60 bloom stays at full level"))
    log["clarity_controls"] = controls

    # --- reverbs ---
    ir_bay = build_ir("bay")
    ir_glow = build_ir("glow")
    rb_m = reverb(m_bay_in, ir_bay)
    rg_m = reverb(m_glow_in, ir_glow)
    rb_v = reverb(voice_bay_in, ir_bay)
    rb_s = reverb(sfx["bay_sfx"], ir_bay)
    rg_s_rest = reverb(sfx["glow_other"], ir_glow)
    rb_b = reverb(sfx["bay_bed"], ir_bay)
    s15_shape = s15_l04_shape(t, s15_win)

    rg_s15_full = reverb(sfx["glow_s15"], ir_glow)

    def sfx_bus_for(tail_trim_db):
        """SFX bus (width 0.9 applied, SFX_TRIM not applied) with an optional extra
        attenuation of ONLY the star's glow return (S15 -> rev_glow, reverb output)
        inside the L04 window (0..3 dB allowance, audio-deltas section 6)."""
        env = 10.0 ** (-tail_trim_db * s15_shape / 20.0)
        rg_s15 = rg_s15_full * env[:, None]
        return width(sfx["sfx_dry"] + rb_s + rg_s15 + rg_s_rest, 0.9)

    # --- buses (untrimmed components) ---
    music_raw = m_dry + rb_m + rg_m                     # music bus before MUSIC_TRIM
    bed_raw = sfx["bed_dry"] + rb_b                     # bed bus before BED_TRIM
    voice_bus = voice_dry                               # gain 0 dB, width 1.0

    # --- calibration (audio-deltas section 6, on top of spec section 8) ---
    V = lufs_integrated(voice_bus)
    log["calib_V_voice_lufs"] = round(V, 3)
    deviations = []
    # 8b: music bus post-duck over 20.80-28.65 -> V - 10 LU +-1, MUSIC_TRIM only (may go outside +-4 dB; logged)
    a, b = int(round(20.80 * SR)), int(round(28.65 * SR))
    L_m = lufs_integrated(music_raw[a:b])
    need_m = (V - MUSIC_TARGET_BELOW_V_LU) - L_m
    in_range = abs(need_m) <= 4.0
    MUSIC_TRIM = float(need_m)
    log["calib_music"] = dict(segment=[20.80, 28.65], measured_lufs=round(L_m, 3),
                              target_lufs=round(V - MUSIC_TARGET_BELOW_V_LU, 3), needed_db=round(need_m, 3),
                              MUSIC_TRIM_guard=[-4.0, 4.0], needed_within_guard=bool(in_range),
                              MUSIC_TRIM=round(MUSIC_TRIM, 3),
                              final_lufs=round(lufs_integrated((music_raw * db2lin(MUSIC_TRIM))[a:b]), 3))
    if not in_range:
        deviations.append(
            f"8b MUSIC_TRIM: needed {need_m:.2f} dB, outside the +-4 dB guard; extended to {MUSIC_TRIM:.2f} dB so the "
            f"target V-10 = {V - MUSIC_TARGET_BELOW_V_LU:.2f} LUFS is met (recalibrated and logged as authorized)")
    # 8c: bed bus over 13.20-16.90 -> V - 16 LU +-2, BED_TRIM only, +-4 dB
    a, b = int(round(13.20 * SR)), int(round(16.90 * SR))
    L_b = lufs_integrated(bed_raw[a:b])
    need_b = (V - 16.0) - L_b
    BED_TRIM = float(np.clip(need_b, -4.0, 4.0))
    log["calib_bed"] = dict(segment=[13.20, 16.90], measured_lufs=round(L_b, 3),
                            target_lufs=round(V - 16.0, 3), needed_db=round(need_b, 3),
                            BED_TRIM=round(BED_TRIM, 3),
                            final_lufs=round(lufs_integrated((bed_raw * db2lin(BED_TRIM))[a:b]), 3))
    if abs(need_b) > 4.0:
        deviations.append(f"8c BED_TRIM: needed {need_b:.2f} dB, outside +-4 dB guard; clamped to {BED_TRIM:.2f} dB")
    # 8d: SFX_TRIM stays 0
    SFX_TRIM = 0.0
    log["calib_sfx"] = dict(SFX_TRIM=0.0)

    # 8e: inside every voice window voice RMS - (music+sfx+bed+reverbs) RMS >= 7 dB (core reading) in 300-4000 Hz.
    #   core    = voice dry vs music + sfx + bed (the voice's own bay return belongs to the voice);
    #   literal = voice dry vs music + sfx + bed + ALL reverb returns incl. the voice's own (logged for info).
    def clarity_measure(music_trim, tail_trim):
        music_bus_ = music_raw * db2lin(music_trim)
        sfx_bus_ = sfx_bus_for(tail_trim) * db2lin(SFX_TRIM)
        bed_bus_ = bed_raw * db2lin(BED_TRIM)
        comp = {"voice": voice_bus, "music": music_bus_, "sfx": sfx_bus_, "bed": bed_bus_, "voice_rev": rb_v}
        rows_ = []
        for v, (s, e) in zip(voices, v_int):
            ia, ib = int(round(s * SR)), int(round(e * SR))
            pw = {k: band_rms(x, 300.0, 4000.0, ia, ib) ** 2 for k, x in comp.items()}
            core = pw["voice"] / max(pw["music"] + pw["sfx"] + pw["bed"], 1e-30)
            lit = pw["voice"] / max(pw["music"] + pw["sfx"] + pw["bed"] + pw["voice_rev"], 1e-30)
            rows_.append(dict(id=v["id"], window=[s, e],
                              voice_db=round(float(10 * math.log10(max(pw["voice"], 1e-30))), 2),
                              music_db=round(float(10 * math.log10(max(pw["music"], 1e-30))), 2),
                              sfx_db=round(float(10 * math.log10(max(pw["sfx"], 1e-30))), 2),
                              bed_db=round(float(10 * math.log10(max(pw["bed"], 1e-30))), 2),
                              voice_reverb_db=round(float(10 * math.log10(max(pw["voice_rev"], 1e-30))), 2),
                              margin_core_db=round(float(10 * math.log10(core)), 2),
                              margin_literal_db=round(float(10 * math.log10(lit)), 2)))
        return rows_, sfx_bus_

    def failing_of(rows_):
        return [r["id"] for r in rows_ if r["margin_core_db"] < CLARITY_FLOOR_DB]

    clarity_steps = []
    blocked = None
    tail_trim = 0.0
    rows, sfx_bus = clarity_measure(MUSIC_TRIM, tail_trim)
    clarity_steps.append(dict(step="initial", MUSIC_TRIM=round(MUSIC_TRIM, 3), glow_tail_trim_db=tail_trim,
                              failing=failing_of(rows), worst=min((r["margin_core_db"], r["id"]) for r in rows)))
    # L04 ("Вот и дотянулись!"): if masked, lower ONLY the star's glow tail, up to 3 dB
    while "L04" in failing_of(rows) and tail_trim < 3.0 - 1e-9:
        tail_trim = round(min(3.0, tail_trim + 0.5), 2)
        rows, sfx_bus = clarity_measure(MUSIC_TRIM, tail_trim)
        clarity_steps.append(dict(step="s15_glow_tail", MUSIC_TRIM=round(MUSIC_TRIM, 3),
                                  glow_tail_trim_db=tail_trim, failing=failing_of(rows),
                                  worst=min((r["margin_core_db"], r["id"]) for r in rows)))
    # any remaining failure: lower MUSIC_TRIM in 0.5 dB steps while it helps at least one
    # failing window by >= 0.05 dB per step; stop when no failing window responds (the
    # blocker is then not the music bus)
    while failing_of(rows):
        trial_rows, trial_sfx = clarity_measure(MUSIC_TRIM - 0.5, tail_trim)
        f = failing_of(rows)
        gains = {r["id"]: round(trial_rows[i]["margin_core_db"] - r["margin_core_db"], 3)
                 for i, r in enumerate(rows) if r["id"] in f}
        best_id = max(gains, key=lambda k: gains[k])
        if gains[best_id] < 0.05:
            blocked = ("MUSIC_TRIM reduction of 0.5 dB changes the failing window(s) by at most "
                       f"{gains[best_id]:+.3f} dB ({best_id}): the blocker is not the music bus "
                       "(see calib_clarity.rows for the competing components)")
            break
        MUSIC_TRIM -= 0.5
        rows, sfx_bus = trial_rows, trial_sfx
        clarity_steps.append(dict(step="music", MUSIC_TRIM=round(MUSIC_TRIM, 3),
                                  glow_tail_trim_db=tail_trim, failing=failing_of(rows),
                                  worst=min((r["margin_core_db"], r["id"]) for r in rows),
                                  gains=gains))
    controls["S15_glow_tail_trim_db"] = tail_trim
    log["calib_clarity"] = dict(rows=rows, steps=clarity_steps, floor_db=CLARITY_FLOOR_DB,
                                glow_tail_trim_db=tail_trim,
                                pass_core=bool(not failing_of(rows)),
                                pass_literal=bool(all(r["margin_literal_db"] >= CLARITY_FLOOR_DB for r in rows)),
                                blocked=blocked)
    if failing_of(rows):
        bad = [r for r in rows if r["margin_core_db"] < CLARITY_FLOOR_DB]
        deviations.append(
            "8e clarity: " + ", ".join(f"{r['id']} core margin {r['margin_core_db']:+.2f} dB" for r in bad)
            + f" < {CLARITY_FLOOR_DB} dB; " + (blocked or ""))
    if not log["calib_clarity"]["pass_literal"]:
        badl = [r for r in rows if r["margin_literal_db"] < CLARITY_FLOOR_DB]
        deviations.append(
            "8e clarity (literal, voice's own bay return counted as 'reverbs'): "
            + ", ".join(f"{r['id']} {r['margin_literal_db']:+.2f} dB" for r in badl) + f" < {CLARITY_FLOOR_DB} dB")
    log["calib_music"]["MUSIC_TRIM_after_clarity"] = round(MUSIC_TRIM, 3)
    log["calib_music"]["final_lufs"] = round(
        lufs_integrated((music_raw * db2lin(MUSIC_TRIM))[int(round(20.80 * SR)):int(round(28.65 * SR))]), 3)
    log["trims"] = dict(MUSIC_TRIM=round(MUSIC_TRIM, 3), BED_TRIM=round(BED_TRIM, 3), SFX_TRIM=SFX_TRIM)
    log["deviations"] = deviations
    music_bus = music_raw * db2lin(MUSIC_TRIM)
    sfx_bus = sfx_bus * db2lin(SFX_TRIM)
    bed_bus = bed_raw * db2lin(BED_TRIM)
    worst = min(rows, key=lambda r: r["margin_core_db"])

    # --- bus levels + mix ---
    for nm, b in (("voice", voice_bus), ("music", music_bus), ("sfx", sfx_bus), ("bed", bed_bus),
                  ("rev_bay_voice", rb_v)):
        log[f"bus_{nm}_rms_db"] = round(rms_db(b), 2)
        log[f"bus_{nm}_peak_db"] = round(float(lin2db(np.max(np.abs(b)))), 2)
    mix = voice_bus + music_bus + sfx_bus + bed_bus + rb_v
    log["mix_premaster_rms_db"] = round(rms_db(mix), 2)
    log["mix_premaster_peak_db"] = round(float(lin2db(np.max(np.abs(mix)))), 2)

    # --- F-rule event audit (spec 1): no F pitch class before 17.90 s except 2.15 sigh ----
    f_rows = []
    for idx, e in enumerate(m_events):
        if e["instr"] == "harp":
            midis = e["midis"]
        else:
            midis = e["midis"]
        for m in midis:
            if m % 12 == 5 and e["t"] < 17.90 - 1e-9:
                f_rows.append(dict(src="music", idx=idx, t=e["t"], instr=e["instr"], midi=m))
    # fixed-pitch SFX cues audited for F pitch class before 17.90 s:
    # pips 880/1760/2640 (A5/A6/E7), S11 дзинь 1318.5/2637/5290/7270 (E6/E7/E8/A8-ish),
    # S19 mug clink 2093/2794 (C7/F7 - after 17.90, allowed)
    sfx_freqs = {"S08a": [880.0, 1760.0, 2640.0], "S08b": [880.0, 1760.0, 2640.0],
                 "S13": [880.0, 1760.0, 2640.0], "S11": [1318.5, 2637.0, 5290.0, 7270.0],
                 "S19": [2093.0, 2794.0]}
    cue_ids = [c["id"] for c in sfx["cues"]]
    for cid, freqs in sfx_freqs.items():
        if cid not in cue_ids:
            continue
        start = next(c["start"] for c in sfx["cues"] if c["id"] == cid)
        for f in freqs:
            midi_f = 69.0 + 12.0 * math.log2(f / 440.0)
            pc = midi_f - 12.0 * math.floor(midi_f / 12.0)
            if abs(pc - 5.0) < 0.25 and start < 17.90 - 1e-9:
                f_rows.append(dict(src="sfx", id=cid, t=start, freq=f))
    allowed = all((r["src"] == "music" and abs(r["t"] - 2.15) < 1e-9 and r["midi"] in (41, 53)) for r in f_rows)
    log["f_rule"] = dict(pass_=bool(allowed), f_events_before_17_90=f_rows,
                         note="only the 2.15 s bass sigh (bass 41, pizz 53) is allowed; S15 F at 17.90 opens the F major")
    log["music_event_count"] = len(m_events)

    # --- master ---
    yl, g, max_gr = master(mix, log, ceiling_db=ceiling_db)
    out_wav = Path(out_wav)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    write_pcm24(out_wav, yl, log)

    # --- frame_rms.csv (spec section 10): 900 rows, 33.3 ms window (1600 samples) ---
    frame_rows = []
    vc = [(v["audible"]["start_s"], v["audible"]["end_s"], v["audible"]["character"]) for v in voices]
    for f in range(900):
        i0 = f * 1600
        seg = voice_bus[i0:i0 + 1600]
        r = float(np.sqrt(np.mean(seg ** 2)))
        db = float(lin2db(r))
        db = -120.0 if db < -120.0 else round(db, 2)
        tm = (f + 0.5) / 30.0
        ch = ""
        for s, e, name in vc:
            if s <= tm < e:
                ch = name
                break
        frame_rows.append((f, round(f * 1600 / SR, 4), ch, db))
    fr_path = Path(voice_dir) / "frame_rms.csv"
    with open(fr_path, "w", newline="", encoding="utf-8") as fh_:
        w = csv.writer(fh_)
        w.writerow(["frame", "time_s", "character", "rms_db"])
        for f, ts, ch, db in frame_rows:
            w.writerow([f, f"{ts:.4f}", ch, f"{db:.2f}"])
    log["frame_rms_csv"] = str(fr_path)
    log["frame_rms_speaking_frames"] = int(sum(1 for r in frame_rows if r[2] != ""))

    # --- verification of the written WAV ---
    arr, fs = sf.read(str(out_wav), dtype="int32", always_2d=True)
    yf = arr.astype(np.float64) / 2147483648.0          # int32 is left-justified 24-bit
    info = sf.info(str(out_wav))
    log["out"] = str(out_wav)
    log["out_format"] = dict(samplerate=info.samplerate, channels=info.channels, subtype=info.subtype,
                             frames=info.frames, duration_s=info.frames / info.samplerate)
    log["wav_lufs"] = round(lufs_integrated(yf), 3)
    log["wav_true_peak_db"] = round(true_peak_db(yf), 3)
    q24 = arr >> 8
    clipped = int(np.sum((q24 >= 8388607) | (q24 <= -8388608)))
    log["wav_clipped_samples"] = clipped
    z1 = arr[:9600]
    z2 = arr[1428000:1440000]
    log["wav_edge_zero_samples"] = dict(head_0_9600=int(np.count_nonzero(z1)), tail_1428000_1440000=int(np.count_nonzero(z2)),
                                        head_peak=int(np.max(np.abs(z1))), tail_peak=int(np.max(np.abs(z2))))
    # RMS of the zero-forced edges and of the fade edges
    log["wav_rms_db_head_0_020s"] = round(float(lin2db(np.sqrt(np.mean(yf[:960])))), 2)
    log["wav_rms_db_tail_29_98_30s"] = round(float(lin2db(np.sqrt(np.mean(yf[1439040:] ** 2)))), 2)
    # stereo correlation overall
    Lc, Rc = yf[:, 0], yf[:, 1]
    corr = float(np.sum(Lc * Rc) / math.sqrt(float(np.sum(Lc * Lc) * np.sum(Rc * Rc))))
    log["wav_stereo_correlation"] = round(corr, 4)
    # mono fold-down check: mono sum RMS vs stereo average RMS (energy)
    mono = 0.5 * (Lc + Rc)
    log["wav_mono_fold_rms_db"] = round(float(lin2db(np.sqrt(np.mean(mono ** 2)))), 2)
    # gates
    gates = dict(
        frames_exact_N=bool(info.frames == N),
        format_48k_stereo_pcm24=bool(info.samplerate == 48000 and info.channels == 2 and info.subtype == "PCM_24"),
        lufs_minus16_0_pm_0_5=bool(abs(log["wav_lufs"] - (-16.0)) <= 0.5),
        true_peak_le_minus1_5=bool(log["wav_true_peak_db"] <= -1.5),
        zero_clipped_samples=bool(clipped == 0),
        strict_zero_edges=bool(np.max(np.abs(z1)) == 0 and np.max(np.abs(z2)) == 0),
        stereo_correlation_gt_0_2=bool(corr > 0.2),
        f_rule=bool(allowed),
        limiter_gr_le_3db=bool(max_gr <= 3.0),
        calibration_music_within_1lu=bool(abs(log["calib_music"]["final_lufs"] - (V - MUSIC_TARGET_BELOW_V_LU)) <= 1.0),
        calibration_bed_within_2lu=bool(abs(log["calib_bed"]["final_lufs"] - (V - 16.0)) <= 2.0),
        clarity_core_ge_7db=bool(all(r["margin_core_db"] >= CLARITY_FLOOR_DB for r in rows)),
    )
    log["gates"] = gates
    log["gates_all_pass"] = bool(all(gates.values()))
    return log


def main():
    here = Path(__file__).resolve().parent
    voice_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else here / "voice"
    out_wav = Path(sys.argv[2]) if len(sys.argv) > 2 else here / "mix.wav"
    ceiling_db = float(os.environ.get("CEIL_DBTP", str(CEIL_DBTP)))
    log = build(voice_dir, out_wav, ceiling_db=ceiling_db)
    log_path = here / "mix_log.json"
    log_path.write_text(json.dumps(log, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    keys = ["trims", "calib_V_voice_lufs", "calib_music", "calib_bed",
            "master_passes", "master_gain_db", "limiter_max_gr_db", "wav_lufs", "wav_true_peak_db",
            "wav_clipped_samples", "wav_edge_zero_samples", "wav_stereo_correlation", "gates",
            "gates_all_pass", "out", "out_format"]
    for k in keys:
        print(f"{k}: {json.dumps(log[k], ensure_ascii=False)}")
    c = log["calib_clarity"]
    print("calib_clarity: pass_core=%s pass_literal=%s" % (c["pass_core"], c["pass_literal"]))
    for r in c["rows"]:
        print("  %s core %+.2f dB (literal %+.2f dB) voice %.2f music %.2f sfx %.2f bed %.2f voice_rev %.2f" % (
            r["id"], r["margin_core_db"], r["margin_literal_db"], r["voice_db"], r["music_db"],
            r["sfx_db"], r["bed_db"], r["voice_reverb_db"]))
    for d in log.get("deviations", []):
        print("deviation:", d)
    if log.get("warnings"):
        print("warnings:", log["warnings"])
    print("log:", log_path)


if __name__ == "__main__":
    main()
