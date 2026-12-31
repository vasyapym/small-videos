#!/usr/bin/env python3
"""
sound.py (v2) — audio for «Тот же кадр» (22.000 s, 48 kHz, stereo, 24-bit PCM).

Implements the revised design:
    round-2/harvest/97-family-new-year-revision/design/audio.md   (whole file)
    round-2/harvest/97-family-new-year-revision/design/timeline.md (grid / tick frames)
    round-2/harvest/97-family-new-year-revision/divergences.md

Deterministic and re-runnable (same seeds -> bit-identical mix.wav):

    round-2/.venv/bin/python round-2/build-v2/sound.py --out round-2/build-v2/mix.wav
    round-2/.venv/bin/python round-2/build-v2/sound.py round-2/build-v2/mix.wav

Optional flags:
    --preview PATH      also write a 16-bit TPDF-dithered preview (not a deliverable)
    --stems DIR         write pre-master stems + final master float + meta.json
    --no-write          build and report without writing the final WAV
    --spare-melody      use the spare original melody (audio.md 7.3) instead of the
                        known tune (default: known tune «В лесу родилась ёлочка»)
    --ceiling DB        limiter ceiling in dBTP (default -1.8; use -2.2 only if AAC
                        overshoots the true-peak gate)

Only numpy + scipy are required (no soundfile, no torch); the WAV is written by a
dedicated integer RIFF PCM_24 writer.

External FFmpeg mux contract (audio.md §11): 660 picture frames + this mix.wav once,
AAC-LC 256k, 48 kHz stereo, offset 0, +faststart, NO -shortest, NO audio filters,
exactly one audio stream.  If the decoded mp4 true peak exceeds -1.5 dBTP, re-run
this script with --ceiling -2.2 and mux the new mix.wav.

Ear-tuning knobs (audio.md §13, NOT applied here; change + re-master to use):
  ticks like a device   -> first six tick peaks (TICK_EVENTS) 0..-6 dB or mute; keep last three
  sparkler rain/frying  -> FIZZ -0..-6 dB, SNAP rate 7..12/s
  sparkler harsh phone  -> SPARK bus LP 12000..8500 Hz
  tune too childlike    -> BOX 0..-5 dB, STR melody 0..+3 dB
  sleigh too sugary     -> sleigh 0..-8 dB or mute
  strings synthetic     -> STR 0..-5 dB, WARM send -8..-5 dB
  shutter startling     -> both shutter peaks 0..-4 dB (shutter_trim_db in build_foley)
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import struct
import sys
import time
from collections import deque

import numpy as np
from scipy import signal
from scipy.fft import rfft, irfft, rfftfreq

# ---------------------------------------------------------------------------
# 1. Global constants (audio.md §1)
# ---------------------------------------------------------------------------
SR = 48000
N = 1_056_000                 # 22.000 s = 660 frames * 1600 samples
DUR = N / SR
FPS = 30
FRAME_SZN = 1600
HEAD_END = 8640               # 0.180 s -> samples [0, 8640) are strict zeros
TAIL_START = 1_044_000        # 21.750 s -> samples [1,044,000, N) are strict zeros
BASE_SEED = 20270101

# rng streams that are not per-event (documented in REPORT-audio.md)
REVERB_SEED_BASE = BASE_SEED + 7000        # +0 SMALL, +1 WARM
DITHER_SEED = BASE_SEED + 990000
DITHER_SEED_PREVIEW = BASE_SEED + 990001
BOX_TUNE_EVENT_BASE = 5000                 # BOX bus 5: fixed tuning error per pitch

SQRT2 = math.sqrt(2.0)

# bus ids (audio.md §2)
BUS_ROOM, BUS_TICK, BUS_SPARK, BUS_FOLEY = 1, 2, 3, 4
BUS_BOX, BUS_PLUCK, BUS_STR, BUS_BELL = 5, 6, 7, 8

# sends (audio.md §2)
SEND_TICK = -12.0
SEND_SPARK = -16.0
SEND_FOLEY_SHUTTER = -16.0
SEND_FOLEY_PAPER = -20.0
SEND_FOLEY_PIN = -14.0
SEND_BOX = -9.0
SEND_PLUCK = -14.0
SEND_STR = -8.0
SEND_BELL = -8.0

# grid (audio.md §1)
GRID_EIGHTH = 0.300
TUNE_T0 = 4.60                # bar 1 start
BAR = 1.200

# sparkler window (audio.md §5)
IGNITION_T = 2.200
BURN_T0 = 2.215
BURN_T1 = 14.204
FLIGHT1_T0, FLIGHT1_T1, FLIGHT1_FADE = 2.80, 4.60, 0.25
FLIGHT2_T0, FLIGHT2_T1, FLIGHT2_FADE = 17.20, 19.00, 0.35


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def db2lin(db):
    return 10.0 ** (np.asarray(db, dtype=np.float64) / 20.0)


def lin2db(x):
    return 20.0 * np.log10(np.maximum(np.asarray(x, dtype=np.float64), 1e-300))


def cosup(x):
    """0.5 - 0.5*cos(pi*clip(x,0,1))  (audio.md §1)."""
    x = np.clip(x, 0.0, 1.0)
    return 0.5 - 0.5 * np.cos(np.pi * x)


def rng_for(bus_id, event_index):
    """Per-event rng: default_rng(BASE + 1000*bus_id + event_index)."""
    return np.random.default_rng(BASE_SEED + 1000 * bus_id + event_index)


def pan_gains(p):
    """Pan law: L = sqrt2*cos((p+1)*pi/4), R = sqrt2*sin((p+1)*pi/4)."""
    a = (np.asarray(p, dtype=np.float64) + 1.0) * math.pi / 4.0
    return SQRT2 * np.cos(a), SQRT2 * np.sin(a)


_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def name_to_midi(name):
    m = re.match(r"^([A-G])(b|#)?(-?\d+)$", name)
    if not m:
        raise ValueError(f"bad note name {name!r}")
    acc = {"b": -1, "#": 1, None: 0}[m.group(2)]
    return 12 * (int(m.group(3)) + 1) + _PC[m.group(1)] + acc


def note_hz(m):
    return 440.0 * 2.0 ** ((m - 69) / 12.0)


def add_at(bus, s0, seg):
    """Add seg (any channel count) into bus at sample s0, clipped to bus length."""
    if s0 < 0:
        seg = seg[-s0:]
        s0 = 0
    e = min(bus.shape[0], s0 + seg.shape[0])
    if e > s0:
        bus[s0:e] += seg[: e - s0]


def fade_tail(n, m):
    """Ones with the last m samples raised-cosine faded to exactly zero."""
    w = np.ones(n)
    m = min(int(m), n)
    if m > 0:
        u = np.arange(1, m + 1, dtype=np.float64) / m
        w[n - m:] = 0.5 * (1.0 + np.cos(np.pi * u))
    return w


def aut_db(t, times, dbs):
    """Automation linear in dB between breakpoints."""
    return np.interp(t, np.asarray(times, dtype=np.float64), np.asarray(dbs, dtype=np.float64))


# ---------------------------------------------------------------------------
# Filters (audio.md §1: scipy Butterworth SOS, causal sosfilt, order 2)
# ---------------------------------------------------------------------------
def butter_sos(kind, fc, order=2):
    return signal.butter(order, fc, btype=kind, fs=SR, output="sos")


def bp_sos(lo, hi, order=2):
    return signal.butter(order, [lo, hi], btype="bandpass", fs=SR, output="sos")


def filt_sos(sos, x, axis=0):
    return signal.sosfilt(sos, x, axis=axis)


def filt_ba(ba, x, axis=0):
    b, a = ba
    return signal.lfilter(b, a, x, axis=axis)


def rbj_peaking(f0, gain_db, q):
    """RBJ cookbook peaking EQ (constant peak gain)."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * f0 / SR
    alpha = math.sin(w0) / (2.0 * q)
    cw = math.cos(w0)
    b = np.array([1.0 + alpha * A, -2.0 * cw, 1.0 - alpha * A])
    a = np.array([1.0 + alpha / A, -2.0 * cw, 1.0 - alpha / A])
    return b / a[0], a / a[0]


# ---------------------------------------------------------------------------
# BS.1770 loudness meter (audio.md §10) and peak helpers
# ---------------------------------------------------------------------------
BS_SHELF_B = np.array([1.53512485958697, -2.69169618940638, 1.19839281085285])
BS_SHELF_A = np.array([1.0, -1.69065929318241, 0.73248077421585])
BS_HP_B = np.array([1.0, -2.0, 1.0])
BS_HP_A = np.array([1.0, -1.99004745483398, 0.99007225036621])


def k_weight(x):
    y = signal.lfilter(BS_SHELF_B, BS_SHELF_A, np.asarray(x, dtype=np.float64), axis=0)
    y = signal.lfilter(BS_HP_B, BS_HP_A, y, axis=0)
    return y


def integrated_lufs(x):
    """Gated integrated loudness, BS.1770-4 at 48 kHz. x: [n] or [n, ch]."""
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = x[:, None]
    y = k_weight(x)
    n = y.shape[0]
    blk, hop = 19200, 4800                      # 400 ms blocks, 100 ms hop
    nb = 1 + (n - blk) // hop
    if nb <= 0:
        return float("-inf")
    csum = np.concatenate([np.zeros((1, y.shape[1])), np.cumsum(y * y, axis=0)], axis=0)
    starts = np.arange(nb) * hop
    ms = (csum[starts + blk] - csum[starts]) / blk       # [nb, ch]
    z = ms.sum(axis=1)                                   # channel weights = 1 (L,R)
    with np.errstate(divide="ignore"):
        l = -0.691 + 10.0 * np.log10(z)
    keep = z > 0
    keep &= l > -70.0                                    # absolute gate
    if not np.any(keep):
        return float("-inf")
    gated = z[keep].mean()
    thr = -0.691 + 10.0 * np.log10(gated) - 10.0         # relative gate
    keep2 = keep & (l > thr)
    return float(-0.691 + 10.0 * np.log10(z[keep2].mean()))


def true_peak_lin(x):
    up = signal.resample_poly(x, 4, 1, axis=0)
    return float(np.max(np.abs(up)))


def true_peak_dbtp(x):
    return 20.0 * math.log10(max(true_peak_lin(x), 1e-300))


def peak_lin(x):
    return float(np.max(np.abs(x))) if np.size(x) else 0.0


def peak_dbfs(x):
    p = peak_lin(x)
    return 20.0 * math.log10(p) if p > 0 else float("-inf")


def stereo_rms_lin(x, i0=0, i1=None):
    if i1 is None:
        i1 = x.shape[0]
    seg = x[i0:i1]
    p = np.mean(0.5 * (seg[:, 0] ** 2 + seg[:, 1] ** 2)) if len(seg) else 0.0
    return math.sqrt(max(float(p), 0.0))


def stereo_rms_db(x, i0=0, i1=None):
    """Stereo-mean RMS: sqrt(mean over window of (L^2+R^2)/2))."""
    if i1 is None:
        i1 = x.shape[0]
    seg = x[i0:i1]
    p = np.mean(0.5 * (seg[:, 0] ** 2 + seg[:, 1] ** 2)) if len(seg) else 0.0
    return 10.0 * math.log10(max(p, 1e-300))


def t_of(n):
    return np.arange(n, dtype=np.float64) / SR


