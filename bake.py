#!/usr/bin/env python3
"""Build a standalone viewer. Requires Python 3.9+, NumPy and a C++17 compiler."""

import argparse
import base64
import gzip
import json
import os
import subprocess
import tempfile
from pathlib import Path

import numpy as np

BASE = Path(__file__).resolve().parent
SRC = BASE / "src"


def illuminate(density, n):
    # March incident light down the YZ diagonal. A second, more diffuse
    # component arrives from the gap between the two tallest columns.
    a = (np.arange(n, dtype="f") + 0.5) / n - 0.5
    x, y, z = a[None, None, :], a[None, :, None], a[:, None, None]
    h, d = (y + z) * 0.707107, (y - z) * 0.707107
    tau = np.zeros_like(density)
    for k in range(n - 2, -1, -1):
        tau[k, :-1] = tau[k + 1, 1:] + density[k + 1, 1:]
    tau = (tau + 0.45 * density) * (1.414214 / n)
    axial = np.exp(-52 * tau)
    col = np.cumsum(density, axis=2)
    lateral = np.abs(col - col[:, :, int(0.347 * n), None]) / n
    seam = np.exp(
        -(((x + 0.157) / 0.094) ** 2)
        - ((h - 0.125) / 0.098) ** 2
        - ((d - 0.074) / 0.145) ** 2
    )
    crown = np.exp(
        -(((x + 0.046) / 0.245) ** 2)
        - ((h - 0.34) / 0.20) ** 2
        - ((d - 0.063) / 0.25) ** 2
    )
    side = np.exp(-40 * lateral)
    light = (
        (0.023 + 1.22 * crown) * axial**2.8
        + (1.7 * seam + 0.24 * crown) * side**2.4
        + 0.011 * np.exp(-16 * tau)
    )
    light += 0.0027 * np.exp(-0.88 * tau)
    # Small embedded warm knots. Keep their light local to the dust.
    for px, ph, pd, r, strength in [
        (-0.278, -0.23, 0.134, 0.039, 0.51),
        (0.057, 0.074, 0.102, 0.031, 0.65),
        (-0.23, 0.139, 0.12, 0.022, 0.37),
        (0.252, 0.056, 0.024, 0.021, 0.17),
        (-0.145, -0.41, 0.077, 0.055, 0.037),
        (0.044, 0.339, 0.076, 0.022, 0.76),
    ]:
        light += strength * np.exp(
            -(((x - px) / r) ** 2) - ((h - ph) / r) ** 2 - ((d - pd) / r) ** 2
        )
    # Smooth local scatter from illuminated material. Three separable box
    # convolutions approximate a Gaussian without requiring SciPy.
    haze = density * (
        (0.051 + 2.98 * crown) * axial + (1.97 * seam + 0.26 * crown) * side
    )
    for radius in (0.012, 0.023, 0.039):
        r = max(1, round(n * radius))
        for axis in (0, 1, 2):
            m = np.moveaxis(haze, axis, 0)
            cs = np.empty((n + 1, n, n), dtype="f")
            cs[0] = 0
            np.cumsum(m, axis=0, out=cs[1:])
            j = np.arange(n)
            m[:] = (cs[np.minimum(j + r + 1, n)] - cs[np.maximum(j - r, 0)]) / (
                2 * r + 1
            )
    return light, haze


def compile_generator(work):
    subprocess.run(
        [
            os.environ.get("CXX", "c++"),
            "-std=c++17",
            "-O3",
            "-ffast-math",
            "-pthread",
            str(SRC / "volume.cpp"),
            "-o",
            str(work / "generator"),
        ],
        check=True,
    )


