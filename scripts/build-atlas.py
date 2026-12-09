#!/usr/bin/env python3
"""
Pipeline de extracción y empaquetado de Texture Atlases para Phaser 4 (WebGL2).
Proyecto: Operación Plan Navidad-III-E

Procesa las hojas de referencia en `/raw_assets` aplicando:
  1. Eliminación inteligente de fondo por flood-fill exterior (delta <= 18),
     conservando grises internos de llantas, cadenas, parabrisas y nieve.
  2. Detección de islas (componentes conexos), eliminación de líneas divisorias
     y etiquetas de texto, más recorte (trim) con metadatos `spriteSourceSize`
     y `sourceSize`.
  3. Empaquetado en dos atlas de 2048x2048 px en formato JSON Hash compatible
     con `scene.load.atlas()` de Phaser 4, con `padding: 2` y `extrude: 2`:
       - `public/assets/atlas_entities.png` + `.json`
       - `public/assets/atlas_world.png` + `.json`
"""

from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

# Constantes de configuración del atlas WebGL2
ATLAS_SIZE = 2048
PADDING = 2
EXTRUDE = 2
FLOOD_DELTA = 18

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "raw_assets"
CHARACTERS_DIR = ROOT_DIR / "assets" / "characters"
OVERRIDES_DIR = ROOT_DIR / "scripts" / "overrides"
OUT_DIR = ROOT_DIR / "public" / "assets"

# Poses soportadas por las nuevas siluetas normalizadas (640x768 RGBA con línea base en y=754)
CHARACTER_POSE_NAMES: Tuple[str, ...] = (
    "salute",
    "thumbsup",
    "walk",
    "walk_tablet",
    "run",
    "jump",
    "board_car",
)
# Altura objetivo en píxeles de atlas por personaje para coincidir al píxel con `full_front`
CHARACTER_TARGET_HEIGHTS: Dict[str, int] = {
    "bravo": 343,
    "santa": 326,
    "victoria": 326,
}
NORMALIZED_CHAR_HEIGHT = 684.0
NORMALIZED_GROUND_BASELINE_Y = 754

# Proporción de altura de overrides de brazo de saludo respecto al brazo en reposo (`arm_down_l`)
SALUTE_OVERRIDE_HEIGHT_RATIO: Dict[str, float] = {
    "bravo": 0.945,
    "victoria": 0.95,
    "santa": 1.09,
}


@dataclass
class ExtractedSprite:
    """Representa un frame recortado con sus metadatos originales antes de empacar."""

    name: str
    image: Image.Image  # RGBA recortado
    source_w: int
    source_h: int
    trim_x: int
    trim_y: int
    pivot: Tuple[float, float] = (0.5, 0.5)


@dataclass
class PackedFrame:
    """Representa la ubicación final de un sprite dentro del atlas."""

    sprite: ExtractedSprite
    x: int
    y: int
    w: int
    h: int


def sample_background_color(rgb: np.ndarray) -> np.ndarray:
    """Obtiene el color de fondo uniforme mediante la mediana de los bordes exteriores."""
    borders = np.vstack([rgb[0, :, :], rgb[-1, :, :], rgb[:, 0, :], rgb[:, -1, :]])
    return np.median(borders, axis=0).astype(np.int16)


