import { h } from "../dom.js";
import { resolveUnit } from "../units.js";
import { keepFitting } from "./fit.js";

// The weather where the car is, as BeamNG.Earth has it (the geo.wx.* channels, kept by the relay): what it is doing, the temperature,
// the wind, rain or snow, and how far you can see. Before there is a report it says so and dims.
export const spec = {
  label: "Weather",
  size: { w: 260, h: 260 },
  defaults: { showWind: true, showRain: true, showVisibility: true },
  props: {
    label: { type: "text", label: "Title", max: 20 },
    showWind: { type: "bool", label: "Show the wind" },
    showRain: { type: "bool", label: "Show rain or snow" },
    showVisibility: { type: "bool", label: "Show how far you can see" },
  },
};

const MISSING = "--";
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// The weather codes of the World Meteorological Organisation, as weather services report them: [words, symbol].
const CODES = [
  [[0], "Clear", "\u2600"], [[1], "Mainly clear", "\u2600"], [[2], "Partly cloudy", "\u26c5"], [[3], "Overcast", "\u2601"],
  [[45, 48], "Fog", "\u2592"], [[51, 53, 55], "Drizzle", "\u2602"], [[56, 57], "Freezing drizzle", "\u2744"],
  [[61], "Light rain", "\u2602"], [[63], "Rain", "\u2614"], [[65], "Heavy rain", "\u2614"], [[66, 67], "Freezing rain", "\u2744"],
  [[71], "Light snow", "\u2744"], [[73], "Snow", "\u2744"], [[75], "Heavy snow", "\u2744"], [[77], "Snow grains", "\u2744"],
  [[80, 81], "Rain showers", "\u2602"], [[82], "Heavy showers", "\u2614"], [[85, 86], "Snow showers", "\u2744"],
  [[95], "Thunderstorm", "\u26a1"], [[96, 99], "Thunderstorm with hail", "\u26a1"],
];

/** {words, symbol} for a weather code, or null for one that is not known. */
export function weatherKind(code) {
  const found = CODES.find(([codes]) => codes.includes(code));
  return found ? { words: found[1], symbol: found[2] } : null;
}

const places = (value) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

/** What the widget shows, as plain data (so it can be tested without a browser). */
export function weatherView(values, prefs) {
  const temp = num(values["geo.wx.temp"]);
  const wind = num(values["geo.wx.wind"]);
  const gust = num(values["geo.wx.gust"]);
  const rain = num(values["geo.wx.rain"]);
  const snow = num(values["geo.wx.snow"]);
  const visibility = num(values["geo.wx.visibility"]);
  const kind = weatherKind(values["geo.wx.code"]);
  const degrees = resolveUnit("temp", prefs ?? {});
  const speed = resolveUnit("speed", prefs ?? {});
  const distance = resolveUnit("distance", prefs ?? {});
  const miles = distance.unit === "mi";
  const known = temp !== null || kind !== null;

  let windText = MISSING;
  if (wind !== null) {
    windText = `${Math.round(speed.convert(wind))} ${speed.label}`;
    if (gust !== null && gust > wind + 1) windText += `, gusts ${Math.round(speed.convert(gust))}`;
  }
  // Snow is told in centimetres of snow, rain in millimetres of water; with miles, both in inches.
  let falling = MISSING;
  let fallingLabel = "Rain";
  if (snow !== null && snow > 0) {
    fallingLabel = "Snow";
    falling = miles ? `${(snow / 2.54).toFixed(1)} in/h` : `${places(snow)} cm/h`;
  } else if (rain !== null) {
    falling = rain <= 0 ? "None" : miles ? `${(rain / 25.4).toFixed(2)} in/h` : `${places(rain)} mm/h`;
  }
  return {
    known,
    temp: temp === null ? MISSING : `${Math.round(degrees.convert(temp))} ${degrees.label}`,
    words: kind?.words ?? (known ? "" : "No weather yet"),
    symbol: kind?.symbol ?? "",
    wind: windText,
    fallingLabel,
    falling,
    visibility: visibility === null ? MISSING : `${places(distance.convert(visibility))} ${distance.label}`,
  };
}

export function create(def, ctx) {
  const root = h("div", "w w-weather");
  if (ctx.skin) root.classList.add("w-skinned", `sk-${ctx.skin.id}`);
  h("div", "wx-title", root, def.label || "Weather");
  const head = h("div", "wx-head", root);
  const symbol = h("span", "wx-symbol", head, "");
  const temp = h("span", "wx-temp", head, MISSING);
  const words = h("div", "wx-words", root, "");
  const rows = {};
  const row = (key, label) => {
    const el = h("div", "wx-row", root);
    rows[`${key}Label`] = h("span", "wx-label", el, label);
    rows[key] = h("span", "wx-value", el, MISSING);
  };
  if (def.showWind !== false) row("wind", "Wind");
  if (def.showRain !== false) row("falling", "Rain");
  if (def.showVisibility !== false) row("visibility", "Visibility");
  const last = new Map();
  const set = (el, text) => {
    if (el && last.get(el) !== text) {
      el.textContent = text;
      last.set(el, text);
    }
  };
  const refit = keepFitting(root);
  return {
    el: root,
    update(values) {
      const v = weatherView(values, ctx.prefs);
      root.classList.toggle("missing", !v.known);
      set(symbol, v.symbol);
      set(temp, v.temp);
      set(words, v.words);
      set(rows.wind, v.wind);
      set(rows.fallingLabel, v.fallingLabel);
      set(rows.falling, v.falling);
      set(rows.visibility, v.visibility);
      refit();
    },
  };
}
