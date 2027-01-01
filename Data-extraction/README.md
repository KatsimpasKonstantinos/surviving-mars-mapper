# Data extraction

## Checking the breakthrough prediction against the game

The prediction in `webapp/src/helper/BreakthroughTiers.ts` re-creates game code that can change
with any patch. The mod **Breakthrough Order Export** writes the real order from the game to the
log, and the unit tests compare the app with it. Repeat this after every game update.

1. Link the mod into the game once (PowerShell, from the repository root):

   ```powershell
   New-Item -ItemType Junction -Path "$env:APPDATA\Surviving Mars Relaunched\Mods\Breakthrough Order Export" -Target "$PWD\Data-extraction\Breakthrough Order Export"
   ```

2. In Steam, choose the DLCs (game properties → DLC) and start the game. Four combinations matter:

   | Feeding the Future (`norman`) | Machine Utopia (`alan`) |
   | ----------------------------- | ----------------------- |
   | off                           | off                     |
   | on                            | off                     |
   | off                           | on                      |
   | on                            | on                      |

   The other DLC (`thomas`) has no breakthroughs, so it does not matter.

3. Enable only this mod: others can add breakthroughs. Start a new game **without game rules**, go
   to the landing site screen and click **EXPORT BREAKTHROUGH ORDER**. A message confirms it. You
   can quit then, no colony is needed.
4. After the last combination, turn the logs into test data and run the tests:

   ```powershell
   python Data-extraction/log2breakthroughorder.py
   ```

   ```powershell
   pnpm --dir webapp exec vp test
   ```

If the tests fail on the list of breakthroughs, update `webapp/src/helper/breakthroughPool.ts`. If
only the order or the choices differ, the game's shuffle changed: compare
`ModTools/Src/Lua/Buildings/Anomaly.lua` with `BreakthroughTiers.ts`.

## Colony maps

The app shows what the game puts on the map of every landing site, and exactly where. The game
calculates all of it from the seed of the site, and so does this project, step by step:

- **The landscape** is built in the browser: which mountains, craters and hills go where
  (`webapp/src/helper/piecePlacement.ts`), and what the ground looks like with them
  (`landscapeGround.ts`).
- **The spots of everything that lies on it** are random free ground, and the ground at large rocks
  is not free. A single blocked spot moves all that comes after it, so this needs every metre and
  every rock of the landscape. That is too much for the browser. `webapp/scripts/colonyMaps` does it
  once for all sites with the files of the installed game, and the app only loads the results
  (`webapp/public/colony_maps`, about 140 MB, 50 KB for one site). `site.ts` there shows the order of
  the steps, `webapp/src/data/spotFiles.ts` describes the files.
- **How deep and how much** follows from the seed and the spots, also in the browser
  (`webapp/src/helper/findDetails.ts`).

The rules come from `ModTools/Src/Lua/RandomMap/RandomMapGenerator.lua` and the presets in
`ModTools/Src/Data`. What happens inside the game's program is repeated in `ground.ts`, `rocks.ts`,
`openGround.ts` and `webapp/src/helper/styleNoise.ts`, with all of its roundings: one centimetre can
decide about a spot.

**Several maps for one site:** at about one in ten sites, the map depends on how the program was
started. When the game looks for a place for a mountain or a crater, it multiplies some weights in
the order of a Lua table and rounds in between, and that order is random at every start. Most of
these sites have two maps, a few have more than ten. The app lets you switch between them and says
how likely each one is. Everything else is always the same.

**Game rules:** the files have the maps for all combinations of what changes them.

- Rough Terrain builds another landscape (preset `RoughTerrain` instead of `MAIN` in
  `RandomMapPreset.lua`).
- Winter is Coming and No Disasters set the level of cold waves to the highest and to the lowest one.
  It decides about the cold areas, and these attract other finds.
- The sponsor Paradox Interactive gets two to four more breakthroughs. All that comes later has to
  make room for them.
- With Chaos Theory, the map stays the same, but which four breakthroughs disappear at the start is
  random (`CreateResearchRand` in `Colony.lua`). So the app shows all of them.

Everything else changes nothing. After an update, search the game's code for `IsGameRuleActive` and
the sponsors for `anomaly_bonus` to see whether that is still true.

### After a game update

1. Update the pieces and the base maps:

   ```powershell
   python Data-extraction/map_templates.py
   ```

   ```powershell
   python Data-extraction/terrain_pieces.py
   ```

2. Delete `webapp/public/colony_maps` and calculate all sites again. That takes about 5 hours with 16
   threads. It can be stopped at any time and goes on where it was.

   ```powershell
   npm --prefix webapp run colony-maps
   ```

3. Compare some sites with the game, see below. For a quick check, calculate only the files with
   these sites:

   ```powershell
   npm --prefix webapp run colony-maps -- 38N79W 9N75W
   ```

### Checking the maps against the game

The mod **Colony Map Export** writes what is on a map to the log, before anything is revealed or
moved. The unit tests compare the app with it.

1. Link the mod into the game once (PowerShell, from the repository root):

   ```powershell
   New-Item -ItemType Junction -Path "$env:APPDATA\Surviving Mars Relaunched\Mods\Colony Map Export" -Target "$PWD\Data-extraction\Colony Map Export"
   ```

2. Enable only this mod: others could change what is on a map. Then select a site on the landing
   site screen and click

   - **EXPORT THIS MAP** for this site, with the game rules and the sponsor of the new game, or
   - **EXPORT TEST SITES** for 79 sites all over Mars, two for each base map, without game rules, with
     Rough Terrain, and some of them with everything else that changes maps. That takes about 20
     minutes. Hold Esc to stop.

   Sites with several maps need no second start of the game: the mod builds all of them. While it is
   enabled, it also writes the map of every new game to the log; the script below checks that they
   are among the exported maps of the site.

3. Turn the logs into test data and run the tests:

   ```powershell
   python Data-extraction/log2colonymaps.py
   ```

   ```powershell
   pnpm --dir webapp exec vp test colonyMaps
   ```

   After an update, first delete `webapp/tests/fixtures/exported_maps` and move the old logs away.

If the tests fail, first compare the landscape (`webapp/tests/landscapes.test.ts`): if that is
right, look for changes in `RandomMapGenerator.lua` from `OnGenerateLogic` on.

Last check with version 1.2.1.413407, all the same:

- 25 December 2026, without game rules: 275 maps of 179 sites. They are the 79 test sites, 40 around
  38N79W and 9N75W, and 60 that were drawn at random.
- 31 December 2026, with game rules: 197 maps. Rough Terrain at all 79 test sites, and 66 times the
  other rules and mixes of them.

## Other scripts

- `Script.lua` + `log2sqlite.py` + `sqlite2csv.py`: the scan of all landing sites (`mars_data`).
  Run `npm run data` in `webapp` when the CSV changes.
- `ExportBreakthroughs.lua` + `log2breakthroughs.py`: breakthrough descriptions.
- `map_templates.py`: heights, pictures and what the map generator needs to know about each map
  template (`webapp/public/map_templates` and `webapp/src/assets/Maps`).
- `terrain_pieces.py`: the mountains, craters, dunes and so on that the game builds its landscapes
  from (`webapp/public/terrain_pieces`).
- `map_signs.py`: the game's own signs for the colony map (`webapp/src/assets/MapSigns`).

Run the last three again if an update changes the maps.
