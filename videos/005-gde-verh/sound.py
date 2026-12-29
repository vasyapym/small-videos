#!/usr/bin/env python3
"""КОРЕНЬ СВЕРХУ — v2 33.00 s sound build (v1 recipes/levels re-timed per revision deltas H + G + B).

Usage: sound.py [voice_dir] [out_wav]
Defaults: voice_dir = <script dir>/voice, out = <script dir>/mix.wav
Deps: numpy, scipy, soundfile. Deterministic (all randomness seeded from SEED=20277).
"""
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
# Constants / tables (audio.txt)
# ----------------------------------------------------------------------------
SR = 48000
N = 1584000
SEED = 20277
ZERO = [(0, 8640), (1579200, 1584000)]  # [0, 0.180 s) and [32.900, 33.000 s)

# v2 voice table (round-2/voice.csv + deltas G): id, character, speaker, wav, measured ms, start, processing, preset, gain dB, pan
VOICE = [
    ('L00', 'Энтузиаст', 'aidar', 'L00.wav', 1414, 0.300, 'ssml_fast', 'near', 0.0, 0.10),
    ('L01', 'Энтузиаст', 'aidar', 'L01.wav', 1397, 1.900, 'ssml_fast', 'near', 0.0, 0.10),
    ('L02', 'ИИ', 'kseniya', 'L02.wav', 640, 5.950, 'ai/plain', 'ai', 0.0, -0.12),
    ('L03', 'ИИ', 'kseniya', 'L03.wav', 2477, 7.800, 'ai/plain', 'ai', 0.0, -0.12),
    ('L04', 'Педант', 'eugene', 'L04.wav', 1258, 10.650, 'pedant/plain', 'near', 0.0, 0.22),
    ('L05', 'Девушка', 'baya', 'L05.wav', 1128, 12.650, 'girl/ssml_fast', 'near', 0.0, -0.05),
    ('L06', 'ИИ', 'kseniya', 'L06.wav', 1919, 17.350, 'ai/ssml_fast', 'ai', 0.0, -0.12),
    ('L07', 'Спокойный', 'aidar', 'L07.wav', 1191, 20.850, 'calm/ssml_fast+pitch-2st', 'near', 0.5, 0.16),
    ('L08', 'Девушка', 'baya', 'L08.wav', 1693, 22.450, 'girl/ssml_fast', 'near', 0.0, 0.06),
    ('L11', 'Энтузиаст', 'aidar', 'L11.wav', 3477, 24.572, 'enthusiast/ssml_fast+atempo1.100+nudge0.077', 'near', 0.0, 0.10),
    ('L09', 'Девушка', 'baya', 'L09.wav', 2754, 28.200, 'girl/ssml_fast', 'warm', 0.5, 0.0),
    ('L10a', 'Энтузиаст', 'aidar', 'L10a.wav', 948, 31.050, 'ssml_fast', 'near', -5.0, -0.12),
    ('L10b', 'Педант', 'eugene', 'L10b.wav', 825, 31.070, 'plain', 'near', -5.5, -0.34),
    ('L10c', 'Спокойный', 'aidar', 'L10c.wav', 947, 31.090, 'ssml_fast+pitch-2st', 'near', -5.0, 0.18),
    ('L10d', 'Гарнитура', 'eugene', 'L10d.wav', 817, 31.110, 'pitch+1.5st', 'near', -5.5, 0.36),
]
PRESET = {
    'near': {'hp': (85, 2), 'lp': (14500, 2), 'eq': [(230, -1.5, 0.9), (3200, 1.2, 0.9)], 'drive': 1.05, 'room': 'office', 'wet_db': -23},
    'warm': {'hp': (80, 2), 'lp': (15000, 2), 'eq': [(190, 1.0, 0.8), (3000, 1.0, 0.8)], 'drive': 1.05, 'room': 'office', 'wet_db': -21},
    'ai': {'hp': (190, 2), 'lp': (7200, 2), 'eq': [(420, -1.5, 0.9), (2300, 2.0, 0.8)], 'drive': 1.12, 'room': 'small', 'wet_db': -16},
}

STEP = 0.29375
ONSET = [0, 1.5, 2, 3, 4, 5.5, 6, 7]
LEN = [1.35, 0.45, 0.9, 0.9, 1.35, 0.45, 0.9, 1.0]
MOTIF = [74, 78, 76, 79, 78, 74, 73, 74]
INVERSION = [66, 62, 64, 61, 62, 66, 67, 66]
BASS = [(0, 38), (2, 33), (4, 38), (6, 33), (7, 38)]
CHORD_BY_ONSET = ['D', 'D', 'A', 'A7', 'D', 'D', 'A7', 'D']
# v2 arrangement (deltas H): same motif/inversion/instruments/levels as v1, re-timed:
#   0.400 opening statement (v1 intro section), 2.750 pizzicato answer (one repeat, normal tempo),
#   sparse thinning pizzicato 5.45/5.90, clean stop 6.25;
#   20.000 inverted motif (v1 15.500 +4.5), 22.350 lift (v1 17.850 +4.5), snap 24.1125 -> 24.100;
#   24.700 original motif alone (celesta + light bass), repeats at 27.050 (truncated to fill to 28.10);
#   28.200 full ensemble phrase A (v1 section 4), 30.600 phrase B (v1 section 5, onsets 0-4);
#   32.050 final chord.
OPEN_ANSWER_START = 2.750
OPEN_SPARSE = [(5.450, 74, -7.0), (5.900, 73, -8.0)]
LOW_PIZZ = (12.300, 45, 'pizz', -3, 0.12)  # A2, own event, not muted by INTRO_STOP
FINAL_CHORD = {
    't': 32.050,
    'notes': [(38, 'bass', 0), (45, 'pizz', -4), (54, 'pizz', -4), (62, 'pizz', -3),
              (66, 'celesta', -4), (69, 'celesta', -4), (74, 'celesta', -1),
              (78, 'celesta', -3), (86, 'celesta', -6)],
    'roll_s': 0.012,
    'bell_db': -6,
}
SPECIAL_TIMES = (24.100, 24.700, 28.200, 32.050)  # no jitter
SNAP_FROM, SNAP_TO = 24.1125, 24.100

INSTR = {
    'celesta': {'attack_ms': 2, 'hammer': 'noise BP 2500–5500, exp(-t/.006), -28 dB',
                'level_db': -19, 'pan': -0.16, 'send_db': -12, 'max_s': 2.2},
    'pizz': {'attack_ms': 3, 'pluck': 'noise BP 700–2600, exp(-t/.010), -20 dB', 'lp': 4200,
             'level_db': -18, 'pan': 0.18, 'send_db': -15, 'max_s': 1.0},
    'bass': {'attack_ms': 8, 'pluck': 'noise BP 180–700, exp(-t/.018), -24 dB', 'lp': 1500,
             'level_db': -18, 'pan': 0.0, 'send_db': -24, 'max_s': 1.3},
    'bell': {'level_db': -30, 'pan': 0.28, 'send_db': -14, 'max_s': 0.5},
}

