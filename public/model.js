export const waves = ["sine", "triangle", "saw", "square"];
export const palette = [
  "#ff815e",
  "#ff6395",
  "#ffcf59",
  "#f5a651",
  "#bd8aff",
  "#54d7d4",
  "#bdff58",
  "#809aff",
];
export const samples = [
  "Kick",
  "Snare",
  "Closed Hat",
  "Open Hat",
  "Clap",
  "Perc",
  "Rim",
  "Crash",
  "Tom",
  "Shaker",
  "Bell",
  "Pluck",
];
export const labels = {
  pads: "Impact",
  synth: "Triad",
  sampler: "Grain",
  clipper: "Ember",
  eq: "Contour",
  dynamics: "Press",
  reverb: "Halo",
  delay: "Orbit",
};
export const presets = {
  "Sub Zero 808": [
    "sine",
    "triangle",
    "sine",
    0,
    0,
    12,
    0,
    0,
    3,
    95,
    24,
    16,
    0.003,
    0.48,
    0.68,
    0.12,
  ],
  "Voltage Bass": [
    "saw",
    "square",
    "sine",
    0,
    0,
    -12,
    -6,
    6,
    0,
    32,
    14,
    72,
    0.009,
    0.18,
    0.4,
    0.06,
  ],
  "Neon Lead": [
    "saw",
    "triangle",
    "square",
    0,
    0,
    12,
    7,
    -7,
    4,
    50,
    45,
    17,
    0.018,
    0.22,
    0.33,
    0.23,
  ],
  "Dusk Pad": [
    "triangle",
    "saw",
    "sine",
    0,
    0,
    12,
    -9,
    9,
    0,
    40,
    22,
    32,
    0.24,
    0.63,
    0.63,
    0.48,
  ],
  "Glass Keys": [
    "sine",
    "triangle",
    "sine",
    0,
    12,
    24,
    -3,
    3,
    2,
    70,
    30,
    17,
    0.006,
    0.32,
    0.12,
    0.19,
  ],
  "Acid Pluck": [
    "square",
    "saw",
    "sine",
    0,
    0,
    12,
    0,
    5,
    -4,
    30,
    36,
    16,
    0.004,
    0.12,
    0.04,
    0.08,
  ],
};
export const synthKeys = [
  "wave1",
  "wave2",
  "wave3",
  "oct1",
  "oct2",
  "oct3",
  "fine1",
  "fine2",
  "fine3",
  "level1",
  "level2",
  "level3",
  "attack",
  "decay",
  "sustain",
  "release",
];
export const preset = (name) =>
  Object.fromEntries(synthKeys.map((k, i) => [k, presets[name][i]]));
export function instrument(type, name, src = "Kick") {
  if (type === "synth")
    return {
      ...preset(name || "Sub Zero 808"),
      preset: name || "Sub Zero 808",
    };
  return {
    sample: src,
    start: 0,
    end: 1,
    pitch: 0,
    root: 60,
    loop: false,
    attack: 0.001,
    decay: 0.1,
    sustain: 1,
    release: 0.03,
    ...(type === "pads"
      ? { choke: ["Closed Hat", "Open Hat"].includes(src) ? 1 : 0 }
      : {}),
  };
}
export const effects = {
  clipper: { threshold: -6, output: 0 },
  eq: {
    lowCut: 25,
    lowFreq: 160,
    lowGain: 0,
    midFreq: 850,
    midGain: 3,
    q: 1,
    highFreq: 5500,
    highGain: 0,
    highCut: 19500,
  },
  dynamics: {
    mode: "compressor",
    threshold: -16,
    ratio: 4,
    attack: 8,
    release: 160,
    sidechain: "",
  },
  reverb: { preDelay: 17, decay: 1.9, damping: 0.55, wet: 0.24 },
  delay: { sync: 0.75, feedback: 0.41, pingPong: true, wet: 0.28 },
};
export const noteName = (n) =>
  ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][n % 12] +
  (Math.floor(n / 12) - 1);
