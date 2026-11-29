-- ThrashDash spoken directions: when to speak, what to say, and playing it. Used by directions.lua (which feeds it the route's next
-- maneuver) and set from the "ThrashDash: Directions" app (which voice, how loud, or off).
--
-- A prompt is one or two short recordings played one after the other ("In three hundred metres," then "Turn left."). The recordings
-- are in art/sound/thrashdash/<voice>/ and their lengths in voicedata.lua, both written by tools/make_voices.py. A maneuver is
-- spoken on the way in at about 800 m (only when driving fast), 300 m and 100 m, and again at it. One of these is left out when the
-- next would follow at once (a turn that comes close behind another is said only at 100 m or at it). The voice is off until chosen in the app, and the
-- choice is kept in the game's settings folder. The directions app does the playing (a "ThrashDashVoice" hook names each recording):
-- sounds played through the game's own audio are muffled in the in-car view, whichever channel, while the app's are not (tried in
-- the game). So the game's Master volume is applied here, times the volume chosen in the app.

local data = require("thrashdash/voicedata")

local M = {}

local SETTINGS = "settings/thrashdashVoice.json"
local FOLDER = "/art/sound/thrashdash/"
local GAP_S = 0.08 -- between two recordings of a prompt (and before the next prompt)
local FAST_MS = 22 -- faster than this (about 80 km/h) the first prompt comes earlier
local FAR_M, MIDDLE_M, CLOSE_M = 800, 300, 100 -- the prompts on the way in
local CLOSE_LEAD_S = 0.6 -- the close one starts a moment early: the words take time to say, and at speed that is some way
local CLOSE_LEAST_M = 65 -- first seen nearer than this, it is too late to say "in 100 metres"
local NOW_S = 1.5 -- the last prompt comes about this long before the maneuver...
local NOW_MIN_M, NOW_MAX_M = 28, 45 -- ...but no nearer or farther than this
local NOW_AFTER_S = 1.0 -- and is left out when the one before has only just finished (at speed: it would repeat it, late)
local ARRIVE_MIN_M = 50 -- (BeamNG.Earth ends a route about 30 m short of the very end: speak before that)
local METRIC = { { 100, "m100" }, { 200, "m200" }, { 300, "m300" }, { 400, "m400" }, { 500, "m500" }, { 600, "m600" }, { 800, "m800" } }
local IMPERIAL = { { 61, "f200" }, { 91, "f300" }, { 152, "f500" }, { 213, "f700" }, { 305, "f1000" }, { 402, "mi025" }, { 805, "mi050" } }

local voices = {}
for _, v in ipairs(data.voices) do voices[v.id] = v end

local DEFAULT_VOLUME = 0.6
local chosen, volume = "off", DEFAULT_VOLUME
local queue = {} -- recordings still to play
local busyUntil, now = 0, 0
local sampling = false -- the sample just asked for is still being heard: no prompt cuts it short
local said = {} -- per maneuver: which of its prompts have had their turn: { far, middle, close, now }
local played = 0

local function number(v)
  if type(v) == "number" and v == v and v > -math.huge and v < math.huge then return v end
  return nil
end

-- A line in beamng.log for each recording played, and for words dropped before they were said (and why), so a drive can be checked.
local function note(text)
  local write = rawget(_G, "log")
  if write then pcall(write, "I", "thrashdash_voice", text) end
end

local function drop(why)
  if #queue > 0 then note("dropped " .. table.concat(queue, " ") .. " (" .. why .. ")") end
  queue = {}
end

function M.settings()
  return { voice = chosen, volume = volume, voices = data.voices }
end

local function save()
  local write = rawget(_G, "jsonWriteFile")
  if write then pcall(write, SETTINGS, { voice = chosen, level = volume }, true) end
end

local function clampVolume(v)
  return math.floor(math.max(0.1, math.min(1, v)) * 10 + 0.5) / 10
end

