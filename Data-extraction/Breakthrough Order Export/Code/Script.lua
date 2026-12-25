-- Writes the game's own breakthrough order for a set of sample sites to the log, so the
-- web app's prediction can be tested against the real game (see ../../README.md).
--
-- Only one click is needed per DLC combination, no colony has to be started. The order
-- comes from the game's own preset list, xxhash, BraidRandom and StableShuffle; only the
-- code that runs after a pick is copied (from ShowBreakthroughChoicePopup in
-- Lua/Buildings/Anomaly.lua), because it cannot be called without a colony.
--
-- Every line starts with "BTX|" and has "|"-separated fields:
--   BTX|START|<format version>
--   BTX|META|<key>|<value>
--   BTX|TECH|<index>|<id>|<offered: 1/0>|<maps it appears on, "*" for all>
--   BTX|SITE|<coords>|<seed>|<hash>|<Metals>|<Concrete>|<Water>|<order>|<choices>
--       order:   tech indices, comma-separated
--       choices: "a,b,c>b" per choice (offered techs > picked tech), joined with ";"
--   BTX|END|<number of sites>

local FORMAT_VERSION = 1
local NUM_CHOICES = 6
-- The app predicts Surface anomalies
local SOURCE = "Surface"

local function Out(...)
    local fields = { ... }
    for i = 1, select("#", ...) do
        fields[i] = tostring(fields[i])
    end
    print("BTX|" .. table.concat(fields, "|"))
end

local function Coords(lat, long)
    return string.format("%d%s%d%s",
        math.abs(lat), lat >= 0 and "S" or "N",
        math.abs(long), long >= 0 and "E" or "W")
end

-- Same list as City:InitBreakThroughAnomalies (nothing is unlocked before the start)
local function GetTechs()
    return PresetGroupArray("Tech", "Breakthroughs", function(tech)
        return tech.CanBeResearched
    end)
end

local function CreateSiteRand(seed)
    -- Colony:CreateResearchRand without the Chaos Theory and Tech Variety rules
    return (CreateRand(true, seed, "ShuffleBreakThroughTech"))
end

local function IsOffered(tech)
    local ok, result = pcall(tech.Condition, tech)
    if not ok then
        Out("META", "condition_error", tech.id)
        return true
    end
    return not not result
end

local function SimulateChoices(order, offered, index, seed, site_number)
    local choices = {}
    for choice = 1, NUM_CHOICES do
        local shown = {}
        for _, tech in ipairs(order) do
            local maps = tech.breakthrough_appear_in
            if offered[tech.id] and (not maps or maps[SOURCE]) then
                shown[#shown + 1] = tech
                if #shown == 3 then break end
            end
        end
        if #shown == 0 then break end

        -- A different pick for every site and choice, but always the same between runs
        local res = 1 + (site_number + choice) % #shown
        local ids = {}
        for i, tech in ipairs(shown) do
            ids[i] = index[tech.id]
        end
        choices[choice] = table.concat(ids, ",") .. ">" .. ids[res]

        -- Copied from on_choice in ShowBreakthroughChoicePopup
        local rand = CreateSiteRand(seed)
        local num_shown = #shown
        local size = #order
        if size > num_shown then
            local min_pos = Min(num_shown + 2, size)
            for i = 1, num_shown do
                if i ~= res then
                    local idx = table.find(order, "id", shown[i].id)
                    if idx then
                        local item = table.remove(order, idx)
                        table.insert(order, min_pos + rand(size - min_pos + 1), item)
                    end
                end
            end
        end

        -- UpdateAvailableBreackthroughTechs drops the picked tech before the next popup
        table.remove(order, table.find(order, "id", shown[res].id))
    end
    return table.concat(choices, ";")
end

local function Export()
    local techs = GetTechs()
    local index, offered = {}, {}

    Out("START", FORMAT_VERSION)
    Out("META", "dlcs", table.concat(GetAvailableDlcList(), ","))
    Out("META", "lua_revision", tostring(LuaRevision))
    Out("META", "source", SOURCE)
    for i, tech in ipairs(techs) do
        index[tech.id] = i
        offered[tech.id] = IsOffered(tech)
        local maps = tech.breakthrough_appear_in
        local names = maps and table.keys(maps, true) or { "*" }
        Out("TECH", i, tech.id, offered[tech.id] and 1 or 0, table.concat(names, ","))
    end

    local grids = {}
    LoadOverlayGrids(grids)

    local count = 0
    for lat = -70, 70, 14 do
        for long = -180, 180, 24 do
            local params = {}
            GetOverlayValues(lat * 60, long * 60, grids, params)
            local seed = params.Seed

            local order = table.icopy(techs)
            StableShuffle(order, CreateSiteRand(seed), 100)
            local order_ids = {}
            for i, tech in ipairs(order) do
                order_ids[i] = index[tech.id]
            end

            count = count + 1
            Out("SITE", Coords(lat, long), tostring(seed),
                tostring(xxhash(seed, "ShuffleBreakThroughTech")),
                params.Metals, params.Concrete, params.Water,
                table.concat(order_ids, ","),
                SimulateChoices(order, offered, index, seed, count))
        end
        Sleep(1)
    end
    Out("END", count)
    return count
end

local orig_Init = PGMissionLandingSpotRemastered.Init

function PGMissionLandingSpotRemastered:Init(parent, context)
    orig_Init(self, parent, context)

    XAction:new({
        ActionId = "exportBreakthroughOrder",
        ActionSortKey = "zzzz",
        ActionName = Untranslated("<green>EXPORT BREAKTHROUGH ORDER</green>"),
        ActionToolbar = "ActionBar",
        OnAction = function()
            CreateRealTimeThread(function()
                local ok, result = sprocall(Export)
                local text = ok
                    and "Done: " .. result .. " sites. DLCs: " .. table.concat(GetAvailableDlcList(), ", ")
                    or "Failed: " .. tostring(result)
                print("[Breakthrough Order Export] " .. text)
                CreateMessageBox(nil, Untranslated("Breakthrough Order Export"), Untranslated(text))
            end)
        end,
    }, self, context)
end
