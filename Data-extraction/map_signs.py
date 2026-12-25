"""
Writes the signs that the game puts on its map as small pictures for the colony map:
    webapp/src/assets/MapSigns/<name>.webp

Run it again if a game update changes them:
    python map_signs.py ["C:/.../steamapps/common/Project Spark"]
Needs Python 3.14 (zstd) and Pillow.
"""

import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image

from fpk import read_pack

SIGNS = Path(__file__).resolve().parent.parent / "webapp" / "src" / "assets" / "MapSigns"
GAME = Path(
    sys.argv[1]
    if len(sys.argv) > 1
    else "C:/Program Files (x86)/Steam/steamapps/common/Project Spark"
)
PACKS = GAME / "Packs"
SIZE = 96

# Objects that stand on the game's map. Their pictures lie on the side.
OBJECTS = {
    "Breakthrough": "Anomaly_02",
    "TechUnlock": "Anomaly_04",
    "FreeTech": "Anomaly_05",
    "Event": "Anomaly_01",
    "Metals": "SignMetalsDeposit",
    "PreciousMetals": "SignPreciousMetalsDeposit",
    "Water": "SignWaterDeposit",
    "Concrete": "SignConcreteDeposit",
    "Vista": "SignBeautyDeposit",
    "ResearchSite": "SignResearchDeposit",
}
# Rocks have no sign, so these are the symbols from the user interface
SYMBOLS = {
    "SurfaceMetals": "deposit_metal",
    "SurfacePolymers": "deposit_polymers",
    "ColdArea": "cold",
}
DX10_BC3 = 77
DX10_BC3_SRGB = 78


def open_texture(data: bytes) -> Image.Image:
    """Pillow cannot read the sRGB variant of this format, which only differs in its number"""
    if data[84:88] == b"DX10" and struct.unpack_from("<I", data, 128)[0] == DX10_BC3_SRGB:
        data = data[:128] + struct.pack("<I", DX10_BC3) + data[132:]
    return Image.open(io.BytesIO(data)).convert("RGBA")


def find_texture(name: str) -> bytes:
    for pack in sorted(PACKS.glob("Textures*.fpk")):
        for path in (name, name.split("/")[-1]):
            try:
                return read_pack(pack, path)
            except KeyError:
                pass
    raise KeyError(name)


def save(name: str, image: Image.Image):
    image = image.crop(image.getchannel("A").point(lambda a: 255 * (a > 12)).getbbox())
    image.thumbnail((SIZE, SIZE), Image.Resampling.LANCZOS)
    square = Image.new("RGBA", (SIZE, SIZE))
    square.paste(image, ((SIZE - image.width) // 2, (SIZE - image.height) // 2))
    square.save(SIGNS / f"{name}.webp", quality=90, method=6)


def main():
    SIGNS.mkdir(exist_ok=True)
    for name, entity in OBJECTS.items():
        material = json.loads(read_pack(PACKS / "Materials.fpk", f"{entity}_mesh.sub_0.mtljson"))
        texture = open_texture(find_texture(material["$value"][0]["BaseColor"]))
        save(name, texture.transpose(Image.Transpose.ROTATE_270))
    for name, icon in SYMBOLS.items():
        symbol = open_texture(read_pack(PACKS / "UI.fpk", f"{icon}.dds"))
        if symbol.width == 2 * symbol.height + 32:  # Normal and highlighted, side by side
            symbol = symbol.crop((0, 0, symbol.width // 2, symbol.height))
        save(name, symbol)
    print(f"{len(OBJECTS) + len(SYMBOLS)} signs")


if __name__ == "__main__":
    main()