function M.load()
  local read = rawget(_G, "jsonReadFile")
  local ok, saved = pcall(function() return read and read(SETTINGS) end)
  if ok and type(saved) == "table" then
    if saved.voice == "off" or voices[saved.voice] then chosen = saved.voice end
    -- ("level": an earlier version's "volume" meant something much quieter, so it is not taken over)
    if number(saved.level) then volume = clampVolume(saved.level) end
  end
end

-- Forget what is waiting to be said (a new voice, a re-route, the app gone).
function M.hush()
  drop("hushed: the app went or the voice changed")
  sampling = false
end

-- Say these recordings after whatever is playing now; anything still waiting is out of date and is dropped.
function M.say(clips)
  if chosen == "off" then return end
  drop("newer words: " .. table.concat(clips, " "))
  sampling = false
  for _, clip in ipairs(clips) do
    if data.clips[chosen][clip] then queue[#queue + 1] = clip end
  end
end

-- "In three hundred metres, turn left", so voices and volumes can be compared in the game.
function M.sample(isMetric)
  M.say({ isMetric and "m300" or "f1000", "turn_left" })
  sampling = chosen ~= "off"
end

function M.setVoice(id, isMetric)
  if id ~= "off" and not voices[id] then return false end
  chosen = id
  M.hush()
  save()
  M.sample(isMetric)
  return true
end

function M.setVolume(v, isMetric)
  if not number(v) then return false end
  volume = clampVolume(v)
  save()
  M.sample(isMetric)
  return true
end

-- How loud the app is to play, 0..1: the game's Master volume times the chosen volume, squared so that each step of the app's
-- control sounds about equally large.
function M.level()
  local st = rawget(_G, "settings")
  local ok, master = pcall(function() return st.getValue("AudioMasterVol") end)
  master = ok and number(master) or 1
  return math.floor(volume * volume * math.max(0, math.min(1, master)) * 1000 + 0.5) / 1000
end

-- Play the next waiting recording once the one before has finished. `clock`: seconds, rising.
function M.tick(clock)
  now = clock
  if #queue == 0 or clock < busyUntil or chosen == "off" then return end
  local clip = table.remove(queue, 1)
  local gh = rawget(_G, "guihooks")
  if gh and gh.trigger and pcall(gh.trigger, "ThrashDashVoice", { src = FOLDER .. chosen .. "/" .. clip .. ".ogg", volume = M.level() }) then
    played = played + 1
    busyUntil = clock + data.clips[chosen][clip] + GAP_S
    note("said " .. clip)
  end
end

-- ---- what to say ----------------------------------------------------------------------------------------------------------------

local function side(modifier)
  if type(modifier) ~= "string" then return nil end
  if modifier:find("left", 1, true) then return "left" end
  if modifier:find("right", 1, true) then return "right" end
  return nil
end

local function sided(stem, way) return way and (stem .. "_" .. way) or stem end

-- The words for a maneuver as a recording's name, or nil for one not worth saying (carrying straight on, a road changing its name).
-- `last`: whether an arrival is at the destination rather than at a stop on the way.
function M.phrase(step, last)
  if type(step) ~= "table" then return nil end
  local kind, modifier = step.type, step.modifier
  local way = side(modifier)
  if kind == "arrive" then return sided(last and "dest" or "stop", way) end
  if kind == "roundabout" or kind == "rotary" then
    local exit = number(step.exit)
    return (exit and exit >= 1 and exit <= 8 and exit == math.floor(exit)) and ("round" .. exit) or "round"
  end
  if kind == "exit roundabout" or kind == "depart" then return nil end
  if modifier == "uturn" then return "uturn" end
  if kind == "turn" then
    if modifier == "straight" then return nil end
    if way and modifier:find("^slight") then return "bear_" .. way end
    if way and modifier:find("^sharp") then return "sharp_" .. way end
    return way and ("turn_" .. way) or "turn"
  end
  if kind == "fork" then return way and ("fork_" .. way) or "fork_straight" end
  if kind == "end of road" then return way and ("end_" .. way) or "turn" end
  if kind == "merge" then return sided("merge", way) end
  if kind == "on ramp" then return sided("ramp", way) end
  if kind == "off ramp" then return sided("exit", way) end
  return nil
end

-- The "In ..." recording nearest to a distance.
function M.distance(metres, isMetric)
  local list = isMetric and METRIC or IMPERIAL
  local best = list[1]
  for _, item in ipairs(list) do
    if math.abs(item[1] - metres) < math.abs(best[1] - metres) then best = item end
  end
  return best[2]
end

-- Look at the next maneuver and speak if it is time. `m`: { key (one per maneuver of a plan), step, away (m), speed (m/s), last, metric }.
function M.observe(m)
  if chosen == "off" then return end
  if sampling then
    if #queue > 0 or now < busyUntil then return end
    sampling = false
  end
  local away, speed = number(m.away), number(m.speed) or 0
  local phrase = away and M.phrase(m.step, m.last)
  if not phrase then return end
  local done = said[m.key]
  if not done then
    done = {}
    said[m.key] = done
  end
  local near = math.max(NOW_MIN_M, math.min(NOW_MAX_M, speed * NOW_S))
  local arriving = m.step.type == "arrive"
  if arriving then near = math.max(near, ARRIVE_MIN_M) end
  if away <= near then
    if not done.now then
      done.now, done.close, done.middle, done.far = true, true, true, true
      -- (an arrival's last words differ from the ones before, so they are not a repeat)
      if arriving or now >= (done.closeEnds or -1000) + NOW_AFTER_S then M.say({ arriving and (m.last and "arrive_dest" or "arrive_stop") or phrase }) end
    end
    return
  end
  -- The prompt for the stretch the car is on now (the nearest the maneuver that applies). It has its turn once: it is said unless
  -- the next prompt would follow almost at once, and the farther ones are not said after it.
  local stage, enough
  if away <= CLOSE_M + speed * CLOSE_LEAD_S then
    stage, enough = "close", math.max(near + 20, CLOSE_LEAST_M)
  elseif away <= MIDDLE_M then
    stage, enough = "middle", CLOSE_M + math.max(60, speed * 4)
  elseif away <= FAR_M and speed > FAST_MS then
    stage, enough = "far", MIDDLE_M + math.max(100, speed * 5)
  end
  if not stage or done[stage] then return end
  done[stage], done.far = true, true
  if stage ~= "far" then done.middle = true end
  if away >= enough then
    local clips = { M.distance(away, m.metric), phrase }
    M.say(clips)
    if stage == "close" then -- (when its words will have been said)
      done.closeEnds = math.max(now, busyUntil)
      for _, clip in ipairs(clips) do done.closeEnds = done.closeEnds + (data.clips[chosen][clip] or 0) + GAP_S end
    end
  end
end

-- A new plan for the route has started to be made after a wrong turn.
function M.rerouting()
  said = {}
  M.say({ "reroute" })
end

-- The route is gone: what was said belongs to it.
function M.forget()
  said = {}
  if not sampling then drop("the route is gone") end -- (a sample asked for with no route set is still heard)
end

function M.status()
  return { voice = chosen, volume = volume, waiting = #queue, played = played }
end

return M
