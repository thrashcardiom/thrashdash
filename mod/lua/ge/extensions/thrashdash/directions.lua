-- ThrashDash directions, game side: what the "ThrashDash: Directions" UI app shows near the top of the game screen.
--
-- While a GPS route is set in BeamNG.Earth: the next turn (an arrow, how far, in words, and the one right after it), the lanes to be
-- in near a junction that has them, the next stop on the way, and "Re-routing..." while Earth plans again. It reads BeamNG.Earth's
-- modding API itself, so it works whether or not the ThrashDash program is running; nothing leaves the game.
--
-- It also speaks the directions (voice.lua) when a voice has been chosen with the app's speaker button.
--
-- It does its work only while the app is on screen: the app says so every few seconds (hello), and says when it goes (bye). The
-- words are made here, in the game's own distance units, and sent to the app in one "ThrashDashDirections" hook, only when they
-- change (and now and then regardless, for an app opened since). The wording follows the dashboards' route panel
-- (web/js/widgets/route.js): change them together.
--
-- The extension's name `thrashdash_directions` is this file's path with "/" written as "_".
-- Everything is pcall-wrapped: a bug or a changed API here must never disturb the player's game.

local voice = require("thrashdash/voice")

local M = {}

local UPDATE_S = 0.25 -- how often the route is looked at (BeamNG.Earth itself works out progress once a second)
local RESEND_S = 2.0 -- an unchanged message is sent again this often
local HELLO_S = 10.0 -- the app is gone if it has not said hello for this long (it says so every three seconds)
local PLAN_SHOW_S = 3.0 -- "Re-routing" stays at least this long: Earth is often done too quickly to read it
local STEP_PASSED_M = 15 -- a maneuver stays "next" until the car is this far past it
local THEN_WITHIN_M = 300 -- the maneuver after is mentioned only when it comes this soon
local LANES_WITHIN_M = 800 -- lanes show this close to their maneuver
local MAX_LANES = 8
local GONE_AFTER_S = 2.0 -- a route missing from gps() this long has been cleared; a shorter gap is a blip and is ridden out

local clock, sinceUpdate = 0, 0
local helloAt = nil -- when the app last said it is on screen, or nil
local sentKey, sentAt = nil, -1000
local route = nil -- { version, dist, steps } of the plan being followed
local lastVersion, planUntil, planAgain = nil, 0, false
local missingSince = nil -- when gps() stopped giving a route, or nil while it gives one
local sends = 0

local function call(f, ...)
  local ok, value = pcall(f, ...)
  if ok then return value end
  return nil
end

local function number(v)
  if type(v) == "number" and v == v and v > -math.huge and v < math.huge then return v end
  return nil
end

local function text(v)
  if type(v) ~= "string" then return nil end
  local clean = v:gsub("%c", " "):gsub("%s+", " "):gsub("^ ", ""):gsub(" $", "")
  if clean == "" then return nil end
  if #clean > 60 then
    clean = clean:sub(1, 60)
    clean = clean:gsub("[\194-\244][\128-\191]*$", "") -- (never half of a letter that takes more than one byte)
  end
  return clean
end

-- ---- words ------------------------------------------------------------------------------------------------------------------

local function metric()
  local st = rawget(_G, "settings")
  return call(function() return st.getValue("uiUnitLength") end) == "metric"
end

local function big(value)
  local tenths = math.floor(value * 10 + 0.5) / 10
  if tenths < 10 then return string.format("%.1f", tenths) end
  return tostring(math.floor(value + 0.5))
end

-- "300 m", "1.2 km", "250 ft", "0.4 mi", or "Now" when it is here.
function M.formatDistance(metres, isMetric)
  local m = number(metres)
  if not m then return "" end
  if m < 20 then return "Now" end
  if not isMetric then
    if m < 160 then return (math.floor(m * 3.28084 / 50 + 0.5) * 50) .. " ft" end
    return big(m / 1609.344) .. " mi"
  end
  if m < 950 then return (math.floor(m / 10 + 0.5) * 10) .. " m" end
  return big(m / 1000) .. " km"