def bake(n, seed, work):
    subprocess.run(
        [
            str(work / "generator"),
            str(n),
            str(seed),
            str(work / "field"),
            str(work / "noise"),
        ],
        check=True,
    )
    field = np.fromfile(work / "field", dtype="f").reshape(n, n, n, 2)
    dust, gas = field[..., 0], field[..., 1]
    light, haze = illuminate(dust, n)
    # Square-root transfer gives faint filaments more precision. Discard
    # illumination values in empty space, where they cannot affect the image.
    out = np.empty((n, n, n, 4), np.uint8)
    for i, (v, limit) in enumerate(((dust, 4), (gas, 8), (light, 3), (haze, 0.45))):
        out[..., i] = np.rint(255 * np.sqrt(np.clip(v / limit, 0, 1))).astype("u1")
    out[..., 2][out[..., 0] == 0] = 0
    return out.tobytes() + (work / "noise").read_bytes()


def pack_scene(path, size):
    volume = np.fromfile(path, dtype="f").reshape(size, size, size, 4)
    # Compact emission and extinction separately, preserving the dimmer strands.
    volume[..., :3] /= 32
    volume[..., 3] /= 64
    np.clip(volume, 0, 1, out=volume)
    np.sqrt(volume, out=volume)
    return np.rint(volume * 255).astype("u1").tobytes()


def embedded(data):
    return base64.b64encode(gzip.compress(data, compresslevel=4, mtime=0)).decode()


def assemble(n, data, scenes, size):
    html = (SRC / "viewer.html").read_text()
    for name in [
        "volume.frag",
        "display.frag",
        "stars.vert",
        "stars.frag",
        "viewer.js",
        "vendor/gsap.min.js",
    ]:
        html = html.replace("@@" + name + "@@", (SRC / name).read_text())
    html = html.replace("@@size@@", str(n))
    previews = [
        "data:image/webp;base64," + base64.b64encode((SRC / "previews" / f"{i}.webp").read_bytes()).decode()
        for i in range(len(scenes) + 1)
    ]
    html = html.replace("@@previews@@", json.dumps(previews))
    # The development panel writes to this same source of defaults.
    tuning = json.loads(
        (SRC / "tuning.js")
        .read_text()
        .strip()
        .removeprefix("export default ")
        .removesuffix(";")
    )
    defaults = {name: slider[0] for name, slider in tuning.items()}
    html = html.replace("@@tuningDefaults@@", json.dumps(defaults))
    html = html.replace("@@sceneSize@@", str(size))
    textures = [data[: 4 * n**3], *scenes, data[4 * n**3 :]]
    scripts = [
        f'<script type="application/octet-stream" id="texture{i}">{embedded(texture)}</script>'
        for i, texture in enumerate(textures)
    ]
    output = BASE / "Pillars.html"
    output.write_text(html.replace("@@volume@@", "\n".join(scripts)))
    print(f"Created {output.name} ({output.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--size", type=int, default=224, choices=range(96, 385), metavar="96..384"
    )
    parser.add_argument("--seed", type=int, default=462)
    parser.add_argument("--cache", type=Path, help="Keep raw data here for shader work")
    parser.add_argument(
        "--reuse", action="store_true", help="Reuse a matching cached bake"
    )
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        work = args.cache or Path(temp)
        work.mkdir(exist_ok=True, parents=True)
        raw = work / f"{args.size}-{args.seed}.bin"
        size = min(args.size, 224)
        files = [work / f"lit-scene{i}-{size}-{args.seed}.bin" for i in range(1, 10)]
        build_pillars = not (args.reuse and raw.exists())
        build_scenes = not (args.reuse and all(path.exists() for path in files))
        if build_pillars or build_scenes:
            compile_generator(work)
        if build_pillars:
            raw.write_bytes(bake(args.size, args.seed, work))
        for i, path in enumerate(files, 1):
            if args.reuse and path.exists():
                continue
            subprocess.run(
                [str(work / "generator"), str(size), str(args.seed), str(work)],
                env=dict(os.environ, BAKE_SCENE=str(i)), check=True,
            )
            field = work / f"scene{i}"
            path.write_bytes(pack_scene(field, size))
            field.unlink()
        assemble(args.size, raw.read_bytes(), [f.read_bytes() for f in files], size)
