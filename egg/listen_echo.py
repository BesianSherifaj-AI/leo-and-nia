"""Classify the newest live microphone frame against the played voice envelope."""
import re

import numpy as np

BIN_SAMPLES = 256            # 16 ms at 16 kHz
FRAME_BINS = 16              # One microphone worklet frame
MAX_DELAY = 32              # Search up to 512 ms of capture/output latency
WINDOW_BINS = 64             # 1.024 s of correlation
MAX_FRAMES = 6
_HEX = re.compile(r"[0-9a-fA-F]+\Z")


def echo_status(audio, header, tail_samples=FRAME_BINS * BIN_SAMPLES):
    """Return echo, mixed, or unknown. Invalid or weak references leave VAD alone."""
    count = len(audio) // BIN_SAMPLES
    if (not isinstance(header, str) or count < FRAME_BINS * 2 or
            count > FRAME_BINS * MAX_FRAMES or count % FRAME_BINS or
            len(audio) != count * BIN_SAMPLES or
            len(header) != 2 * (MAX_DELAY + count) or not _HEX.fullmatch(header)):
        return "unknown"
    bins = np.frombuffer(bytes.fromhex(header), dtype=np.uint8)
    reference = np.where(bins, 10.0 ** ((bins.astype(np.float64) - 255) / 24), 0.0)
    length = min(count, WINDOW_BINS)
    reference = reference[-length-MAX_DELAY:]
    if np.count_nonzero(reference > reference.max() * .04) < 6:
        return "unknown"
    samples = audio[-length*BIN_SAMPLES:].reshape(length, BIN_SAMPLES)
    power = np.einsum("ij,ij->i", samples, samples) / BIN_SAMPLES
    tail_bins = tail_samples // BIN_SAMPLES
    tail = power[-tail_bins:]
    if tail.max() < 1e-8:
        return "unknown"

    # Fractional lags absorb sample clock offsets within a bin.
    delay = np.arange(MAX_DELAY * 4 + 1)[:, None] / 4
    shifts = MAX_DELAY + np.arange(length) - delay
    candidates = np.interp(shifts, np.arange(len(reference)), reference)
    mic = np.sqrt(power)
    mic -= mic.mean()
    rows = np.sqrt(candidates)
    rows -= rows.mean(axis=1, keepdims=True)
    norm = np.sqrt(np.einsum("ij,ij->i", rows, rows)) * np.linalg.norm(mic)
    correlation = np.einsum("ij,j->i", rows, mic) / np.maximum(norm, 1e-15)
    best = int(np.argmax(correlation))
    known = candidates[best]
    aligned = known > known.max() * .08
    if (np.count_nonzero(aligned) < 6 or
            candidates[:, -tail_bins:].max() < reference.max() * .04):
        return "unknown"

    # Fit to the lower part of the power ratios so added host speech doesn't raise
    # the estimated playback amplitude and explain itself away.
    gain = float(np.quantile(power[aligned] / known[aligned], .3))
    predicted = gain * known[-tail_bins:]
    unexplained = np.maximum(0, tail - 1.07 * predicted).sum()
    if (correlation[best] >= .87 and predicted.max() > 1e-8 and
            unexplained <= .09 * tail.sum()):
        return "echo"
    return "mixed"
