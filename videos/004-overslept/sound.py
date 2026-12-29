#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
sound.py — «Вы проспали.» 30.000 s soundtrack builder (48 kHz stereo).

Standalone, deterministic, no network, no external samples.  It reads the 17
processed voice files (L01.wav .. L17.wav, 48 kHz mono) from a voice folder,
places them at their scripted times with listed pans, synthesises every bed,
intercom click, SFX, foley loop, the cardboard Mega-Pop, confetti hiss/grains,
the G-major celesta phrase + choke, star bells, celesta pad, procedural room
reverb, side-chain ducking, buses, look-ahead limiter and loudness master
exactly as tabled in design/audio.txt, and writes a 48 kHz stereo PCM24 WAV
with exactly 1,440,000 samples (30.000 s).

CLI:
    python3 sound.py [voice_dir] [out_mix.wav]
Defaults: voice dir  = <script dir>/voice
          out_mix.wav = <script dir>/overslept_mix.wav

Requirements: python3, numpy, scipy, soundfile.
"""
import os
import sys
import json
import math
import time
import wave

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d
from scipy.signal import fftconvolve
import soundfile as sf

# --------------------------------------------------------------------------
# Global format / seeds
# --------------------------------------------------------------------------
SR = 48000
N = 1440000                      # 30.000 s exactly
NOISE_SEED = 20270101
ROOM_SEED = 20270701
TARGET_LUFS = -16.0
LIMIT_CEILING_DBTP = -1.8
MAX_REDUCTION_DB = 5.0

# Edge envelopes (master): strict zeros outside, raised-cosine open/close
ZERO_START_S = 0.180
OPEN_END_S = 0.188
CLOSE_START_S = 29.700
ZERO_END_S = 29.750


def t2i(t):
    return int(round(t * SR))


def db2lin(db):
    return 10.0 ** (db / 20.0)


def lin2db(v):
    return 20.0 * math.log10(max(float(v), 1e-15))


def rng_for(cue_index):
    """Deterministic generator: cue_seed = 20270101 + cue_index."""
    return np.random.default_rng(NOISE_SEED + int(cue_index))


def pan_lr(pan):
    """Constant-power pan, centre unity (L=R=1 at pan 0)."""
    th = math.pi * (pan + 1.0) / 4.0
    return math.cos(th) * math.sqrt(2.0), math.sin(th) * math.sqrt(2.0)


def pan_curve(pan_arr):
    th = np.pi * (pan_arr + 1.0) / 4.0
    return np.cos(th) * math.sqrt(2.0), np.sin(th) * math.sqrt(2.0)


# --------------------------------------------------------------------------
# Filters (FILTERS: Butterworth SOS causal; RBJ peaking biquad; iirpeak)
# --------------------------------------------------------------------------
def f_hp(x, fc, order=2, axis=-1):
    sos = signal.butter(order, fc, btype="highpass", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=axis)


def f_lp(x, fc, order=2, axis=-1):
    sos = signal.butter(order, fc, btype="lowpass", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=axis)


def f_bp(x, lo, hi, order=4, axis=-1):
    sos = signal.butter(order, [lo, hi], btype="bandpass", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=axis)


def f_peq(x, fc, gain_db, q):
    """RBJ peaking EQ biquad."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * fc / SR
    alpha = math.sin(w0) / (2.0 * q)
    b = np.array([1.0 + alpha * A, -2.0 * math.cos(w0), 1.0 - alpha * A])
    a = np.array([1.0 + alpha / A, -2.0 * math.cos(w0), 1.0 - alpha / A])
    return signal.lfilter(b / a[0], a / a[0], x)


def f_peak_res(x, fc, q):
    b, a = signal.iirpeak(fc, q, fs=SR)
    return signal.lfilter(b, a, x)


# --------------------------------------------------------------------------
# Small DSP helpers
# --------------------------------------------------------------------------
def env_ad(t, a, d):
    """UTIL env_ad = (1-exp(-t/a))*exp(-t/d)."""
    return (1.0 - np.exp(-t / a)) * np.exp(-t / d)


def raise_ramp(n):
    """Raised-cosine 0->1 ramp, n samples (cosine; 0.5-sample offset)."""
    if n <= 0:
        return np.zeros(0)
    return 0.5 * (1.0 - np.cos(np.pi * (np.arange(n) + 0.5) / n))


def fall_ramp(n):
    if n <= 0:
        return np.zeros(0)
    return 0.5 * (1.0 + np.cos(np.pi * (np.arange(n) + 0.5) / n))


def hann_exact(n):
    if n <= 1:
        return np.zeros(n)
    return 0.5 * (1.0 - np.cos(2.0 * np.pi * np.arange(n) / (n - 1)))


def end_fade(x, ms=3.0):
    """Raised-cosine fade-out at the synthetic cue tail (min 3 ms)."""
    y = x.copy()
    n = len(y)
    fo = min(n, max(1, t2i(ms * 1e-3)))
    ramp = fall_ramp(fo)
    if y.ndim == 1:
        y[n - fo:] *= ramp
    else:
        y[n - fo:] *= ramp[:, None]
    return y


def norm_peak(x, peak_db, stereo_peak=True):
    pk = float(np.max(np.abs(x)))
    if pk <= 0:
        return x
    return x * (db2lin(peak_db) / pk)


def rms_stereo(x):
    return float(np.sqrt(np.mean(x ** 2)))


def pink_noise(n, rng):
    """White -> 1/sqrt(f) shaped noise (full-length FFT, unit RMS)."""
    w = rng.standard_normal(n)
    X = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    X[0] = 0.0
    X[1:] = X[1:] / np.sqrt(f[1:])
    x = np.fft.irfft(X, n)
    return x / max(float(np.std(x)), 1e-12)


# --------------------------------------------------------------------------
# Placement helpers
# --------------------------------------------------------------------------
def place_mono(bus, sig, t_start, pan=0.0, gain_db=0.0):
    """Place mono signal into stereo bus at t_start with constant-power pan."""
    i0 = t2i(t_start)
    L, R = pan_lr(pan)
    g = db2lin(gain_db)
    i1 = min(N, i0 + len(sig))
    if i1 <= 0:
        return
    j0 = max(0, -i0)
    a, b = max(0, i0), i1
    bus[a:b, 0] += sig[j0:j0 + (b - a)] * L * g
    bus[a:b, 1] += sig[j0:j0 + (b - a)] * R * g


def place_mono_pancurve(bus, sig, t_start, pan_arr, gain_db=0.0):
    """Place mono signal with a sample-wise pan curve."""
    n = min(len(sig), len(pan_arr))
    i0 = t2i(t_start)
    a = max(0, i0)
    b = min(N, i0 + n)
    if b <= a:
        return
    j0 = a - i0
    sl = slice(j0, j0 + (b - a))
    L, R = pan_curve(pan_arr[sl])
    g = db2lin(gain_db)
    bus[a:b, 0] += sig[sl] * L * g
    bus[a:b, 1] += sig[sl] * R * g


def place_stereo(bus, sig, t_start, gain_db=0.0):
    i0 = t2i(t_start)
    i1 = min(N, i0 + len(sig))
    if i1 <= 0:
        return
    j0 = max(0, -i0)
    a, b = max(0, i0), i1
    g = db2lin(gain_db)
    bus[a:b, :] += sig[j0:j0 + (b - a), :] * g


# --------------------------------------------------------------------------
# DESIGN TABLES (mirroring design/audio.txt)
# --------------------------------------------------------------------------
# id, speaker, TTS text, start, nominal_end, fit_seconds, chain, gain_db, pan
VOICES = [
    ["L01", "eugene",  "Вы проспали.",                        0.25,  1.25, 0.69, "courier",  0.5, -0.12],
    ["L02", "eugene",  "Госрасстрел. Доставка на дом.",       1.85,  3.65, 1.77, "courier",  0.0, -0.12],
    ["L03", "aidar",   "Я оливье ем!",                        4.05,  4.95, 0.90, "citizen",  0.0,  0.12],
    ["L04", "kseniya", "Окно один на связи. Встаньте ровно.", 5.35,  7.55, 2.14, "intercom", 0.5,  0.00],
    ["L05", "aidar",   "Может, завтра?",                      7.85,  8.80, 0.90, "citizen",  0.0,  0.12],
    ["L06", "kseniya", "Нет. Фото три на четыре.",            9.10, 10.65, 1.50, "intercom", 0.5,  0.00],
    ["L07", "eugene",  "Ипотека есть?",                      11.25, 12.20, 0.82, "courier",  0.0, -0.12],
    ["L08", "aidar",   "На двадцать лет.",                   12.50, 13.55, 0.98, "citizen",  0.0,  0.12],
    ["L09", "kseniya", "Сочувствую.",                        13.85, 14.65, 0.77, "intercom", 0.5,  0.00],
    ["L10", "eugene",  "Загадывайте желание.",               14.95, 16.35, 1.09, "courier",  0.5, -0.12],
    ["L11", "kseniya", "Три.",                               16.90, 17.25, 0.30, "intercom", 0.5,  0.00],
    ["L12", "kseniya", "Два.",                               17.90, 18.25, 0.47, "intercom", 0.5,  0.00],
    ["L13", "eugene",  "С наступившим.",                     20.40, 21.40, 0.76, "courier",  0.8, -0.12],
    ["L14", "eugene",  "Уборка — ваша. Плюс доставка.",      21.95, 23.80, 1.72, "courier",  0.5, -0.08],
    ["L15", "eugene",  "Оцените курьера на пять звёзд.",     24.30, 26.05, 1.49, "courier",  0.5, -0.10],
    ["L16", "kseniya", "Живите.",                            26.35, 27.00, 0.65, "close",    1.0,  0.00],
    ["L17", "kseniya", "Одиннадцатого — на работу.",         27.25, 28.70, 1.43, "intercom", 0.5,  0.00],
]
# NOTE: the listed gain_db is *already baked into L01..L17.wav* by
# voice_build.py (VOICE_NORMALISE: "listed gain_db after normalisation,
# recheck cap").  sound.py therefore places each processed WAV at unity gain;
# the voice-mix table above keeps gain_db only for reference / QA.

# Voice room sends by chain (SENDS_DB)
VOICE_SEND_DB = {"courier": -27.0, "citizen": -24.0, "intercom": -36.0, "close": None}

# INTERCOM_CLICKS: [t, type, peak_db, pan]
INTERCOM_CLICKS = [
    [5.28, "on", -23, 0], [7.58, "off", -26, 0], [9.05, "on", -23, 0], [10.68, "off", -27, 0],
    [13.80, "on", -24, 0], [14.68, "off", -27, 0], [16.86, "on", -28, 0], [17.28, "off", -29, 0],
    [17.86, "on", -28, 0], [18.40, "off", -31, 0], [27.20, "on", -23, 0], [28.71, "off", -34, 0],
]

