import test from "node:test";
import assert from "node:assert/strict";
import {
  demo,
  presets,
  effects,
  instrument,
  samples,
} from "../public/model.js";
import { sound, preview, render, SR, processFX } from "../public/audio.js";
import { validate, commands } from "../commands.js";
function energy(a) {
  return Math.sqrt(a.reduce((sum, v) => sum + v * v, 0) / a.length);
}
function diff(a, b) {
  return energy(a.map((x, i) => x - (b[i] || 0)));
}
test("Alle eigenen Sounds, Triad-Presets, Verstimmung und ADSR", () => {
  for (const id of samples) assert.ok(energy(sound(id)) > 0.006, id);
  for (const name in presets) {
    const x = { type: "synth", params: instrument("synth", name) };
    const a = preview(x, [], 45);
    assert.ok(energy(a) > 0.02, name);
    for (const changes of [
      { wave1: "square", level1: 8 },
      { fine2: 75 },
      { oct3: -7 },
      { attack: 1.9 },
      { decay: 1.7 },
      { release: 1.2 },
      { sustain: 0.9 },
    ]) {
      const b = preview({ ...x, params: { ...x.params, ...changes } }, [], 45);
      assert.ok(diff(b, a) > 0.0001, name + JSON.stringify(changes));
    }
  }
});
test("Grain trimmt, transponiert, loopt und spielt MIDI-Slices", () => {
  const f = instrument("sampler", null, "Bell");
  const synth = (patch) =>
    preview({ type: "sampler", params: { ...f, ...patch } }, [], 60, 1);
  const a = synth({});
  for (const change of [
    { start: 0.1 },
    { end: 0.2 },
    { pitch: 7 },
    { root: 48 },
    { loop: true },
    { slices: [0, 0.15, 1] },
  ])
    assert.ok(diff(a, synth(change)) > 0.001);
});
test("Impact Choke beendet die offene Hi-Hat, Slices auf Pads bleiben gespeichert", () => {
  const p = demo();
  p.tracks = p.tracks.filter((t) => ["hat", "open"].includes(t.id));
  p.clips = [];
  p.patterns = [
    {
      id: "one",
      name: "test",
      notes: {},
      steps: { hat: [0, 1, 0, 0], open: [1, 0, 0, 0] },
      length: 4,
      swing: 0,
    },
  ];
  const first = render(p, "one").left;
  p.tracks[0].instrument.params.choke = 0;
  const second = render(p, "one").left;
  assert.ok(diff(first, second) > 0.005);
  commands.slice.fn(p, { track: "hat", mode: "pads", cuts: [0.25, 0.5] });
  assert.equal(validate(p).tracks.length, 5);
});
for (const type in effects)
  test(type + " verarbeitet Audio, Parameter und Bypass", () => {
    const p = demo();
    p.tracks = p.tracks.filter((t) => t.id === "bass");
    const t = p.tracks[0];
    t.fx = [];
    const dry = render(p, "p1").left;
    const fx = { type, params: { ...effects[type] }, bypass: false };
    t.fx = [fx];
    const wet = render(p, "p1").left;
    assert.ok(diff(wet, dry) > 0.0001, type);
    Object.assign(
      fx.params,
      {
        eq: { lowCut: 780 },
        dynamics: { threshold: -30 },
        delay: { feedback: 0.8, sync: 0.25 },
        reverb: { decay: 5 },
        clipper: { threshold: -18 },
      }[type],
    );
    assert.ok(diff(render(p, "p1").left, wet) > 0.0001);
    fx.bypass = true;
    assert.deepEqual(render(p, "p1").left, dry);
  });
test("Sidechain und Gain Reduction, Limiter-Grenzwert, Ping-Pong im Tempo", () => {
  const left = new Float32Array(SR).fill(0.25),
    right = left.slice(),
    key = new Float32Array(SR),
    gr = new Float32Array(44);
  key.fill(0.95, 0, 2500);
  const fx = {
    type: "dynamics",
    params: {
      ...effects.dynamics,
      sidechain: "kick",
      threshold: -20,
      release: 45,
    },
  };
  processFX(left, right, fx, 120, new Map([["kick", key]]), gr);
  assert.ok(left[2400] < 0.09 && gr[1] > 10 && left[SR - 1] > 0.24);
  Object.assign(fx.params, { mode: "limiter", sidechain: "" });
  processFX(left, right, fx, 120, new Map(), gr);
  assert.ok(left.every((x) => x <= 0.10001));
  left.fill(0);
  left[0] = 1;
  right.set(left);
  processFX(
    left,
    right,
    {
      type: "delay",
      params: { sync: 0.5, feedback: 0.6, pingPong: true, wet: 1 },
    },
    120,
  );
  assert.equal(left[SR / 4], 1);
  assert.ok(right[SR / 2] > 0.59);
  assert.equal(right[SR / 4], 0);
});
test("Swing, Glide, Panorama, Solo und Mute", () => {
  const p = demo(),
    bass = p.tracks[6];
  bass.solo = true;
  bass.pan = -1;
  const a = render(p, "p1");
  assert.equal(energy(a.right), 0);
  p.patterns[0].swing = 80;
  const b = render(p, "p1");
  assert.ok(diff(a.left, b.left) > 0.01);
  p.patterns[0].notes.bass.at(-1).glide = 0;
  assert.ok(diff(b.left, render(p, "p1").left) > 0.01);
  bass.mute = true;
  assert.equal(energy(render(p, "p1").left), 0);
});
test("Wiedergabe-Cache und unabhängiger Export liefern dasselbe Signal nach Änderungen", () => {
  const p = demo(),
    cache = new Map();
  p.tracks[6].fx.push({
    id: "side",
    type: "dynamics",
    params: { ...effects.dynamics, sidechain: "kick" },
    bypass: false,
  });
  for (const edit of [
    () => {},
    () => (p.patterns[0].steps.kick[1] = 0.9),
    () => (p.tracks[3].instrument.params.choke = 0),
    () => (p.tracks[6].fx[0].bypass = true),
    () => (p.tracks[7].volume = -9),
    () => (p.bpm = 177),
  ]) {
    edit();
    const live = render(p, "p1", cache),
      offline = render(p, "p1");
    assert.deepEqual(live, offline);
  }
});