SFX = [
    (0.250, 'key1', 'key(1.00)', 0.055, -30, 0.03), (0.450, 'key2', 'key(0.94)', 0.055, -32, -0.02),
    (3.450, 'send1', 'send()', 0.140, -22, 0.06),
    (5.850, 'paper_rev', 'paper(285,135) reversed', 0.260, -22, 0.0),
    (6.300, 'fold1', 'paper(520,250)', 0.260, -17, -0.18), (6.550, 'fold2', 'paper(430,205)', 0.250, -17, 0.16), (6.800, 'fold3', 'paper(350,170)', 0.240, -18, -0.08), (7.050, 'fold4', 'paper(285,135)', 0.260, -16, 0.0),
    (6.430, 'glass1', 'glass(2310)', 0.280, -31, -0.28), (6.690, 'glass2', 'glass(2780)', 0.260, -32, 0.24), (6.940, 'glass3', 'glass(2070)', 0.280, -31, 0.10), (7.210, 'glass4', 'glass(2530)', 0.320, -30, -0.12), (7.380, 'glass5', 'glass(3010)', 0.260, -34, 0.18),
    (9.800, 'ornament', 'glass(1870)', 0.220, -34, 0.12),
    (14.100, 'send2', 'send()', 0.140, -22, 0.02),
    (14.850, 'rumble', 'rumble()', 2.150, -20, 0.0), (15.250, 'creak', 'creak()', 1.560, -20, -0.10), (15.300, 'sweep', 'sweep()', 1.550, -24, 0.0),
    (16.850, 'thud', 'thud()', 0.420, -11, 0.0), (17.050, 'bounce1', 'fruit(155)', 0.180, -18, -0.18), (17.310, 'bounce2', 'fruit(190)', 0.110, -29, -0.20),
    (18.300, 'tick1', 'tick(1250)', 0.045, -28, -0.30), (18.750, 'tick2', 'tick(1580)', 0.055, -26, -0.30),
    (19.200, 'tick3', 'tick(1250)', 0.045, -28, -0.30), (19.650, 'tick4', 'tick(1580)', 0.055, -26, -0.30),
    (24.100, 'star', 'star()', 1.600, -15, 0.0), (24.200, 'shimmer', 'shimmer()', 1.100, -27, 0.0),
]
# v1 typing keys shifted +4.00 (picture typing 12.60-13.60)
TYPING = {'times': [12.61, 12.70, 12.80, 12.88, 13.00, 13.08, 13.18, 13.29, 13.40, 13.48, 13.58],
          'recipe': 'key(k)', 'k': [1, .95, 1.04, .98, 1.02, .93, 1, .97, 1.05, .96, 1],
          'peak_db': -33, 'pan': -0.02}
# code-typing bursts (deltas H): 0.35 s each, 8-10 soft v1 keys, slightly irregular, ~8 dB below v1 keys
TYPING_BURSTS = {'starts': [3.70, 4.15, 4.60, 5.05], 'span': 0.35, 'key_dur': 0.055,
                 'peak_db': -41, 'pan': -0.02, 'n_keys': (8, 10),
                 'gap_s': (0.028, 0.050), 'k': (0.94, 1.06)}

BUS_DB = {'voice': 0.0, 'music': 0.0, 'sfx': 0.0, 'room': 0.0}
BUS_WIDTH = {'voice': 1.0, 'music': 1.0, 'sfx': 0.9}
DUCK = {
    'music': {'db': -6.0, 'attack': 0.070, 'release': 0.220, 'pre': 0.050, 'finale_db': -5.0, 'shout_db': -3.5},
    'sfx': {'db': -2.0, 'attack': 0.040, 'release': 0.120, 'exclude': ['fold1', 'thud', 'star']},
    'room': {'db': -2.0, 'attack': 0.080, 'release': 0.250},
}
# v2 per-voice music duck depths: L06 -4 dB, L11 ~-5 dB, L09 as v1 finale (-5 dB), L10a-d shout (-3.5 dB)
MUSIC_DUCK_OVERRIDE = {'L06': -4.0, 'L11': -5.0, 'L09': -5.0}


# ----------------------------------------------------------------------------
# Generic helpers
# ----------------------------------------------------------------------------
def db2lin(db):
    return 10.0 ** (np.asarray(db, dtype=np.float64) / 20.0)


def lin2db(x):
    return 20.0 * np.log10(np.maximum(np.asarray(x, dtype=np.float64), 1e-30))


def pan_gains(p):
    a = (p + 1.0) * math.pi / 4.0
    return math.cos(a), math.sin(a)


def pan_mono(x, p):
    l, r = pan_gains(p)
    return np.stack([x * l, x * r], axis=1)


def bp_sos(lo, hi, order=2):
    return signal.butter(order, [lo, hi], btype='bandpass', fs=SR, output='sos')


def lp_sos(fc, order=2):
    return signal.butter(order, fc, btype='lowpass', fs=SR, output='sos')


def hp_sos(fc, order=2):
    return signal.butter(order, fc, btype='highpass', fs=SR, output='sos')


def peaking_sos(f0, gain_db, Q):
    """RBJ peaking EQ biquad as an sos row."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * f0 / SR
    al = math.sin(w0) / (2.0 * Q)
    cw = math.cos(w0)
    b0, b1, b2 = 1.0 + al * A, -2.0 * cw, 1.0 - al * A
    a0, a1, a2 = 1.0 + al / A, -2.0 * cw, 1.0 - al / A
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def low_shelf_sos(f0, gain_db, slope=0.9):
    """RBJ low shelf (used only if the thud makes the limiter work too hard)."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * f0 / SR
    cw, sw = math.cos(w0), math.sin(w0)
    al = sw / 2.0 * math.sqrt((A + 1.0 / A) * (1.0 / slope - 1.0) + 2.0)
    sq = 2.0 * math.sqrt(A) * al
    b0 = A * ((A + 1) - (A - 1) * cw + sq)
    b1 = 2 * A * ((A - 1) - (A + 1) * cw)
    b2 = A * ((A + 1) - (A - 1) * cw - sq)
    a0 = (A + 1) + (A - 1) * cw + sq
    a1 = -2 * ((A - 1) + (A + 1) * cw)
    a2 = (A + 1) + (A - 1) * cw - sq
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def attack_env(t, a):
    return 0.5 * (1.0 - np.cos(np.pi * np.clip(t / a, 0.0, 1.0)))


def cosine_up(t, t0, t1):
    """0 -> 1 raised-cosine over [t0, t1] (vectorised)."""
    u = np.clip((t - t0) / (t1 - t0), 0.0, 1.0)
    return 0.5 * (1.0 - np.cos(np.pi * u))


def cosine_down(t, t0, t1):
    u = np.clip((t - t0) / (t1 - t0), 0.0, 1.0)
    return 0.5 * (1.0 + np.cos(np.pi * u))