def modal(t, modes):
    """x(t) = sum a*exp(-t/tau)*sin(2*pi*f*t), 0.3 ms attack."""
    out = np.zeros_like(t)
    for f, tau_ms, a in modes:
        out += a * np.exp(-t / (tau_ms * 1e-3)) * np.sin(2.0 * np.pi * f * t)
    out *= np.minimum(t / 0.0003, 1.0)
    return out


def band_noise(rng, n, lo, hi, tau, a):
    """BP(lo,hi) white noise * exp(-t/tau) * a."""
    tt = t_of(n)
    return filt_sos(bp_sos(lo, hi), rng.standard_normal(n)) * np.exp(-tt / tau) * a


def normalise_peak(x, peak_lin_target):
    p = float(np.max(np.abs(x)))
    if p <= 0.0:
        return x
    return x * (peak_lin_target / p)


# ---------------------------------------------------------------------------
# 3. Indoor room tone (ROOM, bus 1)
# ---------------------------------------------------------------------------
def build_room_shape():
    """ROOM shape with stereo-mean RMS = 1.0 over [0.90, 2.30) s (pre-level)."""
    rng = rng_for(BUS_ROOM, 1)
    M = rng.standard_normal(N)
    A = rng.standard_normal(N)
    B = rng.standard_normal(N)
    L = 0.8 * M + 0.6 * A
    R = 0.8 * M + 0.6 * B
    f = rfftfreq(N, 1.0 / SR)
    shape = np.maximum(f, 40.0) ** -0.5
    out = np.empty((N, 2))
    out[:, 0] = irfft(rfft(L) * shape, n=N)
    out[:, 1] = irfft(rfft(R) * shape, n=N)
    out = filt_sos(butter_sos("highpass", 60.0), out)
    out = filt_sos(butter_sos("lowpass", 2200.0), out)
    out = filt_ba(rbj_peaking(240.0, 2.0, 0.8), out)
    t = t_of(N)
    drift = db2lin(0.8 * np.sin(2.0 * np.pi * 0.11 * t + 0.7))
    fade = cosup((t - 0.180) / 0.720) * (1.0 - cosup((t - 21.150) / 0.600))
    out *= (drift * fade)[:, None]
    seg = out[43200:110400]                       # 0.90-2.30 s
    rms = math.sqrt(np.mean(0.5 * (seg[:, 0] ** 2 + seg[:, 1] ** 2)))
    out /= rms
    out[:HEAD_END] = 0.0
    out[TAIL_START:] = 0.0
    return out


# ---------------------------------------------------------------------------
# 4. Self-timer as a wooden clock (TICK, bus 2)
# ---------------------------------------------------------------------------
TICK_VOICES = {
    "TICK": dict(modes=[(240, 14, .25), (760, 9, .55), (1850, 5, .50), (3120, 3, .35)],
                 noise=(2500.0, 8000.0, 1.2e-3, .50)),
    "TOCK": dict(modes=[(205, 16, .30), (610, 11, .60), (1480, 6, .50), (2460, 3.5, .30)],
                 noise=(2000.0, 7000.0, 1.4e-3, .45)),
}
TICK_ESC_S = 0.022            # escapement repeat, 22 ms later
TICK_ESC_DB = -9.0
TICK_PAN = 0.08
# (time s, frame, voice, peak dBFS) — audio.md §4
TICK_EVENTS = [
    (5.80, 174, "TICK", -25.0),
    (7.00, 210, "TOCK", -25.0),
    (8.20, 246, "TICK", -25.0),
    (9.40, 282, "TOCK", -25.0),
    (10.60, 318, "TICK", -25.0),
    (11.80, 354, "TOCK", -25.0),
    (12.40, 372, "TICK", -20.0),
    (13.00, 390, "TOCK", -19.0),
    (13.60, 408, "TICK", -18.0),
]


def build_tick():
    dry = np.zeros((N, 2))
    info = []
    for i, (ton, frame, voice, peak_db) in enumerate(TICK_EVENTS, start=1):
        v = TICK_VOICES[voice]
        rng = rng_for(BUS_TICK, i)
        max_tau = max(m[1] for m in v["modes"]) * 1e-3
        n = int(round(8.0 * max_tau * SR))
        t = t_of(n)
        x = modal(t, v["modes"]) + band_noise(rng, n, *v["noise"])
        x *= fade_tail(n, int(round(0.005 * SR)))
        # escapement: the same hit repeated 22 ms later at -9 dB
        esc = int(round(TICK_ESC_S * SR))
        full = np.zeros(n + esc)
        full[:n] += x
        full[esc:] += x * float(db2lin(TICK_ESC_DB))
        full = normalise_peak(full, float(db2lin(peak_db)))
        gl, gr = pan_gains(TICK_PAN)
        seg = np.stack([full * gl, full * gr], axis=1)
        s0 = int(round(ton * SR))
        add_at(dry, s0, seg)
        info.append(dict(index=i, onset=ton, frame=frame, voice=voice, start=s0,
                         peak_db=peak_db, length=len(full)))
    # bus LP 7500, send -12 dB
    dry = filt_sos(butter_sos("lowpass", 7500.0), dry)
    send = dry * float(db2lin(SEND_TICK))
    return dry, send, info


# ---------------------------------------------------------------------------
# 5. Sparkler (SPARK, bus 3)
# ---------------------------------------------------------------------------
def spark_bus_eq(st):
    """HP 350; RBJ peak 5200 Hz +2 dB Q 0.8; LP 12000."""
    st = filt_sos(butter_sos("highpass", 350.0), st)
    st = filt_ba(rbj_peaking(5200.0, 2.0, 0.8), st)
    st = filt_sos(butter_sos("lowpass", 12000.0), st)
    return st


def tzk_loop_xy(x):
    """GLSL tzk_loop (shaders.md): x clamped 0..1 -> (hx, hy)."""
    x = min(max(float(x), 0.0), 1.0)
    u = 0.5 * x + 0.5 * x * x * (3.0 - 2.0 * x)
    k = 2.0 * u - 1.0
    rho = 1.0 - 0.4 * k * k * k * k
    th = 2.2090 + 6.28319 * u
    return 560.0 + 440.0 * rho * math.cos(th), 935.0 + 330.0 * rho * math.sin(th)


def tzk_digit_xy(x):
    """GLSL tzk_digit (shaders.md): x clamped 0..1 -> (hx, hy)."""
    q = min(max(float(x), 0.0), 1.0) * 4.0
    i = min(math.floor(q), 3.0)
    s = min(max((q - i) / 0.88, 0.0), 1.0)
    if i == 1.0:
        a = -1.5708 - 6.28319 * s
        p = (0.5 + 0.47 * math.cos(a), 0.5 + 0.5 * math.sin(a))
    elif i == 3.0:
        if s < 0.4:
            p = (0.02 + (1.0 - 0.02) * (s / 0.4), 0.0)
        else:
            k = (s - 0.4) / 0.6
            p = (1.0 + (0.32 - 1.0) * k, 0.0 + (1.0 - 0.0) * k)
    elif s < 0.46667:
        a = 2.9671 + (6.9813 - 2.9671) * (s / 0.46667)
        p = (0.5 + 0.46 * math.cos(a), 0.30 + 0.30 * math.sin(a))
    elif s < 0.73333:
        k = (s - 0.46667) / 0.26666
        p = (0.852 + (0.04 - 0.852) * k, 0.493 + (1.0 - 0.493) * k)
    else:
        k = (s - 0.73333) / 0.26667
        p = (0.04 + (1.0 - 0.04) * k, 1.0 + (1.0 - 1.0) * k)
    return 102.0 + 232.0 * i + 180.0 * p[0] + 27.6 * (0.5 - p[1]), 1290.0 + 230.0 * p[1]


def crackle_grain(rng):
    """audio.md §5 CRACKLE GRAIN: one sine cycle of length d + 0.35*white*exp(-t/tau),
    random sign, amplitude min(u**(-1/2.2), 8)."""
    d = math.exp(rng.uniform(math.log(0.07e-3), math.log(0.35e-3)))
    tau = math.exp(rng.uniform(math.log(0.3e-3), math.log(1.8e-3)))
    u = float(rng.random())
    amp = min(u ** (-1.0 / 2.2), 8.0)
    sign = -1.0 if rng.random() < 0.5 else 1.0
    lg = max(1, int(math.ceil(d * SR)), int(math.ceil(7.0 * tau * SR)))
    tt = np.arange(lg, dtype=np.float64) / SR
    x = np.where(tt < d, np.sin(2.0 * np.pi * tt / d), 0.0)
    x = x + 0.35 * rng.standard_normal(lg) * np.exp(-tt / tau)
    return sign * amp * x


def fizz_filter(train):
    """BP(1800,9500) + 0.35*BP(500,1500)."""
    return (filt_sos(bp_sos(1800.0, 9500.0), train)
            + 0.35 * filt_sos(bp_sos(500.0, 1500.0), train))


def build_fizz(rng, t0, t1, n_arr):
    """FIZZ burn layer: Poisson single-sample impulses 2200/s, random sign,
    lognormal sigma 8 dB; L/R independent mixed to correlation 0.5.
    Returns stereo array covering [t0, t0 + n_arr/SR)."""
    s0 = int(round(t0 * SR))

    def train():
        arr = np.zeros(n_arr)
        tc = t0
        while True:
            tc += float(rng.exponential(1.0 / 2200.0))
            if tc >= t1:
                break
            i = int(round(tc * SR)) - s0
            if 0 <= i < n_arr:
                sgn = -1.0 if rng.random() < 0.5 else 1.0
                amp = 10.0 ** (rng.normal(0.0, 8.0) / 20.0)
                arr[i] += sgn * amp
        return arr

    C, A, B = train(), train(), train()
    Cf, Af, Bf = fizz_filter(C), fizz_filter(A), fizz_filter(B)
    st = np.empty((n_arr, 2))
    st[:, 0] = math.sqrt(0.5) * (Cf + Af)
    st[:, 1] = math.sqrt(0.5) * (Cf + Bf)
    return st


