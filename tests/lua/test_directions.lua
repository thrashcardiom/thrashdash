-- The directions app's game side, against a fake game: run from the repository root with luajit.
package.path = "mod/lua/ge/extensions/?.lua;" .. package.path -- (as in the game, where modules are required from there)
local MOD = "mod/lua/ge/extensions/thrashdash/directions.lua"
local SCRIPT = "mod/scripts/thrashdash/modScript.lua"
local passed, failed = 0, 0
local function check(name, ok, detail)
  if ok then passed = passed + 1 else failed = failed + 1; print("FAIL " .. name .. (detail ~= nil and ("  [" .. tostring(detail) .. "]") or "")) end
end

local sent, unit, world, calls
local STEPS = {
  { type = "depart", name = "Hutt Road", offset = 0 },
  { type = "turn", modifier = "left", name = "Oriental Parade", offset = 500,
    lanes = { { valid = true, indications = { "left" } }, { valid = true, indications = { "left", "straight" } }, { valid = false, indications = { "straight" } }, { valid = false, indications = {} } } },
  { type = "turn", modifier = "right", name = "Cuba Street", offset = 600 },
  { type = "roundabout", exit = 2, offset = 2000 },
  { type = "exit roundabout", name = "Aotea Quay", offset = 2030 },
  { type = "arrive", modifier = "left", offset = 3000 },
}
local gps, plan

