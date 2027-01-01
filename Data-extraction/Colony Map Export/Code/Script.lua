-- Writes where everything is on a finished surface map to the game log, for the exact colony
-- maps of the web app (see ../../README.md).
--
-- Two buttons on the landing site screen export without starting a colony: the selected site with
-- the chosen game rules and sponsor, or test sites all over Mars with all of those that change
-- maps. Some sites have several possible maps; the buttons export all of them. Every new game is
-- exported as well, to compare its map with those.
--
-- Three kinds of lines, with "|"-separated fields:
--   MAPX|SITE|<format>|<coords>|<map template>|<seed>|<game version>|<assets version>|<source>|
--        <sponsor>|<commander>|<game rules>|<other mods>|<number of the map>|<its chance>|
--        <parts>|<length>|<checksum>
--   MAPX|DATA|<coords>|<part>|<text>
--   MAPX|DONE|<coords>|<number of maps>|<maps that were left out>
-- The source is "mod" for the buttons. For new games it is "game", and the number and the chance
-- are 0. Chances are in 1/10000. The parts together are a list of "<kind>=<items>;" with items of
-- a fixed length:
--   M1 M2 P1 P2 W1 W2  metals, rare metals, water, 1 = shallow, 2 = deep: position, amount, grade
--   C                  concrete: position, amount, grade
--   m p                rocks with metals or polymers: position
--   B1 B2 T1 T2 F1 F2  breakthrough, tech unlock, research anomalies: position
--   E1 E2              event anomalies: position, then ":<name>,"
--   V R                vistas, research sites: position
--   K                  cold areas: position, radius
--   ?<name>            anything else: position
-- Positions have 4 characters, amounts 3, grades 1 and radii 2; see Encode and Position.
-- Items of a kind are in the order in which the game placed them, except for the rocks: theirs
-- is different every time, so they are sorted.

local FORMAT_VERSION = 2
local LINE_LENGTH = 900

-- Two sites for each base map. Together they also have all amounts of resources and cold areas,
-- some of the highest places, and many sites with several maps. The last one has the most: 16.
local TEST_SITES = [[
18S66W 18N137W 17N132W 39N114W 7S118W 17N133W 31S104W 69S117W 68N8W 19N136W 8N42W 14N46W 24N148E
12S34W 46S22E 20S156W 16N44W 49N106E 58S180E 68S83E 54N130E 67N72E 44N149E 43N180E 34S23E 69S86W
50S180E 33N119E 25N147E 11S121W 68N82E 68S63W 25N44E 54S26E 65S118E 68N150E 23S166W 40S180E
40N122E 12S43W 14S121W 41S93W 16N136W 8S119W 9S118W 20N135W 63S64E 68S87W 16N137W 20N75W 26S32W
18N132W 11N38W 11N106W 5S155W 21N75W 69N153E 38S129E 24N147E 53N72E 64N152W 52N72E 69N152E
68S32E 48S23E 21S180E 55S180E 28S180E 46N67E 53N133E 26N12W 21N133W 62N164W 48N62E 57S5E 70S87E
43N109E 68S177E 20S80E
]]

-- What changes maps, for every so many of the test sites. The levels of cold waves only decide about
-- the cold areas, and Paradox only gets more breakthroughs, so a few sites are enough for these.
local TEST_CASES = {
    { every = 1, rules = {} },
    { every = 1, rules = { RoughTerrain = true } },
    { every = 6, rules = { WinterIsComing = true } },
    { every = 6, rules = { NoDisasters = true } },
    { every = 6, rules = {}, sponsor = "paradox" },
    { every = 9, rules = { RoughTerrain = true, WinterIsComing = true } },
    { every = 9, rules = { RoughTerrain = true, NoDisasters = true }, sponsor = "paradox" },
    { every = 9, rules = { WinterIsComing = true }, sponsor = "paradox" },
}

-- Gives up after this many errors in a row
local MAX_FAILURES = 3
-- At most this many maps for one site
local MAX_MAPS = 20

local DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

local function Out(...)
    local fields = { ... }
    for i = 1, select("#", ...) do
        fields[i] = tostring(fields[i])
    end
    print("MAPX|" .. table.concat(fields, "|"))
end

local function Coords(lat, long)
    return string.format("%d%s%d%s",
        math.abs(lat), lat >= 0 and "S" or "N",
        math.abs(long), long >= 0 and "E" or "W")
end

----- Describing a map

