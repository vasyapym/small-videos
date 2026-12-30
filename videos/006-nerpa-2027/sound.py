#!/usr/bin/env python3
"""«Нерпа по делу» — mechanical sound build, round 1 (nerpa-2027).

Implements the accepted audio design: 48 kHz stereo, 1,248,000 frames,
96 BPM, 24-bit PCM WAV without dither. All seeds are fixed.
"""
import os
import sys
import time
import numpy as np
import scipy.signal as sg
import scipy.ndimage as nd
import soundfile as sf

FS = 48000
N = 1248000
BEAT = 30000 / FS  # 0.625 s

# voice takes shipped with the round
VOICE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "voice")  # voices shipped beside this script
OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_WAV = os.path.join(OUT_DIR, "mix.wav")

S = lambda t: int(round(t * FS))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
nz = lambda n, seed: np.random.default_rng(seed).standard_normal(n)
pk = lambda x: x / max(np.abs(x).max(), 1e-12)


def flt(x, fc, kind, o=2):
    return sg.sosfilt(sg.butter(o, fc, kind, fs=FS, output='sos'), x, axis=0)


def put(bus, x, n0, db, pan=0.):
    a = (pan + 1) * np.pi / 4
    m = min(len(x), len(bus) - n0)
    if m <= 0:
        return
    bus[n0:n0 + m] += 10 ** (db / 20) * 2 ** .5 * x[:m, None] * np.array([np.cos(a), np.sin(a)])


def put_stereo(bus, x, n0, db, pan=None, pan_arr=None):
    """Place already-stereo mono-compatible layer at a fixed or moving pan."""
    m = min(len(x), len(bus) - n0)
    if m <= 0:
        return None
    if pan_arr is not None:
        p = np.asarray(pan_arr[:m])
        a = (p + 1) * np.pi / 4
        g = np.stack([np.cos(a), np.sin(a)], axis=1) * 2 ** .5
    else:
        a = (pan + 1) * np.pi / 4
        g = np.array([2 ** .5 * np.cos(a), 2 ** .5 * np.sin(a)])
    sig = 10 ** (db / 20) * x[:m, None] * g if x.ndim == 1 else 10 ** (db / 20) * x[:m] * g
    bus[n0:n0 + m] += sig
    return sig


# ---------------------------------------------------------------------------
# Instruments
# ---------------------------------------------------------------------------

def pizz(m, dur, seed):
    f = hz(m)
    n = S(dur + .07)
    t = np.arange(n) / FS
    tau = .62 * (147 / f) ** .4
    ph = 2 * np.pi * np.cumsum(f * (1 + .012 * np.exp(-t / .018))) / FS
    y = sum(np.sin(np.pi * k * .22) / k ** .9 *
            np.sin(k * (1 + .00012 * k * k) ** .5 * ph) *
            np.exp(-t * (1 + .5 * (k - 1)) / tau) for k in range(1, 13))
    y = pk(y) + .18 * pk(flt(nz(n, seed), [250, 1100], 'bandpass')) * np.exp(-t / .007)
    y = pk(np.tanh(1.4 * pk(y)))
    return y * np.minimum(1, t / .0025) * np.clip((dur + .06 - t) / .06, 0, 1)


CEL = [(1, 1, .95), (2.003, .16, .50), (4.02, .20, .22), (6.58, .05, .09), (10.3, .025, .04)]
BELL = [(1, 1, 1.30), (2.756, .35, .42), (5.404, .12, .17), (8.933, .04, .06)]


def modal(m, dur, modes, seed, beat=0., ham=.05):
    f = hz(m)
    n = S(dur + .5)
    t = np.arange(n) / FS
    s = (587 / f) ** .5
    y = np.zeros(n)
    for r, a, T in modes:
        if f * r < 18000:
            y += a * np.exp(-t / (T * s)) * .5 * (
                np.sin(2 * np.pi * (f * r - beat) * t) +
                np.sin(2 * np.pi * (f * r + beat) * t))
    y = pk(y) * np.minimum(1, t / .0018) + \
        ham * pk(flt(nz(n, seed), [2500, 6500], 'bandpass')) * np.exp(-t / .004)
    return pk(y) * (.5 + .5 * np.cos(np.pi * np.clip((t - dur) / .5, 0, 1)))


def strnote(m, dur, att, rel, seed):
    r = np.random.default_rng(seed)
    n = S(dur + rel)
    t = np.arange(n) / FS
    f = hz(m)
    o = np.zeros((n, 2))
    for i, c in enumerate([-9, -5, -2, 2, 5, 9]):
        vib = 6 * np.clip((t - .25) / .6, 0, 1) * np.sin(2 * np.pi * (5.05 + .13 * i) * t + r.uniform(0, 6.283))
        ph = 2 * np.pi * np.cumsum(f * 2 ** ((c + vib) / 1200)) / FS + r.uniform(0, 6.283)
        v = sum(np.sin(k * ph) / k ** 1.2 for k in range(1, int(min(24, 6500 / f)) + 1))
        a = (.22 * (i - 2.5) / 2.5 + 1) * np.pi / 4
        o += v[:, None] * np.array([np.cos(a), np.sin(a)])
    o = flt(o, 2400, 'lowpass')
    o /= np.sqrt((o[S(att):S(dur)] ** 2).mean())
    e = (.5 - .5 * np.cos(np.pi * np.clip(t / att, 0, 1))) * \
        (.5 + .5 * np.cos(np.pi * np.clip((t - dur) / rel, 0, 1)))
    return o * e[:, None]


# ---------------------------------------------------------------------------
# Effects
# ---------------------------------------------------------------------------

def svf(x, fc, Q):
    # fc is an array of Hz, one per sample
    g = np.tan(np.pi * fc / FS)
    y = np.empty_like(x)
    a = b = 0.
    for i in range(len(x)):
        p = (a + g[i] * (x[i] - b)) / (1 + g[i] * (g[i] + 1 / Q))
        q = b + g[i] * p
        a = 2 * p - a
        b = 2 * q - b
        y[i] = p
    return y


def bub(f0, f1, tf, tau, T):
    t = np.arange(S(T)) / FS
    f = f0 + (f1 - f0) * (1 - np.exp(-t / tf))
    return np.sin(2 * np.pi * np.cumsum(f) / FS) * (1 - np.exp(-t / .003)) * np.exp(-t / tau)


