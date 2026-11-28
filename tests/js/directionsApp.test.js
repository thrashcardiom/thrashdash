// The "ThrashDash: Directions" game app (mod/ui/modules/apps/ThrashDashDirections/app.js), against a stand-in for the little of the
// game's UI and the page it uses.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const APP = "mod/ui/modules/apps/ThrashDashDirections";

class Node {
  constructor(tag) {
    Object.assign(this, { tag, attrs: {}, style: {}, children: [], textContent: "", handlers: {} });
  }
  addEventListener(name, f) { this.handlers[name] = f; }
  click() { this.handlers.click(); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { this.children.splice(this.children.indexOf(c), 1); }
  get firstChild() { return this.children[0] ?? null; }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
}

function open() {
  let factory;
  let directive;
  const calls = [];
  const timers = [];
  const sounds = [];
  let refuse = null;
  class Audio {
    constructor(src) { Object.assign(this, { src, volume: 1, currentTime: 5, plays: 0 }); sounds.push(this); }
    play() { this.plays++; return { then: (ok, no) => (refuse ? no({ name: refuse }) : ok()) }; }
  }
  const context = {
    Audio,
    angular: { module: () => ({ directive: (name, parts) => { directive = name; factory = parts[parts.length - 1]; } }) },
    document: { createElementNS: (ns, tag) => new Node(tag), createElement: (tag) => new Node(tag) },
    bngApi: { engineLua: (c) => calls.push(c) },
    setInterval: (f) => timers.push(f),
    clearInterval: () => { timers.length = 0; },
  };
  vm.runInNewContext(readFileSync(`${APP}/app.js`, "utf8"), context);
  const host = new Node("div");
  const on = {};
  factory().link({ $on: (name, f) => (on[name] = f) }, [host]);
  const svg = host.children[0];
  return {
    directive, calls, timers, svg, sounds,
    play: (sound) => on.ThrashDashVoice({}, sound),
    refuse: (name) => { refuse = name; },
    send: (data) => on.ThrashDashDirections({}, data),
    destroy: () => on.$destroy(),
    texts: () => svg.all().filter((n) => n.tag === "text").map((n) => n.textContent),
    find: (attr) => svg.all().filter((n) => attr in n.attrs),
    toggle: () => host.children[1],
    menu: () => host.children[2],
    items: () => host.children[2].all().filter((n) => n.tag === "button"),
    soundIcon: () => host.children[1].all().find((n) => "data-sound" in n.attrs)?.attrs["data-sound"],
  };
}

const TURN = { show: true, arrow: "left", distance: "360 m", text: "Turn left onto Oriental Parade", then: "then turn right", stop: "Next stop: Cafe",
  lanes: [{ use: true, arrows: ["left"] }, { use: false, arrows: ["straight", "slight right"] }] };

test("the app's settings name the directive it defines", () => {
  const app = JSON.parse(readFileSync(`${APP}/app.json`, "utf8"));
  const a = open();
  assert.equal(a.directive, "thrashdashDirections");
  assert.equal(app.directive, a.directive);
  assert.equal(app.appName, a.directive);
  assert.equal(app.domElement, "<thrashdash-directions></thrashdash-directions>");
  assert.ok(app.css.top && app.css.width && app.css.height);
});

test("it tells the game it is on screen, keeps saying so, and says when it goes", () => {
  const a = open();
  assert.match(a.calls[0], /^if thrashdash_directions then thrashdash_directions\.hello\(\) end$/);
  a.timers[0]();
  assert.equal(a.calls.length, 2);
  a.destroy();
  assert.match(a.calls.at(-1), /thrashdash_directions\.bye\(\)/);
  assert.equal(a.timers.length, 0);
});

test("a turn draws its arrow, distance, words, the one after, the lanes and the next stop", () => {
  const a = open();
  assert.equal(a.svg.style.display, "none");
  a.send(TURN);
  assert.equal(a.svg.style.display, "");
  assert.deepEqual(a.texts(), ["360 m", "Turn left onto Oriental Parade", "then turn right", "Next stop: Cafe"]);
  assert.equal(a.find("data-arrow")[0].attrs["data-arrow"], "left");
  assert.deepEqual(a.find("data-lane").map((n) => n.attrs["data-lane"]), ["use", "no"]);
  assert.equal(a.find("data-arrow").length, 4); // the turn's, and one in the first lane and two in the second
  assert.match(a.svg.attrs.viewBox, /^0 0 600 \d+$/);
});

test("long words wrap onto two lines and then stop", () => {
  const a = open();
  a.send({ show: true, arrow: "straight", distance: "1 km", text: "At the roundabout take the 2nd exit onto an extraordinarily long street name that goes on and on and on" });
  const lines = a.texts().slice(1);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.length <= 38) && lines[1].endsWith("…"), JSON.stringify(lines));
});

test("planning, a route with no turn, and no route", () => {
  const a = open();
  a.send({ show: true, planning: "Re-routing…" });
  assert.deepEqual(a.texts(), ["Re-routing…"]);
  a.send({ show: true, far: "900 m to your destination" });
  assert.deepEqual(a.texts(), ["900 m to your destination"]);
  a.send({ show: false });
  assert.equal(a.svg.style.display, "none");
  assert.equal(a.svg.children.length, 0);
});

