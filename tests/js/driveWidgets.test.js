import assert from "node:assert/strict";
import test from "node:test";

import { buildPrefs } from "../../web/js/units.js";
import { specs } from "../../web/js/widgets/index.js";
import { BOX, ahead, heightAt, profileView } from "../../web/js/widgets/elevation.js";
import { shrink } from "../../web/js/widgets/fit.js";
import { LANES_WITHIN_M, laneView, nextTurn } from "../../web/js/widgets/route.js";
import { weatherKind, weatherView } from "../../web/js/widgets/weather.js";
import { sanitizeLayout } from "../../web/js/layoutSchema.js";

const km = buildPrefs({}, "");
const imperial = buildPrefs({ speed: "mph", temp: "f", distance: "mi" }, "");
const WX = { "geo.wx.code": 61, "geo.wx.temp": 14.4, "geo.wx.wind": 5, "geo.wx.gust": 10, "geo.wx.rain": 1.44, "geo.wx.snow": 0, "geo.wx.visibility": 18000 };

test("the weather in words and figures, in the person's units", () => {
  assert.deepEqual(weatherView(WX, km), { known: true, temp: "14 \u00b0C", words: "Light rain", symbol: "\u2602", wind: "18 km/h, gusts 36", fallingLabel: "Rain", falling: "1.4 mm/h", visibility: "18 km" });
  const v = weatherView(WX, imperial);
  assert.deepEqual([v.temp, v.wind, v.falling, v.visibility], ["58 \u00b0F", "11 mph, gusts 22", "0.06 in/h", "11 mi"]);
});

test("snow takes the rain's place, calm gusts are not mentioned, and dry weather says none", () => {
  const snow = weatherView({ ...WX, "geo.wx.code": 73, "geo.wx.snow": 2.54 }, km);
  assert.deepEqual([snow.fallingLabel, snow.falling, snow.words], ["Snow", "2.5 cm/h", "Snow"]);
  assert.equal(weatherView({ ...WX, "geo.wx.snow": 2.54 }, imperial).falling, "1.0 in/h");
  const calm = weatherView({ ...WX, "geo.wx.gust": 5.5, "geo.wx.rain": 0 }, km);
  assert.deepEqual([calm.wind, calm.falling], ["18 km/h", "None"]);
});

test("with no report the weather says so, and an unknown code has no words", () => {
  const none = weatherView({}, km);
  assert.deepEqual([none.known, none.temp, none.words, none.wind, none.falling, none.visibility], [false, "--", "No weather yet", "--", "--", "--"]);
  assert.equal(weatherView({ "geo.wx.temp": 3, "geo.wx.code": 42 }, km).words, "");
  assert.equal(weatherKind(95).words, "Thunderstorm");
  assert.equal(weatherKind(undefined), null);
});

const ELEV = [[0, 10], [100, 30], [200, 20], [300, 60], [400, 40]];

test("heights between the points, and the climbing still to come", () => {
  assert.equal(heightAt(ELEV, -5), 10);
  assert.equal(heightAt(ELEV, 50), 20);
  assert.equal(heightAt(ELEV, 999), 40);
  assert.deepEqual(ahead(ELEV, 0), { climb: 60, high: 60 });
  assert.deepEqual(ahead(ELEV, 150), { climb: 40, high: 60 });
  assert.deepEqual(ahead(ELEV, 350), { climb: 0, high: 50 });
});

const profile = { version: 3, dist: 800, elev: ELEV };
const driving = (remaining, extra = {}) => ({ "geo.route.active": true, "geo.route.version": 3, "geo.route.remaining": remaining, ...extra });

test("the car is placed on the profile by the share of the route driven", () => {
  const v = profileView(profile, driving(600), km); // a quarter of the way: 100 m along the profile
  assert.equal(v.state, "ok");
  assert.deepEqual([v.carX, v.now, v.climb, v.high, v.top, v.bottom], [BOX.w / 4, "30 m", "40 m", "60 m", "60 m", "10 m"]);
  assert.ok(v.carY > 0 && v.carY < BOX.h);
  assert.ok(v.line.startsWith("M0 ") && v.area.endsWith(`L${BOX.w} ${BOX.h}L0 ${BOX.h}Z`));
  assert.equal(profileView(profile, driving(5000), km).carX, 0); // (more left than the route is long: at the start)
  assert.equal(profileView(profile, driving(-1), km).carX, BOX.w);
  assert.equal(profileView(profile, driving(600), imperial).now, "98 ft");
});

test("a flat route is drawn flat, and one with no data says why", () => {
  const flat = profileView({ version: 3, dist: 100, elev: [[0, 5], [100, 7]] }, driving(100), km);
  const ys = [...flat.line.matchAll(/ (\d+(\.\d+)?)/g)].map((m) => Number(m[1]));
  assert.ok(Math.abs(ys[0] - ys[1]) < BOX.h / 10, String(ys));
  assert.deepEqual(profileView(profile, {}, km), { state: "none", message: "No route set" });
  assert.equal(profileView(null, driving(100), km).state, "waiting");
  assert.equal(profileView(profile, { ...driving(100), "geo.route.version": 4 }, km).state, "waiting"); // (re-planned: the old hills are wrong)
});

test("lanes are shown near the turn, when some are better than others", () => {
  assert.deepEqual(laneView("+left|+left;straight|-straight|-", 300), [{ use: true, arrows: "\u21b0" }, { use: true, arrows: "\u21b0\u2191" }, { use: false, arrows: "\u2191" }, { use: false, arrows: "\u2191" }]);
  assert.equal(laneView("-merge to left|+slight right", 100)[0].arrows, "\u2196");
  assert.equal(laneView("+left|-right", LANES_WITHIN_M + 1), null);
  for (const nothing of ["+left", "+left|+right", "-left|-right", undefined, 5]) assert.equal(laneView(nothing, 100), null, String(nothing));
  assert.equal(laneView("+left|-right", undefined), null);
  const next = nextTurn({ "geo.route.next.type": "turn", "geo.route.next.modifier": "left", "geo.route.next.distance": 200, "geo.route.next.lanes": "+left|-straight" }, km);
  assert.equal(next.lanes.length, 2);
});

test("both new widgets can be put on a dashboard, with their settings", () => {
  assert.ok(specs.weather && specs.elevation);
  assert.equal(specs.route.defaults.showLanes, true);
  const { layout } = sanitizeLayout({ format: 1, name: "x", width: 800, height: 400, widgets: [
    { id: "w", type: "weather", x: 0, y: 0, w: 260, h: 260, showWind: false },
    { id: "e", type: "elevation", x: 300, y: 0, w: 420, h: 220 }] }, specs);
  assert.deepEqual(layout.widgets.map((w) => w.type), ["weather", "elevation"]);
  assert.equal(layout.widgets[0].showWind, false);
});

test("a crowded panel shrinks its text only when it has to, and never to nothing", () => {
  assert.equal(shrink(1, 300, 320), 1);
  assert.equal(shrink(1, 320, 320), 1);
  assert.equal(shrink(1, 400, 320), 0.784);
  assert.equal(shrink(0.784, 330, 320), 0.745);
  assert.equal(shrink(1, 5000, 100), 0.4);
  assert.equal(shrink(1, 100, 0), 1); // (not on the page yet)
});
