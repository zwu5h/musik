import { response, preview, SR, frames, sound } from "./audio.js";
import {
  samples,
  labels,
  presets,
  instrument,
  effects,
  waves,
  noteName,
} from "./model.js";
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
let p,
  revision,
  canUndo,
  canRedo,
  loop = true,
  playing = false,
  patternMode = false,
  pat = "p1",
  selected = "bass",
  track,
  q;
const api = async (key, args = {}) => {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, args }),
  });
  const v = await r.json();
  if (v?.revision > revision)
    await new Promise((resolve) => {
      const check = () =>
        revision >= v.revision || !connected
          ? resolve()
          : setTimeout(check, 10);
      check();
    });
  if (!r.ok) {
    toast(v.error);
    draw();
    throw Error(v.error);
  }
  return v;
};
let timer;
function toast(s) {
  $("#toast").textContent = s;
  $("#toast").className = "show";
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").className = ""), 3200);
}
let ctx,
  source,
  audio,
  started = 0,
  worker,
  offset = 0;
function unlock() {
  ctx ??= new AudioContext({ sampleRate: SR });
  if (ctx.state === "suspended") ctx.resume();
}
function listen(data, rate = SR) {
  unlock();
  const s = ctx.createBufferSource(),
    b = ctx.createBuffer(1, data.length, rate);
  b.copyToChannel(data, 0);
  s.buffer = b;
  s.connect(ctx.destination);
  s.start();
  return s;
}
function position() {
  return source
    ? ((ctx.currentTime - started) * SR + offset) % audio.left.length
    : offset;
}
function stop() {
  source?.stop();
  source = null;
  playing = false;
  offset = 0;
  draw();
}
function start() {
  unlock();
  playing = true;
  draw();
  if (ctx.state === "suspended")
    toast("Audio mit einem Klick im Fenster aktivieren");
  if (!audio || audio.key !== key()) {
    if (worker?.key !== key()) prepare();
    return;
  }
  offset = position() % audio.left.length;
  source?.stop();
  const b = ctx.createBuffer(2, audio.left.length, SR);
  b.copyToChannel(audio.left, 0);
  b.copyToChannel(audio.right, 1);
  const s = (source = ctx.createBufferSource());
  s.buffer = b;
  s.loop = loop;
  s.connect(ctx.destination);
  started = ctx.currentTime;
  s.start(0, offset / SR);
  s.onended = () => {
    if (s === source) stop();
  };
}
function key() {
  return revision + "-" + (patternMode ? pat : "song");
}
// Keep at most one pending update, so rapid edits don't queue entire songs.
let rendering = false,
  pending = false;
function prepare() {
  if (!worker) {
    worker = new Worker("/worker.js", { type: "module" });
    worker.onmessage = ({ data }) => {
      rendering = false;
      if (data.key === key()) {
        const pos = position();
        source?.stop();
        source = null;
        audio = data;
        offset = pos;
        if (playing) start();
      }
      if (pending) prepare();
    };
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      rendering = false;
      toast("Audio konnte nicht berechnet werden");
    };
  }
  if (rendering) {
    pending = true;
    return;
  }
  rendering = true;
  pending = false;
  worker.key = key();
  worker.postMessage({ p, key: key(), pattern: patternMode ? pat : null });
}
const es = new EventSource("/events");
es.onmessage = ({ data }) => {
  const s = JSON.parse(data);
  if (s.transport) {
    const t = s.transport;
    loop = t.loop;
    if (source) source.loop = loop;
    if (t.action === "play") {
      patternMode = !!t.pattern;
      if (t.pattern) pat = t.pattern;
      start();
    } else if (t.action === "stop") stop();
    else draw();
    return;
  }
  ({ p, revision, loop, undo: canUndo, redo: canRedo } = s);
  draw();
  prepare();
};
document.addEventListener("pointerdown", unlock);
let view = 0,
  editor = 0,
  fxIndex = 0,
  library = 0,
  folder = "Drums",
  query = "",
  chosen = "Kick",
  snap = 1,
  velocity = 0.86,
  glide = 0,
  activeNote = "",
  placement = "pattern",
  playingSample,
  connected = true;
const names = ["Sequencer", "Piano Roll", "Playlist", "Mixer"],
  icons = ["grid-2x2", "piano", "list-music", "sliders-vertical"];
const h = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const range = (n) => Array.from({ length: n }, (_, i) => i),
  clamp = (v, l, r) => Math.max(l, Math.min(v, r)),
  pad = (n) => ("0" + n).slice(-2);
const icon = (name, size = 16) =>
  `<i data-lucide="${name}" width="${size}" height="${size}" stroke-width="1.8"></i>`;
let callbacks = [];
function bind(fn) {
  return callbacks.push(fn) - 1;
}
const btn = (body, fn, cls = "", title = "", attrs = "") =>
  `<button class="${cls}" data-click="${bind(fn)}" title="${h(title)}" ${attrs}>${body}</button>`;
const ib = (i, fn, title, cls = "") =>
  btn(icon(i, 18), fn, "ib " + cls, title, `aria-label="${h(title)}"`);
const select = (items, value, fn, cls = "") =>
  `<select class="${cls}" data-change="${bind(fn)}">${items
    .map((x) => {
      const [key, label] = Array.isArray(x) ? x : [x, x];
      return `<option value="${h(key)}" ${key == value ? "selected" : ""}>${h(label)}</option>`;
    })
    .join("")}</select>`;
const number = (v, min, max, fn, step = 1, cls = "") =>
  `<input class="${cls}" type=number min="${min}" max="${max}" step="${step}" value="${v}" data-change="${bind((x) => fn(clamp(+x, min, max)))}">`;
