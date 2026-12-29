#!/usr/bin/env python3
"""«Гадание на валенке» — soundtrack synth (music + foley + voices) -> 48 kHz stereo WAV.

Usage: python3 sound.py [voice_dir] [out_mix.wav]
Everything is synthesised with numpy/scipy; voices are the Silero v5_ru WAVs (L01..L06)
from the release archive valenok-voice.tar.gz (unpack its voice/ folder here).
"""
import sys, json, os
import numpy as np
from scipy import signal
import soundfile as sf

SR = 48000
DUR = 27.0
N = int(DUR * SR)
HERE = os.path.dirname(os.path.abspath(__file__))
VOICE_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'voice')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'valenok_mix.wav')

rng = np.random.default_rng(20260103)
L = np.zeros(N + SR * 2)
R = np.zeros(N + SR * 2)

# ---------- helpers ----------
def db(g): return 10.0 ** (g / 20.0)
def midi(m): return 440.0 * 2 ** ((m - 69) / 12.0)
def pan_gains(pan):
    pan = np.clip(pan, -1, 1)
    return np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)

def sos_filt(sig, kind, f, order=2, sr=SR):
    if isinstance(f, (list, tuple)):
        wn = [x / (sr / 2) for x in f]
    else:
        wn = f / (sr / 2)
    sos = signal.butter(order, wn, btype=kind, output='sos')
    return signal.sosfilt(sos, sig)

def env_ad(n, a=0.005, d=0.2, curve=1.0):
    e = np.ones(n)
    na = min(n, int(a * SR)); nd = min(n - na, int(d * SR))
    if na > 0: e[:na] = np.linspace(0, 1, na) ** 0.8
    if nd > 0: e[na:na + nd] = np.linspace(1, 0, nd) ** curve
    if na + nd < n: e[na + nd:] = 0
    return e

# ---------- instruments ----------
def pluck(freq, dur, bright=0.55, decay=0.9955, seed=1, pick=0.0):
    n = int(dur * SR)
    Nd = max(2, int(round(SR / freq)))
    r = np.random.default_rng(seed)
    exc = r.standard_normal(Nd)
    # excitation low-pass for brightness
    exc = signal.lfilter([bright, 1 - bright], [1.0], exc)
    exc -= exc.mean()
    buf = exc.copy()
    out = np.empty(n)
    idx = 0
    d = 0.5
    for i in range(n):
        v = buf[idx]
        out[i] = v
        nxt = buf[(idx + 1) % Nd]
        buf[idx] = decay * (d * v + (1 - d) * nxt)
        idx = (idx + 1) % Nd
    if pick > 0:
        pn = int(0.006 * SR)
        click = r.standard_normal(pn) * np.linspace(1, 0, pn) ** 2
        out[:pn] += click * pick * np.abs(out).max()
    # remove DC & fade end
    out = sos_filt(out, 'highpass', 60, 1)
    nf = min(n, int(0.02 * SR))
    out[-nf:] *= np.linspace(1, 0, nf)
    return out

def balalaika(freq, dur, bright=0.62, seed=1):
    """bright double-course plucked string"""
    a = pluck(freq, dur, bright, 0.9962, seed, pick=0.25)
    b = pluck(freq * 1.0025, dur, bright * 0.9, 0.9960, seed + 7, pick=0.15)
    mix = 0.62 * a + 0.38 * b
    # nasal mid emphasis
    mix = mix + 0.35 * sos_filt(mix, 'bandpass', [1100, 2600], 1)
    return mix

def accordion(freq, dur, attack=0.055, release=0.12, vib=0.0032, detune=0.0022, bright=1.0, seed=0, vib_rate=5.3):
    n = int(dur * SR)
    t = np.arange(n) / SR
    r = np.random.default_rng(seed + 99)
    vph = r.random() * 6.28
    v = 1 + vib * np.sin(2 * np.pi * vib_rate * t + vph) * np.clip(t / 0.22, 0, 1)
    ph0 = 2 * np.pi * freq * np.cumsum(v) / SR
    sig = np.zeros(n)
    weights = [1.0, 0.58, 0.36, 0.24, 0.15, 0.10, 0.07, 0.05, 0.035, 0.025]
    for k, w in enumerate(weights, start=1):
        if freq * k > 6500: break
        for det in (-detune, 0.0, detune):
            sig += w * np.sin(k * ph0 * (1 + det) + (k * 1.7 + det * 900))
    sig = sos_filt(sig, 'lowpass', min(5200, 2500 + 800 * bright), 2)
    sig = sos_filt(sig, 'highpass', 120, 1)
    e = np.ones(n); na = int(attack * SR); nr = int(release * SR)
    e[:na] = np.linspace(0, 1, na) ** 1.3
    e[-nr:] = np.linspace(1, 0, nr) ** 1.2
    sig *= e
    return sig / (np.abs(sig).max() + 1e-9)

