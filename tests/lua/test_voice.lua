-- Spoken directions (voice.lua, driven through directions.lua), against a fake game: run from the repository root with luajit.
package.path = "mod/lua/ge/extensions/?.lua;" .. package.path
local MOD = "mod/lua/ge/extensions/thrashdash/directions.lua"
local passed, failed = 0, 0
local function check(name, ok, detail)
  if ok then passed = passed + 1 else failed = failed + 1; print("FAIL " .. name .. (detail ~= nil and ("  [" .. tostring(detail) .. "]") or "")) end
end

local played, files, clock, unit, gps, plan, speed, M, V, master
local function load(saved)
  played, files, clock, unit, speed = {}, { ["settings/thrashdashVoice.json"] = saved }, 0, "metric", 14
  master = nil
  rawset(_G, "settings", { getValue = function(name) if name == "AudioMasterVol" then return master end return unit end })
  rawset(_G, "guihooks", { trigger = function(name, sound)
    if name ~= "ThrashDashVoice" then return end
    played[#played + 1] = { at = clock, src = sound.src, volume = sound.volume, clip = sound.src:match("([%w_]+)%.ogg$"), voice = sound.src:match("thrashdash/([%w%-]+)/") }
  end })
  rawset(_G, "jsonReadFile", function(path) return files[path] end)
  rawset(_G, "jsonWriteFile", function(path, value) files[path] = value; return true end)
  gps = { remaining = 3000, routeVersion = 1, waypoints = {} }
  plan = { dist = 3000, steps = {
    { type = "depart", offset = 0 }, { type = "turn", modifier = "left", offset = 1500 }, { type = "turn", modifier = "right", offset = 1560 },
    { type = "arrive", modifier = "right", offset = 2000 }, { type = "depart", offset = 2000 }, { type = "roundabout", exit = 2, offset = 2500 },
    { type = "arrive", modifier = "left", offset = 3000 } } }
  rawset(_G, "beamngEarth_api", { inWorld = function() return true end, gps = function() return gps end, gpsRoute = function() return plan end,
    pose = function() return { speed = speed } end })
  package.loaded["thrashdash/voice"], package.loaded["thrashdash/voicedata"] = nil, nil
  M = dofile(MOD)
  V = require("thrashdash/voice")
  M.onExtensionLoaded()
  M.hello()
end
local function run(seconds)
  for _ = 1, math.floor(seconds * 20 + 0.5) do
    clock = clock + 0.05
    if math.floor(clock * 20) % 40 == 0 then M.hello() end
    M.onUpdate(0.05)
  end
end
local function heard(from)
  local out = {}
  for i = from or 1, #played do out[#out + 1] = played[i].clip end
  return table.concat(out, " ")
end
local function at(travelled) gps.remaining = plan.dist - travelled; run(6) end

-- the voice is off until chosen
load()
at(1250)
check("off to begin with: nothing is said", #played == 0 and V.status().voice == "off", heard())
check("a voice that does not exist is refused", M.setVoice("nobody") == false and V.status().voice == "off")
check("choosing a voice is saved", M.setVoice("mike") == true and files["settings/thrashdashVoice.json"].voice == "mike")
run(4)
check("a whole sample is heard first, then the present turn", heard():find("^m300 turn_left m%d00 turn_left$") ~= nil, heard())
check("each recording is named for the app to play, at the starting volume", played[1].src == "/art/sound/thrashdash/mike/m300.ogg" and played[1].volume == 0.36 and V.status().volume == 0.6, played[1].volume)
local gap = played[2].at - played[1].at
local data = require("thrashdash/voicedata")
check("the second recording starts as the first ends", gap >= data.clips.mike.m300 and gap <= data.clips.mike.m300 + 0.25, gap)
check("the volume is the player's own, kept within 0.1 and 1", M.setVolume(0.42) and V.status().volume == 0.4 and M.setVolume(7) and V.status().volume == 1 and M.setVolume(0) and V.status().volume == 0.1 and M.setVolume("x") == false)
run(4)
check("and used, finer at the quiet end", played[#played].volume == 0.01, played[#played].volume)
M.setVolume(0.8)
master = 0.5
run(4)
M.setVolume(0.8)
run(4)
check("the game's Master volume applies too", played[#played].volume == 0.32, played[#played].volume)
master = 0
M.setVolume(1)
run(4)
check("and silences it", played[#played].volume == 0)
master = "loud"
M.setVolume(1)
run(4)
check("a Master volume that makes no sense is ignored", played[#played].volume == 1)

-- when
load({ voice = "kathleen", level = 0.7 })
check("the saved voice and volume are taken up", V.status().voice == "kathleen" and V.status().volume == 0.7)
at(900)
check("nothing 600 m ahead at a town speed", #played == 0, heard())
at(1210)
check("about 300 m ahead: how far, then what", heard() == "m300 turn_left" and played[1].voice == "kathleen", heard())
at(1300)
check("said once, not again on the way in", #played == 2, heard())
at(1395)
check("about 100 m ahead it is said again", heard(3) == "m100 turn_left", heard(3))
at(1430)
check("once", #played == 4, heard())
at(1475)
check("and at the turn, just the words", heard(5) == "turn_left", heard(5))
at(1485)
check("only once", #played == 5, heard())
at(1535)
check("a turn close behind is said once, at it (no distance first)", heard(6) == "turn_right", heard(6))
at(1700)
check("an arrival on the way is a stop", heard(7) == "m300 stop_right", heard(7))
at(1900)
check("with its own 100 m prompt", heard(9) == "m100 stop_right", heard(9))
at(1955)
check("at the stop", heard(11) == "arrive_stop", heard(11))
at(2210)
check("the roundabout with its exit", heard(12) == "m300 round2", heard(12))
at(2400)
at(2475)
at(2750)
at(2900)
at(2960)
check("then the last arrival, the destination", heard(14) == "m100 round2 round2 m200 dest_left m100 dest_left arrive_dest", heard(14))

load({ voice = "cori-medium" })
speed = 28 -- (about 100 km/h)
at(600)
check("nothing yet 900 m ahead when fast", #played == 0, heard())
at(720)
check("fast: the first prompt comes at about 800 m", heard() == "m800 turn_left", heard())
at(1100)
check("not again at 400 m", #played == 2, heard())
at(1210)
check("then about 300 m", heard(3) == "m300 turn_left", heard(3))
at(1390)
check("and 100 m, even when fast", heard(5) == "m100 turn_left", heard(5))
at(1470)
check("and the last before the turn (the 100 m words long finished)", heard(7) == "turn_left", heard(7))
check("four warnings in all", #played == 7, heard())

-- driven without a pause between: at speed the last words would come on the heels of the 100 m ones
local function drive(kmh)
  load({ voice = "mike" })
  speed = kmh / 3.6
  local travelled = 1500 - 160
  while travelled < 1498 do
    travelled = travelled + speed * 0.25
    gps.remaining = plan.dist - travelled
    run(0.25)
  end
  return heard()
end
check("at 50 km/h: 100 m, then the turn", drive(50) == "m100 turn_left turn_left", heard())
check("at 100 km/h: the 100 m warning is the last, not said again on top of itself", drive(100) == "m100 turn_left", heard())

load({ voice = "mike" })
speed = 28
at(1385) -- (115 m out: the 100 m prompt starts a moment early at speed)
check("at speed the 100 m prompt starts a little before 100 m", heard() == "m100 turn_left", heard())

load({ voice = "mike" })
unit = "imperial"
at(1210)
check("miles and feet follow the game", heard() == "f1000 turn_left", heard())
at(1400)
check("100 m is 300 feet", heard(3) == "f300 turn_left", heard(3))

load({ voice = "mike" })
at(1350)
check("first seen 150 m out: the 100 m prompt is near, so wait for it", #played == 0, heard())
at(1400)
check("which then comes", heard() == "m100 turn_left", heard())
load({ voice = "mike" })
at(1300)
check("first seen 200 m out: how far it is", heard() == "m200 turn_left", heard())
load({ voice = "mike" })
at(1450)
check("first seen 50 m out: too close for two prompts, nothing until the turn", #played == 0, heard())
at(1475)
check("then the words", heard() == "turn_left", heard())

-- planning, clearing, leaving
load({ voice = "mike" })
at(1210)
gps.planning = true
run(3)
check("a re-route is said once", heard(3) == "reroute", heard(3))
gps.planning, gps.routeVersion = false, 2
run(8)
check("and the new plan's turn is spoken afresh", heard(4) == "m300 turn_left", heard(4))
local n = #played
gps = nil
run(3)
gps = { remaining = 3000 - 1210, routeVersion = 3, waypoints = {} }
run(6)
check("a new route speaks again, with no re-routing", heard(n + 1) == "m300 turn_left", heard(n + 1))

load({ voice = "mike" })
gps.remaining = 3000 - 1210
for _ = 1, 6 do clock = clock + 0.05; M.onUpdate(0.05) end
local before = #played
M.bye()
run(0)
for _ = 1, 60 do clock = clock + 0.05; M.onUpdate(0.05) end
check("taking the app away stops what was still to be said", before == 1 and #played == 1, #played)

load()
gps = nil
M.setVoice("mike")
run(4)
check("a sample is heard in full with no route set", heard() == "m300 turn_left", heard())
load({ voice = "mike" })
M.setVoice("off")
at(1210)
check("switched off: silent", #played == 0, heard())
load({ voice = "gone", level = "loud" })
check("a damaged settings file is ignored", V.status().voice == "off" and V.status().volume == 0.6)
load({ voice = "mike", volume = 1 })
check("the volume of the version before is not taken over: it would be far too loud", V.status().voice == "mike" and V.status().volume == 0.6)
load({ voice = "mike" })
rawset(_G, "guihooks", nil)
at(1210)
check("a game with no way to reach the app is not disturbed", V.status().played == 0)
load({ voice = "mike" })
rawset(_G, "guihooks", { trigger = function() error("no app") end })
at(1210)
check("nor one that refuses", V.status().played == 0)

-- every recording that can be asked for exists, for every voice
local wanted = {}
for _, kind in ipairs({ "turn", "fork", "roundabout", "rotary", "exit roundabout", "end of road", "merge", "on ramp", "off ramp", "new name", "continue", "arrive", "depart", "notification" }) do
  for _, modifier in ipairs({ false, "left", "right", "slight left", "slight right", "sharp left", "sharp right", "straight", "uturn" }) do
    for exit = 0, 10 do
      for _, last in ipairs({ true, false }) do
        local clip = V.phrase({ type = kind, modifier = modifier or nil, exit = exit > 0 and exit or nil }, last)
        if clip then wanted[clip] = true end
      end
    end
  end
end
for _, metres in ipairs({ 1, 90, 150, 250, 340, 420, 550, 700, 900, 5000 }) do
  wanted[V.distance(metres, true)], wanted[V.distance(metres, false)] = true, true
end
wanted.reroute, wanted.arrive_dest, wanted.arrive_stop = true, true, true
local missing, count = {}, 0
for _, voice in ipairs(data.voices) do
  for clip in pairs(wanted) do
    count = count + 1
    local file = io.open("mod/art/sound/thrashdash/" .. voice.id .. "/" .. clip .. ".ogg", "rb")
    local head = file and file:read(4)
    if file then file:close() end
    if head ~= "OggS" or not data.clips[voice.id][clip] then missing[#missing + 1] = voice.id .. "/" .. clip end
  end
end
check("every recording asked for is there, with its length, in all four voices", #data.voices == 4 and count > 180 and #missing == 0, table.concat(missing, " "):sub(1, 200))
check("straight on and a change of road name are not announced", V.phrase({ type = "new name" }) == nil and V.phrase({ type = "turn", modifier = "straight" }) == nil and V.phrase({ type = "exit roundabout" }) == nil)

-- A moment with no answer from BeamNG.Earth (gps() empty) is ridden out: the direction waiting behind "In 100 metres" is still
-- said, once, and the turn is not started over. (Without this, every blip dropped the direction and said the distance again.)
load({ voice = "kathleen" })
at(1210)
local n = #played
local saved = gps
gps.remaining = plan.dist - 1395
for _ = 1, 100 do if #played > n then break end run(0.05) end
gps = nil
run(0.5)
gps = saved
run(5)
check("a moment with no route from BeamNG.Earth keeps the direction, and does not repeat the distance", heard(n + 1) == "m100 turn_left", heard(n + 1))
n = #played
gps = nil
run(3)
gps = saved
run(5)
check("but a route gone for longer is forgotten: set again, its turn is spoken afresh", heard(n + 1) == "m100 turn_left", heard(n + 1))

print(string.format("%d passed, %d failed", passed, failed))
os.exit(failed == 0 and 0 or 1)
