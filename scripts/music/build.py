"""Музыка приложения: public/music/christmas.mp3.

Народная английская «We Wish You a Merry Christmas» (общественное достояние) в собственной аранжировке:
все звуки считаются здесь, чужих записей и семплов нет. Нужны numpy и ffmpeg: `npm run music:build`.
"""
import subprocess
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[2] / "public/music/christmas.mp3"
SR = 44100
BEAT = 60 / 132
rng = np.random.default_rng(26)

NOTE = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
def midi(n):  # "F#4"
    return NOTE[n[0]] + ("#" in n) + 12 * (int(n[-1]) + 1)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

# (нота, доли); такт — три доли, перед куплетом и припевом затакт
VERSE = "G4 1 G4 .5 A4 .5 G4 .5 F#4 .5 E4 1 E4 1 E4 1 A4 1 A4 .5 B4 .5 A4 .5 G4 .5 F#4 1 D4 1 D4 1 B4 1 B4 .5 C5 .5 B4 .5 A4 .5 G4 1 E4 1 D4 .5 D4 .5 E4 1 A4 1 F#4 1 G4 2"
CHORUS = "G4 1 G4 1 G4 1 F#4 2 F#4 1 G4 1 F#4 1 E4 1 D4 2 A4 1 B4 1 A4 1 G4 1 D5 1 D4 1 D4 .5 D4 .5 E4 1 A4 1 F#4 1 G4 2"
CHORDS = dict(G="G2 B3 D4 G4", C="C3 G3 C4 E4", A="A2 A3 C#4 E4", D="D3 A3 D4 F#4", B="B2 A3 B3 D#4", Em="E3 G3 B3 E4", G7="D3 G3 B3 D4")
V_CH = ["G", "C", "A", "D", "B", "Em", ("C", "D", "D"), "G"]
C_CH = ["G", "D", "Em", "D", "G", "G7", ("C", "D", "D"), "G"]

def parse(line):
    w = line.split()
    return [(midi(n), float(d)) for n, d in zip(w[::2], w[1::2])]

BARS = 4 + 8 * 5 + 2
N = int((BARS * 3 * BEAT + 5) * SR)
dry, wet = np.zeros((N, 2)), np.zeros((N, 2))

def put(sig, at, gain, pan=0.0, send=0.35):
    i = int(max(0, at) * SR)
    sig = sig[: N - i] * gain
    st = np.stack([sig * np.sqrt((1 - pan) / 2), sig * np.sqrt((1 + pan) / 2)], 1)
    dry[i : i + len(sig)] += st
    wet[i : i + len(sig)] += st * send

def tone(m, dur, partials, attack=0.003):
    t = np.arange(int(dur * SR)) / SR
    s = sum(a * np.sin(2 * np.pi * hz(m) * k * t + p) * np.exp(-t / d) for k, a, d, p in partials if hz(m) * k < 16000)
    s *= np.minimum(1, t / attack)
    return s * np.minimum(1, (dur - t) / 0.05)

box = lambda m: tone(m, 2.6, [(1, 1, .75, 0), (2.0, .28, .4, 0), (4.0, .22, .16, 0), (6.27, .1, .07, 0)])
bell = lambda m: tone(m, 4, [(1, .8, 1.5, 0), (2.0, .5, 1.0, 0), (2.997, .22, .6, 1), (4.2, .16, .35, 0), (5.43, .08, .2, 0)], .002)
harp = lambda m: tone(m, 2.4, [(k, 1 / k**1.7, .9 / k**.6, 0) for k in range(1, 8)], .004)
bass = lambda m, d: tone(m, d, [(1, 1, .9, 0), (2, .35, .5, 0), (3, .12, .3, 0)], .012)

def strings(m, dur):
    n = int((dur + .5) * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for cents in (-7, 0, 6):
        f = hz(m) * 2 ** (cents / 1200)
        ph = 2 * np.pi * f * t + .25 * np.sin(2 * np.pi * 4.7 * t + cents)
        s += sum(np.sin(k * ph + cents * k) / k**1.9 for k in range(1, 9))
    return s / 3 * np.clip(t / .28, 0, 1) * np.clip((dur + .5 - t) / .5, 0, 1)

def sleigh():
    n = int(.28 * SR)
    t = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * t + p) for f, p in zip(rng.uniform(4200, 9500, 14), rng.uniform(0, 6, 14)))
    return s / 14 * np.exp(-t / .06) * np.minimum(1, t / .004)