def bass(freq, dur, decay=0.35):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t * 180)) * np.exp(-t / decay)
    s = np.sin(2 * np.pi * freq * t) + 0.32 * np.sin(2 * np.pi * 2 * freq * t + 0.4) + 0.12 * np.sin(2 * np.pi * 3 * freq * t)
    s *= env
    s[-int(0.01 * SR):] *= np.linspace(1, 0, int(0.01 * SR))
    return s / (np.abs(s).max() + 1e-9)

def bell(freq, dur, partials=((1, 1.0, 1.0), (2.76, 0.45, 1.6), (5.4, 0.25, 2.4)), attack=0.003):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.zeros(n)
    for mult, amp, dk in partials:
        s += amp * np.sin(2 * np.pi * freq * mult * t) * np.exp(-t / (dur / dk))
    na = int(attack * SR); s[:na] *= np.linspace(0, 1, na)
    s[-int(0.01 * SR):] *= np.linspace(1, 0, int(0.01 * SR))
    return s / (np.abs(s).max() + 1e-9)

def triangle_bell(freq, dur=1.4):
    return bell(freq, dur, ((1, 1.0, 1.0), (2.66, 0.5, 1.5), (5.2, 0.28, 2.3), (8.1, 0.12, 3.0)))

def noise_burst(dur, f_lo, f_hi, decay, attack=0.004, seed=0, grain=0.0):
    n = int(dur * SR); t = np.arange(n) / SR
    r = np.random.default_rng(seed)
    s = r.standard_normal(n)
    s = sos_filt(s, 'bandpass', [f_lo, f_hi], 2)
    if grain > 0:
        g = np.abs(sos_filt(r.standard_normal(n), 'lowpass', grain, 2))
        s *= (g / (g.max() + 1e-9)) ** 1.5
    env = (1 - np.exp(-t / max(1e-4, attack))) * np.exp(-t / decay)
    s *= env
    s[-int(0.02 * SR):] *= np.linspace(1, 0, int(0.02 * SR))
    return s / (np.abs(s).max() + 1e-9)

def whoosh(dur, f0, f1, curve=1.0, seed=0):
    n = int(dur * SR); t = np.arange(n) / SR
    r = np.random.default_rng(seed)
    s = r.standard_normal(n)
    # moving bandpass via two filters crossfade
    a = sos_filt(s, 'bandpass', [max(80, f0 * 0.7), max(160, f0 * 1.4)], 2)
    b = sos_filt(s, 'bandpass', [max(80, f1 * 0.7), max(160, f1 * 1.4)], 2)
    u = np.clip(t / dur, 0, 1) ** curve
    y = a * (1 - u) + b * u
    env = np.sin(np.clip(t / dur, 0, 1) * np.pi) ** 1.2
    y *= env
    return y / (np.abs(y).max() + 1e-9)

def click_tick(seed=0):
    return noise_burst(0.035, 1800, 5200, 0.012, 0.001, seed)

def shaker(seed=0):
    return noise_burst(0.07, 4200, 9500, 0.035, 0.004, seed)

def tambourine(seed=0):
    n = int(0.09 * SR)
    a = noise_burst(0.09, 5000, 10500, 0.055, 0.002, seed)
    s = np.zeros(n); s[:len(a)] = a
    s += 0.35 * bell(5100, 0.09, ((1, 1, 2.2), (1.53, 0.5, 3.0)))
    return s / (np.abs(s).max() + 1e-9)

def woodblock(freq=880, dur=0.08):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) * np.exp(-t * 42) + 0.4 * np.sin(2 * np.pi * freq * 2.37 * t) * np.exp(-t * 75)
    s[:int(0.002 * SR)] *= np.linspace(0, 1, int(0.002 * SR))
    return s / (np.abs(s).max() + 1e-9)

def footstep(seed=0, weight=1.0):
    n = int(0.14 * SR)
    r = np.random.default_rng(seed)
    s = noise_burst(0.14, 380, 2300, 0.036, 0.006, seed, grain=55)
    s += 0.5 * noise_burst(0.14, 140, 420, 0.045, 0.008, seed + 3)
    return s / (np.abs(s).max() + 1e-9)