def grains(T, dens, lo, hi, seed):
    r = np.random.default_rng(seed)
    n = S(T)
    y = np.zeros(n + 960)
    tt = np.arange(n) / FS
    d = dens(tt) if callable(dens) else dens + 0 * tt
    for i in np.flatnonzero(r.random(n) < d / FS):
        L = int(r.integers(140, 560))
        k = np.arange(L)
        fc = np.exp(r.uniform(np.log(lo), np.log(hi)))
        y[i:i + L] += r.random() ** 2 * np.exp(-5 * k / L) * \
            np.sin(2 * np.pi * fc * k / FS + r.uniform(0, 6.283)) * \
            (1 + .6 * r.standard_normal(L))
    return y


def creak(T, f1, r0, r1, seed):
    r = np.random.default_rng(seed)
    y = np.zeros(S(T) + 2400)
    t = 0.
    while t < T:
        u = np.arange(2400) / FS
        i = S(t)
        h = sum(a * np.sin(2 * np.pi * f1 * q * u) * np.exp(-np.pi * f1 * q * u / 18)
                for q, a in [(1, 1), (1.78, .5), (2.9, .3)])
        m = min(2400, len(y) - i)
        y[i:i + m] += h[:m] * np.sin(np.pi * min(t / T, 1)) ** .7
        t += max(.3, 1 + .12 * r.standard_normal()) / (r0 + (r1 - r0) * t / T)
    return pk(y)


def drips(n, t0, t1, fa, fb, w0, w1, T, seed):
    r = np.random.default_rng(seed)
    y = np.zeros(S(T))
    for _ in range(n):
        st = r.uniform(t0, t1)
        f = r.uniform(fa, fb)
        tau = r.uniform(.008, .018)
        w = r.uniform(w0, w1)
        b = bub(f, 1.35 * f, .006, tau, .08)
        i = S(st)
        m = min(len(b), len(y) - i)
        if m > 0:
            y[i:i + m] += w * b[:m]
    return y


def thump(seed=2027680):
    n = S(1.1)
    t = np.arange(n) / FS
    sub = np.sin(2 * np.pi * np.cumsum(73.42 * (1 + np.exp(-t / .032))) / FS) * \
        np.exp(-t / .21) * np.minimum(1, t / .003)
    body = pk(flt(nz(n, seed), 420, 'lowpass')) * np.exp(-t / .085)
    fw = pk(flt(nz(n, seed + 1), [480, 2100], 'bandpass')) * (1 - np.exp(-t / .006)) * np.exp(-t / .12)
    y = np.tanh(1.8 * sub) + .45 * body + .50 * fw
    c = pk(grains(.40, lambda u: 420 * np.exp(-u / .12), 1500, 6000, seed + 2))
    y[:len(c)] += .22 * c
    return pk(y)


def ir(T60, L, pre, seed):
    n = S(L)
    t = np.arange(n) / FS
    h = np.zeros((n + S(pre), 2))
    for c in (0, 1):
        w = nz(n, seed + c)
        b = [flt(w, 500, 'lowpass'), flt(w, [500, 3500], 'bandpass'), flt(w, 3500, 'highpass')]
        h[S(pre):, c] = sum(x * 10 ** (-3 * t / T) for x, T in zip(b, T60)) * np.minimum(1, t / .008)
    h = flt(h, 180, 'highpass')
    return h / np.sqrt((h ** 2).sum(0))


# ---------------------------------------------------------------------------
# Voice tools
# ---------------------------------------------------------------------------

def peq(x, f, db, Q):
    A = 10 ** (db / 40)
    w = 2 * np.pi * f / FS
    al = np.sin(w) / (2 * Q)
    c = -2 * np.cos(w)
    return sg.lfilter(np.array([1 + al * A, c, 1 - al * A]) / (1 + al / A),
                      np.array([1 + al / A, c, 1 - al / A]) / (1 + al / A), x)


def active_rms(x):
    p = (x[:len(x) // 960 * 960].reshape(-1, 960) ** 2).mean(1)
    return 10 * np.log10(p[p > p.max() * 1e-3].mean())


def comp(x, thr=-26., ratio=3., knee=6., att=.005, rel=.09):
    L = 10 * np.log10(nd.uniform_filter1d(x * x, 480)[::48] + 1e-12) - thr
    gr = np.where(L <= -knee / 2, 0,
                  np.where(L >= knee / 2, L,
                           (L + knee / 2) ** 2 / (2 * knee))) * (1 - 1 / ratio)
    g = 0.
    o = np.empty_like(gr)
    for i, v in enumerate(gr):
        a = np.exp(-1 / ((att if v > g else rel) * 1000))
        g = a * g + (1 - a) * v
        o[i] = g
    return x * 10 ** (-np.interp(np.arange(len(x)), np.arange(len(o)) * 48, o) / 20)


def deess(x):
    sos = sg.butter(2, [5200, 9500], 'bandpass', fs=FS, output='sos')
    s = sg.sosfiltfilt(sos, x)
    p = nd.uniform_filter1d(s * s, 240, mode='nearest')
    Ls = 10 * np.log10(p + 1e-15)
    r = np.clip(.75 * (Ls - (active_rms(x) - 8)), 0, 6)
    r = nd.uniform_filter1d(r, 240, mode='nearest')
    return x - s * (1 - 10 ** (-r / 20))


def lufs(x):
    y = sg.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285],
                   [1, -1.69065929318241, .73248077421585], x, axis=0)
    y = sg.lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], y, axis=0)
    z = np.array([(y[i:i + 19200] ** 2).mean(0).sum()
                  for i in range(0, len(y) - 19199, 4800)]) + 1e-15
    l = -.691 + 10 * np.log10(z)
    r = -.691 + 10 * np.log10(z[l > -70].mean()) - 10
    return -.691 + 10 * np.log10(z[(l > -70) & (l > r)].mean())