def smoothstep(u):
    u = np.clip(u, 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def S_step(u, a, b):
    return smoothstep((u - a) / (b - a))


def exp_glide(f0, f1, T, t):
    return f0 * (f1 / f0) ** np.clip(t / T, 0.0, 1.0)


def phase_from_f(f, dt):
    ph = np.zeros_like(f)
    if len(f) > 1:
        ph[1:] = np.cumsum(0.5 * (f[1:] + f[:-1]) * dt)
    return 2.0 * np.pi * ph


def noise_bp(rng, n, lo, hi, order=2, rms=1.0):
    x = rng.standard_normal(n)
    x = signal.sosfilt(bp_sos(lo, hi, order), x)
    s = np.std(x)
    return x * (rms / s) if s > 0 else x


def noise_lp(rng, n, fc, order=2, rms=1.0):
    x = rng.standard_normal(n)
    x = signal.sosfilt(lp_sos(fc, order), x)
    s = np.std(x)
    return x * (rms / s) if s > 0 else x


def noise_hp(rng, n, fc, order=2, rms=1.0, hp_then_lp=None):
    x = rng.standard_normal(n)
    x = signal.sosfilt(hp_sos(fc, order), x)
    if hp_then_lp is not None:
        x = signal.sosfilt(lp_sos(hp_then_lp, order), x)
    s = np.std(x)
    return x * (rms / s) if s > 0 else x


def pink_noise(rng, n):
    w = rng.standard_normal(n)
    W = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    shape = 1.0 / np.sqrt(np.maximum(f, 20.0))
    shape[0] = 0.0
    out = np.fft.irfft(W * shape, n=n)
    return out / np.std(out)


def add_at(buf, start_sample, x, gain=1.0):
    """Add x (mono 1D or stereo (m,2)) into buf (N,2) at start_sample."""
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


def tv_bandpass(x, centres, Q):
    """Time-varying RBJ bandpass (constant 0 dB peak), per-sample biquad loop."""
    y = np.zeros_like(x)
    x1 = x2 = y1 = y2 = 0.0
    for i in range(len(x)):
        w0 = 2.0 * math.pi * centres[i] / SR
        cw = math.cos(w0)
        al = math.sin(w0) / (2.0 * Q)
        a0 = 1.0 + al
        a1 = -2.0 * cw
        a2 = 1.0 - al
        b0 = al
        b2 = -al
        xn = x[i]
        yn = (b0 * xn + b2 * x2 - a1 * y1 - a2 * y2) / a0
        y[i] = yn
        x2, x1 = x1, xn
        y2, y1 = y1, yn
    return y


# ----------------------------------------------------------------------------
# Reverb impulse responses
# ----------------------------------------------------------------------------
def build_ir(kind):
    if kind == 'music':
        rng = np.random.default_rng(SEED + 120)
        n = int(round(1.10 * SR)) + 1
        t = np.arange(n) / SR
        ir = np.zeros((n, 2))
        mask = (t >= 0.02) & (t <= 1.10)
        dec = np.where(mask, np.exp(-6.91 * t / 0.95), 0.0)
        for ch in range(2):
            nz = rng.standard_normal(n) * dec
            nz = signal.sosfilt(hp_sos(220, 2), nz)
            nz = signal.sosfilt(lp_sos(6200, 2), nz)
            ir[:, ch] = nz
        ir /= math.sqrt(float(np.sum(ir ** 2)))
        return ir
    rng = np.random.default_rng(SEED + (100 if kind == 'small' else 101))
    if kind == 'small':
        taps = {'L': [(5.3, .55), (9.1, .38), (15.7, .24)], 'R': [(6.7, .52), (11.3, .35), (18.1, .22)]}
        t0, t1, tau, lp = 0.02, 0.18, 0.16, 5200
    else:
        taps = {'L': [(9.7, .40), (17.9, .25), (29.3, .16)], 'R': [(12.1, .38), (21.1, .23), (33.7, .15)]}
        t0, t1, tau, lp = 0.03, 0.38, 0.34, 4600
    n = int(round(t1 * SR)) + 1
    t = np.arange(n) / SR
    ir = np.zeros((n, 2))
    mask = (t >= t0) & (t <= t1)
    dec = np.where(mask, np.exp(-6.91 * t / tau), 0.0)
    for ch, key in enumerate(('L', 'R')):
        tapbuf = np.zeros(n)
        for ms, g in taps[key]:
            idx = int(round(ms * 1e-3 * SR))
            if idx < n:
                tapbuf[idx] += g
        nz = signal.sosfilt(lp_sos(lp, 2), rng.standard_normal(n) * dec)
        e_tap = float(np.sum(tapbuf ** 2))
        e_tail = float(np.sum(nz ** 2))
        if e_tail > 0:
            nz *= math.sqrt(e_tap / e_tail)  # tail energy balanced with early taps
        ir[:, ch] = tapbuf + nz
    ir /= math.sqrt(float(np.sum(ir ** 2)))
    return ir


# ----------------------------------------------------------------------------
# Music instruments
# ----------------------------------------------------------------------------
def _celesta_tone(f, n, decay_mul=1.0):
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) * np.exp(-t / (0.85 * decay_mul))
            + 0.28 * np.sin(2 * np.pi * 2.01 * f * t) * np.exp(-t / (0.40 * decay_mul))
            + 0.20 * np.sin(2 * np.pi * 4.03 * f * t) * np.exp(-t / (0.16 * decay_mul))
            + 0.05 * np.sin(2 * np.pi * 6.9 * f * t) * np.exp(-t / (0.05 * decay_mul)))


def render_note(instr, midi, rng, decay_mul=1.0, dur_s=None):
    """Render one peak-normalised note (unit peak) for instrument `instr`."""
    f = 440.0 * 2.0 ** ((midi - 69) / 12.0)
    p = INSTR[instr]
    T = float(dur_s) if dur_s is not None else p['max_s']
    n = max(1, int(round(T * SR)))
    t = np.arange(n) / SR
    if instr == 'celesta':
        y = _celesta_tone(f, n, decay_mul) * attack_env(t, p['attack_ms'] * 1e-3)
        ham = noise_bp(rng, n, 2500, 5500, 2) * np.exp(-t / 0.006)
        y = y + db2lin(-28.0) * ham
    elif instr == 'pizz':
        y = np.zeros(n)
        for k in range(1, 10):
            y += (k ** -1.25) * np.sin(2 * np.pi * k * f * math.sqrt(1 + 0.00012 * k * k) * t) * np.exp(-t * (3.6 + 1.25 * k))
        y *= attack_env(t, p['attack_ms'] * 1e-3)
        pl = noise_bp(rng, n, 700, 2600, 2) * np.exp(-t / 0.010)
        y = y + db2lin(-20.0) * pl
        y = signal.sosfilt(lp_sos(4200, 2), y)
    elif instr == 'bass':
        amps = [1.0, 0.62, 0.34, 0.18, 0.09, 0.05]
        y = np.zeros(n)
        for k in range(1, 7):
            y += amps[k - 1] * np.sin(2 * np.pi * k * f * t) * np.exp(-t * (2.1 + 0.8 * k))
        y *= attack_env(t, p['attack_ms'] * 1e-3)
        pl = noise_bp(rng, n, 180, 700, 2) * np.exp(-t / 0.018)
        y = y + db2lin(-24.0) * pl
        y = signal.sosfilt(lp_sos(1500, 2), y)
    elif instr == 'bell':
        nzz = signal.sosfilt(hp_sos(6200, 2), rng.standard_normal(n))
        s = np.std(nzz)
        nzz = nzz / s if s > 0 else nzz
        y = nzz * (1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.075)
        for hf in (5230.0, 6410.0, 7870.0, 9320.0):
            y += 0.22 * np.sin(2 * np.pi * hf * t) * np.exp(-t / 0.16)
    else:
        raise ValueError(instr)
    pk = float(np.max(np.abs(y)))
    if pk > 0:
        y = y / pk
    return y


def add_music_note(bus_dry, bus_wet, music_ir, t_nominal, instr, midi, abs_level_db,
                   pan, send_db, rng, start_sample=None, jitter_time=0.0, jitter_level=0.0,
                   decay_mul=1.0):
    y = render_note(instr, midi, rng, decay_mul=decay_mul)
    g = db2lin(abs_level_db + jitter_level)
    t = t_nominal + jitter_time
    s = int(round(t * SR)) if start_sample is None else int(start_sample)
    add_at(bus_dry, s, pan_mono(y, pan), g)
    if send_db > -90:
        wl = fftconvolve(y, music_ir[:, 0], mode='full')
        wr = fftconvolve(y, music_ir[:, 1], mode='full')
        add_at(bus_wet, s, np.stack([wl, wr], axis=1), g * db2lin(send_db))


