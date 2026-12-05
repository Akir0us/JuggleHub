"""Генератор зимней фоновой музыки «Танец феи Драже» (П. И. Чайковский, ми минор, 2/4).

Синтезирует ~48-секундный бесшовный стерео-луп (44100 Гц) средствами stdlib + numpy
и экспортирует в MP3 (192 kbps) через ffmpeg.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import List, Optional, Sequence, Tuple

import numpy as np

SR = 44100
BPM = 80.0
BAR_SEC = 2.0 * (60.0 / BPM)  # 2/4: 2 четверти = 1.50 с
BARS = 32
LOOP_SEC = BARS * BAR_SEC  # 48.00 с
NUM_SAMPLES = int(round(LOOP_SEC * SR))


def _default_output_path() -> Path:
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from src.juggle_hub.config import HubConfig

    return HubConfig.from_env().shared_meta_dir / "winter_bgm.mp3"


def _midi_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def _mix_wrap(buf: np.ndarray, start_idx: int, chunk: np.ndarray) -> None:
    """Кольцевое микширование стерео-фрагмента (2, N) для бесшовного стыка лупа."""
    n_chunk = chunk.shape[1]
    idx = (np.arange(n_chunk) + start_idx) % buf.shape[1]
    buf[:, idx] += chunk


def _pan_stereo(mono: np.ndarray, pan: float) -> np.ndarray:
    p = max(-1.0, min(1.0, pan))
    angle = (p + 1.0) * (np.pi * 0.25)
    return np.vstack((mono * np.cos(angle), mono * np.sin(angle)))


def _synth_celesta(midi: float, dur_s: float = 1.35, vel: float = 0.8, pan: float = 0.0) -> np.ndarray:
    """Хрустальная челеста: мягкий войлочный молоточек + колоколообразные обертоны."""
    n = max(1, int(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    f0 = _midi_hz(midi)
    atk = np.minimum(1.0, t / 0.004)
    env1 = np.exp(-t * 3.1) * atk
    env2 = np.exp(-t * 7.8) * atk
    env3 = np.exp(-t * 22.0) * np.minimum(1.0, t / 0.0015)

    tone = (
        1.00 * np.sin(2.0 * np.pi * f0 * t) * env1
        + 0.28 * np.sin(2.0 * np.pi * (f0 * 2.001) * t) * env2
        + 0.14 * np.sin(2.0 * np.pi * (f0 * 2.756) * t) * env3
        + 0.05 * np.sin(2.0 * np.pi * (f0 * 4.02) * t) * env3
    )
    rng = np.random.default_rng(int(midi * 97 + vel * 100))
    hammer = rng.normal(0.0, 1.0, n) * np.exp(-t * 190.0) * 0.045
    mono = (tone + hammer) * (0.28 * vel)
    auto_pan = pan + max(-0.35, min(0.35, (midi - 72.0) * 0.022))
    return _pan_stereo(mono, auto_pan)


def _synth_pizzicato(midi: float, dur_s: float = 0.52, vel: float = 0.7, pan: float = -0.15) -> np.ndarray:
    """Тёплое струнное пиццикато (оркестровый аккомпанемент ми минор)."""
    n = max(1, int(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    f0 = _midi_hz(midi)
    atk = np.minimum(1.0, t / 0.004)
    sig = np.zeros(n, dtype=np.float64)
    for k in range(1, 7):
        fk = f0 * k
        if fk > SR * 0.42:
            break
        decay = 6.5 + k * 4.8
        sig += (1.0 / (k ** 1.35)) * np.sin(2.0 * np.pi * fk * t) * np.exp(-t * decay)
    mono = sig * atk * (0.24 * vel)
    return _pan_stereo(mono, pan)


def _synth_chalumeau(midi: float, dur_s: float = 0.42, vel: float = 0.75, pan: float = 0.18) -> np.ndarray:
    """Тёплый низкий бас-кларнет (регистр шалюмо) для ответных фраз."""
    n = max(1, int(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    f0 = _midi_hz(midi)
    atk = np.minimum(1.0, t / 0.024)
    rel = np.minimum(1.0, np.maximum(0.0, (dur_s - t) / 0.045))
    env = atk * rel * np.exp(-t * 1.4)
    w = 2.0 * np.pi * f0 * t
    sig = (
        1.00 * np.sin(w)
        + 0.08 * np.sin(2.0 * w)
        + 0.34 * np.sin(3.0 * w) * np.exp(-t * 1.8)
        + 0.14 * np.sin(5.0 * w) * np.exp(-t * 3.5)
    )
    mono = sig * env * (0.23 * vel)
    return _pan_stereo(mono, pan)


def _synth_shimmer_bell(dur_s: float = 0.65, vel: float = 0.16) -> np.ndarray:
    """Едва заметный хрустальный перезвон треугольника/бубенцов на сильных долях."""
    n = max(1, int(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    atk = np.minimum(1.0, t / 0.002)
    s = (
        0.55 * np.sin(2.0 * np.pi * 4186.0 * t)
        + 0.35 * np.sin(2.0 * np.pi * 5620.0 * t)
        + 0.25 * np.sin(2.0 * np.pi * 7410.0 * t)
    )
    mono = s * np.exp(-t * 9.5) * atk * (0.08 * vel)
    return _pan_stereo(mono, 0.22)


def _apply_stereo_shimmer_reverb(buf: np.ndarray) -> np.ndarray:
    """Кольцевой стерео-дилей и мягкое мерцание зала без разрыва на стыке 48 с."""
    wet = np.zeros_like(buf)
    taps: Sequence[Tuple[float, float, int, float]] = (
        (0.053, 0.26, 0, 0.0),
        (0.089, 0.22, 1, 0.0),
        (0.147, 0.18, 0, 0.25),
        (0.211, 0.15, 1, -0.25),
        (0.317, 0.11, 0, 0.40),
        (0.419, 0.09, 1, -0.40),
    )
    for delay_s, gain, ch, cross in taps:
        shift = int(round(delay_s * SR))
        rolled_main = np.roll(buf[ch], shift, axis=0)
        rolled_cross = np.roll(buf[1 - ch], shift, axis=0)
        wet[ch] += (rolled_main * (1.0 - abs(cross)) + rolled_cross * abs(cross)) * gain

    # Лёгкое «ледяное» сглаживание (low-pass) на влажном хвосте
    alpha = 0.28
    for ch in (0, 1):
        prev = 0.0
        col = wet[ch]
        for i in range(col.shape[0]):
            prev += alpha * (col[i] - prev)
            col[i] = prev
    return buf + wet * 0.62


def _bar_step_idx(bar: int, step_16th: float) -> int:
    sec = (bar + step_16th / 8.0) * BAR_SEC
    return int(round(sec * SR)) % NUM_SAMPLES


def _add_pizz_bar(
    buf: np.ndarray,
    bar: int,
    bass_midi: int,
    chord_midis: Sequence[int],
    vel: float = 0.68,
) -> None:
    _mix_wrap(buf, _bar_step_idx(bar, 0.0), _synth_pizzicato(bass_midi, 0.62, vel * 1.08, -0.22))
    for i, m in enumerate(chord_midis):
        _mix_wrap(buf, _bar_step_idx(bar, 2.0), _synth_pizzicato(m, 0.42, vel * 0.72, -0.10 + i * 0.12))
    _mix_wrap(buf, _bar_step_idx(bar, 4.0), _synth_pizzicato(bass_midi + 7, 0.50, vel * 0.85, -0.16))
    for i, m in enumerate(chord_midis):
        _mix_wrap(buf, _bar_step_idx(bar, 6.0), _synth_pizzicato(m, 0.38, vel * 0.66, -0.08 + i * 0.12))


def _add_celesta_seq(
    buf: np.ndarray,
    events: Sequence[Tuple[int, float, int, float, float]],
    octave_double: bool = False,
) -> None:
    for bar, step, midi, dur, vel in events:
        idx = _bar_step_idx(bar, step)
        _mix_wrap(buf, idx, _synth_celesta(midi, dur, vel))
        if octave_double:
            _mix_wrap(buf, idx, _synth_celesta(midi + 12, dur * 0.85, vel * 0.34))


def _score_theme_a(buf: np.ndarray, start_bar: int, octave_double: bool = False) -> None:
    """Главная тема феи Драже (A1 + ответ шалюмо, затем A2 к C6-B5 + ответ F#m)."""
    # A1: G5-E5-G5-F#5 | D#5-E5-D5-D5-C#5-C#5-C5 | B4 + тёплый ответ шалюмо
    a1: List[Tuple[int, float, int, float, float]] = [
        (start_bar + 0, 2.0, 79, 0.45, 0.88),  # G5
        (start_bar + 0, 3.0, 76, 0.45, 0.82),  # E5
        (start_bar + 0, 4.0, 79, 0.72, 0.94),  # G5
        (start_bar + 0, 6.0, 78, 0.75, 0.86),  # F#5
        (start_bar + 1, 0.0, 75, 0.65, 0.88),  # D#5
        (start_bar + 1, 2.0, 76, 0.65, 0.84),  # E5
        (start_bar + 1, 4.0, 74, 0.34, 0.80),  # D5
        (start_bar + 1, 5.0, 74, 0.34, 0.76),  # D5
        (start_bar + 1, 6.0, 73, 0.34, 0.80),  # C#5
        (start_bar + 1, 7.0, 73, 0.34, 0.76),  # C#5
        (start_bar + 2, 0.0, 72, 0.65, 0.86),  # C5
        (start_bar + 2, 2.0, 71, 1.35, 0.92),  # B4
    ]
    _add_celesta_seq(buf, a1, octave_double=octave_double)
    for step, midi, dur in ((5.0, 52, 0.32), (6.0, 55, 0.32), (7.0, 59, 0.34)):
        _mix_wrap(buf, _bar_step_idx(start_bar + 2, step), _synth_chalumeau(midi, dur, 0.74))
    for step, midi, dur in ((0.0, 64, 0.42), (2.0, 59, 0.42), (4.0, 55, 0.48), (6.0, 52, 0.55)):
        _mix_wrap(buf, _bar_step_idx(start_bar + 3, step), _synth_chalumeau(midi, dur, 0.68))

    # A2: восходящая фраза к C6-B5 и ответ в F# миноре
    a2: List[Tuple[int, float, int, float, float]] = [
        (start_bar + 4, 2.0, 79, 0.45, 0.88),  # G5
        (start_bar + 4, 3.0, 76, 0.45, 0.82),  # E5
        (start_bar + 4, 4.0, 79, 0.72, 0.94),  # G5
        (start_bar + 4, 6.0, 84, 0.88, 0.96),  # C6
        (start_bar + 5, 0.0, 83, 0.75, 0.92),  # B5
        (start_bar + 5, 2.0, 79, 0.65, 0.84),  # G5
        (start_bar + 5, 4.0, 83, 0.60, 0.86),  # B5
        (start_bar + 5, 6.0, 81, 0.60, 0.82),  # A5
        (start_bar + 6, 0.0, 78, 0.70, 0.88),  # F#5
        (start_bar + 6, 2.0, 73, 1.15, 0.82),  # C#5
    ]
    _add_celesta_seq(buf, a2, octave_double=octave_double)
    for step, midi, dur in ((5.0, 54, 0.34), (6.0, 57, 0.34), (7.0, 61, 0.36)):
        _mix_wrap(buf, _bar_step_idx(start_bar + 6, step), _synth_chalumeau(midi, dur, 0.74))
    for step, midi, dur in ((0.0, 66, 0.44), (2.0, 61, 0.44), (4.0, 57, 0.50), (6.0, 54, 0.58)):
        _mix_wrap(buf, _bar_step_idx(start_bar + 7, step), _synth_chalumeau(midi, dur, 0.68))


def build_nutcracker_loop() -> np.ndarray:
    buf = np.zeros((2, NUM_SAMPLES), dtype=np.float64)

    # Гармоническая сетка пиццикато на все 32 такта (Em -> B7 -> Em, G/C/B7, реприза, кода)
    pizz_bars = [
        (40, (55, 59, 64)), (40, (55, 59, 64)), (47, (54, 57, 63)), (40, (55, 59, 64)),  # 0..3 интро
        (40, (55, 59, 64)), (45, (57, 60, 64)), (47, (54, 57, 63)), (40, (55, 59, 64)),  # 4..7 A1
        (40, (55, 59, 64)), (48, (55, 60, 64)), (42, (54, 57, 61)), (42, (54, 57, 61)),  # 8..11 A2
        (43, (55, 59, 62)), (42, (54, 57, 62)), (48, (55, 60, 64)), (47, (54, 57, 63)),  # 12..15 B
        (40, (55, 59, 64)), (45, (57, 60, 64)), (47, (54, 57, 63)), (47, (54, 57, 63)),  # 16..19 каскад
        (40, (55, 59, 64)), (45, (57, 60, 64)), (47, (54, 57, 63)), (40, (55, 59, 64)),  # 20..23 реприза A1
        (40, (55, 59, 64)), (48, (55, 60, 64)), (42, (54, 57, 61)), (47, (54, 57, 63)),  # 24..27 реприза A2
        (40, (55, 59, 64)), (40, (55, 59, 64)), (40, (55, 59, 64)), (40, (55, 59)),      # 28..31 кода Em
    ]
    for bar, (bass, chord) in enumerate(pizz_bars):
        vel = 0.72 if bar < 4 or bar >= 28 else 0.64
        _add_pizz_bar(buf, bar, bass, chord, vel=vel)
        if bar in (4, 8, 12, 20, 24, 28):
            _mix_wrap(buf, _bar_step_idx(bar, 0.0), _synth_shimmer_bell(0.7, 0.22))

    # Тонкий намёк на челесту на последних долях 4-тактового интро
    _add_celesta_seq(buf, [(3, 4.0, 71, 0.7, 0.36), (3, 6.0, 76, 0.7, 0.40)])
    _score_theme_a(buf, 4, octave_double=False)

    # Средний раздел B (такты 12..15)
    b_notes = [
        (12, 0.0, 83, 0.7, 0.86), (12, 2.0, 79, 0.7, 0.80), (12, 4.0, 76, 0.7, 0.78), (12, 6.0, 71, 0.8, 0.74),
        (13, 0.0, 81, 0.7, 0.84), (13, 2.0, 78, 0.7, 0.80), (13, 4.0, 74, 0.7, 0.76), (13, 6.0, 69, 0.8, 0.72),
        (14, 0.0, 79, 0.7, 0.84), (14, 2.0, 76, 0.7, 0.80), (14, 4.0, 72, 0.7, 0.76), (14, 6.0, 76, 0.7, 0.78),
        (15, 0.0, 78, 0.8, 0.84), (15, 2.0, 75, 0.8, 0.82), (15, 4.0, 71, 1.1, 0.86),
    ]
    _add_celesta_seq(buf, b_notes)

    # Хроматический нисходящий каскад челесты (такты 16..19): E6 -> B4 + разрешение к репризе
    for i, midi in enumerate(range(88, 70, -1)):  # 18 хроматических нот (E6..B4)
        bar = 16 + int((i * 0.55) // 8)
        step = (i * 0.55) % 8.0
        _mix_wrap(buf, _bar_step_idx(bar, step), _synth_celesta(midi, 0.58, 0.74 + 0.01 * (18 - i)))
    _add_celesta_seq(
        buf,
        [
            (18, 2.0, 71, 0.65, 0.80), (18, 4.0, 75, 0.65, 0.82), (18, 6.0, 78, 0.75, 0.86),
            (19, 0.0, 83, 0.90, 0.90), (19, 4.0, 78, 0.85, 0.78),
        ],
    )

    # Реприза темы A (такты 20..27) с лёгким октавным мерцанием + Кода (такты 28..31)
    _score_theme_a(buf, 20, octave_double=True)
    coda = [
        (28, 0.0, 76, 0.8, 0.86), (28, 2.0, 79, 0.8, 0.84), (28, 4.0, 83, 0.9, 0.88), (28, 6.0, 88, 1.2, 0.90),
        (29, 0.0, 83, 0.8, 0.80), (29, 2.0, 79, 0.8, 0.76), (29, 4.0, 76, 0.9, 0.74), (29, 6.0, 71, 1.1, 0.70),
        (30, 0.0, 64, 1.9, 0.68), (30, 0.0, 67, 1.9, 0.62), (30, 0.0, 71, 1.9, 0.62), (30, 0.0, 76, 2.2, 0.78),
    ]
    _add_celesta_seq(buf, coda)

    wet = _apply_stereo_shimmer_reverb(buf)
    warm = np.tanh(wet * 1.05)
    peak = float(np.max(np.abs(warm))) or 1.0
    return warm * (0.88 / peak)


def _find_ffmpeg() -> str:
    which = shutil.which("ffmpeg")
    if which:
        return which
    for cand in (
        Path.cwd() / "ffmpeg.exe",
        Path(__file__).resolve().parent.parent / "ffmpeg.exe",
        Path(__file__).resolve().parents[2] / "ffmpeg.exe",
    ):
        if cand.is_file():
            return str(cand)
    raise FileNotFoundError("ffmpeg не найден в PATH или рядом с проектом.")


def export_mp3(target: Optional[Path] = None) -> Path:
    if target is None:
        target = _default_output_path()
    stereo = build_nutcracker_loop()
    interleaved = np.clip(np.round(stereo.T * 32767.0), -32767, 32767).astype("<i2")
    target.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg_bin = _find_ffmpeg()

    with tempfile.TemporaryDirectory() as tmpdir:
        wav_path = Path(tmpdir) / "nutcracker_loop.wav"
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(interleaved.tobytes())
        tmp_mp3 = target.with_suffix(".tmp.mp3")
        cmd = [
            ffmpeg_bin,
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(wav_path),
            "-codec:a",
            "libmp3lame",
            "-b:a",
            "192k",
            "-ar",
            str(SR),
            str(tmp_mp3),
        ]
        subprocess.run(cmd, check=True)
        os.replace(tmp_mp3, target)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Синтез зимней музыки «Танец феи Драже» для Juggle Hub")
    parser.add_argument("--out", type=Path, default=None, help="Путь сохранения winter_bgm.mp3")
    args = parser.parse_args()
    out = export_mp3(args.out)
    size_kb = out.stat().st_size / 1024.0
    print(f"OK: {out} ({size_kb:.1f} KB, {LOOP_SEC:.2f}s)")