-- A number as text, 6 bits per character; too large ones become the largest possible
local function Encode(number, length)
    number = Max(0, Min(number, (1 << (6 * length)) - 1))
    local text = ""
    for _ = 1, length do
        local digit = number % 64 + 1
        text = string.sub(DIGITS, digit, digit) .. text
        number = number // 64
    end
    return text
end

-- x and y in steps of 1.5 m, two characters each
local function Position(obj)
    local x, y = obj:GetPos():xy()
    return Encode(x // 150, 2) .. Encode(y // 150, 2)
end

local function Deposit(marker)
    return Position(marker)
        .. Encode(marker.max_amount // const.ResourceScale, 3)
        .. Encode(table.find(DepositGradesTable, marker.grade) or 0, 1)
end

-- Names may not contain the characters that separate things
local function Name(text)
    return (string.gsub(tostring(text), "[|;:,=%c]", " "))
end

local UNDERGROUND = { Metals = "M", PreciousMetals = "P", Water = "W" }
local ROCKS = { Metals = "m", Polymers = "p" }
local ANOMALIES = { breakthrough = "B", unlock = "T", complete = "F" }
local EFFECTS = { BeautyEffectDeposit = "V", ResearchEffectDeposit = "R" }

-- The kind of an object and its item
local function Describe(obj)
    if IsKindOf(obj, "ColdArea") then
        return "K", Position(obj) .. Encode(obj.Range // guim, 2)
    end
    local depth = obj.depth_layer > 1 and 2 or 1
    if IsKindOf(obj, "SubsurfaceDepositMarker") and UNDERGROUND[obj.resource] then
        return UNDERGROUND[obj.resource] .. depth, Deposit(obj)
    elseif IsKindOf(obj, "TerrainDepositMarker") and obj.resource == "Concrete" then
        return "C", Deposit(obj)
    elseif IsKindOf(obj, "SurfaceDepositMarker") and ROCKS[obj.resource] then
        return ROCKS[obj.resource], Position(obj)
    elseif IsKindOf(obj, "EffectDepositMarker") and EFFECTS[obj.deposit_type] then
        return EFFECTS[obj.deposit_type], Position(obj)
    elseif IsKindOf(obj, "SubsurfaceAnomalyMarker") then
        if ANOMALIES[obj.tech_action] then
            return ANOMALIES[obj.tech_action] .. depth, Position(obj)
        elseif not obj.tech_action then
            return "E" .. depth, Position(obj) .. ":" .. Name(obj.sequence) .. ","
        end
    end
    local what = obj.tech_action or obj.deposit_type or obj.resource or ""
    return "?" .. Name(obj.class .. (what == "" and "" or " " .. tostring(what))), Position(obj)
end

local function DescribeMap(map)
    local objects = {}
    for _, class in ipairs({ "DepositMarker", "ColdArea" }) do
        for _, obj in ipairs(map:MapGet("map", class) or {}) do
            objects[#objects + 1] = obj
        end
    end
    -- Handles are given out in the order of placement; not everything has one
    table.sort(objects, function(a, b)
        local handle_a, handle_b = a.handle or 0, b.handle or 0
        if handle_a ~= handle_b then return handle_a < handle_b end
        local ax, ay = a:GetPos():xy()
        local bx, by = b:GetPos():xy()
        if ax ~= bx then return ax < bx end
        return ay < by
    end)

    local kinds, items = {}, {}
    for _, obj in ipairs(objects) do
        local kind, item = Describe(obj)
        if not items[kind] then
            items[kind] = {}
            kinds[#kinds + 1] = kind
        end
        table.insert(items[kind], item)
    end
    table.sort(kinds)

    local text = {}
    for i, kind in ipairs(kinds) do
        if kind == ROCKS.Metals or kind == ROCKS.Polymers then
            table.sort(items[kind])
        end
        text[i] = kind .. "=" .. table.concat(items[kind]) .. ";"
    end
    return table.concat(text)
end

local function Checksum(text)
    local sum = 0
    for i = 1, #text do
        sum = (sum * 31 + string.byte(text, i)) % 1000003
    end
    return sum
end

local function OtherMods()
    local ids = {}
    for _, mod in ipairs(ModsLoaded or {}) do
        if mod.id ~= CurrentModId then
            ids[#ids + 1] = Name(mod.id)
        end
    end
    table.sort(ids)
    return table.concat(ids, ",")
end

local source = "game"
-- Which of the site's maps is being built, and how likely it is. See "All maps of a site".
local map_number = 0
local Chance
-- Coordinates of the last map that was written
local last_export = false

local function ExportMap(map)
    local params = g_CurrentMapParams
    local coords = Coords(params.latitude, params.longitude)
    local text = DescribeMap(map)
    local parts = (#text + LINE_LENGTH - 1) // LINE_LENGTH
    Out("SITE", FORMAT_VERSION, coords, map.mapdata.id, params.Seed, LuaRevision, AssetsRevision,
        source, Game.idMissionSponsor, Game.idCommanderProfile,
        table.concat(GetActiveGameRules(), ","), OtherMods(),
        map_number, map_number > 0 and Chance() or 0, parts, #text, Checksum(text))
    for part = 1, parts do
        local start = (part - 1) * LINE_LENGTH
        Out("DATA", coords, part, string.sub(text, start + 1, start + LINE_LENGTH))
    end
    last_export = coords
end

-- Sent when a map is finished, before anything on it is revealed or moved
function OnMsg.MapGenerated(map)
    local params = g_CurrentMapParams
    if params and params.latitude and params.longitude and GetEnvironment(map) == "Surface" then
        sprocall(ExportMap, map)
    end
end

----- All maps of a site
--
-- Most sites always have the same map. But when the game looks for a place for a mountain or a
-- crater, it multiplies the pull of all groups that this block belongs to ("cliffs", "dunes"...)
-- one after the other, and rounds each time. The order is that of pairs(), so it depends on the
-- hashes of the group names, and those are different every time the game starts. Sometimes, another
-- order leads to another place, and from there on to another map.
--
-- So while a map is built, each of these choices is repeated in all other orders that are
-- possible. If one of them leads to another place, that map is built later, too.

-- How many of the lowest bits of a hash matter; 2 are enough for blocks with up to 4 groups
local HASH_BITS = 2
local HASHES = 1 << HASH_BITS

-- The order of pairs() if the names were put into an empty table one after the other.
-- Repeats what luaH_newkey does in Lua 5.3; the places in the table count from 0.
local function PairsOrder(names, hashes)
    local places, size, free = {}, 0, 0
    local function Insert(name)
        local home = hashes[name] % size
        local other = places[home]
        if not other then
            places[home] = name
            return true
        end
        repeat
            free = free - 1
            if free < 0 then return false end
        until not places[free]
        if hashes[other] % size == home then
            places[free] = name
        else
            -- The other one only got this place because its own was taken
            places[free], places[home] = other, name
        end
        return true
    end
    for i, name in ipairs(names) do
        if size == 0 or not Insert(name) then
            -- Full: everything moves to a larger table, the last one first
            local all = {}
            for place = size - 1, 0, -1 do
                all[#all + 1] = places[place]
            end
            all[#all + 1] = name
            size = 1
            while size < i do size = size * 2 end
            places, free = {}, size
            for _, moved in ipairs(all) do Insert(moved) end
        end
    end
    local order = {}
    for place = 0, size - 1 do
        order[#order + 1] = places[place]
    end
    return order
end

-- What can be different when the game starts: one number with HASH_BITS for each group name
local all_starts = {}
-- Those with the same map so far; the first one is used
local starts = all_starts
-- Lists of starts whose maps are still to be built
local open = {}
-- Which orders the groups of a block can have in "starts", by the entry in group_sets
local possible_orders = {}
-- The choice that the game is about to make
local choice = false

Chance = function()
    return #starts * 10000 // #all_starts
end

-- All combinations of groups that blocks have, with the order for each combination of hashes
local function AddGroupSet(sets, names, positions)
    local key = table.concat(names, " ")
    if not sets[key] then
        local set = { positions = {}, orders = {}, all_orders = {} }
        for i, name in ipairs(names) do
            set.positions[i] = positions[name]
        end
        local known = {}
        for hashes = 0, (1 << (HASH_BITS * #names)) - 1 do
            local by_name = {}
            for i, name in ipairs(names) do
                by_name[name] = (hashes >> (HASH_BITS * (i - 1))) % HASHES
            end
            local order = PairsOrder(names, by_name)
            local text = table.concat(order, " ")
            if not known[text] then
                known[text] = order
                table.insert(set.all_orders, order)
            end
            set.orders[hashes] = known[text]
        end
        sets[key] = set
    end
    return sets[key]
end

local function OrderOf(set, start)
    local hashes = 0
    for i, position in ipairs(set.positions) do
        hashes = hashes | ((start >> (HASH_BITS * position)) % HASHES) << (HASH_BITS * (i - 1))
    end
    return set.orders[hashes]
end

local function PossibleOrders(set)
    if starts == all_starts then
        return set.all_orders
    end
    if not possible_orders[set] then
        local orders, seen = {}, {}
        for _, start in ipairs(starts) do
            local order = OrderOf(set, start)
            if not seen[order] then
                seen[order] = true
                orders[#orders + 1] = order
            end
        end
        possible_orders[set] = orders
    end
    return possible_orders[set]
end

-- Goes on with the starts that lead to the same place, and remembers the others
local function Split(set, place_of, place)
    local by_place, places = {}, {}
    for _, start in ipairs(starts) do
        local other = place_of[OrderOf(set, start)]
        if not by_place[other] then
            by_place[other] = {}
            places[#places + 1] = other
        end
        table.insert(by_place[other], start)
    end
    for _, other in ipairs(places) do
        if other ~= place then
            open[#open + 1] = by_place[other]
        end
    end
    starts = by_place[place]
    possible_orders = {}
end

local function ForgetChoice()
    if choice and choice.before then
        choice.before:free()
    end
    choice = false
end

-- Stands in for the groups of a block, and returns them in the order of the first start
local function WatchedGroups(groups, set)
    return setmetatable({}, {
        __index = groups,
        __pairs = function()
            ForgetChoice()
            local made = { set = set, pulls = {}, count = 0 }
            choice = made
            local order, i = OrderOf(set, starts[1]), 0
            return function()
                i = i + 1
                made.group = order[i]
                return order[i], order[i] and groups[order[i]]
            end
        end,
    })
end

-- The place as text: a point, a list with one point, or nothing
local function PlaceText(place)
    if place and not IsPoint(place) then
        place = place[1]
    end
    return place and string.format("%d %d", place:xy()) or "none"
end

local game_functions = {}

-- Remembers which pulls the game multiplies
local function WatchedMultiplication(grid, pull, ...)
    if choice and choice.group then
        if not choice.before then
            choice.grid, choice.before, choice.arguments = grid, grid:clone(), table.pack(...)
        end
        choice.pulls[choice.group] = pull
        choice.count = choice.count + 1
    end
    return game_functions.GridMulDivAdd(grid, pull, ...)
end

-- Picks a place like the game, then again for all other orders
local function WatchedPick(Pick, grid, ...)
    local made = choice
    if not made or made.grid ~= grid or made.count < 2 then
        ForgetChoice()
        return Pick(grid, ...)
    end
    local result = Pick(grid, ...)
    local place = PlaceText(result)
    local place_by_pulls, place_of, differs = {}, {}, false
    for _, order in ipairs(PossibleOrders(made.set)) do
        local pulls = {}
        for _, group in ipairs(order) do
            if made.pulls[group] then
                pulls[#pulls + 1] = group
            end
        end
        local key = table.concat(pulls, " ")
        if not place_by_pulls[key] then
            local other = made.before:clone()
            for _, group in ipairs(pulls) do
                game_functions.GridMulDivAdd(other, made.pulls[group],
                    table.unpack(made.arguments, 1, made.arguments.n))
            end
            place_by_pulls[key] = PlaceText(Pick(other, ...))
            other:free()
        end
        place_of[order] = place_by_pulls[key]
        differs = differs or place_of[order] ~= place
    end
    ForgetChoice()
    if differs then
        Split(made.set, place_of, place)
    end
    return result
end

local own_groups = {}

local function StartWatching()
    local blocks, positions, count = {}, {}, 0
    for _, prefab in ipairs(PrefabMarkers) do
        local names = {}
        for name in pairs(prefab.group_tags or empty_table) do
            names[#names + 1] = name
        end
        if #names > 1 then
            -- They were put into the table in this order
            table.sort(names)
            blocks[#blocks + 1] = { prefab = prefab, names = names }
            for _, name in ipairs(names) do
                if not positions[name] then
                    positions[name] = count
                    count = count + 1
                end
            end
        end
    end
    all_starts = {}
    for start = 0, (1 << (HASH_BITS * count)) - 1 do
        all_starts[start + 1] = start
    end

    local sets = {}
    for _, block in ipairs(blocks) do
        local prefab = block.prefab
        own_groups[prefab] = prefab.group_tags
        prefab.group_tags = WatchedGroups(prefab.group_tags,
            AddGroupSet(sets, block.names, positions))
    end

    game_functions.GridMulDivAdd = GridMulDivAdd
    game_functions.GridStableRandomPosSimple = GridStableRandomPosSimple
    game_functions.GridStableRandomPos = GridStableRandomPos
    GridMulDivAdd = WatchedMultiplication
    GridStableRandomPosSimple = function(...)
        return WatchedPick(game_functions.GridStableRandomPosSimple, ...)
    end
    GridStableRandomPos = function(...)
        return WatchedPick(game_functions.GridStableRandomPos, ...)
    end
end

local function StopWatching()
    ForgetChoice()
    for prefab, groups in pairs(own_groups) do
        prefab.group_tags = groups
    end
    own_groups = {}
    if game_functions.GridMulDivAdd then
        GridMulDivAdd = game_functions.GridMulDivAdd
        GridStableRandomPosSimple = game_functions.GridStableRandomPosSimple
        GridStableRandomPos = game_functions.GridStableRandomPos
        game_functions = {}
    end
end

----- Generating maps without playing on them

local overlay_grids = {}

-- What the game does itself to start a game by script (AgentPlayTest.lua), but without the
-- underground map: it is built after the surface map and does not change it
local function GenerateSite(lat, long, rules, sponsor)
    -- Otherwise the game reports every one of these games to its server
    netAllowGossip = false
    DoneGame()
    CloseAllDialogs()
    Sleep(1)
    WaitChangeMapDone()

    InitNewGameMissionParams()
    NewGame(GetPGGameSettings())
    PGGameSettingsDestroy()
    SetNewGameDefaultSettings("regular", rules)
    Game.idMissionSponsor = sponsor or Game.idMissionSponsor
    GenerateRocketCargo()
    GetOverlayValues(lat * 60, long * 60, overlay_grids)
    local params = g_CurrentMapParams
    params.rocket_name, params.rocket_name_base = GenerateRocketName(true)

    -- Like GenerateCurrentRandomMap
    local map = GetCurrentRandomMapName()
    local preset = IsGameRuleActive("RoughTerrain") and "RoughTerrain"
        or MapData[map].RandomMapPreset or "MAIN"
    GenerateRandomMap(map, preset, {
        dont_gen_additional = true,
        no_new_game = true,
    })
end

-- After an error in the middle of a map
local function ResetGenerator()
    GenerateNextMap = false
    GeneratingMap = false
    GeneratedMaps = false
    RandomMapGenSchedule = false
    ResumeInfiniteLoopDetection("RandomDungeon")
    LoadingScreenClose("idLoadingScreen", "RandomMapGenerate")
    ResumeDesyncErrors("GenerateRandomMap")
    ResumeGame(2)
end

local progress_window = false

-- Text on top of the loading screen
local function ShowProgress(text)
    local screen = GetDialog("XMarsLoadingScreen")
    if not screen then return end
    if not progress_window or progress_window.window_state == "destroying"
        or progress_window.parent ~= screen then
        progress_window = XText:new({
            HAlign = "center",
            VAlign = "top",
            Margins = box(0, 60, 0, 0),
            Padding = box(30, 16, 30, 16),
            Background = RGBA(0, 0, 0, 200),
            TextStyle = "SubHeader",
            TextHAlign = "center",
            Translate = false,
            HandleMouse = false,
        }, screen)
        progress_window:Open()
    end
    progress_window:SetText(text)
    WaitNextFrame(2)
end

local function Duration(ms)
    local minutes = ms // 60000
    if minutes < 1 then
        return string.format("%d s", ms // 1000)
    elseif minutes < 60 then
        return string.format("%d min", minutes)
    end
    return string.format("%d h %d min", minutes // 60, minutes % 60)
end

-- Builds and writes all maps of a site; whether that worked
local function ExportSite(site)
    local coords = Coords(site.lat, site.long)
    open = { all_starts }
    map_number = 0
    while #open > 0 and map_number < MAX_MAPS do
        starts, possible_orders = table.remove(open), {}
        map_number = map_number + 1
        last_export = false
        local ok, err = sprocall(GenerateSite, site.lat, site.long, site.rules, site.sponsor)
        if not ok then
            print("[Colony Map Export] " .. coords .. ": " .. tostring(err))
            sprocall(ResetGenerator)
        end
        -- What fails after the export does not matter
        if last_export ~= coords then return false end
    end
    Out("DONE", coords, map_number, #open)
    return true
end

-- Until all are done, Esc is held or one after the other fails
-- (GetPreciseTicks, because RealTime stands still while a map is generated)
local function ExportEach(sites, progress)
    local failures = 0
    WaitPlanetCamera("PlanetMars", "close")
    for i, site in ipairs(sites) do
        local text = string.format("Exporting site %d of %d: %s", i, #sites,
            Coords(site.lat, site.long))
        if progress.exported > 0 then
            local each = (GetPreciseTicks() - progress.start) // progress.exported
            text = string.format("%s\n%d.%d s per site, %s left\nHold Esc to stop.",
                text, each // 1000, each % 1000 // 100, Duration(each * (#sites - i + 1)))
        end
        sprocall(ShowProgress, text)

        if ExportSite(site) then
            failures = 0
            progress.exported = progress.exported + 1
        else
            failures = failures + 1
            if failures == MAX_FAILURES then return end
        end
        if terminal.IsKeyPressed(const.vkEsc) then
            progress.result = "stopped"
            return
        end
    end
    progress.result = "finished"
end

local function ExportSites(sites)
    local allow_gossip = netAllowGossip
    local progress = { result = "failed", exported = 0, start = GetPreciseTicks() }
    source = "mod"
    LoadingScreenOpen("idLoadingScreen", "ColonyMapExport")
    if sprocall(StartWatching) then
        sprocall(ExportEach, sites, progress)
    end

    -- Back to the menu, whatever has happened
    sprocall(StopWatching)
    source, map_number = "game", 0
    FlushLogFile()
    -- With a map still loaded, the menu would report the end of a session
    netAllowGossip = false
    sprocall(DoneGame)
    sprocall(OpenPreGameMainMenu)
    netAllowGossip = allow_gossip
    LoadingScreenClose("idLoadingScreen", "ColonyMapExport")
    return progress.result, progress.exported, GetPreciseTicks() - progress.start
end

----- Buttons on the landing site screen

local function Message(text)
    print("[Colony Map Export] " .. text)
    CreateMessageBox(nil, Untranslated("Colony Map Export"), Untranslated(text))
end

local function Ask(text, yes, no)
    return WaitQuestion(nil, Untranslated("Colony Map Export"), Untranslated(text), yes, no) == "ok"
end

local function ExportThisSite(lat, long)
    local _, exported = ExportSites({ {
        lat = lat,
        long = long,
        rules = table.copy(Game.game_rules or empty_table),
        sponsor = Game.idMissionSponsor,
    } })
    if exported == 0 then
        Message("This site could not be exported. The game log says why.")
    else
        Message(Coords(lat, long) .. " is in the game log now.")
    end
end

-- Each of the test cases begins with another site
local function TestSites()
    local sites = {}
    for case, settings in ipairs(TEST_CASES) do
        local i = 0
        for lat, north, long, west in string.gmatch(TEST_SITES, "(%d+)([NS])(%d+)([WE])") do
            i = i + 1
            if (i + case) % settings.every == 0 then
                sites[#sites + 1] = {
                    lat = tonumber(lat) * (north == "N" and -1 or 1),
                    long = tonumber(long) * (west == "W" and -1 or 1),
                    rules = settings.rules,
                    sponsor = settings.sponsor,
                }
            end
        end
    end
    return sites
end

local function ExportTestSites()
    local sites = TestSites()
    if not Ask(string.format("%d sites all over Mars, with and without game rules. This takes about 20 minutes. Hold Esc to stop.",
            #sites), "Start", "Cancel") then
        return
    end
    local result, exported, time = ExportSites(sites)
    local text = string.format("%d of %d sites exported in %s.", exported, #sites, Duration(time))
    if result == "failed" then
        text = text .. " It stopped after several errors in a row. The game log says why."
    end
    Message(text)
end

local function AddButton(dialog, context, id, name, export)
    XAction:new({
        ActionId = id,
        ActionSortKey = "zzzz",
        ActionName = Untranslated("<green>" .. name .. "</green>"),
        ActionToolbar = "ActionBar",
        ActionState = function()
            local params = g_CurrentMapParams
            if not params.latitude or not params.longitude then
                return "hidden"
            end
        end,
        OnAction = function()
            local params = g_CurrentMapParams
            CreateRealTimeThread(export, params.latitude, params.longitude)
        end,
    }, dialog, context)
end

local orig_Init = PGMissionLandingSpotRemastered.Init

function PGMissionLandingSpotRemastered:Init(parent, context)
    orig_Init(self, parent, context)
    AddButton(self, context, "exportThisMap", "EXPORT THIS MAP", ExportThisSite)
    AddButton(self, context, "exportTestSites", "EXPORT TEST SITES", ExportTestSites)
end