def build_spark():
    dry = np.zeros((N, 2))
    info = {}

    # ================= burn layers 2.215 .. 14.204 =================
    S0 = int(round(BURN_T0 * SR))          # 106320
    E0 = int(round(BURN_T1 * SR))          # 681792
    BN = E0 - S0                           # 575472
    cal0 = int(round(2.90 * SR)) - S0
    cal1 = int(round(4.40 * SR)) - S0
    t_loc = (S0 + np.arange(BN, dtype=np.float64)) / SR

    # --- FIZZ ---
    rng_f = rng_for(BUS_SPARK, 1)
    fizz = build_fizz(rng_f, BURN_T0, BURN_T1, BN)
    w = filt_sos(butter_sos("lowpass", 9.0), rng_f.standard_normal(BN))
    w *= 2.2 / float(np.std(w))            # w = LP 9 Hz noise, std 2.2 dB
    fizz *= db2lin(w)[:, None]
    fizz = spark_bus_eq(fizz)
    fizz *= float(db2lin(-38.0)) / stereo_rms_lin(fizz, cal0, cal1)

    # --- CRACKLE ---
    rng_c = rng_for(BUS_SPARK, 2)
    nn = filt_sos(butter_sos("lowpass", 6.0), rng_c.standard_normal(BN))
    nn /= math.sqrt(float(np.mean(nn * nn)))     # unit RMS
    n_crack = 0

    def crack_rate(tq):
        k = int(round(tq * SR)) - S0
        k = min(max(k, 0), BN - 1)
        r = 110.0 * min(max(1.0 + 0.9 * float(nn[k]), 0.15), 3.0)
        if tq < 2.80:                             # rate doubled during the overshoot
            r *= 2.0
        return r

    crack = np.zeros((BN, 2))
    tcur = BURN_T0
    while True:
        tcur += float(rng_c.exponential(1.0 / crack_rate(tcur)))
        if tcur >= 14.196:
            break
        g = crackle_grain(rng_c)
        p = float(rng_c.uniform(-0.3, 0.3))
        gl, gr = pan_gains(p)
        i = int(round(tcur * SR)) - S0
        e = min(BN, i + len(g))
        if e > i:
            crack[i:e, 0] += g[: e - i] * gl
            crack[i:e, 1] += g[: e - i] * gr
        n_crack += 1
    crack = spark_bus_eq(crack)
    crack *= float(db2lin(-34.0)) / stereo_rms_lin(crack, cal0, cal1)

    # --- SNAP ---
    rng_s = rng_for(BUS_SPARK, 3)
    snap = np.zeros((BN, 2))
    n_snap = 0
    n_children = 0
    tcur = BURN_T0
    while True:
        tcur += float(rng_s.exponential(1.0 / 7.0))
        if tcur >= 14.196:
            break
        # main grain: sine cycle d 0.25..0.60 ms + tail BP(900,5000) tau 2..5 ms
        d = float(rng_s.uniform(0.25e-3, 0.60e-3))
        tau = float(rng_s.uniform(2e-3, 5e-3))
        sign = -1.0 if rng_s.random() < 0.5 else 1.0
        lg = max(int(math.ceil(d * SR)), int(math.ceil(7.0 * tau * SR)))
        tt = np.arange(lg, dtype=np.float64) / SR
        tail = filt_sos(bp_sos(900.0, 5000.0), rng_s.standard_normal(lg)) * np.exp(-tt / tau) * 0.35
        x = np.where(tt < d, np.sin(2.0 * np.pi * tt / d), 0.0) + tail
        x *= sign
        main_db = -17.0 + 3.0 * float(rng_s.standard_normal())     # main peak -17 dBFS, sd 3 dB
        main_peak = float(db2lin(main_db))
        x = normalise_peak(x, main_peak)
        i = int(round(tcur * SR)) - S0
        e = min(BN, i + lg)
        if e > i:
            p = float(rng_s.uniform(-0.3, 0.3))
            gl, gr = pan_gains(p)
            snap[i:e, 0] += x[: e - i] * gl
            snap[i:e, 1] += x[: e - i] * gr
        n_snap += 1
        # 4-9 crackle grains within 12-45 ms, each -3 dB
        nch = int(rng_s.integers(4, 10))
        for _ in range(nch):
            tc = tcur + float(rng_s.uniform(0.012, 0.045))
            gc = normalise_peak(crackle_grain(rng_s), main_peak * float(db2lin(-3.0)))
            ic = int(round(tc * SR)) - S0
            ec = min(BN, ic + len(gc))
            if ec > ic and ic >= 0:
                pc = float(rng_s.uniform(-0.3, 0.3))
                glc, grc = pan_gains(pc)
                snap[ic:ec, 0] += gc[: ec - ic] * glc
                snap[ic:ec, 1] += gc[: ec - ic] * grc
            n_children += 1
    snap = spark_bus_eq(snap)

    # --- burn sum: soft cap c*tanh(x/c), c = 0.20; startup/shape/automation/cut ---
    burn = fizz + crack + snap
    cap = 0.20
    burn = cap * np.tanh(burn / cap)

    # 2.215 start, full level in 60 ms (2.275), +7 dB overshoot at 2.30, back to 0 by 2.80
    fade_in = np.where(t_loc < 2.275, cosup((t_loc - 2.215) / 0.060), 1.0)
    over_db = np.where(
        t_loc < 2.30,
        7.0 * np.clip((t_loc - 2.275) / 0.025, 0.0, 1.0),
        np.where(t_loc < 2.80, 7.0 * (1.0 - (t_loc - 2.30) / 0.50), 0.0),
    )
    burn_db = aut_db(t_loc,
                     [2.80, 4.60, 5.40, 8.80, 9.20, 11.40, 12.40, 14.196],
                     [0.0, 0.0, -9.0, -9.0, -7.0, -7.0, -11.0, -11.0])
    # raised-cosine cut 14.196-14.204 (on the absolute sample grid)
    i_cut0 = int(round(14.196 * SR)) - S0
    i_cut1 = int(round(14.204 * SR)) - S0
    gcut = np.ones(BN)
    lc = i_cut1 - i_cut0
    gcut[i_cut0:i_cut1] = 0.5 * (1.0 + np.cos(np.pi * np.arange(lc, dtype=np.float64) / lc))
    gcut[i_cut1:] = 0.0
    burn *= (fade_in * db2lin(over_db + burn_db) * gcut)[:, None]
    dry[S0:E0] += burn

    # ================= ignition =================
    # 2.200 strike = noise BP(1200,6000), tau 9 ms, peak -21
    rng_i = rng_for(BUS_SPARK, 4)
    n_st = int(round(8.0 * 0.009 * SR))
    ts = t_of(n_st)
    strike = filt_sos(bp_sos(1200.0, 6000.0), rng_i.standard_normal(n_st)) * np.exp(-ts / 0.009)
    strike *= fade_tail(n_st, int(round(0.002 * SR)))
    strike = normalise_peak(strike, float(db2lin(-21.0)))
    add_at(dry, int(round(2.200 * SR)), np.stack([strike, strike], axis=1))

    # 2.205 breath = noise BP(110,420), attack 25 ms, tau 0.16 s, peak -20
    rng_b = rng_for(BUS_SPARK, 5)
    n_br = int(round(1.40 * SR))
    tb = t_of(n_br)
    breath = filt_sos(bp_sos(110.0, 420.0), rng_b.standard_normal(n_br))
    breath *= cosup(tb / 0.025) * np.exp(-tb / 0.16) * fade_tail(n_br, int(round(0.020 * SR)))
    breath = normalise_peak(breath, float(db2lin(-20.0)))
    add_at(dry, int(round(2.205 * SR)), np.stack([breath, breath], axis=1))

    # ================= flights =================
    def flight_crackle(rng, t0, t_sustain_end, fade_out, pan_fn, target_rms_db,
                       meas_t0, meas_t1):
        f0 = int(round(t0 * SR))
        f1 = int(round((t_sustain_end + fade_out) * SR))
        n = f1 - f0
        arr = np.zeros((n, 2))
        tc = t0
        n_gr = 0
        while True:
            tc += float(rng.exponential(1.0 / 160.0))
            if tc >= t_sustain_end:
                break
            g = crackle_grain(rng)
            gl, gr = pan_gains(pan_fn(tc))
            i = int(round(tc * SR)) - f0
            e = min(n, i + len(g))
            if e > i:
                arr[i:e, 0] += g[: e - i] * gl
                arr[i:e, 1] += g[: e - i] * gr
            n_gr += 1
        arr = filt_sos(butter_sos("highpass", 2500.0), arr)
        arr = spark_bus_eq(arr)
        a = int(round(meas_t0 * SR)) - f0
        b = int(round(meas_t1 * SR)) - f0
        arr *= float(db2lin(target_rms_db)) / stereo_rms_lin(arr, a, b)
        arr = 0.20 * np.tanh(arr / 0.20)          # bus soft cap c = 0.20
        tt = (f0 + np.arange(n, dtype=np.float64)) / SR
        env = cosup((tt - t0) / 0.12) * np.where(
            tt > t_sustain_end, 1.0 - cosup((tt - t_sustain_end) / fade_out), 1.0)
        arr *= env[:, None]
        return arr, n_gr, f0, f1

    def pan1(tq):
        hx, _ = tzk_loop_xy((tq - FLIGHT1_T0) / 1.8)
        return 0.7 * (hx - 540.0) / 460.0

    def pan2(tq):
        hx, _ = tzk_digit_xy((tq - FLIGHT2_T0) / 1.8)
        return 0.6 * (hx - 540.0) / 460.0

    # Flight 1, 2.80-4.60: second independent CRACKLE 160/s, HP 2500, -2 dB vs CRACKLE
    rng_fc1 = rng_for(BUS_SPARK, 6)
    arr1, n_fl1, f10, f11 = flight_crackle(
        rng_fc1, FLIGHT1_T0, FLIGHT1_T1, FLIGHT1_FADE, pan1, -34.0 - 2.0, 2.90, 4.40)
    dry[f10:f11] += arr1

    # Flight 2, 17.20-19.00: same with a new seed, plus FIZZ at -8 dB; both 3 dB below Flight 1
    rng_fc2 = rng_for(BUS_SPARK, 7)
    arr2, n_fl2, f20, f21 = flight_crackle(
        rng_fc2, FLIGHT2_T0, FLIGHT2_T1, FLIGHT2_FADE, pan2, -34.0 - 2.0 - 3.0, 17.32, 19.00)
    rng_ff2 = rng_for(BUS_SPARK, 8)
    n2 = f21 - f20
    fizz2 = build_fizz(rng_ff2, FLIGHT2_T0, FLIGHT2_T1, n2)
    w2 = filt_sos(butter_sos("lowpass", 9.0), rng_ff2.standard_normal(n2))
    w2 *= 2.2 / float(np.std(w2))
    fizz2 *= db2lin(w2)[:, None]
    fizz2 = spark_bus_eq(fizz2)
    t2 = (f20 + np.arange(n2, dtype=np.float64)) / SR
    p2 = np.array([pan2(v) for v in t2])
    gl2, gr2 = pan_gains(p2)
    fizz2[:, 0] *= gl2
    fizz2[:, 1] *= gr2
    a2 = int(round(17.32 * SR)) - f20
    b2 = int(round(19.00 * SR)) - f20
    fizz2 *= float(db2lin(-34.0 - 2.0 - 3.0 - 8.0)) / stereo_rms_lin(fizz2, a2, b2)
    fizz2 = 0.20 * np.tanh(fizz2 / 0.20)          # bus soft cap c = 0.20
    env2 = cosup((t2 - FLIGHT2_T0) / 0.12) * np.where(
        t2 > FLIGHT2_T1, 1.0 - cosup((t2 - FLIGHT2_T1) / FLIGHT2_FADE), 1.0)
    fizz2 *= env2[:, None]
    dry[f20:f21] += arr2 + fizz2

    # exact zeros required by audio.md §12 (SPARK dry stem)
    i_zero_head = int(round(2.200 * SR))
    i_zero_a0, i_zero_a1 = int(round(14.204 * SR)), int(round(17.200 * SR))
    i_zero_tail = int(round(19.350 * SR))
    dry[:i_zero_head] = 0.0
    dry[i_zero_a0:i_zero_a1] = 0.0
    dry[i_zero_tail:] = 0.0
    assert not np.any(dry[:i_zero_head])
    assert not np.any(dry[i_zero_a0:i_zero_a1])
    assert not np.any(dry[i_zero_tail:])

    send = dry * float(db2lin(SEND_SPARK))
    info = dict(
        n_crackle_grains=n_crack, n_snap=n_snap, n_snap_children=n_children,
        n_flight1_grains=n_fl1, n_flight2_grains=n_fl2,
        burn_window_rms_db=stereo_rms_db(burn, cal0, cal1),
        spark_peak_dbfs=peak_dbfs(dry),
    )
    return dry, send, info