def tp_limit(x, ceil_db, look=144, rel=.08, return_min_gain=False):
    p = np.abs(sg.resample_poly(x, 4, 1, axis=0)).max(1).reshape(-1, 4).max(1)
    q = nd.minimum_filter1d(np.minimum(1, 10 ** (ceil_db / 20) / np.maximum(p, 1e-9)), 2 * look + 1)
    k = 1 - np.exp(-1 / (rel * FS))
    g = 1.
    o = np.empty_like(q)
    for i, v in enumerate(q):
        g = min(v, g + (1 - g) * k)
        o[i] = g
    y = x * nd.uniform_filter1d(o, look + 1)[:, None]
    if return_min_gain:
        return y, float(o.min())
    return y


def master(x):
    n = np.arange(N)
    x = flt(x, 30, 'highpass')
    fi = np.clip((n - 4800) / 1920, 0, 1)
    fo = np.clip((1235040 - n) / 25440, 0, 1)
    x = x * ((.5 - .5 * np.cos(np.pi * fi)) * (.5 - .5 * np.cos(np.pi * fo)))[:, None]
    g = 1.
    for _ in range(8):
        y = tp_limit(x * g, -2.0)
        d = -16 - lufs(y)
        g *= 10 ** (d / 20)
        print(f"  master iter: gain {20*np.log10(g):+.4f} dB, d={d:+.4f} LU", flush=True)
        if abs(d) < .03:
            break
    y[:4800] = 0
    y[1235040:] = 0
    return y


# ---------------------------------------------------------------------------
# Cue helpers
# ---------------------------------------------------------------------------

def layer_seed(cue, idx, off=0):
    return 2027500 + 10 * cue + idx + off


def noise_layer(cue, idx, n, lo, hi, off=0, o=2):
    return flt(nz(n, layer_seed(cue, idx, off)), [lo, hi], 'bandpass', o)


def make_cue(cue, T, layers, fade_s=.005, post=None, fade_s_override=None):
    """Every layer peak-normalised * weight, summed, sum peak-normalised,
    optional post envelope, then linear fade of max(fade_s/fade_s_override)."""
    n = S(T)
    acc = np.zeros(n)
    for off, w, arr in layers:
        a = pk(arr) * w
        i = S(off)
        m = min(len(a), n - i)
        if m > 0:
            acc[i:i + m] += a[:m]
    y = pk(acc)
    if post is not None:
        y = pk(y * post(np.arange(n) / FS))
    fs = fade_s_override if fade_s_override is not None else fade_s
    m = min(S(fs), n)
    y[-m:] *= np.linspace(1, 0, m)
    return y


def A(t, x):
    return np.minimum(1, t / x)


def D(t, x):
    return np.exp(-t / x)


