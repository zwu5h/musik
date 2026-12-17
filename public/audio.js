export const SR = 44100;
const buf = (n) => new Float32Array(n),
  tau = Math.PI * 2;
const freq = (n) => 440 * 2 ** ((n - 69) / 12);
export const frames = (steps, bpm) => Math.round((steps * 15 * SR) / bpm);
function noise(seed = 8137) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1;
}
const kit = new Map();
export function sound(name, assets = []) {
  const asset = assets.find((a) => a.id === name);
  if (asset) {
    const s = atob(asset.data),
      a = buf(s.length / 2);
    for (let i = 0; i < a.length; i++)
      a[i] =
        ((((s.charCodeAt(2 * i + 1) << 8) | s.charCodeAt(2 * i)) << 16) >> 16) /
        32768;
    return a;
  }
  if (kit.has(name)) return kit.get(name);
  let rand = noise(),
    prev = 0,
    phase = 0;
  const a = buf(
    Math.floor(
      SR *
        ({
          "Closed Hat": 0.11,
          "Open Hat": 0.62,
          Kick: 0.55,
          Crash: 1.55,
          Shaker: 0.2,
          Rim: 0.15,
          Perc: 0.25,
        }[name] || 0.72),
    ),
  );
  for (let i = 0; i < a.length; i++) {
    const t = i / SR,
      e = (k) => Math.exp(-k * t),
      s = (f) => Math.sin(tau * f * t),
      r = rand(),
      h = r - prev;
    prev = r;
    phase += (tau * (49 + 151 * e(43) + 290 * e(290))) / SR;
    let v;
    switch (name) {
      case "Kick":
        v = 0.87 * Math.tanh(2.2 * Math.sin(phase)) * e(8) + r * e(400) * 0.2;
        break;
      case "Snare":
        v =
          (0.48 * s(183 + 57 * e(55)) + 0.21 * s(334)) * e(26) +
          0.45 * r * e(15);
        break;
      case "Clap":
        v =
          (0.15 * h + 0.25 * r) *
          (0.74 * e(13) + (t < 0.036 ? Math.exp(-(t % 0.012) * 200) : 0));
        break;
      case "Perc":
        v =
          0.32 * (s(492 + 218 * e(46)) + 0.55 * s(751)) * e(31) +
          0.17 * r * e(113);
        break;
      case "Tom":
        v = 0.8 * s(107 + 62 * e(25)) * e(9);
        break;
      case "Rim":
        v = (0.32 * s(741) + 0.24 * s(1178) + 0.22 * h) * e(42);
        break;
      case "Bell":
        v = (0.38 * s(261.63) + 0.25 * s(526) + 0.15 * s(1135)) * e(5);
        break;
      case "Pluck":
        v = (0.46 * s(261.63) + 0.2 * s(523.26) + 0.16 * s(785)) * e(8);
        break;
      default:
        v =
          (h * 0.19 + 0.045 * (s(6531) + s(9118) + s(7339))) *
          e(
            { "Closed Hat": 51, "Open Hat": 9, Shaker: 23, Crash: 3 }[name] ||
              20,
          );
    }
    a[i] = v * Math.min(1, (a.length - i) / 240);
  }
  kit.set(name, a);
  return a;
}
function wave(type, p) {
  p -= Math.floor(p);
  switch (type) {
    case "sine":
      return Math.sin(tau * p);
    case "triangle":
      return 1 - 4 * Math.abs(p - 0.5);
    case "saw":
      return 2 * p - 1;
    default:
      return p < 0.5 ? 1 : -1;
  }
}
function voice(out, inst, event, sample) {
  const { at, midi, velocity, duration, from, glide, cut } = event,
    p = inst.params;
  const slice = midi - 60,
    mapped = p.slices?.length > 1;
  if (mapped && (slice < 0 || slice >= p.slices.length - 1)) return;
  const synth = inst.type === "synth",
    ratio = 2 ** (((mapped ? 0 : midi - (p.root || 0)) + (p.pitch || 0)) / 12);
  let pos = sample
      ? Math.floor((mapped ? p.slices[slice] : p.start) * sample.length)
      : 0,
    begin = pos,
    end = sample
      ? Math.floor((mapped ? p.slices[slice + 1] : p.end) * sample.length)
      : 0;
  const a = p.attack * SR,
    d = p.decay * SR,
    r = p.release * SR;
  if (sample && begin >= end) return;
  const env = (i) =>
    i < a ? i / a : p.sustain + (1 - p.sustain) * Math.max(0, 1 - (i - a) / d);
  const rel = env(duration),
    len = Math.min(
      out.length - at,
      duration + r,
      (cut ?? Infinity) - at,
      sample && !p.loop ? (end - begin) / ratio : Infinity,
    );
  const os = synth
    ? [1, 2, 3].map((k) => ({
        phase: 0,
        w: p["wave" + k],
        f: freq(midi + p["oct" + k] + p["fine" + k] / 100) / SR,
        g: p["level" + k] / 100,
      }))
    : [];
  const slide = 2 ** (((from ?? midi) - midi) / 12);
  for (let i = 0; i < len; i++) {
    let v = 0;
    if (synth) {
      const mult = glide
        ? 1 + (slide - 1) * Math.max(0, 1 - i / (glide * SR))
        : 1;
      for (const o of os) {
        v += wave(o.w, o.phase) * o.g;
        o.phase += o.f * mult;
      }
      v *= 0.55;
    } else {
      if (pos >= end) pos = begin + ((pos - begin) % (end - begin));
      const ix = Math.floor(pos);
      v = sample[ix] + ((sample[ix + 1] ?? 0) - sample[ix]) * (pos - ix);
      pos += ratio;
    }
    out[i + at] +=
      v *
      velocity *
      (i < duration ? env(i) : rel * (1 - (i - duration) / r)) *
      Math.min(1, (len - i) / 100);
  }
}
export function preview(inst, assets, midi = 60, seconds = 0.6) {
  const out = buf(SR * (seconds + inst.params.release));
  voice(
    out,
    inst,
    { midi, at: 0, velocity: 0.9, duration: seconds * SR },
    inst.type === "synth" ? null : sound(inst.params.sample, assets),
  );
  return out;
}
// RBJ biquads, normalized coefficients [b0,b1,b2,a1,a2].
export function filters(p) {
  function biquad(type, hz, gain = 0, q = Math.SQRT1_2) {
    const w = (tau * hz) / SR,
      c = Math.cos(w),
      a = Math.sin(w) / (2 * q),
      A = 10 ** (gain / 40),
      u = A + 1,
      v = A - 1,
      b = 2 * Math.sqrt(A) * a;
    let z;
    if (type === "bell")
      z = [1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A];
    if (type === "low")
      z = [
        A * (u - v * c + b),
        2 * A * (v - u * c),
        A * (u - v * c - b),
        u + v * c + b,
        -2 * (v + u * c),
        u + v * c - b,
      ];
    if (type === "high")
      z = [
        A * (u + v * c + b),
        -2 * A * (v + u * c),
        A * (u + v * c - b),
        u - v * c + b,
        2 * (v - u * c),
        u - v * c - b,
      ];
    if (type === "cutL")
      z = [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + a, -2 * c, 1 - a];
    if (type === "cutH")
      z = [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + a, -2 * c, 1 - a];
    return z.map((x) => x / z[3]);
  }
  return [
    biquad("cutL", p.lowCut),
    biquad("low", p.lowFreq, p.lowGain),
    biquad("bell", p.midFreq, p.midGain, p.q),
    biquad("high", p.highFreq, p.highGain),
    biquad("cutH", p.highCut),
  ];
}
export function response(p, hz) {
  const w = (tau * hz) / SR,
    c = Math.cos(w),
    s = Math.sin(w),
    c2 = Math.cos(2 * w),
    s2 = Math.sin(2 * w);
  const power = (a, b, d) => (a + b * c + d * c2) ** 2 + (b * s + d * s2) ** 2;
  return filters(p).reduce(
    (db, [a, b, d, , e, f]) =>
      db + 10 * Math.log10(power(a, b, d) / power(1, e, f)),
    0,
  );
}
export function processFX(l, r, fx, bpm, raw, gr) {
  const p = fx.params;
  switch (fx.type) {
    case "eq":
      for (const ch of [l, r])
        for (const [a, b, c, , d, e] of filters(p)) {
          let x1 = 0,
            x2 = 0,
            y1 = 0,
            y2 = 0;
          for (let i = 0; i < ch.length; i++) {
            const x = ch[i],
              y = a * x + b * x1 + c * x2 - d * y1 - e * y2;
            x2 = x1;
            x1 = x;
            y2 = y1;
            y1 = y;
            ch[i] = y;
          }
        }
      break;
    case "dynamics": {
      const key = raw.get(p.sidechain),
        th = 10 ** (p.threshold / 20),
        lim = p.mode === "limiter";
      const atk = 1 - Math.exp(-1000 / (p.attack * SR)),
        rel = 1 - Math.exp(-1000 / (p.release * SR));
      let gain = 1;
      for (let i = 0; i < l.length; i++) {
        const amp = Math.max(Math.abs(l[i]), Math.abs(r[i])),
          x = key ? Math.abs(key[i]) : amp;
        const target = x > th ? (th / x) ** (lim ? 1 : 1 - 1 / p.ratio) : 1;
        gain += (target - gain) * (target < gain ? atk : rel);
        const g = lim && amp * gain > th ? th / amp : gain;
        l[i] *= g;
        r[i] *= g;
        gr[i >> 10] = Math.max(gr[i >> 10], -20 * Math.log10(g));
      }
      break;
    }
    case "delay": {
      const size = Math.round(((SR * 60) / bpm) * p.sync),
        a = buf(size),
        b = buf(size);
      for (let i = 0; i < l.length; i++) {
        const j = i % size,
          x = a[j],
          y = b[j];
        a[j] =
          (p.pingPong ? (l[i] + r[i]) * 0.5 : l[i]) +
          p.feedback * (p.pingPong ? y : x);
        b[j] = (p.pingPong ? 0 : r[i]) + p.feedback * (p.pingPong ? x : y);
        l[i] = l[i] * (1 - p.wet) + p.wet * x;
        r[i] = r[i] * (1 - p.wet) + p.wet * y;
      }
      break;
    }
    case "reverb": {
      const pre = Math.round((SR * p.preDelay) / 1000);
      for (const ch of [l, r]) {
        const wet = buf(ch.length);
        for (const size of [1117, 1277, 1423, 1559, 1613, 1789].map(
          (n) => n + (ch === l ? 0 : 37),
        )) {
          const gain = 0.001 ** (size / SR / p.decay),
            ring = buf(size);
          let damp = 0;
          for (let i = pre; i < ch.length; i++) {
            const k = i % size,
              v = ring[k];
            damp += (v - damp) * (1 - p.damping);
            ring[k] = ch[i - pre] + gain * damp;
            wet[i] += v * 0.24;
          }
        }
        for (const size of [557, 431, 347]) {
          const ring = buf(size);
          for (let i = 0; i < wet.length; i++) {
            const j = i % size,
              v = ring[j] - 0.55 * wet[i];
            ring[j] = wet[i] + 0.55 * v;
            wet[i] = v;
          }
        }
        for (let i = 0; i < wet.length; i++)
          ch[i] = ch[i] * (1 - p.wet) + wet[i] * p.wet;
      }
      break;
    }
    case "clipper": {
      const t = 10 ** (p.threshold / 20),
        gain = 10 ** (p.output / 20);
      for (const a of [l, r])
        for (let i = 0; i < a.length; i++)
          a[i] = Math.tanh(a[i] / t) * t * gain;
      break;
    }
  }
}
export function render(project, patternId, cache = new Map()) {
  const { tracks, bpm, bars, assets } = project,
    pattern = (id) => project.patterns.find((p) => p.id === id);
  const n = frames(patternId ? pattern(patternId).length : bars * 16, bpm);
  const clips = patternId
    ? tracks.map((t) => ({ start: 0, track: t.id, pattern: patternId }))
    : project.clips;
  const decoded = new Map();
  const load = (id) => {
    if (!decoded.has(id)) decoded.set(id, sound(id, assets));
    return decoded.get(id);
  };
  // Cache channel audio before volume/pan. Export starts with an empty cache.
  if (n * tracks.length > 14000000) cache = new Map();
  for (const id of cache.keys())
    if (!tracks.some((t) => t.id === id)) cache.delete(id);
  const events = [],
    raw = new Map(),
    meters = {},
    left = buf(n),
    right = buf(n);
  const active = new Map();
  for (const t of tracks) active.set(t.id, { events: [], clips: [] });
  for (const t of tracks) {
    if (t.mute || (!t.solo && tracks.some((t) => t.solo))) continue;
    const inst = t.instrument,
      group = inst.params.choke;
    const sample = inst.type === "synth" ? null : load(inst.params.sample);
    for (const c of clips.filter((c) => c.track === t.id)) {
      if (c.audio) {
        active.get(t.id).clips.push(c);
        continue;
      }
      const p = pattern(c.pattern);
      const add = (start, midi, length, velocity, glide) =>
        events.push({
          t,
          inst,
          group,
          sample,
          midi,
          velocity,
          glide,
          at: frames(
            c.start + start + (Math.floor(start) % 2 ? p.swing / 200 : 0),
            bpm,
          ),
          duration: frames(length, bpm),
        });
      p.steps[t.id]?.forEach((v, i) => {
        if (v)
          add(
            i,
            60,
            Math.max(1, sample ? ((sample.length / SR) * bpm) / 15 : 1),
            v,
          );
      });
      for (const note of p.notes[t.id] || [])
        add(note.start, note.midi, note.length, note.velocity, note.glide);
    }
  }
  const groups = new Map(),
    last = new Map();
  events.sort((a, b) => a.at - b.at);
  for (const e of events) {
    active.get(e.t.id).events.push(e);
    e.from = last.get(e.t);
    last.set(e.t, e.midi);
    if (e.group) {
      const prev = groups.get(e.group);
      if (prev) prev.cut = e.at;
      groups.set(e.group, e);
    }
  }
  for (const t of tracks) {
    const part = active.get(t.id),
      cached = cache.get(t.id);
    const key = JSON.stringify([
      n,
      bpm,
      t.instrument,
      part.clips,
      part.events.map(({ at, midi, velocity, duration, glide, from, cut }) => [
        at,
        midi,
        velocity,
        duration,
        glide,
        from,
        cut,
      ]),
    ]);
    if (cached?.key === key) {
      raw.set(t.id, cached.raw);
      continue;
    }
    const mono = buf(n);
    raw.set(t.id, mono);
    cache.set(t.id, { key, raw: mono });
    for (const c of part.clips) {
      const audio = load(c.audio),
        at = frames(c.start, bpm),
        offset = Math.floor(c.offset * SR);
      const limit = Math.min(
          n - at,
          audio.length - offset,
          frames(c.length, bpm),
        ),
        dest = raw.get(t.id);
      for (let i = 0; i < limit; i++) dest[at + i] += audio[offset + i];
    }
    for (const e of part.events) voice(mono, e.inst, e, e.sample);
  }
  for (const t of tracks) {
    const cached = cache.get(t.id);
    const dependencies = t.fx
      .filter((x) => x.params.sidechain)
      .map((x) => raw.get(x.params.sidechain));
    const signature = JSON.stringify(t.fx);
    if (
      cached.signature !== signature ||
      dependencies.some((a, i) => cached.dependencies[i] !== a)
    ) {
      const l = cached.raw.slice(),
        r = l.slice(),
        gr = buf(Math.ceil(n / 1024));
      for (const fx of t.fx) if (!fx.bypass) processFX(l, r, fx, bpm, raw, gr);
      Object.assign(cached, { l, r, gr, dependencies, signature });
    }
    const { l, r, gr } = cached,
      peak = buf(gr.length);
    const gain = 0.64 * 10 ** (t.volume / 20),
      gl = gain * Math.min(1, 1 - t.pan),
      gright = gain * Math.min(1, 1 + t.pan);
    for (let i = 0; i < n; i++) {
      const a = l[i] * gl,
        b = r[i] * gright;
      left[i] += a;
      right[i] += b;
      peak[i >> 10] = Math.max(peak[i >> 10], Math.abs(a), Math.abs(b));
    }
    meters[t.id] = { peak, gr };
  }
  for (const channel of [left, right])
    for (let i = 0; i < n; i++) channel[i] = Math.tanh(channel[i]);
  return { left, right, meters };
}
export function wav({ left, right }) {
  const bytes = new Uint8Array(44 + left.length * 4),
    d = new DataView(bytes.buffer);
  function str(i, s) {
    for (const c of s) bytes[i++] = c.charCodeAt(0);
  }
  function u(i, x) {
    d.setUint32(i, x, true);
  }
  str(0, "RIFF");
  u(4, bytes.length - 8);
  str(8, "WAVEfmt ");
  u(16, 16);
  u(20, 131073);
  u(24, SR);
  u(28, SR * 4);
  u(32, 1048580);
  str(36, "data");
  u(40, left.length * 4);
  for (let i = 0; i < left.length; i++) {
    d.setInt16(44 + i * 4, left[i] * 32767, true);
    d.setInt16(46 + i * 4, right[i] * 32767, true);
  }
  return bytes;
}