# ---------------------------------------------------------------------------
# 6. Mechanical and paper foley (FOLEY, bus 4)
# ---------------------------------------------------------------------------
def build_foley(shutter_trim_db=0.0):
    dry = np.zeros((N, 2))
    send = np.zeros((N, 2))
    info = {}

    def place(name, ton, mono, peak_db, pan, send_db):
        mono = normalise_peak(mono, float(db2lin(peak_db)))
        gl, gr = pan_gains(pan)
        seg = np.stack([mono * gl, mono * gr], axis=1)
        s0 = int(round(ton * SR))
        add_at(dry, s0, seg)
        add_at(send, s0, seg * float(db2lin(send_db)))
        info[name] = dict(onset=ton, start=s0, peak_db=peak_db, pan=pan,
                          send_db=send_db, length=len(mono))

    # Shutter "ka" 14.200
    rng = rng_for(BUS_FOLEY, 1)
    modes = [(165, 22, .55), (410, 14, .45), (1180, 9, .40), (2350, 6, .35), (4100, 3.5, .22)]
    n = int(round(8 * 0.022 * SR))
    t = t_of(n)
    x = modal(t, modes) + band_noise(rng, n, 1500.0, 9000.0, 2.5e-3, .60)
    x *= fade_tail(n, int(round(0.005 * SR)))
    place("shutter_ka", 14.200, x, -12.0 + shutter_trim_db, -0.04, SEND_FOLEY_SHUTTER)

    # Curtain 14.222
    rng = rng_for(BUS_FOLEY, 2)
    n = int(round(0.040 * SR))
    x = filt_sos(bp_sos(2500.0, 7000.0), rng.standard_normal(n)) * np.hanning(n)
    place("curtain", 14.222, x, -28.0, 0.0, SEND_FOLEY_SHUTTER)

    # Shutter "chk" 14.286
    rng = rng_for(BUS_FOLEY, 3)
    modes = [(210, 18, .45), (620, 12, .45), (1650, 8, .42), (3150, 5, .34), (5200, 3, .20)]
    n = int(round(8 * 0.018 * SR))
    t = t_of(n)
    x = modal(t, modes) + band_noise(rng, n, 2000.0, 7500.0, 9e-3, .65)
    x *= fade_tail(n, int(round(0.005 * SR)))
    place("shutter_chk", 14.286, x, -9.5 + shutter_trim_db, +0.04, SEND_FOLEY_SHUTTER)

    # Flash puff 14.215
    rng = rng_for(BUS_FOLEY, 4)
    n = int(round(8 * 0.070 * SR))
    t = t_of(n)
    x = modal(t, [(92, 60, .40)])
    nz = filt_sos(butter_sos("lowpass", 900.0), rng.standard_normal(n))
    nz *= cosup(t / 0.004) * np.exp(-t / 0.070) * 1.0
    x = (x + nz) * fade_tail(n, int(round(0.005 * SR)))
    place("flash_puff", 14.215, x, -20.0, 0.0, SEND_FOLEY_SHUTTER)

    # Paper 15.350-15.750
    rng = rng_for(BUS_FOLEY, 5)
    n = int(round(0.400 * SR))
    t = t_of(n)
    ps = filt_sos(bp_sos(1500.0, 6000.0), rng.standard_normal(n))
    env = np.where(t < 0.240,
                   cosup(t / 0.120),
                   1.0 - cosup((t - 0.240) / 0.160))
    ps *= env
    fib = filt_sos(butter_sos("lowpass", 45.0), rng.standard_normal(n))
    fib /= math.sqrt(float(np.mean(fib * fib)))
    ps *= np.clip(0.75 + 0.25 * fib, 0.3, 1.2)
    ps = normalise_peak(ps, float(db2lin(-27.0)))
    pan_t = 0.0 + (0.2 - 0.0) * (t / 0.400)
    gl, gr = pan_gains(pan_t)
    seg = np.stack([ps * gl, ps * gr], axis=1)
    s0 = int(round(15.350 * SR))
    add_at(dry, s0, seg)
    add_at(send, s0, seg * float(db2lin(SEND_FOLEY_PAPER)))
    info["paper"] = dict(onset=15.350, start=s0, peak_db=-27.0, pan=(0.0, 0.2),
                         send_db=SEND_FOLEY_PAPER, length=n)

    # Pin "tock" 16.300
    rng = rng_for(BUS_FOLEY, 6)
    modes = [(320, 16, .30), (980, 11, 1.0), (1730, 7, .60), (2890, 4, .35)]
    n = int(round(8 * 0.016 * SR))
    t = t_of(n)
    x = modal(t, modes) + band_noise(rng, n, 1500.0, 7000.0, 1e-3, .35)
    x *= fade_tail(n, int(round(0.005 * SR)))
    place("pin_tock", 16.300, x, -14.0, +0.2, SEND_FOLEY_PIN)

    # Pin "click" 16.328
    rng = rng_for(BUS_FOLEY, 7)
    modes = [(2350, 3, .8), (3700, 2, .6), (5400, 1.2, .35)]
    n = int(round(8 * 0.003 * SR))
    t = t_of(n)
    x = modal(t, modes) * fade_tail(n, int(round(0.003 * SR)))
    place("pin_click", 16.328, x, -19.0, +0.2, SEND_FOLEY_PIN)

    return dry, send, info


# ---------------------------------------------------------------------------
# 7. Score: «В лесу родилась ёлочка», F major
# ---------------------------------------------------------------------------
REF_PEAK_DB = {
    "box": -20.0, "pluck": -22.0, "bass": -19.0,
    "str_melody": -25.0, "str_chord": -32.0,
    "glock": -25.0, "sleigh": -34.0, "bell": -22.0,
}


def vel_gain(v):
    """Velocity gain 26*(v-0.5) dB."""
    return float(db2lin(26.0 * (v - 0.5)))


def is_bar_start(t):
    k = (t - TUNE_T0) / BAR
    kr = round(k)
    return abs(k - kr) < 1e-6 and 0 <= kr <= 12


def mel_vel(t, explicit=None):
    if explicit is not None:
        return explicit
    return 0.56 if is_bar_start(t) else 0.50


# ---- melody tables (audio.md §7.2, default known tune) ----
PHOTO_TIMES = [0.40, 0.70, 1.00, 1.30, 1.60, 1.90]
PHOTO_MAIN = ["C5", "A5", "A5", "G5", "A5", "F5"]
PHOTO_SPARE = ["C5", "F5", "A5", "G5", "E5", "F5"]

FLIGHT_TIMES = [2.80, 2.95, 3.10, 3.25, 3.40, 3.55, 3.70, 3.85, 4.00, 4.15]
FLIGHT_NOTES = ["C5", "E5", "G5", "Bb5", "C6", "E6", "D6", "Bb5", "G5", "E5"]
# velocity .34 to .46 to .38 (linear up over the first five notes, linear down over the rest)
FLIGHT_VEL = [.34, .37, .40, .43, .46, .444, .428, .412, .396, .38]

PICKUP_TIMES = [4.30, 4.60, 4.90, 5.20, 5.50, 5.80, 6.10, 6.40, 6.70, 7.00, 7.30, 7.60, 7.90]
PICKUP_MAIN = ["C5", "A5", "A5", "G5", "A5", "F5", "C5", "C5", "C5", "A5", "A5", "Bb5", "G5"]
PICKUP_SPARE = ["C5", "F5", "A5", "G5", "E5", "F5", "D5", "C5", "C5", "D5", "F5", "Bb5", "G5"]

BARS47_TIMES = [8.20, 9.10, 9.40, 9.70, 10.00, 10.30, 10.60, 10.90, 11.20, 11.50, 11.80, 12.10, 12.40, 12.70]
BARS47_MAIN = ["C6", "C5", "D5", "D5", "Bb5", "Bb5", "A5", "G5", "F5", "C5", "A5", "A5", "G5", "A5"]
BARS47_SPARE = ["A5", "C5", "D5", "F5", "Bb5", "G5", "A5", "F5", "D5", "C5", "D5", "F5", "G5", "A5"]
BARS47_VEL = {8.20: 0.62}          # (8.20 is also a downbeat; explicit .62)
BARS47_DUR = {8.20: 0.9}           # 8.20 C6 held 0.9 s

ENDING_TIMES = [15.10, 15.40, 15.70, 16.00, 16.30, 16.60, 16.90, 17.20, 17.50,
                17.80, 18.10, 18.40, 18.70, 19.00]
ENDING_MAIN = ["C5", "D5", "D5", "Bb5", "Bb5", "A5", "G5", "F5", "C5", "A5", "A5", "G5", "A5", "F5"]
# spare ending: F5 (arrival), C5, then bars 5-7 again, F5
ENDING_SPARE = ["C5", "D5", "F5", "Bb5", "G5", "A5", "F5", "D5", "C5", "D5", "F5", "G5", "A5", "F5"]

WIND_TIMES = [19.60, 19.95, 20.35]
WIND_NOTES = ["C6", "A5", "F5"]
WIND_VEL = [.38, .32, .28]

# ---- harmony (audio.md §7.4): bar -> [(h_offset_s, [bass notes], [upper notes])] ----
HARMONY = {
    1: [(0.0, ["F2"], ["A3", "C4", "F4"]), (0.6, ["C3"], ["A3", "C4", "E4"])],
    2: [(0.0, ["D2"], ["A3", "C4", "F4"]), (0.6, ["A2"], ["A3", "C4", "F4"])],
    3: [(0.0, ["G2"], ["Bb3", "D4", "F4"]), (0.6, ["C2"], ["Bb3", "C4", "E4"])],
    4: [(0.0, ["F2"], ["A3", "C4", "G4"]), (0.6, ["A2"], ["A3", "C4", "Eb4"])],
    5: [(0.0, ["Bb1"], ["Bb3", "D4", "F4"]), (0.6, ["Bb1"], ["Bb3", "Db4", "G4"])],
    6: [(0.0, ["A2"], ["A3", "C4", "F4"]), (0.6, ["D2"], ["A3", "C4", "F4"])],
    7: [(0.0, ["G2"], ["Bb3", "D4", "F4"]), (0.6, ["C2"], ["Bb3", "D4", "G4"])],
    8: [(0.0, ["C2"], ["Bb3", "D4", "F4"]), (0.6, ["C2"], ["Bb3", "C4", "E4"])],
    9: [(0.6, ["F2"], ["A3", "C4", "G4"])],               # silence to 14.80
    10: [(0.0, ["Bb1"], ["Bb3", "D4", "F4"]), (0.6, ["Bb1"], ["Bb3", "Db4", "G4"])],
    11: [(0.0, ["A2"], ["A3", "C4", "F4"]), (0.6, ["D2"], ["A3", "C4", "F4"])],
    12: [(0.0, ["G2"], ["Bb3", "D4", "F4"]), (0.6, ["C2"], ["Bb3", "C4", "E4"])],
    13: [(0.0, ["F1", "F2"], ["A3", "C4", "G4", "C5"])],  # held to the end
}
BAR13_ROLL = ["F3", "A3", "C4", "G4", "C5"]
STR_CHORD_VEL = {1: .30, 2: .30, 3: .30, 4: .40, 5: .40, 6: .40, 7: .40,
                 9: .46, 10: .46, 11: .46, 12: .46, 13: .42}
