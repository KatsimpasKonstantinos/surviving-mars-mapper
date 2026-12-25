"""
Reads the exports of the "Breakthrough Order Export" mod from the game logs and writes one
test fixture per DLC combination to webapp/tests/fixtures/breakthroughs/. The app's unit
tests then compare its prediction with the real game.

If a DLC combination was exported more than once, the newest export is used.

Usage:  python log2breakthroughorder.py [log file or folder]
        (default: the game's log folder, %AppData%/Surviving Mars Relaunched/logs)
"""

import json
import os
import sys
from pathlib import Path

PREFIX = "BTX|"
FORMAT_VERSION = "1"
OUTPUT = Path(__file__).resolve().parent.parent / "webapp" / "tests" / "fixtures" / "breakthroughs"


def parse_exports(text):
    """Yields every complete export in a log."""
    export = None
    for line in text.splitlines():
        start = line.find(PREFIX)
        if start == -1:
            continue
        kind, *fields = line[start + len(PREFIX):].strip().split("|")
        if kind == "START":
            if fields[0] != FORMAT_VERSION:
                sys.exit(f"Unknown export format {fields[0]}: use the script that belongs to the mod")
            export = {"meta": {}, "techs": [], "sites": []}
        elif export is None:
            continue
        elif kind == "META":
            if fields[0] == "condition_error":
                print(f"  Warning: the game could not evaluate the condition of {fields[1]}")
            else:
                export["meta"][fields[0]] = fields[1]
        elif kind == "TECH":
            index, tech_id, offered, maps = fields
            assert int(index) == len(export["techs"]) + 1, "TECH lines out of order"
            export["techs"].append({"id": tech_id, "offered": offered == "1", "maps": maps.split(",")})
        elif kind == "SITE":
            export["sites"].append(parse_site(fields, export["techs"]))
        elif kind == "END":
            if int(fields[0]) == len(export["sites"]):
                yield export
            else:
                print(f"  Skipping an incomplete export ({len(export['sites'])} of {fields[0]} sites)")
            export = None


def parse_site(fields, techs):
    def tech(index):
        return techs[int(index) - 1]["id"]

    coords, seed, hash_, metals, concrete, water, order, choices = fields
    return {
        "coords": coords,
        "seed": seed,
        "hash": hash_,
        "Metals": int(metals),
        "Concrete": int(concrete),
        "Water": int(water),
        "order": [tech(i) for i in order.split(",")],
        "choices": [
            {"offered": [tech(i) for i in offered.split(",")], "picked": tech(picked)}
            for offered, picked in (choice.split(">") for choice in choices.split(";"))
        ],
    }


def main():
    default = Path(os.environ.get("APPDATA", "")) / "Surviving Mars Relaunched" / "logs"
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else default
    logs = sorted(source.glob("*.log"), key=lambda p: p.stat().st_mtime) if source.is_dir() else [source]

    exports = {}
    for log in logs:
        for export in parse_exports(log.read_text(encoding="utf-8", errors="replace")):
            exports[export["meta"]["dlcs"]] = export  # later exports replace earlier ones

    if not exports:
        sys.exit(f"No breakthrough order export found in {source}")

    OUTPUT.mkdir(parents=True, exist_ok=True)
    for dlcs, export in sorted(exports.items()):
        fixture = {
            "dlcs": [d for d in dlcs.split(",") if d],
            "luaRevision": export["meta"].get("lua_revision"),
            "source": export["meta"].get("source"),
            "techs": export["techs"],
            "sites": export["sites"],
        }
        target = OUTPUT / f"{dlcs.replace(',', '+') or 'none'}.json"
        # One line per tech and site keeps the diffs readable
        head = ",\n".join(f'  "{k}": {json.dumps(fixture[k])}' for k in ("dlcs", "luaRevision", "source"))
        lists = ",\n".join(
            f'  "{k}": [\n' + ",\n".join("    " + json.dumps(row) for row in fixture[k]) + "\n  ]"
            for k in ("techs", "sites")
        )
        target.write_text("{\n" + head + ",\n" + lists + "\n}\n", encoding="utf-8", newline="\n")
        print(f"{target.name}: {len(fixture['techs'])} breakthroughs, {len(fixture['sites'])} sites")


if __name__ == "__main__":
    main()