def build_music(music_ir, log):
    """v2 music arrangement (deltas H): same instruments/levels as v1, re-timed."""
    dry = np.zeros((N, 2))
    wet = np.zeros((N, 2))
    low_dry = np.zeros((N, 2))
    low_wet = np.zeros((N, 2))
    rng = np.random.default_rng(SEED + 9000)  # event jitter
    nrng = np.random.default_rng(SEED + 9001)  # noise sources (hammer/pluck)

    def jitter_for(t):
        if any(abs(t - s) < 1e-6 for s in SPECIAL_TIMES):
            return 0.0, 0.0
        return float(rng.uniform(-0.004, 0.004)), float(rng.uniform(-0.7, 0.7))

    def event(t, instr, midi, rel_db, pan=None):
        if abs(t - SNAP_FROM) < 1e-6:
            t = SNAP_TO
        dt, dl = jitter_for(t)
        abs_db = INSTR[instr]['level_db'] + rel_db
        pn = INSTR[instr]['pan'] if pan is None else pan
        add_music_note(dry, wet, music_ir, t, instr, midi, abs_db, pn,
                       INSTR[instr]['send_db'], nrng, jitter_time=dt, jitter_level=dl)

    def phrase(start, instruments, onsets=None, bass_rel=None, bass_steps=None,
               bass_skip_before=None, bells=(), bell_material='MOTIF'):
        """instruments: list of (base, transpose, pset, rel_db)."""
        if onsets is None:
            onsets = list(range(8))
        for instr, transpose, pset, rel_db in instruments:
            pitches = MOTIF if pset == 'MOTIF' else INVERSION
            for i in onsets:
                event(start + ONSET[i] * STEP, instr, pitches[i] + transpose, rel_db)
        if bass_rel is not None:
            for step, midi in BASS:
                if bass_steps is not None and step not in bass_steps:
                    continue
                t = start + step * STEP
                if bass_skip_before is not None and t < bass_skip_before - 1e-9:
                    continue
                event(t, 'bass', midi, bass_rel)
        bp = MOTIF if bell_material == 'MOTIF' else [m + 12 for m in INVERSION]
        for i, rel_db in bells:
            event(start + ONSET[i] * STEP, 'bell', bp[i], rel_db)

    # --- opening: 0.400 v1 opening statement (celesta onsets 0-4, pizz all 8, bells steps 0,4 -8 dB) ---
    for i in range(8):
        t = 0.400 + ONSET[i] * STEP
        if i <= 4:
            event(t, 'celesta', MOTIF[i], -2.0)
        event(t, 'pizz', MOTIF[i], -5.0)
    for i in (0, 4):
        event(0.400 + ONSET[i] * STEP, 'bell', MOTIF[i], -8.0)
    # 2.750 pizzicato answer: one repeat of the motif at normal tempo, no celesta/bells
    phrase(OPEN_ANSWER_START, [('pizz', 0, 'MOTIF', -5.0)], bell_material='MOTIF')
    # thinning tail (sparse pizzicato before the clean stop at 6.25)
    for tt, midi, rel in OPEN_SPARSE:
        event(tt, 'pizz', midi, rel)
    # --- 20.000 inverted motif (v1 section 2, +4.5): no bass before 20.85, then BASS -5; no bells ---
    phrase(20.000, [('pizz', 0, 'INVERSION', -7.0), ('celesta', 0, 'INVERSION', -10.0)],
           bass_rel=-5.0, bass_skip_before=20.850, bell_material='INVERSION')
    # --- 22.350 lift (v1 section 3, +4.5): BASS -3; bells steps 0,2,4,6 -14..-8; onset 6 snaps to 24.100 ---
    phrase(22.350, [('pizz', 0, 'INVERSION', -3.0), ('celesta', 0, 'INVERSION', -4.0),
                    ('celesta', 12, 'INVERSION', -10.0)],
           bass_rel=-3.0, bells=[(0, -14.0), (2, -12.0), (4, -10.0), (6, -8.0)],
           bell_material='INVERSION')
    # --- 24.700 original motif alone (celesta + light bass), repeated to fill to 28.10 ---
    phrase(24.700, [('celesta', 0, 'MOTIF', 0.0)], bass_rel=-4.0, bell_material='MOTIF')
    phrase(27.050, [('celesta', 0, 'MOTIF', 0.0)], onsets=[0, 1, 2, 3],
           bass_rel=-4.0, bass_steps=[0, 2], bell_material='MOTIF')
    # --- 28.200 full ensemble phrase A (v1 section 4): BASS -1; bells even steps -7 ---
    phrase(28.200, [('celesta', 0, 'MOTIF', 0.0), ('pizz', 0, 'INVERSION', -1.0),
                    ('celesta', 0, 'INVERSION', -7.0)],
           bass_rel=-1.0, bells=[(0, -7.0), (2, -7.0), (4, -7.0), (6, -7.0)],
           bell_material='MOTIF')
    # --- 30.600 phrase B (v1 section 5, fullest; onsets 0-4 to land before the final chord) ---
    phrase(30.600, [('celesta', 0, 'MOTIF', 1.0), ('celesta', 12, 'MOTIF', -9.0),
                    ('pizz', 0, 'INVERSION', 0.0), ('celesta', 0, 'INVERSION', -5.0)],
           onsets=[0, 1, 2, 3, 4], bass_rel=0.0, bass_steps=[0, 2, 4],
           bells=[(0, -9.0), (1, -9.0), (2, -9.0), (3, -9.0), (4, -9.0)],
           bell_material='MOTIF')

    # ---- LOW_PIZZ (own event at 12.300, not muted by INTRO_STOP) ----
    lt, lmidi, linstr, lrel, lpan = LOW_PIZZ
    dt, dl = jitter_for(lt)
    add_music_note(low_dry, low_wet, music_ir, lt, linstr, lmidi, INSTR[linstr]['level_db'] + lrel,
                   lpan, INSTR[linstr]['send_db'], nrng, jitter_time=dt, jitter_level=dl)

    # ---- FINAL_CHORD at 32.050 (no jitter) ----
    fc = FINAL_CHORD
    for k, (midi, instr, rel_db) in enumerate(fc['notes']):
        t = fc['t'] + k * fc['roll_s']
        add_music_note(dry, wet, music_ir, t, instr, midi, INSTR[instr]['level_db'] + rel_db,
                       INSTR[instr]['pan'], INSTR[instr]['send_db'], nrng)
    add_music_note(dry, wet, music_ir, fc['t'], 'bell', 86, INSTR['bell']['level_db'] + fc['bell_db'],
                   INSTR['bell']['pan'], INSTR['bell']['send_db'], nrng)

    log['music_events'] = 'v2 arrangement rendered (opening+answer+thinning, inverted motif+lift, greeting 1+2, final chord)'
    return dry, wet, low_dry, low_wet


# ----------------------------------------------------------------------------
# SFX recipes
# ----------------------------------------------------------------------------
def rec_key(rng, dur, k=1.0):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    y = noise_bp(rng, n, 900 * k, 3800 * k) * np.exp(-t / 0.007)
    y += 0.55 * np.sin(2 * np.pi * 185 * k * t) * np.exp(-t / 0.014)
    y *= attack_env(t, 0.001)
    # quiet release click at +0.034, -9 dB
    rel = noise_bp(rng, n, 900 * k, 3800 * k) * np.exp(-np.maximum(t - 0.034, 0.0) / 0.003) * (t >= 0.034)
    y += db2lin(-9.0) * rel
    return y


