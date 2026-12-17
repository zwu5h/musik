import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { commands, validate, pluginInfo, get } from "./commands.js";
import { demo } from "./public/model.js";
import { render, wav } from "./public/audio.js";
const root = path.dirname(fileURLToPath(import.meta.url)),
  port = Number(process.env.PHASE_PORT || 4173);
const dir = path.resolve(process.env.PHASE_DIR || path.join(root, "projects"));
fs.mkdirSync(dir, { recursive: true });
const file = (name) => path.join(dir, name);
function save(name, data) {
  const tmp = file("." + randomUUID());
  fs.writeFileSync(tmp, data, { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, file(name));
}
function read(name) {
  if (!fs.lstatSync(file(name)).isFile())
    throw Error("Keine reguläre Projektdatei");
  const fd = fs.openSync(
    file(name),
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
  );
  try {
    if (!fs.fstatSync(fd).isFile()) throw Error("Keine Projektdatei");
    return validate(JSON.parse(fs.readFileSync(fd, "utf8")));
  } finally {
    fs.closeSync(fd);
  }
}
const session = ".session.json";
let p = fs.existsSync(file(session)) ? read(session) : validate(demo()),
  revision = 0,
  loop = true;
const clients = new Set(),
  undo = [],
  redo = [];
function state() {
  return { p, revision, loop, undo: undo.length > 0, redo: redo.length > 0 };
}
function send(event) {
  for (const res of clients)
    res.write("data: " + JSON.stringify(event) + "\n\n");
}
function run(key, args) {
  if (!Object.hasOwn(commands, key)) throw Error("Unbekannter Befehl");
  const cmd = commands[key],
    a = cmd.input.parse(args),
    filename = a.name + ".phase.json";
  switch (key) {
    case "status":
      return {
        ...state(),
        p: { ...p, assets: p.assets.map(({ id, name }) => ({ id, name })) },
        clients: clients.size,
      };
    case "get_plugin":
      return pluginInfo(p, a.plugin);
    case "list_projects":
      return fs
        .readdirSync(dir)
        .filter((x) => x.endsWith(".phase.json"))
        .map((x) => x.slice(0, -11));
    case "save_project":
      save(filename, JSON.stringify(p));
      return filename;
    case "export_wav": {
      const data = wav(render(p));
      save(a.name + ".wav", data);
      return {
        file: a.name + ".wav",
        frames: (data.length - 44) / 4,
        rate: 44100,
      };
    }
    case "transport":
      if (a.pattern) get(p.patterns, a.pattern);
      if (a.action === "loop") loop = a.loop ?? !loop;
      send({ transport: { ...a, loop } });
      return { clients: clients.size, loop };
  }
  let next, result;
  if (key === "undo" || key === "redo") {
    const src = key === "undo" ? undo : redo;
    next = src.at(-1);
    if (!next) throw Error("Verlauf ist leer");
    save(session, JSON.stringify(next));
    src.pop();
    (key === "undo" ? redo : undo).push(p);
  } else {
    if (key === "open_project") next = read(filename);
    else if (key === "reset_demo") next = demo();
    else {
      next = {
        ...structuredClone({ ...p, assets: [] }),
        assets: p.assets.slice(),
      };
      result = cmd.fn(next, a);
      next = validate(next);
    }
    save(session, JSON.stringify(next));
    undo.push(p);
    if (undo.length > 60) undo.shift();
    redo.length = 0;
  }
  p = next;
  revision++;
  send(state());
  return { revision, result };
}
const staticFiles = {
  "/": "public/index.html",
  "/icons.js": "node_modules/lucide/dist/umd/lucide.min.js",
  "/inter.woff2":
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "/space.woff2":
    "node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
};
const server = http.createServer(async (req, res) => {
  const url = req.url,
    host = req.headers.host;
  try {
    if (
      !["localhost:" + port, "127.0.0.1:" + port].includes(host) ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    )
      throw Error("Nur lokal");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'",
    );
    res.setHeader("Cache-Control", "no-store");
    if (url === "/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      clients.add(res);
      res.write("data: " + JSON.stringify(state()) + "\n\n");
      res.on("close", () => clients.delete(res));
      return;
    }
    if (
      req.method === "POST" &&
      url === "/api" &&
      req.headers["content-type"] === "application/json"
    ) {
      let body = [],
        size = 0;
      for await (const b of req) {
        size += b.length;
        if (size > 18000000) throw Error("Datei zu groß");
        body.push(b);
      }
      const { key, args } = JSON.parse(Buffer.concat(body));
      const result = run(key, args);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
      return;
    }
    let src =
      staticFiles[url] ||
      (/^\/[a-z]+\.(js|css)$/.test(url) ? "public" + url : null);
    if (!src || !fs.existsSync(path.join(root, src))) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader(
      "Content-Type",
      { js: "text/javascript", css: "text/css", woff2: "font/woff2" }[
        url.split(".").pop()
      ] || "text/html; charset=utf-8",
    );
    res.end(fs.readFileSync(path.join(root, src)));
  } catch (e) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: e.message.slice(0, 600) }));
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log("Phase • http://127.0.0.1:" + port + " • " + dir),
);
