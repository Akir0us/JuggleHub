"""Генератор оригинального UK Speed Garage / Bouncing-Yaris грува для танца Барона-Романа.

Только stdlib Python (22050 Гц, моно, 16-bit PCM WAV).
Темп: 139.5349 BPM (2 удара = ровно 0.86 с — 100% синхрон с CSS-анимацией baronMemeGroove).
Длительность: 2 такта (8 ударов = 3.44 с, ~148 КБ), бесшовный цикл без щелчков на стыке.
"""
from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path
from typing import List

SR = 22050
LOOP_CYCLES = 4  # 4 цикла танца по 0.86 с = 8 ударов (2 такта) = 3.44 с
CYCLE_SEC = 0.86
LOOP_SEC = LOOP_CYCLES * CYCLE_SEC
NUM_SAMPLES = int(round(LOOP_SEC * SR))
OUT_WAV = Path(__file__).resolve().parent.parent / "src" / "juggle_hub" / "ui" / "city" / "baron_groove.wav"


def _midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def _mix_wrap(buf: List[float], start_idx: int, chunk: List[float], gain: float = 1.0) -> None:
    """Смешивает сэмплы в кольцевой буфер для идеального бесшовного лупа."""
    n = len(buf)
    for i, val in enumerate(chunk):
        buf[(start_idx + i) % n] += val * gain


def _synth_kick(dur_s: float = 0.19) -> List[float]:
    n = int(dur_s * SR)
    out: List[float] = []
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 47.0 + 135.0 * math.exp(-t * 36.0)
        phase += 2.0 * math.pi * freq / SR
        body = math.sin(phase) * math.exp(-t * 14.5)
        click = math.sin(2.0 * math.pi * 1250.0 * t) * math.exp(-t * 140.0) * 0.28
        env = min(1.0, t / 0.0025)
        out.append(math.tanh((body + click) * 1.45) * env)
    return out


def _synth_snare_clap(rng: random.Random, dur_s: float = 0.14) -> List[float]:
    n = int(dur_s * SR)
    out: List[float] = []
    lp1 = 0.0
    lp2 = 0.0
    for i in range(n):
        t = i / SR
        # Сдвоенный микро-хлопок + упругий гаражный снейр
        burst = 1.0
        if t < 0.011:
            burst = 0.65
        elif t < 0.017:
            burst = 1.15
        noise = rng.uniform(-1.0, 1.0)
        lp1 += 0.42 * (noise - lp1)
        lp2 += 0.12 * (lp1 - lp2)
        hp_noise = lp1 - lp2
        tone = math.sin(2.0 * math.pi * (195.0 + 45.0 * math.exp(-t * 45.0)) * t) * math.exp(-t * 30.0)
        env = math.exp(-t * 26.0) * min(1.0, t / 0.0015)
        out.append((hp_noise * 0.78 * burst + tone * 0.42) * env)
    return out


def _synth_hat(rng: random.Random, open_hat: bool = False) -> List[float]:
    dur_s = 0.12 if open_hat else 0.042
    decay = 24.0 if open_hat else 78.0
    n = int(dur_s * SR)
    out: List[float] = []
    prev = 0.0
    for i in range(n):
        t = i / SR
        noise = rng.uniform(-1.0, 1.0)
        # Простой high-pass для хрустящего хэта
        hp = noise - prev * 0.86
        prev = noise
        metal = math.sin(2.0 * math.pi * 6400.0 * t) * 0.16 + math.sin(2.0 * math.pi * 8750.0 * t) * 0.12
        env = math.exp(-t * decay) * min(1.0, t / 0.0012)
        out.append((hp * 0.65 + metal) * env)
    return out


def _synth_m1_organ_bass(midi: float, dur_s: float = 0.18, bright: float = 1.0) -> List[float]:
    """Фирменный упругий перкуссионный M1-орган/бас UK Speed Garage."""
    f0 = _midi_to_hz(midi)
    n = int(dur_s * SR)
    out: List[float] = []
    lp = 0.0
    # Гармоники классического хаус/гараж органа: 1x, 2x, 3x, 4x, 6x
    for i in range(n):
        t = i / SR
        atk = min(1.0, t / 0.003)
        body_env = math.exp(-t * 11.5)
        pluck_env = math.exp(-t * 34.0)
        w = 2.0 * math.pi * f0 * t
        sig = (
            1.00 * math.sin(w)
            + 0.62 * math.sin(2.0 * w) * (0.45 + 0.55 * pluck_env)
            + 0.42 * math.sin(3.0 * w) * pluck_env * bright
            + 0.24 * math.sin(4.0 * w) * pluck_env * bright
            + 0.12 * math.sin(6.0 * w) * math.exp(-t * 55.0) * bright
        )
        # Саб-подкладка для упругого «баунса»
        sub = 0.52 * math.sin(0.5 * w) * math.exp(-t * 9.0)
        raw = (sig * 0.58 + sub) * body_env * atk
        # Динамический тёплый low-pass фильтр (открывается на атаке)
        cutoff = 0.20 + 0.48 * pluck_env * bright
        lp += cutoff * (raw - lp)
        out.append(math.tanh(lp * 1.35))
    return out