def rec_send(rng, dur):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    y = rec_key(rng, dur, 1.08)
    y = y + 0.34 * np.sin(2 * np.pi * (620.0 * t + 900.0 * t * t)) * np.exp(-t / 0.045)
    return y


def rec_paper(rng, dur, f0, f1):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    # time-varying BP noise, centre exponential f0*4 -> f1*4 over 0.16 s
    c0, c1 = f0 * 4.0, f1 * 4.0
    centres = exp_glide(c0, c1, 0.16, t)
    nz = tv_bandpass(rng.standard_normal(n), centres, 0.8)
    nz = nz / (np.std(nz) + 1e-12)
    env = np.sin(np.pi * np.clip(t / 0.19, 0.0, 1.0)) ** 0.7
    y = nz * env
    # sine glide f0 -> f1
    fg = exp_glide(f0, f1, 0.16, t)
    y = y + 0.55 * np.sin(phase_from_f(fg, 1.0 / SR)) * np.exp(-t / 0.070)
    # 6 seeded 3 ms paper crackles
    for _ in range(6):
        tc = float(rng.uniform(0.010, dur - 0.030))
        glen = int(0.020 * SR)
        tg = np.arange(glen) / SR
        gc = rng.uniform(0.3, 0.7)
        cr = noise_bp(rng, glen, 2000, 6000) * np.exp(-tg / 0.003) * attack_env(tg, 0.0003)
        s = int(round(tc * SR))
        m = min(glen, n - s)
        if m > 0:
            y[s:s + m] += gc * cr[:m]
    return y


def rec_glass(rng, dur, f):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    y = (np.sin(2 * np.pi * f * t) * np.exp(-t / 0.085)
         + 0.45 * np.sin(2 * np.pi * 2.71 * f * t) * np.exp(-t / 0.042)
         + 0.18 * np.sin(2 * np.pi * 5.13 * f * t) * np.exp(-t / 0.020))
    return y * attack_env(t, 0.001)


def rec_rumble(rng, dur):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    x = signal.sosfilt(hp_sos(28, 2), x)
    x = signal.sosfilt(lp_sos(95, 2), x)
    x /= np.std(x) + 1e-12
    y = x + 0.30 * np.sin(2 * np.pi * 43.0 * t)
    env = np.zeros(n)
    env = np.where(t < 0.40, smoothstep(t / 0.40) * 0.28, env)
    m2 = (t >= 0.40) & (t < 1.20)
    env[m2] = 0.28 + 0.72 * smoothstep((t[m2] - 0.40) / 0.80)
    m3 = (t >= 1.20) & (t < 1.75)
    env[m3] = 1.0
    m4 = t >= 1.75
    env[m4] = cosine_down(t[m4], 1.75, 2.15)
    trem = 1.0 + 0.07 * np.sin(2 * np.pi * 5.0 * t)
    return y * env * trem


def rec_creak(rng, dur):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    y = np.zeros(n)
    turn0, turn1 = 15.25, 16.85  # v2 turn window (v1 11.25-12.85 + 4.00)
    q = np.sort(rng.uniform(0.0, 1.0, 18))
    times = turn0 + (turn1 - turn0) * (3 * q ** 2 - 2 * q ** 3) - 15.25  # relative to cue start 15.25
    for tg0 in times:
        tg0 = float(np.clip(tg0, 0.0, dur - 0.01))
        pf = rng.uniform(0.93, 1.07)
        tau = rng.uniform(0.025, 0.060)
        amp = rng.uniform(0.6, 1.0)
        glen = int(min(dur - tg0, tau * 6.0) * SR)
        if glen <= 8:
            continue
        tgg = np.arange(glen) / SR
        g = np.zeros(glen)
        for fq in (230.0, 347.0, 611.0, 890.0):
            g += np.sin(2 * np.pi * fq * pf * tgg + 0.0) * np.exp(-tgg / tau)
        nz = noise_bp(rng, glen, 280, 1100) * np.exp(-tgg / tau) * 0.35
        g = (g + nz) * attack_env(tgg, 0.002) * amp
        s = int(round(tg0 * SR))
        m = min(glen, n - s)
        if m > 0:
            y[s:s + m] += g[:m]
    u = t / dur
    env = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 0.6
    return y * env


def rec_sweep(rng, dur):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    u = t / dur
    T = dur
    f1 = exp_glide(92.0, 230.0, T, t)
    f2 = exp_glide(138.0, 345.0, T, t)
    t1 = np.sin(phase_from_f(f1, 1.0 / SR))
    t2 = np.sin(phase_from_f(f2, 1.0 / SR)) * db2lin(-9.0)
    centres = exp_glide(260.0, 1100.0, T, t)
    nz = tv_bandpass(rng.standard_normal(n), centres, 0.7)
    nz = nz / (np.std(nz) + 1e-12) * db2lin(-8.0)
    env = (u ** 0.7) * (1.0 - S_step(u, 0.88, 1.0))
    return (t1 + t2 + nz) * env


def rec_thud(rng, dur):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    fg = exp_glide(72.0, 43.0, dur, t)
    y = np.sin(phase_from_f(fg, 1.0 / SR)) * np.exp(-t / 0.105)
    y += 0.32 * noise_lp(rng, n, 420) * np.exp(-t / 0.040)
    y += 0.16 * np.sin(2 * np.pi * 128.0 * t) * np.exp(-t / 0.055)
    return y * attack_env(t, 0.004)


def rec_fruit(rng, dur, f):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    fg = exp_glide(f, 0.72 * f, 0.045, t)
    y = np.sin(phase_from_f(fg, 1.0 / SR)) * np.exp(-t / 0.040)
    y += 0.25 * noise_lp(rng, n, 1400) * np.exp(-t / 0.012)
    return y * attack_env(t, 0.002)


def rec_tick(rng, dur, f):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.009)
    y += 0.20 * noise_bp(rng, n, 1500, 4500) * np.exp(-t / 0.004)
    return y * attack_env(t, 0.001)


def rec_star(rng, dur, music_ir):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    y = np.zeros(n)
    for midi, t0, g in ((81, 0.0, 1.0), (88, 0.018, 0.62), (93, 0.040, 0.38)):
        f = 440.0 * 2.0 ** ((midi - 69) / 12.0)
        nt = int(round((dur - t0) * SR))
        tt = np.arange(nt) / SR
        note = _celesta_tone(f, nt, decay_mul=1.25) * attack_env(tt, 0.002)
        ham = noise_bp(rng, nt, 2500, 5500) * np.exp(-tt / (0.006 * 1.25))
        note = note + db2lin(-28.0) * ham
        # the celesta note is peak-normalised to the tone's own level (not re-normalised per note)
        s = int(round(t0 * SR))
        m = min(nt, n - s)
        y[s:s + m] += g * note[:m]
    y += 0.10 * np.sin(2 * np.pi * 5274.0 * t) * np.exp(-t / 0.22)
    dry = pan_mono(y, 0.0)
    wl = fftconvolve(y, music_ir[:, 0], mode='full')[:n]
    wr = fftconvolve(y, music_ir[:, 1], mode='full')[:n]
    wet = np.stack([wl, wr], axis=1) * db2lin(-8.0)
    return dry + wet


