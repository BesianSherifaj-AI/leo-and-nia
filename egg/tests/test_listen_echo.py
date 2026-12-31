"""Synthetic resident playback and host overlap across the capture delay range."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from listen_echo import BIN_SAMPLES, MAX_DELAY, echo_status


def voice(seed, size):
    rng = np.random.default_rng(seed)
    t = np.arange(size) / 16000
    steps = np.arange(0, size + 800, 800)
    syllables = rng.uniform(.02, 1, len(steps)) ** 1.8
    syllables[::5] = 0
    envelope = np.interp(np.arange(size), steps, syllables)
    tone = np.sin(2*np.pi*(115 + seed)*t) + .25*np.sin(2*np.pi*(431 + seed)*t)
    return (.55 * envelope * tone).astype(np.float32)


def reference(samples):
    power = (samples.reshape(-1, BIN_SAMPLES) ** 2).mean(axis=1)
    encoded = np.where(power < 1e-10, 0, np.clip(np.rint(
        255 + 24*np.log10(np.maximum(1e-10, power))), 1, 255))
    return encoded.astype(np.uint8).tobytes().hex()


class ListenEchoTests(unittest.TestCase):
    def setUp(self):
        self.length = 96 * BIN_SAMPLES
        self.lead = MAX_DELAY * BIN_SAMPLES
        self.resident = voice(2, self.length + self.lead)
        self.host = voice(19, self.length)
        self.header = reference(self.resident)
        rng = np.random.default_rng(400)
        self.noise = rng.normal(0, .00025, self.length).astype(np.float32)

    def played(self, delay_ms, volume):
        start = self.lead - delay_ms * 16
        return self.resident[start:start + self.length] * volume

    def test_echo_only_and_host_overlap(self):
        for delay in (0, 17, 77, 183, 320, 511):
            for volume in (.03, .15, .65):
                with self.subTest(delay=delay, volume=volume):
                    played = self.played(delay, volume)
                    self.assertEqual(echo_status(played + self.noise, self.header), "echo")
                    for relative in (.4, .7, 1, 2):
                        with self.subTest(host_volume=relative):
                            mic = played + self.host * (volume * relative) + self.noise
                            self.assertEqual(echo_status(mic, self.header), "mixed")

    def test_latest_frame_has_priority(self):
        echo = self.played(95, .25)
        tail = 16 * BIN_SAMPLES
        # Host joins at the very end of a resident phrase.
        mic = echo.copy()
        mic[-tail:] += self.host[-tail:] * .2
        self.assertEqual(echo_status(mic, self.header), "mixed")
        # After the host stops, resident-only playback cannot prolong the utterance.
        mic = echo.copy()
        mic[-3*tail:-tail] += self.host[-3*tail:-tail] * .2
        self.assertEqual(echo_status(mic, self.header), "echo")

    def test_short_hop_excludes_overlap_in_the_preceding_hop(self):
        mic = self.played(95, .25)
        hop = 8 * BIN_SAMPLES
        mic[-2*hop:-hop] += self.host[-2*hop:-hop] * .12
        self.assertEqual(echo_status(mic, self.header), "mixed")
        self.assertEqual(echo_status(mic, self.header, tail_samples=hop), "echo")

    def test_room_reflection_and_background_noise(self):
        for delay in (18, 95, 183):
            echo = self.played(delay, .25)
            reflection = np.r_[np.zeros(496, dtype=np.float32), echo[:-496]]
            for level in (.08, .16, .24, .4):
                with self.subTest(delay=delay, reflection=level):
                    mic = echo + reflection*level + self.noise
                    self.assertEqual(echo_status(mic, self.header), "echo")
                    self.assertEqual(echo_status(mic + self.host*.125, self.header), "mixed")
        noisy = self.played(83, .25) + self.noise*80
        self.assertEqual(echo_status(noisy, self.header), "echo")

    def test_no_reference_silence_bad_headers_and_startup(self):
        for invalid in (None, "", "ab", "ff"*10000, "gg"*128, "00"*128):
            self.assertEqual(echo_status(self.host, invalid), "unknown")
        self.assertEqual(echo_status(np.zeros(self.length), self.header), "unknown")
        self.assertEqual(echo_status(self.host, self.header), "mixed")
        self.assertEqual(echo_status(self.host[-4096:], self.header[-96:]), "unknown")
        mic = self.played(50, .25)[-8192:]
        self.assertEqual(echo_status(mic, self.header[-128:]), "echo")


if __name__ == "__main__":
    unittest.main()