INTRO_STR = [(2.20, ["C3", "G3", "Bb3", "F4"], 1.20, .25),
             (3.40, ["C3", "Bb3", "C4", "E4"], 1.15, .55)]


def build_score(spare=False):
    """Synthesise the four music buses (BOX 5, PLUCK 6, STR 7, BELL 8) dry."""
    box = np.zeros((N, 2))
    pluck = np.zeros((N, 2))
    strb = np.zeros((N, 2))
    bell = np.zeros((N, 2))
    info = dict(box_notes=0, glock_notes=0, pluck_notes=0, bass_notes=0,
                str_notes=0, sleigh_notes=0, bell_notes=0)

    def air_gate(onset, arr, s0):
        """Multiply notes started before 14.10 by 1-cosUp((t-14.10)/0.06)."""
        if onset >= 14.10 - 1e-9:
            return arr
        tabs = (s0 + np.arange(arr.shape[0], dtype=np.float64)) / SR
        g = np.where(tabs < 14.10, 1.0,
                     np.where(tabs < 14.16, 1.0 - cosup((tabs - 14.10) / 0.06), 0.0))
        return arr * g[:, None]

    def place(bus, onset, stereo, gate=True):
        s0 = int(round(onset * SR))
        if gate:
            stereo = air_gate(onset, stereo, s0)
        add_at(bus, s0, stereo)

    # ---------------- BOX (bus 5) ----------------
    box_rng_idx = 0

    def add_box(onset, name, vel, old_photo):
        nonlocal box_rng_idx
        box_rng_idx += 1
        rng = rng_for(BUS_BOX, box_rng_idx)
        m = name_to_midi(name)
        x = synth_box(m, rng, old_photo)
        x = normalise_peak(x, float(db2lin(REF_PEAK_DB["box"])) * vel_gain(vel))
        if old_photo:
            x = filt_sos(butter_sos("highpass", 500.0), x)
            x = filt_sos(butter_sos("lowpass", 4500.0), x)
        place(box, onset, np.stack([x, x], axis=1))          # pan 0
        info["box_notes"] += 1

    photo_p = PHOTO_SPARE if spare else PHOTO_MAIN
    for tt, nm in zip(PHOTO_TIMES, photo_p):
        add_box(tt, nm, mel_vel(tt), True)
    for tt, nm, vv in zip(FLIGHT_TIMES, FLIGHT_NOTES, FLIGHT_VEL):
        add_box(tt, nm, vv, False)
    pickup_p = PICKUP_SPARE if spare else PICKUP_MAIN
    for tt, nm in zip(PICKUP_TIMES, pickup_p):
        add_box(tt, nm, mel_vel(tt), False)
    bars47_p = BARS47_SPARE if spare else BARS47_MAIN
    for tt, nm in zip(BARS47_TIMES, bars47_p):
        add_box(tt, nm, mel_vel(tt, BARS47_VEL.get(tt)), False)
    add_box(14.80, "F5", 0.60, False)                        # arrival
    ending_p = ENDING_SPARE if spare else ENDING_MAIN
    for tt, nm in zip(ENDING_TIMES, ending_p):
        add_box(tt, nm, mel_vel(tt), False)
    for tt, nm, vv in zip(WIND_TIMES, WIND_NOTES, WIND_VEL):
        add_box(tt, nm, vv, False)

    # ---------------- BELL bus (bus 8): glock, sleigh, warm bell ----------------
    beep_rng_idx = 0

    def add_glock(onset, name, vel, trim_db):
        nonlocal beep_rng_idx
        beep_rng_idx += 1
        rng = rng_for(BUS_BELL, beep_rng_idx)
        m = name_to_midi(name)
        x = synth_glock(m)
        x = normalise_peak(x, float(db2lin(REF_PEAK_DB["glock"] + trim_db)) * vel_gain(vel))
        gl, gr = pan_gains(0.15)
        place(bell, onset, np.stack([x * gl, x * gr], axis=1))
        info["glock_notes"] += 1

    for tt, nm, vv in zip(FLIGHT_TIMES, FLIGHT_NOTES, FLIGHT_VEL):
        add_glock(tt, nm, vv, -8.0)
    add_glock(13.00, "D6", 0.42, 0.0)                        # countdown bells
    add_glock(13.60, "E6", 0.46, 0.0)
    add_glock(14.80, "F6", 0.46, 0.0)                        # arrival bell
    for tt, nm in zip(ENDING_TIMES, ending_p):
        m12 = name_to_midi(nm) + 12                          # one octave higher
        add_glock(tt, midi_to_name(m12), mel_vel(tt), -8.0)

    # sleigh shakes: (time, trim dB)
    sleigh_events = []
    for bar in (4, 5, 6, 7):
        b0 = TUNE_T0 + BAR * (bar - 1)
        for half in (0.0, 0.6):
            sleigh_events.append((b0 + half + 0.30, -4.0))
    for k in range(12):                                      # bars 10-12, every eighth
        tt = 15.40 + 0.30 * k
        sleigh_events.append((tt, 0.0 if k % 2 == 0 else -5.0))
    sleigh_events.append((14.80, 0.0))
    sleigh_events.append((19.00, 0.0))
    sleigh_events.sort(key=lambda e: (e[0], e[1]))
    for k, (tt, trim) in enumerate(sleigh_events, start=1):
        rng = rng_for(BUS_BELL, 1000 + k)
        st = synth_sleigh(rng)
        st = st * (float(db2lin(REF_PEAK_DB["sleigh"] + trim)) * vel_gain(0.50))
        place(bell, tt, st)
        info["sleigh_notes"] += 1

    # warm bell 19.00 F4, once
    rng = rng_for(BUS_BELL, 2000)
    wb = synth_warm_bell(name_to_midi("F4"))
    wb = normalise_peak(wb, float(db2lin(REF_PEAK_DB["bell"])) * vel_gain(0.50))
    place(bell, 19.00, np.stack([wb, wb], axis=1))
    info["bell_notes"] += 1

    # ---------------- PLUCK bus (bus 6) ----------------
    pluck_rng_idx = 0
    pluck_events = []          # (onset, name, dur, vel, kind)
    # melody plucks (one octave lower)
    for tt, nm in zip(PICKUP_TIMES, pickup_p):
        pluck_events.append((tt, midi_to_name(name_to_midi(nm) - 12), 0.30, mel_vel(tt), "pluck"))
    for tt, nm in zip(BARS47_TIMES, bars47_p):
        pluck_events.append((tt, midi_to_name(name_to_midi(nm) - 12),
                             BARS47_DUR.get(tt, 0.30), mel_vel(tt, BARS47_VEL.get(tt)), "pluck"))
    pluck_events.append((14.80, "F4", 0.30, 0.60, "pluck"))
    for tt, nm in zip(ENDING_TIMES, ending_p):
        dur = 1.80 if abs(tt - 19.00) < 1e-9 else 0.30
        pluck_events.append((tt, midi_to_name(name_to_midi(nm) - 12), dur, mel_vel(tt), "pluck"))

    # harmony-driven bass and accompaniment plucks
    bass_events = []
    for bar in range(1, 14):
        b0 = TUNE_T0 + BAR * (bar - 1)
        for (hoff, bass_notes, upper) in HARMONY[bar]:
            h = b0 + hoff
            is_down = abs(hoff) < 1e-9
            bvel = 0.56 if is_down else 0.50
            for bn in bass_notes:
                bass_events.append((h, bn, 0.55, bvel))
            if bar == 8:
                continue                                     # strings and bass only
            if bar == 13:
                for k, nm in enumerate(BAR13_ROLL):
                    pluck_events.append((19.00 + 0.045 * k, nm, 2.65, 0.42, "pluck"))
                continue
            h_end = h + 0.60
            # notes 2 and 3 at h+0.30, rolled 18 ms, velocity .36
            for k, nm in enumerate(upper[1:3]):
                t_on = h + 0.30 + 0.018 * k
                pluck_events.append((t_on, nm, h_end - t_on, 0.36, "pluck"))
            if 4 <= bar <= 7 or 10 <= bar <= 12:
                pluck_events.append((h + 0.15, upper[0], h_end - (h + 0.15), 0.24, "pluck"))
                pluck_events.append((h + 0.45, upper[1], h_end - (h + 0.45), 0.24, "pluck"))

    pluck_events.sort(key=lambda e: (e[0], e[1], e[3]))
    for (tt, nm, dur, vel, kind) in pluck_events:
        pluck_rng_idx += 1
        rng = rng_for(BUS_PLUCK, pluck_rng_idx)
        m = name_to_midi(nm)
        x = synth_pluck(m, dur, vel, rng, is_bass=False)
        x = normalise_peak(x, float(db2lin(REF_PEAK_DB["pluck"])) * vel_gain(vel))
        p = float(np.clip((m - 62) / 50.0, -0.35, 0.35))
        gl, gr = pan_gains(p)
        place(pluck, tt, np.stack([x * gl, x * gr], axis=1))
        info["pluck_notes"] += 1

    bass_events.sort(key=lambda e: (e[0], e[1]))
    bass_bus = np.zeros((N, 2))
    for (tt, nm, dur, vel) in bass_events:
        pluck_rng_idx += 1
        rng = rng_for(BUS_PLUCK, pluck_rng_idx)
        m = name_to_midi(nm)
        x = synth_pluck(m, dur, vel, rng, is_bass=True)
        x = normalise_peak(x, float(db2lin(REF_PEAK_DB["bass"])) * vel_gain(vel))
        place(bass_bus, tt, np.stack([x, x], axis=1))        # pan 0
        info["bass_notes"] += 1

    # PLUCK bus: body peaks 210 Hz +3 dB Q 2, 430 Hz +2 dB Q 2 (plucks + bass),
    # then phone-speaker bass addition 0.20*BP(150,600)(tanh(4*bass))
    def body_eq(y):
        y = filt_ba(rbj_peaking(210.0, 3.0, 2.0), y)
        return filt_ba(rbj_peaking(430.0, 2.0, 2.0), y)

    pluck = body_eq(pluck)
    bass_bus = body_eq(bass_bus)
    phone = 0.20 * filt_sos(bp_sos(150.0, 600.0), np.tanh(4.0 * bass_bus))
    pluck = pluck + bass_bus + phone

    # ---------------- STR bus (bus 7) ----------------
    str_rng_idx = 0
    str_events = []            # (onset, name, dur, vel, is_melody)
    for (tt, names, dur, vel) in INTRO_STR:
        for nm in names:
            str_events.append((tt, nm, dur, vel, False))
    for bar in range(1, 14):
        b0 = TUNE_T0 + BAR * (bar - 1)
        for (hoff, bass_notes, upper) in HARMONY[bar]:
            h = b0 + hoff
            if bar == 8:
                vv = 0.34 if abs(hoff) < 1e-9 else 0.22     # .34 falling to .22
            else:
                vv = STR_CHORD_VEL[bar]
            dur = 2.65 if bar == 13 else 0.60
            for nm in upper:
                str_events.append((h, nm, dur, vv, False))
    # STR melody one octave lower (bars 4-7, arrival, ending)
    for tt, nm in zip(BARS47_TIMES, bars47_p):
        str_events.append((tt, midi_to_name(name_to_midi(nm) - 12),
                           BARS47_DUR.get(tt, 0.30), mel_vel(tt, BARS47_VEL.get(tt)), True))
    str_events.append((14.80, "F4", 0.30, 0.60, True))
    for tt, nm in zip(ENDING_TIMES, ending_p):
        dur = 1.80 if abs(tt - 19.00) < 1e-9 else 0.30
        str_events.append((tt, midi_to_name(name_to_midi(nm) - 12), dur, mel_vel(tt), True))

    str_events.sort(key=lambda e: (e[0], e[1], e[2], e[3]))
    for (tt, nm, dur, vel, is_mel) in str_events:
        str_rng_idx += 1
        rng = rng_for(BUS_STR, str_rng_idx)
        m = name_to_midi(nm)
        ref = REF_PEAK_DB["str_melody"] if is_mel else REF_PEAK_DB["str_chord"]
        st = synth_str(m, dur, vel, is_mel, rng, ref)
        place(strb, tt, st)
        info["str_notes"] += 1
    strb = filt_sos(butter_sos("lowpass", 5200.0), strb)

    return dict(box=box, pluck=pluck, strb=strb, bell=bell), info


