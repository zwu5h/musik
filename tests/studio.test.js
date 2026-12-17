import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { connect } from "./client.js";
import { frames, render, SR, wav } from "../public/audio.js";
import { demo } from "../public/model.js";
test("stdio MCP, offene App, Undo, Speichern, Export und Editor-Gesten", async (t) => {
  const dir = fs.mkdtempSync("test-projects-"),
    port = "4297";
  const server = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PHASE_DIR: dir, PHASE_PORT: port },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => {
    server.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Serverstart");
    }),
  ]);
  const { page, client, call, close } = await connect(port);
  t.after(close);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(7500);
  const click = (x) => page.locator(x).first().click(),
    wait = (x) => page.waitForSelector(x);
  const tab = (i) => click("nav button:nth-child(" + i + ")");
  const capture = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + "/" + name + ".png",
      });
  };
  await wait(".lane");
  const initial = await call("status");
  assert.equal(initial.p.bars, 8);
  assert.equal(initial.p.bpm, 140);
  assert.equal(initial.clients, 1);
  assert.ok((await client.listTools()).tools.length >= 20);
  const step = '[data-row="kick"] [data-step="1"]';
  const args = { pattern: "p1", track: "kick", step: 1, velocity: 0.81 };
  await call("set_step", args);
  await wait(step + ".lit");
  assert.equal(
    await page.locator(step).evaluate((x) => x.style.getPropertyValue("--v")),
    "0.81",
  );
  await click(".history button");
  await wait(step + ":not(.lit)");
  await call("redo");
  await wait(step + ".lit");
  console.log("Kick 2 mit Velocity 0.81, UI Undo und MCP Redo OK");
  await tab(2);
  const note = initial.p.patterns[0].notes.bass[0];
  await call("set_note", {
    ...note,
    pattern: "p1",
    track: "bass",
    midi: 31,
    glide: 0.08,
  });
  await wait('[data-note="' + note.id + '"][data-midi="31"]');
  await capture("piano");
  console.log("808 geändert, G1 sichtbar");
  await click(".dockhead button:nth-of-type(2)");
  await call("set_plugin", {
    plugin: "bass-clip",
    params: { threshold: -9, output: 1.5 },
  });
  await wait('[data-plugin="bass-clip"] input[value="-9"]');
  await wait('[data-plugin="bass-clip"] input[value="1.5"]');
  await capture("fx");
  console.log("Soft Clipper -9 / +1.5 dB sichtbar");
  await call("save_project", { name: "Acceptance" });
  const snapshot = (await call("status")).p;
  await call("reset_demo");
  await wait('[data-plugin="bass-clip"] input[value="-6"]');
  await call("open_project", { name: "Acceptance" });
  await wait('[data-plugin="bass-clip"] input[value="-9"]');
  await wait('[data-note="' + note.id + '"][data-midi="31"]');
  await tab(1);
  await wait(step + ".lit");
  assert.deepEqual((await call("status")).p, snapshot);
  const exported = await call("export_wav", { name: "Acceptance" });
  const pcm = fs.readFileSync(dir + "/Acceptance.wav");
  assert.equal(exported.frames, 604800);
  assert.equal(pcm.length, 44 + frames(128, 140) * 4);
  assert.equal(pcm.readUInt32LE(24), 44100);
  assert.equal(pcm.readUInt16LE(22), 2);
  let sum = 0,
    peak = 0;
  for (let i = 44; i < pcm.length; i += 2) {
    const x = pcm.readInt16LE(i) / 32768;
    peak = Math.max(peak, Math.abs(x));
    sum += x * x;
  }
  const rms = Math.sqrt(sum / (2 * 604800));
  assert.ok(rms > 0.03 && peak < 1);
  console.log({ peak, rms, seconds: exported.frames / SR });
  const expected = wav(render(snapshot));
  assert.ok(Buffer.from(expected).equals(pcm));
  await call("transport", { action: "loop", loop: false });
  await call("transport", { action: "play" });
  await page.waitForFunction(
    () => document.querySelector("#clock").textContent !== "01:01:01",
  );
  await tab(4);
  await page.waitForFunction(() =>
    [...document.querySelectorAll("[data-meter]")].some(
      (x) => parseFloat(x.style.height) > 0,
    ),
  );
  await capture("mixer");
  await call("transport", { action: "stop" });
  await page.waitForFunction(
    () => document.querySelector("#clock").textContent === "01:01:01",
  );
  await tab(3);
  await capture("playlist");
  await tab(1);
  await click("[data-row=kick] .channelName");
  await capture("pads");
  await page
    .locator("#import")
    .setInputFiles({
      name: "one.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(wav(render(demo(), "p1"))),
    });
  await wait('[data-sound]:has-text("one.wav")');
  await page.dragAndDrop(
    '[data-sound]:has-text("one.wav")',
    "[data-row=kick] .channelName",
  );
  await page.waitForFunction(
    () =>
      document.querySelector(".sampleControls select").selectedOptions[0]
        .textContent === "one.wav",
  );
  await click(".sampleControls .secondary");
  await click("#sliceWave");
  await page.selectOption("select[name=mode]", "keys");
  await click("dialog .primary");
  await wait(".trim i:nth-of-type(2)");
  assert.equal(
    (await call("get_plugin", { plugin: "kick-inst" })).params.slices.length,
    3,
  );
  await tab(3);
  await page.dragAndDrop(
    '[data-sound]:has-text("one.wav")',
    "[data-row=kick] .timeline",
  );
  await wait('.clip:has-text("one.wav")');
  console.log("Import, Drag-and-drop, Slice auf MIDI und Audioclip OK");
  await tab(1);
  await click("[data-row=bass] .miniroll");
  const grid = page.locator(".notation");
  const box = await grid.boundingBox(),
    roll = await page.locator(".roll").boundingBox();
  const x = box.x + box.width * 0.34,
    y = roll.y + roll.height / 2 - 70;
  await page.mouse.click(x, y);
  await wait(".note.focus");
  async function move(selector, dx, dy) {
    const box = await page.locator(selector).boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  }
  const original = +(await page
    .locator(".note.focus")
    .getAttribute("data-midi"));
  await move(".note.focus", box.width / 16, 20);
  await wait('.note.focus[data-midi="' + (original - 1) + '"]');
  await move(".note.focus i", box.width / 16, 0);
  await page.waitForFunction(
    () => document.querySelector(".note.focus").style.width === "12.5%",
  );
  await page.locator(".note.focus").click({ button: "right" });
  await page.waitForSelector(".note.focus", { state: "detached" });
  assert.equal((await call("status")).p.patterns[0].notes.bass.length, 5);
  console.log("Noten setzen, verschieben, verlängern und löschen OK");
  await tab(1);
  await move(".toolbar .knob input", 0, -35);
  await page.waitForFunction(
    () => document.querySelector(".swing").textContent === "37%",
  );
  assert.equal((await call("status")).p.patterns[0].swing, 37);
  await click(".picker .ib");
  await page.fill("dialog input", "Test Pattern");
  await click("dialog .primary");
  await page.waitForFunction(
    () =>
      document.querySelector(".picker select").selectedOptions[0]
        .textContent === "Test Pattern",
  );
  await click(".laneFoot .add");
  await page.selectOption("select[name=type]", "sampler");
  await page.selectOption("select[name=sound]", "Bell");
  await click("dialog .primary");
  await wait(".sampleControls");
  await move(".trim", 90, 0);
  await page.waitForFunction(
    () => parseFloat(document.querySelector(".trim i").style.left) > 0,
  );
  await click(".dockhead button:nth-of-type(2)");
  await click(".fxchain .add");
  await click("[data-add=eq]");
  await wait(".eq");
  await capture("eq");
  const state = (await call("status")).p;
  const sampler = state.tracks.at(-1);
  assert.equal(sampler.instrument.params.sample, "Bell");
  assert.equal(sampler.fx[0].type, "eq");
  assert.ok(sampler.instrument.params.start > 0);
  const id = (
    await call("add_track", {
      type: "synth",
      name: "Test Bass",
      preset: "Voltage Bass",
    })
  ).result.id;
  const pattern = (
    await call("create_pattern", { length: 32, name: "Variation" })
  ).result;
  await call("set_note", { pattern, track: id, midi: 36, length: 4, start: 0 });
  await call("place_clip", { pattern, track: id, start: 0 });
  const side = (await call("add_effect", { track: id, type: "dynamics" }))
    .result.id;
  await call("set_plugin", {
    plugin: side,
    params: { sidechain: "kick", ratio: 6 },
  });
  await call("mix", { track: id, volume: -3, pan: 0.15 });
  await call("set_tempo", { bpm: 145 });
  await wait('.bpm input[value="145"]');
  await call("save_project", { name: "Extended" });
  await call("reset_demo");
  await call("open_project", { name: "Extended" });
  const after = (await call("status")).p;
  assert.equal(after.tracks.at(-1).fx[0].params.sidechain, "kick");
  assert.equal(after.tracks.at(-1).volume, -3);
  assert.equal(after.clips.at(-1).pattern, pattern);
  assert.deepEqual(after.tracks.at(-2), sampler);
  assert.equal(after.assets.length, 1);
  console.log(
    "UI-Drehregler, Spur und Pattern anlegen, Trim, EQ und MCP-Mix OK",
  );
  for (const [name, args] of [
    ["export_wav", { name: "../outside" }],
    ["set_tempo", { bpm: 400 }],
    ["set_plugin", { plugin: "bass-clip", params: { threshold: 6 } }],
    ["set_step", { pattern: "p1", track: "ghost", step: 0, velocity: 1 }],
  ]) {
    await assert.rejects(call(name, args));
  }
  fs.symlinkSync("../package.json", dir + "/link.phase.json");
  await assert.rejects(call("open_project", { name: "link" }));
  assert.deepEqual(errors, []);
});