def chirp(seed=0, base=3200):
    r = np.random.default_rng(seed)
    out = np.zeros(int(0.5 * SR))
    t0 = 0.0
    for i in range(r.integers(2, 4)):
        d = r.uniform(0.06, 0.11)
        n = int(d * SR); t = np.arange(n) / SR
        f = base * (1 + 0.25 * np.sin(np.linspace(0, np.pi, n) * r.uniform(0.8, 1.6)) + 0.1 * i)
        ph = 2 * np.pi * np.cumsum(f) / SR
        s = np.sin(ph) * np.sin(np.linspace(0, np.pi, n)) ** 1.3
        i0 = int(t0 * SR); out[i0:i0 + n] += s
        t0 += d + r.uniform(0.05, 0.09)
    return out / (np.abs(out).max() + 1e-9) * 0.6

def flap(seed=0):
    return noise_burst(0.08, 300, 1800, 0.03, 0.01, seed, grain=28)

# =====================================================================
# 1. WIND / CITY AIR BED (0.18–26.85 s, stereo, quiet & steady)
# =====================================================================
t_all = np.arange(N) / SR
r_l = np.random.default_rng(11); r_r = np.random.default_rng(12)
common = r_l.standard_normal(N)
wl = common * 0.6 + r_r.standard_normal(N) * 0.4
wr = common * 0.6 + np.random.default_rng(13).standard_normal(N) * 0.4
wl = sos_filt(sos_filt(wl, 'bandpass', [130, 1500], 2), 'lowpass', 2200, 1)
wr = sos_filt(sos_filt(wr, 'bandpass', [130, 1500], 2), 'lowpass', 2200, 1)
# slow swell both channels (slightly decorrelated)
swl = 1 + 0.28 * np.sin(2 * np.pi * 0.17 * t_all + 0.4) + 0.12 * np.sin(2 * np.pi * 0.31 * t_all + 1.9)
swr = 1 + 0.28 * np.sin(2 * np.pi * 0.17 * t_all + 0.7) + 0.12 * np.sin(2 * np.pi * 0.31 * t_all + 2.3)
wl *= swl; wr *= swr
# faint distant hum
hum = 0.035 * np.sin(2 * np.pi * 92 * t_all) + 0.018 * np.sin(2 * np.pi * 184 * t_all + 0.3)
wl += hum; wr += hum
# envelopes: zero until 0.18, fade in 0.18–0.46, fade out 26.35–26.82, zero to end
bed_env = np.zeros(N)
a0, a1, b0, b1 = 0.18, 0.46, 26.35, 26.82
i0, i1, j0, j1 = int(a0 * SR), int(a1 * SR), int(b0 * SR), int(b1 * SR)
bed_env[i0:i1] = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, i1 - i0))
bed_env[i1:j0] = 1.0
bed_env[j0:j1] = 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, j1 - j0))
# normalise bed to nominal rms -31.0 dBFS
raw_rms = np.sqrt(((wl * bed_env) ** 2).mean())
g_bed = db(-31.5) / raw_rms
BED_L = wl * bed_env * g_bed
BED_R = wr * bed_env * g_bed

# =====================================================================
# 2. MUSIC
# =====================================================================
ML = np.zeros(N); MR = np.zeros(N)  # music bus
def madd(sig, t, gain_db=0.0, pan=0.0):
    if sig is None: return
    i0 = int(round(t * SR)); i1 = min(N, i0 + len(sig))
    if i0 >= N or i1 <= 0: return
    if i0 < 0: sig = sig[-i0:]; i0 = 0
    sl = sig[:i1 - i0] * db(gain_db)
    gl, gr = pan_gains(pan)
    ML[i0:i1] += sl * gl
    MR[i0:i1] += sl * gr

note = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
def nn(name):
    # e.g. 'D4','F#3','A2'
    if len(name) == 3: octv = int(name[2]); pc = note[name[:2]]
    else: octv = int(name[1]); pc = note[name[0]]
    return 12 * (octv + 1) + pc
def m(name): return midi(nn(name))

seed_ctr = [100]
def nseed():
    seed_ctr[0] += 1
    return seed_ctr[0]

# ---------- A. Intro: gentle Dm arpeggio (0.0–4.4) ----------
intro_notes = [('D4', 0.25, 0.0), ('A3', 0.52, -0.1), ('D4', 0.79, 0.12), ('F4', 1.06, -0.08),
               ('A4', 1.33, 0.1), ('F4', 1.60, -0.05), ('D4', 1.87, 0.08), ('A3', 2.14, -0.1),
               ('D4', 2.63, 0.05), ('F4', 2.90, 0.1), ('A4', 3.17, -0.06)]
