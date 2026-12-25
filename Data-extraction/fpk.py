"""Reads files from the .fpk packs of Surviving Mars: Relaunched. Needs Python 3.14 (zstd)."""

import struct
from compression import zstd
from pathlib import Path


class Pack:
    """A pack with its list of files; for reading many of them"""

    def __init__(self, path: Path):
        self.path = path
        # Name -> offset and size
        self.files: dict[str, tuple[int, int]] = {}
        with open(path, "rb") as file:
            header = struct.unpack("<8I", file.read(32))
            file.seek(header[3])
            files = file.read(header[5])
        at = 0
        while at + 12 <= len(files):
            offset, _, _, length, size = struct.unpack_from("<IHBBI", files, at)
            self.files[files[at + 12 : at + 12 + length].decode()] = (offset, size)
            at += 12 + length + 4

    def read(self, name: str) -> bytes:
        if name not in self.files:
            raise KeyError(f"{self.path.name}: no {name}")
        offset, size = self.files[name]
        with open(self.path, "rb") as file:
            file.seek(offset)
            return unzip(file.read(size))


def read_pack(path: Path, name: str) -> bytes:
    return Pack(path).read(name)


def unzip(data: bytes) -> bytes:
    """Zstandard in blocks; blocks that do not shrink are stored as they are"""
    if data[:4] != b"ZSTD":
        return data
    total, block = struct.unpack_from("<II", data, 4)
    count = (total + block - 1) // block
    offsets = [*struct.unpack_from(f"<{count}I", data, 12), len(data)]
    out = []
    for i in range(count):
        want = min(block, total - i * block)
        part = data[offsets[i] : offsets[i + 1]]
        if len(part) != want and part[:4] == b"\x28\xb5\x2f\xfd":
            part = zstd.ZstdDecompressor().decompress(part)
        out.append(part[:want])
    return b"".join(out)
