"""
Writes the pieces that the game builds its landscapes from (mountains, craters, dunes...) for the
web app, from the game's own files:
    webapp/public/terrain_pieces/pieces.json    what the map generator knows about each piece
    webapp/public/terrain_pieces/<style>.bin    the shapes of all pieces of one rock style

The app repeats the part of the generator that decides which piece goes where (see
webapp/src/helper/piecePlacement.ts) and puts these shapes onto the base map.

Run it again after a game update that changes the pieces:
    python terrain_pieces.py ["C:/.../steamapps/common/Project Spark"]
Needs Python 3.14 (zstd) and numpy. Takes about half a minute.

pieces.json: one list per piece in the order of their names (it matters to the generator), with
the values in FIELDS.

A .bin file is gzipped and holds the pieces of its style in the same order. Each is a grid of
points, STEP metres apart (BIG_STEP for mountains), row by row:
    1. how much the piece raises the ground, in steps of UNIT cm, already fading out at its edge
    2. only for playable pieces: how much they replace the ground below them, 0 to 63
Each value is the difference to left + above - above left, as a zigzag number. For all pieces
together: first the low bytes of 1, then the high bytes of 1, then 2.
"""

import gzip
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np

from fpk import Pack

OUTPUT = Path(__file__).resolve().parent.parent / "webapp" / "public" / "terrain_pieces"
GAME = Path(
    sys.argv[1]
    if len(sys.argv) > 1
    else "C:/Program Files (x86)/Steam/steamapps/common/Project Spark"
)
PACK = Pack(GAME / "Packs" / "Prefabs.fpk")

STYLES = ["Any", "Dark", "Light", "Red", "Slate"]
KINDS = ["Mountain", "Playable", "Plain", "PlainDecor", "Fill", "Base", "Unfilled"]
# Pieces of the same group attract each other
GROUPS = ["canyon", "cliff", "cliffs", "crack", "crater", "dunes", "ground", "pillars", "rocks"]
FIELDS = [
    "style",  # index in STYLES
    "kind",  # index in KINDS
    "weight",
    "min_radius",  # metres
    "max_radius",
    "play_area",  # square metres
    "objects",
    "highest",  # centimetres
    "groups",  # one bit for each in GROUPS
    "width",  # metres
    "height",
    "angle",  # how it is turned from the start, in minutes
]

STEP, BIG_STEP = 4, 8
UNIT = 20


def key(name: str) -> bytes:
    """A text as the game serializes it"""
    return bytes([0x3C + len(name)]) + name.encode()


def number(data: bytes, at: int) -> int:
    code = data[at]
    if 0x0A <= code <= 0x0D:
        size = code - 9
        return int.from_bytes(data[at + 1 : at + 1 + size], "little") - (1 << (8 * size - 1))
    if 0x0F <= code <= 0x11:
        return code - 0x0F
    raise ValueError(f"unknown number format {code:#x}")