# BEDS: id, start, end, rms_db, width
BEDS = [
    ["room", 0.188, 29.70, -49.0, 0.35],
    ["draft", 0.188, 28.75, -47.0, 0.70],
    ["tablet_hum", 5.30, 7.58, -51.0, 0.05],
    ["tablet_hum_2", 26.30, 28.72, -55.0, 0.05],
]
BED_AUTOMATION = [
    # on: [t0, t1], room_db, draft_db, fade_in, fade_out (default 10 ms edges)
    {"on": [18.25, 18.885], "room_db": -18.0, "draft_db": -20.0, "fade_in": 0.12, "fade_out": 0.005},
    {"on": [18.90, 19.50], "room_db": -12.0, "draft_db": -12.0},
    {"on": [26.28, 27.08], "room_db": -6.0, "draft_db": -7.0},
    {"on": [28.72, 29.70], "draft_db": -90.0, "room_db": -4.0},
]
L16_ON = (26.30, 27.06)
L16_CELESTA_EXTRA_DB = -6.0
L16_BEDS_EXTRA_DB = -4.0
L16_STARS_DB = -90.0

# SFX table: id, t, dur, preroll, peak_db, pan, cue_index
SFX = [
    ["latch", 0.20, 0.075, 0.002, -19, -0.55, 1],
    ["doorbell_tail", 0.205, 0.42, 0.001, -26, -0.35, 2],
    ["shoe_pop_L", 2.25, 0.19, 0.035, -15, -0.38, 3],
    ["shoe_pop_R", 2.65, 0.19, 0.035, -15, -0.28, 4],
    ["salad_plop", 3.30, 0.18, 0.012, -21, 0.22, 5],
    ["spoon_dip", 5.41, 0.14, 0.004, -28, 0.23, 6],
    ["sofa_creak", 4.18, 0.36, 0.020, -27, 0.25, 7],
    ["slipper_shuffle", 7.90, 0.38, 0.015, -28, 0.22, 8],
    ["photo_whoosh", 9.50, 0.31, 0.150, -24, None, 9],
    ["shutter", 10.80, 0.13, 0.003, -15, 0.18, 10],
    ["photo_chime", 10.84, 0.38, 0.002, -23, 0.18, 11],
    ["photo_stamp", 10.85, 0.08, 0.002, -25, -0.10, 12],
    ["pen_click", 11.20, 0.045, 0.001, -23, -0.05, 13],
    ["pen_scratch", 11.48, 0.31, 0.010, -31, -0.02, 14],
    ["bank_ping", 12.40, 0.55, 0.004, -24, 0.20, 15],
    ["popper_draw", 14.67, 0.23, 0.090, -27, -0.28, 16],
    ["cat_meep", 15.80, 0.22, 0.025, -20, 0.36, 17],
    ["countdown_tick_3", 16.90, 0.055, 0.001, -21, 0.02, 18],
    ["countdown_tick_2", 17.90, 0.055, 0.001, -20, 0.02, 19],
    ["stamp_thunk", 19.90, 0.22, 0.004, -11, 0.22, 20],
    ["tangerine_floor", 20.211, 0.13, 0.003, -23, -0.28, 21],
    ["tangerine_mound", 20.324, 0.13, 0.005, -24, 0.35, 22],
    ["broom_plok", 22.15, 0.13, 0.004, -19, -0.02, 23],
    ["receipt", 22.90, 0.23, 0.180, -16, 0.18, 24],
    ["door_clack", 28.75, 0.16, 0.003, -8, -0.48, 25],
    ["cat_mrrp", 29.05, 0.32, 0.020, -21, 0.20, 26],
    ["last_rustle", 29.15, 0.27, 0.010, -32, 0.08, 27],
]
# DUCK['foley']['exclude'] (prefix match)
FOLEY_DUCK_EXCLUDE = ["shoe_pop", "shutter", "countdown_tick", "stamp_thunk", "broom_plok", "receipt", "door_clack"]

# MEGA_POP
MEGA_T = 18.90
# PLACEMENT: "t = intended audible transient, not file start; align measured
# local peak within +-5 ms".  The un-shifted layer sum peaks +5.1 ms after its
# onset, so the cue is rendered with a 4 ms alignment pre-roll: onset 18.896 s,
# measured local peak 18.901 s (both inside DELIVERY_CHECK pop_time
# 18.895..18.905 s).
MEGA_PREROLL = 0.004
MEGA_DUR = 0.90
MEGA_PEAK_DB = -4.0

# CONFETTI_SOUND
CONF_HISS = {"start": 18.93, "end": 21.70, "rms": -31.0}
CONF_GRAINS = {"start": 19.00, "end": 21.80, "count": 180, "span": 2.80, "exp": 1.8}
CONF_SEND_DB = -30.0

# CELESTA
CELESTA = [
    [19.40, 79, 0.42], [19.40, 67, 0.25], [19.70, 83, 0.40], [20.00, 88, 0.46], [20.30, 86, 0.42],
    [21.50, 84, 0.40], [21.50, 64, 0.24], [21.80, 83, 0.36], [22.10, 81, 0.36], [22.70, 76, 0.30],
    [23.30, 81, 0.32], [23.30, 62, 0.24], [23.90, 81, 0.40], [24.20, 78, 0.46],
    [26.30, 67, 0.12], [26.30, 74, 0.12], [27.10, 76, 0.18], [27.40, 81, 0.24], [27.40, 62, 0.18],
    [28.00, 81, 0.28], [28.30, 78, 0.36],
]
CELESTA_PARTIALS = [(1.0, 1.0, 0.95), (2.01, 0.22, 0.52), (3.93, 0.12, 0.28), (6.82, 0.045, 0.12)]
CELESTA_ATTACK = 0.004
CELESTA_MAX_DUR = 2.40
CELESTA_HAMMER_GAIN = 0.035
CELESTA_PEAK_AT_V046_DB = -20.0
CELESTA_SEND_DB = -16.0
CHOKE_START = 28.747
CHOKE_END = 28.757

# STAR_BELLS: time, midi, gain_db, pan
STAR_BELLS = [
    [24.60, 79, -23, -0.20], [24.825, 81, -23, -0.10], [25.05, 83, -22, 0.0],
    [25.275, 86, -22, 0.10], [25.50, 91, -21, 0.20],
]
STAR_SEND_DB = -18.0

# CELESTA_PAD (on 24.60..26.22, notes 67 & 74, rms -41, released before 26.30)
PAD_ON = (24.60, 26.22)
PAD_NOTES = [67, 74]
PAD_RMS_DB = -41.0

# SENDS / DUCK
SENDS_DB = {"courier": -27.0, "citizen": -24.0, "intercom": -36.0, "close": None,
            "foley": -26.0, "mega": -22.0, "confetti": -30.0, "celesta": -16.0, "stars": -18.0}
DUCK = {
    "beds":     {"threshold": -35.0, "attack": 0.018, "release": 0.180, "depth_db": -6.0},
    "celesta":  {"threshold": -35.0, "attack": 0.018, "release": 0.220, "depth_db": -5.0},
    "confetti": {"threshold": -35.0, "attack": 0.015, "release": 0.160, "depth_db": -7.0},
    "foley":    {"threshold": -32.0, "attack": 0.010, "release": 0.100, "depth_db": -2.0},
}
DUCK_LOOKAHEAD_S = 0.015


# ==========================================================================
# BEDS
# ==========================================================================
def build_bed_room():
    t0, t1, rms_db, width = BEDS[0][1], BEDS[0][2], BEDS[0][3], BEDS[0][4]
    i0, i1 = t2i(t0), t2i(t1)
    n = i1 - i0
    rng = rng_for(101)
    t = np.arange(n) / SR
    m = f_bp(pink_noise(n, rng), 90.0, 900.0, 4)
    s = f_bp(pink_noise(n, rng), 90.0, 900.0, 4)
    a = math.sqrt((1.0 + width) / 2.0)
    b = math.sqrt((1.0 - width) / 2.0)
    L = a * m + b * s
    R = a * m - b * s
    tone = 0.12 * np.sin(2.0 * np.pi * 100.0 * t) + 0.05 * np.sin(2.0 * np.pi * 200.0 * t)
    L += a * tone
    R += a * tone
    slow = 1.0 + 0.08 * np.sin(2.0 * np.pi * 0.13 * t)
    L *= slow
    R *= slow
    y = np.stack([L, R], axis=1)
    y *= db2lin(rms_db) / rms_stereo(y)
    # 5 ms opening fade (bed starts at 0.188, master open envelope ends at 0.188)
    fi = t2i(0.005)
    y[:fi] *= raise_ramp(fi)[:, None]
    return y, i0


def _draft_channel(rng, n, t):
    """White noise band 250-1800 with a moving resonant band-pass centre
    700 + 180*sin(2*pi*.17*t) (band bank + linear interpolation)."""
    z = f_bp(rng.standard_normal(n), 250.0, 1800.0, 2)
    centres = np.array([520.0, 580.0, 640.0, 700.0, 760.0, 820.0, 880.0])
    bank = np.stack([f_peak_res(z, c, 1.2) for c in centres], axis=0)
    fc = 700.0 + 180.0 * np.sin(2.0 * np.pi * 0.17 * t)
    pos = np.clip((fc - centres[0]) / 60.0, 0.0, len(centres) - 1.000001)
    k = np.floor(pos).astype(np.int64)
    fr = pos - k
    idx = np.arange(n)
    return bank[k, idx] * (1.0 - fr) + bank[k + 1, idx] * fr


def build_bed_draft():
    t0, t1, rms_db, width = BEDS[1][1], BEDS[1][2], BEDS[1][3], BEDS[1][4]
    i0, i1 = t2i(t0), t2i(t1)
    n = i1 - i0
    rng = rng_for(102)
    t = np.arange(n) / SR
    m = _draft_channel(rng, n, t)
    s = _draft_channel(rng, n, t)
    a = math.sqrt((1.0 + width) / 2.0)
    b = math.sqrt((1.0 - width) / 2.0)
    L = a * m + b * s
    R = a * m - b * s
    # left-heavy (pan -0.25), RMS calibrated across both channels
    pl, pr = pan_lr(-0.25)
    L *= pl
    R *= pr
    y = np.stack([L, R], axis=1)
    y *= db2lin(rms_db) / rms_stereo(y)
    fi = t2i(0.005)
    fo = t2i(0.010)
    y[:fi] *= raise_ramp(fi)[:, None]
    y[-fo:] *= fall_ramp(fo)[:, None]
    return y, i0


