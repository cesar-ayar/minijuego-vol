#!/usr/bin/env python3
"""
Normalizador determinístico de vistas de personajes para Plan Navidad-III-E.

Convierte sprites generados (sobre fondo gris sólido #C8C8C8) o overrides RGBA
en PNGs RGBA8888 limpios de 640x768 px, con:
  - Remoción de fondo por flood-fill exterior y huecos internos cerrados.
  - Descontaminación de color en píxeles semitransparentes (sin halo gris).
  - Escalado proporcional uniforme (~680 px de altura) y anclaje bottom-center
    calibrado por el centroide de las botas (y = 754 para poses en suelo).
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Optional, Tuple

import numpy as np
from PIL import Image
from scipy import ndimage

# Configuración del lienzo normalizado (múltiplo de 4 para WebGL2)
CANVAS_W = 640
CANVAS_H = 768
TARGET_CHAR_H = 684
GROUND_BASELINE_Y = 754
JUMP_BASELINE_Y = 694
FLOOD_DELTA = 22


def sample_border_bg(arr: np.ndarray) -> np.ndarray:
    """Obtiene el color mediano del fondo desde los 4 bordes exteriores."""
    borders = np.vstack([arr[0, :, :], arr[-1, :, :], arr[:, 0, :], arr[:, -1, :]])
    return np.median(borders, axis=0).astype(np.int16)


def remove_solid_bg_to_rgba(im_rgb: Image.Image, delta: int = FLOOD_DELTA) -> Image.Image:
    """
    Elimina fondo gris plano por flood-fill desde bordes y perfora huecos internos
    cerrados entre brazos/piernas, descontaminando el color de bordes.
    """
    arr = np.array(im_rgb.convert("RGB"), dtype=np.int16)
    h, w, _ = arr.shape
    bg = sample_border_bg(arr)

    # Distancia Chebyshev respecto al fondo
    dist_max = np.max(np.abs(arr - bg), axis=2)

    # 1. Flood-fill exterior conectado a bordes
    cand_bg = dist_max <= delta
    labeled, n = ndimage.label(cand_bg)
    border_ids = np.unique(
        np.concatenate([labeled[0, :], labeled[-1, :], labeled[:, 0], labeled[:, -1]])
    )
    lut = np.zeros(n + 1, dtype=bool)
    lut[border_ids[border_ids > 0]] = True
    bg_mask = lut[labeled]

    # 2. Huecos internos grandes con color casi idéntico al fondo (ej. entre brazo y torso)
    # Verifica baja saturación para nunca tocar blanco de barba/ojos ni nieve
    sat = np.max(arr, axis=2) - np.min(arr, axis=2)
    interior_cand = (~bg_mask) & (dist_max <= 10) & (sat <= 12)
    ilbl, inum = ndimage.label(interior_cand)
    if inum > 0:
        sizes = ndimage.sum(interior_cand, ilbl, range(1, inum + 1))
        for idx, area in enumerate(sizes, 1):
            if area >= 220:
                bg_mask |= ilbl == idx

    fg_mask = ~bg_mask

    # Conserva únicamente el componente conexo principal (el personaje) y descarta motas sueltas
    flbl, fnum = ndimage.label(fg_mask)
    if fnum > 1:
        fsizes = ndimage.sum(fg_mask, flbl, range(1, fnum + 1))
        main_id = int(np.argmax(fsizes)) + 1
        fg_mask = flbl == main_id
        bg_mask = ~fg_mask

    # 3. Suavizado y descontaminación en anillo exterior de 1-2 px para evitar halo gris
    alpha = np.where(fg_mask, 255.0, 0.0).astype(np.float32)
    dil1 = ndimage.binary_dilation(bg_mask, iterations=1)
    edge1 = fg_mask & dil1
    near1 = edge1 & (dist_max <= delta + 24)
    alpha[near1] = np.clip((dist_max[near1] - delta) / 24.0, 0.0, 1.0) * 255.0

    # Descontaminación RGB en píxeles semitransparentes (sangrado de color hacia afuera)
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgb_out = arr.astype(np.float32)
    semi = (alpha > 0) & (alpha < 245)
    if np.any(semi):
        a_norm = np.maximum(alpha[semi] / 255.0, 0.12)[:, None]
        decontam = (rgb_out[semi] - bg[None, :] * (1.0 - a_norm)) / a_norm
        rgb_out[semi] = np.clip(decontam, 0.0, 255.0)

    rgba[..., :3] = np.clip(rgb_out, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    # Limpia RGB en píxeles totalmente transparentes para evitar sangrado en compresión
    rgba[rgba[..., 3] == 0, :3] = 0
    return Image.fromarray(rgba, mode="RGBA")


def normalize_to_canvas(
    im_rgba: Image.Image,
    target_h: int = TARGET_CHAR_H,
    baseline_y: int = GROUND_BASELINE_Y,
    canvas_size: Tuple[int, int] = (CANVAS_W, CANVAS_H),
) -> Image.Image:
    """
    Recorta el sprite al contenido visible, lo escala proporcionalmente respetando
    márgenes seguros y lo ancla en bottom-center usando el centroide de las botas.
    """
    arr = np.array(im_rgba.convert("RGBA"))
    ys, xs = np.where(arr[..., 3] > 8)
    if len(ys) == 0:
        raise ValueError("La imagen no contiene píxeles opacos.")

    trimmed = im_rgba.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    cw, ch = canvas_size

    # Calcula escala uniforme respetando altura objetivo y margen horizontal de 24 px por lado
    max_w = cw - 48
    max_h = min(target_h, baseline_y - 20)
    scale = min(max_h / trimmed.height, max_w / trimmed.width)
    new_w = max(2, int(round(trimmed.width * scale)))
    new_h = max(2, int(round(trimmed.height * scale)))
    resized = trimmed.resize((new_w, new_h), Image.Resampling.LANCZOS)

    # Alinea horizontalmente según el centro visual de las botas (último 22% vertical)
    r_arr = np.array(resized)
    boot_band = r_arr[int(new_h * 0.78) :, :, 3] > 20
    bxs = np.where(boot_band)[1]
    boot_cx = float((bxs.min() + bxs.max()) / 2.0) if len(bxs) > 0 else new_w * 0.5

    paste_x = int(round(cw * 0.5 - boot_cx))
    # Garantiza que el sprite nunca se recorte en los bordes laterales
    paste_x = max(12, min(cw - new_w - 12, paste_x))
    paste_y = max(12, baseline_y - new_h)

    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    canvas.paste(resized, (paste_x, paste_y), resized)
    return canvas


def process_file(src: Path, dst: Path, is_jump: bool = False) -> None:
    """Procesa una imagen origen (JPG con fondo gris o PNG RGBA) y guarda 640x768 RGBA."""
    im = Image.open(src)
    has_real_alpha = "A" in im.getbands() and im.getchannel("A").getextrema()[0] < 255
    rgba = im.convert("RGBA") if has_real_alpha else remove_solid_bg_to_rgba(im)
    baseline = JUMP_BASELINE_Y if is_jump else GROUND_BASELINE_Y
    normalized = normalize_to_canvas(rgba, baseline_y=baseline)
    dst.parent.mkdir(parents=True, exist_ok=True)
    normalized.save(dst, format="PNG", optimize=True)
    print(f"[OK] {src.name} -> {dst.as_posix()} ({normalized.width}x{normalized.height})")


def main() -> int:
    parser = argparse.ArgumentParser(description="Normaliza sprites de personajes a 640x768 RGBA.")
    parser.add_argument("--src", type=Path, help="Ruta de imagen origen")
    parser.add_argument("--dst", type=Path, help="Ruta de salida PNG")
    parser.add_argument("--jump", action="store_true", help="Usa línea base elevada para salto")
    args = parser.parse_args()

    if args.src and args.dst:
        process_file(args.src, args.dst, is_jump=args.jump)
        return 0

    # Modo por defecto: normaliza los sprites listos actuales
    root = Path(__file__).resolve().parent.parent
    art_dir = Path("/Users/cesarayar/.gemini/antigravity/brain/8ad90925-ca05-4353-8b90-87f133f0613e")
    jobs = [
        (art_dir / "santa_board_car_1796777433578.jpg", root / "assets/characters/santa/santa_board_car.png", False),
        (art_dir / "santa_walk_1796777431308.jpg", root / "assets/characters/santa/santa_walk.png", False),
        (art_dir / "santa_walk_tablet_1796777437623.jpg", root / "assets/characters/santa/santa_walk_tablet.png", False),
        (root / "scripts/overrides/bravo_full_salute.png", root / "assets/characters/bravo/bravo_salute.png", False),
        (root / "scripts/overrides/victoria_full_salute.png", root / "assets/characters/victoria/victoria_salute.png", False),
    ]
    for src, dst, is_jump in jobs:
        if src.exists():
            process_file(src, dst, is_jump=is_jump)
        else:
            print(f"[SKIP] No encontrado: {src}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