for name, t, pan in intro_notes:
    madd(balalaika(m(name), 1.15, 0.55, nseed()), t, -16.0, pan)
    madd(accordion(m(name) * 2, 0.5, 0.08, 0.16, 0.002, 0.001, 0.6, nseed()), t, -31.0, -pan * 0.6)
madd(bass(m('D2'), 0.9, 0.5), 0.25, -21.0)
madd(bass(m('D2'), 0.9, 0.5), 2.25, -22.0)
madd(triangle_bell(m('A5'), 1.3), 0.55, -23.5, 0.3)
madd(triangle_bell(m('D6'), 1.2), 2.35, -26.0, -0.25)
madd(triangle_bell(m('A5'), 1.0), 3.35, -27.0, 0.35)

# ---------- B. Tiptoe pizzicato (5.3–12.05) ----------
tip = [
    (5.42, 'D2', 0), (5.66, 'F3', -0.25), (5.90, 'A3', 0.2), (6.14, 'D3', -0.1),
    (6.62, 'A2', 0), (6.86, 'C#3', 0.22), (7.10, 'E3', -0.22), (7.34, 'A3', 0.1),
    (7.64, 'D2', 0), (7.88, 'F3', -0.2), (8.12, 'A3', 0.24), (8.40, 'D3', -0.08),
    (8.88, 'D3', 0.15), (9.12, 'F3', -0.2), (9.38, 'A2', 0.0), (9.64, 'D3', 0.18),
    (9.92, 'F3', -0.22), (10.16, 'A2', 0.0), (10.42, 'C#3', 0.2), (10.68, 'E3', -0.2),
    (11.16, 'D2', 0), (11.40, 'F3', 0.2), (11.64, 'A3', -0.2), (11.90, 'D3', 0.08),
    (12.02, 'A2', 0.0)
]
for t, name, pan in tip:
    if t in (5.42, 6.62, 7.64, 9.38, 10.16, 11.16):
        madd(bass(m(name), 0.5, 0.32), t, -20.0, pan)
    else:
        madd(balalaika(m(name), 0.55, 0.42, nseed()), t, -21.0, pan)
# soft shaker/ticks
for i, t in enumerate(np.arange(5.7, 11.95, 0.5)):
    madd(shaker(nseed() + i), t, -34.0 + (2 if i % 2 == 0 else 0), 0.25 if i % 2 else -0.2)
for t in (6.9, 8.9, 10.9):
    madd(woodblock(760, 0.07), t, -30.0, 0.1)

# ---------- C1. «Суженый!» warm lift (14.95–16.4) ----------
madd(triangle_bell(m('D6'), 1.1), 14.95, -24.0, 0.25)
madd(triangle_bell(m('F#6'), 0.9), 15.06, -27.0, -0.2)
madd(triangle_bell(m('A5'), 1.1), 15.17, -26.0, 0.35)
for name, t, d, pan in [('D4', 14.95, 1.1, -0.2), ('F#4', 15.12, 1.0, 0.2), ('A4', 15.28, 0.9, -0.1), ('D5', 15.45, 0.8, 0.15)]:
    madd(balalaika(m(name), 0.9, 0.5, nseed()), t, -20.5, pan)
madd(accordion(m('D3'), 1.35, 0.07, 0.25, 0.003, 0.002, 0.7, nseed()), 14.95, -27.0, 0.0)
madd(accordion(m('A3'), 1.35, 0.07, 0.25, 0.003, 0.002, 0.7, nseed()), 14.95, -29.0, 0.0)
# light ticks underneath 15.9–16.45
for i, (t, name) in enumerate([(15.72, 'D3'), (15.98, 'F#3'), (16.24, 'A3')]):
    madd(balalaika(m(name), 0.45, 0.4, nseed()), t, -24.0, -0.15 + 0.15 * i)

# ---------- D. Sign reveal -> groove build (16.5–18.25) ----------
for name, t, pan in [('D4', 16.75, -0.1), ('F#4', 17.0, 0.1), ('A4', 17.25, -0.1), ('D5', 17.5, 0.15), ('F#5', 17.75, -0.05)]:
    madd(balalaika(m(name), 0.6, 0.55, nseed()), t, -19.0, pan)
for name, t in [('D2', 16.75), ('A2', 17.25), ('B2', 17.6), ('A2', 17.85)]:
    madd(bass(m(name), 0.55, 0.35), t, -19.5)
for t in (17.25, 17.5, 17.75, 18.0):
    madd(shaker(nseed()), t, -30.0, 0.2)
