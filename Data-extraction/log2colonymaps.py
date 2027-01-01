"""
Reads the exports of the "Colony Map Export" mod from the game logs and adds them to the test
data of the app, to compare them with the maps that the app shows. Sites that are already there
are replaced, all others stay.

At some sites, the game picks one of several maps each time the program starts; the mod exports
all of them, and so does this script. The maps of new games, which the mod also writes to the
log, are only used to check that they are among those.

Usage:  python log2colonymaps.py [log files or folders]
        (default: the game's log folder, %AppData%/Surviving Mars Relaunched/logs)

Then:   pnpm --dir webapp exec vp test colonyMaps

Writes to webapp/tests/fixtures/exported_maps, with a folder for each combination of game rules.
The format is described in webapp/tests/exportedMaps.ts, which reads them. Most sites in these
files are empty, with length 0.
"""

import csv
import os
import struct
import sys
from pathlib import Path

WEBAPP = Path(__file__).resolve().parent.parent / "webapp"
OUTPUT = WEBAPP / "tests" / "fixtures" / "exported_maps"

PREFIX = "MAPX|"
FORMAT_VERSION = "2"
DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
COLUMNS = 361
BLOCK = 19  # Sites per file; 19 * 19 = 361

DEPOSITS = ["M1", "M2", "P1", "P2", "W1", "W2", "C"]
ANOMALIES = ["B1", "B2", "T1", "T2", "F1", "F2", "E1", "E2"]
EFFECTS = ["V", "R"]
ROCKS = ["m", "p"]
COLD = "K"
KINDS = [*DEPOSITS, *ANOMALIES, *EFFECTS, *ROCKS, COLD]
NEXT_MAP = 255

SITE_FIELDS = (
    "coords template seed game assets source sponsor commander rules mods number chance"
    " parts length checksum"
).split()

# Rocks this close to each other form one group, in metres
ROCK_DISTANCE = 160

# These change the terrain, the cold areas (which attract other finds), or how much there is. The
# names are the ones in the links to colony maps (webapp/src/helper/mapRules.ts), in their order.
MAP_RULES = {
    "RoughTerrain": "rough-terrain",
    "WinterIsComing": "winter-is-coming",
    "NoDisasters": "no-disasters",
}
MAP_SPONSORS = {"paradox": "paradox-interactive"}
NO_RULES = "no-rules"


def number(text: str) -> int:
    value = 0
    for char in text:
        value = value * 64 + DIGITS.index(char)
    return value


def checksum(text: str) -> int:
    total = 0
    for char in text:
        total = (total * 31 + ord(char)) % 1000003
    return total


def parse_groups(text: str) -> dict[str, list[tuple]]:
    """
    Kind -> items; the first two values of each item are x and y in steps of 1.5 m. Rocks are
    sorted, because the game lists them in another order every time.
    """
    groups = {}
    for group in filter(None, text.split(";")):
        kind, _, items = group.partition("=")
        if kind in ("E1", "E2"):
            parts = [item.split(":") for item in items.split(",") if item]
            groups[kind] = [(number(at[:2]), number(at[2:]), name) for at, name in parts]
            continue
        extra = (3, 1) if kind in DEPOSITS else (2,) if kind == COLD else ()
        size = 4 + sum(extra)
        if len(items) % size:
            raise ValueError(f"group {kind} has a wrong length")
        groups[kind] = []
        for i in range(0, len(items), size):
            values, at = [], i
            for length in (2, 2, *extra):
                values.append(number(items[at : at + length]))
                at += length
            groups[kind].append(tuple(values))
        if kind in ROCKS:
            groups[kind].sort()
    return groups


