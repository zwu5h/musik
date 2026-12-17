import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  samples,
  track,
  instrument,
  palette,
  presets,
  effects,
  demo,
} from "./public/model.js";
const num = (a, b) => z.number().min(a).max(b),
  int = (a, b) => num(a, b).int(),
  bool = z.boolean(),
  str = z.string().trim().min(1).max(64),
  id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  unit = num(0, 1),
  step = num(0, 2048),
  len = num(0.0625, 2048),
  pitch = int(0, 127),
  name = z.string().regex(/^[a-zA-Z0-9_ -]{1,64}$/);
const types = z.enum(["pads", "synth", "sampler"]),
  fxType = z.enum(Object.keys(effects)),
  params = z.record(
    z.string(),
    z.union([z.number(), z.string(), bool, z.array(unit).max(33)]),
  );
const osc = z.enum(["sine", "triangle", "saw", "square"]);
const env = {
  attack: num(0.001, 2),
  decay: num(0.001, 3),
  sustain: unit,
  release: num(0.001, 4),
};
const sampler = {
  ...env,
  slices: z.array(unit).max(33).optional(),
  start: unit,
  end: unit,
  pitch: num(-36, 36),
  root: pitch,
  loop: bool,
  sample: str,
};
const settings = {
  synth: {
    ...env,
    preset: z.enum(Object.keys(presets)),
    ...Object.fromEntries(
      [1, 2, 3].flatMap((i) => [
        ["wave" + i, osc],
        ["oct" + i, int(-24, 24)],
        ["fine" + i, num(-100, 100)],
        ["level" + i, num(0, 100)],
      ]),
    ),
  },
  sampler,
  pads: { ...sampler, choke: int(0, 16) },
  clipper: { threshold: num(-36, 0), output: num(-24, 18) },
  eq: {
    lowCut: num(20, 2000),
    lowFreq: num(40, 1500),
    lowGain: num(-18, 18),
    midFreq: num(40, 16000),
    midGain: num(-18, 18),
    q: num(0.1, 10),
    highFreq: num(1000, 18000),
    highGain: num(-18, 18),
    highCut: num(1000, 20000),
  },
  dynamics: {
    mode: z.enum(["compressor", "limiter"]),
    threshold: num(-60, 0),
    ratio: num(1, 30),
    attack: num(0.1, 100),
    release: num(5, 1500),
    sidechain: z.union([z.literal(""), id]),
  },
  reverb: {
    preDelay: num(0, 200),
    decay: num(0.1, 8),
    damping: num(0, 0.98),
    wet: unit,
  },
  delay: {
    sync: num(0.0625, 4),
    feedback: num(0, 0.96),
    pingPong: bool,
    wet: unit,
  },
};
const note = {
  start: step,
  midi: pitch,
  length: len,
  velocity: num(0.001, 1),
  glide: num(0, 2),
};
const clip = {
  track: id,
  start: step,
  pattern: id.optional(),
  audio: id.optional(),
  offset: num(0, 600).optional(),
  length: len.optional(),
};
const plug = { id, params };
const asset = z.strictObject({
  id,
  name: str,
  data: z
    .string()
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
    .max(16000000),
});
const projectSchema = z.strictObject({
  name: str,
  version: z.literal(1),
  bars: int(1, 128),
  bpm: num(40, 300),
  assets: z.array(asset),
  tracks: z
    .array(
      z.strictObject({
        id,
        name: str,
        color: z.string().regex(/^#[0-9a-f]{6}$/i),
        volume: num(-60, 12),
        pan: num(-1, 1),
        mute: bool,
        solo: bool,
        instrument: z.strictObject({ ...plug, type: types }),
        fx: z
          .array(z.strictObject({ ...plug, type: fxType, bypass: bool }))
          .max(12),
      }),
    )
    .max(32),
  patterns: z
    .array(
      z.strictObject({
        id,
        name: str,
        length: int(1, 128),
        swing: num(0, 100),
        steps: z.record(id, z.array(unit)),
        notes: z.record(id, z.array(z.strictObject({ id, ...note })).max(1024)),
      }),
    )
    .min(1)
    .max(128),
  clips: z.array(z.strictObject({ id, ...clip })).max(4096),
});
function check(ok, msg = "Ungültiger Wert") {
  if (!ok) throw Error(msg);
}
export function get(list, key) {
  const x = list.find((x) => x.id === key);
  check(x, "Unbekannte ID " + key);
  return x;
}
export const plugins = (p) => p.tracks.flatMap((t) => [t.instrument, ...t.fx]);
export function validate(data) {
  const p = projectSchema.parse(data),
    ids = new Set();
  check(
    p.tracks.length > 0 && (p.tracks.length * p.bars * 240) / p.bpm <= 2400,
    "Zu viele Spuren oder Takte für den Arbeitsspeicher",
  );
  check(
    p.assets.reduce((n, x) => n + x.data.length, 0) < 64000000,
    "Projekt enthält zu viele Audiodaten",
  );
  for (const a of p.assets) {
    const bytes = Buffer.byteLength(a.data, "base64");
    check(
      bytes % 2 === 0 && bytes >= 2 && a.data.length % 4 === 0,
      "PCM16 erwartet",
    );
  }
  for (const x of [
    ...plugins(p),
    ...p.tracks,
    ...p.patterns,
    ...p.clips,
    ...p.assets,
    ...p.patterns.flatMap((q) => Object.values(q.notes).flat()),
  ]) {
    check(
      !ids.has(x.id) && !(x.id in Object.prototype),
      "ID doppelt oder reserviert",
    );
    ids.add(x.id);
  }
  for (const x of plugins(p)) {
    const a = z.strictObject(settings[x.type]).parse(x.params);
    if (a.slices?.length)
      check(
        a.slices.length >= 2 &&
          a.slices.every((v, i) => !i || a.slices[i - 1] < v),
        "Schnittpunkte müssen aufsteigend sein",
      );
    if (a.sample) {
      check(a.start < a.end, "Start muss vor Ende liegen");
      if (!samples.includes(a.sample)) get(p.assets, a.sample);
    }
    if (a.sidechain) get(p.tracks, a.sidechain);
  }
  for (const q of p.patterns) {
    for (const [k, v] of Object.entries(q.steps)) {
      get(p.tracks, k);
      check(v.length === q.length);
    }
    for (const [k, v] of Object.entries(q.notes)) {
      get(p.tracks, k);
      for (const n of v)
        check(n.start + n.length <= q.length, "Note außerhalb des Patterns");
    }
  }
  for (const c of p.clips) {
    get(p.tracks, c.track);
    check(c.start < p.bars * 16, "Clip außerhalb des Songs");
    if (c.pattern) {
      get(p.patterns, c.pattern);
      check(!c.audio && c.offset == null && c.length == null);
    } else {
      const asset = get(p.assets, c.audio);
      check(
        c.offset != null &&
          c.length &&
          c.offset * 88200 < Buffer.byteLength(asset.data, "base64"),
      );
    }
  }
  return p;
}
export const commands = {};
function cmd(key, description, shape, fn) {
  commands[key] = { description, input: z.strictObject(shape), fn };
}
const pattern = { pattern: id },
  channel = { track: id },
  pt = { ...pattern, ...channel };
cmd(
  "status",
  "Read project, tempo, tracks, patterns with notes and steps, playlist and plugin IDs. Audio data omitted.",
  {},
);
cmd("get_plugin", "Read parameters and allowed ranges by plugin ID", {
  plugin: id,
});
cmd("set_tempo", "Set BPM", { bpm: num(40, 300) }, (p, a) => (p.bpm = a.bpm));
cmd(
  "set_project",
  "Rename or set song length in 4/4 bars",
  { name: str.optional(), bars: int(1, 128).optional() },
  (p, a) => {
    Object.assign(p, a);
  },
);
cmd(
  "create_pattern",
  "Create an empty pattern, length in sixteenth notes",
  { name: str, length: int(1, 128).default(16) },
  (p, a) => {
    const id = randomUUID();
    p.patterns.push({ ...a, id, swing: 0, steps: {}, notes: {} });
    return id;
  },
);
cmd(
  "edit_pattern",
  "Change pattern name, swing percent, or length. Shortening trims content.",
  {
    ...pattern,
    name: str.optional(),
    length: int(1, 128).optional(),
    swing: num(0, 100).optional(),
  },
  (p, { pattern, ...a }) => {
    const q = get(p.patterns, pattern);
    Object.assign(q, a);
    for (const k in q.steps)
      q.steps[k] = Array.from(
        { length: q.length },
        (_, i) => q.steps[k][i] || 0,
      );
    for (const k in q.notes)
      q.notes[k] = q.notes[k]
        .filter((n) => n.start < q.length)
        .map((n) => ({ ...n, length: Math.min(n.length, q.length - n.start) }));
  },
);
cmd(
  "add_track",
  "Add track with instrument and optional sound",
  {
    name: str,
    type: types,
    preset: z.enum(Object.keys(presets)).optional(),
    sample: str.optional(),
  },
  (p, a) => {
    check(
      a.type === "synth" ? !a.sample : !a.preset,
      "Preset nur für Synth und Sample nur für Pads oder Sampler",
    );
    const id = randomUUID(),
      t = track(
        id,
        a.name,
        a.type,
        instrument(a.type, a.preset, a.sample),
        palette[p.tracks.length % 8],
      );
    p.tracks.push(t);
    return t;
  },
);
cmd(
  "set_step",
  "Set zero-based step. Velocity 0 clears it.",
  { ...pt, step: int(0, 127), velocity: unit },
  (p, a) => {
    get(p.tracks, a.track);
    const q = get(p.patterns, a.pattern);
    check(a.step < q.length);
    (q.steps[a.track] ??= Array(q.length).fill(0))[a.step] = a.velocity;
  },
);
cmd(
  "set_note",
  "Add a MIDI note or replace by ID. Start and length in sixteenths, glide in seconds.",
  {
    ...pt,
    ...note,
    velocity: note.velocity.default(0.8),
    glide: note.glide.default(0),
    id: id.optional(),
  },
  (p, { pattern, track, id, ...n }) => {
    get(p.tracks, track);
    const list = (get(p.patterns, pattern).notes[track] ??= []);
    if (id) {
      Object.assign(get(list, id), n);
      return id;
    }
    id = randomUUID();
    list.push({ id, ...n });
    return id;
  },
);
cmd("delete_note", "Delete a note", { ...pt, id }, (p, a) => {
  const q = get(p.patterns, a.pattern);
  get(q.notes[a.track] || [], a.id);
  q.notes[a.track] = q.notes[a.track].filter((n) => n.id !== a.id);
});
cmd(
  "place_clip",
  "Place pattern on one track, or place asset with offset in seconds and length in steps. Supply id to move.",
  { ...clip, id: id.optional() },
  (p, { id, ...c }) => {
    if (id) {
      Object.assign(get(p.clips, id), c);
      return id;
    }
    id = randomUUID();
    p.clips.push({ ...c, id });
    return id;
  },
);
cmd("delete_clip", "Remove clip", { id }, (p, a) => {
  get(p.clips, a.id);
  p.clips = p.clips.filter((c) => c.id !== a.id);
});
cmd(
  "mix",
  "Set track volume dB, pan -1 to 1, mute, solo or name",
  {
    ...channel,
    ...z
      .object(projectSchema.shape.tracks.element.shape)
      .pick({ volume: true, pan: true, mute: true, solo: true, name: true })
      .partial().shape,
  },
  (p, { track, ...a }) => {
    Object.assign(get(p.tracks, track), a);
  },
);
cmd(
  "add_effect",
  "Append effect to channel",
  { ...channel, type: fxType },
  (p, a) => {
    const x = {
      type: a.type,
      id: randomUUID(),
      params: { ...effects[a.type] },
      bypass: false,
    };
    get(p.tracks, a.track).fx.push(x);
    return x;
  },
);
cmd("remove_effect", "Remove effect", { plugin: id }, (p, a) => {
  get(
    p.tracks.flatMap((t) => t.fx),
    a.plugin,
  );
  for (const t of p.tracks) t.fx = t.fx.filter((f) => f.id !== a.plugin);
});
cmd(
  "set_plugin",
  "Update one or more parameters or effect bypass. Use get_plugin for ranges.",
  { plugin: id, params: params.optional(), bypass: bool.optional() },
  (p, a) => {
    const x = get(plugins(p), a.plugin);
    if (a.bypass !== undefined) {
      check("bypass" in x, "Nur Effekte haben Bypass");
      x.bypass = a.bypass;
    }
    if (a.params && ["sample", "start", "end"].some((k) => k in a.params))
      x.params.slices = [];
    if (a.params?.preset) {
      check(Object.hasOwn(presets, a.params.preset), "Preset unbekannt");
      Object.assign(x.params, instrument("synth", a.params.preset));
    }
    Object.assign(x.params, a.params);
    return x;
  },
);
cmd("transport", "Control open browser. Enable audio there first.", {
  action: z.enum(["play", "stop", "loop"]),
  loop: bool.optional(),
  pattern: id.optional(),
});
for (const k of ["undo", "redo", "list_projects", "reset_demo"])
  cmd(k, k.replaceAll("_", " "), {});
for (const k of ["save_project", "open_project", "export_wav"])
  cmd(
    k,
    k.replaceAll("_", " ") +
      " in project directory. Base name without extension.",
    { name },
  );
cmd(
  "import_sample",
  "Import mono 44100Hz base64 PCM16LE",
  { name: str, data: asset.shape.data },
  (p, a) => {
    const id = randomUUID();
    p.assets.push({ id, ...a });
    return id;
  },
);
export function pluginInfo(p, id) {
  const x = get(plugins(p), id);
  return { ...x, schema: z.toJSONSchema(z.object(settings[x.type])) };
}

cmd(
  "slice",
  "Split trimmed sample at normalized cut points into new pads or MIDI notes from C4",
  {
    track: id,
    mode: z.enum(["pads", "keys"]),
    cuts: z.array(unit).min(1).max(31),
  },
  (p, a) => {
    const inst = get(p.tracks, a.track).instrument,
      f = inst.params;
    check(inst.type !== "synth");
    const slices = [f.start, ...a.cuts, f.end];
    check(
      slices.every((x, i) => !i || x > slices[i - 1]),
      "Ungültige Schnittpunkte",
    );
    if (a.mode === "keys") {
      f.slices = slices;
      return;
    }
    for (let i = 0; i < slices.length - 1; i++) {
      p.tracks.push(
        track(
          randomUUID(),
          "Slice " + (i + 1),
          "pads",
          { ...f, slices: [], start: slices[i], end: slices[i + 1], choke: 0 },
          palette[p.tracks.length % 8],
        ),
      );
    }
  },
);
cmd("delete_track", "Remove a track and its events", { track: id }, (p, a) => {
  get(p.tracks, a.track);
  p.tracks = p.tracks.filter((t) => t.id !== a.track);
  for (const q of p.patterns) {
    delete q.notes[a.track];
    delete q.steps[a.track];
  }
  for (const fx of plugins(p))
    if (fx.params.sidechain === a.track) fx.params.sidechain = "";
  p.clips = p.clips.filter((c) => c.track !== a.track);
});
cmd(
  "new_project",
  "Start a blank project with a single kick drum and an empty pattern",
  { name: str },
  (p, a) => {
    const empty = demo();
    empty.name = a.name;
    empty.tracks.length = 1;
    empty.patterns.length = 1;
    empty.clips = [];
    Object.assign(empty.patterns[0], { notes: {}, steps: {}, swing: 0 });
    Object.assign(p, empty);
  },
);