def build_tablet_hum(cue_idx, t0, t1, rms_db):
    i0, i1 = t2i(t0), t2i(t1)
    n = i1 - i0
    rng = rng_for(cue_idx)
    t = np.arange(n) / SR
    tones = (1.0 * np.sin(2.0 * np.pi * 120.0 * t)
             + 0.35 * np.sin(2.0 * np.pi * 240.0 * t)
             + 0.12 * np.sin(2.0 * np.pi * 360.0 * t))
    nz = f_bp(rng.standard_normal(n), 1800.0, 2600.0, 4)
    tones_rms = float(np.sqrt(np.mean(tones ** 2)))
    nz_rms = float(np.sqrt(np.mean(nz ** 2)))
    sig = tones + 0.08 * (tones_rms / max(nz_rms, 1e-12)) * nz
    sig *= db2lin(rms_db) / float(np.sqrt(np.mean(sig ** 2)))
    # width .05 -> virtually mono; add a tiny decorrelated side copy of the noise
    side = 0.05 * (tones_rms / max(nz_rms, 1e-12)) * f_bp(rng.standard_normal(n), 1800.0, 2600.0, 4)
    y = np.stack([sig + side, sig - side], axis=1)
    y *= db2lin(rms_db) / rms_stereo(y)
    fi = t2i(0.008)
    fo = t2i(0.010)
    y[:fi] *= raise_ramp(fi)[:, None]
    y[-fo:] *= fall_ramp(fo)[:, None]
    return y, i0


def automation_gain_db(abs_t0, n, segments):
    """segments: list of dicts {t0,t1,db,fade_in,fade_out}; returns gain (linear)
    for n samples starting at abs_t0.  Non-overlapping segments multiply."""
    t = abs_t0 + np.arange(n) / SR
    g = np.ones(n)
    for seg in segments:
        a, b, db = seg["t0"], seg["t1"], seg["db"]
        fi = seg.get("fade_in", 0.010)
        fo = seg.get("fade_out", 0.010)
        A = db2lin(db)
        w = np.zeros(n)
        ramp_in = (t >= a) & (t < a + fi)
        if fi <= 0:
            w[t >= a] = 1.0
        else:
            w[ramp_in] = 0.5 * (1.0 - np.cos(np.pi * (t[ramp_in] - a) / fi))
        hold = (t >= a + fi) & (t < b - fo)
        w[hold] = 1.0
        ramp_out = (t >= b - fo) & (t < b)
        if fo <= 0:
            w[(t >= a + fi) & (t < b)] = 1.0
        else:
            w[ramp_out] = 0.5 * (1.0 + np.cos(np.pi * (t[ramp_out] - (b - fo)) / fo))
        g *= 1.0 + (A - 1.0) * w
    return g


def build_bed_db_envelope(segments, gap_s=0.020, transition_s=0.003):
    """Piecewise dB automation curve for a bed from BED_AUTOMATION entries.

    Each segment is an absolute level (dB re bed base) on [t0, t1], with a
    ramp from 0 dB at t0 over fade_in and back to 0 dB over fade_out at t1.
    Segments that follow each other within gap_s are treated as one contiguous
    ducking gesture: the level holds through the join and changes directly to
    the next segment's level over transition_s (no hiccup back to 0 dB).
    Returns (times, db_values) breakpoints for linear-in-dB interpolation.
    """
    segs = sorted(segments, key=lambda d: d["t0"])
    runs = []
    for s in segs:
        if runs and s["t0"] - runs[-1][-1]["t1"] <= gap_s:
            runs[-1].append(s)
        else:
            runs.append([s])
    pts = []
    for run in runs:
        s0 = run[0]
        fi = s0.get("fade_in", 0.010)
        if fi > 0:
            pts.append((s0["t0"], 0.0))
            pts.append((s0["t0"] + fi, s0["db"]))
        else:
            pts.append((s0["t0"], s0["db"]))
        for k in range(1, len(run)):
            prev, cur = run[k - 1], run[k]
            pts.append((cur["t0"], prev["db"]))
            pts.append((cur["t0"] + transition_s, cur["db"]))
        last = run[-1]
        fo = last.get("fade_out", 0.010)
        if fo > 0:
            pts.append((last["t1"] - fo, last["db"]))
            pts.append((last["t1"], 0.0))
    pts.sort(key=lambda p: p[0])
    return np.array([p[0] for p in pts]), np.array([p[1] for p in pts])


# ==========================================================================
# PROCEDURAL REVERB (small room FIR)
# ==========================================================================
def make_room_fir():
    rng = np.random.default_rng(ROOM_SEED)
    L = t2i(0.32)
    t = np.arange(L) / SR
    env = np.exp(-t / 0.075)
    h = np.stack([rng.standard_normal(L) * env, rng.standard_normal(L) * env], axis=1)
    for d, g in [(0.017, 0.25), (0.023, 0.18), (0.031, 0.14)]:
        i = t2i(d)
        h[i, 0] += g
        h[i, 1] += g
    for ch in range(2):
        h[:, ch] = f_lp(f_hp(h[:, ch], 250.0, 2), 4200.0, 2)
    h[0, :] = 0.0                       # direct removed
    h /= math.sqrt(float(np.sum(h ** 2)))  # sum(h^2) = 1 across both channels
    return h


def reverb_return(dry, send_db, h):
    """Convolve a stereo dry stem with the room FIR at send_db; returns stereo
    array of the same length as dry (tail truncated at the stem end)."""
    src = dry * db2lin(send_db)
    out = np.zeros_like(dry)
    for ch in range(2):
        w = fftconvolve(src[:, ch], h[:, ch], mode="full")
        out[:, ch] = w[:len(dry)]
    return out


# ==========================================================================
# INTERCOM CLICKS
# ==========================================================================
def build_click(kind, peak_db, rng):
    if kind == "on":
        n = t2i(0.045)
        q = np.arange(n) / SR
        nz = f_bp(rng.standard_normal(n), 1100.0, 3600.0, 4) * env_ad(q, 0.00025, 0.005) * 0.6
        f = 980.0 + 500.0 * np.exp(-q / 0.012)
        ph = 2.0 * np.pi * np.cumsum(f) / SR
        sig = nz + np.sin(ph) * np.exp(-q / 0.012) * 0.4
    else:
        n = t2i(0.030)
        q = np.arange(n) / SR
        nz = f_bp(rng.standard_normal(n), 700.0, 2400.0, 4) * env_ad(q, 0.00025, 0.0035) * 0.65
        sig = nz + np.sin(2.0 * np.pi * 620.0 * q) * np.exp(-q / 0.007) * 0.35
    sig = end_fade(sig, 3.0)
    return norm_peak(sig, peak_db)


# ==========================================================================
# SFX SYNTHESIS
# ==========================================================================
def contour(q, pts):
    xs = np.array([p[0] for p in pts], dtype=float)
    ys = np.array([p[1] for p in pts], dtype=float)
    return np.interp(q, xs, ys)


def cat_voice(rng, dur_body, f_pts, nharm, env_a, env_d, formants, tremolo=None):
    m = t2i(dur_body)
    q = np.arange(m) / SR
    f0 = contour(q, f_pts)
    ph = 2.0 * np.pi * np.cumsum(f0) / SR
    sig = np.zeros(m)
    for k in range(1, nharm + 1):
        sig += np.sin(k * ph) / k
    if tremolo is not None:
        rate, depth = tremolo
        sig *= 1.0 - depth * (0.5 + 0.5 * np.sin(2.0 * np.pi * rate * q))
    sig *= env_ad(q, env_a, env_d)
    for fc, gdb, qf in formants:
        sig = f_peq(sig, fc, gdb, qf)
    pk = float(np.max(np.abs(sig)))
    if pk > 0:
        sig /= pk
    return end_fade(sig, 6.0)