end

local function ordinal(n)
  local suffix = "th"
  if n % 100 < 11 or n % 100 > 13 then suffix = ({ "st", "nd", "rd" })[n % 10] or "th" end
  return n .. suffix
end

local function side(modifier)
  if type(modifier) ~= "string" then return nil end
  if modifier:find("left", 1, true) then return "left" end
  if modifier:find("right", 1, true) then return "right" end
  return nil
end

-- The words for a maneuver. `after`: the step after it (a roundabout's exit is named by it).
function M.words(step, after)
  local kind, modifier, exit = step.type, text(step.modifier), number(step.exit)
  local street = text(step.name)
  local onto = street and (" onto " .. street) or ""
  local way = side(modifier)
  if kind == "turn" then
    if modifier == "uturn" then return "Make a U-turn" end
    if modifier == "straight" then return street and ("Continue on " .. street) or "Continue straight" end
    if modifier and modifier:find("^slight") then return "Bear " .. (way or "ahead") .. onto end
    if modifier and modifier:find("^sharp") then return "Turn sharp " .. (way or "ahead") .. onto end
    return "Turn " .. (way or "ahead") .. onto
  elseif kind == "fork" then
    return "Keep " .. (way or "straight") .. " at the fork" .. onto
  elseif kind == "roundabout" or kind == "rotary" then
    local where = exit and ("take the " .. ordinal(exit) .. " exit") or "go round"
    local exitStreet = after and after.type == "exit roundabout" and text(after.name)
    return "At the roundabout " .. where .. (exitStreet and (" onto " .. exitStreet) or "")
  elseif kind == "exit roundabout" then
    return "Leave the roundabout" .. onto
  elseif kind == "end of road" then
    return "At the end of the road turn " .. (way or "ahead") .. onto
  elseif kind == "merge" then
    return "Merge" .. (way and (" " .. way) or "") .. onto
  elseif kind == "on ramp" then
    return "Take the ramp" .. (way and (" on the " .. way) or "") .. onto
  elseif kind == "off ramp" then
    return "Take the exit" .. (way and (" on the " .. way) or "") .. onto
  elseif kind == "new name" or kind == "continue" then
    return street and ("Continue on " .. street) or "Continue"
  elseif kind == "arrive" then
    return way and ("Arrive: your destination is on the " .. way) or "Arrive at your destination"
  elseif kind == "depart" then
    return street and ("Head out on " .. street) or "Head out"
  end
  local name = text(kind) or "Continue"
  name = name:sub(1, 1):upper() .. name:sub(2)
  return name .. (modifier and (" " .. modifier) or "") .. onto
end

local ARROWS = { left = true, right = true, straight = true, uturn = true, ["slight left"] = true, ["slight right"] = true, ["sharp left"] = true, ["sharp right"] = true }

-- Which arrow the app draws.
function M.arrow(kind, modifier)
  if kind == "arrive" then return "arrive" end
  if kind == "roundabout" or kind == "rotary" or kind == "exit roundabout" then return "roundabout" end
  return ARROWS[modifier] and modifier or "straight"
end

-- The lanes to show, { { use, arrows = {...} } ... } left to right, or nil when there is nothing to say: no lane data, one lane
-- only, every lane as good as another, or the maneuver still far off.
function M.lanes(lanes, metres)
  if type(lanes) ~= "table" or not number(metres) or metres > LANES_WITHIN_M or #lanes < 2 or #lanes > MAX_LANES then return nil end
  local out, usable = {}, 0
  for i = 1, #lanes do
    local lane = lanes[i]
    if type(lane) ~= "table" or type(lane.valid) ~= "boolean" or type(lane.indications) ~= "table" then return nil end
    local arrows = {}
    for _, word in ipairs(lane.indications) do
      local a = word == "merge to left" and "slight left" or word == "merge to right" and "slight right" or ARROWS[word] and word or "straight"
      if #arrows < 3 then arrows[#arrows + 1] = a end
    end
    if #arrows == 0 then arrows[1] = "straight" end
    if lane.valid then usable = usable + 1 end
    out[i] = { use = lane.valid, arrows = arrows }
  end
  if usable == 0 or usable == #out then return nil end
  return out
end

-- ---- the route ----------------------------------------------------------------------------------------------------------------

-- The next stop before the destination, "Next stop: Cafe - 1.7 km", or nil. The planned route's legs run from its start through each
-- stop; how far along it the car is comes from what remains, and the legs already passed from how many stops are still ahead.
function M.nextStop(gps, isMetric)
  local remaining = number(gps.remaining)
  if not remaining or type(gps.waypoints) ~= "table" or type(gps.legs) ~= "table" then return nil end
  local passed = #gps.legs - 1 - #gps.waypoints
  if #gps.waypoints < 1 or #gps.legs < 2 or passed < 0 then return nil end
  local total, upTo = 0, 0
  for i, leg in ipairs(gps.legs) do
    local length = type(leg) == "table" and number(leg[1])
    if not length then return nil end
    total = total + length
    if i <= passed + 1 then upTo = upTo + length end
  end
  local away = math.max(0, upTo - (total - remaining))
  local first = gps.waypoints[1]
  local name = type(first) == "table" and text(first.name) or ("Stop " .. (passed + 1))
  return "Next stop: " .. name .. " \194\183 " .. M.formatDistance(away, isMetric)
end

-- The next maneuver of a plan: step, the one after it, how far off the next one is (m), and whether it is the route's very last
-- arrival (an earlier arrival is at a stop on the way). nil with no steps, or nothing left.
function M.upcoming(gps, plan)
  local remaining = number(gps.remaining)
  if not (plan and remaining and type(plan.steps) == "table" and number(plan.dist)) then return nil end
  local travelled = math.max(0, plan.dist - remaining)
  local step, after, last
  for _, s in ipairs(plan.steps) do
    if type(s) == "table" and number(s.offset) then
      if s.type ~= "depart" and s.offset >= travelled - STEP_PASSED_M then
        if not step then step = s elseif not after then after = s end
      end
      if s.type == "arrive" then last = s end
    end
  end
  if not step then return nil end
  return step, after, math.max(0, step.offset - travelled), step == last
end

-- What the app is to show, from BeamNG.Earth's gps() and the route's { dist, steps } (or nil).
function M.view(gps, plan, isMetric)
  local out = { show = true }
  local remaining = number(gps.remaining)
  do
    local step, after, away = M.upcoming(gps, plan)
    if step then
      out.arrow = M.arrow(step.type, step.modifier)
      out.distance = M.formatDistance(away, isMetric)
      out.text = M.words(step, after)
      local roundabout = step.type == "roundabout" or step.type == "rotary"
      if after and not (roundabout and after.type == "exit roundabout") and after.offset - step.offset <= THEN_WITHIN_M then
        local words = M.words(after)
        out["then"] = "then " .. words:sub(1, 1):lower() .. words:sub(2)
      end
      out.lanes = M.lanes(step.lanes, away)
    end
  end
  if not out.text and remaining then out.far = M.formatDistance(remaining, isMetric) .. " to your destination" end
  out.stop = M.nextStop(gps, isMetric)
  return out
end

-- The whole message for now: the view above, with the planning notice, or { show = false } with no route.
local function compose()
  local a = rawget(_G, "beamngEarth_api")
  if not a or call(a.inWorld) ~= true then return { show = false } end
  local gps = call(a.gps)
  if type(gps) ~= "table" then
    -- The panel hides at once, but what has been said and the words still waiting (the "turn left" after "In 100 metres") are
    -- kept through a short gap: one empty answer must not make the voice start the maneuver over, and drop its direction.
    missingSince = missingSince or clock
    if route and clock - missingSince < GONE_AFTER_S then return { show = false } end
    route, lastVersion, planUntil = nil, nil, 0
    voice.forget()
    return { show = false }
  end
  missingSince = nil
  local version = number(gps.routeVersion) or 0
  if clock >= planUntil then planUntil = 0 end
  local starting = planUntil == 0
  if gps.planning == true then
    planUntil, planAgain = clock + PLAN_SHOW_S, version > 0
  elseif planUntil == 0 and lastVersion and lastVersion > 0 and version > 0 and version ~= lastVersion then
    planUntil, planAgain = clock + PLAN_SHOW_S, true -- (planned again between two looks)
  end
  if starting and planUntil > 0 and planAgain then voice.rerouting() end
  lastVersion = version
  if version > 0 and (not route or route.version ~= version) then
    local r = call(a.gpsRoute) -- (a copy of the whole route: asked for only when the plan changes)
    route = type(r) == "table" and { version = version, dist = r.dist, steps = r.steps } or nil
  end
  local out = M.view(gps, route and route.version == version and route or nil, metric())
  if planUntil > clock then
    -- (the old route's next turn is no longer to be followed while a new one is made)
    out = { show = true, planning = planAgain and "Re-routing\226\128\166" or "Planning route\226\128\166", stop = out.stop }
  else
    local step, _, away, last = M.upcoming(gps, route and route.version == version and route or nil)
    if step then
      local pose = type(a.pose) == "function" and call(a.pose)
      voice.observe({ key = version .. ":" .. step.offset, step = step, away = away, last = last, metric = metric(),
                      speed = type(pose) == "table" and pose.speed or 0 })
    end
  end
  return out
end

-- A short text that changes when the message does (jsonEncode's key order is not promised, so the fields are walked in order).
local function keyOf(v)
  if type(v) ~= "table" then return tostring(v) end
  local names = {}
  for k in pairs(v) do names[#names + 1] = k end
  table.sort(names, function(a, b) return tostring(a) < tostring(b) end)
  local parts = {}
  for _, k in ipairs(names) do parts[#parts + 1] = tostring(k) .. "=" .. keyOf(v[k]) end
  return "{" .. table.concat(parts, ",") .. "}"
end

local function publish()
  local gh = rawget(_G, "guihooks")
  if not (gh and gh.trigger) then return end
  local message = compose()
  message.sound = voice.settings()
  local key = keyOf(message)
  if key == sentKey and clock - sentAt < RESEND_S then return end
  if pcall(gh.trigger, "ThrashDashDirections", message) then
    sentKey, sentAt, sends = key, clock, sends + 1
  end
end

-- ---- the app and the game ----------------------------------------------------------------------------------------------------

-- The app is on screen (said when it appears, and every few seconds while it is there).
function M.hello()
  if not helloAt then sentKey = nil end -- (a new one gets the present state at once)
  helloAt = clock
end

function M.bye()
  helloAt = nil
  voice.hush()
end

-- From the app's speaker button: "off" or a voice's id, and how loud (0.1 to 1). The app is told at once.
function M.setVoice(id)
  local ok = voice.setVoice(id, metric())
  sentKey, sinceUpdate = nil, UPDATE_S
  return ok
end

function M.setVolume(v)
  local ok = voice.setVolume(v, metric())
  sentKey, sinceUpdate = nil, UPDATE_S
  return ok
end

function M.onExtensionLoaded()
  voice.load()
end

function M.onUpdate(dtReal)
  local dt = tonumber(dtReal) or 0
  if dt <= 0 then return end
  clock = clock + dt
  sinceUpdate = sinceUpdate + dt
  if helloAt then pcall(voice.tick, clock) end -- (every frame, so two recordings join closely)
  if sinceUpdate < UPDATE_S then return end
  sinceUpdate = 0
  if not helloAt then return end
  if clock - helloAt > HELLO_S then
    helloAt = nil
    voice.hush()
    return
  end
  pcall(publish)
end

function M.status()
  return { app = helloAt ~= nil, sends = sends, voice = voice.status() }
end

return M
