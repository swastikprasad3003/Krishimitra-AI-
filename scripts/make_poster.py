#!/usr/bin/env python3
"""
Renders the static Earth poster used by the cinematic scroll intro.

Why a baked poster: the poster shows instantly on first paint (and is the whole
visual for prefers-reduced-motion), before the 4k WebGL textures finish
downloading.

Source textures: NASA Visible Earth / Blue Marble day map, Black Marble night
lights and cloud layer, as redistributed by the `three-globe` example assets
(MIT). See the repository README for the full credit list.

Run:  python3 scripts/make_poster.py
"""

from __future__ import annotations

import pathlib

import numpy as np
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEX = ROOT / "public" / "textures" / "earth" / "4k"
OUT = ROOT / "public" / "textures" / "earth"

SIZE = 1600
RADIUS = 620.0
CENTER_LAT = 15.0
CENTER_LON = 77.0
SUN_LAT = 24.0
SUN_LON = CENTER_LON - 74.0


def load_rgb(path: pathlib.Path, size: tuple[int, int]) -> np.ndarray:
    image = Image.open(path).convert("RGB").resize(size, Image.LANCZOS)
    return np.asarray(image, dtype=np.float32) / 255.0


def load_gray(path: pathlib.Path, size: tuple[int, int]) -> np.ndarray:
    image = Image.open(path).convert("L").resize(size, Image.LANCZOS)
    return np.asarray(image, dtype=np.float32) / 255.0


def direction(lat_deg: float, lon_deg: float) -> np.ndarray:
    lat, lon = np.radians(lat_deg), np.radians(lon_deg)
    return np.array(
        [np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)],
        dtype=np.float32,
    )


def sample(tex: np.ndarray, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    height, width = tex.shape[:2]
    u = ((np.degrees(lon) + 180.0) % 360.0) / 360.0 * (width - 1)
    v = (90.0 - np.degrees(lat)) / 180.0 * (height - 1)
    ui = np.clip(u.astype(np.int32), 0, width - 1)
    vi = np.clip(v.astype(np.int32), 0, height - 1)
    return tex[vi, ui]


def smoothstep(edge0: float, edge1: float, value: np.ndarray) -> np.ndarray:
    t = np.clip((value - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def main() -> None:
    coords = np.arange(SIZE, dtype=np.float32) + 0.5
    x = coords[None, :] - SIZE / 2.0
    y = -(coords[:, None] - SIZE / 2.0)
    r2 = x * x + y * y

    inside = r2 <= RADIUS * RADIUS
    z = np.sqrt(np.clip(RADIUS * RADIUS - r2, 0.0, None))

    nx, ny, nz = x / RADIUS, y / RADIUS, z / RADIUS

    lat0, lon0 = np.radians(CENTER_LAT), np.radians(CENTER_LON)
    lat = np.arcsin(np.clip(ny * np.cos(lat0) + nz * np.sin(lat0), -1.0, 1.0))
    cos_lat = np.cos(lat)
    delta_lon = np.arctan2(nx, np.clip(nz * np.cos(lat0) - ny * np.sin(lat0), -1.0, 1.0))
    lon = lon0 + delta_lon

    day_size = (2048, 1024)
    day = sample(load_rgb(TEX / "day.jpg", (4096, 2048)), lat, lon)
    night = sample(load_rgb(TEX / "night.jpg", (4096, 2048)), lat, lon)
    clouds = sample(load_gray(TEX / "clouds.jpg", (2048, 1024)), lat, lon)

    sun = direction(SUN_LAT, SUN_LON)
    dot = nx * sun[0] + ny * sun[1] + nz * sun[2]
    light = smoothstep(-0.02, 0.42, dot)

    limb = np.clip(nz, 0.0, 1.0) ** 0.45
    shaded_day = day * (0.18 + 0.9 * light[..., None]) * (0.62 + 0.38 * limb[..., None])

    glow_night = night * (1.0 - light)[..., None] * 1.85
    surface = shaded_day + glow_night * np.array([1.0, 0.86, 0.55], dtype=np.float32)

    cloud_alpha = np.clip((clouds - 0.06) * 1.55, 0.0, 0.95)[..., None]
    cloud_lit = np.clip(light + 0.16, 0.0, 1.0)[..., None]
    surface = surface * (1.0 - cloud_alpha * 0.82) + cloud_alpha * 0.82 * cloud_lit

    # Thin atmosphere rim just inside/outside the limb.
    rim = np.exp(-(((np.sqrt(r2) - RADIUS) / 26.0) ** 2))
    outer_glow = np.exp(-(((np.sqrt(r2) - RADIUS) / 110.0) ** 2)) * 0.55
    atmosphere = np.array([0.18, 0.55, 0.95], dtype=np.float32)

    canvas = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    canvas[:] = np.array([0.012, 0.02, 0.045], dtype=np.float32)

    # Starfield
    rng = np.random.default_rng(7)
    stars = rng.random((SIZE, SIZE)) > 0.99935
    star_intensity = rng.random((SIZE, SIZE)) * 0.9 + 0.1
    canvas[stars] += (star_intensity[stars, None] * np.array([0.75, 0.85, 1.0])).astype(np.float32)
    canvas = np.asarray(
        Image.fromarray((np.clip(canvas, 0, 1) * 255).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(0.4)
        ),
        dtype=np.float32,
    ) / 255.0

    canvas[inside] = surface[inside]
    canvas += (rim * 0.55)[..., None] * atmosphere
    canvas += outer_glow[..., None] * atmosphere * 0.5

    image = Image.fromarray((np.clip(canvas, 0, 1) * 255).astype(np.uint8))
    image.save(OUT / "poster.jpg", quality=86, optimize=True, progressive=True)
    image.resize((800, 800), Image.LANCZOS).save(
        OUT / "poster-sm.jpg", quality=84, optimize=True, progressive=True
    )
    print(f"poster written: {SIZE}px + 800px -> {OUT}")


if __name__ == "__main__":
    main()
