import { api } from "../api.js";
import { h, s } from "../dom.js";
import { resolveUnit } from "../units.js";

// The heights along the GPS route set in BeamNG.Earth, drawn as a hill graph with the car's place on it, and the climbing still to
// come. The line itself comes from the relay once per plan of the route (GET /api/route/elevation); the car's place comes from what
// is left of the route. The heights are the terrain's under the route, so a bridge or a tunnel shows the ground, not the road.
export const spec = {
  label: "Route height profile",
  size: { w: 420, h: 220 },
  defaults: { showStats: true },
  props: {
    label: { type: "text", label: "Title", max: 20 },
    showStats: { type: "bool", label: "Show the height now, the climb ahead and the highest point ahead" },
  },
};

export const BOX = { w: 1000, h: 400 };
const PAD = 16; // keeps the top and bottom of the line inside the box
const MIN_SPAN_M = 40; // a flat route is drawn flat, not stretched into mountains
const RETRY_MS = 5000;
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The height at `at` metres along a profile [[m, height]...], between its points. */
export function heightAt(elev, at) {
  if (at <= elev[0][0]) return elev[0][1];
  for (let i = 1; i < elev.length; i++) {
    const [d, y] = elev[i];
    if (at <= d) {
      const [d0, y0] = elev[i - 1];
      return d === d0 ? y : y0 + ((y - y0) * (at - d0)) / (d - d0);
    }
  }
  return elev[elev.length - 1][1];
}

/** Metres: how much climbing is left from `at`, and the highest point from there on. */
export function ahead(elev, at) {
  let climb = 0;
  let before = heightAt(elev, at);
  let high = before;
  for (const [d, y] of elev) {
    if (d <= at) continue;
    if (y > before) climb += y - before;
    before = y;
    high = Math.max(high, y);
  }
  return { climb, high };
}

/**
 * What the widget shows, as plain data (so it can be tested without a browser). `profile` is the relay's answer, or null.
 * @returns {{state: "none"|"waiting"|"ok", message?: string, line?: string, area?: string, carX?: number, carY?: number,
 *            now?: string, climb?: string, high?: string, top?: string, bottom?: string}}
 */
export function profileView(profile, values, prefs) {
  if (values["geo.route.active"] !== true) return { state: "none", message: "No route set" };
  const elev = profile?.elev;
  const remaining = num(values["geo.route.remaining"]);
  if (!elev || elev.length < 2 || profile.version !== values["geo.route.version"] || !(profile.dist > 0)) return { state: "waiting", message: "No height data yet" };
  const length = elev[elev.length - 1][0];
  // (the car's progress is measured on the route's own length, the profile on its slightly different one: by the share driven)
  const share = remaining === null ? 0 : Math.max(0, Math.min(1, (profile.dist - remaining) / profile.dist));
  const at = share * length;
  const heights = elev.map((p) => p[1]);
  let low = Math.min(...heights);
  let top = Math.max(...heights);
  if (top - low < MIN_SPAN_M) {
    const middle = (top + low) / 2;
    [low, top] = [middle - MIN_SPAN_M / 2, middle + MIN_SPAN_M / 2];
  }
  const x = (d) => Math.round((d / length) * BOX.w * 10) / 10;
  const y = (v) => Math.round((BOX.h - PAD - ((v - low) / (top - low)) * (BOX.h - 2 * PAD)) * 10) / 10;
  const line = elev.map(([d, v], i) => `${i ? "L" : "M"}${x(d)} ${y(v)}`).join("");
  const miles = resolveUnit("distance", prefs ?? {}).unit === "mi";
  const height = (metres) => `${Math.round(miles ? metres * 3.28084 : metres)} ${miles ? "ft" : "m"}`;
  const here = heightAt(elev, at);
  const rest = ahead(elev, at);
  return {
    state: "ok",
    line,
    area: `${line}L${BOX.w} ${BOX.h}L0 ${BOX.h}Z`,
    carX: x(at),
    carY: y(here),
    now: height(here),
    climb: height(rest.climb),
    high: height(rest.high),
    top: height(Math.max(...heights)),
    bottom: height(Math.min(...heights)),
  };
}

export function create(def, ctx) {
  const root = h("div", "w w-elevation");
  if (ctx.skin) root.classList.add("w-skinned", `sk-${ctx.skin.id}`);
  h("div", "el-title", root, def.label || "Height profile");
  const body = h("div", "el-body", root);
  const svg = s("svg", { viewBox: `0 0 ${BOX.w} ${BOX.h}`, preserveAspectRatio: "none", class: "el-graph", "aria-hidden": "true" }, body);
  const clipId = `el-done-${Math.random().toString(36).slice(2, 9)}`;
  const clip = s("clipPath", { id: clipId }, s("defs", {}, svg));
  const clipRect = s("rect", { x: 0, y: 0, width: 0, height: BOX.h }, clip);
  const area = s("path", { class: "el-area" }, svg);
  const done = s("path", { class: "el-done", "clip-path": `url(#${clipId})` }, svg);
  const line = s("path", { class: "el-line" }, svg);
  const car = s("line", { class: "el-car", y1: 0, y2: BOX.h }, svg);
  const dot = h("div", "el-dot", body); // (a round dot whatever shape the box is: the graph itself is stretched to fit)
  const top = h("span", "el-top", body, "");
  const bottom = h("span", "el-bottom", body, "");
  const message = h("div", "el-message", body, "");
  const stats = def.showStats === false ? null : h("div", "el-stats", root);
  const figure = {};
  if (stats) {
    for (const [key, label] of [["now", "Height"], ["climb", "Climb ahead"], ["high", "Highest ahead"]]) {
      const cell = h("div", "el-stat", stats);
      h("span", "el-label", cell, label);
      figure[key] = h("span", "el-value", cell, "--");
    }
  }

  let profile = null;
  let asking = false;
  let askedAt = 0;
  let askedFor = null;
  let drawn = "";

  async function fetchProfile(version) {
    asking = true;
    askedAt = Date.now();
    askedFor = version;
    try {
      const got = await api.getElevation();
      if (got?.elev) profile = got;
    } catch {
      // the relay is away or restarting: it is asked again shortly
    } finally {
      asking = false;
    }
  }

  return {
    el: root,
    update(values) {
      const version = values["geo.route.version"];
      if (values["geo.route.active"] === true && version > 0 && profile?.version !== version && !asking && (askedFor !== version || Date.now() - askedAt >= RETRY_MS)) fetchProfile(version);
      const v = profileView(profile, values, ctx.prefs);
      const ok = v.state === "ok";
      root.classList.toggle("missing", !ok);
      const key = ok ? `${v.line.length}:${v.line.slice(0, 80)}:${v.carX}:${v.now}:${v.climb}:${v.high}` : v.message;
      if (key === drawn) return;
      drawn = key;
      message.textContent = ok ? "" : v.message;
      message.hidden = ok;
      dot.hidden = !ok;
      area.setAttribute("d", ok ? v.area : "");
      done.setAttribute("d", ok ? v.area : "");
      line.setAttribute("d", ok ? v.line : "");
      car.style.display = ok ? "" : "none";
      top.textContent = ok ? v.top : "";
      bottom.textContent = ok ? v.bottom : "";
      if (ok) {
        clipRect.setAttribute("width", v.carX);
        car.setAttribute("x1", v.carX);
        car.setAttribute("x2", v.carX);
        dot.style.left = `${(v.carX / BOX.w) * 100}%`;
        dot.style.top = `${(v.carY / BOX.h) * 100}%`;
      }
      for (const k of Object.keys(figure)) figure[k].textContent = ok ? v[k] : "--";
    },
  };
}