def _synth_chord_stab(midis: List[float], dur_s: float = 0.24) -> List[float]:
    """Мягкий тёплый гаражный аккорд-стаб на слабых долях."""
    n = int(dur_s * SR)
    out: List[float] = []
    lp = 0.0
    freqs = [_midi_to_hz(m) for m in midis]
    for i in range(n):
        t = i / SR
        atk = min(1.0, t / 0.006)
        env = math.exp(-t * 10.5) * atk
        val = 0.0
        for idx, f in enumerate(freqs):
            det = 1.0 + (idx - 1) * 0.003
            val += math.sin(2.0 * math.pi * f * det * t) + 0.30 * math.sin(4.0 * math.pi * f * t) * math.exp(-t * 18.0)
        val /= max(1, len(freqs))
        lp += (0.24 + 0.22 * math.exp(-t * 14.0)) * (val * env - lp)
        out.append(lp)
    return out


def build_baron_groove_wav(target: Path = OUT_WAV) -> Path:
    rng = random.Random(202612)
    buf = [0.0] * NUM_SAMPLES

    # 32 шестнадцатых на 2 такта, с лёгким UK-Garage свингом (шаффлом) на нечётных 16-х
    step_sec = LOOP_SEC / 32.0
    swing = 0.14

    def step_pos(step: int) -> int:
        extra = swing * step_sec if (step % 2 == 1) else 0.0
        return int(round((step * step_sec + extra) * SR)) % NUM_SAMPLES

    kick = _synth_kick()
    snare = _synth_snare_clap(rng)
    hat_c = _synth_hat(rng, open_hat=False)
    hat_o = _synth_hat(rng, open_hat=True)

    # 2-step UK Speed Garage бочка (качает синхронно с 0.86s баунсом!)
    kick_steps = {0: 1.0, 6: 0.72, 8: 0.92, 10: 0.58, 16: 1.0, 22: 0.74, 24: 0.90, 27: 0.62, 30: 0.55}
    for st, g in kick_steps.items():
        _mix_wrap(buf, step_pos(st), kick, g * 0.92)

    # Чёткие хлопки/снейры на 2 и 4 долях + призрачный гаражный гост-снейр
    snare_steps = {4: 0.72, 12: 0.76, 15: 0.28, 20: 0.72, 28: 0.78, 31: 0.30}
    for st, g in snare_steps.items():
        _mix_wrap(buf, step_pos(st), snare, g * 0.74)

    # Шаффл хай-хэтов (закрытые + открытые на off-beat)
    for st in range(32):
        if st in (2, 10, 18, 26):
            _mix_wrap(buf, step_pos(st), hat_o, 0.28)
        elif st % 2 == 1 or st in (0, 6, 14, 22, 30):
            vel = 0.22 if st % 4 == 2 else 0.15
            _mix_wrap(buf, step_pos(st), hat_c, vel)

    # Иконичная прыгучая M1-орган бас-линия в фа-миноре (F2=41, Ab2=44, Bb2=46, C3=48, Eb3=51)
    bass_pattern = [
        (0, 41, 0.20, 1.05, 0.95),
        (3, 41, 0.16, 0.90, 0.85),
        (6, 44, 0.18, 1.00, 0.90),
        (8, 48, 0.17, 1.10, 0.92),
        (11, 46, 0.16, 0.95, 0.88),
        (14, 44, 0.17, 0.92, 0.86),
        (16, 41, 0.20, 1.05, 0.95),
        (19, 44, 0.16, 0.95, 0.86),
        (22, 46, 0.18, 1.05, 0.92),
        (24, 51, 0.16, 1.15, 0.90),
        (26, 48, 0.15, 1.00, 0.86),
        (28, 46, 0.17, 0.96, 0.88),
        (30, 44, 0.15, 0.92, 0.84),
    ]
    for st, midi, dur, bright, gain in bass_pattern:
        note = _synth_m1_organ_bass(midi, dur_s=dur, bright=bright)
        _mix_wrap(buf, step_pos(st), note, gain * 0.78)

    # Тёплые фоновые гаражные стабы (Fm9 -> Eb6/9)
    stab_fm9 = _synth_chord_stab([60, 63, 67, 70], dur_s=0.22)
    stab_eb = _synth_chord_stab([58, 62, 65, 70], dur_s=0.22)
    for st, stab, g in ((2, stab_fm9, 0.30), (14, stab_fm9, 0.22), (18, stab_eb, 0.28), (30, stab_eb, 0.24)):
        _mix_wrap(buf, step_pos(st), stab, g)

    # Мягкий мастер-фильтр (тёплый low-pass + лёгкая сатурация + нормализация)
    lp = 0.0
    filtered: List[float] = []
    for x in buf:
        lp += 0.68 * (x - lp)
        filtered.append(math.tanh(lp * 1.15))

    peak = max(abs(x) for x in filtered) or 1.0
    scale = 0.88 / peak
    pcm = bytearray()
    for x in filtered:
        s16 = max(-32767, min(32767, int(round(x * scale * 32767.0))))
        pcm.extend(struct.pack("<h", s16))

    target.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(target), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(bytes(pcm))
    return target


if __name__ == "__main__":
    out = build_baron_groove_wav()
    print(f"OK: {out} ({out.stat().st_size / 1024:.1f} KB, {LOOP_SEC:.2f}s @ {60.0 / (CYCLE_SEC / 2.0):.2f} BPM)")