const knob = (label, v, min, max, fn, unit = "", step = 1, size = 32) => {
  const a = ((v - min) / (max - min)) * 270;
  return `<label class="dial" style="--d:${size}px;--angle:${a}deg" title="${label} · ${v}${unit}"><span class="knob"><input aria-label="${h(label)}" type=range value="${v}" min="${min}" max="${max}" step="${step}" data-change="${bind((x) => fn(+x))}"></span>${label ? `<small>${label}</small>` : ""}<output>${v}${unit}</output></label>`;
};
const mix = (t, params) => api("mix", { track: t.id, ...params });
const set = (x, params) => api("set_plugin", { plugin: x.id, params });
const change = (v) => {
  view = v;
  draw();
};
function pick(t, e = 0) {
  selected = t.id;
  editor = e;
  fxIndex = 0;
  activeNote = "";
  draw();
}
function showPattern(id) {
  pat = id;
  activeNote = "";
  draw();
  if (patternMode) prepare();
}
function svg(w, d, content, cls = "") {
  return `<svg class="${cls}" viewBox="0 0 ${w} ${d}" preserveAspectRatio="none">${content}</svg>`;
}
function path(points, color = "currentColor", width = 1) {
  return `<path d="M${points.join(" L")}" stroke="${color}" stroke-width="${width}" fill="none" vector-effect="non-scaling-stroke"/>`;
}
const waveCache = new Map();
function waveform(name, count = 78) {
  const key = name + count;
  if (waveCache.has(key)) return waveCache.get(key);
  const a = sound(name, p.assets),
    bins = range(count).map((i) => {
      let f = 0;
      for (
        let j = Math.floor((i * a.length) / count);
        j < ((i + 1) * a.length) / count;
        j += Math.max(1, Math.floor(a.length / count / 100))
      )
        f = Math.max(f, Math.abs(a[j] || 0));
      return f;
    });
  const max = Math.max(...bins, 0.01);
  const result = svg(
    count * 3,
    50,
    bins
      .map((v, i) => {
        let y = 1 + (23 * v) / max;
        return `<rect x="${i * 3}" y="${25 - y}" width="2" height="${2 * y}" fill="currentColor"/>`;
      })
      .join(""),
    "waveform",
  );
  waveCache.set(key, result);
  return result;
}
function header() {
  return `<header>
 <div class="brand"><svg viewBox="0 0 42 36"><path fill="currentColor" d="M0 29 12 7h8L8 29zm11 4L27 3h8L19 33zm14-4L37 7h5L30 29z"/></svg>PHASE</div>
 ${btn(icon("folder", 18) + "<b>" + h(p.name) + "</b>" + icon("chevron-down", 14), projectMenu, "project", "Projekt öffnen oder speichern")}
 <div class="row history">${ib("undo-2", () => canUndo && api("undo"), "Rückgängig · Strg Z", canUndo ? "" : "dim")}${ib("redo-2", () => canRedo && api("redo"), "Wiederholen · Strg Y", canRedo ? "" : "dim")}</div>
 <div class="transport row">
 <div class="modes">${["PAT", "SONG"]
   .map((m, i) =>
     btn(
       m,
       () => {
         patternMode = !i;
         stop();
         prepare();
       },
       patternMode === !i ? "on" : "",
     ),
   )
   .join("")}</div>
 ${ib(playing ? "pause" : "play", togglePlay, "Play / Pause · Leertaste", "play")}${ib("square", stop, "Stop", "stop")}${ib("repeat-2", () => api("transport", { action: "loop", loop: !loop }), "Loop", loop ? "green" : "")}
 <label class="bpm">${number(p.bpm, 40, 300, (bpm) => api("set_tempo", { bpm }))} BPM</label>
 <div id="clock">01:01:01</div></div>
 <span class="grow"></span>
 <div class="vu"><span data-vu="left"></span><span data-vu="right"></span></div>
 ${ib("save", saveMenu, "Projekt speichern", "save")}${btn(icon("download") + "Export", exportMenu, "primary", "WAV exportieren")}</header>`;
}
function togglePlay() {
  if (playing) {
    offset = position();
    source?.stop();
    source = null;
    playing = false;
    draw();
  } else start();
}
const pretty = (id) => p.assets.find((x) => x.id === id)?.name || id;
const assets = () => [...samples, ...p.assets.map((a) => [a.id, a.name])];
function audition(name) {
  playingSample?.stop();
  chosen = name;
  playingSample = listen(sound(name, p.assets));
  draw();
}
function browser() {
  const groups = library
    ? { Triad: Object.keys(presets) }
    : {
        Drums: samples.slice(0, 8),
        Percussion: samples.slice(8, 10),
        Melodic: samples.slice(10),
        Imports: p.assets.map((x) => x.id),
      };
  const list = Object.entries(groups)
    .map(([title, items]) => {
      const open = folder === title || query || library;
      const results = items.filter((x) =>
        pretty(x).toLowerCase().includes(query.toLowerCase()),
      );
      if (!results.length && query) return "";
      return (
        btn(
          icon(open ? "chevron-down" : "chevron-right", 14) +
            icon(open ? "folder-open" : "folder", 16) +
            title +
            '<span class="grow"></span><small>' +
            items.length +
            "</small>",
          () => {
            folder = open ? "" : title;
            draw();
          },
          "folder " + (open ? "opened" : ""),
        ) +
        (open
          ? results
              .map((id, i) =>
                btn(
                  icon(library ? "audio-lines" : "audio-waveform", 16) +
                    "<b>" +
                    h(pretty(id)) +
                    "</b>" +
                    icon(library ? "plus" : "play", 13),
                  () => {
                    if (!library) return audition(id);
                    const inst = {
                      type: "synth",
                      params: instrument("synth", id),
                    };
                    listen(
                      preview(
                        inst,
                        p.assets,
                        id.includes("808") || id.includes("Bass") ? 36 : 60,
                      ),
                    );
                    if (track.instrument.type === "synth")
                      set(track.instrument, { preset: id });
                    else addTrack("synth", id);
                  },
                  "entry " +
                    ((!library && chosen === id) ||
                    (library && track.instrument.params.preset === id)
                      ? "active"
                      : ""),
                  library
                    ? "Vorhören und laden"
                    : "Vorhören · Auf eine Spur ziehen",
                  library ? "" : `draggable="true" data-sound="${id}"`,
                ),
              )
              .join("")
          : "")
      );
    })
    .join("");
  return `<aside><div class="sidehead">${icon("library-big", 18)}Browser<span class="grow"></span>${ib("folder-input", () => $("#import").click(), "Sample importieren")}</div>
 <div class="switch">${["Samples", "Presets"]
   .map((x, i) =>
     btn(
       x,
       () => {
         library = i;
         query = "";
         folder = "Drums";
         draw();
       },
       library === i ? "on" : "",
     ),
   )
   .join("")}</div>
 <div class="search">${icon("search")}<input id="query" placeholder="Suchen …" value="${h(query)}"></div>
 <div class="files scroll">${list || "<p>Keine Treffer</p>"}</div>
 <div class="preview"><div class="row">${ib("play", () => audition(chosen), "Vorhören")}<b>${h(pretty(chosen))}</b><span class="grow"></span>${icon("headphones")}</div>${waveform(chosen, 90)}</div>
 ${btn(icon("upload", 16) + "Sample importieren", () => $("#import").click(), "import")}</aside>`;
}
function nav() {
  return `<nav>${names.map((x, i) => btn(icon(icons[i], 17) + x, () => change(i), i === view ? "active" : "")).join("")}<span class="grow"></span>${btn('<i class="dot"></i>' + (connected ? "MCP bereit" : "Offline"), mcpMenu, "status " + (connected ? "" : "offline"))}</nav>`;
}
function patternPicker() {
  return `<div class="picker">${icon("layers-3")}${select(
    p.patterns.map((x) => [x.id, x.name]),
    pat,
    showPattern,
  )}${ib("plus", newPattern, "Neues Pattern")}</div>`;
}
function trackPicker() {
  return select(
    p.tracks.map((t) => [t.id, t.name]),
    selected,
    (id) => pick(p.tracks.find((t) => t.id === id)),
    "trackPicker",
  );
}
const edit = (a) => api("edit_pattern", { pattern: pat, ...a });
function toolbar() {
  let html = patternPicker();
  if (view === 0)
    html += `${ib("pencil", renamePattern, "Pattern umbenennen")}<span class="grow"></span><span>Steps</span>${number(q.length, 1, 128, (length) => edit({ length }))}<i class="sep"></i>Swing ${knob("", q.swing, 0, 100, (swing) => edit({ swing }), "%", 1, 27)}<b class="swing">${q.swing}%</b>`;
  if (view === 1)
    html +=
      trackPicker() +
      '<span class="grow"></span>' +
      icon("magnet") +
      select(
        [
          [2, "1/8"],
          [1, "1/16"],
          [0.5, "1/32"],
          [0.25, "1/64"],
        ],
        snap,
        (x) => (snap = +x),
      );
  if (view === 2)
    html +=
      select(
        [["pattern", "Pattern"], ...p.assets.map((x) => [x.id, x.name])],
        placement,
        (x) => (placement = x),
      ) +
      '<span class="grow"></span>Takte ' +
      number(p.bars, 1, 128, (bars) => api("set_project", { bars }));
  if (view === 3)
    html =
      '<b>Channel Mixer</b><span class="grow"></span>' +
      btn(icon("plus") + "Spur", trackMenu, "secondary");
  return '<div class="toolbar row">' + html + "</div>";
}
function ms(t) {
  return ["mute", "solo"]
    .map((k, i) =>
      btn(
        i ? "S" : "M",
        () => mix(t, { [k]: !t[k] }),
        "mini " + (t[k] ? k : ""),
        i ? "Solo" : "Mute",
      ),
    )
    .join("");
}
function nameCell(t, i) {
  return `<div class="channel"><i class="rail"></i><span class="index">${pad(i + 1)}</span>
 ${btn(
   icon(t.instrument.type === "synth" ? "piano" : "audio-waveform", 17) +
     "<b>" +
     h(t.name) +
     "</b>",
   () => {
     pick(t);
     auditionTrack(t);
   },
   "channelName",
   "Instrument öffnen und vorhören",
 )}
 ${ms(t)}${knob("", t.volume, -60, 12, (x) => mix(t, { volume: x }), " dB", 0.5, 23)}</div>`;
}
const padVoices = new Map();
function auditionTrack(t, midi = t.id === "bass" ? 33 : 60) {
  const group = t.instrument.params.choke;
  if (group) padVoices.get(group)?.stop();
  const voice = listen(
    preview(
      t.instrument,
      p.assets,
      midi,
      t.instrument.type === "synth" ? 0.42 : 1.6,
    ),
  );
  if (group) padVoices.set(group, voice);
}
function noteMini(list, len) {
  const min = Math.min(...list.map((x) => x.midi)),
    max = Math.max(...list.map((x) => x.midi));
  return list
    .map(
      (n) =>
        `<i data-midi="${n.midi}" style="left:${(100 * n.start) / len}%;width:calc(${(100 * n.length) / len}% - 2px);bottom:${14 + (60 * (n.midi - min)) / Math.max(1, max - min)}%"></i>`,
    )
    .join("");
}
function sequence() {
  const r = range(q.length);
  return `<div class="lanes scroll"><div class="gridbody" style="--len:${q.length};min-width:calc(var(--channel) + ${q.length * 26}px)">
 <div class="ruler"><span>CHANNELS</span><div class="steps">${r.map((i) => `<span data-tick="${i}">${i + 1}</span>`).join("")}</div></div>
 ${p.tracks
   .map((t, i) => {
     const vals = q.steps[t.id] || [],
       notes = q.notes[t.id] || [];
     return `<div data-row="${t.id}" style="--c:${t.color}" class="lane ${t === track ? "selected" : ""} ${t.mute ? "muted" : ""}">
 ${nameCell(t, i)}
 ${
   t.instrument.type === "synth" || notes.length
     ? btn(
         noteMini(notes, q.length) || "+ Noten",
         () => {
           selected = t.id;
           change(1);
         },
         "miniroll",
         "Piano Roll",
       )
     : `<div class="steps">${r.map((i) => `<button aria-label="${h(t.name)} Step ${i + 1}" class="step ${vals[i] ? "lit" : ""}" style="--v:${vals[i] || 0}" data-step="${i}" title="Step ${i + 1} · Velocity ${Math.round((vals[i] || 0) * 100)}% · Ziehen zum Ändern"></button>`).join("")}</div>`
 }</div>`;
   })
   .join("")}
 <div class="laneFoot">${btn(icon("plus") + "Spur hinzufügen", trackMenu, "add")}<span class="grow"></span>Velocity per Ziehen ändern</div>
 </div></div>`;
}
function piano() {
  const notes = q.notes[selected] || [],
    active = notes.find((x) => x.id === activeNote);
  const update = (k, x) => {
    if (k === "velocity") velocity = x;
    else glide = x;
    if (active) sendNote({ ...active, [k]: x });
  };
  const row = 20;
  return `<div class="roll scroll" data-center="${active?.midi ?? notes[0]?.midi ?? 60}"><div class="rollWidth" style="min-width:${q.length * 36 + 58}px">
 <div class="timebar"><b></b>${range(q.length)
   .map((i) => `<span data-tick="${i}">${i + 1}</span>`)
   .join("")}</div>
 <div class="pitchGrid"><div class="keys">${range(128)
   .map((i) =>
     btn(
       noteName(127 - i),
       () => auditionTrack(track, 127 - i),
       noteName(127 - i).includes("#") ? "black" : "",
     ),
   )
   .join("")}</div>
 <div class="notation" style="--len:${q.length}">${range(128)
   .map(
     (i) =>
       `<div class="${noteName(127 - i).includes("#") ? "black" : ""}"></div>`,
   )
   .join("")}
 ${notes.map((n) => `<div class="note ${n === active ? "focus" : ""}" data-note="${n.id}" data-midi="${n.midi}" style="top:${(127 - n.midi) * row}px;left:${(100 * n.start) / q.length}%;width:${(100 * n.length) / q.length}%;--v:${n.velocity}">${n.glide ? "~ " : ""}${noteName(n.midi)}<i></i></div>`).join("")}<div class="cursor"></div></div></div></div></div>
 <div class="rolltools row"><b>${active ? noteName(active.midi) : "Neue Note"}</b>Velocity ${number(active?.velocity ?? velocity, 0.01, 1, (x) => update("velocity", x), 0.01)} Glide (s) ${number(active?.glide ?? glide, 0, 2, (x) => update("glide", x), 0.01)}
 ${active ? ib("trash-2", () => deleteNote(active.id), "Note löschen") : ""}<span class="grow"></span><small>Ziehen zum Verschieben · Rechtsklick löscht</small></div>`;
}
function playlist() {
  const bars = range(p.bars);
  return `<div class="scroll arrangement"><div style="min-width:${p.bars * 95 + 155}px"><div class="timebar"><b>TAKTE</b>${bars.map((i) => `<span>${i + 1}</span>`).join("")}</div>
 ${p.tracks
   .map(
     (
       t,
       i,
     ) => `<div class="playlistRow" data-row="${t.id}" style="--c:${t.color}">${btn(pad(i + 1) + "　" + h(t.name), () => pick(t), "listName")}
 <div class="timeline" style="--bars:${p.bars}">${p.clips
   .filter((c) => c.track === t.id)
   .map((c) => {
     const a = p.patterns.find((x) => x.id === c.pattern);
     return `<div class="clip" data-clip="${c.id}" style="left:${(c.start * 100) / (p.bars * 16)}%;width:${((c.length || a.length) * 100) / (p.bars * 16)}%"><b>${h(a?.name || pretty(c.audio))}</b><div>${a ? noteMini(a.notes[t.id] || [], a.length) || (a.steps[t.id] || []).map((v, i) => (v ? `<em style="left:${(100 * i) / a.length}%;height:${v * 100}%"></em>` : "")).join("") : waveform(c.audio)}</div></div>`;
   })
   .join("")}<div class="cursor"></div></div></div>`,
   )
   .join("")}</div></div>
 <div class="rolltools row">${btn(icon("plus") + "Spur", trackMenu, "add")}<span class="grow"></span>Zum Platzieren klicken · Clips ziehen · Rechtsklick löscht</div>`;
}
function mixer() {
  return `<div class="mixer scroll">${p.tracks
    .map(
      (
        t,
        i,
      ) => `<div data-row="${t.id}" class="strip ${t === track ? "selected" : ""}" style="--c:${t.color}">
 ${btn(pad(i + 1) + " · " + h(t.name), () => pick(t, 1), "stripName")}
 <div class="row">${ms(t)}${knob("Pan", t.pan, -1, 1, (pan) => mix(t, { pan }), "", 0.01, 27)}</div>
 <div class="levels"><div class="marks"><span>+12</span><span>0</span><span>−12</span><span>−24</span><span>−36</span><span>−48</span><span>−60</span></div><input type="range" min="-60" max="12" step=".5" value="${t.volume}" data-change="${bind((v) => mix(t, { volume: +v }))}"><div class="meter"><div data-meter="${t.id}"></div></div></div>
 <b>${t.volume} dB</b><div class="fxlist scroll">${t.fx
   .map((x, j) =>
     btn(
       icon("power", 12) + labels[x.type],
       () => {
         selected = t.id;
         editor = 1;
         fxIndex = j;
         draw();
       },
       x.bypass ? "dim" : "",
     ),
   )
   .join("")}${btn(icon("plus", 14) + "Effekt", () => {
   selected = t.id;
   editor = 1;
   draw();
   addEffectMenu();
 })}</div></div>`,
    )
    .join("")}</div>`;
}
function art() {
  const lines = range(42)
    .map((i) =>
      path(
        range(76).map((j) => {
          const x = j * 4,
            t = i / 42,
            y =
              80 +
              t * 75 -
              51 *
                Math.exp(-(((x - 194 - 32 * t) / 42) ** 2)) *
                (1.1 + 0.36 * Math.sin(x / 16 + t * 4)) -
              32 *
                Math.exp(-(((x - 104 + 54 * t) / 32) ** 2)) *
                (1 + 0.45 * Math.sin(t * 7 + x / 20)) +
              8 * Math.sin(x / 37 + t * 8);
          return x + "," + y.toFixed(1);
        }),
        "currentColor",
        0.8,
      ),
    )
    .join("");
  return svg(290, 155, lines, "art");
}
function oscWave(w) {
  return svg(
    70,
    30,
    path(
      range(71).map((i) => {
        const t = (i / 35) % 1;
        return (
          i +
          "," +
          (
            15 -
            10 *
              (w === "sine"
                ? Math.sin(t * Math.PI * 2)
                : w === "saw"
                  ? 2 * t - 1
                  : w === "triangle"
                    ? 1 - 4 * Math.abs(t - 0.5)
                    : t < 0.5
                      ? 1
                      : -1)
          ).toFixed(2)
        );
      }),
      "currentColor",
      1.65,
    ),
    "scope",
  );
}
function envelope(inst) {
  const { attack: a, decay: d, sustain: s, release: r } = inst.params;
  const x = 10 + Math.sqrt(a) * 36,
    y = x + 20 + Math.sqrt(d) * 32,
    z = 255 - Math.sqrt(r) * 38,
    b = 62 - s * 55;
  const pts = `0,62 ${x},6 ${y},${b} ${z},${b} 278,62`;
  return `<div class="env module"><div class="cap">AMPLITUDE ENVELOPE</div>
 ${svg(
   280,
   68,
   `<polygon points="${pts}" fill="currentColor" opacity=".12"/><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.7"/>` +
     [
       [x, 6],
       [y, b],
       [z, b],
     ]
       .map(
         ([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>`,
       )
       .join(""),
   "graph",
 )}
 <div class="row">${["attack", "decay", "sustain", "release"].map((k, i) => knob(["Attack", "Decay", "Sustain", "Release"][i], inst.params[k], i === 2 ? 0 : 0.001, [2, 3, 1, 4][i], (v) => set(inst, { [k]: v }), i === 2 ? "" : "s", 0.001, 31)).join("")}</div></div>`;
}
function synth(inst) {
  const f = inst.params;
  return `<div class="synthCard">${art()}<div class="hero">TRIAD</div><small>3 OSC SYNTH</small>
 ${select(Object.keys(presets), f.preset, (x) => set(inst, { preset: x }))}</div>
 <div class="osc module"><div class="cap">OSCILLATORS</div>
 ${[1, 2, 3]
   .map(
     (i) => `<div class="oscrow"><span>OSC ${i}</span>${oscWave(f["wave" + i])}
 ${select(
   waves.map((x) => [x, x[0].toUpperCase() + x.slice(1)]),
   f["wave" + i],
   (v) => set(inst, { ["wave" + i]: v }),
 )}
 ${number(f["oct" + i], -24, 24, (v) => set(inst, { ["oct" + i]: v }))}
 ${knob("Fine", f["fine" + i], -100, 100, (v) => set(inst, { ["fine" + i]: v }), "ct", 1, 27)}
 ${knob("Level", f["level" + i], 0, 100, (v) => set(inst, { ["level" + i]: v }), "%", 1, 27)}</div>`,
   )
   .join("")}</div>${envelope(inst)}`;
}
function samplesPanel(inst) {
  const f = inst.params,
    d = inst.type === "pads";
  return `<div class="module rack"><div class="cap">${labels[inst.type]} · ${d ? "DRUM PADS" : "SAMPLER"}</div>
 ${
   d
     ? `<div class="pads">${p.tracks
         .filter((t) => t.instrument.type === "pads")
         .map((t) =>
           btn(
             h(t.name),
             () => {
               auditionTrack(t);
               pick(t);
             },
             t === track ? "active" : "",
             "Pad spielen",
             `data-pad="${t.id}" style="--pad:${t.color}"`,
           ),
         )
         .join("")}</div>`
     : '<div class="hero">GRAIN</div>'
 }</div>
 <div class="module sampleControls"><div class="row">${ib("play", () => auditionTrack(track), "Vorhören")}${select(assets(), f.sample, (sample) => set(inst, { sample, start: 0, end: 1 }))}${btn(icon("scissors") + "Slice", sliceDialog, "secondary")} ${ib("upload", () => $("#import").click(), "Import")}</div>
 <div class="trim" title="Ziehen zum Trimmen · Doppelklick für vollständiges Sample">${waveform(f.sample, 180)}<i style="left:${100 * f.start}%;right:${100 * (1 - f.end)}%"></i>${(
   f.slices || []
 )
   .slice(1, -1)
   .map((x) => `<i style="left:${100 * x}%;right:auto;border-right:none"></i>`)
   .join("")}</div>
 <div class="row">${[["Start", "start", 0, f.end - 0.001, 0.001], ["End", "end", f.start + 0.001, 1, 0.001], ["Pitch", "pitch", -36, 36, 0.1], ["Root", "root", 0, 127, 1], ...(d ? [["Choke", "choke", 0, 16, 1]] : [])].map(([label, key, min, max, step]) => knob(label, f[key], min, max, (v) => set(inst, { [key]: v }), "", step, 29)).join("")}${ib("repeat", () => set(inst, { loop: !f.loop }), "Loop", f.loop ? "green" : "")}</div></div>${envelope(inst)}`;
}
const fxNames = {
  clipper: "Soft Clipper",
  eq: "Parametric EQ",
  dynamics: "Compressor / Limiter",
  delay: "Stereo Delay",
  reverb: "Reverb",
};
function fxPanel() {
  const fx = track.fx[fxIndex] || track.fx[0];
  let sidebar = `<div class="fxchain scroll">${track.fx
    .map(
      (x, i) =>
        `<div class="row">${ib("power", () => api("set_plugin", { plugin: x.id, bypass: !x.bypass }), "Bypass", x.bypass ? "dim" : "green")}${btn(
          labels[x.type],
          () => {
            fxIndex = i;
            draw();
          },
          fx === x ? "active" : "",
        )}${ib("x", () => api("remove_effect", { plugin: x.id }), "Entfernen")}</div>`,
    )
    .join(
      "",
    )}${btn(icon("plus") + "Effekt hinzufügen", addEffectMenu, "add")}</div>`;
  if (!fx)
    return sidebar + '<div class="empty">Keine Effekte auf dieser Spur</div>';
  const f = fx.params;
  const control = (name, k, l, r, step = 1, u = "") =>
    knob(name, f[k], l, r, (v) => set(fx, { [k]: v }), u, step, 42);
  let body = "";
  if (fx.type === "clipper")
    body =
      svg(
        180,
        108,
        path(
          range(181).map((i) => [
            i,
            54 -
              50 *
                Math.tanh((i - 90) / 90 / 10 ** (f.threshold / 20)) *
                10 ** ((f.threshold + f.output) / 20),
          ]),
          "currentColor",
          2,
        ),
        "curve graph",
      ) +
      control("Threshold", "threshold", -36, 0, 0.1, "dB") +
      control("Output", "output", -24, 18, 0.1, "dB");
  if (fx.type === "dynamics")
    body =
      select(["compressor", "limiter"], f.mode, (mode) => set(fx, { mode })) +
      control("Threshold", "threshold", -60, 0, 1, "dB") +
      control("Ratio", "ratio", 1, 30, 0.1) +
      control("Attack", "attack", 0.1, 100, 0.1, "ms") +
      control("Release", "release", 5, 1500, 1, "ms") +
      "<label>Sidechain " +
      select(
        [
          ["", "Intern"],
          ...p.tracks.filter((t) => t !== track).map((t) => [t.id, t.name]),
        ],
        f.sidechain,
        (sidechain) => set(fx, { sidechain }),
      ) +
      '</label><b id="gr">GR 0 dB</b>';
  if (fx.type === "eq")
    body =
      svg(
        300,
        120,
        path(
          range(301).map((i) => [
            i,
            60 - response(f, 20 * 1000 ** (i / 300)) * 2.7,
          ]),
          "currentColor",
          2,
        ),
        "curve graph",
      ) +
      '<div class="eq">' +
      [
        ["Low Cut", "lowCut", 20, 2000],
        ["Shelf Hz", "lowFreq", 40, 1500],
        ["Low dB", "lowGain", -18, 18],
        ["Bell Hz", "midFreq", 40, 16000],
        ["Mid dB", "midGain", -18, 18],
        ["Q", "q", 0.1, 10, 0.1],
        ["Shelf Hz", "highFreq", 1000, 18000],
        ["High dB", "highGain", -18, 18],
        ["High Cut", "highCut", 1000, 20000],
      ]
        .map(
          ([label, k, l, r, s]) =>
            `<label>${label}${number(f[k], l, r, (v) => set(fx, { [k]: v }), s)}</label>`,
        )
        .join("") +
      "</div>";
  if (fx.type === "delay")
    body =
      "Sync " +
      select(
        [
          [0.25, "1/16"],
          [0.5, "1/8"],
          [0.75, "1/8 dotted"],
          [1, "1/4"],
          [1.5, "1/4 dotted"],
          [2, "1/2"],
          [4, "1/1"],
        ],
        f.sync,
        (v) => set(fx, { sync: +v }),
      ) +
      control("Feedback", "feedback", 0, 0.96, 0.01) +
      btn(
        "Ping-Pong",
        () => set(fx, { pingPong: !f.pingPong }),
        "secondary " + (f.pingPong ? "green" : ""),
      ) +
      control("Wet / Dry", "wet", 0, 1, 0.01);
  if (fx.type === "reverb")
    body =
      control("Pre-Delay", "preDelay", 0, 200, 1, "ms") +
      control("Decay", "decay", 0.1, 8, 0.01, "s") +
      control("Damping", "damping", 0, 0.98, 0.01) +
      control("Wet / Dry", "wet", 0, 1, 0.01);
  return (
    sidebar +
    `<div class="effect module ${fx.bypass ? "dim" : ""}" data-plugin="${fx.id}"><div class="cap">${labels[fx.type]} · ${fxNames[fx.type]}</div><div class="row">${body}</div></div>`
  );
}
function dock() {
  return `<section class="dock"><div class="dockhead row"><b><i class="dot"></i>${h(track.name)}</b><i class="sep"></i>
 ${btn(
   icon("keyboard-music") + "Instrument",
   () => {
     editor = 0;
     draw();
   },
   !editor ? "active" : "",
 )}
 ${btn(
   icon("audio-lines") + "Effekte <small>" + track.fx.length + "</small>",
   () => {
     editor = 1;
     draw();
   },
   editor ? "active" : "",
 )}
 <span class="grow"></span>${p.tracks.length > 1 ? ib("trash-2", () => modal("Spur entfernen?", h(track.name), "Entfernen", () => api("delete_track", { track: selected })), "Spur entfernen") : ""}${ib("pencil", renameTrack, "Spur umbenennen")}${ib("volume-2", () => auditionTrack(track), "Spur vorhören")}</div>
 <div class="modules scroll">${editor ? fxPanel() : track.instrument.type === "synth" ? synth(track.instrument) : samplesPanel(track.instrument)}</div></section>`;
}
function draw() {
  if (!p) return;
  const prev = $(".roll")?.scrollTop,
    old = $(".roll")?.dataset.track;
  const scrolling = all(".scroll").map((x) => [
    x.className,
    x.scrollTop,
    x.scrollLeft,
  ]);
  callbacks = [];
  track = p.tracks.find((t) => t.id === selected) || p.tracks[0];
  selected = track.id;
  q = p.patterns.find((x) => x.id === pat) || p.patterns[0];
  pat = q.id;
  if (!p.assets.some((x) => x.id === chosen) && !samples.includes(chosen))
    chosen = "Kick";
  if (placement !== "pattern" && !p.assets.some((x) => x.id === placement))
    placement = "pattern";
  $("#app").innerHTML =
    header() +
    browser() +
    `<article style="--c:${track.color}">${nav()}${toolbar()}${[sequence, piano, playlist, mixer][view]()}${dock()}</article>`;
  lucide.createIcons();
  all(".scroll").forEach((x) => {
    const item = scrolling.find((v) => x.className === v[0]);
    if (item) {
      x.scrollTop = item[1];
      x.scrollLeft = item[2];
    }
  });
  const el = $(".roll");
  if (el) {
    el.dataset.track = selected;
    el.scrollTop =
      old === selected
        ? prev
        : (127 - Number(el.dataset.center)) * 20 - el.clientHeight / 2 + 40;
  }
}
const dialog = $("dialog");
function modal(title, body, ok, go) {
  dialog.innerHTML = `<form><div class="row"><h2>${h(title)}</h2><span class="grow"></span><button type="button" class="ib close">×</button></div>${body}${ok ? `<button class="primary">${ok}</button>` : ""}</form>`;
  dialog.querySelector(".close").onclick = () => dialog.close();
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const args = Object.fromEntries(new FormData(e.target));
    dialog.close();
    go?.(args);
  };
  if (!dialog.open) dialog.showModal();
  lucide.createIcons();
}
function ask(title, init, ok, fn, file = false) {
  modal(
    title,
    `<input name="name" required maxlength="64" ${file ? 'pattern="[a-zA-Z0-9_ \\-]+"' : ""} value="${h(init)}">` +
      (file
        ? "<small>A–Z, 0–9, Leerzeichen, - und _ · überschreibt gleichnamige Dateien</small>"
        : ""),
    ok,
    (a) => fn(a.name),
    file,
  );
  $("dialog input").select();
}
const base = () => p.name.replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "Beat";
function saveMenu() {
  ask(
    "Projekt speichern",
    base(),
    "Speichern",
    async (name) =>
      toast("Gespeichert · " + (await api("save_project", { name }))),
    true,
  );
}
function exportMenu() {
  ask(
    "Song als WAV exportieren",
    base(),
    "WAV exportieren",
    async (name) => {
      toast("Rendere " + p.bars + " Takte …");
      const r = await api("export_wav", { name });
      toast(
        "Projektordner · " + r.file + " · " + (r.frames / SR).toFixed(2) + " s",
      );
    },
    true,
  );
}
function renameTrack() {
  ask("Spurname", track.name, "Übernehmen", (name) => mix(track, { name }));
}
function renamePattern() {
  ask("Pattern-Name", q.name, "Übernehmen", (name) => edit({ name }));
}
function newPattern() {
  ask(
    "Neues Pattern",
    "Pattern " + (p.patterns.length + 1),
    "Erstellen",
    async (name) => {
      const x = await api("create_pattern", { name });
      patternMode = true;
      pat = x.result;
      stop();
      prepare();
    },
  );
}
async function projectMenu() {
  const list = await api("list_projects");
  modal(
    "Projekt",
    `<button type="button" id="new">Neues Projekt</button><button type="button" id="rename">Umbenennen</button><button type="button" id="saveAs">Speichern …</button><button type="button" id="reset">Demo laden</button><h3>Projekt öffnen</h3>${list.map((name, i) => `<button type="button" data-open="${i}">${h(name)}</button>`).join("") || "<small>Noch keine gespeicherten Projekte</small>"}`,
  );
  $("#new").onclick = () =>
    ask("Neues Projekt", "Mein Beat", "Erstellen", (name) => {
      stop();
      patternMode = true;
      api("new_project", { name });
    });
  $("#rename").onclick = () =>
    ask("Projektname", p.name, "Übernehmen", (name) =>
      api("set_project", { name }),
    );
  $("#saveAs").onclick = saveMenu;
  $("#reset").onclick = () => {
    dialog.close();
    stop();
    api("reset_demo");
  };
  for (const b of all("[data-open]"))
    b.onclick = () => {
      dialog.close();
      stop();
      api("open_project", { name: list[b.dataset.open] });
    };
}
function mcpMenu() {
  modal(
    "Lokale Verbindung",
    "<p>Der Projektserver synchronisiert dieses Fenster mit dem stdio-Client. Starte dafür <code>node mcp.js</code> aus deinem MCP-Client. Die Konfiguration steht in README.md.</p><p>Leertaste · Play / Pause<br>Strg Z / Y · Undo / Redo<br>Strg S · Speichern</p>",
  );
}
async function addTrack(type, name, sample) {
  const { result } = await api("add_track", {
    type,
    name,
    sample,
    preset: type === "synth" ? name : undefined,
  });
  selected = result.id;
  editor = 0;
  draw();
}
function trackMenu() {
  modal(
    "Spur hinzufügen",
    '<label>Instrument<select name="type"><option value="synth">Triad · Synth</option><option value="pads">Impact · Drum Pad</option><option value="sampler">Grain · Sampler</option></select></label><select name="sound"></select>',
    "Spur hinzufügen",
    ({ type, sound }) =>
      addTrack(
        type,
        type === "synth" ? sound : pretty(sound),
        type === "synth" ? undefined : sound,
      ),
  );
  const change = () => {
    $("select[name=sound]").innerHTML = (
      $("select[name=type]").value === "synth"
        ? Object.keys(presets)
        : [...samples, ...p.assets.map((a) => a.id)]
    )
      .map((x) => `<option value="${h(x)}">${h(pretty(x))}</option>`)
      .join("");
  };
  $("select[name=type]").onchange = change;
  change();
}
function addEffectMenu() {
  modal(
    "Effekt hinzufügen",
    Object.keys(effects)
      .map(
        (key) =>
          `<button type="button" data-add="${key}">${labels[key]} · ${fxNames[key]}</button>`,
      )
      .join(""),
  );
  for (const b of all("[data-add]"))
    b.onclick = () => {
      dialog.close();
      fxIndex = track.fx.length;
      api("add_effect", { track: selected, type: b.dataset.add });
    };
}
function sliceDialog() {
  const inst = track.instrument,
    f = inst.params;
  modal(
    "Slice · " + pretty(f.sample),
    `<div id="sliceWave">${waveform(f.sample, 176)}</div><p>Im markierten Bereich klicken, um Schnittpunkte zu setzen. Rechtsklick entfernt den letzten Punkt.</p><select name="mode"><option value="pads">Neue Drum-Pads</option><option value="keys">MIDI ab C4 auf dieser Spur</option></select>`,
    "Slices zuweisen",
    ({ mode }) =>
      api("slice", {
        track: selected,
        mode,
        cuts: [...cuts].sort((a, b) => a - b),
      }),
  );
  const div = $("#sliceWave"),
    cuts = new Set();
  function marks() {
    div.querySelectorAll("i").forEach((x) => x.remove());
    for (const x of [f.start, f.end, ...cuts])
      div.insertAdjacentHTML("beforeend", `<i style="left:${x * 100}%"></i>`);
  }
  div.onclick = (e) => {
    const x = (e.clientX - div.getBoundingClientRect().left) / div.clientWidth;
    if (x > f.start && x < f.end) {
      cuts.add(x);
      marks();
    }
  };
  div.oncontextmenu = (e) => {
    e.preventDefault();
    cuts.delete([...cuts].at(-1));
    marks();
  };
  marks();
}
async function importFile(file) {
  if (!file) return;
  try {
    unlock();
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    if (decoded.length > SR * 120)
      throw Error("Maximal 120 Sekunden je Sample");
    const a = decoded.getChannelData(0),
      b = decoded.getChannelData(decoded.numberOfChannels - 1);
    const pcm = Int16Array.from(
        a,
        (x, i) => clamp((x + b[i]) / 2, -1, 1) * 32767,
      ),
      bytes = new Uint8Array(pcm.buffer);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 32000)
      bin += String.fromCharCode(...bytes.subarray(i, i + 32000));
    const { result } = await api("import_sample", {
      name: file.name.slice(0, 64),
      data: btoa(bin),
    });
    chosen = result;
    folder = "Imports";
    library = 0;
    placement = chosen;
    query = "";
    draw();
    toast("Importiert · " + file.name);
    return result;
  } catch (e) {
    toast(e.message);
  }
}
$("#import").onchange = async (e) => {
  await importFile(e.target.files[0]);
  e.target.value = "";
};
document.ondragstart = (e) => {
  const el = e.target.closest("[data-sound]");
  if (el) e.dataTransfer.setData("text/plain", el.dataset.sound);
};
document.ondragover = (e) => e.preventDefault();
document.ondrop = async (e) => {
  e.preventDefault();
  const lane = e.target.closest("[data-row]"),
    t = p.tracks.find((t) => t.id === lane?.dataset.row),
    timeline = e.target.closest(".timeline");
  const at = timeline && placeAt(e, timeline);
  let id = e.dataTransfer.getData("text/plain");
  if (e.dataTransfer.files[0]) id = await importFile(e.dataTransfer.files[0]);
  if (!id || (!samples.includes(id) && !p.assets.find((x) => x.id === id)))
    return;
  if (timeline && !samples.includes(id)) place(t.id, at, id);
  else if (t && t.instrument.type !== "synth") {
    pick(t);
    set(t.instrument, { sample: id, start: 0, end: 1, slices: [] });
  } else if (!e.dataTransfer.files[0]) addTrack("sampler", pretty(id), id);
};
function sendNote(n) {
  return api("set_note", { pattern: pat, track: selected, ...n }).then((x) => {
    activeNote = x.result;
    draw();
  });
}
function deleteNote(id) {
  api("delete_note", { pattern: pat, track: selected, id });
  activeNote = "";
}
function placeAt(e, el) {
  const box = el.getBoundingClientRect();
  return clamp(
    Math.floor(((e.clientX - box.left) * p.bars * 16) / box.width),
    0,
    p.bars * 16 - 1,
  );
}
function place(track, start, id) {
  const clip =
    id === "pattern"
      ? { pattern: pat }
      : {
          audio: id,
          offset: 0,
          length: clamp(
            ((sound(id, p.assets).length / SR) * p.bpm) / 15,
            0.0625,
            2048,
          ),
        };
  api("place_clip", { track, start, ...clip });
}
function drag(move, end) {
  const done = (e) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", done);
    end(e);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", done);
}
$("#app").onpointerdown = (e) => {
  if (e.button !== 0) return;
  const target = e.target,
    x = e.clientX,
    y = e.clientY;
  const step = target.closest("[data-step]"),
    grid = target.closest(".notation"),
    lane = target.closest(".timeline"),
    dial = target.closest(".knob input");
  if (target.closest(".trim")) {
    const el = target.closest(".trim"),
      box = el.getBoundingClientRect(),
      at = (x) => clamp((x - box.left) / box.width, 0, 1);
    if (e.detail === 2) return set(track.instrument, { start: 0, end: 1 });
    const update = (end) => ({
      start: Math.min(at(x), at(end)),
      end: Math.max(at(x), at(end)),
    });
    drag(
      (ev) => {
        const a = update(ev.clientX);
        const band = el.querySelector("i");
        band.style.left = 100 * a.start + "%";
        band.style.right = 100 * (1 - a.end) + "%";
      },
      (ev) => {
        const a = update(ev.clientX);
        if (a.end - a.start > 0.001) set(track.instrument, a);
        else draw();
      },
    );
  } else if (dial) {
    e.preventDefault();
    const v = +dial.value;
    drag(
      (ev) => {
        dial.value =
          v + ((y - ev.clientY + ev.clientX - x) * (dial.max - dial.min)) / 140;
        dial.dispatchEvent(new Event("input", { bubbles: true }));
      },
      () => {
        if (v !== +dial.value)
          dial.dispatchEvent(new Event("change", { bubbles: true }));
      },
    );
  } else if (step) {
    const t = step.closest("[data-row]").dataset.row,
      i = +step.dataset.step,
      old = q.steps[t]?.[i] || 0;
    let v = old ? 0 : 0.9;
    drag(
      (ev) => {
        if (Math.abs(ev.clientY - y) > 2) {
          v = clamp((old || 0.75) + (y - ev.clientY) / 90, 0.01, 1);
          step.classList.add("lit");
          step.style.setProperty("--v", v);
          step.textContent = Math.round(v * 100);
        }
      },
      () =>
        api("set_step", {
          pattern: pat,
          track: t,
          step: i,
          velocity: +v.toFixed(2),
        }),
    );
  } else if (grid) {
    e.preventDefault();
    const box = grid.getBoundingClientRect(),
      width = box.width / q.length,
      tone = (Y) => clamp(127 - Math.floor((Y - box.top) / 20), 0, 127),
      el = target.closest(".note");
    if (!el) {
      const start = Math.floor((x - box.left) / width / snap) * snap;
      auditionTrack(track, tone(y));
      sendNote({
        start,
        midi: tone(y),
        velocity,
        length: Math.min(q.length - start, Math.max(1, snap)),
        glide,
      });
      return;
    }
    const note = q.notes[selected].find((n) => n.id === el.dataset.note),
      n = { ...note };
    activeNote = n.id;
    auditionTrack(track, n.midi);
    drag(
      (ev) => {
        const dx = Math.round((ev.clientX - x) / width / snap) * snap;
        if (target.tagName === "I") {
          n.length = clamp(
            note.length + dx,
            Math.min(snap, q.length - n.start),
            q.length - n.start,
          );
          el.style.width = n.length * width + "px";
        } else {
          n.start = clamp(note.start + dx, 0, q.length - n.length);
          n.midi = tone(ev.clientY);
          el.style.left = n.start * width + "px";
          el.style.top = (127 - n.midi) * 20 + "px";
        }
      },
      () => (JSON.stringify(note) === JSON.stringify(n) ? draw() : sendNote(n)),
    );
  } else if (lane) {
    const el = target.closest(".clip"),
      start = placeAt(e, lane),
      t = lane.parentElement.dataset.row;
    if (!el) return place(t, start, placement);
    const clip = p.clips.find((x) => x.id === el.dataset.clip);
    drag(
      (ev) => {
        el.style.transform = `translate(${ev.clientX - x}px,${ev.clientY - y}px)`;
      },
      (ev) => {
        el.style.pointerEvents = "none";
        const dest = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest("[data-row]");
        const at = clamp(
          clip.start + placeAt(ev, lane) - start,
          0,
          p.bars * 16 - 1,
        );
        api("place_clip", {
          ...clip,
          start: at,
          track: dest?.dataset.row || t,
        });
      },
    );
  }
};
$("#app").oncontextmenu = (e) => {
  const n = e.target.closest("[data-note]"),
    c = e.target.closest("[data-clip]");
  if (n || c) {
    e.preventDefault();
    if (n) deleteNote(n.dataset.note);
    else api("delete_clip", { id: c.dataset.clip });
  }
};
$("#app").onclick = (e) => {
  const b = e.target.closest("[data-click]");
  if (b) callbacks[b.dataset.click]?.();
};
$("#app").onchange = (e) => {
  const i = e.target.dataset.change;
  if (i) callbacks[i]?.(e.target.value);
};
$("#app").oninput = (e) => {
  const el = e.target;
  if (el.id === "query") {
    query = el.value;
    draw();
    $("#query").focus();
  }
  if (el.closest(".dial")) {
    const dial = el.closest(".dial");
    dial.style.setProperty(
      "--angle",
      ((el.value - el.min) / (el.max - el.min)) * 270 + "deg",
    );
    dial.querySelector("output").textContent = el.value;
  }
};
document.onkeydown = (e) => {
  if (dialog.open || ["INPUT", "SELECT"].includes(e.target.tagName) || e.repeat)
    return;
  if (e.code === "Space") {
    e.preventDefault();
    togglePlay();
  }
  if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (["s", "z", "y"].includes(k)) {
      e.preventDefault();
      if (k === "s") saveMenu();
      else api(k === "z" && !e.shiftKey ? "undo" : "redo");
    }
  }
  if (e.key === "Delete" && view === 1 && activeNote) deleteNote(activeNote);
};
es.onerror = () => {
  connected = false;
  draw();
};
es.onopen = () => {
  connected = true;
};
let lastPaint = 0;
function animate(now = 0) {
  requestAnimationFrame(animate);
  if (now - lastPaint < 30) return;
  lastPaint = now;
  if (!p || !$("#clock")) return;
  const sample = Math.floor(position()),
    i = sample >> 10,
    step = (sample * p.bpm) / (SR * 15);
  $("#clock").textContent =
    pad(1 + Math.floor(step / 16)) +
    ":" +
    pad(1 + (Math.floor(step / 4) % 4)) +
    ":" +
    pad(1 + (Math.floor(step) % 4));
  for (const x of all("[data-vu]")) {
    let max = 0;
    if (source)
      for (let j = sample; j < sample + 1024; j += 4)
        max = Math.max(max, Math.abs(audio[x.dataset.vu][j] || 0));
    x.style.setProperty("--peak", 100 * Math.sqrt(max) + "%");
  }
  for (const x of all("[data-tick]"))
    x.classList.toggle(
      "now",
      !!source && +x.dataset.tick === Math.floor(step) % q.length,
    );
  for (const x of all(".cursor"))
    x.style.left =
      100 * (view === 1 ? (step % q.length) / q.length : step / (p.bars * 16)) +
      "%";
  for (const x of all("[data-meter]"))
    x.style.height =
      (source
        ? clamp(
            (60 +
              20 *
                Math.log10(audio.meters[x.dataset.meter]?.peak[i] || 0.0001)) /
              72,
            0,
            1,
          ) * 100
        : 0) + "%";
  if ($("#gr"))
    $("#gr").textContent =
      "GR " +
      (source ? audio.meters[selected]?.gr[i] || 0 : 0).toFixed(1) +
      " dB";
}
animate();