def midi_to_name(m):
    names = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    return f"{names[m % 12]}{m // 12 - 1}"


def synth_box(m, rng, old_photo=False):
    """Worn music box: partials 1.000/1/T, 2.010/.12/.4T, 6.270/.16/.10T;
    T = 1.1*2**(-(m-72)/18) s; attack 1 ms; tooth click BP(2500,7000) 1.5 ms at -20 dB;
    fixed tuning error per pitch uniform +-4 cents (whole note incl. old-photo wow)."""
    tune_rng = rng_for(BUS_BOX, BOX_TUNE_EVENT_BASE + m)
    cents = float(tune_rng.uniform(-4.0, 4.0))
    f0 = note_hz(m) * 2.0 ** (cents / 1200.0)
    T = 1.1 * 2.0 ** (-(m - 72) / 18.0)
    n = int(round(max(0.10, 8.0 * T) * SR))
    t = t_of(n)
    if old_photo:
        # pitch wow 6 cents at 0.6 Hz -> warped time axis
        mult = 2.0 ** ((6.0 * np.sin(2.0 * np.pi * 0.6 * t)) / 1200.0)
        tau_t = np.concatenate([[0.0], np.cumsum(0.5 * (mult[1:] + mult[:-1]) / SR)])
    else:
        tau_t = t
    parts = [(1.000, 1.0, 1.0 * T), (2.010, 0.12, 0.4 * T), (6.270, 0.16, 0.10 * T)]
    x = np.zeros(n)
    for ratio, amp, tau in parts:
        x += amp * np.exp(-t / tau) * np.sin(2.0 * np.pi * ratio * f0 * tau_t)
    x *= cosup(t / 0.001)                                   # attack 1 ms
    peak = float(np.max(np.abs(x)))
    # tooth click: BP(2500,7000) noise, tau 1.5 ms, at -20 dB relative to the partial peak
    ncl = int(round(8.0 * 0.0015 * SR))
    tc = t_of(ncl)
    click = filt_sos(bp_sos(2500.0, 7000.0), rng.standard_normal(ncl)) * np.exp(-tc / 0.0015)
    click *= fade_tail(ncl, int(round(0.0005 * SR)))
    click = normalise_peak(click, peak * float(db2lin(-20.0)))
    x[:ncl] += click
    return x


def synth_glock(m):
    """Glockenspiel: partials 1/1/0.9 s, 2.76/.22/0.35 s, 5.40/.10/.12 s; attack 1 ms;
    omit partials above 12 kHz."""
    f0 = note_hz(m)
    max_tau = 0.9
    n = int(round(8.0 * max_tau * SR))
    t = t_of(n)
    x = np.zeros(n)
    for ratio, amp, tau in [(1.0, 1.0, 0.90), (2.76, 0.22, 0.35), (5.40, 0.10, 0.12)]:
        f = ratio * f0
        if f > 12000.0:
            continue
        x += amp * np.exp(-t / tau) * np.sin(2.0 * np.pi * f * t)
    x *= cosup(t / 0.001)
    return x


def synth_pluck(m, dur, v, rng, is_bass=False):
    """Karplus-Strong plucked string (audio.md §7.6). Returns mono waveform."""
    f = note_hz(m)
    if is_bass:
        T60 = 1.6
        cutoff = 700.0
    else:
        T60 = 2.4 * 2.0 ** (-(m - 57) / 16.0)
        cutoff = 900.0 + 3200.0 * v
    rho = 10.0 ** (-3.0 / (f * T60))
    S = 0.42
    D = SR / f - S
    Nd = int(math.floor(D))
    frac = D - Nd
    P = int(round(SR / f))
    M = Nd + 2
    exc = rng.standard_normal(P)
    exc = filt_sos(butter_sos("lowpass", cutoff), exc)
    kpick = int(round(0.18 * P))
    if kpick > 0:
        exc[kpick:] -= exc[:-kpick].copy()
    exc = np.resize(exc, M)
    total = int(round((dur + 8.0 * 0.10) * SR))
    total = max(total, M + 1)
    # The KS recurrence is linear with sparse feedback taps at Nd, Nd+1, Nd+2;
    # because Nd >= 1 it can be evaluated exactly in vectorised blocks of Nd samples
    # (every sample of a block depends only on samples before the block).
    y = np.zeros(total)
    y[:M] = exc
    n0 = M
    while n0 < total:
        n1 = min(total, n0 + Nd)
        Lb = n1 - n0
        z0 = (1.0 - frac) * y[n0 - Nd:n0 - Nd + Lb] + frac * y[n0 - Nd - 1:n0 - Nd - 1 + Lb]
        z1 = (1.0 - frac) * y[n0 - 1 - Nd:n0 - 1 - Nd + Lb] + frac * y[n0 - 2 - Nd:n0 - 2 - Nd + Lb]
        y[n0:n1] = rho * ((1.0 - S) * z0 + S * z1)
        n0 = n1
    # release tau 0.10 s after the note duration
    t = t_of(total)
    env = np.where(t > dur, np.exp(-(t - dur) / 0.10), 1.0)
    env *= fade_tail(total, int(round(0.010 * SR)))
    y *= env
    return y


def synth_str(m, dur, v, is_melody, rng, ref_db):
    """Small string group: 4 players (-7,-2,+3,+8 cents), vibrato 5.1-5.9 Hz 6 cents
    fading in over 0.30 s, partials n=1..14 a=n**-1.15*exp(-n*f/3200), seeded phases,
    attack 0.16 s (melody 0.07), release tau 0.25 s, bow noise BP(1500,5000) at -38 dB;
    players panned -0.4,-0.15,0.15,0.4. Dry mono peak before pan = ref(v)."""
    f0 = note_hz(m)
    attack = 0.07 if is_melody else 0.16
    rel_tau = 0.25
    n = int(round((dur + 6.0 * rel_tau) * SR))
    t = t_of(n)
    env = cosup(t / attack) * np.where(t > dur, np.exp(-(t - dur) / rel_tau), 1.0)
    env *= fade_tail(n, int(round(0.010 * SR)))
    cents_off = [-7.0, -2.0, 3.0, 8.0]
    pans = [-0.4, -0.15, 0.15, 0.4]
    ns = np.arange(1, 15, dtype=np.float64)
    amps = ns ** -1.15 * np.exp(-ns * f0 / 3200.0)
    players = []
    for k in range(4):
        det = 2.0 ** (cents_off[k] / 1200.0)
        fvib = float(rng.uniform(5.1, 5.9))
        vph = float(rng.uniform(0.0, 2.0 * np.pi))
        cents_t = 6.0 * np.sin(2.0 * np.pi * fvib * t + vph) * np.minimum(t / 0.30, 1.0)
        mult = 2.0 ** (cents_t / 1200.0)
        integ = np.concatenate([[0.0], np.cumsum(0.5 * (mult[1:] + mult[:-1]) / SR)])
        ph = rng.uniform(0.0, 2.0 * np.pi, size=14)
        phases = 2.0 * np.pi * (ns[:, None] * (f0 * det) * integ[None, :]) + ph[:, None]
        players.append(amps @ np.sin(phases))
    mono_pre = np.sum(players, axis=0)
    pk_pre = float(np.max(np.abs(mono_pre * env)))
    # bow noise at -38 dB relative to the note peak (mono, panned centre)
    bow = filt_sos(bp_sos(1500.0, 5000.0), rng.standard_normal(n))
    bow = normalise_peak(bow, pk_pre * float(db2lin(-38.0)))
    target = float(db2lin(ref_db)) * vel_gain(v)
    gain = target / float(np.max(np.abs((mono_pre + bow) * env)))
    stereo = np.zeros((n, 2))
    for k, pl in enumerate(players):
        gl, gr = pan_gains(pans[k])
        stereo[:, 0] += (pl * env) * (gain * gl)
        stereo[:, 1] += (pl * env) * (gain * gr)
    stereo[:, 0] += (bow * env) * gain                 # pan 0 -> L = R = 1
    stereo[:, 1] += (bow * env) * gain
    return stereo


def synth_sleigh(rng):
    """Sleigh: 14 jingles within 45 ms, each 5 sines log-uniform 4200-11000 Hz,
    tau log-uniform 25-90 ms, pan spread +-0.4; HP 3500.  Returns a stereo shake
    whose unpanned (mono) peak is 1.0, so the caller scales it to the reference."""
    n = int(round(0.50 * SR))
    stereo = np.zeros((n, 2))
    mono = np.zeros(n)
    times = rng.uniform(0.0, 0.045, size=14)
    for j in range(14):
        freqs = np.exp(rng.uniform(math.log(4200.0), math.log(11000.0), size=5))
        taus = np.exp(rng.uniform(math.log(0.025), math.log(0.090), size=5))
        phases = rng.uniform(0.0, 2.0 * np.pi, size=5)
        i0 = int(round(times[j] * SR))
        ln = min(n - i0, int(round(8.0 * 0.090 * SR)))
        tt = t_of(ln)
        jing = np.zeros(ln)
        for f, tau, ph in zip(freqs, taus, phases):
            jing += 0.2 * np.exp(-tt / tau) * np.sin(2.0 * np.pi * f * tt + ph)
        p = float(rng.uniform(-0.4, 0.4))
        gl, gr = pan_gains(p)
        mono[i0:i0 + ln] += jing
        stereo[i0:i0 + ln, 0] += jing * gl
        stereo[i0:i0 + ln, 1] += jing * gr
    pkm = float(np.max(np.abs(mono)))
    if pkm > 0:
        stereo *= 1.0 / pkm
    stereo = filt_sos(butter_sos("highpass", 3500.0), stereo)
    return stereo


def synth_warm_bell(m):
    """One warm bell: ratios .5,1,1.25,1.5,2,2.5,3,4; amps .5,1,.30,.35,.40,.15,.12,.06;
    tau 2.2/ratio**0.7 s; attack 4 ms; LP 5000."""
    f0 = note_hz(m)
    ratios = [.5, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0]
    amps = [.5, 1.0, .30, .35, .40, .15, .12, .06]
    n = int(round(8.0 * 2.2 * SR))
    t = t_of(n)
    x = np.zeros(n)
    for r_, a_, in zip(ratios, amps):
        tau = 2.2 / (r_ ** 0.7)
        x += a_ * np.exp(-t / tau) * np.sin(2.0 * np.pi * r_ * f0 * t)
    x *= cosup(t / 0.004)
    x = filt_sos(butter_sos("lowpass", 5000.0), x)
    return x