class Marker:
    """The properties of a piece, from the marker in its list of objects"""

    def __init__(self, data: bytes):
        start = data.index(key("PrefabMarker"))
        end = data.find(b"\x1f \x1e", start + 40)
        self.data = data[start : end if end > 0 else None]

    def find(self, name: str) -> int | None:
        at = self.data.find(key(name))
        return None if at < 0 else at + len(name) + 1

    def number(self, name: str, default: int = 0) -> int:
        at = self.find(name)
        return default if at is None else number(self.data, at)

    def text(self, name: str) -> str:
        at = self.find(name)
        if at is None:
            return ""
        return self.data[at + 1 : at + 1 + self.data[at] - 0x3C].decode()

    def highest(self) -> int:
        """The third number of the point HeightMax"""
        at = self.find("HeightMax")
        return 0 if at is None else struct.unpack_from("<3H", self.data, at + 1)[2] - 0x8000

    def angle(self) -> int:
        """Direction of the vector PrefabOrient, with the whole numbers of the game"""
        at = self.find("PrefabOrient")
        if at is None:
            return 0
        # Three numbers with 2 or 4 bytes
        code, half = {0x29: ("<3H", 1 << 15), 0x2B: ("<3I", 1 << 31)}[self.data[at]]
        x, y, _ = (value - half for value in struct.unpack_from(code, self.data, at + 1))
        short, long = sorted((abs(x), abs(y)))
        # The game has a table with 128 steps for the first 45 degrees
        step, rest = divmod((4096 * short + long // 2) // long, 32)
        low, high = (round(math.degrees(math.atan(i / 128)) * 60) for i in (step, step + 1))
        angle = low + ((high - low) * rest + 15) // 32
        if abs(y) > abs(x):
            angle = 90 * 60 - angle
        if x < 0:
            angle = 180 * 60 - angle
        return (angle if y >= 0 else -angle) % (360 * 60)

    def groups(self) -> list[str]:
        at = self.find("GroupTags")
        if at is None:
            return []
        table = self.data[at : self.data.index(b"\x1f", at)]
        # Every member of the set is followed by "true"
        return [name for name in ALL_GROUPS if key(name) + b"\x02" in table]


ALL_GROUPS = [*GROUPS, "arches", "vein"]


def grid(name: str, kind: str) -> np.ndarray:
    data = PACK.read(f"{name}.{kind}.grid")
    width, height = struct.unpack_from("<II", data, 12)
    dtype = {b"CGUA": "<u2", b"CGU8": "u1"}[data[8:12]]
    return np.frombuffer(data, dtype, width * height, 24).reshape(height, width)


def reduce(values: np.ndarray, step: int) -> np.ndarray:
    """Averages of step x step points; 0 beyond the edge"""
    rows, columns = (-(-size // step) for size in values.shape)
    full = np.zeros((rows * step, columns * step))
    full[: values.shape[0], : values.shape[1]] = values
    return full.reshape(rows, step, columns, step).mean((1, 3))


def differences(values: np.ndarray) -> np.ndarray:
    values = np.rint(values).astype(np.int64)
    padded = np.pad(values, ((1, 0), (1, 0)))
    left, above, corner = padded[1:, :-1], padded[:-1, 1:], padded[:-1, :-1]
    d = values - (left + above - corner)
    return np.where(d >= 0, 2 * d, -2 * d - 1).ravel()


def main():
    names = [name[:-4] for name in PACK.files if name.endswith(".bin")]
    pieces, shapes = [], {style: ([], []) for style in STYLES}
    smallest_play_area = None
    for name in sorted(names, key=str.encode):
        marker = Marker(PACK.read(f"{name}.bin"))
        play_area = marker.number("PlayArea")
        if play_area:
            smallest_play_area = min(play_area, smallest_play_area or play_area)
        style, kind = marker.text("PrefabType") or "Any", marker.text("PoiType")
        if style not in STYLES or kind not in KINDS:
            continue
        groups = marker.groups()
        if unknown := set(groups) - set(GROUPS):
            raise ValueError(f"{name}: unknown groups {unknown}")
        mask, height = grid(name, "m"), grid(name, "h").astype(float)
        pieces.append(
            [
                STYLES.index(style),
                KINDS.index(kind),
                marker.number("PrefabWeight", 100),
                marker.number("RadiusMin"),
                marker.number("RadiusMax"),
                play_area,
                marker.number("ObjCount"),
                marker.highest(),
                sum(1 << GROUPS.index(group) for group in groups),
                mask.shape[1],
                mask.shape[0],
                marker.angle(),
            ]
        )
        step = BIG_STEP if kind == "Mountain" else STEP
        # The game blends pieces along half a cosine wave
        share = (1 - np.cos(np.pi * mask / 255)) / 2
        raised = (height + marker.number("HeightOffset")) * share
        shapes[style][0].append(differences(reduce(raised, step) / UNIT))
        if kind == "Playable":
            shapes[style][1].append(differences(reduce(share, step) * 63))

    OUTPUT.mkdir(exist_ok=True)
    info = {
        "smallestPlayArea": smallest_play_area,
        "step": STEP,
        "bigStep": BIG_STEP,
        "unit": UNIT,
        "groups": GROUPS,
        "pieces": pieces,
    }
    (OUTPUT / "pieces.json").write_text(json.dumps(info, separators=(",", ":")))
    for style, (raised, shares) in shapes.items():
        values = np.concatenate(raised).astype("<u2")
        low, high = values.view("u1").reshape(-1, 2).T
        data = low.tobytes() + high.tobytes() + b"".join(s.astype("u1").tobytes() for s in shares)
        file = OUTPUT / f"{style.lower()}.bin"
        file.write_bytes(gzip.compress(data, 9, mtime=0))
        print(f"{style}: {len(raised)} pieces, {file.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