# chord swell into groove
for octv, g in [(0, -24.0), (1, -27.0)]:
    madd(accordion(m('D3') * (2 ** octv), 1.4, 0.09, 0.2, 0.003, 0.002, 0.9, nseed()), 17.0, g, 0.0)

# ---------- E. Happy D-major folk groove (18.25–23.1) ----------
B0 = 18.25; BEAT = 0.5
chords = {
    'D': ['D3', 'A3', 'D4', 'F#4'],
    'G': ['G2', 'D3', 'G3', 'B3'],
    'A': ['A2', 'E3', 'A3', 'C#4'],
    'Bm': ['B2', 'F#3', 'B3', 'D4'],
}
bass_roots = {'D': 'D2', 'G': 'G2', 'A': 'A2', 'Bm': 'B2'}
prog = ['D', 'D', 'G', 'A', 'D', 'Bm', 'G', 'A', 'D', 'D']
# balalaika strums: down-strum on beat, lighter up-strum on offbeat
for bi, ch in enumerate(prog):
    tb = B0 + bi * BEAT
    notes_ch = chords[ch]
    for j, nm in enumerate(notes_ch):
        madd(balalaika(m(nm), 0.45, 0.55, nseed()), tb + j * 0.012, -20.0, -0.35 + 0.1 * j)
    if bi < 9:
        for j, nm in enumerate(notes_ch[1:]):
            madd(balalaika(m(nm), 0.32, 0.45, nseed()), tb + 0.25 + j * 0.01, -25.0, 0.15 - 0.1 * j)
    madd(bass(m(bass_roots[ch]), 0.48, 0.30), tb, -18.5)
    if bi % 2 == 1:
        madd(bass(m(bass_roots[ch]) * 1.5, 0.32, 0.2), tb + 0.25, -24.0)
    # percussion
    if bi < 9:
        madd(shaker(nseed()), tb + 0.25, -31.0, 0.3)
        if bi % 2 == 0:
            madd(tambourine(nseed()), tb, -28.0, -0.25)
        else:
            madd(tambourine(nseed()), tb, -29.0, 0.25)
        madd(shaker(nseed()), tb, -35.0, -0.3)
# accordion melody (D major)
melody = [
    ('A4', 0.0, 0.45), ('D5', 0.5, 0.22), ('B4', 0.75, 0.22),
    ('G4', 1.0, 0.22), ('B4', 1.25, 0.22), ('A4', 1.5, 0.42),
    ('F#4', 2.0, 0.22), ('A4', 2.25, 0.22), ('B4', 2.5, 0.22), ('D5', 2.75, 0.2),
    ('D5', 3.0, 0.22), ('B4', 3.25, 0.22), ('A4', 3.5, 0.42),
    ('A4', 4.0, 0.22), ('F#4', 4.25, 0.22), ('A4', 4.5, 0.9),
]
for nm, bt, d in melody:
    t = B0 + bt
    madd(accordion(m(nm), d + 0.05, 0.045, 0.09, 0.0035, 0.002, 1.0, nseed()), t, -22.0, 0.05)
    # quiet third below for squeeze-box body
    lower = nn(nm) - 4 if nm in ('D5', 'A4', 'F#4') else nn(nm) + 3
    madd(accordion(midi(lower), d + 0.02, 0.045, 0.09, 0.0035, 0.002, 0.7, nseed()), t, -30.0, -0.1)
# little tambourine flams at phrase starts
for bt in (0.0, 4.0):
    madd(triangle_bell(m('D6'), 1.0), B0 + bt, -29.0, 0.25)

# ---------- F. End card cadence (22.9–26.9) ----------
madd(accordion(m('D3'), 3.8, 0.22, 1.0, 0.003, 0.002, 0.65, nseed()), 22.9, -25.0, -0.15)
madd(accordion(m('A3'), 3.8, 0.22, 1.0, 0.003, 0.002, 0.65, nseed()), 22.9, -26.0, 0.15)
madd(accordion(m('F#4'), 3.8, 0.22, 1.0, 0.003, 0.002, 0.65, nseed()), 22.9, -28.0, 0.0)
for name, t, pan in [('D4', 22.95, -0.1), ('F#4', 23.2, 0.12), ('A4', 23.45, -0.08), ('D5', 23.7, 0.1)]:
    madd(balalaika(m(name), 0.9, 0.5, nseed()), t, -21.0, pan)