def build_sfx(spec, foley_ducked, foley_free):
    """Synthesise one SFX cue and place it on the ducked or free foley bus."""
    name, t, dur, preroll, peak_db, pan, cidx = spec
    rng = rng_for(cidx)
    excluded = any(name.startswith(p) for p in FOLEY_DUCK_EXCLUDE)
    bus = foley_free if excluded else foley_ducked
    info = {"id": name, "t": t, "ducked": not excluded}

    if name == "latch":
        n, q = t2i(dur), None
        q = np.arange(n) / SR
        tick = f_bp(rng.standard_normal(n), 900.0, 4200.0, 4) * env_ad(q, 0.00025, 0.006)
        sig = tick.copy()
        i2 = t2i(0.026)
        sig[i2:] += 0.6 * tick[:n - i2]
        sig += np.sin(2.0 * np.pi * 180.0 * q) * np.exp(-q / 0.018) * 0.4
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "doorbell_tail":
        n = t2i(dur)
        q = np.arange(n) / SR
        sig = (np.sin(2.0 * np.pi * 659.26 * q) + 0.35 * np.sin(2.0 * np.pi * 987.77 * q)
               + 0.12 * np.sin(2.0 * np.pi * 1318.51 * q)) * env_ad(q, 0.002, 0.13)
        sig = f_lp(sig, 5000.0, 2)
        sig = norm_peak(end_fade(sig, 8.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name in ("shoe_pop_L", "shoe_pop_R"):
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        f_lo, f_hi, body_f = (260.0, 920.0, 180.0) if name.endswith("L") else (300.0, 1040.0, 210.0)
        m = i0
        u = (np.arange(m) + 0.5) / m
        f = f_lo * (f_hi / f_lo) ** u
        ph = 2.0 * np.pi * np.cumsum(f) / SR
        amp = np.sin(0.5 * np.pi * u) ** 1.6
        amp *= np.clip((m - np.arange(m)) / (0.0015 * SR), 0.0, 1.0)   # 1.5 ms release into pop
        sig[:m] = np.sin(ph) * amp * 0.55
        nn = n - i0
        qq = np.arange(nn) / SR
        tick = f_bp(rng.standard_normal(nn), 900.0, 5200.0, 4) * env_ad(qq, 0.00025, 0.009)
        body = np.sin(2.0 * np.pi * body_f * qq) * env_ad(qq, 0.0002, 0.035) * 0.7
        sig[i0:] += tick + body
        sig = norm_peak(end_fade(sig, 4.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "salad_plop":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        f = 72.0 + (130.0 - 72.0) * np.exp(-q / 0.030)
        ph = 2.0 * np.pi * np.cumsum(f) / SR
        sig[i0:] = (np.sin(ph) * np.exp(-q / 0.045)
                    + f_lp(rng.standard_normal(nn), 700.0, 2) * env_ad(q, 0.0005, 0.018) * 0.5)
        sig = norm_peak(end_fade(sig, 4.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "spoon_dip":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        tones = (np.sin(2.0 * np.pi * 1180.0 * q) + np.sin(2.0 * np.pi * 2410.0 * q)) * env_ad(q, 0.0004, 0.022) * 0.3
        sig[i0:] = tones + f_lp(rng.standard_normal(nn), 600.0, 2) * env_ad(q, 0.0005, 0.025)
        sig = norm_peak(end_fade(sig, 4.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "sofa_creak":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        f = 220.0 + 45.0 * np.sin(2.0 * np.pi * 7.0 * q)
        ph = 2.0 * np.pi * np.cumsum(f) / SR
        env = env_ad(q, 0.03, 0.12)
        sig[i0:] = np.sin(ph) * env + f_bp(rng.standard_normal(nn), 180.0, 1300.0, 4) * env * 0.18
        sig = norm_peak(end_fade(sig, 6.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "slipper_shuffle":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        for gs in (0.0, 0.18):
            a = i0 + t2i(gs)
            m = n - a
            q = np.arange(m) / SR
            sig[a:] += f_bp(rng.standard_normal(m), 180.0, 1100.0, 4) * env_ad(q, 0.018, 0.060)
        sig = norm_peak(end_fade(sig, 6.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "photo_whoosh":
        n = t2i(dur)
        u = np.arange(n) / (n - 1)
        traj = np.where(u <= 0.5, 700.0 + (1500.0 - 700.0) * (u / 0.5),
                        1500.0 + (650.0 - 1500.0) * ((u - 0.5) / 0.5))
        centres = np.array([600.0, 700.0, 800.0, 950.0, 1100.0, 1250.0, 1400.0, 1500.0, 1600.0])
        z = f_bp(rng.standard_normal(n), 450.0, 1800.0, 2)
        bank = np.stack([f_peak_res(z, c, 2.0) for c in centres], axis=0)
        pos = np.clip(np.interp(traj, centres, np.arange(len(centres))), 0.0, len(centres) - 1.000001)
        k = np.floor(pos).astype(np.int64)
        fr = pos - k
        env = 0.5 * (1.0 - np.cos(2.0 * np.pi * np.arange(n) / (n - 1)))
        sig = (bank[k, np.arange(n)] * (1.0 - fr) + bank[k + 1, np.arange(n)] * fr) * env
        panc = -0.15 + 0.50 * u
        L, R = pan_curve(panc)
        st = np.stack([L * sig, R * sig], axis=1)
        st = norm_peak(st, peak_db)
        place_stereo(bus, st, t - preroll)

    elif name == "shutter":
        n = t2i(dur)
        q = np.arange(n) / SR
        sig = f_bp(rng.standard_normal(n), 650.0, 3200.0, 4) * env_ad(q, 0.00025, 0.007)
        i2 = t2i(0.042)
        q2 = q[:n - i2]
        sig[i2:] += f_bp(rng.standard_normal(n - i2), 1200.0, 5000.0, 4) * env_ad(q2, 0.00025, 0.010)
        sig += np.sin(2.0 * np.pi * 130.0 * q) * env_ad(q, 0.0003, 0.030) * 0.35
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "photo_chime":
        n = t2i(dur)
        q = np.arange(n) / SR
        sig = (np.sin(2.0 * np.pi * 1567.98 * q) + 0.25 * np.sin(2.0 * np.pi * 2349.32 * q)) * env_ad(q, 0.002, 0.10)
        sig = f_lp(sig, 6200.0, 2)
        sig = norm_peak(end_fade(sig, 8.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "photo_stamp":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        sig[i0:] = (f_lp(rng.standard_normal(nn), 900.0, 2) * env_ad(q, 0.00035, 0.012)
                    + np.sin(2.0 * np.pi * 145.0 * q) * env_ad(q, 0.00035, 0.018) * 0.4)
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "pen_click":
        n = t2i(dur)
        q = np.arange(n) / SR
        env = env_ad(q, 0.0002, 0.004)
        i2 = t2i(0.017)
        env[i2:] += 0.9 * env_ad(q[:n - i2], 0.0002, 0.004)   # second impulse slightly softer
        sig = f_bp(rng.standard_normal(n), 1300.0, 4500.0, 4) * env
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "pen_scratch":
        n, i0 = t2i(dur), t2i(preroll)
        nn = n - i0
        q = np.arange(nn) / SR
        env = np.abs(np.sin(2.0 * np.pi * 9.0 * q)) ** 1.5
        sig_body = f_bp(rng.standard_normal(nn), 1100.0, 3400.0, 4) * env
        fi, fo = t2i(0.020), t2i(0.020)
        sig_body[:fi] *= raise_ramp(fi)
        sig_body[-fo:] *= fall_ramp(fo)
        sig = np.zeros(n)
        sig[i0:] = sig_body
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "bank_ping":
        n = t2i(dur)
        i0 = t2i(preroll)
        nn = n - i0
        q = np.arange(nn) / SR
        f1 = 392.0 * 2.0 ** (2.0 / 1200.0 * np.sin(2.0 * np.pi * 5.1 * q))
        f2 = 466.16 * 2.0 ** (2.0 / 1200.0 * np.sin(2.0 * np.pi * 5.3 * q + 1.0))
        sig = np.zeros(n)
        s1 = np.sin(2.0 * np.pi * np.cumsum(f1) / SR) * env_ad(q, 0.002, 0.20)
        d2 = t2i(0.11)
        s2 = np.zeros(nn)
        u = q[d2:] - 0.11
        s2[d2:] = np.sin(2.0 * np.pi * np.cumsum(f2[d2:]) / SR) * env_ad(u, 0.002, 0.19) * 0.8
        sig[i0:] = s1 + s2
        sig = norm_peak(end_fade(sig, 10.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "popper_draw":
        n = t2i(dur)
        q = np.arange(n) / SR
        env = 0.5 * (1.0 - np.cos(2.0 * np.pi * q / dur))
        am = 1.0 + 0.35 * np.sin(2.0 * np.pi * 25.0 * q)
        sig = f_lp(rng.standard_normal(n), 1800.0, 2) * env * am
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "cat_meep":
        body = dur - preroll
        sig_b = cat_voice(rng, body,
                          [(0.0, 540.0), (0.055, 760.0), (body, 610.0)],
                          5, 0.025, 0.10, [(950.0, 12.0, 5.0), (2200.0, 9.0, 5.0)])
        sig = np.zeros(t2i(dur))
        i0 = t2i(preroll)
        sig[i0:i0 + len(sig_b)] = sig_b[:len(sig) - i0]
        sig = norm_peak(end_fade(sig, 5.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name in ("countdown_tick_3", "countdown_tick_2"):
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        ftone = 820.0 if name.endswith("3") else 740.0
        sig[i0:] = (f_bp(rng.standard_normal(nn), 1700.0, 4300.0, 4) * env_ad(q, 0.0002, 0.004)
                    + np.sin(2.0 * np.pi * ftone * q) * env_ad(q, 0.0002, 0.010) * 0.5)
        sig = norm_peak(end_fade(sig, 4.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "stamp_thunk":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        f = 68.0 + (112.0 - 68.0) * np.exp(-q / 0.030)
        ph = 2.0 * np.pi * np.cumsum(f) / SR
        body = np.sin(ph) * np.exp(-q / 0.050)
        nz = f_lp(rng.standard_normal(nn), 1500.0, 2) * env_ad(q, 0.0003, 0.018) * 0.65
        wood = np.sin(2.0 * np.pi * 240.0 * q) * np.exp(-q / 0.030) * 0.25
        sig[i0:] = body + nz + wood
        sig = norm_peak(end_fade(sig, 5.0), peak_db)
        # PLACEMENT local-peak alignment: the 68-112 Hz body reaches its first
        # local waveform peak +7.2 ms after the envelope onset, so the cue is
        # rendered 2.5 ms early (onset 19.8975, local peak 19.9047 = t +-5 ms).
        place_mono(bus, sig, t - preroll - 0.0025, pan)

    elif name == "tangerine_floor":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        sig[i0:] = (f_lp(rng.standard_normal(nn), 900.0, 2) * env_ad(q, 0.0003, 0.013)
                    + np.sin(2.0 * np.pi * 155.0 * q) * env_ad(q, 0.0003, 0.022) * 0.6)
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "tangerine_mound":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        sig[i0:] = (f_lp(rng.standard_normal(nn), 550.0, 2) * env_ad(q, 0.0004, 0.020)
                    + np.sin(2.0 * np.pi * 105.0 * q) * env_ad(q, 0.0003, 0.035) * 0.7)
        sig = norm_peak(end_fade(sig, 3.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "broom_plok":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        e = np.exp(-q / 0.026)
        tones = (np.sin(2.0 * np.pi * 320.0 * q) + 0.4 * np.sin(2.0 * np.pi * 710.0 * q)
                 + 0.2 * np.sin(2.0 * np.pi * 1090.0 * q)) * e
        nz = f_bp(rng.standard_normal(nn), 900.0, 3500.0, 4) * env_ad(q, 0.0003, 0.026) * 0.15
        sig[i0:] = tones + nz
        sig = norm_peak(end_fade(sig, 4.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "receipt":
        # 22 zip clicks with accelerating spacing 14 -> 5 ms ending 1 ms before
        # the slap transient at t; the file therefore starts 200.5 ms before t
        # (preroll extended from 180 ms so the 22 clicks keep 14->5 ms spacing).
        intervals = np.linspace(0.014, 0.005, 21)
        clicks = np.concatenate([[0.0], np.cumsum(intervals)])   # 22 clicks, 0..0.1995 s
        pre_last = 0.001
        pre_eff = float(clicks[-1] + pre_last)                   # 0.2005 s
        tail = 0.060
        ni = t2i(pre_eff)
        nt = t2i(tail)
        n = ni + nt
        q = np.arange(nt) / SR
        sig = np.zeros(n)
        last_idx = t2i(pre_eff - pre_last)
        zipbuf = np.zeros(n)
        g_len = t2i(0.012)
        gq = np.arange(g_len) / SR
        for c in clicks:
            idx = last_idx - t2i(clicks[-1] - c)
            grain = f_bp(rng.standard_normal(g_len), 1200.0, 6500.0, 4) * env_ad(gq, 0.0002, 0.0012)
            grain[-t2i(0.002):] *= fall_ramp(t2i(0.002))
            zipbuf[idx:idx + g_len] += grain * 0.42
        zipbuf *= db2lin(-3.0)                # reduce zip component 3 dB under L14
        slap = (f_bp(rng.standard_normal(nt), 800.0, 4500.0, 4) * env_ad(q, 0.0003, 0.010)
                + np.sin(2.0 * np.pi * 210.0 * q) * env_ad(q, 0.0002, 0.022) * 0.5)
        sig = zipbuf + np.concatenate([np.zeros(ni), slap])
        sig = norm_peak(end_fade(sig, 8.0), peak_db)
        place_mono(bus, sig, t - pre_eff, pan)
        info["preroll_eff"] = pre_eff

    elif name == "door_clack":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        nn = n - i0
        q = np.arange(nn) / SR
        lat = f_bp(rng.standard_normal(nn), 700.0, 4200.0, 4) * env_ad(q, 0.0002, 0.006)
        lat2_at = t2i(0.028)
        lat2 = np.zeros(nn)
        q2 = q[:nn - lat2_at]
        lat2[lat2_at:] = f_bp(rng.standard_normal(nn - lat2_at), 700.0, 4200.0, 4) * env_ad(q2, 0.0002, 0.006) * 0.45
        panel = np.sin(2.0 * np.pi * 95.0 * q) * env_ad(q, 0.0003, 0.030) * 0.75
        sig[i0:] = lat + lat2 + panel
        sig = norm_peak(end_fade(sig, 5.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "cat_mrrp":
        body = dur - preroll
        sig_b = cat_voice(rng, body,
                          [(0.0, 330.0), (0.07, 470.0), (body, 390.0)],
                          6, 0.025, 0.14, [(700.0, 12.0, 4.0), (1500.0, 9.0, 4.0)],
                          tremolo=(23.0, 0.45))
        sig = np.zeros(t2i(dur))
        i0 = t2i(preroll)
        sig[i0:i0 + len(sig_b)] = sig_b[:len(sig) - i0]
        sig = norm_peak(end_fade(sig, 6.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    elif name == "last_rustle":
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        for gs, gl_ms in [(0.0, 8.0), (0.055, 12.0), (0.13, 6.0), (0.19, 14.0), (0.24, 9.0)]:
            m = t2i(gl_ms * 1e-3)
            q = np.arange(m) / SR
            grain = f_bp(rng.standard_normal(m), 1200.0, 4500.0, 4) * env_ad(q, 0.0006, max(gl_ms * 1e-3 / 3.0, 0.0015))
            kf = min(m, max(2, m // 4))
            grain[-kf:] *= fall_ramp(kf)
            a = i0 + t2i(gs)
            sig[a:a + m] += grain[:max(0, min(m, n - a))]
        sig = norm_peak(end_fade(sig, 5.0), peak_db)
        place_mono(bus, sig, t - preroll, pan)

    else:
        raise ValueError("unknown SFX " + name)
    return info


# ==========================================================================
# FOLEY LOOPS
# ==========================================================================
def build_backpack_zipper(foley_ducked):
    rng = rng_for(131)
    start, end = 14.40, 14.62
    n = t2i(end - start)
    teeth = 34
    g_len = t2i(0.012)                    # 12 ms teeth grains
    # 34 teeth inside [14.40, 14.62]: the 33 intervals sum to 220 - 12 ms so
    # that even the last tooth's 12 ms grain ends at 14.62.  Geometric spacing
    # starts at 9.0 ms and ends at ~4.2 ms (linear 9->5 ms would need 231 ms).
    lo_r, hi_r = 0.30, 0.999
    target = (end - start) - g_len / SR
    def total(r):
        return 0.009 * (1.0 - r ** (teeth - 1)) / (1.0 - r)
    for _ in range(80):
        mid = 0.5 * (lo_r + hi_r)
        if total(mid) < target:      # lo_r keeps the too-small total side
            lo_r = mid
        else:
            hi_r = mid
    r = 0.5 * (lo_r + hi_r)
    spac_pos = np.concatenate([[0.0], np.cumsum(0.009 * r ** np.arange(teeth - 1))])
    sig = np.zeros(n)
    gq = np.arange(g_len) / SR
    for tp in spac_pos:
        a = t2i(tp)
        m = min(g_len, n - a)
        grain = f_bp(rng.standard_normal(g_len), 900.0, 5500.0, 4) * env_ad(gq, 0.00025, 0.0025)
        grain[-t2i(0.002):] *= fall_ramp(t2i(0.002))
        sig[a:a + m] += grain[:m]
    sig = norm_peak(end_fade(sig, 4.0), -20.0)
    pan = -0.55 + 0.20 * np.arange(n) / (n - 1)
    place_mono_pancurve(foley_ducked, sig, start, pan)
    return {"id": "backpack_zipper", "start": start, "end": end, "teeth": teeth, "spacing_first_ms": 9.0,
            "spacing_last_ms": float(0.009 * r ** (teeth - 2) * 1e3), "pan": [-0.55, -0.35], "peak_db": -20.0}


def build_ratchets(foley_ducked):
    out = []
    times = [14.95, 15.25, 15.55]
    pans = [-0.22, -0.08, 0.06]
    for k, (t, pan) in enumerate(zip(times, pans)):
        rng = rng_for(132 + k)
        dur, preroll = 0.13, 0.020
        n = t2i(dur)
        i0 = t2i(preroll)
        sig = np.zeros(n)
        for cs in (-0.020, -0.010, 0.0):
            a = i0 + t2i(cs)
            m = n - a
            q = np.arange(m) / SR
            grain = f_bp(rng.standard_normal(m), 650.0, 3000.0, 4) * env_ad(q, 0.00025, 0.006)
            sig[a:] += grain
        # final tube sine185*exp(-t/.026)*.65
        m = n - i0
        q = np.arange(m) / SR
        sig[i0:] += np.sin(2.0 * np.pi * 185.0 * q) * np.exp(-q / 0.026) * 0.65
        sig = norm_peak(end_fade(sig, 4.0), -16.0)
        place_mono(foley_ducked, sig, t - preroll, pan)
        out.append({"id": f"ratchet_{k+1}", "t": t, "preroll": preroll, "pan": pan, "peak_db": -16.0})
    return out


# ==========================================================================
# MEGA-POP
# ==========================================================================
def build_mega_pop():
    rng = rng_for(141)
    n = t2i(MEGA_DUR)
    q = np.arange(n) / SR
    att = 1.0 - np.exp(-q / 0.0015)

    def m2s(mono, pan):
        L, R = pan_lr(pan)
        return np.stack([mono * L, mono * R], axis=1)

    dry = np.zeros((n, 2))
    # membrane: sine phase integral 115 -> 62 Hz over .18 s, decay .105, gain .95
    f = 115.0 + (62.0 - 115.0) * np.clip(q / 0.18, 0.0, 1.0)
    ph = 2.0 * np.pi * np.cumsum(f) / SR
    dry += m2s(np.sin(ph) * np.exp(-q / 0.105) * 0.95, 0.0)
    # cardboard: lp850 white noise, decay .028, gain .62
    dry += m2s(f_lp(rng.standard_normal(n), 850.0, 2) * np.exp(-q / 0.028) * 0.62, 0.0)
    # tube modes
    for f0, tau, g in [(172.0, 0.075, 0.38), (284.0, 0.055, 0.24), (417.0, 0.035, 0.13)]:
        dry += m2s(np.sin(2.0 * np.pi * f0 * q) * np.exp(-q / tau) * g, 0.0)
    # soft paper snap: bp700-2800 white noise, decay .010, gain .16
    dry += m2s(f_bp(rng.standard_normal(n), 700.0, 2800.0, 4) * np.exp(-q / 0.010) * 0.16, 0.0)
    # three rims
    for d, f0, g, pan in [(0.0, 160.0, 0.40, -0.25), (0.011, 190.0, 0.32, 0.0), (0.024, 220.0, 0.27, 0.25)]:
        i = t2i(d)
        m = n - i
        qq = np.arange(m) / SR
        sig = np.zeros(n)
        sig[i:] = (f_lp(rng.standard_normal(m), 1000.0, 2) * np.exp(-qq / 0.018)
                   + np.sin(2.0 * np.pi * f0 * qq) * np.exp(-qq / 0.040) * 0.4)
        dry += m2s(sig * g, pan)
    # global attack on all envelopes
    dry *= att[:, None]
    # room reflections (delayed, lp1800, gains .18/.13/.08/.05, pans -.7/.65/-.35/.45)
    total = dry.copy()
    for d, g, pan in [(0.031, 0.18, -0.7), (0.047, 0.13, 0.65), (0.079, 0.08, -0.35), (0.121, 0.05, 0.45)]:
        i = t2i(d)
        m = n - i
        Lg, Rg = pan_lr(pan)
        wl = f_lp(dry[:m, 0], 1800.0, 2) * g * Lg
        wr = f_lp(dry[:m, 1], 1800.0, 2) * g * Rg
        total[i:, 0] += wl
        total[i:, 1] += wr
    # shape
    total = np.tanh(1.35 * total) / math.tanh(1.35)
    # band limit lp6500 (4th order for a clean cardboard edge)
    total = f_lp(total, 6500.0, 4, axis=0)
    # end fade .12 s
    fo = t2i(0.12)
    total[-fo:] *= fall_ramp(fo)[:, None]
    # normalise max stereo sample to -4 dBFS
    total = norm_peak(total, MEGA_PEAK_DB)
    return total


# ==========================================================================
# CONFETTI SOUND (hiss + 180 grains)
# ==========================================================================
def build_confetti_dry():
    rng = rng_for(151)
    st = float(CONF_HISS["start"]); en = float(CONF_HISS["end"])
    i0 = t2i(st)
    n = t2i(en) - i0
    u = np.arange(n) / SR
    env = (1.0 - np.exp(-u / 0.035)) * (0.80 * np.exp(-u / 0.55) + 0.20 * np.exp(-u / 1.45))
    L = f_bp(pink_noise(n, rng), 1200.0, 7000.0, 4) * env
    R = f_bp(pink_noise(n, rng), 1200.0, 7000.0, 4) * env
    fo = t2i(0.040)
    L[-fo:] *= fall_ramp(fo)
    R[-fo:] *= fall_ramp(fo)
    hiss = np.stack([L, R], axis=1)
    hiss *= db2lin(CONF_HISS["rms"]) / rms_stereo(hiss)
    out = np.zeros((N, 2))
    out[i0:i0 + n] += hiss

    rng = rng_for(152)
    cnt = int(CONF_GRAINS["count"])
    g_start = float(CONF_GRAINS["start"]); g_end = float(CONF_GRAINS["end"])
    gs = float(CONF_GRAINS["span"]); ex = float(CONF_GRAINS["exp"])
    for _ in range(cnt):
        h_t = rng.random()
        h_peak = rng.random()
        h_pan = rng.random()
        h_dec = rng.random()
        t = g_start + gs * h_t ** ex
        tau = 0.003 + (0.012 - 0.003) * h_dec
        pk_db = -34.0 + 10.0 * h_peak
        pan = -0.95 + 1.90 * h_pan
        glen_s = min(6.0 * tau + 0.004, max(g_end - t, 0.004))
        glen = max(t2i(glen_s), 8)
        q = np.arange(glen) / SR
        grain = f_bp(rng.standard_normal(glen), 1400.0, 6500.0, 4) * env_ad(q, 0.001, tau)
        kf = min(glen, t2i(0.003))
        grain[-kf:] *= fall_ramp(kf)
        grain = norm_peak(grain, pk_db)
        place_mono(out, grain, t, pan)
    return out


# ==========================================================================
# CELESTA, STAR BELLS, PAD
# ==========================================================================
def celesta_unit_note(midi, v, n):
    f = 440.0 * 2.0 ** ((midi - 69) / 12.0)
    q = np.arange(n) / SR
    att = 1.0 - np.exp(-q / CELESTA_ATTACK)
    sig = np.zeros(n)
    for i, (ratio, amp, tau) in enumerate(CELESTA_PARTIALS):
        a = amp * (1.0 if i == 0 else (0.65 + 0.55 * v))
        sig += a * np.sin(2.0 * np.pi * f * ratio * q) * att * np.exp(-q / tau)
    return sig


def build_celesta():
    rng = rng_for(161)
    # calibration: peak of a v=.46 note = -20 dBFS
    unit046 = celesta_unit_note(76, 0.46, t2i(CELESTA_MAX_DUR))
    k_note = db2lin(CELESTA_PEAK_AT_V046_DB) / float(np.max(np.abs(unit046)))
    dry = np.zeros((N, 2))
    for (t, midi, v) in CELESTA:
        i0 = t2i(t)
        n_max = t2i(CELESTA_MAX_DUR)
        end_choked = (t + CELESTA_MAX_DUR) > CHOKE_START
        n = min(n_max, t2i(CHOKE_START - t)) if end_choked else n_max
        unit = celesta_unit_note(midi, v, n)
        # hammer: bp2500-6000 noise 10 ms, gain .035
        hn = t2i(0.010)
        hammer = f_bp(rng.standard_normal(hn), 2500.0, 6000.0, 4) * hann_exact(hn) * CELESTA_HAMMER_GAIN
        unit[:hn] += hammer
        sig = unit * k_note * (v ** 1.2)
        if not end_choked:
            fo = min(n, t2i(0.080))
            sig[-fo:] *= fall_ramp(fo)
        pan = float(np.clip((midi - 76) / 60.0, -0.35, 0.35))
        place_mono(dry, sig, t, pan)
    return dry


def build_stars():
    rng = rng_for(171)
    dry = np.zeros((N, 2))
    for (t, midi, gdb, pan) in STAR_BELLS:
        f = 440.0 * 2.0 ** ((midi - 69) / 12.0)
        n = t2i(1.10)
        q = np.arange(n) / SR
        att = 1.0 - np.exp(-q / 0.002)
        sig = np.zeros(n)
        for ratio, amp, tau in [(1.0, 1.0, 0.36), (2.76, 0.20, 0.17), (5.40, 0.07, 0.07)]:
            sig += amp * np.sin(2.0 * np.pi * f * ratio * q) * att * np.exp(-q / tau)
        sig = f_lp(sig, 10000.0, 2)
        fo = t2i(0.060)
        sig[-fo:] *= fall_ramp(fo)
        sig = norm_peak(sig, gdb)
        place_mono(dry, sig, t, pan)
    return dry


def build_celesta_pad():
    """CELESTA_PAD: on [24.60,26.22], notes 67 & 74 (G4+D5), sines plus second
    harmonic .12, attack .25, release .45, lp1800, rms -41.
    The pad is fully released before L16 (26.30): the 0.45 s release starts at
    25.84 and reaches zero at 26.29 (i.e. it overlaps the 26.22 gate end by
    70 ms; see audio_result.md)."""
    t_on, _t_off = PAD_ON
    i0 = t2i(t_on)
    i_end = t2i(26.29)
    n = i_end - i0
    t = t_on + np.arange(n) / SR
    env = np.ones(n)
    na = t2i(0.25)
    env[:na] = 0.5 * (1.0 - np.cos(np.pi * np.arange(na) / na))
    nr = t2i(0.45)
    # release begins at 26.29 - 0.45 = 25.84
    rstart = n - nr
    env[rstart:] = 0.5 * (1.0 + np.cos(np.pi * np.arange(nr) / (nr - 1)))
    sig = np.zeros(n)
    for m in PAD_NOTES:
        f = 440.0 * 2.0 ** ((m - 69) / 12.0)
        sig += np.sin(2.0 * np.pi * f * t) + 0.12 * np.sin(2.0 * np.pi * 2.0 * f * t)
        # slight detune partner for warmth / width
        sig += 0.35 * np.sin(2.0 * np.pi * f * 1.0015 * t + 0.7) + 0.05 * np.sin(2.0 * np.pi * 2.0 * f * 1.0015 * t + 1.1)
    sig *= env
    sig = f_lp(sig, 1800.0, 2)
    sig *= db2lin(PAD_RMS_DB) / float(np.sqrt(np.mean(sig ** 2)))
    # stereo width: tiny phase-delayed right channel (Haas 11 samples)
    sh = 11
    R = np.concatenate([np.zeros(sh), sig[:-sh]])
    st = np.stack([sig, 0.85 * sig + 0.15 * R], axis=1)
    st *= db2lin(PAD_RMS_DB) / rms_stereo(st)
    out = np.zeros((N, 2))
    out[i0:i0 + n] = st
    return out


# ==========================================================================
# DUCKING (side-chain from final voice bus)
# ==========================================================================
def compute_duck_gain_db(voice_bus, params):
    """SIDECHAIN: 20 ms RMS of final voice bus; static depth when above
    threshold with 3 dB soft knee; 15 ms look-ahead; one-pole attack/release."""
    thr = params["threshold"]
    att_s = params["attack"]
    rel_s = params["release"]
    depth = params["depth_db"]
    w = t2i(0.020)
    p = np.mean(voice_bus ** 2, axis=1)             # (L^2+R^2)/2
    cs = np.concatenate([[0.0], np.cumsum(p)])
    # trailing 20 ms RMS
    idx = np.arange(N)
    a = np.maximum(idx - w + 1, 0)
    rms2 = (cs[idx + 1] - cs[a]) / np.maximum(idx + 1 - a, 1)
    rms = np.sqrt(np.maximum(rms2, 1e-20))
    rms_db = 20.0 * np.log10(np.maximum(rms, 1e-12))
    over = rms_db - thr
    # 3 dB soft knee: 0 below thr-1.5 dB, 1 above thr+1.5 dB, cosine S-curve
    s = np.clip((over + 1.5) / 3.0, 0.0, 1.0)
    s = 0.5 - 0.5 * np.cos(np.pi * s)
    # look-ahead: max over [n, n+L]
    L = t2i(DUCK_LOOKAHEAD_S)
    k = L // 2
    la = maximum_filter1d(s, size=2 * k + 1, mode="constant", cval=0.0, origin=-k)
    la = np.maximum(la, s)
    # one-pole attack/release smoothing (vectorised loop-free via two passes is
    # not exact for asymmetric coefficients; use a tight Python loop on a
    # downsampled control signal (every 16 samples) and interpolate)
    ctrl = la[::16].tolist()
    ka = 1.0 - math.exp(-1.0 / (max(att_s, 1e-4) * SR / 16.0))
    kr = 1.0 - math.exp(-1.0 / (max(rel_s, 1e-4) * SR / 16.0))
    out = [0.0] * len(ctrl)
    st = 0.0
    for i, v in enumerate(ctrl):
        if v > st:
            st += ka * (v - st)
        else:
            st += kr * (v - st)
        out[i] = st
    sm = np.interp(idx, np.arange(len(out)) * 16.0, np.array(out))
    return depth * sm                                   # dB (negative)


# ==========================================================================
# LOUDNESS (ITU-R BS.1770-4) / TRUE PEAK / LIMITER / MASTER
# ==========================================================================
def lufs_integrated(x, sr=SR):
    """BS.1770-4 integrated loudness of stereo (N,2) float array."""
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]
    a2 = [1.0, -1.99004745483398, 0.99007225036621]
    y = signal.lfilter(b1, a1, x, axis=0)
    y = signal.lfilter(b2, a2, y, axis=0)
    p = np.sum(y ** 2, axis=1)
    blk = int(round(0.4 * sr))
    hop = int(round(0.1 * sr))
    cs = np.concatenate([[0.0], np.cumsum(p)])
    starts = np.arange(0, len(p) - blk + 1, hop, dtype=np.int64)
    z = (cs[starts + blk] - cs[starts]) / blk
    l = -0.691 + 10.0 * np.log10(z + 1e-20)
    m1 = l > -70.0
    if not np.any(m1):
        return -100.0
    g1 = float(np.mean(z[m1]))
    thr = -0.691 + 10.0 * math.log10(g1 + 1e-20) - 10.0
    m2 = (l > thr) & (l > -70.0)
    g2 = float(np.mean(z[m2]))
    return -0.691 + 10.0 * math.log10(g2 + 1e-20)


def true_peak_db(x, os_factor=4):
    """Inter-sample (true) peak estimate via 4x polyphase oversampling."""
    up = signal.resample_poly(x, os_factor, 1, axis=0)
    return lin2db(float(np.max(np.abs(up))))


def sliding_future_max(h, L):
    """max over [n, n+L] (inclusive) for 1-D array h, zero-padded on the right."""
    if L <= 0:
        return h.copy()
    k = (L + 1) // 2 if L % 2 else L // 2
    out = maximum_filter1d(h, size=2 * k + 1, mode="constant", cval=0.0, origin=-k)
    return np.maximum(out, h)


def exp_release_max(h_att, release_samples):
    """h[n] = max(h_att[n], h[n-1]*exp(-1/release)) in O(N) via log-domain
    prefix maximum (exact max-plus exponential release)."""
    n = len(h_att)
    log_r = -1.0 / max(release_samples, 1.0)
    k = np.arange(n, dtype=np.float64)
    valid = h_att > 1e-9
    m = np.where(valid, np.log(np.maximum(h_att, 1e-12)) - k * log_r, -np.inf)
    M = np.maximum.accumulate(m)
    with np.errstate(invalid="ignore"):
        h_rel = np.where(np.isfinite(M), np.exp(k * log_r + M), 0.0)
    return np.maximum(h_att, h_rel)


def master_limiter(x, ceiling_db=LIMIT_CEILING_DBTP, lookahead_ms=4.0, attack_ms=1.0,
                   release_ms=90.0, oversample=4, max_reduction_db=MAX_REDUCTION_DB):
    """Stereo-linked look-ahead limiter.  The peak detector runs at 4x
    oversampling (true-peak aware); gain is computed per base-rate sample and
    applied to the base-rate signal.  Attack 1 ms, release 90 ms, look-ahead
    4 ms, max reduction 5 dB."""
    x4 = signal.resample_poly(x, oversample, 1, axis=0)
    pk4 = np.max(np.abs(x4), axis=1)
    m = len(pk4) // oversample
    pk_b = pk4[:m * oversample].reshape(m, oversample).max(axis=1)
    n = len(x)
    if len(pk_b) < n:
        pk_b = np.concatenate([pk_b, np.zeros(n - len(pk_b))])
    pk_b = pk_b[:n]
    ceil = db2lin(ceiling_db)
    h_req = np.clip(20.0 * np.log10(np.maximum(pk_b, 1e-12) / ceil), 0.0, max_reduction_db)
    L = t2i(lookahead_ms * 1e-3)
    h_la = sliding_future_max(h_req, L)
    att = int(round(attack_ms * 1e-3 * SR))
    a_lp = 1.0 - math.exp(-1.0 / att)
    h_att = signal.lfilter([a_lp], [1.0, -(1.0 - a_lp)], h_la)
    h_att = np.maximum(h_att, 0.0)
    rel = release_ms * 1e-3 * SR
    h = np.clip(exp_release_max(h_att, rel), 0.0, max_reduction_db)
    gain = 10.0 ** (-h / 20.0)
    return x * gain[:, None], h


def edge_envelope():
    e = np.ones(N)
    i_open0, i_open1 = t2i(ZERO_START_S), t2i(OPEN_END_S)
    i_close0, i_close1 = t2i(CLOSE_START_S), t2i(ZERO_END_S)
    e[:i_open0] = 0.0
    n = i_open1 - i_open0
    e[i_open0:i_open1] = 0.5 * (1.0 - np.cos(np.pi * (np.arange(n) + 0.5) / n))
    e[i_open1:i_close0] = 1.0
    n = i_close1 - i_close0
    e[i_close0:i_close1] = 0.5 * (1.0 + np.cos(np.pi * (np.arange(n) + 0.5) / n))
    e[i_close1:] = 0.0
    # exact zeros at the boundaries
    e[:i_open0] = 0.0
    e[i_close1:] = 0.0
    return e


def write_pcm24_dithered(path, y, seed=NOISE_SEED):
    """Triangular 1 LSB dither (excluding forced-zero edges), PCM24 WAV."""
    LSB = 1.0 / 8388608.0
    rng = np.random.default_rng(seed + 9001)
    i_open0, i_close1 = t2i(ZERO_START_S), t2i(ZERO_END_S)
    q = np.empty_like(y)
    for ch in range(2):
        d = (rng.random(N) - rng.random(N)) * LSB
        d[:i_open0] = 0.0
        d[i_close1:] = 0.0
        xd = y[:, ch] + d
        q[:, ch] = np.round(xd * 8388608.0) / 8388608.0
    # force exact digital silence on the mandatory edges (after dither)
    q[:i_open0, :] = 0.0
    q[i_close1:, :] = 0.0
    sf.write(path, q, SR, subtype="PCM_24", format="WAV")
    return q


# ==========================================================================
# MAIN BUILD
# ==========================================================================
def build(voice_dir, out_path, verbose=True):
    t_start = time.time()
    log = []
    def P(*a):
        s = " ".join(str(x) for x in a)
        log.append(s)
        if verbose:
            print(s, flush=True)

    # ---------------- voices ----------------
    voice_dry = np.zeros((N, 2))
    send_bufs = {k: np.zeros((N, 2)) for k in ("courier", "citizen", "intercom")}
    voice_info = []
    voice_ends = {}
    for row in VOICES:
        lid, spk, txt, vstart, nom_end, fit_s, chain, gdb, pan = row
        path = os.path.join(voice_dir, lid + ".wav")
        if not os.path.isfile(path):
            raise FileNotFoundError(f"missing processed voice file: {path}")
        x, sr = sf.read(path, dtype="float64", always_2d=False)
        if sr != SR:
            raise ValueError(f"{path}: sample rate {sr} != {SR}")
        if x.ndim != 1:
            raise ValueError(f"{path}: expected mono")
        L, R = pan_lr(pan)
        i0 = t2i(vstart)
        i1 = min(N, i0 + len(x))
        voice_dry[i0:i1, 0] += x[:i1 - i0] * L
        voice_dry[i0:i1, 1] += x[:i1 - i0] * R
        sd = VOICE_SEND_DB[chain]
        if sd is not None and chain in send_bufs:
            send_bufs[chain][i0:i1, 0] += x[:i1 - i0] * L
            send_bufs[chain][i0:i1, 1] += x[:i1 - i0] * R
        vend = vstart + len(x) / SR
        voice_ends[lid] = vend
        voice_info.append({"id": lid, "start": vstart, "end": vend, "dur": len(x) / SR,
                           "chain": chain, "pan": pan, "peak_db": lin2db(np.max(np.abs(x))),
                           "rms_db": lin2db(np.sqrt(np.mean(x ** 2)))})
        P(f"voice {lid} {spk:7s} {chain:8s} {vstart:6.2f} -> {vend:6.3f}  dur={len(x)/SR:.3f}s  pan={pan:+.2f}")

    room = make_room_fir()
    P(f"room FIR: len={len(room)/SR:.3f}s  energy={np.sum(room**2):.4f}")

    voice_wet = np.zeros((N, 2))
    for chain, buf in send_bufs.items():
        if np.any(buf):
            voice_wet += reverb_return(buf, VOICE_SEND_DB[chain], room)
    voice_bus = voice_dry + voice_wet

    # ---------------- intercom clicks (foley bus) ----------------
    foley_ducked = np.zeros((N, 2))
    foley_free = np.zeros((N, 2))
    click_info = []
    for k, (ct, kind, pk_db, pan) in enumerate(INTERCOM_CLICKS):
        rng = rng_for(111 + k)
        sig = build_click(kind, pk_db, rng)
        sched = ct
        if kind == "off":
            # CLICK_RULE: off no earlier than voice file end + .02
            # (the voice that this off-click closes = the most recent voice started before ct)
            prev = [v for v in voice_info if v["start"] < ct]
            if prev:
                vlast = prev[-1]
                earliest = vlast["end"] + 0.02
                if sched < earliest - 1e-9:
                    sched = earliest
                    P(f"  click off at {ct:.3f} shifted to {sched:.3f} (voice {vlast['id']} ends {vlast['end']:.3f})")
        place_mono(foley_ducked, sig, sched, pan)
        click_info.append({"t": sched, "type": kind, "peak_db": pk_db, "pan": pan,
                           "dur": len(sig) / SR})
    P(f"intercom clicks: {len(click_info)} placed, off-click shifts: "
      f"{sum(1 for c, s in zip(click_info, INTERCOM_CLICKS) if abs(c['t']-s[0])>1e-9)}")

    # ---------------- SFX ----------------
    for spec in SFX:
        build_sfx(spec, foley_ducked, foley_free)
    # ---------------- foley loops ----------------
    zip_info = build_backpack_zipper(foley_ducked)
    ratchet_info = build_ratchets(foley_ducked)

    # ---------------- foley bus: duck (ducked subset) + free + send ----------------
    foley_duck_db = compute_duck_gain_db(voice_bus, DUCK["foley"])
    foley_ducked_d = foley_ducked * (10.0 ** (foley_duck_db / 20.0))[:, None]
    foley_dry = foley_ducked_d + foley_free
    foley_bus = foley_dry + reverb_return(foley_dry, SENDS_DB["foley"], room)

    # ---------------- mega pop ----------------
    mega_dry = np.zeros((N, 2))
    mega = build_mega_pop()
    place_stereo(mega_dry, mega, MEGA_T - MEGA_PREROLL)
    mega_bus = mega_dry + reverb_return(mega_dry, SENDS_DB["mega"], room)
    mega_peak_pre = lin2db(np.max(np.abs(mega)))

    # ---------------- confetti ----------------
    conf_dry = build_confetti_dry()
    conf_stem = conf_dry + reverb_return(conf_dry, SENDS_DB["confetti"], room)
    conf_duck_db = compute_duck_gain_db(voice_bus, DUCK["confetti"])
    confetti_bus = conf_stem * (10.0 ** (conf_duck_db / 20.0))[:, None]

    # ---------------- celesta (+ pad) ----------------
    cel_dry = build_celesta() + build_celesta_pad()
    cel_stem = cel_dry + reverb_return(cel_dry, SENDS_DB["celesta"], room)
    # L16 automation: celesta_extra_db -6 dB on [26.30, 27.06]
    cel_env_db = automation_gain_db(0.0, N, [{"t0": L16_ON[0], "t1": L16_ON[1], "db": L16_CELESTA_EXTRA_DB,
                                              "fade_in": 0.012, "fade_out": 0.012}])
    cel_stem = cel_stem * cel_env_db[:, None]
    cel_duck_db = compute_duck_gain_db(voice_bus, DUCK["celesta"])
    cel_stem = cel_stem * (10.0 ** (cel_duck_db / 20.0))[:, None]
    # choke 28.747 -> 28.757 raised cosine 1 -> 0, then silence (dry + reverb + pad)
    choke = np.ones(N)
    ic0, ic1 = t2i(CHOKE_START), t2i(CHOKE_END)
    nch = ic1 - ic0
    choke[ic0:ic1] = 0.5 * (1.0 + np.cos(np.pi * np.arange(nch) / nch))
    choke[ic1:] = 0.0
    celesta_bus = cel_stem * choke[:, None]

    # ---------------- stars ----------------
    stars_dry = build_stars()
    stars_stem = stars_dry + reverb_return(stars_dry, SENDS_DB["stars"], room)
    stars_env_db = automation_gain_db(0.0, N, [{"t0": L16_ON[0], "t1": L16_ON[1], "db": L16_STARS_DB,
                                                "fade_in": 0.008, "fade_out": 0.008}])
    stars_bus = stars_stem * stars_env_db[:, None] * choke[:, None]

    # ---------------- beds ----------------
    room_b, room_i0 = build_bed_room()
    draft_b, draft_i0 = build_bed_draft()
    tab1, tab1_i0 = build_tablet_hum(103, BEDS[2][1], BEDS[2][2], BEDS[2][3])
    tab2_raw, tab2_i0 = build_tablet_hum(104, BEDS[3][1], BEDS[3][2], BEDS[3][3])

    # room & draft automation from BED_AUTOMATION
    room_segs, draft_segs = [], []
    for si, seg in enumerate(BED_AUTOMATION):
        a, b = seg["on"]
        fi = seg.get("fade_in", 0.010)
        # The final segment runs to the bed gates (28.72-29.70): hold its level
        # to the buffer end (the master close envelope handles 29.70-29.75).
        fo = seg.get("fade_out", 0.0 if si == len(BED_AUTOMATION) - 1 else 0.010)
        if "room_db" in seg:
            room_segs.append({"t0": a, "t1": b, "db": seg["room_db"], "fade_in": fi, "fade_out": fo})
        if "draft_db" in seg:
            draft_segs.append({"t0": a, "t1": b, "db": seg["draft_db"], "fade_in": fi, "fade_out": fo})
    t_axis = np.arange(N) / SR
    room_pts = build_bed_db_envelope(room_segs)
    draft_pts = build_bed_db_envelope(draft_segs)
    room_env_db = np.interp(t_axis, room_pts[0], room_pts[1])
    draft_env_db = np.interp(t_axis, draft_pts[0], draft_pts[1])
    room_buf = np.zeros((N, 2))
    place_stereo(room_buf, room_b, room_i0 / SR)
    draft_buf = np.zeros((N, 2))
    place_stereo(draft_buf, draft_b, draft_i0 / SR)
    room_buf *= (10.0 ** (room_env_db / 20.0))[:, None]
    draft_buf *= (10.0 ** (draft_env_db / 20.0))[:, None]

    tab1_buf = np.zeros((N, 2))
    place_stereo(tab1_buf, tab1, tab1_i0 / SR)
    tab2_buf = np.zeros((N, 2))
    place_stereo(tab2_buf, tab2_raw, tab2_i0 / SR)
    # tablet_hum_2: reduce 8 dB during L16
    tab2_env = automation_gain_db(0.0, N, [{"t0": L16_ON[0], "t1": L16_ON[1], "db": -8.0,
                                            "fade_in": 0.020, "fade_out": 0.030}])
    tab2_buf *= tab2_env[:, None]

    beds_dry = room_buf + draft_buf + tab1_buf + tab2_buf
    # global L16 beds extra -4 dB on [26.30, 27.06]
    beds_l16 = automation_gain_db(0.0, N, [{"t0": L16_ON[0], "t1": L16_ON[1], "db": L16_BEDS_EXTRA_DB,
                                            "fade_in": 0.015, "fade_out": 0.015}])
    beds_dry *= beds_l16[:, None]
    beds_duck_db = compute_duck_gain_db(voice_bus, DUCK["beds"])
    beds_bus = beds_dry * (10.0 ** (beds_duck_db / 20.0))[:, None]

    # probe the duck curves at a few representative instants (for QA / report)
    _probe_t = [0.40, 0.70, 1.40, 4.30, 5.05, 7.65, 10.90, 16.30, 18.70, 19.65, 20.20,
                21.00, 24.45, 25.60, 26.60, 27.60, 28.80]
    duck_probe_db = {name: {f"{t:.2f}": round(float(curve[t2i(t)]), 2) for t in _probe_t}
                     for name, curve in [("beds", beds_duck_db), ("celesta", cel_duck_db),
                                         ("confetti", conf_duck_db), ("foley", foley_duck_db)]}

    # ---------------- sum buses ----------------
    stems = {"voice": voice_bus, "foley": foley_bus, "mega": mega_bus, "confetti": confetti_bus,
             "celesta": celesta_bus, "stars": stars_bus, "beds": beds_bus}
    mix = np.zeros((N, 2))
    for name, buf in stems.items():
        mix += buf

    # ---------------- master ----------------
    # 1) DC removal hp22 order 2
    x = signal.sosfilt(signal.butter(2, 22.0, btype="highpass", fs=SR, output="sos"), mix, axis=0)
    # 2) static loudness gain + look-ahead limiter, up to 4 correction passes
    env = edge_envelope()
    g = 1.0
    hist = []
    y = None
    for it in range(5):
        y_lim, h = master_limiter(x * g)
        L = lufs_integrated(y_lim * env[:, None])
        tp = true_peak_db(y_lim * env[:, None])
        hist.append({"iter": it, "static_gain_db": lin2db(g), "lufs": L, "true_peak_dbtp": tp,
                     "max_limiter_gr_db": float(h.max())})
        P(f"master pass {it}: gain={lin2db(g):+.3f} dB  LUFS={L:.2f}  TP={tp:.2f} dBTP  maxGR={h.max():.2f} dB")
        y = y_lim
        err = TARGET_LUFS - L
        if abs(err) <= 0.03 or it == 4:
            break
        g *= 10.0 ** (err / 20.0)
    y = y * env[:, None]
    # final loudness / true peak before edge/dither
    lufs_pre = lufs_integrated(y)
    tp_pre = true_peak_db(y)
    pk_pre = lin2db(float(np.max(np.abs(y))))

    # 3) edge envelopes, dither, PCM24 write
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    q = write_pcm24_dithered(out_path, y)

    # ---------------- read back / verification inside script ----------------
    z, zsr = sf.read(out_path, dtype="float64", always_2d=True)
    lufs_final = lufs_integrated(z)
    tp_final = true_peak_db(z)
    clipped = int(np.sum(np.abs(z) >= 1.0))
    zero_start_exact = bool(np.all(z[:t2i(ZERO_START_S)] == 0.0))
    zero_end_exact = bool(np.all(z[t2i(ZERO_END_S):] == 0.0))

    def local_peak_time(sig_mono, t_lo, t_hi):
        a, b = t2i(t_lo), t2i(t_hi)
        seg = np.abs(sig_mono[a:b])
        return (a + int(np.argmax(seg))) / SR

    mono = z.mean(axis=1)
    # Transient time = first attack of the event: the largest sample inside
    # +-5 ms of the cue time (the hollow cardboard pop rings for ~60 ms after
    # its attack and the master limiter holds those later lobes at the ceiling,
    # so a wide-window argmax is not a transient measure).
    pop_t_local = local_peak_time(mono, MEGA_T - 0.005, MEGA_T + 0.005)
    door_t_local = local_peak_time(mono, 28.745, 28.755)
    first_nz = int(np.argmax(np.any(np.abs(z) > 0, axis=1)))
    last_nz = int(len(z) - 1 - np.argmax(np.any(np.abs(z[::-1]) > 0, axis=1)))

    def onset_time(sig, t_lo, t_hi, thr_db=-40.0):
        a, b = t2i(t_lo), t2i(t_hi)
        seg = np.max(np.abs(sig[a:b]), axis=1)
        idx = np.where(seg > db2lin(thr_db))[0]
        return (a + int(idx[0])) / SR if len(idx) else None

    pop_onset = onset_time(z, MEGA_T - 0.02, MEGA_T + 0.04)
    door_onset = onset_time(z, 28.73, 28.79)
    # post-master voice / event peaks (before dither; y is already edge-enveloped)
    post_voice_peaks = {}
    for v in voice_info:
        a = t2i(v["start"]); b = min(len(y), t2i(v["end"]))
        post_voice_peaks[v["id"]] = lin2db(float(np.max(np.abs(y[a:b]))))
    loudest_voice_post = max(post_voice_peaks.values())
    mega_post_peak = lin2db(float(np.max(np.abs(y[t2i(MEGA_T - 0.01):t2i(MEGA_T + 0.10)]))))
    door_post_peak = lin2db(float(np.max(np.abs(y[t2i(28.74):t2i(28.80)]))))
    # stem QA: choke / L16 stars mute
    cel_choke_after = float(np.max(np.abs(celesta_bus[t2i(CHOKE_END):]))) if t2i(CHOKE_END) < N else 0.0
    stars_l16_max = float(np.max(np.abs(stars_bus[t2i(L16_ON[0]):t2i(L16_ON[1])])))

    # quick voice / bus RMS summary
    def peak_db_buf(b):
        return lin2db(float(np.max(np.abs(b))))
    def rms_db_buf(b):
        return lin2db(float(np.sqrt(np.mean(b ** 2))))

    P("--- bus levels (pre-master, linear) ---")
    for name, buf in stems.items():
        P(f"  {name:8s} peak={peak_db_buf(buf):7.2f} dBFS  rms(all)={rms_db_buf(buf):7.2f} dBFS")
    P(f"  voice dry peak={peak_db_buf(voice_dry):.2f} dBFS  mega dry peak={mega_peak_pre:.2f} dBFS "
      f"(mega - loudest voice peak = {mega_peak_pre - peak_db_buf(voice_dry):.2f} dB pre-master)")
    P("--- master result ---")
    P(f"  static gain={hist[-1]['static_gain_db']:+.3f} dB  passes={len(hist)}  max limiter GR={hist[-1]['max_limiter_gr_db']:.2f} dB")
    P(f"  final: samples={len(z)}  LUFS(internal)={lufs_final:.2f}  TP(internal)={tp_final:.2f} dBTP  peak={lin2db(np.max(np.abs(z))):.2f} dBFS  clipped={clipped}")
    P(f"  edges: zero_start_exact={zero_start_exact}  zero_end_exact={zero_end_exact}  first_nonzero={first_nz/SR:.4f}s  last_nonzero={last_nz/SR:.4f}s")
    P(f"  pop attack peak={pop_t_local:.4f}s  door attack peak={door_t_local:.4f}s")
    P(f"wrote {out_path}  ({len(z)} samples = {len(z)/SR:.3f} s, {zsr} Hz, PCM24)  build {time.time()-t_start:.1f}s")

    stats = {
        "output": out_path, "samples": int(len(z)), "sr": int(zsr),
        "lufs_internal": float(lufs_final), "true_peak_dbtp_internal": float(tp_final),
        "sample_peak_dbfs": float(lin2db(float(np.max(np.abs(z))))), "clipped": clipped,
        "zero_start_exact": zero_start_exact, "zero_end_exact": zero_end_exact,
        "first_nonzero_s": first_nz / SR, "last_nonzero_s": last_nz / SR,
        "pop_local_peak_s": pop_t_local, "door_local_peak_s": door_t_local,
        "pop_onset_s": pop_onset, "door_onset_s": door_onset,
        "full_mix_peak_in_voice_windows_dbfs": post_voice_peaks,
        "post_master_loudest_voice_peak_dbfs": loudest_voice_post,
        "post_master_mega_peak_dbfs": mega_post_peak,
        "post_master_door_peak_dbfs": door_post_peak,
        "celesta_choke_after_max": cel_choke_after,
        "stars_l16_max": stars_l16_max,
        "duck_probe_db": duck_probe_db,
        "static_gain_db": hist[-1]["static_gain_db"], "master_passes": len(hist),
        "max_limiter_gr_db": hist[-1]["max_limiter_gr_db"], "master_history": hist,
        "bus_peaks_dbfs": {k: peak_db_buf(b) for k, b in stems.items()},
        "bus_rms_dbfs": {k: rms_db_buf(b) for k, b in stems.items()},
        "voice_dry_peak_dbfs": peak_db_buf(voice_dry),
        "mega_dry_peak_dbfs": mega_peak_pre,
        "voice_info": voice_info, "clicks": click_info,
        "backpack_zipper": zip_info, "ratchets": ratchet_info,
        "deck": {"celesta_notes": len(CELESTA), "star_bells": len(STAR_BELLS),
                 "sfx": len(SFX), "sleep": 0},
    }
    return stats, "\n".join(log)


def main(argv):
    here = os.path.dirname(os.path.abspath(__file__))
    voice_dir = argv[1] if len(argv) > 1 else os.path.join(here, "voice")
    out_path = argv[2] if len(argv) > 2 else os.path.join(here, "overslept_mix.wav")
    stats, _ = build(voice_dir, out_path, verbose=True)
    return stats


if __name__ == "__main__":
    main(sys.argv)