def human(): return rng.normal(0, .006)

def melody(line, bar, voice, gain, up=12, pan=0.0, pickup=True):
    t = bar * 3
    if pickup: put(voice(midi("D4") + up), (t - 1) * BEAT + human(), gain * .8, pan)
    for i, (m, d) in enumerate(parse(line)):
        accent = 1.0 if abs(t % 3) < .01 else .82
        put(voice(m + up), t * BEAT + human(), gain * accent * rng.uniform(.94, 1.04), pan)
        t += d

def backing(chords, bar, full):
    for b, c in enumerate(chords):
        for q, name in enumerate(c if isinstance(c, tuple) else (c, c, c)):
            low, *rest = [midi(n) for n in CHORDS[name].split()]
            at = ((bar + b) * 3 + q) * BEAT
            split = isinstance(c, tuple)
            if q == 0 or (split and c[q] != c[q - 1]): put(bass(low, 1.6), at + human(), .3, 0, .12)
            if q or split:
                for k, m in enumerate(rest): put(harp(m), at + k * .012 + human(), .075, -.35 + .25 * k)
            if full:
                put(sleigh(), at, .1 if q == 0 else .055, .45, .3)
                put(sleigh(), at + BEAT / 2, .03, .45, .3)
        if full or full is None:
            parts = [(c, 3)] if not isinstance(c, tuple) else [(c[0], 1), (c[1], 2)]
            at = (bar + b) * 3 * BEAT
            for name, d in parts:
                for k, n in enumerate(CHORDS[name].split()[1:]): put(strings(midi(n), d * BEAT), at, .036, [-.6, 0, .6][k], .5)
                at += d * BEAT

# вступление — конец куплета, дальше куплет, припев, куплет, припев, куплет
tail = " ".join(VERSE.split()[-26:])
melody(tail, 0, box, .2, pickup=False); backing(V_CH[4:], 0, False)
form = [(VERSE, V_CH, False), (CHORUS, C_CH, None), (VERSE, V_CH, True), (CHORUS, C_CH, None), (VERSE, V_CH, True)]
for i, (line, chords, full) in enumerate(form):
    bar = 4 + 8 * i
    melody(line, bar, box, .24)
    if i: melody(line, bar, lambda m: strings(m, .32), .05, 0, -.2)
    if full: melody(line, bar, bell, .11, 12, .25)
    backing(chords, bar, full)
end = (4 + 40) * 3 * BEAT
for k, n in enumerate("G3 B3 D4 G4 B4 D5 G5 B5 D6 G6".split()): put(bell(midi(n)), end + k * .085, .1, -.5 + k * .1, .6)
put(bass(midi("G2"), 3), end, .3)

# зал: затухающий шум, свёртка через БПФ
n = int(2.4 * SR); t = np.arange(n) / SR
ir = rng.normal(size=(n, 2)) * np.exp(-t / .42)[:, None] * np.clip(t / .012, 0, 1)[:, None]
f = np.fft.rfftfreq(size := 1 << (N + n).bit_length(), 1 / SR)
soft = 1 / (1 + (f / 4200) ** 2)
ir /= np.sqrt((ir**2).sum(0))
rev = np.stack([np.fft.irfft(np.fft.rfft(wet[:, c], size) * np.fft.rfft(ir[:, c], size) * soft, size)[:N] for c in (0, 1)], 1)
mix = dry + rev * .75
mix = np.tanh(mix / np.abs(mix).max() * 1.15) * .5
mix[-SR:] *= np.linspace(1, 0, SR)[:, None]

OUT.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-", "-map_metadata", "-1", "-b:a", "96k", str(OUT)],
               input=(mix * 32767).astype("<i2").tobytes(), check=True)
print(f"{OUT.name}: {N / SR:.1f} с, {OUT.stat().st_size // 1024} КБ")