madd(bass(m('D2'), 1.3, 0.45), 22.95, -20.0)
# stamp accent at 23.85: warm bell + low pluck
madd(triangle_bell(m('D6'), 1.6), 23.88, -22.0, 0.25)
madd(triangle_bell(m('A5'), 1.6), 23.88, -25.0, -0.2)
madd(balalaika(m('D4'), 1.0, 0.55, nseed()), 23.92, -19.0, 0.0)
madd(balalaika(m('F#4'), 1.0, 0.55, nseed()), 24.05, -21.0, 0.15)
madd(bass(m('D2'), 0.8, 0.4), 23.9, -21.0)
# final delicate notes
for name, t, pan in [('A4', 24.5, -0.1), ('D5', 24.75, 0.1), ('F#5', 25.0, -0.05), ('A5', 25.28, 0.12)]:
    madd(balalaika(m(name), 1.3, 0.45, nseed()), t, -23.0, pan)
    madd(triangle_bell(m(name) * 2, 0.8), t, -32.0, -pan)
madd(triangle_bell(m('D6'), 1.4), 25.65, -27.0, 0.2)

# =====================================================================
# 3. FOLEY / SFX
# =====================================================================
SL = np.zeros(N + SR); SRt = np.zeros(N + SR)   # sfx bus
def sadd(sig, t, gain_db=0.0, pan=0.0):
    if sig is None or len(sig) == 0: return
    i0 = int(round(t * SR)); i1 = min(len(SL), i0 + len(sig))
    if i0 < 0: sig = sig[-i0:]; i0 = 0
    sl = sig[:max(0, i1 - i0)] * db(gain_db)
    gl, gr = pan_gains(pan)
    SL[i0:i1] += sl * gl; SRt[i0:i1] += sl * gr
def sfx_noise(dur, flo, fhi, decay, attack=0.004, seed=0, grain=0.0):
    return noise_burst(dur, flo, fhi, decay, attack, seed, grain)
def thump(f0=90, f1=45, dur=0.35, decay=0.09, seed=0):
    n = int(dur * SR); t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (decay * 0.5))
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * np.exp(-t / decay) + 0.25 * sfx_noise(dur, 80, 380, decay * 0.6, 0.002, seed)[:n] * 0.4
    s[:int(0.002 * SR)] *= np.linspace(0, 1, int(0.002 * SR))
    return s / (np.abs(s).max() + 1e-9)

# --- feet / steps ---
def step(t, gain=-26.0, pan=0.0, seed=0, weight=1.0):
    sadd(footstep(seed, weight), t, gain, pan)
# girl
step(2.2, -30, -0.05, 1); step(3.38, -27, -0.05, 2)
# impact 1: boot lands behind fence with trash cans
sadd(thump(110, 42, 0.42, 0.10, 5), 4.58, -11.0, 0.4)
sadd(sfx_noise(0.55, 250, 4200, 0.16, 0.004, 6), 4.58, -12.0, 0.42)
# trash-can rattle
for i, dt in enumerate([0.0, 0.085, 0.19, 0.31, 0.45]):
    f = [420, 590, 510, 760, 680][i]
    n = int(0.22 * SR); tt = np.arange(n) / SR
    mset = sum(a * np.sin(2 * np.pi * f * k * tt + k) * np.exp(-tt * dk) for k, (a, dk) in enumerate([(1, 16), (1.62, 24), (2.31, 31), (3.1, 44)], start=1))
    mset = mset / (np.abs(mset).max() + 1e-9)
    sadd(mset, 4.66 + dt, -23.0 + i * 1.2, 0.45 + i * 0.03)
sadd(sfx_noise(0.4, 380, 2600, 0.11, 0.01, 8), 4.66, -26.0, 0.45)
# gate creak 6.35–7.25
n_c = int(0.95 * SR); tc = np.arange(n_c) / SR
cr = np.random.default_rng(31).standard_normal(n_c)
# creaky hinge: narrow band noise with slow pitch wobble
f_wob = 1 + 0.25 * np.sin(2 * np.pi * 2.3 * tc) + 0.2 * tc
carrier = np.sin(2 * np.pi * 260 * tc * (0.7 + 0.5 * tc) + 0.8 * np.sin(2 * np.pi * 7 * tc))
rough = np.sin(2 * np.pi * 85 * tc + 0.5 * np.sin(2 * np.pi * 3.1 * tc))
creak = (0.55 * carrier + 0.35 * sos_filt(cr, 'bandpass', [700, 1800], 2)) * (0.55 + 0.45 * rough)
creak *= np.sin(np.clip(tc / 0.95, 0, 1) * np.pi) ** 0.8
sadd(creak / (np.abs(creak).max() + 1e-9), 6.36, -23.0, 0.28)
sadd(thump(150, 80, 0.18, 0.04, 33), 7.26, -26.0, 0.3)
# stranger steps in
for i, (t, pan, g) in enumerate([(7.06, 0.30, -25), (7.32, 0.24, -24), (7.58, 0.18, -23), (7.84, 0.10, -23), (8.08, 0.02, -25)]):
    step(t, g, pan, 40 + i)