# All cues 1-25 return raw peak-normalised cue waveform(s) (before peak dB/pan).
# Placement metadata is in CUE_META at the end of this section.
def build_cue(cue):
    if cue == 1:
        T = 1.05
        n3 = S(.3)
        t3 = np.arange(n3) / FS
        return [make_cue(1, T, [
            (0., 1., bub(190, 520, .06, .10, .4)),
            (.085, .45, bub(340, 760, .04, .05, .3)),
            (0., .12, noise_layer(1, 2, n3, 700, 2500) * np.sin(np.pi * t3 / .3)),
            (0., 1., drips(9, .12, .95, 900, 2200, .10, .22, T, layer_seed(1, 3))),
        ])]
    if cue == 2:
        T = .22
        n = S(T)
        t = np.arange(n) / FS
        env = A(t, .03) * D(t, .07)
        return [make_cue(2, T, [
            (0., .7, noise_layer(2, 0, n, 700, 2600) * env),
            (0., .3, noise_layer(2, 1, n, 2600, 6500) * env),
        ])]
    if cue == 3:
        T = .55
        n = S(T)
        t = np.arange(n) / FS
        fc = 350 + 550 * np.sin(np.pi * t / T)
        y = svf(nz(n, layer_seed(3, 0)), fc, .7) * np.sin(np.pi * t / T) ** 2
        return [make_cue(3, T, [(0., 1., y)])]
    if cue == 4:
        T = .60
        n = S(T)
        t = np.arange(n) / FS
        fc = 900 * (350 / 900) ** (t / T)
        y = svf(nz(n, layer_seed(4, 0)), fc, .7) * np.sin(np.pi * t / T) ** 2
        return [make_cue(4, T, [(0., 1., y)])]
    if cue == 5:
        T = 1.15
        n1 = S(.55)
        t1 = np.arange(n1) / FS
        fc = 420 + 900 * np.sin(np.pi * t1 / .55)
        l0 = svf(nz(n1, layer_seed(5, 0)), fc, .9) * \
            np.sin(np.pi * t1 / .55) ** 1.3 * (1 + .35 * np.sin(2 * np.pi * 7.5 * t1))
        n2 = S(.4)
        t2 = np.arange(n2) / FS
        f2 = 90 * (60 / 90) ** (t2 / .4)
        l1 = np.sin(2 * np.pi * np.cumsum(f2) / FS) * np.sin(np.pi * t2 / .4)
        # 7 bubbles
        r = np.random.default_rng(layer_seed(5, 2))
        bub_buf = np.zeros(S(T))
        for _ in range(7):
            st = r.uniform(.05, .50)
            f = r.uniform(220, 700)
            tau = r.uniform(.02, .05)
            b = bub(f, 1.8 * f, .03, tau, .2)
            i = S(st)
            m = min(len(b), len(bub_buf) - i)
            bub_buf[i:i + m] += b[:m]
        l3 = drips(5, .55, 1.05, 900, 2000, .08, .12, T, layer_seed(5, 3))
        return [make_cue(5, T, [
            (0., 1., l0), (0., .4, l1), (0., .5, bub_buf), (0., 1., l3)])]
    if cue in (6, 7, 8):
        T = .26
        scale = {6: 1.00, 7: .94, 8: 1.06}[cue]
        n = S(T)
        t = np.arange(n) / FS
        f = scale * (78 + 52 * np.exp(-t / .02))
        sine = np.sin(2 * np.pi * np.cumsum(f) / FS) * A(t, .002) * D(t, .05)
        ns = noise_layer(cue, 1, n, 300, 1400) * A(t, .001) * D(t, .028)
        gr = grains(.07, 900., 2000, 6000, layer_seed(cue, 2))
        layers = [
            (0., 1., sine),
            (0., .6, ns),
            (0., .3, gr),
            (.070, .30, sine),
            (.125, .18, sine),
            (.170, .10, sine),
        ]
        return [make_cue(cue, T, layers)]
    if cue in (9, 10):
        T = 1.15 if cue == 9 else 1.10
        n = S(T)
        t = np.arange(n) / FS
        density = 170 * np.sin(np.pi * t / T) * (.55 + .45 * np.cos(2 * np.pi * 3 * t / T) ** 2)
        l0 = grains(T, lambda u: 170 * np.sin(np.pi * u / T) *
                    (.55 + .45 * np.cos(2 * np.pi * 3 * u / T) ** 2),
                    900, 5200, layer_seed(cue, 0))
        l1 = noise_layer(cue, 1, n, 90, 300, o=2) * np.sin(np.pi * t / T) * \
            (.6 + .4 * np.cos(2 * np.pi * 3 * t / T))
        l2 = noise_layer(cue, 2, n, 1200, 3500) * np.sin(np.pi * t / T)
        return [make_cue(cue, T, [(0., 1., l0), (0., .35, l1), (0., .15, l2)])]
    if cue == 11:
        T = .30
        n = S(T)
        t = np.arange(n) / FS
        env = A(t, .012) * D(t, .085) * (1 + .4 * np.exp(-t / .05) * np.sin(2 * np.pi * 24 * t))
        gr = grains(T, lambda u: 120 * np.exp(-u / .1), 3000, 7500, layer_seed(11, 2))
        return [make_cue(11, T, [
            (0., .7, noise_layer(11, 0, n, 700, 2600) * env),
            (0., .35, noise_layer(11, 1, n, 2600, 6500) * env),
            (0., .35, gr),
        ])]
    if cue in (12, 13, 14, 15, 16):
        params = {
            12: (.09, 760, 55, 80),
            13: (.10, 820, 60, 90),
            14: (.08, 700, 50, 70),
            15: (.16, 640, 42, 78),
            16: (.11, 900, 70, 120),
        }[cue]
        T, f1, r0, r1 = params
        return [make_cue(cue, T, [(0., 1., creak(T, f1, r0, r1, layer_seed(cue, 0)))])]
    if cue == 17:
        T = .235
        n = S(T)
        t = np.arange(n) / FS
        fc = 1700 * (300 / 1700) ** (t / T)
        y = svf(nz(n, layer_seed(17, 0)), fc, 1.1) * (t / T) ** 1.8
        return [make_cue(17, T, [(0., 1., y)])]
    if cue == 18:
        return [make_cue(18, 1.10, [(0., 1., thump())])]
    if cue == 19:
        T = 1.82
        n = S(T)
        t = np.arange(n) / FS
        out = []
        for off in (0, 5):
            l0 = flt(nz(n, layer_seed(19, 0, off)), 3800, 'highpass') * A(t, .15) * D(t, .45)
            l1 = grains(T, lambda u: 110 * np.exp(-u / .55), 2800, 8000, layer_seed(19, 1, off))
            out.append(make_cue(19, T, [(0., .5, l0), (0., 1., l1)]))
        return out
    if cue == 20:
        T = .45
        dens = lambda u: 260 * sum(np.exp(-((u - c) / .03) ** 2 / 2) for c in (.06, .20, .34))
        gr = grains(T, dens, 900, 4200, layer_seed(20, 0))
        return [make_cue(20, T, [(0., 1., gr)])]
    if cue == 21:
        T = 1.16
        n = S(T)
        t = np.arange(n) / FS
        l0 = svf(nz(n, layer_seed(21, 0)), 2600 * (520 / 2600) ** (t / T), .8)
        l1 = svf(nz(n, layer_seed(21, 1)), 880 * (293.7 / 880) ** (t / T), 14)
        l2 = grains(T, 90., 1500, 5000, layer_seed(21, 2))
        post = lambda u: A(u, .07) * (1 + .25 * np.sin(2 * np.pi * (15 * u - 3 * u ** 2 / T)))
        return [make_cue(21, T, [(0., 1., l0), (0., .55, l1), (0., .25, l2)],
                         post=post, fade_s_override=.06)]
    if cue == 22:
        T = .85
        n = S(T)
        t = np.arange(n) / FS
        l0 = noise_layer(22, 0, n, 700, 3800) * A(t, .001) * D(t, .03)
        f = 98 + 98 * np.exp(-t / .02)
        l1 = np.sin(2 * np.pi * np.cumsum(f) / FS) * D(t, .07)
        l2 = bub(230, 640, .05, .085, .4)
        l3 = bub(380, 880, .03, .045, .25)
        l4 = drips(6, .20, .75, 900, 2000, .08, .16, T, layer_seed(22, 4))
        return [make_cue(22, T, [
            (0., .5, l0), (0., .8, l1), (.022, 1., l2),
            (.125, .45, l3), (0., 1., l4)])]
    if cue == 23:
        T = .83
        n = S(T)
        t = np.arange(n) / FS
        fc = 3000 * (7000 / 3000) ** (t / T)
        y = svf(nz(n, layer_seed(23, 0)), fc, .8) * np.sin(np.pi * t / T)
        return [make_cue(23, T, [(0., 1., y)])]
    if cue == 24:
        T = .45
        return [make_cue(24, T, [
            (0., 1., bub(260, 640, .045, .065, .3)),
            (.07, .3, bub(420, 900, .03, .035, .2)),
            (0., 1., drips(3, .12, .36, 1000, 2000, .08, .14, T, layer_seed(24, 2))),
        ])]
    if cue == 25:
        T = .50
        n = S(T)
        t = np.arange(n) / FS
        E = (1 - np.exp(-t / .012)) * np.exp(-np.maximum(0, t - .20) / .085)
        FL = 1 - .65 * (.5 + .5 * np.sin(2 * np.pi * (27 * t - 15 * t ** 2))) * \
            np.clip((.36 - t) / .06, 0, 1)
        noise = pk(nz(n, layer_seed(25, 0)))
        f_saw = 118 * (92 / 118) ** (t / T)
        ph = 2 * np.pi * np.cumsum(f_saw) / FS
        saw = pk(2 * ((ph / (2 * np.pi)) % 1) - 1)
        source = pk(noise * 1. + saw * .28)
        bands = []
        for fc, Q, w in [(520., 4, 1.), (1150., 5, .75), (2300., 4, .5)]:
            b = svf(source, np.full(n, fc), Q)
            bands.append(pk(b) * w)
        filtered = pk(sum(bands)) * E * FL
        breath = noise_layer(25, 1, n, 2500, 6500) * A(t, .02) * D(t, .16)
        breath = pk(breath) * .35
        r = np.random.default_rng(layer_seed(25, 2))
        bub_buf = np.zeros(n)
        for _ in range(11):
            st = r.uniform(.02, .30)
            f0 = r.uniform(450, 1500)
            tau = r.uniform(.007, .014)
            w = r.uniform(.15, .35)
            b = bub(f0, 1.7 * f0, .008, tau, .06)
            i = S(st)
            m = min(len(b), n - i)
            bub_buf[i:i + m] += w * b[:m]
        bub_layer = pk(bub_buf)
        total = filtered + breath + bub_layer
        y = np.tanh(1.6 * pk(total))
        y = flt(y, 110, 'highpass')
        m = S(.03)
        y[-m:] *= np.linspace(1, 0, m)
        return [make_cue(25, T, [(0., 1., y)])]
    raise ValueError(cue)


