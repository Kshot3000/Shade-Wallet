#!/usr/bin/env python3
"""Regenerate the Black Paper smoke textures: python3 apps/site/scripts/make-smoke.py"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

OUT_DIR = Path(__file__).resolve().parents[1] / "black-paper"
SIZE = 1280


def fft_noise(n, rng, exp=1.7):
    fy = np.fft.fftfreq(n)
    fx = np.fft.fftfreq(n)
    freq = fy[:, None] ** 2 + fx[None, :] ** 2
    freq[0, 0] = 1.0
    real = rng.normal(size=(n, n))
    imag = rng.normal(size=(n, n))
    spec = (real + 1j * imag) / (freq ** (exp / 2))
    spec[0, 0] = 0
    img = np.fft.ifft2(spec).real
    img -= img.min()
    img /= img.max()
    return img


def contrast(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def make(seed):
    rng = np.random.default_rng(seed)
    n1 = fft_noise(SIZE, rng, 1.7)
    n2 = fft_noise(SIZE, rng, 2.05)
    n3 = fft_noise(SIZE, rng, 2.4)
    field = 0.62 * n1 + 0.28 * n2 + 0.10 * n3
    plumes = contrast(field, 0.46, 0.86) ** 1.55
    wisps = contrast(np.abs(n2 - 0.48) * 2 * (0.4 + 0.6 * n1), 0.4, 0.92) ** 1.8
    smoke = np.clip(plumes * 0.9 + wisps * 0.4, 0, 1)
    rgb = np.zeros((SIZE, SIZE, 3), dtype=np.float64)
    rgb += (0.015, 0.012, 0.02)
    rgb[..., 0] += smoke * 0.48
    rgb[..., 1] += smoke * 0.50
    rgb[..., 2] += smoke * 0.58
    rgb = np.clip(rgb, 0, 1)
    img = Image.fromarray((rgb * 255).astype(np.uint8), "RGB")
    return img.filter(ImageFilter.GaussianBlur(radius=1.8))


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, seed in (("smoke-a.webp", 9000), ("smoke-b.webp", 2026)):
        path = OUT_DIR / name
        make(seed).save(path, "WEBP", quality=84, method=6)
        print(f"wrote {path} ({path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