# hand-off pat + swish
sadd(sfx_noise(0.12, 500, 2200, 0.035, 0.005, 51), 9.38, -27.0, 0.0)
sadd(sfx_noise(0.3, 300, 1500, 0.09, 0.03, 52), 9.70, -31.0, -0.1)
# stranger exits back to gate
for i, t in enumerate([10.06, 10.32, 10.58, 10.84, 11.10, 11.36, 11.62]):
    step(t, -25.0 - i * 0.7, -0.15 + i * 0.06, 60 + i)
# girl windup 2 scuff / release
step(11.25, -30, 0.0, 70); step(12.08, -27, 0.0, 71)
# throw 1 & 2 whooshes
w1 = whoosh(0.55, 380, 1500, 1.4, 80)
sadd(w1, 3.40, -19.0, -0.1)
w2 = whoosh(0.34, 600, 2300, 0.8, 81)
sadd(w2, 12.12, -17.0, 0.1)
# hit 2 (slap on back)
sadd(thump(170, 85, 0.22, 0.055, 91), 12.56, -14.0, 0.22)
sadd(sfx_noise(0.22, 300, 2400, 0.055, 0.003, 92, grain=60), 12.56, -15.0, 0.22)
# catch behind back
sadd(sfx_noise(0.09, 700, 3000, 0.025, 0.002, 93), 12.86, -20.0, 0.25)
# turn swish
sadd(sfx_noise(0.34, 350, 1800, 0.10, 0.04, 94), 13.02, -28.0, 0.2)
# walk back steps
for i, (t, pan) in enumerate([(13.5, 0.2), (13.76, 0.14), (14.02, 0.06), (14.28, 0.0)]):
    step(t, -25.0, pan, 100 + i)
# friend page flip + sign pop
sadd(sfx_noise(0.18, 1600, 5200, 0.055, 0.004, 110, grain=120), 16.48, -25.0, -0.5)
sadd(woodblock(1240, 0.06), 16.56, -25.0, -0.5)
sadd(bell(1568, 0.35, ((1, 1, 2.2), (2, 0.4, 3.0))), 16.58, -28.0, -0.4)
# stranger steps to her
for i, (t, pan) in enumerate([(17.98, 0.15), (18.22, 0.1), (18.46, 0.04)]):
    step(t, -27.0, pan, 120 + i)
# link arms pat
sadd(sfx_noise(0.12, 600, 2000, 0.03, 0.004, 124), 18.7, -28.0, -0.05)
# couple walking steps off to the right (19.28–21.5)
for i, t in enumerate(np.arange(19.30, 21.55, 0.27)):
    g = -25.0 - max(0, (t - 20.8) * 8.0)
    sadd(footstep(130 + i), t, g, -0.05 + (t - 19.3) * 0.28)
# end-card stamp thump
sadd(thump(95, 48, 0.3, 0.07, 150), 23.85, -11.5, 0.15)
sadd(sfx_noise(0.16, 400, 2600, 0.04, 0.002, 151), 23.85, -19.0, 0.15)
sadd(woodblock(620, 0.09), 23.85, -24.0, 0.1)
# paper settle
sadd(sfx_noise(0.25, 1200, 4000, 0.08, 0.01, 152, grain=90), 22.82, -30.0, 0.0)

# --- bird ---
for t, pan, seed, g, base in [(0.72, 0.45, 201, -27, 3300), (1.18, 0.42, 202, -30, 3500), (2.42, 0.45, 203, -28, 3100),
                              (20.42, 0.5, 204, -29, 3400), (21.05, 0.46, 205, -26, 3500), (25.15, 0.42, 206, -28, 3300),
                              (25.9, 0.42, 207, -31, 3600)]:
    sadd(chirp(seed, base), t, g, pan)
# wing flaps as bird leaves & returns
for i in range(7):
    sadd(flap(220 + i), 3.5 + i * 0.085, -31.0 + i * 0.3, 0.45 + i * 0.05)
for i in range(6):
    sadd(flap(240 + i), 20.32 + i * 0.085, -33.0 + i * 0.3, 0.6 - i * 0.03)