def rec_shimmer(rng, dur):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    pitches = [86, 90, 93, 98, 102]
    for _ in range(22):
        midi = int(rng.choice(pitches))
        st = float(rng.uniform(0.0, 0.50))
        pan = float(rng.uniform(-0.45, 0.45))
        amp = float(rng.uniform(0.5, 1.0))
        f = 440.0 * 2.0 ** ((midi - 69) / 12.0)
        s = int(round(st * SR))
        m = n - s
        if m <= 0:
            continue
        tl = t[:m]
        env = attack_env(tl, 0.045) * np.exp(-tl / 0.28)
        tone = np.sin(2 * np.pi * f * tl) * env * amp
        out[s:] += pan_mono(tone, pan)
    out = signal.sosfilt(lp_sos(7000, 2), out, axis=0)
    return out


def normalise_peak_db(x, peak_db):
    pk = float(np.max(np.abs(x)))
    if pk > 0:
        x = x * (db2lin(peak_db) / pk)
    return x


def typing_burst_schedule():
    """Deterministic schedule of the 4 code-typing bursts (deltas H: 0.35 s, 8-10 keys, irregular)."""
    tb = TYPING_BURSTS
    out = []
    for b, t0 in enumerate(tb['starts']):
        rng = np.random.default_rng(SEED + 300 + b)
        nk = int(rng.integers(tb['n_keys'][0], tb['n_keys'][1] + 1))
        gaps = rng.uniform(tb['gap_s'][0], tb['gap_s'][1], nk - 1)
        max_start = tb['span'] - tb['key_dur']
        if gaps.sum() > max_start:
            gaps = gaps * (max_start / gaps.sum())
        kts = t0 + np.concatenate([[0.0], np.cumsum(gaps)])
        ks = rng.uniform(tb['k'][0], tb['k'][1], nk)
        out.append((b, [(float(tt), float(kk), j) for j, (tt, kk) in enumerate(zip(kts, ks))]))
    return out


def build_sfx(music_ir, log):
    bus = np.zeros((N, 2))
    for ci, (t, cid, recipe, dur, peak_db, pan) in enumerate(SFX):
        rng = np.random.default_rng(SEED + ci)
        rev = recipe.endswith(' reversed')
        r = recipe[:-len(' reversed')].strip() if rev else recipe
        name, args = r.split('(', 1)
        args = args.rstrip(')')
        argv = [float(a) for a in args.split(',') if a.strip()] if args.strip() else []
        if name == 'key':
            mono = rec_key(rng, dur, argv[0])
            st = pan_mono(mono, pan)
        elif name == 'send':
            mono = rec_send(rng, dur)
            st = pan_mono(mono, pan)
        elif name == 'paper':
            mono = rec_paper(rng, dur, argv[0], argv[1])
            if rev:
                mono = mono[::-1]
            st = pan_mono(mono, pan)
        elif name == 'glass':
            mono = rec_glass(rng, dur, argv[0])
            st = pan_mono(mono, pan)
        elif name == 'rumble':
            mono = rec_rumble(rng, dur)
            st = pan_mono(mono, pan)
        elif name == 'creak':
            mono = rec_creak(rng, dur)
            st = pan_mono(mono, pan)
        elif name == 'sweep':
            mono = rec_sweep(rng, dur)
            st = pan_mono(mono, pan)
        elif name == 'thud':
            mono = rec_thud(rng, dur)
            st = pan_mono(mono, pan)
        elif name == 'fruit':
            mono = rec_fruit(rng, dur, argv[0])
            st = pan_mono(mono, pan)
        elif name == 'tick':
            mono = rec_tick(rng, dur, argv[0])
            st = pan_mono(mono, pan)
        elif name == 'star':
            st = rec_star(rng, dur, music_ir)
        elif name == 'shimmer':
            st = rec_shimmer(rng, dur)
        else:
            raise ValueError(recipe)
        st = normalise_peak_db(st, peak_db)
        add_at(bus, int(round(t * SR)), st)
        log.setdefault('sfx', []).append((cid, t, dur, peak_db))

    # typing keys (v1 keys shifted +4.00)
    for i, (tt, kk) in enumerate(zip(TYPING['times'], TYPING['k'])):
        rng = np.random.default_rng(SEED + 100 + i)
        mono = rec_key(rng, 0.055, kk)
        st = pan_mono(mono, TYPING['pan'])
        st = normalise_peak_db(st, TYPING['peak_db'])
        add_at(bus, int(round(tt * SR)), st)
    # code-typing bursts (deltas H): 4 x 0.35 s, 8-10 soft keys, ~8 dB below v1 key level
    tb = TYPING_BURSTS
    for b, keys in typing_burst_schedule():
        for tt, kk, j in keys:
            krng = np.random.default_rng(SEED + 400 + 10 * b + j)
            mono = rec_key(krng, tb['key_dur'], kk)
            st = normalise_peak_db(pan_mono(mono, tb['pan']), tb['peak_db'])
            add_at(bus, int(round(tt * SR)), st)
        log.setdefault('typing_bursts', []).append([round(tt, 3) for tt, _, _ in keys])
    return bus


# ----------------------------------------------------------------------------
# Voices
# ----------------------------------------------------------------------------
def build_voice(voice_dir, irs, log):
    bus = np.zeros((N, 2))
    for vid, char, spk, wav, ms, start, proc, preset, gain_db, pan in VOICE:
        path = Path(voice_dir) / Path(wav).name
        x, fs = sf.read(str(path), dtype='float64', always_2d=False)
        if fs != SR:
            raise ValueError(f'{path}: sample rate {fs} != {SR}')
        if x.ndim > 1:
            x = x.mean(axis=1)
        p = PRESET[preset]
        y = signal.sosfilt(hp_sos(p['hp'][0], p['hp'][1]), x)
        y = signal.sosfilt(lp_sos(p['lp'][0], p['lp'][1]), y)
        for f0, g, q in p['eq']:
            y = signal.sosfilt(peaking_sos(f0, g, q), y)
        d = p['drive']
        y = np.tanh(d * y) / np.tanh(d)
        dry = pan_mono(y, pan)
        ir = irs[p['room']]
        m = len(y) + len(ir) - 1
        out = np.zeros((m, 2))
        out[:len(y)] += dry
        wl = fftconvolve(y, ir[:, 0], mode='full')
        wr = fftconvolve(y, ir[:, 1], mode='full')
        out[:len(wl), 0] += wl * db2lin(p['wet_db'])
        out[:len(wr), 1] += wr * db2lin(p['wet_db'])
        out *= db2lin(gain_db)
        add_at(bus, int(round(start * SR)), out)
        log.setdefault('voices', []).append((vid, start, len(x) / SR))
    return bus


# ----------------------------------------------------------------------------
# Envelopes
# ----------------------------------------------------------------------------
def make_duck(intervals, default_db, attack, release, pre=0.0):
    """intervals: list of (start, end, depth_db). Overlaps count once (deepest wins)."""
    t = np.arange(N) / SR
    g_db = np.zeros(N)
    for s, e, d in intervals:
        x = np.zeros(N)
        a0 = s - pre
        a1 = a0 + attack
        up = (t >= a0) & (t < a1)
        x[up] = 0.5 * (1.0 - np.cos(np.pi * (t[up] - a0) / max(attack, 1e-9)))
        hold = (t >= a1) & (t <= e)
        x[hold] = 1.0
        if e < a1:  # very short interval: triangle
            x[(t >= a0) & (t <= e)] = (t[(t >= a0) & (t <= e)] - a0) / max(e - a0, 1e-9)
        dn = (t > e) & (t < e + release)
        x[dn] = 0.5 * (1.0 + np.cos(np.pi * (t[dn] - e) / max(release, 1e-9)))
        g_db = np.minimum(g_db, d * x)
    return 10.0 ** (g_db / 20.0)


