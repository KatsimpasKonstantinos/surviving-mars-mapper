"""
Writes what the app knows about each map template, from the game's own files:
    webapp/public/map_templates/<template>.bin    heights, and what the map generator needs
    webapp/public/map_templates/<template>.webp   the ground from above, for the 3D view
    webapp/src/assets/Maps/<template>.webp        small picture for the other pages

A template is only the base of a map: the game adds mountains, rocks and small hills later.
Four templates are completely flat, so their mountains are made up, see sketch_mountains.

Run it again after a game update that changes the map templates:
    python map_templates.py ["C:/.../steamapps/common/Project Spark"]
Needs Python 3.14 (zstd), numpy, scipy and Pillow. Takes about two minutes.

A .bin file is gzipped and holds:
    1. 257 x 257 heights in decimetres, laid out like the picture: without the outer 512 m,
       turned by 180 degrees. Each is the difference to the one before (16 bit); first all
       low bytes, then all high bytes.
    2. For placing the terrain pieces, on cells of 8 m (768 x 768, row by row from the map's
       origin):
         - one byte for each cell, what it is painted with: index in LEVELS, 0 = mountains,
           255 = nothing
         - one byte, the level with the largest share
         - two bit masks, highest bit first: the flat ground of the base map, and the part of it
           that is at least FLAT_MARGIN cells away from its edge
"""

import csv
import gzip
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from fpk import Pack

WEBAPP = Path(__file__).resolve().parent.parent / "webapp"
DATA = WEBAPP / "public" / "map_templates"
THUMBNAILS = WEBAPP / "src" / "assets" / "Maps"
GAME = Path(
    sys.argv[1]
    if len(sys.argv) > 1
    else "C:/Program Files (x86)/Steam/steamapps/common/Project Spark"
)

TILES = 6144  # Height and type grid of a map, one tile is 1 m
STEP = 8  # The generator works on every 8th tile
BORDER_TYPE = 17  # Terrain "Prefab_Violet": mountains around the map
PASS_BORDER = 128  # Cells at the edge of the map that nobody can enter
MAX_SLOPE = 214  # 4096 * tan(3 degrees), with the rounding of the game
MIN_RADIUS = 5
MIN_CELLS = 5 * 5 * 22 / 7

# What the base maps are painted with, by terrain number. The game goes through the levels in the
# order of their names in the map editor: green, orange, red, yellow.
LEVELS = [BORDER_TYPE, 16, 28, 29, 27]
LEVELS_BY_NAME = [27, 28, 29, 16]
FLAT_MARGIN = 9

CUT = 512  # Metres left out at every side of the pictures
PIXELS = 2560
SAVED_PIXELS = 2048
METRES = (TILES - 2 * CUT) // PIXELS  # per pixel
MESH = 257
EXAGGERATE = 2.2  # Heights in the small pictures

# Colours of the terrains that the templates are painted with, as in the game's map editor
GROUND = {
    16: (238, 211, 60),  # lowest
    28: (240, 163, 66),
    29: (219, 88, 78),
    27: (150, 199, 104),
}
MOUNTAIN = np.array((158, 149, 196), "f4")
SHADOW = np.array((82, 74, 128), "f4")
SUN = np.array((-0.62, -0.48, 0.62)) / np.linalg.norm((-0.62, -0.48, 0.62))


def slope(height: np.ndarray) -> np.ndarray:
    h = height.astype(np.float32)
    k = np.float32(0.7071)
    dx = h[1:-1, :-2] - h[1:-1, 2:]
    dy = h[:-2, 1:-1] - h[2:, 1:-1]
    a = (h[:-2, :-2] - h[2:, 2:]) * k
    b = (h[2:, :-2] - h[:-2, 2:]) * k
    out = np.zeros_like(h)
    out[1:-1, 1:-1] = np.sqrt(dx * dx + dy * dy + a * a + b * b)
    return out * np.float32(4096 / 4 / (STEP * 100))


def edge_distance(zone: np.ndarray) -> np.ndarray:
    """Way to the edge of the zone in steps of 1 (straight) and 1.414 (diagonal)"""
    far = np.float32(1e9)
    diagonal = np.float32(1.4142135)
    x = np.arange(zone.shape[1], dtype=np.float32)
    d = np.where(zone, far, np.float32(0))
    for y in range(1, len(d)):
        row = np.minimum(d[y - 1] + 1, np.r_[far, d[y - 1, :-1] + diagonal])
        row = np.where(zone[y], row, 0)
        d[y] = np.where(zone[y], np.minimum.accumulate(row - x) + x, 0)
    for y in range(len(d) - 2, -1, -1):
        row = np.minimum(d[y + 1] + 1, np.r_[d[y + 1, 1:] + diagonal, far])
        row = np.where(zone[y], np.minimum(d[y], row), 0)
        d[y] = np.where(zone[y], np.minimum.accumulate((row + x)[::-1])[::-1] - x, 0)
    return d