# =====================================================================
# 4. VOICES (Silero)
# =====================================================================
VL = np.zeros(N); VR = np.zeros(N)
voice_files = [
    ('L01', 'aidar', 5.15, -1.0, 0.32),
    ('L02', 'aidar', 8.35, -0.5, 0.05),
    ('L03', 'aidar', 13.50, -0.5, 0.05),
    ('L04', 'baya', 14.95, 0.0, -0.15),
    ('L05', 'aidar', 16.05, -0.5, 0.05),
    ('L06', 'kseniya', 21.45, -0.5, -0.45),
]
voice_times = {}
VOICE_GAIN = {}
def voice_file(name, speaker):
    p = os.path.join(VOICE_DIR, f'{name}.wav')
    if not os.path.exists(p):
        p = os.path.join(VOICE_DIR, f'{name}_{speaker}_proc.wav')
    return p
for name, spk, t, g, pan in voice_files:
    p = voice_file(name, spk)
    x, sr = sf.read(p)
    if x.ndim > 1: x = x.mean(axis=1)
    if sr != SR:
        from math import gcd
        gg = gcd(int(sr), SR)
        x = signal.resample_poly(x, SR // gg, int(sr) // gg)
    # normalize voice RMS to -18 dBFS (match previous films' MixGraph voice level), then apply gain
    x = x - x.mean()
    rms = np.sqrt((x ** 2).mean())
    x = x * (db(-18.0) / (rms + 1e-9))
    # gentle peak safety
    pk = np.abs(x).max()
    if pk > 0.9: x *= 0.9 / pk
    i0 = int(t * SR); i1 = min(N, i0 + len(x))
    gl, gr = pan_gains(pan)
    sl = x[:i1 - i0] * db(g) * gl
    sr_ = x[:i1 - i0] * db(g) * gr
    VL[i0:i1] += sl; VR[i0:i1] += sr_
    # short outdoor room slap (very light) for L01 & L06
    if name in ('L01',):
        dly = int(0.085 * SR); fade = 0.25
        VL[i0 + dly:i1 + dly] += sl[:min(len(sl), N - i0 - dly)] * fade
        VR[i0 + dly:i1 + dly] += sr_[:min(len(sr_), N - i0 - dly)] * fade * 0.8
    voice_times[name] = (round(t, 3), round(len(x) / SR, 3), spk)
    VOICE_GAIN[name] = g

# =====================================================================
# 5. MIX
# =====================================================================
def rms_db(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)
# music bus gain
MUSIC_GAIN = 1.0
# simple duck under voices: scale music with smoothed voice envelope
venv = np.abs(VL) + np.abs(VR)
w = int(0.12 * SR)
kern = np.hanning(w); kern /= kern.sum()
venv_s = np.convolve(venv, kern, mode='same')
duck = 1.0 - 0.38 * np.clip(venv_s / (db(-18.0) * 1.4), 0, 1)   # up to -4.1 dB duck
mixL = VL + ML * db(MUSIC_GAIN) * duck + SL[:N] + BED_L
mixR = VR + MR * db(MUSIC_GAIN) * duck + SRt[:N] + BED_R
# (add a tiny bit of crossfeed for mono compatibility of music?)
mixL[:N] += 0.0; mixR[:N] += 0.0
mix = np.stack([mixL[:N], mixR[:N]], axis=1)

# final safety fades at ends (keep first 0.18 s and last 0.15 s digital zero)
n_in = int(0.18 * SR); n_out = int(0.15 * SR)
mix[:n_in] *= 0.0
mix[-n_out:] *= 0.0
# report bus levels
print('voice rms dBFS', round(float(rms_db(VL + VR)), 2), 'peak', round(float(np.abs(VL + VR).max()), 3))
print('music rms dBFS', round(float(rms_db((ML + MR) * db(MUSIC_GAIN))), 2))
print('sfx   rms dBFS', round(float(rms_db(SL + SRt)), 2), 'peak', round(float(np.abs(SL + SRt).max()), 3))
print('bed   rms dBFS', round(float(rms_db(BED_L + BED_R)), 2))
print('mix   rms dBFS', round(float(rms_db(mix[:, 0] + mix[:, 1])), 2), 'peak', round(float(np.abs(mix).max()), 3))
peak = np.abs(mix).max()
if peak > 0.98: mix *= 0.98 / peak
sf.write(OUT, mix.astype(np.float32), SR, subtype='FLOAT')
print('wrote', OUT, 'duration', N / SR, 's')

# write timeline/voice metadata for docs
meta = {'voice': voice_times, 'dur': DUR}
with open(os.path.join(os.path.dirname(OUT), 'voice_times.json'), 'w') as f:
    json.dump(meta, f, ensure_ascii=False, indent=1)