# cue table: number: (name, start_sample, peak_dB, pan spec, sends, bus)
# pan spec: float or ('lin', p0, p1); for cue 21 ('keys', [(t, p), ...])
CUE_META = {
    1: ("surfacing bloop", 67200, -12, .20, {'ROOM': -18}, 'SFX'),
    2: ("nostril puff", 74400, -24, .20, {'ROOM': -20}, 'SFX'),
    3: ("camera air in", 211200, -31, 0., {}, 'SFX'),
    4: ("camera air out", 352800, -31, 0., {}, 'SFX'),
    5: ("water slosh", 360000, -13, .20, {'ROOM': -18}, 'SFX'),
    6: ("belly pat 1", 379200, -12, .20, {'ROOM': -20}, 'SFX'),
    7: ("belly pat 2", 396000, -13, .22, {'ROOM': -20}, 'SFX'),
    8: ("belly pat 3", 412800, -11.5, .24, {'ROOM': -20}, 'SFX'),
    9: ("roll sweep 1", 422400, -16, ('lin', .10, .32), {'ROOM': -22}, 'ROLL'),
    10: ("roll sweep 2", 482400, -15, ('lin', .32, .10), {'ROOM': -22}, 'ROLL'),
    11: ("snow-off-nose puff", 576000, -16, .22, {'ROOM': -18}, 'SFX'),
    12: ("creak a", 643200, -32, .18, {'ROOM': -16}, 'SFX'),
    13: ("creak b", 671040, -29, .24, {'ROOM': -16}, 'SFX'),
    14: ("creak c", 682560, -31, .18, {'ROOM': -16}, 'SFX'),
    15: ("creak d, exposed", 696000, -22, .20, {'ROOM': -14}, 'SFX'),
    16: ("creak e, gives way", 704640, -20, .24, {'ROOM': -14}, 'SFX'),
    17: ("falling whoosh", 708000, -17, .22, {}, 'SFX'),
    18: ("snow thump", 720000, -4.5, .08, {'HALL': -16}, 'SFX'),
    19: ("powder fall L", 723840, -24, -.45, {'HALL': -18}, 'SFX'),
    19.1: ("powder fall R", 723840, -24, .45, {'HALL': -18}, 'SFX'),
    20: ("wriggle scuffs", 758400, -22, .16, {'ROOM': -20}, 'SFX'),
    21: ("long slide", 782400, -15, ('keys', [(0., .18), (.55, -.10), (1.16, .20)]),
         {'ROOM': -18}, 'SFX'),
    22: ("plop", 840000, -8, .20, {'HALL': -20}, 'SFX'),
    23: ("name gathering air", 840000, -33, 0., {'HALL': -14}, 'SFX'),
    24: ("head-up bloop", 864000, -19, .20, {'ROOM': -18}, 'SFX'),
    25: ("wet snort", 1070400, -8, .18, {'ROOM': -18, 'HALL': -22}, 'SFX'),
}