def remove_background_floodfill(
    im_rgb: Image.Image,
    delta: int = FLOOD_DELTA,
    soft_glow: bool = False,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Elimina el fondo gris uniforme únicamente mediante flood-fill conectado a los bordes.
    Conserva intactos los grises internos (llantas, cadenas, parabrisas, nieve).

    Retorna:
      - rgba: arreglo uint8 (H, W, 4) con fondo transparente y descontaminación de borde.
      - fg_mask: máscara booleana (H, W) de primer plano.
    """
    arr = np.array(im_rgb, dtype=np.int16)
    h, w, _ = arr.shape
    bg = sample_background_color(arr)

    # Distancia Chebyshev (máxima diferencia por canal RGB)
    dist_max = np.max(np.abs(arr - bg), axis=2)

    if soft_glow:
        # Modo especial para haces de luz/destellos translúcidos sobre fondo gris
        dist_euc = np.linalg.norm(arr - bg, axis=2)
        alpha = np.clip((dist_euc - 8.0) / 72.0, 0.0, 1.0)
        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        # Recupera color luminoso descontaminado del gris base
        safe_a = np.maximum(alpha, 0.05)[..., None]
        fg_rgb = np.clip((arr - bg[None, None, :] * (1.0 - alpha[..., None])) / safe_a, 0, 255)
        rgba[..., :3] = fg_rgb.astype(np.uint8)
        rgba[..., 3] = (alpha * 255.0).astype(np.uint8)
        return rgba, alpha > 0.06

    # Flood-fill conectado desde los 4 bordes exteriores con tolerancia controlada
    cand_bg = dist_max <= delta
    labeled, num_features = ndimage.label(cand_bg)
    border_ids = np.unique(
        np.concatenate([labeled[0, :], labeled[-1, :], labeled[:, 0], labeled[:, -1]])
    )
    lut = np.zeros(num_features + 1, dtype=bool)
    lut[border_ids[border_ids > 0]] = True
    bg_mask = lut[labeled]
    fg_mask = ~bg_mask

    # Suavizado ligero de 1 px en el borde de transición para evitar halo gris sobre fondos nocturnos
    alpha = np.where(fg_mask, 255.0, 0.0).astype(np.float32)
    dilated_bg = ndimage.binary_dilation(bg_mask, iterations=1)
    edge_ring = fg_mask & dilated_bg
    # Pixels muy próximos al gris del fondo en el anillo externo se atenúan suavemente
    near_bg_edge = edge_ring & (dist_max <= delta + 16)
    alpha[near_bg_edge] = np.clip((dist_max[near_bg_edge] - delta) / 16.0, 0.0, 1.0) * 255.0

    # También limpia huecos internos que coincidan casi exactamente con el fondo en marcos abiertos
    # (ej. interior de ventanas abiertas en carrocería lateral o aro de corona/jaula)
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[..., :3] = arr.astype(np.uint8)
    rgba[..., 3] = alpha.astype(np.uint8)
    return rgba, fg_mask


def punch_interior_bg_holes(rgba: np.ndarray, bg_color: np.ndarray, min_area: int = 320) -> np.ndarray:
    """
    Vuelve transparentes huecos internos amplios cuyo color coincide estrictamente
    con el fondo de la hoja (por ejemplo, huecos de puertas en chasis lateral o centro de corona),
    evitando tocar llantas o detalles pequeños.
    """
    rgb = rgba[..., :3].astype(np.int16)
    opaque = rgba[..., 3] > 200
    # Tolerancia más estricta (<= 9) para no afectar nieve, blanco ni metales
    strict_bg = opaque & (np.max(np.abs(rgb - bg_color), axis=2) <= 9)
    labeled, n = ndimage.label(strict_bg)
    if n == 0:
        return rgba
    sizes = ndimage.sum(strict_bg, labeled, range(1, n + 1))
    out = rgba.copy()
    for idx, area in enumerate(sizes, 1):
        if area >= min_area:
            hole = labeled == idx
            out[hole, 3] = 0
            # Suaviza 1 px alrededor del hueco recortado
            ring = ndimage.binary_dilation(hole, iterations=1) & (~hole) & (out[..., 3] > 0)
            dist_ring = np.max(np.abs(rgb - bg_color), axis=2)
            soft = ring & (dist_ring <= 22)
            out[soft, 3] = np.clip((dist_ring[soft] - 8) / 14.0 * 255.0, 0, 255).astype(np.uint8)
    return out


def detect_thin_separator_rows(rgb: np.ndarray, fg_mask: np.ndarray) -> List[int]:
    """
    Detecta las 4 líneas horizontales grises delgadas que separan secciones en las
    hojas de vehículos (evitando falsos positivos sobre filas de sprites anchos).
    """
    # Una línea divisoria es gris neutra (baja saturación) y cruza >85% del ancho
    sat = np.max(rgb, axis=2) - np.min(rgb, axis=2)
    gray_fg = fg_mask & (sat <= 16)
    row_cov = gray_fg.mean(axis=1)
    high = row_cov > 0.85
    # Ignora el cuarto superior donde solo está la fila de vistas completas
    high[:380] = False
    labeled, n = ndimage.label(high)
    sep_y: List[int] = []
    for idx in range(1, n + 1):
        ys = np.where(labeled == idx)[0]
        if 1 <= len(ys) <= 8:
            sep_y.append(int(np.mean(ys)))
    return sorted(sep_y)


def find_islands_in_band(
    fg_mask: np.ndarray,
    y0: int,
    y1: int,
    x_min: int,
    min_area: int = 900,
    min_h: int = 34,
    min_w: int = 26,
    merge_gap_x: int = 0,
) -> List[Tuple[int, int, int, int]]:
    """
    Detecta islas (bounding boxes) dentro de una banda horizontal, filtrando etiquetas
    de texto por área mínima y altura de glifo.
    """
    sub = fg_mask[y0:y1, x_min:].copy()
    if merge_gap_x > 0:
        # Opcionalmente une subcomponentes horizontalmente cercanos (ej. texto/partes divididas)
        struct = np.ones((5, merge_gap_x), dtype=bool)
        work = ndimage.binary_dilation(sub, structure=struct)
    else:
        work = sub

    labeled, _ = ndimage.label(work)
    slices = ndimage.find_objects(labeled)
    boxes: List[Tuple[int, int, int, int]] = []
    for idx, sl in enumerate(slices, 1):
        if sl is None:
            continue
        ys, xs = sl
        # Calcula área real sobre sub (sin dilatación)
        comp_mask = (labeled[sl] == idx) & sub[sl]
        area = int(comp_mask.sum())
        if area < min_area:
            continue
        # Recorta exactamente al contenido real dentro de comp_mask
        ry, rx = np.where(comp_mask)
        by0 = y0 + ys.start + int(ry.min())
        by1 = y0 + ys.start + int(ry.max()) + 1
        bx0 = x_min + xs.start + int(rx.min())
        bx1 = x_min + xs.start + int(rx.max()) + 1
        bh = by1 - by0
        bw = bx1 - bx0
        # Ignora líneas de etiquetas cortas al pie de cada fila
        if bh < min_h or bw < min_w:
            continue
        # Filtro adicional: texto de subtítulos suele ser muy delgado en altura (< 28 px)
        if bh < 36 and bw / max(1, bh) > 4.5:
            continue
        boxes.append((bx0, by0, bx1, by1))

    # Ordena de izquierda a derecha
    boxes.sort(key=lambda b: b[0])
    return boxes


def crop_trimmed_sprite(
    rgba: np.ndarray,
    box: Tuple[int, int, int, int],
    name: str,
    target_scale: float,
    bg_color: Optional[np.ndarray] = None,
    punch_holes: bool = False,
    pivot: Tuple[float, float] = (0.5, 0.5),
) -> ExtractedSprite:
    """Recorta una isla, opcionalmente perfora huecos de fondo internos, escala y preserva metadatos."""
    x0, y0, x1, y1 = box
    # Margen de seguridad de 2 px antes del trim final
    h, w = rgba.shape[:2]
    cx0, cy0 = max(0, x0 - 2), max(0, y0 - 2)
    cx1, cy1 = min(w, x1 + 2), min(h, y1 + 2)
    patch = rgba[cy0:cy1, cx0:cx1].copy()

    if punch_holes and bg_color is not None:
        patch = punch_interior_bg_holes(patch, bg_color, min_area=260)

    # Recorte (trim) exacto a píxeles no transparentes
    alpha = patch[..., 3]
    ys, xs = np.where(alpha > 4)
    if len(ys) == 0:
        im = Image.fromarray(patch)
        return ExtractedSprite(name, im, patch.shape[1], patch.shape[0], 0, 0, pivot)

    ty0, ty1 = int(ys.min()), int(ys.max()) + 1
    tx0, tx1 = int(xs.min()), int(xs.max()) + 1
    src_h, src_w = patch.shape[:2]
    trimmed = patch[ty0:ty1, tx0:tx1]
    im = Image.fromarray(trimmed)

    if target_scale != 1.0:
        new_w = max(2, int(round(im.width * target_scale)))
        new_h = max(2, int(round(im.height * target_scale)))
        im = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
        src_w = max(new_w, int(round(src_w * target_scale)))
        src_h = max(new_h, int(round(src_h * target_scale)))
        tx0 = int(round(tx0 * target_scale))
        ty0 = int(round(ty0 * target_scale))

    return ExtractedSprite(
        name=name,
        image=im,
        source_w=src_w,
        source_h=src_h,
        trim_x=tx0,
        trim_y=ty0,
        pivot=pivot,
    )


def extract_turnaround_views(
    path: Path,
    prefix: str,
    scale: float,
) -> List[ExtractedSprite]:
    """Extrae las 4 vistas principales (Frontal, Izquierda, Derecha, Trasera) desde hojas V_*."""
    if not path.exists():
        return []
    im_rgb = Image.open(path).convert("RGB")
    arr = np.array(im_rgb, dtype=np.int16)
    bg = sample_background_color(arr)
    rgba, fg = remove_background_floodfill(im_rgb, delta=FLOOD_DELTA)
    h, w = fg.shape
    # Ignora la franja inferior donde aparecen las etiquetas "VISTA FRONTAL", etc.
    boxes = find_islands_in_band(fg, y0=20, y1=int(h * 0.72), x_min=20, min_area=12000, min_h=120)
    names = ["view_front", "view_left", "view_right", "view_rear"]
    sprites: List[ExtractedSprite] = []
    for box, suffix in zip(boxes, names):
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                box,
                f"{prefix}_{suffix}",
                target_scale=scale,
                bg_color=bg,
                punch_holes=True,
                pivot=(0.5, 0.85),
            )
        )
    return sprites


def extract_vehicle_sheet(
    path: Path,
    prefix: str,
    scale: float,
    has_police_bar: bool = False,
    has_top_chassis: bool = True,
) -> List[ExtractedSprite]:
    """
    Extrae todas las piezas modulares de una hoja de vehículo SH_* (chasis, puertas,
    torreta, accesorios navideños, ruedas y efectos) descartando encabezados y etiquetas.
    """
    if not path.exists():
        return []
    im_rgb = Image.open(path).convert("RGB")
    arr = np.array(im_rgb, dtype=np.int16)
    bg = sample_background_color(arr)
    rgba, fg = remove_background_floodfill(im_rgb, delta=FLOOD_DELTA)
    h, w = fg.shape

    # Detecta las 4 líneas horizontales grises que dividen las 5 filas del sheet
    seps = detect_thin_separator_rows(arr, fg)
    if len(seps) < 4:
        # Respaldo aproximado si el sheet no trae las 4 líneas exactas
        seps = [int(h * 0.30), int(h * 0.50), int(h * 0.67), int(h * 0.83)]
    else:
        seps = seps[:4]

    bands = [
        (10, seps[0] - 4),
        (seps[0] + 4, seps[1] - 4),
        (seps[1] + 4, seps[2] - 4),
        (seps[2] + 4, seps[3] - 4),
        (seps[3] + 4, h - 12),
    ]

    # Margen izquierdo que contiene encabezados ("CARROCERÍA / BODY & CHASSIS", etc.)
    header_x = 290
    sprites: List[ExtractedSprite] = []

    # --- FILA 0: Solo extraer Vista Superior (las 4 vistas principales vienen en mayor nitidez de V_*) ---
    row0_boxes = find_islands_in_band(fg, bands[0][0], bands[0][1] - 42, header_x, min_area=12000, min_h=80)
    if len(row0_boxes) >= 5:
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                row0_boxes[-1],
                f"{prefix}_view_top",
                scale * 0.9,
                bg_color=bg,
                punch_holes=True,
            )
        )

    # --- FILA 1: CARROCERÍA / BODY & CHASSIS ---
    row1_boxes = find_islands_in_band(fg, bands[1][0], bands[1][1] - 40, header_x, min_area=8000, min_h=70)
    chassis_names = (
        ["chassis_front", "chassis_side", "chassis_rear", "chassis_top"]
        if has_top_chassis
        else ["chassis_front", "chassis_side", "chassis_rear"]
    )
    for box, suffix in zip(row1_boxes, chassis_names):
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                box,
                f"{prefix}_{suffix}",
                scale,
                bg_color=bg,
                punch_holes=(suffix in ("chassis_side", "chassis_rear")),
                pivot=(0.5, 0.72),
            )
        )

    # --- FILA 2: PUERTAS Y COMPUERTA ---
    row2_boxes = find_islands_in_band(fg, bands[2][0], bands[2][1] - 42, header_x, min_area=4000, min_h=55)
    door_names = ["door_front", "door_front_int", "door_rear", "door_rear_int", "tailgate"]
    for box, suffix in zip(row2_boxes, door_names):
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                box,
                f"{prefix}_{suffix}",
                scale,
                bg_color=bg,
                punch_holes=False,
                pivot=(0.15, 0.5) if "door" in suffix else (0.5, 0.5),
            )
        )

    # --- FILA 3: TORRETA Y ACCESORIOS NAVIDEÑOS ---
    row3_y0, row3_y1 = bands[3][0], bands[3][1] - 46
    row3_boxes = find_islands_in_band(fg, row3_y0, row3_y1, header_x, min_area=1800, min_h=45)
    if prefix == "cheyenne":
        # Jaula, torreta, luces, corona, saco, defensa, espejos (dos piezas finales)
        acc_map = [
            "cage",
            "turret_side",
            "xmas_lights",
            "wreath",
            "gift_sack",
            "bumper",
        ]
        for box, suffix in zip(row3_boxes[: len(acc_map)], acc_map):
            sprites.append(
                crop_trimmed_sprite(
                    rgba,
                    box,
                    f"{prefix}_{suffix}",
                    scale,
                    bg_color=bg,
                    punch_holes=(suffix in ("cage", "wreath", "bumper")),
                )
            )
    elif prefix == "ocelot":
        # Torreta frontal, torreta lateral, corona, luces, saco, snorkel, defensa, espejo L, espejo R, banderín N-III-E
        acc_map = [
            "turret_front",
            "turret_side",
            "wreath",
            "xmas_lights",
            "gift_sack",
            "snorkel",
            "bumper",
        ]
        for box, suffix in zip(row3_boxes[: len(acc_map)], acc_map):
            sprites.append(
                crop_trimmed_sprite(
                    rgba,
                    box,
                    f"{prefix}_{suffix}",
                    scale,
                    bg_color=bg,
                    punch_holes=(suffix in ("wreath", "bumper")),
                )
            )
        # El banderín "N-III-E" corresponde a la última isla de esta fila
        if len(row3_boxes) > len(acc_map):
            sprites.append(
                crop_trimmed_sprite(
                    rgba,
                    row3_boxes[-1],
                    f"{prefix}_pennant",
                    scale,
                    bg_color=bg,
                    punch_holes=False,
                    pivot=(0.25, 0.95),
                )
            )
    else:
        # Humvee: torreta frontal, torreta lateral, corona, luces, saco, defensa, snorkel...
        acc_map = [
            "turret_front",
            "turret_side",
            "wreath",
            "xmas_lights",
            "gift_sack",
            "bumper",
            "snorkel",
        ]
        for box, suffix in zip(row3_boxes[: len(acc_map)], acc_map):
            sprites.append(
                crop_trimmed_sprite(
                    rgba,
                    box,
                    f"{prefix}_{suffix}",
                    scale,
                    bg_color=bg,
                    punch_holes=(suffix in ("wreath", "bumper")),
                )
            )

    # --- FILA 4: RUEDAS, LUCES DE POLICÍA Y EFECTOS ---
    row4_y0, row4_y1 = bands[4][0], bands[4][1] - 58
    row4_boxes = find_islands_in_band(fg, row4_y0, row4_y1, header_x, min_area=2000, min_h=38)

    if has_police_bar:
        # Cheyenne: barra SEDENA, destellos, rueda cadenas, rueda frontal, rueda movimiento, haz faros...
        # Identificamos por posición horizontal y proporciones de aspecto
        # 1. Barra de policía (primera isla ancha y baja a la izquierda)
        if row4_boxes:
            sprites.append(
                crop_trimmed_sprite(rgba, row4_boxes[0], "cheyenne_police_bar", scale, pivot=(0.5, 0.8))
            )
        # Las ruedas son islas altas (>110 px) en la zona central derecha (x entre 1350 y 2050)
        wheel_candidates = [b for b in row4_boxes if b[0] >= 1380 and b[2] <= 2050 and (b[3] - b[1]) >= 100]
        wheel_names = ["wheel_chains", "wheel_front", "wheel_motion"]
        for box, suffix in zip(wheel_candidates, wheel_names):
            sp = crop_trimmed_sprite(rgba, box, f"{prefix}_{suffix}", scale, pivot=(0.5, 0.5))
            sprites.append(sp)
            if suffix == "wheel_chains":
                sprites.append(build_static_tactical_wheel(f"{prefix}_wheel_static", sp.image.width, sp.image.height))
    else:
        # Ocelot / Humvee: rueda cadenas, rueda frontal, rueda ángulo/repuesto, rueda movimiento
        wheel_candidates = [b for b in row4_boxes if b[0] <= 1700 and (b[3] - b[1]) >= 100]
        if prefix == "ocelot":
            wheel_names = ["wheel_chains", "wheel_front", "wheel_angle", "wheel_motion"]
        else:
            wheel_names = ["wheel_chains", "wheel_front", "wheel_spare", "wheel_motion"]
        for box, suffix in zip(wheel_candidates, wheel_names):
            sp = crop_trimmed_sprite(rgba, box, f"{prefix}_{suffix}", scale, pivot=(0.5, 0.5))
            sprites.append(sp)
            if suffix == "wheel_chains":
                sprites.append(build_static_tactical_wheel(f"{prefix}_wheel_static", sp.image.width, sp.image.height))

    return sprites


def build_static_tactical_wheel(name: str, w: int, h: int) -> ExtractedSprite:
    """
    Genera una variante estática limpia de llanta táctica (sin cadenas de nieve)
    respetando las dimensiones exactas y el contorno cel-shading de la hoja original.
    """
    size = max(w, h)
    # Dibuja en supersampling 2x y reduce con Lanczos para bordes ultra limpios
    ss = size * 2
    im = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx = cy = ss // 2
    r_out = int(ss * 0.46)
    r_tread = int(ss * 0.42)
    r_rim = int(ss * 0.27)
    r_hub = int(ss * 0.11)
    ink = (20, 24, 28, 255)

    # Tacos radiales del neumático todoterreno
    for i in range(18):
        ang = (2.0 * math.pi * i) / 18.0
        tx = cx + int(math.cos(ang) * r_out)
        ty = cy + int(math.sin(ang) * r_out)
        d.ellipse((tx - 6, ty - 6, tx + 6, ty + 6), fill=(44, 48, 52, 255), outline=ink, width=2)

    # Cuerpo del neumático y anillo lateral
    d.ellipse((cx - r_tread, cy - r_tread, cx + r_tread, cy + r_tread), fill=(52, 56, 60, 255), outline=ink, width=5)
    d.ellipse((cx - r_rim - 7, cy - r_rim - 7, cx + r_rim + 7, cy + r_rim + 7), fill=(68, 74, 78, 255), outline=ink, width=3)
    # Rin táctico verde-gris con birlos
    d.ellipse((cx - r_rim, cy - r_rim, cx + r_rim, cy + r_rim), fill=(96, 106, 98, 255), outline=ink, width=4)
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0
        bx = cx + int(math.cos(ang) * (r_rim * 0.65))
        by = cy + int(math.sin(ang) * (r_rim * 0.65))
        d.ellipse((bx - 6, by - 6, bx + 6, by + 6), fill=(48, 54, 52, 255), outline=ink, width=2)
    # Masa central
    d.ellipse((cx - r_hub, cy - r_hub, cx + r_hub, cy + r_hub), fill=(72, 80, 74, 255), outline=ink, width=3)

    final_im = im.resize((w, h), Image.Resampling.LANCZOS)
    return ExtractedSprite(name, final_im, w, h, 0, 0, (0.5, 0.5))


def extract_character_sheet(
    path: Path,
    prefix: str,
    header_x: int,
    scale: float,
) -> List[ExtractedSprite]:
    """
    Extrae las 21 piezas modulares de un personaje (cabezas, torsos, brazos/gestos,
    piernas de pie y piernas sentado) desde las hojas SH_Victoria, SH_Bravo o SH_Santa.
    """
    if not path.exists():
        return []
    im_rgb = Image.open(path).convert("RGB")
    rgba, fg = remove_background_floodfill(im_rgb, delta=FLOOD_DELTA)
    h, _ = fg.shape

    # Detecta todas las islas significativas a la derecha del margen de etiquetas
    boxes = find_islands_in_band(fg, y0=10, y1=h - 10, x_min=header_x, min_area=4000, min_h=80)
    if not boxes:
        return []

    # Agrupa las cajas en 5 filas naturales ordenando por centro Y
    boxes_sorted_y = sorted(boxes, key=lambda b: (b[1] + b[3]) * 0.5)
    rows: List[List[Tuple[int, int, int, int]]] = []
    for box in boxes_sorted_y:
        cy = (box[1] + box[3]) * 0.5
        if not rows:
            rows.append([box])
        else:
            prev_cy = float(np.mean([(b[1] + b[3]) * 0.5 for b in rows[-1]]))
            if abs(cy - prev_cy) < 160:
                rows[-1].append(box)
            else:
                rows.append([box])

    for r in rows:
        r.sort(key=lambda b: b[0])

    row_schemas = [
        (["head_front", "head_right", "head_left", "head_back"], (0.5, 0.85)),
        (["torso_front", "torso_right", "torso_left", "torso_back"], (0.5, 0.5)),
        (["arm_down_l", "arm_salute", "arm_thumbsup", "arm_down_r", "arm_tablet"], (0.5, 0.2)),
        (["legs_stand_front", "legs_stand_right", "legs_stand_left", "legs_stand_back"], (0.5, 0.1)),
        (["legs_sit_front", "legs_sit_right", "legs_sit_left", "legs_sit_back"], (0.5, 0.15)),
    ]

    sprites: List[ExtractedSprite] = []
    arm_down_h: Optional[int] = None
    for row_boxes, (names, pivot) in zip(rows, row_schemas):
        for box, suffix in zip(row_boxes, names):
            sp = crop_trimmed_sprite(rgba, box, f"{prefix}_{suffix}", scale, pivot=pivot)
            if suffix == "arm_down_l":
                arm_down_h = sp.image.height
            # Si existe un sprite regenerado en `scripts/overrides/{prefix}_{suffix}.png`, lo prioriza
            override_path = OVERRIDES_DIR / f"{prefix}_{suffix}.png"
            if suffix == "arm_salute" and override_path.exists() and arm_down_h is not None:
                ov_im = Image.open(override_path).convert("RGBA")
                ratio = SALUTE_OVERRIDE_HEIGHT_RATIO.get(prefix, 0.95)
                target_h = max(2, int(round(arm_down_h * ratio)))
                target_w = max(2, int(round(ov_im.width * (target_h / ov_im.height))))
                ov_resized = ov_im.resize((target_w, target_h), Image.Resampling.LANCZOS)
                sp = ExtractedSprite(
                    name=f"{prefix}_{suffix}",
                    image=ov_resized,
                    source_w=target_w,
                    source_h=target_h,
                    trim_x=0,
                    trim_y=0,
                    pivot=(0.86, 0.84),
                )
            sprites.append(sp)
    return sprites


def extract_character_turnaround_sheet(
    path: Path,
    row_prefixes: List[str],
    scale: float,
    row_indices: Optional[List[int]] = None,
) -> List[ExtractedSprite]:
    """
    Extrae las vistas estáticas de cuerpo completo (front, right, left, back) desde
    hojas `V_Bravo_Victoria.jpg` y `V_Santa.jpg`, eliminando las líneas base grises
    sin recortar las botas.
    """
    if not path.exists():
        return []
    im_rgb = Image.open(path).convert("RGB")
    arr = np.array(im_rgb, dtype=np.int16)
    bg = sample_background_color(arr)
    rgba, fg = remove_background_floodfill(im_rgb, delta=FLOOD_DELTA)
    h, _ = fg.shape

    # Detecta líneas horizontales de suelo (baja saturación, >70% de ancho, <=8px alto)
    sat = np.max(arr, axis=2) - np.min(arr, axis=2)
    gray_fg = fg & (sat <= 14)
    high = gray_fg.mean(axis=1) > 0.70
    slbl, sn = ndimage.label(high)
    seps = [
        int(np.mean(np.where(slbl == i)[0]))
        for i in range(1, sn + 1)
        if 1 <= len(np.where(slbl == i)[0]) <= 8
    ]

    # Limpia la línea gris solo en píxeles de color gris claro (respeta las botas oscuras)
    fg_clean = fg.copy()
    rgba_clean = rgba.copy()
    brightness = arr.mean(axis=2)
    for r in seps:
        y0, y1 = max(0, r - 4), min(h, r + 5)
        is_gray_line = (sat[y0:y1, :] <= 16) & (brightness[y0:y1, :] >= 120)
        fg_clean[y0:y1, :][is_gray_line] = False
        rgba_clean[y0:y1, :, 3][is_gray_line] = 0

    lbl, _ = ndimage.label(fg_clean)
    objs = ndimage.find_objects(lbl)
    boxes: List[Tuple[int, int, int, int]] = []
    for idx, sl in enumerate(objs, 1):
        if sl is None:
            continue
        ys, xs = sl
        area = int((lbl[sl] == idx).sum())
        if area >= 20000:
            boxes.append((xs.start, ys.start, xs.stop, ys.stop))

    # Agrupa por fila (cada fila corresponde a un personaje de 4 vistas)
    boxes.sort(key=lambda b: (b[1] + b[3]) * 0.5)
    rows: List[List[Tuple[int, int, int, int]]] = []
    for box in boxes:
        cy = (box[1] + box[3]) * 0.5
        if not rows or abs(cy - float(np.mean([(b[1] + b[3]) * 0.5 for b in rows[-1]]))) >= 300:
            rows.append([box])
        else:
            rows[-1].append(box)
    for r in rows:
        r.sort(key=lambda b: b[0])

    # Nota: en la hoja V_*, el orden de izquierda a derecha es front, right, left, back
    view_names = ["full_front", "full_right", "full_left", "full_back"]
    selected_rows = (
        [rows[i] for i in row_indices if i < len(rows)]
        if row_indices is not None
        else rows
    )
    sprites: List[ExtractedSprite] = []
    for row_boxes, prefix in zip(selected_rows, row_prefixes):
        front_h: Optional[int] = None
        for box, suffix in zip(row_boxes, view_names):
            sp = crop_trimmed_sprite(
                rgba_clean,
                box,
                f"{prefix}_{suffix}",
                target_scale=scale,
                bg_color=bg,
                punch_holes=True,
                pivot=(0.5, 0.92),
            )
            if suffix == "full_front":
                front_h = sp.image.height
            sprites.append(sp)

        # Vista estática completa de saludo militar (`{prefix}_full_salute.png`) alineada a las botas
        salute_override = OVERRIDES_DIR / f"{prefix}_full_salute.png"
        if salute_override.exists() and front_h is not None:
            ov_im = Image.open(salute_override).convert("RGBA")
            target_h = front_h
            target_w = max(2, int(round(ov_im.width * (target_h / ov_im.height))))
            ov_resized = ov_im.resize((target_w, target_h), Image.Resampling.LANCZOS)

            # Calcula el centro horizontal real de las botas (último 20% vertical) para evitar saltos en X
            ov_arr = np.array(ov_resized)
            boots_mask = ov_arr[int(target_h * 0.80) :, :, 3] > 20
            bxs = np.where(boots_mask)[1]
            boot_cx = float((bxs.min() + bxs.max()) / 2.0) if len(bxs) > 0 else target_w * 0.5
            half_w = max(boot_cx, target_w - boot_cx)
            source_w = int(math.ceil(half_w * 2.0))
            trim_x = max(0, int(round(source_w * 0.5 - boot_cx)))

            sprites.append(
                ExtractedSprite(
                    name=f"{prefix}_full_salute",
                    image=ov_resized,
                    source_w=source_w,
                    source_h=target_h,
                    trim_x=trim_x,
                    trim_y=0,
                    pivot=(0.5, 1.0),
                )
            )
    return sprites


def build_shared_fx_sprites() -> List[ExtractedSprite]:
    """
    Genera sprites vectoriales limpios de VFX (haces de faros, destellos rojo/azul/cálido,
    copo de nieve y estela de humo) para `BlendModes.ADD` y `Phaser.GameObjects.Particles`.
    """
    sprites: List[ExtractedSprite] = []

    def make_radial_glow(name: str, size: int, color: Tuple[int, int, int]) -> ExtractedSprite:
        yy, xx = np.mgrid[0:size, 0:size]
        cx = cy = (size - 1) / 2.0
        r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (size * 0.5)
        falloff = np.clip(1.0 - r, 0.0, 1.0) ** 2.2
        core = np.clip(1.0 - r * 2.4, 0.0, 1.0) ** 2.0
        rgba = np.zeros((size, size, 4), dtype=np.uint8)
        for c in range(3):
            rgba[..., c] = np.clip(color[c] * falloff + 255 * core * 0.85, 0, 255).astype(np.uint8)
        rgba[..., 3] = np.clip((falloff * 0.92 + core * 0.35) * 255, 0, 255).astype(np.uint8)
        im = Image.fromarray(rgba)
        return ExtractedSprite(name, im, size, size, 0, 0, (0.5, 0.5))

    # Destellos estroboscópicos y luces navideñas
    sprites.append(make_radial_glow("fx_strobe_red", 96, (255, 38, 48)))
    sprites.append(make_radial_glow("fx_strobe_blue", 96, (42, 140, 255)))
    sprites.append(make_radial_glow("fx_glow_warm", 64, (255, 224, 130)))
    sprites.append(make_radial_glow("fx_glow_green", 64, (74, 240, 128)))

    # Haz cónico de faro direccional (orientado hacia la derecha, pivote en el foco izquierdo)
    bw, bh = 240, 110
    yy, xx = np.mgrid[0:bh, 0:bw]
    nx = xx / float(bw - 1)
    ny = (yy - bh / 2.0) / (bh * 0.5)
    half_cone = 0.14 + 0.82 * nx
    in_cone = np.clip(1.0 - np.abs(ny) / np.maximum(half_cone, 0.01), 0.0, 1.0) ** 1.6
    length_fade = np.clip(1.0 - nx, 0.0, 1.0) ** 1.35 * np.clip(nx * 14.0, 0.0, 1.0)
    beam_a = in_cone * length_fade
    beam = np.zeros((bh, bw, 4), dtype=np.uint8)
    beam[..., 0] = 255
    beam[..., 1] = 244
    beam[..., 2] = 190
    beam[..., 3] = np.clip(beam_a * 220, 0, 255).astype(np.uint8)
    sprites.append(
        ExtractedSprite("fx_headlight_beam", Image.fromarray(beam), bw, bh, 0, 0, (0.04, 0.5))
    )

    # Partícula de copo de nieve nítido con borde suave
    sz = 32
    snow = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    d = ImageDraw.Draw(snow)
    d.ellipse((6, 6, 26, 26), fill=(245, 252, 255, 235))
    snow = snow.filter(ImageFilter.GaussianBlur(radius=1.1))
    d2 = ImageDraw.Draw(snow)
    d2.ellipse((10, 10, 22, 22), fill=(255, 255, 255, 255))
    sprites.append(ExtractedSprite("fx_snowflake", snow, sz, sz, 0, 0, (0.5, 0.5)))

    # Partícula de humo/vapor del escape en clima frío
    sm = Image.new("RGBA", (48, 48), (0, 0, 0, 0))
    ds = ImageDraw.Draw(sm)
    ds.ellipse((8, 12, 36, 40), fill=(225, 234, 240, 175))
    ds.ellipse((18, 6, 42, 30), fill=(238, 244, 248, 160))
    sm = sm.filter(ImageFilter.GaussianBlur(radius=2.0))
    sprites.append(ExtractedSprite("fx_exhaust_puff", sm, 48, 48, 0, 0, (0.5, 0.5)))

    return sprites


def extract_base_militar_sheet(path: Path, scale: float) -> List[ExtractedSprite]:
    """
    Extrae todos los elementos arquitectónicos, vegetación, suelos y utilería
    del Cuartel Base desde `BaseMilitar.jpeg` descartando encabezados y etiquetas.
    """
    if not path.exists():
        return []
    im_rgb = Image.open(path).convert("RGB")
    arr = np.array(im_rgb, dtype=np.int16)
    bg = sample_background_color(arr)
    rgba, fg = remove_background_floodfill(im_rgb, delta=FLOOD_DELTA)
    h, _ = fg.shape

    seps = detect_thin_separator_rows(arr, fg)
    if len(seps) < 4:
        seps = [338, 765, 1037, 1266]
    else:
        seps = seps[:4]

    bands = [
        (10, seps[0] - 4),
        (seps[0] + 4, seps[1] - 4),
        (seps[1] + 4, seps[2] - 4),
        (seps[2] + 4, seps[3] - 4),
        (seps[3] + 4, h - 10),
    ]
    header_x = 316
    sprites: List[ExtractedSprite] = []

    # Fila 0: Nubes suaves y cordilleras (ignora los dos recuadros de cielo degradado a la izquierda)
    row0 = find_islands_in_band(fg, bands[0][0], bands[0][1] - 48, header_x, min_area=1800, min_h=30)
    clouds = [b for b in row0 if 1260 <= b[0] <= 1730]
    for idx, box in enumerate(clouds[:3], 1):
        sprites.append(crop_trimmed_sprite(rgba, box, f"base_cloud_{idx}", scale, pivot=(0.5, 0.5)))
    mtn_boxes = [b for b in row0 if b[0] >= 1740]
    for box, name in zip(mtn_boxes, ["base_mountains_near", "base_mountains_far"]):
        sprites.append(crop_trimmed_sprite(rgba, box, name, scale, pivot=(0.5, 1.0)))

    # Fila 1: Arquitectura del cuartel (Fachada, Torre de Vigilancia, Garita)
    row1 = find_islands_in_band(fg, bands[1][0], bands[1][1] - 48, header_x, min_area=10000, min_h=120)
    for box, name in zip(row1, ["base_hq_facade", "base_watchtower", "base_gatehouse"]):
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                box,
                name,
                scale,
                bg_color=bg,
                punch_holes=(name == "base_watchtower"),
                pivot=(0.5, 1.0),
            )
        )

    # Fila 2: Vegetación, banderines, postes con luces y guirnaldas
    row2 = find_islands_in_band(fg, bands[2][0], bands[2][1] - 48, header_x, min_area=3000, min_h=36)
    # Separa la sección de luces/guirnaldas a la derecha (x >= 2100) para ordenar arriba/abajo
    row2_left = [b for b in row2 if b[0] < 2100]
    row2_right = sorted([b for b in row2 if b[0] >= 2100], key=lambda b: (b[1] // 80, b[0]))
    left_names = [
        "base_pines_tall_1",
        "base_pines_tall_2",
        "base_pines_low",
        "base_bush_lights",
        "base_bunting",
        "base_lamp_post_1",
        "base_lamp_post_2",
        "base_lamp_post_3",
    ]
    for box, name in zip(row2_left, left_names):
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                box,
                name,
                scale,
                bg_color=bg,
                punch_holes=(name in ("base_bunting", "base_lamp_post_1", "base_lamp_post_2", "base_lamp_post_3")),
                pivot=(0.5, 1.0),
            )
        )
    right_names = ["base_lights_string_1", "base_lights_string_2", "base_garland_1", "base_garland_2"]
    for box, name in zip(row2_right, right_names):
        sprites.append(crop_trimmed_sprite(rgba, box, name, scale, pivot=(0.5, 0.5)))

    # Fila 3: Terrenos y suelos (Suelo Nevado, Loseta de Patio, Rieles, Estacionamiento)
    row3 = find_islands_in_band(fg, bands[3][0], bands[3][1] - 48, header_x, min_area=15000, min_h=70)
    for box, name in zip(
        row3,
        ["base_ground_snow", "base_ground_tiles", "base_ground_rails", "base_ground_parking"],
    ):
        sprites.append(crop_trimmed_sprite(rgba, box, name, scale, pivot=(0.5, 0.5)))

    # Fila 4: Elementos de base (Barrera, Letrero, Muñeco de nieve, Barril fogata, Efectos)
    row4 = find_islands_in_band(fg, bands[4][0], bands[4][1] - 48, header_x, min_area=2000, min_h=30)
    row4_main = [b for b in row4 if b[0] < 1950]
    for box, name in zip(
        row4_main,
        ["base_barrier", "base_sign", "base_snowman", "base_fire_barrel"],
    ):
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                box,
                name,
                scale,
                bg_color=bg,
                punch_holes=(name in ("base_barrier", "base_sign")),
                pivot=(0.5, 1.0),
            )
        )
    row4_fx = [b for b in row4 if b[0] >= 2200]
    if row4_fx:
        sprites.append(crop_trimmed_sprite(rgba, row4_fx[0], "base_snow_gust", scale, pivot=(0.5, 1.0)))

    return sprites


def extract_camino_nevado_sheet(path: Path, scale: float) -> List[ExtractedSprite]:
    """
    Extrae montañas, bosques de pinos, cercas, postes nevados, señalamientos,
    caminos y relieves de nieve desde `CaminoNevado.jpeg`.
    """
    if not path.exists():
        return []
    im_rgb = Image.open(path).convert("RGB")
    arr = np.array(im_rgb, dtype=np.int16)
    bg = sample_background_color(arr)
    rgba, fg = remove_background_floodfill(im_rgb, delta=FLOOD_DELTA)
    h, _ = fg.shape

    seps = detect_thin_separator_rows(arr, fg)
    if len(seps) < 4:
        seps = [338, 659, 1037, 1266]
    else:
        seps = seps[:4]

    bands = [
        (10, seps[0] - 4),
        (seps[0] + 4, seps[1] - 4),
        (seps[1] + 4, seps[2] - 4),
        (seps[2] + 4, seps[3] - 4),
        (seps[3] + 4, h - 10),
    ]
    header_x = 316
    sprites: List[ExtractedSprite] = []

    # Fila 0: Banco de nubes panorámico a la derecha (x=2228..2670)
    bank_boxes = find_islands_in_band(fg, bands[0][0], bands[0][1] - 48, 2220, min_area=900, min_h=30, merge_gap_x=28)
    if bank_boxes:
        bx0 = min(b[0] for b in bank_boxes)
        by0 = min(b[1] for b in bank_boxes)
        bx1 = max(b[2] for b in bank_boxes)
        by1 = max(b[3] for b in bank_boxes)
        sprites.append(crop_trimmed_sprite(rgba, (bx0, by0, bx1, by1), "road_cloud_bank", scale, pivot=(0.5, 1.0)))

    # Fila 1: Montañas y distancia (Cumbres Lejanas, Cordillera de Fondo, Bosque de Pinos, Bruma)
    row1 = find_islands_in_band(fg, bands[1][0], bands[1][1] - 48, header_x, min_area=12000, min_h=60)
    for box, name in zip(
        row1,
        ["road_peaks_far", "road_range_far", "road_pine_forest", "road_mountain_mist"],
    ):
        sprites.append(crop_trimmed_sprite(rgba, box, name, scale, pivot=(0.5, 1.0)))

    # Fila 2: Cercas, postes nevados, pinos estilizados y señalamientos
    row2 = find_islands_in_band(fg, bands[2][0], bands[2][1] - 48, header_x, min_area=2500, min_h=70)
    # Separa cercas (x < 1030) en superior/inferior y el resto de izquierda a derecha
    fences = sorted([b for b in row2 if b[0] < 1030], key=lambda b: (b[0] // 340, b[1]))
    for box, name in zip(
        fences,
        ["road_fence_wood_1", "road_fence_wood_2", "road_fence_mesh_1", "road_fence_mesh_2"],
    ):
        sprites.append(
            crop_trimmed_sprite(rgba, box, name, scale, bg_color=bg, punch_holes=True, pivot=(0.5, 1.0))
        )

    row2_rest = [b for b in row2 if b[0] >= 1030]
    rest_names = [
        "road_utility_poles",
        "road_pine_tall",
        "road_pine_mid",
        "road_bush_snow",
        "road_sign_warn",
        "road_sign_yield",
        "road_sign_trail",
        "road_sign_posts",
    ]
    for box, name in zip(row2_rest, rest_names):
        sprites.append(
            crop_trimmed_sprite(
                rgba,
                box,
                name,
                scale,
                bg_color=bg,
                punch_holes=(name in ("road_utility_poles", "road_sign_posts")),
                pivot=(0.5, 1.0),
            )
        )

    # Fila 3: Terreno y caminos (Pista Nevada, Camino Nevado, Berma de Nieve)
    row3 = find_islands_in_band(fg, bands[3][0], bands[3][1] - 48, header_x, min_area=15000, min_h=80)
    for box, name in zip(
        row3,
        ["road_surface_asphalt", "road_surface_dirt", "road_surface_berm"],
    ):
        sprites.append(crop_trimmed_sprite(rgba, box, name, scale, pivot=(0.5, 0.5)))

    # Fila 4: Nieve y relieve (Montículos, Bordes y Acumulaciones)
    row4 = find_islands_in_band(fg, bands[4][0], bands[4][1] - 48, header_x, min_area=4000, min_h=55)
    mounds = [b for b in row4 if b[0] < 910]
    for idx, box in enumerate(mounds[:2], 1):
        sprites.append(crop_trimmed_sprite(rgba, box, f"road_snow_mound_{idx}", scale, pivot=(0.5, 1.0)))

    edges = [b for b in row4 if 910 <= b[0] < 1510]
    for idx, box in enumerate(edges[:3], 1):
        sprites.append(crop_trimmed_sprite(rgba, box, f"road_snow_edge_{idx}", scale, pivot=(0.5, 1.0)))

    drifts = [b for b in row4 if b[0] >= 2080]
    for box, name in zip(drifts, ["road_snow_pile", "road_snow_drift", "road_snow_rocks"]):
        sprites.append(crop_trimmed_sprite(rgba, box, name, scale, pivot=(0.5, 1.0)))

    return sprites


def build_world_sprites(scale: float) -> List[ExtractedSprite]:
    """
    Combina las piezas reales extraídas de `BaseMilitar.jpeg` y `CaminoNevado.jpeg`
    con los elementos continuos auxiliares (luna, plataforma giratoria y calzada
    horizontal repetible sin cortes en estilo cel-shading).
    """
    sprites: List[ExtractedSprite] = []
    ink = (26, 36, 48, 255)

    # 1. Extrae arte real de ambas hojas de escenarios
    sprites.extend(extract_base_militar_sheet(RAW_DIR / "BaseMilitar.jpeg", scale))
    sprites.extend(extract_camino_nevado_sheet(RAW_DIR / "CaminoNevado.jpeg", scale))

    # 2. Segmento de pista nevada horizontal sin cortes (armonizado con la paleta de CaminoNevado)
    rw, rh = 512, 168
    im = Image.new("RGBA", (rw, rh), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Berma superior de nieve con sombreado cel-shading azulado
    d.rectangle((0, 0, rw, 30), fill=(236, 245, 252, 255))
    d.rectangle((0, 22, rw, 34), fill=(198, 218, 236, 255))
    d.line((0, 34, rw, 34), fill=ink, width=3)
    # Calzada invernal compactada con rodadas de llantas
    d.rectangle((0, 36, rw, 134), fill=(128, 141, 156, 255))
    d.rectangle((0, 56, rw, 72), fill=(112, 125, 140, 255))
    d.rectangle((0, 98, rw, 114), fill=(112, 125, 140, 255))
    # Residuos suaves de nieve sobre los costados del asfalto
    for sx in range(0, rw, 128):
        d.ellipse((sx - 18, 26, sx + 74, 46), fill=(232, 242, 252, 255))
        d.ellipse((sx + 28, 122, sx + 120, 144), fill=(228, 239, 250, 255))
    # Línea central vial discontinua
    for dx in range(18, rw, 96):
        d.rectangle((dx, 80, dx + 52, 88), fill=(238, 210, 108, 255), outline=ink, width=2)
    # Berma inferior de nieve
    d.line((0, 134, rw, 134), fill=ink, width=3)
    d.rectangle((0, 136, rw, rh), fill=(224, 238, 250, 255))
    sprites.append(ExtractedSprite("world_road_snow", im, rw, rh, 0, 0, (0.0, 0.5)))

    # 3. Luna llena invernal
    moon = Image.new("RGBA", (104, 104), (0, 0, 0, 0))
    dm = ImageDraw.Draw(moon)
    dm.ellipse((6, 6, 98, 98), fill=(252, 246, 218, 255), outline=ink, width=3)
    dm.ellipse((26, 26, 46, 46), fill=(234, 224, 188, 255))
    dm.ellipse((56, 50, 72, 66), fill=(234, 224, 188, 255))
    sprites.append(ExtractedSprite("world_moon", moon, 104, 104, 0, 0, (0.5, 0.5)))

    # 4. Plataforma giratoria del Garage Showroom
    pw, ph = 500, 112
    im = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((8, 24, pw - 8, ph - 4), fill=(48, 58, 70, 255), outline=ink, width=4)
    d.ellipse((8, 10, pw - 8, ph - 18), fill=(76, 90, 104, 255), outline=ink, width=4)
    d.ellipse((34, 20, pw - 34, ph - 28), fill=(60, 72, 86, 255), outline=(232, 186, 58, 255), width=4)
    sprites.append(ExtractedSprite("world_garage_turntable", im, pw, ph, 0, 0, (0.5, 0.5)))

    return sprites


def extrude_sprite(im: Image.Image, extrude: int) -> Image.Image:
    """
    Extiende (extrude) los píxeles del borde exterior de un sprite para evitar
    sangrado de texels vecinos bajo filtrado bilineal en WebGL2.
    """
    if extrude <= 0:
        return im
    arr = np.array(im, dtype=np.uint8)
    padded = np.pad(arr, ((extrude, extrude), (extrude, extrude), (0, 0)), mode="edge")
    return Image.fromarray(padded)


def pack_atlas_shelf(
    sprites: List[ExtractedSprite],
    atlas_size: int = ATLAS_SIZE,
    padding: int = PADDING,
    extrude: int = EXTRUDE,
) -> Optional[Tuple[Image.Image, List[PackedFrame]]]:
    """
    Empaca una lista de sprites en una textura cuadrada `atlas_size x atlas_size`
    usando algoritmo Shelf-Best-Height ordenado por altura descendente.
    Retorna None si los sprites no caben en las dimensiones indicadas.
    """
    ordered = sorted(sprites, key=lambda s: (s.image.height, s.image.width), reverse=True)
    canvas = Image.new("RGBA", (atlas_size, atlas_size), (0, 0, 0, 0))
    packed: List[PackedFrame] = []

    cursor_x = padding
    cursor_y = padding
    shelf_h = 0

    for sp in ordered:
        tile_w = sp.image.width + extrude * 2
        tile_h = sp.image.height + extrude * 2

        if cursor_x + tile_w + padding > atlas_size:
            cursor_x = padding
            cursor_y += shelf_h + padding
            shelf_h = 0

        if cursor_y + tile_h + padding > atlas_size or tile_w + padding * 2 > atlas_size:
            return None

        extruded = extrude_sprite(sp.image, extrude)
        canvas.paste(extruded, (cursor_x, cursor_y))

        # Las coordenadas del JSON Hash apuntan al área útil interna (sin los píxeles de extrude)
        packed.append(
            PackedFrame(
                sprite=sp,
                x=cursor_x + extrude,
                y=cursor_y + extrude,
                w=sp.image.width,
                h=sp.image.height,
            )
        )

        cursor_x += tile_w + padding
        shelf_h = max(shelf_h, tile_h)

    return canvas, packed


def save_phaser_json_hash(
    packed: List[PackedFrame],
    image_filename: str,
    out_json: Path,
    atlas_size: int = ATLAS_SIZE,
) -> None:
    """
    Guarda el manifiesto en formato estándar JSON Hash compatible con Phaser 4 `scene.load.atlas()`.
    Omite la clave `pivot` para evitar que `customPivot` sobrescriba `.setOrigin()` al cambiar frames.
    """
    frames: Dict[str, dict] = {}
    for pf in packed:
        sp = pf.sprite
        frames[sp.name] = {
            "frame": {"x": pf.x, "y": pf.y, "w": pf.w, "h": pf.h},
            "rotated": False,
            "trimmed": (sp.trim_x > 0 or sp.trim_y > 0 or pf.w != sp.source_w or pf.h != sp.source_h),
            "spriteSourceSize": {
                "x": sp.trim_x,
                "y": sp.trim_y,
                "w": pf.w,
                "h": pf.h,
            },
            "sourceSize": {"w": sp.source_w, "h": sp.source_h},
        }

    payload = {
        "frames": frames,
        "meta": {
            "app": "Plan Navidad-III-E Atlas Builder",
            "version": "1.0",
            "image": image_filename,
            "format": "RGBA8888",
            "size": {"w": atlas_size, "h": atlas_size},
            "scale": "1",
        },
    }
    out_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def build_entities_atlas() -> None:
    """Extrae todos los vehículos, personajes y VFX, ajustando escala hasta caber en 2048x2048."""
    # Escala inicial alta para conservar el máximo detalle vectorial; se reduce si excede 2048x2048
    for attempt_scale in (0.48, 0.44, 0.40, 0.36, 0.32):
        sprites: List[ExtractedSprite] = []

        # Vistas completas de alta nitidez (Frontal, Izquierda, Derecha, Trasera)
        sprites.extend(extract_turnaround_views(RAW_DIR / "V_Cheyenne.jpg", "cheyenne", attempt_scale))
        sprites.extend(extract_turnaround_views(RAW_DIR / "V_Ocelot.jpeg", "ocelot", attempt_scale))
        sprites.extend(extract_turnaround_views(RAW_DIR / "V_Humbe.jpeg", "humvee", attempt_scale))

        # Piezas modulares por vehículo (nota: SH_Humbe.jpeg contiene el despiece del Ocelot 6000672)
        sprites.extend(
            extract_vehicle_sheet(
                RAW_DIR / "SH_Cheyenne.jpg",
                "cheyenne",
                attempt_scale,
                has_police_bar=True,
                has_top_chassis=True,
            )
        )
        sprites.extend(
            extract_vehicle_sheet(
                RAW_DIR / "SH_Humbe.jpeg",
                "ocelot",
                attempt_scale,
                has_police_bar=False,
                has_top_chassis=True,
            )
        )
        sprites.extend(
            extract_vehicle_sheet(
                RAW_DIR / "SH_Humbee.jpeg",
                "humvee",
                attempt_scale,
                has_police_bar=False,
                has_top_chassis=False,
            )
        )

        # Personajes modulares (Victoria, Bravo y Comandante Santa)
        char_scale = attempt_scale * 0.92
        sprites.extend(extract_character_sheet(RAW_DIR / "SH_Victoria.jpg", "victoria", 260, char_scale))
        sprites.extend(extract_character_sheet(RAW_DIR / "SH_Bravo.jpg", "bravo", 460, char_scale))
        sprites.extend(extract_character_sheet(RAW_DIR / "SH_Santa.jpg", "santa", 400, char_scale))

        # Vistas estáticas de cuerpo completo (V_Bravo_Victoria.jpg y V_Santa.jpg)
        full_char_scale = attempt_scale * 0.98
        sprites.extend(
            extract_character_turnaround_sheet(
                RAW_DIR / "V_Bravo_Victoria.jpg",
                ["bravo", "victoria"],
                full_char_scale,
            )
        )
        sprites.extend(
            extract_character_turnaround_sheet(
                RAW_DIR / "V_Santa.jpg",
                ["santa"],
                full_char_scale,
                row_indices=[1],
            )
        )

        # Efectos compartidos
        sprites.extend(build_shared_fx_sprites())

        # Desduplicación por nombre por seguridad
        unique: Dict[str, ExtractedSprite] = {}
        for sp in sprites:
            unique[sp.name] = sp
        final_list = list(unique.values())

        result = pack_atlas_shelf(final_list, ATLAS_SIZE, PADDING, EXTRUDE)
        if result is not None:
            canvas, packed = result
            OUT_DIR.mkdir(parents=True, exist_ok=True)
            png_path = OUT_DIR / "atlas_entities.png"
            json_path = OUT_DIR / "atlas_entities.json"
            canvas.save(png_path, format="PNG", optimize=True)
            save_phaser_json_hash(packed, "atlas_entities.png", json_path, ATLAS_SIZE)
            used_px = sum((p.w + EXTRUDE * 2) * (p.h + EXTRUDE * 2) for p in packed)
            fill_pct = 100.0 * used_px / (ATLAS_SIZE * ATLAS_SIZE)
            print(
                f"[OK] atlas_entities: {len(packed)} frames | escala={attempt_scale:.2f} "
                f"| ocupación={fill_pct:.1f}% -> {png_path}"
            )
            return

    raise RuntimeError("No fue posible empacar atlas_entities en 2048x2048 px.")


def build_world_atlas() -> None:
    """Empaca BaseMilitar, CaminoNevado y auxiliares en atlas_world (2048x2048 JSON Hash)."""
    for attempt_scale in (0.78, 0.72, 0.66, 0.60, 0.54, 0.48):
        sprites = build_world_sprites(attempt_scale)
        unique: Dict[str, ExtractedSprite] = {}
        for sp in sprites:
            unique[sp.name] = sp
        final_list = list(unique.values())

        result = pack_atlas_shelf(final_list, ATLAS_SIZE, PADDING, EXTRUDE)
        if result is not None:
            canvas, packed = result
            OUT_DIR.mkdir(parents=True, exist_ok=True)
            png_path = OUT_DIR / "atlas_world.png"
            json_path = OUT_DIR / "atlas_world.json"
            canvas.save(png_path, format="PNG", optimize=True)
            save_phaser_json_hash(packed, "atlas_world.png", json_path, ATLAS_SIZE)
            used_px = sum((p.w + EXTRUDE * 2) * (p.h + EXTRUDE * 2) for p in packed)
            fill_pct = 100.0 * used_px / (ATLAS_SIZE * ATLAS_SIZE)
            print(
                f"[OK] atlas_world: {len(packed)} frames | escala={attempt_scale:.2f} "
                f"| ocupación={fill_pct:.1f}% -> {png_path}"
            )
            return
    raise RuntimeError("No fue posible empacar atlas_world en 2048x2048 px.")


def extract_character_pose_silhouettes(scale_factor: float = 1.0) -> List[ExtractedSprite]:
    """
    Carga las nuevas siluetas normalizadas de cuerpo completo en
    `assets/characters/{bravo,santa,victoria}/{char}_{pose}.png` (640x768 RGBA),
    recorta el área transparente manteniendo el centroide horizontal de botas (x=320)
    y alinea la línea base del suelo (`y=754`) para anclaje `origin(0.5, 1.0)`.
    """
    if not CHARACTERS_DIR.exists():
        return []

    sprites: List[ExtractedSprite] = []
    for prefix, target_char_h in CHARACTER_TARGET_HEIGHTS.items():
        char_dir = CHARACTERS_DIR / prefix
        if not char_dir.exists():
            continue
        char_scale = (target_char_h / NORMALIZED_CHAR_HEIGHT) * scale_factor

        for pose in CHARACTER_POSE_NAMES:
            pose_path = char_dir / f"{prefix}_{pose}.png"
            if not pose_path.exists():
                continue

            im_rgba = Image.open(pose_path).convert("RGBA")
            arr = np.array(im_rgba)
            alpha = arr[..., 3]
            ys, xs = np.where(alpha > 4)
            if len(ys) == 0:
                continue

            # Mantiene el ancho completo (640 px) para que el centroide de botas quede en x = 0.5*source_w
            # y fija el borde inferior en la línea de suelo (754 px) para preservar la elevación de `jump`.
            src_canvas_w = im_rgba.width
            src_canvas_h = max(NORMALIZED_GROUND_BASELINE_Y, int(ys.max()) + 1)

            ty0, ty1 = int(ys.min()), int(ys.max()) + 1
            tx0, tx1 = int(xs.min()), int(xs.max()) + 1
            trimmed = im_rgba.crop((tx0, ty0, tx1, ty1))

            new_w = max(2, int(round(trimmed.width * char_scale)))
            new_h = max(2, int(round(trimmed.height * char_scale)))
            resized = trimmed.resize((new_w, new_h), Image.Resampling.LANCZOS)

            scaled_src_w = max(new_w, int(round(src_canvas_w * char_scale)))
            scaled_src_h = max(new_h, int(round(src_canvas_h * char_scale)))
            scaled_tx = min(scaled_src_w - new_w, int(round(tx0 * char_scale)))
            scaled_ty = min(scaled_src_h - new_h, int(round(ty0 * char_scale)))

            sprites.append(
                ExtractedSprite(
                    name=f"{prefix}_pose_{pose}",
                    image=resized,
                    source_w=scaled_src_w,
                    source_h=scaled_src_h,
                    trim_x=scaled_tx,
                    trim_y=scaled_ty,
                    pivot=(0.5, 1.0),
                )
            )
    return sprites


def build_characters_atlas() -> None:
    """Empaca las nuevas siluetas de personajes en `atlas_characters` (2048x2048 JSON Hash)."""
    for scale_factor in (1.0, 0.92, 0.84, 0.76):
        sprites = extract_character_pose_silhouettes(scale_factor)
        if not sprites:
            print("[WARN] No se encontraron siluetas nuevas en assets/characters; se omite atlas_characters.")
            return

        result = pack_atlas_shelf(sprites, ATLAS_SIZE, PADDING, EXTRUDE)
        if result is not None:
            canvas, packed = result
            OUT_DIR.mkdir(parents=True, exist_ok=True)
            png_path = OUT_DIR / "atlas_characters.png"
            json_path = OUT_DIR / "atlas_characters.json"
            canvas.save(png_path, format="PNG", optimize=True)
            save_phaser_json_hash(packed, "atlas_characters.png", json_path, ATLAS_SIZE)
            used_px = sum((p.w + EXTRUDE * 2) * (p.h + EXTRUDE * 2) for p in packed)
            fill_pct = 100.0 * used_px / (ATLAS_SIZE * ATLAS_SIZE)
            print(
                f"[OK] atlas_characters: {len(packed)} frames | factor={scale_factor:.2f} "
                f"| ocupación={fill_pct:.1f}% -> {png_path}"
            )
            return

    raise RuntimeError("No fue posible empacar atlas_characters en 2048x2048 px.")


def main() -> int:
    """Punto de entrada principal del generador de Texture Atlases."""
    if not RAW_DIR.exists():
        print(f"[ERROR] No existe la carpeta de entrada: {RAW_DIR}", file=sys.stderr)
        return 1

    print(f"Procesando hojas de referencia desde: {RAW_DIR}")
    build_entities_atlas()
    build_characters_atlas()
    build_world_atlas()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