# ---------------------------------------------------------------------------
# 8. Reverbs and music processing
# ---------------------------------------------------------------------------
def build_ir(kind):
    if kind == "SMALL":
        length, pre_ms, t_lo, t_hi, hp, lp = 0.60, 4.0, 0.42, 0.25, 180.0, 7000.0
        small, seed = True, REVERB_SEED_BASE + 0
    elif kind == "WARM":
        length, pre_ms, t_lo, t_hi, hp, lp = 2.00, 14.0, 1.50, 0.80, 160.0, 6000.0
        small, seed = False, REVERB_SEED_BASE + 1
    else:
        raise ValueError(kind)
    L = int(round(length * SR))
    pre = int(round(pre_ms * 1e-3 * SR))
    rng = np.random.default_rng(seed)

    taps = np.zeros((L, 2))
    for tm, gl, gr in [(11, .32, .18), (17, .15, .30), (23, .22, .16),
                       (31, .12, .20), (43, .12, .09)]:
        if small:
            tm *= 0.5
        i = pre + int(round(tm * 1e-3 * SR))
        taps[i, 0] += gl
        taps[i, 1] += gr

    nlate = L - pre
    t = t_of(nlate)
    sos_lo = butter_sos("lowpass", 3000.0)
    sos_hi = butter_sos("highpass", 3000.0)
    late = np.zeros((nlate, 2))
    for ch in range(2):
        wn = rng.standard_normal(nlate)
        lo = filt_sos(sos_lo, wn) * 10.0 ** (-3.0 * t / t_lo)
        hi = filt_sos(sos_hi, wn) * 10.0 ** (-3.0 * t / t_hi)
        late[:, ch] = lo + hi
    nf = int(round(0.050 * SR))
    fade = np.ones(nlate)
    fade[-nf:] = 0.5 * (1.0 + np.cos(np.pi * np.arange(1, nf + 1, dtype=np.float64) / nf))
    late *= (cosup(t / 0.008) * fade)[:, None]
    e_taps = float(np.sum(taps ** 2))
    e_late = float(np.sum(late ** 2))
    late *= math.sqrt(2.0 * e_taps / e_late)

    h = taps.copy()
    h[pre:] += late
    h = filt_sos(butter_sos("highpass", hp), h)
    h = filt_sos(butter_sos("lowpass", lp), h)
    h /= np.sqrt(np.sum(h ** 2, axis=0, keepdims=True))     # sum(h^2) = 1 per channel
    return h


def reverb(send_bus, ir):
    """Convolve send L/R with IR L/R (fftconvolve), truncate to N; exact zeros where
    the convolution is mathematically zero."""
    out = np.zeros((N, 2))
    Lh = ir.shape[0]
    for c in range(2):
        nz = np.flatnonzero(send_bus[:, c])
        if len(nz) == 0:
            continue
        conv = signal.fftconvolve(send_bus[:, c], ir[:, c], mode="full")[:N]
        i0 = int(nz[0])
        i1 = min(N, int(nz[-1]) + Lh)
        out[i0:i1, c] = conv[i0:i1]
    return out


def levelling_gain(music):
    """30 ms RMS detector (linked L/R), -20 dBFS thr, 1.8:1, 6 dB knee,
    attack 15 ms, release 180 ms; 64-sample hops, gain interpolated."""
    blk, hop = int(round(0.030 * SR)), 64
    p = 0.5 * (music[:, 0] ** 2 + music[:, 1] ** 2)
    cs = np.concatenate([[0.0], np.cumsum(p)])
    idx = np.arange(0, N, hop, dtype=np.int64)
    lo = np.maximum(idx - blk + 1, 0)
    hi = idx + 1
    rms = np.sqrt((cs[hi] - cs[lo]) / (hi - lo))
    nz = rms > 0
    xdb = np.full(len(idx), -np.inf)
    xdb[nz] = 20.0 * np.log10(rms[nz])
    T, R, W = -20.0, 1.8, 6.0
    over = xdb - T
    gr_t = np.zeros(len(idx))
    above = nz & (over > W / 2.0)
    gr_t[above] = -(1.0 - 1.0 / R) * over[above]
    knee = nz & (np.abs(over) <= W / 2.0)
    gr_t[knee] = (1.0 / R - 1.0) * (over[knee] + W / 2.0) ** 2 / (2.0 * W)
    hop_s = hop / SR
    a_att = math.exp(-hop_s / 0.015)
    a_rel = math.exp(-hop_s / 0.180)
    gr = np.empty(len(idx))
    state = 0.0
    for k in range(len(idx)):
        tgt = gr_t[k]
        if tgt < state:
            state = a_att * state + (1.0 - a_att) * tgt
        else:
            state = a_rel * state + (1.0 - a_rel) * tgt
        gr[k] = state
    gain = 10.0 ** (gr / 20.0)
    return np.interp(np.arange(N, dtype=np.float64), idx.astype(np.float64), gain), gr


def process_music(music):
    """audio.md §8 music order: (1) -18.0 LUFS; (2) levelling; (3) -16.8 LUFS;
    (4) fade (1-cosUp((t-20.80)/0.85))**1.3, exactly zero from 21.650."""
    m = music.copy()
    l0 = integrated_lufs(m)
    m *= float(db2lin(-18.0 - l0))
    l_after_norm1 = integrated_lufs(m)
    lev, gr = levelling_gain(m)
    m *= lev[:, None]
    l_after_lev = integrated_lufs(m)
    m *= float(db2lin(-16.8 - l_after_lev))
    l_norm2 = integrated_lufs(m)
    t = t_of(N)
    g = (1.0 - cosup((t - 20.80) / 0.85)) ** 1.3
    m *= g[:, None]
    i_close = int(round(21.65 * SR))
    m[i_close:] = 0.0
    info = dict(lufs_before=l0, lufs_after_norm1=l_after_norm1,
                lufs_after_levelling=l_after_lev, lufs_after_norm2=l_norm2,
                lev_min_db=float(20.0 * np.log10(np.min(lev))),
                lev_min_time=float(np.argmin(lev) / SR),
                lev_mean_db=float(20.0 * np.log10(np.mean(lev))),
                lufs_after_fade=integrated_lufs(m))
    return m, info


def duck_gain():
    """Ducking: MUSIC -2 dB over 2.20-2.80, linear (dB) return by 3.40."""
    tt = t_of(N)
    db = np.zeros(N)
    m1 = (tt >= 2.20) & (tt < 2.80)
    db[m1] = -2.0
    m2 = (tt >= 2.80) & (tt < 3.40)
    db[m2] = -2.0 * (3.40 - tt[m2]) / 0.60
    return db2lin(db)


# ---------------------------------------------------------------------------
# 10. Master: limiter, loudness loop, dither, quantisation
# ---------------------------------------------------------------------------
def limiter(x, ceiling, W=144):
    """audio.md §10 limiter. Returns (y, info)."""
    n = x.shape[0]
    up = signal.resample_poly(x, 4, 1, axis=0)
    a = np.abs(up).max(axis=1).reshape(n, 4).max(axis=1)
    peak = np.empty(n)
    peak[0] = a[0]
    peak[1:] = np.maximum(a[1:], a[:-1])
    r = np.minimum(1.0, ceiling / np.maximum(peak, 1e-300))
    rr = np.concatenate([r, np.ones(W - 1)])
    m = np.empty(n)
    dq = deque()
    for j in range(n + W - 1):
        v = rr[j]
        while dq and rr[dq[-1]] >= v:
            dq.pop()
        dq.append(j)
        i = j - (W - 1)
        if i >= 0:
            while dq[0] < i:
                dq.popleft()
            m[i] = rr[dq[0]]
    # release: e[n] = min(m[n], e[n-1] + (1-e[n-1])*k)
    k = 1.0 - math.exp(-1.0 / (0.080 * SR))
    e = np.empty(n)
    prev = 1.0
    for i in range(n):
        v = prev + (1.0 - prev) * k
        if m[i] < v:
            v = m[i]
        e[i] = v
        prev = v
    # smoothing: s[n] = mean(e[n-W+1..n]), e before the start = 1
    ep = np.concatenate([np.ones(W - 1), e])
    cs = np.concatenate([[0.0], np.cumsum(ep)])
    s = (cs[W:W + n] - cs[:n]) / W
    y = x * s[:, None]
    gr_db = -20.0 * np.log10(np.clip(s, 1e-12, 1.0))
    info = dict(gr_max_db=float(np.max(gr_db)), gr_max_time=float(np.argmax(gr_db) / SR),
                limited_span_s=float(np.sum(gr_db > 0.01) / SR),
                ceiling_lin=float(ceiling),
                pre_limit_true_peak_dbtp=20.0 * math.log10(max(float(np.max(np.abs(up))), 1e-300)),
                post_limit_true_peak_dbtp=true_peak_dbtp(y))
    return y, info


def master_mix(room_shape, static_buses, ceiling_db=-1.8, verbose=True):
    """audio.md §10 master loop: iterate G until integrated loudness is -16.0 +-0.1 LUFS."""
    ceiling = float(db2lin(ceiling_db))
    hp22 = butter_sos("highpass", 22.0)
    t = t_of(N)
    edge = cosup((t - 0.180) / 0.010) * (1.0 - cosup((t - 21.740) / 0.010))
    G = 0.0
    passes = []
    final = None
    for pnum in range(1, 7):
        room = room_shape * float(db2lin(-48.0 - G))
        mix = room + static_buses
        mix = filt_sos(hp22, mix)                 # step 2: DC high-pass 22 Hz
        mix = mix * float(db2lin(G))              # step 3: static gain G
        y, linfo = limiter(mix, ceiling)          # step 4: limiter
        y = y * edge[:, None]                     #         edge windows
        y[:HEAD_END] = 0.0
        y[TAIL_START:] = 0.0
        I = integrated_lufs(y)
        err = -16.0 - I
        passes.append(dict(pass_no=pnum, G_db=G, lufs=I, err=err, **linfo))
        if verbose:
            print(f"  master pass {pnum}: G={G:+.3f} dB -> {I:.3f} LUFS (err {err:+.3f}), "
                  f"limiter GR max {linfo['gr_max_db']:.3f} dB @ {linfo['gr_max_time']:.3f} s")
        final = dict(y=y, room=room, mix_pre=mix, G=G, lufs=I, edge=edge)
        if abs(err) <= 0.1:
            break
        G += err
    final["passes"] = passes
    return final


def quantise_24(x, seed):
    rng = np.random.default_rng(seed)
    u1 = rng.random((N, 2))
    u2 = rng.random((N, 2))
    q = np.rint(x * (2.0 ** 23) + (u1 - u2))            # TPDF dither (u1-u2)*2^-23
    q = np.clip(q, -(2.0 ** 23), 2.0 ** 23 - 1).astype(np.int64)
    q[:HEAD_END] = 0                                     # forced strict zeros
    q[TAIL_START:] = 0
    assert q.shape == (N, 2)
    return q