export function track(id, name, type, params, color) {
  return {
    id,
    name,
    color,
    volume: 0,
    pan: 0,
    mute: false,
    solo: false,
    instrument: { type, id: id + "-inst", params },
    fx: [],
  };
}
export function demo() {
  const tracks = [
    "Kick",
    "Snare",
    "Closed Hat",
    "Open Hat",
    "Clap",
    "Perc",
    "808 Bass",
    "Keys",
  ].map((name, i) =>
    track(
      ["kick", "snare", "hat", "open", "clap", "perc", "bass", "keys"][i],
      name,
      i < 6 ? "pads" : "synth",
      i < 6
        ? instrument("pads", null, name)
        : instrument("synth", i === 6 ? "Sub Zero 808" : "Glass Keys"),
      palette[i],
    ),
  );
  tracks[6].fx.push({
    id: "bass-clip",
    type: "clipper",
    bypass: false,
    params: { ...effects.clipper },
  });
  tracks[7].fx.push(
    {
      id: "keys-delay",
      type: "delay",
      bypass: false,
      params: { ...effects.delay, wet: 0.21 },
    },
    {
      id: "keys-reverb",
      type: "reverb",
      bypass: false,
      params: { ...effects.reverb },
    },
  );
  const patterns = ["Main Groove", "Turnaround", "Break"].map((name, j) => {
    const steps = {},
      notes = { bass: [], keys: [] };
    [
      [0, 3, 6, 10, 14],
      [4, 12],
      [0, 2, 4, 6, 7, 8, 10, 12, 14, 15],
      [3, 11],
      [4, 12],
      [2, 7, 9, 13],
    ].forEach((list, i) => {
      if (j === 1 && i === 0) list = [0, 5, 8, 11, 13, 15];
      if (j === 2)
        list =
          i === 2
            ? [0, 2, 4, 6, 8, 10, 12, 13, 14, 15]
            : list.filter((x) => x < 6);
      steps[tracks[i].id] = Array.from({ length: 16 }, (_, k) =>
        list.includes(k)
          ? i === 2
            ? 0.86 - (k % 4) * 0.14
            : i === 5
              ? 0.58
              : 0.93
          : 0,
      );
    });
    function add(id, start, midi, length, velocity, glide = 0) {
      notes[id].push({
        id: id + j + "n" + notes[id].length,
        start,
        midi,
        length,
        velocity,
        glide,
      });
    }
    for (const [s, n, d, g] of j === 0
      ? [
          [0, 29, 3],
          [3, 29, 2],
          [6, 32, 3.5],
          [10, 27, 3],
          [14, 39, 2, 0.09],
        ]
      : j === 1
        ? [
            [0, 25, 5],
            [5, 25, 2],
            [8, 27, 3],
            [11, 29, 2, 0.12],
            [13, 41, 2, 0.08],
          ]
        : [
            [0, 29, 5],
            [6, 32, 2],
          ])
      add("bass", s, n, d, 0.91, g);
    const chords =
      j === 1
        ? [
            [61, 65, 68],
            [63, 67, 70],
          ]
        : [
            [60, 65, 68],
            [58, 63, 67],
          ];
    chords.forEach((c, i) => c.forEach((m) => add("keys", i * 8, m, 5, 0.44)));
    add("keys", 6, j === 1 ? 72 : 75, 1.5, 0.57);
    add("keys", 12, 72, 2, 0.52);
    add("keys", 14, j === 0 ? 70 : 68, 1.5, 0.46);
    return { id: "p" + (j + 1), name, length: 16, swing: 12, steps, notes };
  });
  const clips = [];
  [1, 2, 1, 2, 3, 2, 1, 2].forEach((p, b) =>
    tracks.forEach((t) =>
      clips.push({
        id: t.id + "c" + b,
        track: t.id,
        start: b * 16,
        pattern: "p" + p,
      }),
    ),
  );
  return {
    version: 1,
    name: "Midnight Drive",
    bpm: 140,
    bars: 8,
    tracks,
    patterns,
    clips,
    assets: [],
  };
}