class Log:
    """The exports in a log"""

    def __init__(self, log: str):
        # For every site that was exported: the fields of its first map, all its maps as
        # (chance in 1/10000, groups), and how many maps were left out
        self.sites: list[tuple[dict, list[tuple[int, dict]], int]] = []
        # Fields and groups of the maps of new games
        self.games: list[tuple[dict, dict]] = []
        self.damaged = 0
        self.old = 0
        self.read(log)

    def read(self, log: str):
        fields, text, first, maps = None, "", None, []
        for line in log.splitlines():
            start = line.find(PREFIX)
            if start == -1:
                continue
            kind, *values = line[start + len(PREFIX) :].strip("\r\n").split("|")
            if kind == "SITE":
                fields, text = None, ""
                if values[0] != FORMAT_VERSION:
                    self.old += 1
                elif len(values) == len(SITE_FIELDS) + 1:
                    fields = dict(zip(SITE_FIELDS, values[1:]))
            elif kind == "DATA" and fields and values[0] == fields["coords"]:
                text += values[2]
            elif kind == "DONE":
                if first and values[0] == first["coords"] and int(values[1]) == len(maps):
                    self.sites.append((first, maps, int(values[2])))
                first, maps = None, []
            if not fields or len(text) != int(fields["length"]):
                continue
            if checksum(text) != int(fields["checksum"]):
                self.damaged += 1
            elif fields["source"] == "game":
                self.games.append((fields, parse_groups(text)))
            else:
                if fields["number"] == "1":
                    first, maps = fields, []
                if first and first["coords"] == fields["coords"]:
                    maps.append((int(fields["chance"]), parse_groups(text)))
            fields = None


def site_number(coords: str) -> int:
    split = max(coords.find("N"), coords.find("S"))
    lat = int(coords[:split]) * (-1 if coords[split] == "N" else 1)
    long = int(coords[split + 1 : -1]) * (-1 if coords[-1] == "W" else 1)
    return (lat + 70) * COLUMNS + long + 180


def rock_groups(rocks: list[tuple]) -> list[tuple]:
    """Middle and size of every group of rocks, largest first"""
    limit = (ROCK_DISTANCE / 1.5) ** 2
    left, groups = list(rocks), []
    while left:
        group = [left.pop()]
        for x, y in group:  # grows while it is being read
            near = [r for r in left if (r[0] - x) ** 2 + (r[1] - y) ** 2 <= limit]
            group += near
            left = [r for r in left if r not in near]
        middle = (round(sum(values) / len(group)) for values in zip(*group))
        groups.append((*middle, len(group)))
    return sorted(groups, key=lambda group: (-group[2], group))


def pack_map(groups: dict[str, list[tuple]]) -> bytes:
    out = bytearray()
    for code, kind in enumerate(KINDS):
        items = groups.get(kind, [])
        if kind in ROCKS:
            items = rock_groups(items)
        if not items:
            continue
        items = items[:255]
        out += bytes((code, len(items)))
        for x, y, *extra in items:
            out += (x * 4096 + y).to_bytes(3, "little")
            if kind in DEPOSITS:
                out += (extra[0] * 8 + extra[1]).to_bytes(3, "little")
            elif kind in ROCKS:
                out.append(min(extra[0], 255))
            elif kind == COLD:
                out += extra[0].to_bytes(2, "little")
    return bytes(out)


def merge_equal(maps: list[tuple[int, dict]]) -> list[tuple[int, dict]]:
    """Likeliest first; what looks the same counts as one map"""
    merged: list[list] = []
    for chance, groups in maps:
        same = next((other for other in merged if other[1] == groups), None)
        if same:
            same[0] += chance
        else:
            merged.append([chance, groups])
    return sorted(((c, g) for c, g in merged), key=lambda one: (-one[0], sorted(one[1].items())))


def pack_site(maps: list[tuple[int, dict]]) -> bytes:
    if len(maps) == 1:
        return pack_map(maps[0][1])
    percent = [max(1, round(chance / 100)) for chance, _ in maps]
    return b"".join(
        bytes((NEXT_MAP, share)) + pack_map(groups) for share, (_, groups) in zip(percent, maps)
    )


def pack_block(sites: list[bytes]) -> bytes:
    """The lengths of all 19 sites (two bytes each, 0 = not exported), then the sites"""
    return struct.pack(f"<{BLOCK}H", *map(len, sites)) + b"".join(sites)


def unpack_block(data: bytes) -> list[bytes]:
    sites, at = [], 2 * BLOCK
    for length in struct.unpack_from(f"<{BLOCK}H", data):
        sites.append(data[at : at + length])
        at += length
    return sites


def reason_to_skip(fields: dict[str, str], known: dict[str, dict]) -> str | None:
    site = known.get(fields["coords"])
    if not site:
        return "unknown site"
    if fields["template"] != site["MapTemplateID"] or fields["seed"] != site["Seed"]:
        return "not the usual map of this site"
    return None


def case_of(fields: dict[str, str]) -> tuple[str, str]:
    """The folder for the game rules, and the site"""
    active = fields["rules"].split(",")
    names = [name for rule, name in MAP_RULES.items() if rule in active]
    if fields["sponsor"] in MAP_SPONSORS:
        names.append(MAP_SPONSORS[fields["sponsor"]])
    return ",".join(names) or NO_RULES, fields["coords"]