def quantise_16_preview(x, seed):
    rng = np.random.default_rng(seed)
    u1 = rng.random((N, 2))
    u2 = rng.random((N, 2))
    q = np.rint(x * (2.0 ** 15) + (u1 - u2))            # TPDF at 2^-15
    q = np.clip(q, -32768, 32767).astype(np.int64)
    q[:HEAD_END] = 0
    q[TAIL_START:] = 0
    return q


# ---------------------------------------------------------------------------
# WAV writers (exact integer samples, no float round-trip)
# ---------------------------------------------------------------------------
def write_wav_int(path, q, bits):
    """q: [n, ch] int64 within signed range of `bits`; writes PCM 16/24."""
    n, ch = q.shape
    bps = bits // 8
    qi = q.astype(np.int64).reshape(-1) & ((1 << bits) - 1)   # two's complement in `bits`
    b = np.empty((n * ch, bps), dtype=np.uint8)
    for k in range(bps):
        b[:, k] = ((qi >> (8 * k)) & 0xFF).astype(np.uint8)
    payload = b.tobytes()
    block_align = ch * bps
    hdr = (b"RIFF" + struct.pack("<I", 36 + len(payload)) + b"WAVE"
           + b"fmt " + struct.pack("<IHHIIHH", 16, 1, ch, SR, SR * block_align, block_align, bits)
           + b"data" + struct.pack("<I", len(payload)))
    with open(path, "wb") as f:
        f.write(hdr)
        f.write(payload)


def write_wav_f32(path, x):
    """Little-endian IEEE float32 stereo WAV (for scratch stems only)."""
    x = np.asarray(x, dtype="<f4")
    n, ch = x.shape
    payload = x.tobytes()
    block_align = ch * 4
    fact = b"fact" + struct.pack("<II", 4, n)
    fmt = b"fmt " + struct.pack("<IHHIIHH", 16, 3, ch, SR, SR * block_align, block_align, 32)
    body = b"WAVE" + fmt + fact + b"data" + struct.pack("<I", len(payload)) + payload
    with open(path, "wb") as f:
        f.write(b"RIFF" + struct.pack("<I", len(body)) + body)


# ---------------------------------------------------------------------------
# Main build
# ---------------------------------------------------------------------------
def build(args):
    t_start = time.time()
    print("sound.py v2 — «Тот же кадр» 22.000 s / 48 kHz / stereo / PCM_24")
    print("building buses ...")
    melody = "spare original (7.3)" if args.spare_melody else "known tune «В лесу родилась ёлочка»"
    print(f"  melody: {melody}")

    room_shape = build_room_shape()
    tick_dry, tick_send, tick_info = build_tick()
    spark_dry, spark_send, spark_info = build_spark()
    foley_dry, foley_send, foley_info = build_foley(0.0)
    score, score_info = build_score(spare=args.spare_melody)
    box, pluck, strb, bell = score["box"], score["pluck"], score["strb"], score["bell"]

    ir_small = build_ir("SMALL")
    ir_warm = build_ir("WARM")
    small_send = tick_send + spark_send + foley_send
    small_ret = reverb(small_send, ir_small)
    warm_send = (box * float(db2lin(SEND_BOX)) + pluck * float(db2lin(SEND_PLUCK))
                 + strb * float(db2lin(SEND_STR)) + bell * float(db2lin(SEND_BELL)))
    warm_ret = reverb(warm_send, ir_warm)

    music_raw = box + pluck + strb + bell + warm_ret
    music, music_info = process_music(music_raw)
    music *= duck_gain()[:, None]
    music[:int(round(0.400 * SR))] = 0.0
    music[int(round(21.650 * SR)):] = 0.0

    static_buses = tick_dry + spark_dry + foley_dry + small_ret + music
    print(f"  buses built in {time.time() - t_start:.1f} s; ticks={len(tick_info)} "
          f"spark crackle={spark_info['n_crackle_grains']} snap={spark_info['n_snap']}"
          f"(+{spark_info['n_snap_children']}) flights={spark_info['n_flight1_grains']}/"
          f"{spark_info['n_flight2_grains']} foley={len(foley_info)} "
          f"score={score_info}")
    print(f"  music: {music_info['lufs_before']:.2f} LUFS raw -> norm -18 -> levelled "
          f"(min gain {music_info['lev_min_db']:.2f} dB @ {music_info['lev_min_time']:.2f} s) "
          f"-> norm -16.8 -> fade -> {music_info['lufs_after_fade']:.2f} LUFS (pre-duck)")

    print("mastering ...")
    shutter_trim = 0.0
    m = master_mix(room_shape, static_buses, ceiling_db=args.ceiling)
    # audio.md §10: gain reduction <= 3 dB; if exceeded at the shutter lower both shutter
    # peaks by 1.5 dB (and re-master)
    if m["passes"][-1]["gr_max_db"] > 3.0 and 14.19 <= m["passes"][-1]["gr_max_time"] <= 14.36:
        shutter_trim = -1.5
        print("  limiter GR > 3 dB at the shutter -> lowering both shutter peaks by 1.5 dB")
        foley_dry, foley_send, foley_info = build_foley(shutter_trim)
        small_send = tick_send + spark_send + foley_send
        small_ret = reverb(small_send, ir_small)
        static_buses = tick_dry + spark_dry + foley_dry + small_ret + music
        m = master_mix(room_shape, static_buses, ceiling_db=args.ceiling)
    y = m["y"]
    G = m["G"]

    q24 = quantise_24(y, DITHER_SEED)
    yq = q24.astype(np.float64) / (2.0 ** 23)

    stats = measure_final(yq, q24, m, room_shape, tick_dry, tick_info, spark_dry,
                          music, G, score_info)
    print("final numbers:")
    print(f"  G (last accepted pass) = {G:+.3f} dB, passes = {len(m['passes'])}, "
          f"shutter_trim = {shutter_trim:+.1f} dB, room dry level = {(-48.0 - G):+.3f} dB")
    print(f"  integrated loudness (sound.py meter) = {stats['lufs_int']:.3f} LUFS")
    print(f"  sample peak = {stats['sample_peak_db']:.3f} dBFS, true peak (x4) = "
          f"{stats['true_peak_db']:.3f} dBTP")
    print(f"  max |int24| = {stats['max_abs_int']} (limit 8388607), clipped = {stats['clipped']}")
    print(f"  ROOM stem post-master RMS 0.90-2.30 s = {stats['room_rms_db']:.3f} dBFS "
          f"(mix RMS in window = {stats['mix_window_rms_db']:.3f} dBFS, music plays there)")
    for p in m["passes"]:
        print(f"  limiter (pass {p['pass_no']}): max GR {p['gr_max_db']:.3f} dB @ {p['gr_max_time']:.4f} s, "
              f"pre-limit TP {p['pre_limit_true_peak_dbtp']:+.3f} dBTP, "
              f"post-limit TP {p['post_limit_true_peak_dbtp']:+.3f} dBTP, "
              f"span {p['limited_span_s']:.3f} s")

    if args.stems:
        os.makedirs(args.stems, exist_ok=True)
        stems = dict(
            room=m["room"] * float(db2lin(G)),          # post-master ROOM stem
            room_pre=m["room"],
            tick_dry=tick_dry, tick_send=tick_send,
            spark_dry=spark_dry, spark_send=spark_send,
            foley_dry=foley_dry, foley_send=foley_send,
            box_dry=box, pluck_dry=pluck, str_dry=strb, bell_dry=bell,
            warm_send=warm_send, warm_return=warm_ret, small_return=small_ret,
            music_raw=music_raw, music=music,
            mix_premaster=m["mix_pre"], mix_final_float=y,
        )
        for name, arr in stems.items():
            write_wav_f32(os.path.join(args.stems, name + ".wav"), arr)
        meta = dict(G=G, lufs=stats["lufs_int"], ceiling_db=args.ceiling,
                    shutter_trim=shutter_trim, passes=m["passes"],
                    music_info=music_info, spark_info=spark_info,
                    score_info=score_info, spare_melody=bool(args.spare_melody),
                    stats=stats)
        with open(os.path.join(args.stems, "meta.json"), "w") as fh:
            json.dump(meta, fh, indent=2, default=lambda o: float(o) if isinstance(o, np.floating) else str(o))
        print(f"  stems written to {args.stems}")

    if args.out and not args.no_write:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        write_wav_int(args.out, q24, 24)
        print(f"  wrote {args.out} ({os.path.getsize(args.out)} bytes, PCM_24)")
    if args.preview:
        q16 = quantise_16_preview(y, DITHER_SEED_PREVIEW)
        write_wav_int(args.preview, q16, 16)
        print(f"  wrote preview {args.preview} ({os.path.getsize(args.preview)} bytes, PCM_16, preview only)")

    print(f"done in {time.time() - t_start:.1f} s")
    return stats


def measure_final(yq, q24, m, room_shape, tick_dry, tick_info, spark_dry, music, G, score_info):
    st = {}
    st["lufs_int"] = integrated_lufs(yq)
    st["sample_peak_db"] = peak_dbfs(yq)
    st["true_peak_db"] = true_peak_dbtp(yq)
    st["max_abs_int"] = int(np.max(np.abs(q24)))
    st["clipped"] = int(np.sum(np.abs(q24) >= (2 ** 23) - 1))
    i0, i1 = int(round(0.90 * SR)), int(round(2.30 * SR))
    room_post = room_shape * float(db2lin(-48.0 - G)) * float(db2lin(G))
    st["room_rms_db"] = stereo_rms_db(room_post, i0, i1)
    st["mix_window_rms_db"] = stereo_rms_db(yq, i0, i1)
    st["tick_onsets"] = [e["start"] for e in tick_info]
    st["music_first_nonzero"] = int(np.argmax(np.any(music != 0.0, axis=1)))
    st["music_last_nonzero"] = int(np.max(np.flatnonzero(np.any(music != 0.0, axis=1))))
    st["spark_zero_head"] = bool(np.all(spark_dry[:int(round(2.200 * SR))] == 0.0))
    st["spark_zero_mid"] = bool(np.all(spark_dry[int(round(14.204 * SR)):int(round(17.200 * SR))] == 0.0))
    st["spark_zero_tail"] = bool(np.all(spark_dry[int(round(19.350 * SR)):] == 0.0))
    st["score"] = score_info
    return st


def main(argv=None):
    ap = argparse.ArgumentParser(description="sound.py v2 — audio for «Тот же кадр» (22.000 s)")
    ap.add_argument("out_pos", nargs="?", help="output WAV path (same as --out)")
    ap.add_argument("--out", default=None, help="output WAV path (48 kHz stereo PCM_24)")
    ap.add_argument("--preview", default=None, help="optional 16-bit preview WAV path")
    ap.add_argument("--stems", default=None, help="scratch dir for pre-master float stems")
    ap.add_argument("--no-write", action="store_true", help="do not write the output WAV")
    ap.add_argument("--spare-melody", action="store_true", help="use the spare original melody (7.3)")
    ap.add_argument("--ceiling", type=float, default=-1.8, help="limiter ceiling dBTP (default -1.8; -2.2 if AAC overshoots)")
    args = ap.parse_args(argv)
    if args.out is None:
        args.out = args.out_pos
    if args.out is None and not args.no_write:
        ap.error("output path required (positional or --out)")
    build(args)


if __name__ == "__main__":
    main()