def voice_intervals():
    return [(v[5], v[5] + v[4] / 1000.0, v[0]) for v in VOICE]


def build_room_tone(log):
    rng = np.random.default_rng(SEED + 200)
    mid = pink_noise(rng, N)
    side = pink_noise(rng, N)
    sos_bp = signal.butter(2, [70.0, 1800.0], btype='bandpass', fs=SR, output='sos')
    mid = signal.sosfilt(sos_bp, mid)
    side = signal.sosfilt(sos_bp, side)
    st = np.stack([mid + 0.35 * side, mid - 0.35 * side], axis=1)
    rms = math.sqrt(float(np.mean(st ** 2)))
    st *= db2lin(-61.0) / rms
    t = np.arange(N) / SR
    # cosine in 0.225-0.600
    env = np.where(t < 0.225, 0.0, np.where(t < 0.600, cosine_up(t, 0.225, 0.600), 1.0))
    # v2: dip 4 dB inside 14.40-14.85 (v1 10.40-10.85 + 4.00; "near silence; low rumble begins at 14.85")
    dip = np.ones(N)
    m = (t >= 14.40) & (t <= 14.85)
    dip[m] = db2lin(-4.0)
    e1 = (t >= 14.40) & (t < 14.42)
    dip[e1] = 1.0 + (db2lin(-4.0) - 1.0) * cosine_up(t[e1], 14.40, 14.42)
    e2 = (t > 14.83) & (t <= 14.85)
    dip[e2] = db2lin(-4.0) + (1.0 - db2lin(-4.0)) * cosine_up(t[e2], 14.83, 14.85)
    # warm LP 1300 after 24.70 (cosine crossfade 24.70-24.95; v1 20.20 + 4.50)
    warm = signal.sosfilt(lp_sos(1300, 2), st, axis=0)
    w = np.zeros(N)
    mw = t >= 24.70
    w[mw] = cosine_up(t[mw], 24.70, 24.95)
    st = st * (1.0 - w[:, None]) + warm * w[:, None]
    # cosine out 32.25-32.80 (music END is 32.25-32.85)
    out = np.ones(N)
    mo = t >= 32.25
    out[mo] = cosine_down(t[mo], 32.25, 32.80)
    st *= (env * dip * out)[:, None]
    return st


# ----------------------------------------------------------------------------
# Measurement: BS.1770-4 integrated loudness + true peak
# ----------------------------------------------------------------------------
def k_weight(x):
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]
    a2 = [1.0, -1.99004745483398, 0.99007225036621]
    y = signal.lfilter(b1, a1, x, axis=0)
    y = signal.lfilter(b2, a2, y, axis=0)
    return y


def lufs_integrated(x):
    y = k_weight(x)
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
    return -0.691 + 10.0 * np.log10(np.mean(zs[g]))


def true_peak_db(x, os=4):
    up = signal.resample_poly(x, os, 1, axis=0)
    return float(lin2db(np.max(np.abs(up))))