local function load()
  sent, unit, calls = {}, "metric", { route = 0 }
  world = true
  gps = { remaining = 3000 - 140, eta = 200, routeVersion = 1, waypoints = {}, planning = false }
  plan = { version = 1, dist = 3000, steps = STEPS }
  rawset(_G, "settings", { getValue = function(name) if name == "uiUnitLength" then return unit end end })
  rawset(_G, "guihooks", { trigger = function(name, data) sent[#sent + 1] = { name = name, data = data } end })
  rawset(_G, "beamngEarth_api", {
    inWorld = function() return world end,
    gps = function() return gps end,
    gpsRoute = function() calls.route = calls.route + 1; return plan end,
  })
  package.loaded["thrashdash/voice"], package.loaded["thrashdash/voicedata"] = nil, nil -- (a fresh one each time)
  return dofile(MOD)
end
local function run(M, seconds) for _ = 1, math.floor(seconds * 20 + 0.5) do M.onUpdate(0.05) end end
local function last() return sent[#sent] and sent[#sent].data or {} end

do
  local M = load()
  run(M, 3)
  check("nothing is read or sent until the app is on screen", #sent == 0 and calls.route == 0)
  M.hello()
  run(M, 0.3)
  local v = last()
  check("it sends one hook for the app", sent[1] and sent[1].name == "ThrashDashDirections", sent[1] and sent[1].name)
  check("the next turn: arrow, distance and words", v.show == true and v.arrow == "left" and v.distance == "360 m" and v.text == "Turn left onto Oriental Parade", tostring(v.distance) .. " " .. tostring(v.text))
  check("the turn right after it is mentioned", v["then"] == "then turn right onto Cuba Street", v["then"])
  check("the lanes, the ones to be in marked", v.lanes and #v.lanes == 4 and v.lanes[1].use and v.lanes[2].use and not v.lanes[3].use and v.lanes[2].arrows[2] == "straight" and v.lanes[4].arrows[1] == "straight")
  check("no stop, no stop line; no far line while a turn is known", v.stop == nil and v.far == nil and v.planning == nil)
end

do
  local M = load()
  M.hello()
  run(M, 5)
  check("an unchanged message is not repeated every look", #sent >= 2 and #sent <= 4, #sent)
  check("and the route is copied only once for a plan", calls.route == 1, calls.route)
  local before = #sent
  gps.remaining = 3000 - 300
  run(M, 0.3)
  check("a change is sent at once", #sent == before + 1 and last().distance == "200 m", last().distance)
  for _ = 1, 4 do run(M, 3); M.hello() end
  check("it keeps going while the app keeps saying hello", M.status().app == true)
  run(M, 11)
  local n = #sent
  run(M, 5)
  check("and stops when the app goes quiet", #sent == n and M.status().app == false)
  M.hello()
  run(M, 0.3)
  check("an app that comes back gets the state at once", #sent == n + 1)
  M.bye()
  run(M, 3)
  check("bye stops it too", #sent == n + 1)
end

do
  local M = load()
  M.hello()
  gps.remaining = 3000 - 510 -- (just past the first turn: it stays a moment)
  run(M, 0.3)
  check("a turn just reached still shows, as Now", last().distance == "Now" and last().text:find("Oriental") ~= nil, last().distance)
  gps.remaining = 3000 - 1500
  run(M, 0.3)
  local v = last()
  check("a roundabout is named with its exit and the road it leads to", v.arrow == "roundabout" and v.text == "At the roundabout take the 2nd exit onto Aotea Quay" and v["then"] == nil, v.text)
  check("lanes are not shown where the map has none", v.lanes == nil)
  gps.remaining = 200
  run(M, 0.3)
  check("the end is a flag", last().arrow == "arrive" and last().text == "Arrive: your destination is on the left")
  unit = "imperial"
  gps.remaining = 100
  run(M, 0.3)
  check("distances follow the game's units", last().distance == "350 ft", last().distance)
end

do
  local M = load()
  M.hello()
  gps.waypoints = { { lat = 1, lon = 2, name = "Evans Bay Fuel" } }
  gps.legs = { { 1200, 80 }, { 1800, 100 } }
  run(M, 0.3)
  check("the next stop: its name and how far", last().stop == "Next stop: Evans Bay Fuel \194\183 1.1 km", last().stop)
  gps.waypoints = { { lat = 1, lon = 2 } }
  run(M, 0.3)
  check("an unnamed stop goes by its number", last().stop:find("Stop 1", 1, true) ~= nil, last().stop)
  gps.waypoints = {}
  run(M, 0.3)
  check("passed: the line goes", last().stop == nil)
end

do
  local M = load()
  M.hello()
  run(M, 0.3)
  gps.planning = true
  run(M, 0.3)
  check("while Earth plans again it says so, instead of the old turn", last().planning == "Re-routing\226\128\166" and last().text == nil and last().lanes == nil, last().planning)
  gps.planning = false
  gps.routeVersion = 2
  plan = { version = 2, dist = 3000, steps = STEPS }
  run(M, 1)
  check("it stays long enough to read", last().planning ~= nil)
  run(M, 3)
  check("then the new plan's turn shows, its route read afresh", last().planning == nil and last().text ~= nil and calls.route == 2, calls.route)
  gps.routeVersion = 3
  plan = { version = 3, dist = 3000, steps = STEPS }
  run(M, 0.3)
  check("a plan made between two looks still says Re-routing", last().planning == "Re-routing\226\128\166")
end

do
  local M = load()
  M.hello()
  gps = { routeVersion = 0, planning = true }
  run(M, 0.3)
  check("the first plan says Planning route", last().planning == "Planning route\226\128\166" and calls.route == 0, last().planning)
  gps = nil
  run(M, 0.3)
  check("with no route the app is told to hide", last().show == false)
  gps = { remaining = 900, routeVersion = 4 }
  plan = { version = 4, dist = 1000 }
  run(M, 4)
  check("a route with no steps still says how far there is to go", last().far == "900 m to your destination" and last().text == nil, last().far)
  world = false
  run(M, 0.3)
  check("outside the BeamNG.Earth level it hides", last().show == false)
  rawset(_G, "beamngEarth_api", nil)
  run(M, 3)
  check("and without BeamNG.Earth", last().show == false)
end

do
  local M = load()
  M.hello()
  rawset(_G, "beamngEarth_api", { inWorld = function() error("boom") end })
  run(M, 1)
  check("a broken BeamNG.Earth never disturbs the game", last().show == false)
  rawset(_G, "guihooks", nil)
  run(M, 1)
  check("nor a game with no way to talk to the app", true)
  check("long and awkward names are tidied", M.words({ type = "turn", modifier = "left", name = "A\n\tB " .. string.rep("x", 100) }):len() < 90)
  check("a letter of several bytes is not cut in half", M.words({ type = "turn", modifier = "left", name = string.rep("x", 59) .. "\196\129zz" }):sub(-1) == "x")
end

do
  local unload = {}
  rawset(_G, "setExtensionUnloadMode", function(name, mode) unload[name] = mode end)
  dofile(SCRIPT)
  local path = MOD:gsub("^mod/lua/ge/extensions/", ""):gsub("%.lua$", ""):gsub("/", "_")
  check("the mod script loads the extension under the name its path gives", path == "thrashdash_directions" and unload[path] == "manual", path)
end

print(string.format("%d passed, %d failed", passed, failed))
os.exit(failed == 0 and 0 or 1)