def main():
    default = Path(os.environ.get("APPDATA", "")) / "Surviving Mars Relaunched" / "logs"
    logs = []
    for source in map(Path, sys.argv[1:] or [default]):
        logs += source.glob("*.log") if source.is_dir() else [source]
    logs.sort(key=lambda path: path.stat().st_mtime)

    with open(WEBAPP / "public" / "mars_data.csv", encoding="utf8") as file:
        known = {row["Coords"]: row for row in csv.DictReader(file)}

    exports: dict[tuple[str, str], tuple[list, int]] = {}
    games: list[tuple[dict, dict]] = []
    again, changed, skipped, versions, mods = 0, [], {}, set(), set()
    damaged = old = 0
    for path in logs:
        log = Log(path.read_text(encoding="utf-8", errors="replace"))
        damaged, old = damaged + log.damaged, old + log.old
        games += [game for game in log.games if not reason_to_skip(game[0], known)]
        for fields, maps, left_out in log.sites:
            if reason := reason_to_skip(fields, known):
                skipped[fields["coords"]] = reason
                continue
            case = case_of(fields)
            result = (merge_equal(maps), left_out)
            if case in exports:
                if exports[case] == result:
                    again += 1
                else:
                    changed.append(case)
            exports[case] = result
            versions.add(fields["game"])
            mods.update(filter(None, fields["mods"].split(",")))

    blocks: dict[tuple[str, int, int], dict[int, bytes]] = {}
    unknown: set[str] = set()
    for (rules, coords), (maps, left_out) in exports.items():
        if left_out:
            continue
        site = site_number(coords)
        unknown.update(kind for _, groups in maps for kind in groups if kind not in KINDS)
        row, column = divmod(site, COLUMNS)
        blocks.setdefault((rules, row, column // BLOCK), {})[column % BLOCK] = pack_site(maps)

    for (rules, row, block), sites in blocks.items():
        file = OUTPUT / rules / f"{row}-{block}.bin"
        file.parent.mkdir(parents=True, exist_ok=True)
        packed = unpack_block(file.read_bytes()) if file.exists() else [b""] * BLOCK
        for place, data in sites.items():
            packed[place] = data
        file.write_bytes(pack_block(packed))

    def names(cases: list[tuple[str, str]]) -> str:
        return ", ".join(c if r == NO_RULES else f"{c} ({r})" for r, c in cases[:20])

    several = [case for case, (maps, _) in exports.items() if len(maps) > 1]
    print(f"{len(exports)} sites in {len(logs)} logs")
    for rules in sorted({rules for rules, _ in exports}):
        print(f"  {sum(rules == other for other, _ in exports)} with {rules}")
    print(f"  {len(several)} have several maps: {names(several)}")
    if cut := [case for case, (_, left_out) in exports.items() if left_out]:
        print(f"  Not used, because the mod did not build all of their maps: {names(cut)}")
    if again or changed:
        print(f"  Exported again: {again} with the same result, {len(changed)} with another one")
        if changed:
            print(f"    Changed: {names(changed)}")

    checked = [(case_of(f), groups) for f, groups in games if case_of(f) in exports]
    wrong = [c for c, groups in checked if all(groups != other for _, other in exports[c][0])]
    if games:
        print(f"  {len(checked) - len(wrong)} of {len(checked)} new games had one of these maps")
        if left := {case_of(f) for f, _ in games} - set(exports):
            print(f"    Export these sites to compare them, too: {names(sorted(left))}")
    for case in wrong:
        print(f"  WRONG: a new game at {names([case])} had a map that is not among the exported ones")

    for coords, reason in list(skipped.items())[:20]:
        print(f"  Skipped {coords}: {reason}")
    if damaged:
        print(f"  {damaged} maps were damaged in the logs")
    if old:
        print(f"  {old} maps are from an old version of the mod and not used")
    if len(versions) > 1:
        print(f"  Warning: from different game versions: {', '.join(sorted(versions))}")
    if mods:
        print(f"  Other mods were active: {', '.join(sorted(mods))}")
    if unknown:
        print(f"  Not used: {', '.join(sorted(unknown))}")
    print("Compare them with the app: pnpm --dir webapp exec vp test colonyMaps")


if __name__ == "__main__":
    main()
