"""Генератор фирменного звука уведомления «О-оу!» (в духе ICQ / Аськи) для Juggle Hub.

Использует только stdlib Python (главный формантный синтез двух слогов «Uh» -> «Oh!»).
Выходной файл: src/juggle_hub/ui/icq_uhoh.wav (можно в любой момент заменить своим .wav!).
"""
from __future__ import annotations

import math
import struct
import wave
from pathlib import Path
from typing import List, Tuple

SR = 22050
OUT_WAV = Path(__file__).resolve().parent.parent / "src" / "juggle_hub" / "ui" / "icq_uhoh.wav"


class Resonator:
    """Простой 2-полюсный формантный резонатор (фильтр речевого тракта)."""

    def __init__(self) -> None:
        self.y1 = 0.0
        self.y2 = 0.0

    def step(self, x: float, freq: float, bw: float) -> float:
        r = math.exp(-math.pi * bw / SR)
        a1 = -2.0 * r * math.cos(2.0 * math.pi * freq / SR)
        a2 = r * r
        gain = 1.0 + a1 + a2
        y = gain * x - a1 * self.y1 - a2 * self.y2
        self.y2 = self.y1
        self.y1 = y
        return y


def _glottal_pulse(phase: float) -> float:
    """Мягкий голосовой импульс Розенберга (теплее и естественнее пилы)."""
    open_q = 0.42
    close_q = 0.16
    if phase < open_q:
        u = phase / open_q
        return 0.5 * (1.0 - math.cos(math.pi * u))
    if phase < open_q + close_q:
        u = (phase - open_q) / close_q
        return math.cos(0.5 * math.pi * u)
    return 0.0


def _synth_syllable(
    dur_s: float,
    f0_start: float,
    f0_mid: float,
    f0_end: float,
    formants_start: Tuple[Tuple[float, float, float], ...],
    formants_end: Tuple[Tuple[float, float, float], ...],
    atk_s: float = 0.012,
    rel_s: float = 0.025,
) -> List[float]:
    n = int(dur_s * SR)
    res = [Resonator() for _ in formants_start]
    out: List[float] = []
    phase = 0.0
    prev_g = 0.0
    for i in range(n):
        t = i / SR
        u = i / max(1, n - 1)
        # Плавная кривая основного тона (квадратичная Безье)
        f0 = (1 - u) ** 2 * f0_start + 2 * (1 - u) * u * f0_mid + u ** 2 * f0_end
        phase = (phase + f0 / SR) % 1.0
        g = _glottal_pulse(phase)
        # Первая производная голосового импульса (естественное излучение губ)
        src = g - prev_g
        prev_g = g

        # Параллельно-взвешенный формантный синтез
        val = 0.0
        for idx, ((fs, bs, ws), (fe, be, we)) in enumerate(zip(formants_start, formants_end)):
            freq = fs + (fe - fs) * u
            bw = bs + (be - bs) * u
            w = ws + (we - ws) * u
            val += w * res[idx].step(src, freq, bw)

        # Мягкая огибающая громкости без щелчков
        env = 1.0
        if t < atk_s:
            env = 0.5 * (1.0 - math.cos(math.pi * t / atk_s))
        elif t > dur_s - rel_s:
            rem = max(0.0, dur_s - t)
            env = 0.5 * (1.0 - math.cos(math.pi * rem / rel_s))
        out.append(val * env)
    return out


def build_wav(target: Path = OUT_WAV) -> Path:
    # Слог 1: «Uh» (короткий задорный подъём)
    syl1 = _synth_syllable(
        dur_s=0.105,
        f0_start=290.0,
        f0_mid=335.0,
        f0_end=355.0,
        formants_start=((640.0, 80.0, 1.0), (1240.0, 110.0, 0.65), (2550.0, 180.0, 0.25)),
        formants_end=((610.0, 80.0, 1.0), (1180.0, 110.0, 0.60), (2500.0, 180.0, 0.22)),
        atk_s=0.010,
        rel_s=0.018,
    )
    # Короткая стаккато-пауза 42 мс
    gap = [0.0] * int(0.042 * SR)
    # Слог 2: «Oh!» (фирменный скачок вверх и округлый спад вниз)
    syl2 = _synth_syllable(
        dur_s=0.235,
        f0_start=425.0,
        f0_mid=375.0,
        f0_end=255.0,
        formants_start=((520.0, 72.0, 1.0), (960.0, 100.0, 0.58), (2450.0, 180.0, 0.20)),
        formants_end=((390.0, 70.0, 1.0), (720.0, 95.0, 0.45), (2320.0, 180.0, 0.15)),
        atk_s=0.010,
        rel_s=0.055,
    )
    tail = [0.0] * int(0.025 * SR)
    samples = syl1 + gap + syl2 + tail

    peak = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = (0.78 * 32767.0) / peak
    pcm = struct.pack(f"<{len(samples)}h", *(max(-32767, min(32767, int(s * scale))) for s in samples))

    target.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(target), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm)
    print(f"GENERATED: {target} ({target.stat().st_size} bytes, {len(samples) / SR:.3f}s)")
    return target


if __name__ == "__main__":
    build_wav()