def synthesize():
    t0 = time.time()
    print("[1] instruments / note tables", flush=True)

    PIZZ_A_TABLE = [
        (1, 50, .9, .80), (2, 53, .5, .50), (3, 45, .9, .62), (4, 50, .9, .72),
        (5.5, 48, .5, .48), (7, 43, .9, .60), (7.5, 45, .5, .42),
        (8, 50, .9, .66), (10, 43, 1.2, .58), (11, 45, .5, .52), (11.5, 48, .5, .46),
        (12, 50, .9, .78), (13.5, 45, .45, .50), (14, 50, .45, .72),
        (14.5, 53, .45, .58), (15, 55, .45, .62), (15.5, 56, .45, .60),
        (16, 57, .45, .74), (16.5, 55, .45, .56), (17, 53, .45, .54),
        (17.5, 52, .45, .50), (18, 50, .45, .52), (20, 45, .9, .66),
        (21, 52, .6, .46), (22, 45, 1.0, .56),
    ]
    PIZZ_B_TABLE = [
        (24, 38, 1.2, .85), (24, 50, 1.0, .60), (25.5, 45, .45, .50),
        (26, 50, .9, .60), (27, 54, .8, .55), (28, 43, 1.2, .75),
        (29.5, 50, .45, .45), (30, 47, .9, .55), (31.5, 50, .45, .42),
        (32, 45, .9, .66), (33, 52, .8, .46), (34, 50, .9, .70),
        (35, 45, .5, .50), (36, 47, 1.2, .50), (38, 52, .8, .56),
        (39, 45, .8, .62), (40, 38, 1.2, .75), (40, 50, 1.2, .60),
    ]
    CEL_A_TABLE = [
        (4.5, 77, .5, .60, -.18), (5, 81, 1, .66, +.18),
        (6, 76, .5, .55, -.18), (6.5, 79, 1.5, .62, +.18),
        (10, 83, 2, .50, 0),
        (16.5, 77, .5, .60, -.18), (17, 81, 1, .66, +.18),
        (18, 76, .5, .52, -.18), (18.5, 79, 1, .58, +.18),
        (20, 76, 1, .55, -.10), (21, 79, 1, .62, 0), (22, 85, 1.1, .70, +.10),
    ]
    CEL_B_TABLE = [
        (24, 74, 1, .72, 0), (24, 86, 1, .55, 0),
        (24.5, 78, .5, .66, -.18), (25, 81, 1, .72, +.18),
        (26, 76, .5, .62, -.18), (26.5, 79, 1, .68, +.18), (27.5, 74, 1.5, .70, 0),
        (30.5, 78, .5, .62, -.18), (31, 81, 1, .68, +.18),
        (32, 76, .5, .60, -.18), (32.5, 79, 1, .66, +.18), (33.5, 74, 1.5, .74, 0),
        (34.5, 78, .5, .62, -.18), (35, 81, 1, .68, +.18),
        (38, 76, .5, .56, -.18), (38.5, 79, 1, .62, +.18),
        (40, 74, 1.2, .72, 0), (40, 78, 1.2, .50, -.12), (40, 86, 1.2, .50, +.12),
    ]
    # BELL entries: (sample, midi, ring_beats, vel, pan)
    BELL_TABLE = [
        (24 * 30000, 90, 2, .40, -.30), (24 * 30000, 93, 2, .34, +.30),
    ]
    letters_midi = [83, 86, 86, 90, 88, 93, 90, 95, 98]
    letters_vel = [.42, .45, .45, .50, .48, .55, .50, .60, .28]
    for k in range(9):
        pan = -.42 + .12 * k if k < 8 else +.50
        BELL_TABLE.append((840000 + 5000 * k, letters_midi[k], 2, letters_vel[k], pan))
    BELL_TABLE += [
        (int(30.5 * 30000), 90, 1.5, .35, -.25), (int(31 * 30000), 93, 1.5, .36, +.25),
        (int(32 * 30000), 88, 1.5, .33, -.25), (int(32.5 * 30000), 91, 1.5, .35, +.25),
        (int(33.5 * 30000), 86, 2, .38, 0),
        (int(34 * 30000), 86, 2, .30, -.30), (int(34 * 30000), 90, 2, .30, +.30),
        (int(40 * 30000), 90, 1.2, .30, -.30), (int(40 * 30000), 93, 1.2, .36, +.30),
    ]
    STR_CHORDS = [
        (24, 28, [50, 57, 62, 66], 0, .16, .50),
        (28, 32, [43, 59, 62, 67], 0, .30, .50),
        (32, 34, [45, 62, 64, 67], -.5, .30, .45),
        (34, 36, [50, 57, 62, 66], 0, .30, .35),
        (36, 38, [47, 57, 62, 66], -4, .35, .45),
        (38, 39, [52, 59, 62, 67], -2, .22, .35),
        (39, 40, [45, 61, 64, 67], -1, .22, .30),
        (40, 41.6, [50, 57, 62, 66, 69], +.5, .08, .10),
    ]

    PIZZ_A = np.zeros((N, 2)); PIZZ_B = np.zeros((N, 2))
    CEL_A = np.zeros((N, 2)); CEL_B = np.zeros((N, 2))
    BELLBUS = np.zeros((N, 2)); STR = np.zeros((N, 2))

    for i, (b, m, db, v) in enumerate(PIZZ_A_TABLE):
        y = pk(pizz(m, db * BEAT, 2027100 + i))
        put(PIZZ_A, y, int(round(b * 30000)), -11 + 20 * np.log10(v), -.08)
    for i, (b, m, db, v) in enumerate(PIZZ_B_TABLE):
        y = pk(pizz(m, db * BEAT, 2027100 + i))
        put(PIZZ_B, y, int(round(b * 30000)), -12 + 20 * np.log10(v), -.08)
    for i, (b, m, db, v, pan) in enumerate(CEL_A_TABLE):
        y = pk(modal(m, db * BEAT, CEL, 2027200 + i, ham=.05))
        put(CEL_A, y, int(round(b * 30000)), -14 + 20 * np.log10(v), pan)
    for i, (b, m, db, v, pan) in enumerate(CEL_B_TABLE):
        y = pk(modal(m, db * BEAT, CEL, 2027200 + i, ham=.05))
        put(CEL_B, y, int(round(b * 30000)), -13 + 20 * np.log10(v), pan)
    for i, (n0, m, ring, v, pan) in enumerate(BELL_TABLE):
        y = pk(modal(m, ring * BEAT, BELL, 2027300 + i, beat=.6, ham=.02))
        put(BELLBUS, y, n0, -20 + 20 * np.log10(v), pan)
    for ci, (b0, b1, notes, chord_db, att, rel) in enumerate(STR_CHORDS):
        start = int(round(b0 * 30000))
        dur = (b1 - b0) * BEAT
        pans = [-.10, -.45, +.20, +.45] + ([0.] if len(notes) == 5 else [])
        for ni, (m, pan) in enumerate(zip(notes, pans)):
            o = strnote(m, dur, att, rel, 2027400 + 10 * ci + ni)
            a = (pan + 1) * np.pi / 4
            g = np.array([2 ** .5 * np.cos(a), 2 ** .5 * np.sin(a)])
            lvl = 10 ** ((-29 + chord_db) / 20)
            mlen = min(len(o), N - start)
            STR[start:start + mlen] += o[:mlen] * g[None, :] * lvl
    print(f"    instruments done in {time.time()-t0:.1f}s", flush=True)

    print("[2] reverbs / music buses", flush=True)
    HALL = ir([1.5, 1.3, .7], 1.8, .022, 2027900)
    ROOM = ir([.30, .28, .18], .40, .007, 2027910)

    def music_bus(dry, send_db):
        send = 10 ** (send_db / 20) * dry
        wet = sg.fftconvolve(send, HALL, axes=0)[:N]
        b = flt(dry + wet, 45, 'highpass')
        return b

    MUS_A = music_bus(PIZZ_A + CEL_A, -19)
    MUS_B = music_bus(PIZZ_B + CEL_B + BELLBUS + STR, -13)
    raw_A = lufs(MUS_A[28800:691200])
    raw_B = lufs(MUS_B[720000:1200000])
    trim_A = -23.0 - raw_A
    trim_B = -20.5 - raw_B
    MUS_A *= 10 ** (trim_A / 20)
    MUS_B *= 10 ** (trim_B / 20)
    print(f"    MUS_A raw {raw_A:.3f} LUFS, trim {trim_A:+.3f} dB -> {lufs(MUS_A[28800:691200]):.3f}", flush=True)
    print(f"    MUS_B raw {raw_B:.3f} LUFS, trim {trim_B:+.3f} dB -> {lufs(MUS_B[720000:1200000]):.3f}", flush=True)
    print(f"    HALL {HALL.shape}, ROOM {ROOM.shape}", flush=True)

    print("[3] cues 1-25 + wind", flush=True)
    SFX = np.zeros((N, 2)); ROLL = np.zeros((N, 2)); AMB = np.zeros((N, 2))
    ROOM_SEND = np.zeros((N, 2)); HALL_SEND = np.zeros((N, 2))

    def place_cue(meta_key, raws, cue_no):
        name, n0, peak_db, pan_spec, sends, bus_name = CUE_META[meta_key]
        bus = {'SFX': SFX, 'ROLL': ROLL}[bus_name]
        for ri, y in enumerate(raws):
            pan = pan_spec
            pan_arr = None
            if isinstance(pan_spec, tuple) and pan_spec[0] == 'lin':
                _, p0, p1 = pan_spec
                pan_arr = np.linspace(p0, p1, len(y))
                pan = None
            elif isinstance(pan_spec, tuple) and pan_spec[0] == 'keys':
                _, keys = pan_spec
                tt = np.arange(len(y)) / FS
                pan_arr = np.interp(tt, [k[0] for k in keys], [k[1] for k in keys])
                pan = None
            if ri == 0:
                p = pan_spec if not isinstance(pan_spec, tuple) else (pan_spec[1] if pan_spec[0] == 'lin' else -.45)
            # for cue 19, CUE_META 19 / 19.1 carry individual pan
            if meta_key in (19, 19.1):
                pan_spec_use = CUE_META[meta_key][3]
            else:
                pan_spec_use = pan_spec
            pan = pan_spec_use
            pan_arr = None
            if isinstance(pan_spec_use, tuple) and pan_spec_use[0] == 'lin':
                pan_arr = np.linspace(pan_spec_use[1], pan_spec_use[2], len(y)); pan = None
            elif isinstance(pan_spec_use, tuple) and pan_spec_use[0] == 'keys':
                tt = np.arange(len(y)) / FS
                pan_arr = np.interp(tt, [k[0] for k in pan_spec_use[1]], [k[1] for k in pan_spec_use[1]]); pan = None
            sig = put_stereo(bus, y, n0, peak_db, pan=pan, pan_arr=pan_arr)
            for send_name, send_db in sends.items():
                sb = ROOM_SEND if send_name == 'ROOM' else HALL_SEND
                m = min(len(sig), N - n0)
                sb[n0:n0 + m] += sig[:m] * 10 ** (send_db / 20)

    for cue in list(range(1, 19)) + list(range(20, 26)):
        raws = build_cue(cue)
        if cue == 19:
            raws = build_cue(19)
            place_cue(19, [raws[0]], 19)
            place_cue(19.1, [raws[1]], 19)
        else:
            place_cue(cue, raws, cue)
    print(f"    cues placed in {time.time()-t0:.1f}s", flush=True)

    # wind cue 26
    T_w = 25.73 - .10
    nw = S(T_w)
    tw = np.arange(nw) / FS
    bed = np.zeros((nw, 2))
    for c, seed in enumerate((2027760, 2027761)):
        w = nz(nw, seed)
        l1 = pk(flt(w, [180, 500], 'bandpass'))
        fc = 620 + 120 * np.sin(2 * np.pi * .13 * tw) + 60 * np.sin(2 * np.pi * .31 * tw + 1)
        l2 = pk(svf(w, fc, 6))
        y = pk(l1 * 1. + l2 * .6)
        # cue layer sum: last 5 ms faded linearly
        m = S(.005)
        y[-m:] *= np.linspace(1, 0, m)
        bed[:, c] = y
    bed *= 10 ** (-42 / 20) / np.sqrt((bed ** 2).mean())
    key_t = np.array([.10, .90, 4.40, 4.90, 7.35, 7.90, 14.30, 14.45, 14.98, 15.00, 16.50, 18.00, 25.73])
    key_db = np.array([-60, 0, 0, -3, -3, 0, 0, -9, -9, -4, 0, -2, -2])
    gain_db = np.interp(.10 + tw, key_t, key_db)
    bed *= (10 ** (gain_db / 20))[:, None]
    n0w = S(.10)
    AMB[n0w:n0w + nw] += bed
    print(f"    wind placed in {time.time()-t0:.1f}s", flush=True)

    print("[4] voice L01-L06", flush=True)
    VOICE = [
        # id, start, end_span, in_gain, out_rms, sends, eq_extra
        ('L01', 76800, 192576, 3.23, -19.6, {'ROOM': -22}),
        ('L02', 235200, 330432, 1.97, -19.2, {'ROOM': -22}),
        ('L03', 427200, 492576, 1.40, -19.0, {'ROOM': -24}),
        ('L04', 604800, 668400, 1.74, -19.0, {'ROOM': -24}),
        ('L05', 888000, 1006368, 2.72, -18.4, {'ROOM': -22, 'HALL': -19}),
        ('L06', 1094400, 1135680, 2.78, -19.4, {}),
    ]
    VOX = np.zeros((N, 2))
    voice_spans = []
    voice_metrics = []

    def process_voice(vid, start, end, in_gain, out_rms, thr):
        xin, sr = sf.read(os.path.join(VOICE_DIR, vid + '.wav'), dtype='float64')
        assert sr == FS and xin.ndim == 1
        x = xin * 10 ** (in_gain / 20)
        x = flt(x, 85, 'highpass')
        x = peq(x, 280, -2.0, 1.0)
        if vid == 'L05':
            x = peq(x, 3200, 1.5, .9)
            x = peq(x, 190, 1.5, .8)
        else:
            x = peq(x, 3200, 2.5, .9)
            if vid == 'L01':
                x = peq(x, 8000, 1.0, .8)
        x = comp(x, thr=thr)
        x = deess(x)
        x *= 10 ** ((out_rms - active_rms(x)) / 20)
        xl, min_g = tp_limit(x[:, None], -5.0, return_min_gain=True)
        xl = xl[:, 0]
        m = 240
        xl[:m] *= np.linspace(0, 1, m)
        xl[-m:] *= np.linspace(1, 0, m)
        return xl, xin, min_g

    for vid, start, end, in_gain, out_rms, sends in VOICE:
        xl, xin, min_g = process_voice(vid, start, end, in_gain, out_rms, -26.)
        red_db = -20 * np.log10(min_g)
        rerun = False
        if red_db > 6.0:
            xl, xin, min_g = process_voice(vid, start, end, in_gain, out_rms, -29.)
            red_db = -20 * np.log10(min_g)
            rerun = True
        m = len(xl)
        VOICE_SPAN = (start, end)
        voice_spans.append(VOICE_SPAN)
        VOX[start:start + m, 0] += xl
        VOX[start:start + m, 1] += xl
        for send_name, send_db in sends.items():
            sb = ROOM_SEND if send_name == 'ROOM' else HALL_SEND
            sb[start:start + m, 0] += xl * 10 ** (send_db / 20)
            sb[start:start + m, 1] += xl * 10 ** (send_db / 20)
        voice_metrics.append({
            'id': vid, 'file_frames': len(xin), 'start': start, 'span_end': end,
            'file_end': start + m, 'in_active_rms': active_rms(xin * 10 ** (in_gain / 20)),
            'out_target_rms': out_rms, 'pre_limit_predicted_rms': out_rms,
            'limiter_max_reduction_db': red_db, 'rerun_thr_-29': rerun,
            'processed_active_rms': active_rms(xl),
            'peak_dbfs': 20 * np.log10(np.abs(xl).max()),
        })
        print(f"    {vid}: len {m}, limiter red {red_db:.2f} dB, rerun={rerun}, "
              f"activeRMS {active_rms(xl):.2f}, peak {20*np.log10(np.abs(xl).max()):.2f}", flush=True)

    print("[5] returns, ducking, balance", flush=True)
    FX_ROOM = sg.fftconvolve(ROOM_SEND, ROOM, axes=0)[:N]
    FX_HALL = sg.fftconvolve(HALL_SEND, HALL, axes=0)[:N]

    def duck(spans):
        n = np.arange(N)
        g = np.zeros(N)
        for a, b, d, pre, post in spans:
            g = np.minimum(g, -d * (.5 - .5 * np.cos(np.pi * np.interp(n, [a - pre, a, b, b + post], [0, 1, 1, 0]))))
        return 10 ** (g / 20)[:, None]

    spans_mus = []
    for (a, b) in voice_spans:
        post = 16800 if a == 888000 else 9600
        spans_mus.append((a, b, 8, 5760, post))
    spans_mus.append((1070400, 1094400, 6, 1920, 9600))
    spans_roll = [(a, b, 5, 5760, 16800 if a == 888000 else 9600) for (a, b) in voice_spans]
    spans_amb = [(a, b, 3, 5760, 16800 if a == 888000 else 9600) for (a, b) in voice_spans]
    d_mus = duck(spans_mus); d_roll = duck(spans_roll); d_amb = duck(spans_amb)

    n = np.arange(N)
    gate = np.ones(N)
    gate[(n >= 689280) & (n < 693120)] = .5 + .5 * np.cos(np.pi * (n[(n >= 689280) & (n < 693120)] - 689280) / (693120 - 689280))
    gate[n >= 693120] = 0.
    gate = gate[:, None]

    # MUS_B trim target may be adjusted once after balance check
    mus_b_target = -20.5
    balance = None
    pre = None
    for attempt in range(2):
        mus_b_gain = 10 ** ((mus_b_target - (-20.5)) / 20)
        MB = MUS_B * mus_b_gain
        music_ducked = (MUS_A * gate + MB) * d_mus
        pre = VOX + music_ducked + SFX + ROLL * d_roll + AMB * d_amb + FX_ROOM + FX_HALL
        vs, ve = 888000, 1006368
        # voice loudness: dry voice with returns? design says voice loudness minus ducked music;
        # measure dry VOX (centre signal) and ducked music bus over L05.
        voice_l = lufs(VOX[vs:ve])
        music_l = lufs(music_ducked[vs:ve])
        balance = voice_l - music_l
        print(f"    balance attempt {attempt}: voice {voice_l:.3f} LUFS - music {music_l:.3f} LUFS = {balance:.3f} LU (target 9..14)", flush=True)
        if 9.0 <= balance <= 14.0:
            break
        if attempt == 0:
            if balance < 9.0:
                mus_b_target = -22.0
            else:
                mus_b_target = -19.0
            print(f"    applying one-step balance adjustment: MUS_B target -> {mus_b_target}", flush=True)

    print(f"[6] master (pre-master peak {np.abs(pre).max():.4f}, rms {np.sqrt((pre**2).mean()):.5f})", flush=True)
    y = master(pre)
    print(f"    master done in {time.time()-t0:.1f}s", flush=True)

    # diagnostics on final master
    metrics = {
        'trim_A_db': float(trim_A), 'trim_B_db': float(trim_B),
        'mus_a_lufs': float(lufs(MUS_A[28800:691200])),
        'mus_b_lufs': float(lufs(MUS_B[720000:1200000] * 10 ** ((mus_b_target - (-20.5)) / 20))),
        'mus_b_target': float(mus_b_target),
        'balance_lu': float(balance),
        'voice_metrics': voice_metrics,
        'pre_peak': float(np.abs(pre).max()),
        'final_peak': float(np.abs(y).max()),
        'final_rms': float(np.sqrt((y ** 2).mean())),
        'lufs_after_master': float(lufs(y)),
    }
    print("METRICS " + repr(metrics), flush=True)
    return y, metrics


def main():
    y, metrics = synthesize()
    # sanity
    assert y.shape == (N, 2)
    assert np.isfinite(y).all()
    assert np.abs(y).max() < 1.0
    assert np.all(y[:4800] == 0.0)
    assert np.all(y[1235040:] == 0.0)
    sf.write(OUT_WAV, y, FS, subtype='PCM_24')
    print(f"wrote {OUT_WAV} ({os.path.getsize(OUT_WAV)} bytes)", flush=True)


if __name__ == '__main__':
    main()