def flat_ground(height: np.ndarray) -> np.ndarray:
    """
    Distance to its edge for every flat cell, 0 for all others. Repeats PrefabEvalPlayableArea
    from the game's RandomMapGenerator.lua.
    """
    inside = np.zeros(height.shape, bool)
    inside[PASS_BORDER:-PASS_BORDER, PASS_BORDER:-PASS_BORDER] = True
    zone = inside & (slope(height) <= MAX_SLOPE)
    labels, count = ndimage.label(zone)
    zone &= np.bincount(labels.ravel())[labels] >= MIN_CELLS
    distance = edge_distance(zone)
    widest = ndimage.maximum(distance, labels, np.arange(count + 1))
    return np.where(zone & (widest >= MIN_RADIUS)[labels], np.rint(distance), 0)


def noise(size: int, seed: int, octaves: tuple[int, ...]) -> np.ndarray:
    random = np.random.default_rng(seed)
    out = np.zeros((size, size), "f4")
    for i, cells in enumerate(octaves):
        grid = random.standard_normal((cells + 3, cells + 3)).astype("f4")
        out += ndimage.zoom(grid, size / cells, order=3)[:size, :size] / 2**i
    return out / out.std()


def sketch_mountains(types: np.ndarray) -> np.ndarray:
    """Made-up heights in metres for templates without any: higher towards the middle"""
    inside = ndimage.distance_transform_edt(types == BORDER_TYPE) * STEP
    rise = np.clip(inside / 170, 0, 1)
    rise = rise * rise * (3 - 2 * rise)
    return np.maximum(rise * (75 + 20 * noise(len(types), 1, (12, 24, 48, 96))), rise * 12)


def picture_grid(grid: np.ndarray) -> np.ndarray:
    """From 768 cells or 6144 tiles to the pixels of the picture, seen from the game's camera"""
    if len(grid) != TILES:
        grid = ndimage.zoom(grid.astype("f4"), TILES / len(grid), order=1)
    grid = grid[CUT : TILES - CUT, CUT : TILES - CUT]
    return grid.reshape(PIXELS, METRES, PIXELS, METRES).mean((1, 3))[::-1, ::-1]


def sunlight(height: np.ndarray) -> np.ndarray:
    """1 on flat ground, less in the shade, more on slopes towards the sun"""
    h = ndimage.gaussian_filter(height, 4 / METRES) * 1.6
    gy, gx = np.gradient(h, METRES)
    light = (-gx * SUN[0] - gy * SUN[1] + SUN[2]) / np.sqrt(gx * gx + gy * gy + 1)
    # Cast shadows: is anything higher on the way to the sun?
    shadow = np.zeros_like(h)
    flat = np.hypot(SUN[0], SUN[1])
    for metres in range(8, 360, 8):
        dx, dy = (-round(SUN[i] / flat * metres / METRES) for i in (0, 1))
        over = h[: PIXELS - dy, : PIXELS - dx] - h[dy:, dx:] - metres * SUN[2] / flat
        shadow[dy:, dx:] = np.maximum(shadow[dy:, dx:], np.clip(over / 14, 0, 1))
    shadow = ndimage.gaussian_filter(shadow, 10 / METRES)
    # Valleys and the foot of a cliff get less light from the sky
    hollow = np.clip((ndimage.gaussian_filter(height, 60 / METRES) - height) / 60, -0.2, 0.45)
    return np.clip(light / SUN[2], 0, 1.5) * (1 - 0.45 * shadow) * (1 - hollow)


def paint(height: np.ndarray, types: np.ndarray) -> np.ndarray:
    """Clear colours for the levels to build on, violet for the mountains around them"""
    colour = np.zeros((PIXELS, PIXELS, 3), "f4")
    ground = np.zeros((PIXELS, PIXELS), "f4")
    for number, rgb in GROUND.items():
        share = ndimage.gaussian_filter(picture_grid(types == number), 5 / METRES)
        # Steps between tiles become a smooth line
        share = np.clip((share - 0.5) * 3 + 0.5, 0, 1)
        colour += share[..., None] * np.array(rgb, "f4")
        ground += share
    ground = np.clip(ground, 0, 1)
    peaks = np.clip((height - np.median(height)) / 260, -0.4, 0.8)[..., None]
    colour += (1 - ground)[..., None] * MOUNTAIN * (1 + 0.16 * peaks)

    # Rough rock on the slopes; the levels stay smooth
    gy, gx = np.gradient(ndimage.gaussian_filter(height, 20 / METRES), METRES)
    rough = (1 - ground) * np.clip(np.hypot(gx, gy) * 2.2, 0.12, 1)
    rough *= noise(PIXELS, 7, (40, 80, 160, 320))
    light = sunlight(height + 3.2 * rough)[..., None]
    dark = np.clip(1 - light, 0, 1) ** 1.15 * 0.88
    colour = colour * (1 - dark) + colour * SHADOW / 235 * dark
    glow = np.clip(light - 1, 0, 0.5) * 0.85
    colour += (np.array((255, 246, 238), "f4") - colour) * glow
    # A darker rim keeps the levels apart, a bright line inside it makes them crisp
    rim = np.exp(-(((ground - 0.2) / 0.2) ** 2)) * (ground > 0.01)
    colour *= 1 - 0.28 * rim[..., None]
    return np.clip(colour, 0, 255).astype("u1")