# ----------------------------------------------------------------------------
# Lookahead limiter (stereo-linked, 4x oversampling, 4 ms lookahead, 80 ms release)
# ----------------------------------------------------------------------------
def limiter_gain(x, ceiling_db, look_ms=4.0, release_ms=80.0, os=4):
    ceil_lin = float(db2lin(ceiling_db))
    n = len(x)
    up = signal.resample_poly(x, os, 1, axis=0)
    pk = np.max(np.abs(up), axis=1)
    g_req = np.minimum(1.0, ceil_lin / np.maximum(pk, 1e-12))
    L = int(round(look_ms * 1e-3 * SR * os))  # 768 at 4x
    # future-looking sliding minimum over [i, i+L] (pad size to odd Lw=L+1)
    Lw = L + 1
    g_min = minimum_filter1d(g_req, size=Lw, mode='nearest', origin=Lw // 2)
    g_min = np.minimum(g_min, g_req)
    gb = g_min.reshape(-1, os).min(axis=1)
    # release smoothing at base rate
    alpha = 1.0 - math.exp(-1.0 / (release_ms * 1e-3 * SR))
    g_rel = np.empty(n, dtype=np.float64)
    s = 1.0
    gbl = gb.tolist()
    for i in range(n):
        gi = gbl[i]
        if gi < s:
            s = gi
        else:
            s = s + (1.0 - s) * alpha
            if s > gi:
                s = gi
        g_rel[i] = s
    # smooth attack/lookahead: causal-ish centred moving average over lookahead length
    Lb = int(round(look_ms * 1e-3 * SR))  # 192 samples = 4 ms
    box = np.ones(Lb) / Lb
    pad = Lb // 2
    g_pad = np.concatenate([np.full(pad, g_rel[0]), g_rel, np.full(Lb - pad - 1, g_rel[-1])])
    g_s = np.convolve(g_pad, box, mode='valid')
    if len(g_s) != n:
        g_s = g_s[:n] if len(g_s) > n else np.concatenate([g_s, np.full(n - len(g_s), g_s[-1])])
    return np.clip(g_s, 0.0, 1.0)


def limit(x, ceiling_db, look_ms=4.0, release_ms=80.0):
    ceil_lin = float(db2lin(ceiling_db))
    g = limiter_gain(x, ceiling_db, look_ms, release_ms)
    y = x * g[:, None]
    # guarantee true peak <= ceiling (inter-sample reconstruction)
    for _ in range(3):
        tp = true_peak_db(y)
        if tp <= ceiling_db + 1e-9:
            break
        y *= float(db2lin(ceiling_db - tp))
    return y, g


# ----------------------------------------------------------------------------
# Master
# ----------------------------------------------------------------------------
def master(mix, log, ceiling_db=-1.8):
    t = np.arange(N) / SR
    # Step 2: HP 22 Hz order 2
    y = signal.sosfilt(hp_sos(22, 2), mix, axis=0)
    # Step 3: start cosine fade 0.180-0.225
    sfade = np.zeros(N)
    sfade = np.where(t >= 0.225, 1.0, np.where(t >= 0.180, cosine_up(t, 0.180, 0.225), 0.0))
    y *= sfade[:, None]
    for a, b in ZERO:
        y[a:b] = 0.0

    # optional low shelf check: does the thud make the limiter reduce > 3 dB?
    thud_lo, thud_hi = int(16.85 * SR), int(17.42 * SR)
    l0 = lufs_integrated(y)
    y0 = y * db2lin(-16.0 - l0)
    g0 = limiter_gain(y0, ceiling_db)
    red_thud = float(-lin2db(np.min(g0[thud_lo:thud_hi])))
    log['prelimit_lufs'] = l0
    log['thud_reduction_db'] = red_thud
    shelf_applied = red_thud > 3.0
    log['low_shelf_applied'] = shelf_applied
    if shelf_applied:
        y = signal.sosfilt(low_shelf_sos(90, -1.0), y, axis=0)
        y[:ZERO[0][1]] = 0.0
        y[ZERO[1][0]:] = 0.0

    # Steps 4-6: static gain -> limiter -> trim loop
    gain = db2lin(-16.0 - lufs_integrated(y))
    best = None
    hist = []
    for p in range(6):
        xg = y * gain
        if p == 0:
            xg[:ZERO[0][1]] = 0.0
            xg[ZERO[1][0]:] = 0.0
        yl, g = limit(xg, ceiling_db)
        l = lufs_integrated(yl)
        tp = true_peak_db(yl)
        red = float(-lin2db(np.min(g)))
        hist.append({'pass': p, 'gain_db': float(lin2db(gain)), 'lufs': float(l), 'tp': float(tp), 'max_red_db': red})
        best = (yl, g, gain, l, tp)
        if abs(l - (-16.0)) <= 0.05 and tp <= -1.5:
            break
        if p >= 5:
            break
        gain *= db2lin(-16.0 - l)
    yl, g, gain, l, tp = best
    log['master_hist'] = hist
    log['final_lufs_pre'] = float(l)
    log['final_tp_pre'] = float(tp)
    log['final_gain_db'] = float(lin2db(gain))
    # reduction on speech windows
    speech_red = []
    for s, e in ((0.30, 1.714), (7.80, 10.277), (17.35, 19.269), (24.572, 28.049), (28.20, 30.954)):
        speech_red.append(float(-lin2db(np.min(g[int(s * SR):int(e * SR)]))))
    log['speech_reduction_db'] = speech_red
    return yl


def write_pcm24(path, y):
    # TPDF dither (1 LSB), deterministic; zero ranges left untouched
    rng = np.random.default_rng(SEED + 777)
    lsb = 1.0 / 8388608.0
    d = (rng.random((N, 2)) - rng.random((N, 2))) * lsb
    yd = y + d
    for a, b in ZERO:
        yd[a:b] = 0.0
    sf.write(str(path), yd, SR, subtype='PCM_24', format='WAV')
    # force ZERO ranges to integer 0 in the written file
    arr, fs = sf.read(str(path), dtype='int32', always_2d=True)
    for a, b in ZERO:
        arr[a:b, :] = 0
    sf.write(str(path), arr, fs, subtype='PCM_24', format='WAV')


# ----------------------------------------------------------------------------
# Main build
# ----------------------------------------------------------------------------
def build(voice_dir, out_wav, ceiling_db=-1.8):
    log = {}
    irs = {k: build_ir(k) for k in ('small', 'office', 'music')}
    t = np.arange(N) / SR

    # --- voices ---
    voice_bus = build_voice(voice_dir, irs, log)

    # --- music ---
    m_dry, m_wet, lp_dry, lp_wet = build_music(irs['music'], log)
    # INTRO_STOP v2: 1 until 6.19, cosine to 0 at 6.25 (clean stop); reopen 19.95-20.00 before 20.000 motif
    intro = np.ones(N)
    m1 = (t >= 6.19) & (t < 6.25)
    intro[m1] = cosine_down(t[m1], 6.19, 6.25)
    intro[(t >= 6.25) & (t < 19.95)] = 0.0
    m2 = (t >= 19.95) & (t < 20.00)
    intro[m2] = cosine_up(t[m2], 19.95, 20.00)
    # END v2: music dry+wet 1 until 32.25 (chord at 32.050), cosine^2 to 0 at 32.85; ZERO from 32.90
    end_m = np.ones(N)
    m3 = (t >= 32.25) & (t < 32.85)
    end_m[m3] = np.cos(0.5 * np.pi * (t[m3] - 32.25) / 0.60) ** 2
    end_m[t >= 32.85] = 0.0
    # DUCK music (v2: L06 -4 dB, L11 -5 dB, L09 -5 dB as v1 finale, L10a-d -3.5 dB)
    vint = voice_intervals()
    m_ints = []
    for s, e, vid in vint:
        if vid.startswith('L10'):
            d = DUCK['music']['shout_db']
        else:
            d = MUSIC_DUCK_OVERRIDE.get(vid, DUCK['music']['db'])
        m_ints.append((s, e, d))
    dup = DUCK['music']
    m_duck = make_duck(m_ints, dup['db'], dup['attack'], dup['release'], dup['pre'])
    music_bus = (m_dry + m_wet) * (intro * end_m * m_duck)[:, None]
    music_bus += (lp_dry + lp_wet) * (end_m * m_duck)[:, None]
    log['music_bus_peak_db'] = float(lin2db(np.max(np.abs(music_bus))))

    # --- sfx (no SPACE gate in v2; v1 gate window does not exist in the 33 s edit) ---
    sfx_bus = build_sfx(irs['music'], log)
    ex = DUCK['sfx']['exclude']
    s_ints = [(tt, tt + dd, DUCK['sfx']['db']) for (tt, cid, recipe, dd, pk, pan) in SFX if cid not in ex]
    for tt, kk in zip(TYPING['times'], TYPING['k']):
        s_ints.append((tt, tt + 0.055, DUCK['sfx']['db']))
    for b, keys in typing_burst_schedule():
        for tt, kk, j in keys:
            s_ints.append((tt, tt + TYPING_BURSTS['key_dur'], DUCK['sfx']['db']))
    sdu = DUCK['sfx']
    s_duck = make_duck(s_ints, sdu['db'], sdu['attack'], sdu['release'], 0.0)
    end_sv = np.where(t < 32.85, 1.0, 0.0)
    sfx_bus = sfx_bus * (s_duck * end_sv)[:, None]

    # --- room tone ---
    room_bus = build_room_tone(log)
    rdu = DUCK['room']
    r_duck = make_duck([(s, e, rdu['db']) for s, e, _ in vint], rdu['db'], rdu['attack'], rdu['release'], 0.0)
    room_bus = room_bus * r_duck[:, None]

    # --- buses: gain + width ---
    def width(x, w):
        if abs(w - 1.0) < 1e-12:
            return x
        mm = 0.5 * (x[:, 0] + x[:, 1])
        ss = 0.5 * (x[:, 0] - x[:, 1]) * w
        return np.stack([mm + ss, mm - ss], axis=1)

    voice_bus = width(voice_bus, BUS_WIDTH['voice']) * db2lin(BUS_DB['voice'])
    music_bus = width(music_bus, BUS_WIDTH['music']) * db2lin(BUS_DB['music'])
    sfx_bus = width(sfx_bus, BUS_WIDTH['sfx']) * db2lin(BUS_DB['sfx'])
    room_bus = room_bus * db2lin(BUS_DB['room'])
    voice_bus *= end_sv[:, None]  # voice (and sfx) exactly 0 after 32.85

    for nm, b in (('voice', voice_bus), ('music', music_bus), ('sfx', sfx_bus), ('room', room_bus)):
        log[f'bus_{nm}_rms_db'] = float(lin2db(math.sqrt(float(np.mean(b ** 2)))))
        log[f'bus_{nm}_peak_db'] = float(lin2db(np.max(np.abs(b))))

    mix = voice_bus + music_bus + sfx_bus + room_bus
    log['mix_rms_db'] = float(lin2db(math.sqrt(float(np.mean(mix ** 2)))))
    log['mix_peak_db'] = float(lin2db(np.max(np.abs(mix))))

    y = master(mix, log, ceiling_db=ceiling_db)
    out_wav = Path(out_wav)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    write_pcm24(out_wav, y)
    log['out'] = str(out_wav)
    return log


def main():
    here = Path(__file__).resolve().parent
    voice_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else here / 'voice'
    out_wav = Path(sys.argv[2]) if len(sys.argv) > 2 else here / 'mix.wav'
    ceiling_db = float(os.environ.get('CEIL_DBTP', '-1.8'))
    log = build(voice_dir, out_wav, ceiling_db=ceiling_db)
    for k in sorted(log):
        if k == 'sfx':
            print(f'{k}: {len(log[k])} cues')
        else:
            print(f'{k}: {log[k]}')


if __name__ == '__main__':
    main()