test("every arrow the game can name draws something", () => {
  const a = open();
  for (const kind of ["straight", "left", "right", "slight left", "slight right", "sharp left", "sharp right", "uturn", "roundabout", "arrive", "unheard of"]) {
    a.send({ show: true, arrow: kind, distance: "1 m", text: kind });
    const arrow = a.find("data-arrow")[0];
    assert.ok(arrow.children.length >= 2, kind);
    assert.ok(arrow.children.every((p) => !/NaN|undefined/.test(JSON.stringify(p.attrs))), kind);
  }
});

const SOUND = { voice: "off", volume: 1, voices: [{ id: "cori-medium", label: "Cori" }, { id: "mike", label: "Mike" }, { id: 'x") os.exit(', label: "Bad" }] };

const ROUTE = { show: true, text: "t", distance: "1 m", arrow: "left" };

test("with no route nothing of the app shows, the speaker button and its menu included", () => {
  const a = open();
  assert.equal(a.toggle().style.display, "none"); // before the game has said anything
  a.send({ show: false, sound: SOUND });
  assert.equal(a.svg.style.display, "none");
  assert.equal(a.toggle().style.display, "none");
  a.send({ ...ROUTE, sound: SOUND });
  assert.equal(a.toggle().style.display, "");
  a.toggle().click();
  a.send({ show: false, sound: SOUND }); // the route goes while the menu is open
  assert.equal(a.toggle().style.display, "none");
  assert.equal(a.menu().style.display, "none");
  a.send({ ...ROUTE, sound: SOUND });
  assert.equal(a.toggle().style.display, "");
  assert.equal(a.menu().style.display, "none", "the menu stays shut until asked for");
});

test("the speaker button shows whether the voice is on, and its menu offers each voice and the volume", () => {
  const a = open();
  a.send({ ...ROUTE, sound: SOUND });
  assert.equal(a.soundIcon(), "off");
  assert.equal(a.menu().style.display, "none");
  a.toggle().click();
  assert.equal(a.menu().style.display, "flex");
  const labels = a.items().map((b) => b.textContent.trim());
  assert.deepEqual(labels, ["\u2713 Voice off", "Cori", "Mike", "\u2212", "+"]); // (an id that is not a plain word is left out)
  a.send({ show: true, text: "t", distance: "1 m", arrow: "left", sound: { ...SOUND, voice: "mike" } });
  assert.equal(a.soundIcon(), "on");
  assert.equal(a.menu().style.display, "flex", "choosing leaves the menu open, to compare voices");
  assert.ok(a.items().some((b) => b.textContent === "\u2713 Mike"));
  a.toggle().click();
  assert.equal(a.menu().style.display, "none");
});

test("the menu tells the game which voice and how loud", () => {
  const a = open();
  a.send({ ...ROUTE, sound: { ...SOUND, voice: "cori-medium", volume: 0.5 } });
  const press = (text) => a.items().find((b) => b.textContent.trim() === text).click();
  press("Mike");
  assert.equal(a.calls.at(-1), 'if thrashdash_directions then thrashdash_directions.setVoice("mike") end');
  press("Voice off");
  assert.match(a.calls.at(-1), /setVoice\("off"\)/);
  press("+");
  assert.match(a.calls.at(-1), /setVolume\(0\.6\)/);
  press("\u2212");
  assert.match(a.calls.at(-1), /setVolume\(0\.4\)/);
  a.send({ ...ROUTE, sound: { ...SOUND, volume: 1 } });
  press("+");
  assert.match(a.calls.at(-1), /setVolume\(1\.0\)/);
});

test("a game side that says nothing about sound shows no button", () => {
  const a = open();
  a.send({ show: true, text: "t", distance: "1 m", arrow: "left" });
  assert.equal(a.toggle().style.display, "none");
});

test("it plays the recordings the game names, at the volume given", () => {
  const a = open();
  a.play({ src: "/art/sound/thrashdash/mike/m300.ogg", volume: 0.36 });
  assert.deepEqual([a.sounds.length, a.sounds[0].src, a.sounds[0].volume, a.sounds[0].currentTime, a.sounds[0].plays], [1, "/art/sound/thrashdash/mike/m300.ogg", 0.36, 0, 1]);
  a.play({ src: "/art/sound/thrashdash/mike/m300.ogg", volume: 9 });
  assert.deepEqual([a.sounds.length, a.sounds[0].volume, a.sounds[0].plays], [1, 1, 2]); // (loaded once, played again)
  a.play({ src: "/art/sound/thrashdash/cori-medium/turn_left.ogg", volume: "x" });
  assert.equal(a.sounds[1].volume, 0);
});

test("it plays nothing but ThrashDash's own recordings", () => {
  const a = open();
  for (const src of [undefined, 5, "http://example.com/x.ogg", "/art/sound/other/x.ogg", "/art/sound/thrashdash/../../x.ogg", "/art/sound/thrashdash/mike/x.mp3", "/art/sound/thrashdash/mike/a b.ogg"]) a.play({ src, volume: 1 });
  a.play(undefined);
  assert.equal(a.sounds.length, 0);
});

test("when the browser will not play until clicked, the speaker button says so", () => {
  const a = open();
  a.send({ show: true, text: "t", distance: "1 m", arrow: "left", sound: SOUND });
  a.refuse("NotAllowedError");
  a.play({ src: "/art/sound/thrashdash/mike/m300.ogg", volume: 1 });
  assert.match(a.toggle().title, /Click once/);
  a.refuse(null);
  a.play({ src: "/art/sound/thrashdash/mike/m300.ogg", volume: 1 });
  assert.equal(a.toggle().title, "Spoken directions");
});