def thumbnail(colour: np.ndarray, height: np.ndarray) -> Image.Image:
    """The map as a block, seen from the front and above, without perspective"""
    size = len(height)
    down = 0.72
    up = np.sqrt(1 - down**2) * size / (TILES - 2 * CUT)
    h = (height - height.min()) * EXAGGERATE + 90
    top = h.max() * up
    screen = (top + np.arange(size)[:, None] * down - h * up).astype(int)
    out = np.zeros((int(top + size * down) + 4, size, 4), "u1")
    columns = np.arange(size)
    # The cut edge in front, then row by row to the back; only what sticks out is visible
    skyline = screen[-1].copy()
    for y in range(int(top + (size - 1) * down) + 1):
        x = columns[y >= skyline]
        out[y, x, :3] = MOUNTAIN * 0.55
        out[y, x, 3] = 255
    for row in range(size - 2, -1, -1):
        for y in range(1, int((skyline - screen[row]).max()) + 1):
            x = columns[skyline - y >= screen[row]]
            out[skyline[x] - y, x, :3] = colour[row, x]
            out[skyline[x] - y, x, 3] = 255
        skyline = np.minimum(skyline, screen[row])

    block = Image.fromarray(out)
    block.thumbnail((620, 352), Image.Resampling.LANCZOS)
    image = Image.new("RGBA", (640, 360))
    image.paste(block, ((640 - block.width) // 2, (360 - block.height) // 2))
    return image


def pack_heights(height: np.ndarray) -> bytes:
    at = np.linspace(0, PIXELS - 1, MESH)
    grid = ndimage.map_coordinates(height, np.meshgrid(at, at, indexing="ij"), order=1)
    steps = np.diff(np.rint(grid * 10).astype(int).ravel(), prepend=0).astype("<i2")
    return steps.view("u1").reshape(-1, 2).T.tobytes()


def for_pieces(height: np.ndarray, types: np.ndarray, cells: np.ndarray) -> bytes:
    painted = np.full(cells.shape, 255, "u1")
    for level, number in enumerate(LEVELS):
        painted[cells == number] = level
    percent = {n: round(100 * np.count_nonzero(types == n) / types.size) for n in LEVELS_BY_NAME}
    # The first of equal ones
    largest = LEVELS.index(max(LEVELS_BY_NAME, key=percent.__getitem__))
    flat = flat_ground(height)
    masks = np.packbits(flat > 0).tobytes() + np.packbits(flat >= FLAT_MARGIN).tobytes()
    return painted.tobytes() + bytes((largest,)) + masks


def convert(template: str) -> int:
    pack = Pack(GAME / "Packs" / "Maps" / f"{template}.fpk")
    height = np.frombuffer(pack.read("height.grid"), "<u2").reshape(TILES, TILES)
    types = np.frombuffer(pack.read("type.grid"), "u1").reshape(TILES, TILES)
    cells = types[::STEP, ::STEP]
    metres = picture_grid(height) / 100
    if height.min() == height.max():
        metres += picture_grid(sketch_mountains(cells))
    colour = paint(metres, types)

    data = pack_heights(metres) + for_pieces(height[::STEP, ::STEP], types, cells)
    (DATA / f"{template}.bin").write_bytes(gzip.compress(data, 9, mtime=0))
    picture = Image.fromarray(colour)
    size = (SAVED_PIXELS, SAVED_PIXELS)
    picture.resize(size, Image.Resampling.LANCZOS).save(
        DATA / f"{template}.webp", quality=84, method=4
    )
    thumbnail(colour[::2, ::2], metres[::2, ::2]).save(
        THUMBNAILS / f"{template}.webp", quality=84, method=6
    )
    return sum((DATA / f"{template}{kind}").stat().st_size for kind in (".bin", ".webp"))


def main():
    with open(WEBAPP / "public" / "mars_data.csv", encoding="utf8") as file:
        templates = sorted({row["MapTemplateID"] for row in csv.DictReader(file)})
    DATA.mkdir(exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        sizes = list(pool.map(convert, templates))
    print(f"{len(templates)} templates, {sum(sizes) / len(sizes) / 1024:.0f} KB each")


if __name__ == "__main__":
    main()
