// Thin client for the relay's REST API. Writes carry X-ThrashDash, which the relay requires: a header
// that only pages served by the relay itself can attach (see relay/thrashdash/api.py).

async function call(method, path, body, extra = {}) {
  const init = { method, headers: { "X-ThrashDash": "1" }, ...extra };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path, init);
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* error pages may not be JSON */
  }
  if (!res.ok) throw new Error((data && data.error) || `${method} ${path} failed (${res.status})`);
  return data;
}

export const api = {
  listLayouts: () => call("GET", "/api/layouts").then((d) => d.layouts),
  getLayout: (id) => call("GET", `/api/layouts/${encodeURIComponent(id)}`),
  createLayout: (layout) => call("POST", "/api/layouts", layout),
  saveLayout: (id, layout) => call("PUT", `/api/layouts/${encodeURIComponent(id)}`, layout),
  deleteLayout: (id) => call("DELETE", `/api/layouts/${encodeURIComponent(id)}`),
  resetTrip: (name) => call("POST", `/api/trips/${encodeURIComponent(name)}/reset`),
  /** This window reports itself to the relay (see windowState.js). */
  /** Every remembered window: {windows: {id: {kind, dashboard, width, height, x, y, ...}}, live: [ids]}. */
  listWindows: () => call("GET", "/api/windows"),
  putWindow: (id, report) => call("PUT", `/api/windows/${encodeURIComponent(id)}`, report),
  /** This window was closed. `keepalive` lets the request finish while the page is going away. */
  forgetWindow: (id, stamp) => call("DELETE", `/api/windows/${encodeURIComponent(id)}?t=${encodeURIComponent(stamp)}`, undefined, { keepalive: true }),
  /** The PIN devices on the network must enter ({set, pin}); only this computer may read it. */
  getLanPin: () => call("GET", "/api/lan/pin"),
  setLanPin: (pin) => call("PUT", "/api/lan/pin", { pin }),
  /** A single-use token for the QR code, so scanning it signs a phone in without typing the PIN. */
  lanToken: () => call("POST", "/api/lan/token", {}),
  /** The trip log (BeamNG.Earth): {enabled, status, trips}, one trip in full, and the two changes the Trips page can make. */
  listTrips: () => call("GET", "/api/triplog"),
  /** Every trip's thinned route, with what the all-trips filters need. */
  /** Saved configs (sets of windows, the map window included): {active, open, changed, configs: [{id, name, windows}]}. Save as is
   *  createConfig, Save is saveConfig (overwrites with the windows open now), picking is activateConfig (also opens its windows). */
  listConfigs: () => call("GET", "/api/configs"),
  createConfig: (name) => call("POST", "/api/configs", { name }),
  saveConfig: (id) => call("PUT", `/api/configs/${encodeURIComponent(id)}`, {}),
  activateConfig: (id) => call("PUT", "/api/configs/active", { id }),
  deleteConfig: (id) => call("DELETE", `/api/configs/${encodeURIComponent(id)}`),
  /** Quit ThrashDash (this computer only): the relay stops, and its windows close with it unless that is switched off. */
  quit: () => call("POST", "/api/quit", {}),
  /** A popup now, to the game and the dashboard windows: {ok, game}. */
  testPopup: () => call("POST", "/api/triplog/test-popup", {}),
  listRoutes: () => call("GET", "/api/triplog/routes"),
  /** The GPS route now: {active, name, remaining, eta, off, version, points, dest, waypoints, game}. */
  getRoute: () => call("GET", "/api/route"),
  /** The height profile of the route being driven: {active, version, dist, elev: [[m along, m up]...]}. */
  getElevation: () => call("GET", "/api/route/elevation"),
  /** Ask the game to set the route through these stops ([{lat, lon, name?}], the last the destination). Rejects with the game's reason. */
  setRoute: (stops) => call("POST", "/api/route", { stops }),
  clearRoute: () => call("DELETE", "/api/route"),
  /** Filling stations and chargers near the car: {places: [{name, kind, lat, lon, metres}], done}. Rejects with why not. */
  findFuel: () => call("POST", "/api/route/fuel"),
  listDestinations: () => call("GET", "/api/destinations"),
  saveDestination: (name, lat, lon) => call("POST", "/api/destinations", { name, lat, lon }),
  deleteDestination: (id) => call("DELETE", `/api/destinations/${encodeURIComponent(id)}`),
  /** Lap timing circuits: the lines, how many laps each has had, and each vehicle's best. */
  listCircuits: () => call("GET", "/api/circuits"),
  createCircuit: (circuit) => call("POST", "/api/circuits", circuit),
  saveCircuit: (id, circuit) => call("PUT", `/api/circuits/${encodeURIComponent(id)}`, circuit),
  deleteCircuit: (id) => call("DELETE", `/api/circuits/${encodeURIComponent(id)}`),
  circuitLaps: (id) => call("GET", `/api/circuits/${encodeURIComponent(id)}/laps`),
  clearCircuitLaps: (id) => call("DELETE", `/api/circuits/${encodeURIComponent(id)}/laps`),
  /** What a trip has gained since `after` seconds into it: {points, info, events, end} (for following a trip being driven). */
  liveTrip: (id, after) => call("GET", `/api/triplog/${encodeURIComponent(id)}/live?after=${encodeURIComponent(after)}`),
  getTrip: (id) => call("GET", `/api/triplog/${encodeURIComponent(id)}`),
  renameTrip: (id, name) => call("PATCH", `/api/triplog/${encodeURIComponent(id)}`, { name }),
  /** What the "start BeamNG.Earth" setting would start (the given text, or the saved setting): {configured, chosen, message, running}. */
  earthInfo: (path) => call("GET", `/api/earth${path === undefined ? "" : `?path=${encodeURIComponent(path)}`}`),
  noteWaypoint: (id, t, text) => call("PATCH", `/api/triplog/${encodeURIComponent(id)}`, { note: { t, text } }),
  /** Set the fuel price a trip is costed at ({liquid, electric, currency}); null takes it away. */
  priceTrip: (id, price) => call("PATCH", `/api/triplog/${encodeURIComponent(id)}`, { price }),
  /** Set a trip's tags (the whole list). */
  tagTrip: (id, tags) => call("PATCH", `/api/triplog/${encodeURIComponent(id)}`, { tags }),
  starTrip: (id, starred) => call("PATCH", `/api/triplog/${encodeURIComponent(id)}`, { starred }),
  /** Make one trip of two (the earlier first), cut a trip in two `at` seconds into it, and back up and restore every trip. */
  joinOptions: (id) => call("GET", `/api/triplog/${encodeURIComponent(id)}/joins`),
  joinTrips: (first, second, force = false) => call("POST", "/api/triplog/join", force ? { first, second, force: true } : { first, second }),
  cutTrip: (id, at) => call("POST", `/api/triplog/${encodeURIComponent(id)}/cut`, { at }),
  importGpx: (file) => call("POST", "/api/triplog/import", undefined, { body: file, headers: { "X-ThrashDash": "1", "Content-Type": "application/gpx+xml" } }),
  restoreTrips: (zip) => call("POST", "/api/triplog/restore", undefined, { body: zip, headers: { "X-ThrashDash": "1", "Content-Type": "application/zip" } }),
  deleteTrip: (id) => call("DELETE", `/api/triplog/${encodeURIComponent(id)}`),
  getClient: () => call("GET", "/api/client"),
  getSettings: () => call("GET", "/api/settings"),
  saveSettings: (patch) => call("PUT", "/api/settings", patch),
};
