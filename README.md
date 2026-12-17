# PHASE Beat Studio

Kostenlose lokale Beatmaking-App für Desktop-Browser. Das Projekt **Midnight Drive** startet mit acht Takten in 4/4 bei 140 BPM. Alle Sounds werden mit eigenem Code erzeugt.

## Start

Node.js 22 oder neuer und npm werden benötigt. Im entpackten Projektordner ausführen.

```sh
npm ci
npm start
```

[http://127.0.0.1:4173](http://127.0.0.1:4173) in einem aktuellen Chromium-Browser öffnen und **▶** drücken. Nach der Installation funktioniert die App offline. Der Server lauscht nur auf dem lokalen Rechner. Strg+C beendet ihn. Für den nächsten Start reicht `npm start`.

- **SONG** spielt die Playlist, **PAT** das gewählte Pattern. Leertaste startet und pausiert. Das Quadrat stoppt, das Schleifensymbol schaltet Loop um.
- **Sequencer** – einen Step anklicken oder vertikal ziehen, um die Velocity zu ändern. Steps zählt Sechzehntel. Swing verzögert jede zweite Sechzehntel. M und S schalten Mute und Solo. Drehregler vertikal ziehen.
- **Piano Roll** – Instrument wählen, ins Raster klicken, Note verschieben oder am rechten Rand verlängern. Rechtsklick löscht. Velocity und Glide in Sekunden unten einstellen. Glide startet bei der Tonhöhe der vorherigen Note. Das Magnetmenü ändert das Raster.
- **Playlist** – Pattern oder importiertes Audio oben wählen und in eine freie Stelle der Zielspur klicken. Jedes Pattern kann mehrere Spuren enthalten. Ein Clip spielt den Anteil der jeweiligen Zielspur. Auf mehreren Spuren platzieren, um ein ganzes Pattern zu arrangieren. Clips per Ziehen bewegen und per Rechtsklick löschen. Neue Spuren zuerst in PAT hören, danach in der Playlist platzieren.
- **Mixer** – Fader und Pan einstellen, Effekt hinzufügen, den Effektnamen für die Parameter anklicken. Ein/Aus links schaltet den Bypass. Bei Press auf der Bassspur als Sidechain die Kick wählen. Der Detektor verwendet das Signal vor Fader und Effekten.
- **Projekt** – im Menü neben PHASE neu anlegen, umbenennen, öffnen oder Demo laden. Strg+S speichert eine benannte Kopie. Strg+Z und Strg+Y navigieren durch die letzten 60 Bearbeitungen der laufenden Sitzung, einschließlich MCP. Die letzte Version bleibt in `projects/.session.json` erhalten. Benannte Kopien und WAVs werden nur bei explizitem Speichern bzw. Export überschrieben.
- **Export** rendert die vollständige Songlänge als Stereo-PCM mit 44,1 kHz und 16 Bit. Nachhall endet an der Taktgrenze. Die Dateien landen im Projektordner. Die mitgelieferten Beispiele liegen unter [demo](demo/). Bei Bedarf eine `.phase.json` direkt nach `projects/` kopieren und über das Projektmenü öffnen.

## Sounds und Effekte

| Modul | Bedienung |
| --- | --- |
| Triad | Drei Oszillatoren mit Wellenform, Halbtonversatz, Fine in Cent, Level und ADSR. Im Browser unter Presets eines von sechs eigenen Presets laden und vorhören. Auf einer Drum-Spur legt die Auswahl eine Synth-Spur an. |
| Impact | Pro Pad eine eigene Spur mit Sample-Auswahl. Pads mit derselben Choke-Nummer stoppen einander. Null deaktiviert Choke. |
| Grain | Sample-Start und -Ende, Pitch in Halbtönen, Root als MIDI-Nummer, Loop im gewählten Bereich und ADSR. |
| Slice | In Impact oder Grain einen Bereich der Wellenform ziehen, Doppelklick setzt den Bereich zurück. Unter Slice Schnittpunkte anklicken und auf neue Pads oder auf aufsteigende MIDI-Tasten ab C4 legen. Erneutes Trimmen hebt die MIDI-Zuordnung auf. |
| Contour | Grafische Frequenzkurve, Low/High Cut, zwei Shelves und Bell mit Q. |
| Ember | Soft Clipper mit Threshold und Output in dB. |
| Press | Kompressor mit Ratio oder Limiter mit festem Ceiling am Threshold, Attack, Release, Gain Reduction und Sidechain. |
| Halo | Stereohall mit Pre-Delay, Decay, Damping und Wet/Dry. |
| Orbit | Temposynchrones Delay mit Feedback, Ping-Pong und Wet/Dry. |

Audiodateien auf die App ziehen oder **Sample importieren** wählen. Samples lassen sich aus dem Browser auf Pads, Sample-Spuren und als importierte Clips in die Playlist ziehen. Die unterstützten Eingabeformate hängen vom Browser ab. Import konvertiert auf Mono-PCM mit 44,1 kHz, maximal 120 Sekunden pro Datei. Das Projekt enthält alle Imports direkt. Die Größenlimits liegen bei knapp 48 MB PCM pro Projekt, 32 Spuren, 128 Patterns, 128 Steps pro Pattern und 128 Takten. Die Summe der Spurdauern ist auf 2400 Sekunden begrenzt.

## Lokaler MCP-Server

Zuerst die App mit `npm start` starten. Der Client startet dann die stdio-Brücke mit `node /absoluter/pfad/musik/mcp.js`. Die Brücke verbindet sich mit demselben lokalen Server wie der Browser. Ein Beispiel für Codex in `~/.codex/config.toml` im vorliegenden Workspace folgt. Bei einer anderen Installation den absoluten Pfad anpassen.

```toml
[mcp_servers.phase]
command = "node"
args = ["/workspace/musik/mcp.js"]
```

Für Clients mit JSON-Konfiguration gilt die gleiche Befehlszeile.

```json
{
  "mcpServers": {
    "phase": { "command": "node", "args": ["/workspace/musik/mcp.js"] }
  }
}
```

`PHASE_DIR` konfiguriert beim Start des App-Servers den Projektordner. Standard ist `projects` neben server.js. Für einen anderen Port `PHASE_PORT` sowohl beim Server als auch im Client-Prozess setzen. Datei-Tools akzeptieren einen Basisnamen aus Buchstaben A–Z, Ziffern, Leerzeichen, Bindestrich und Unterstrich. Sie ergänzen die Endung selbst. Lesezugriffe auf symbolische Links sind gesperrt. Änderungen werden validiert und per Dateiumbenennung atomar veröffentlicht. Jeder verbundene Browser erhält die Änderung direkt über Server-Sent Events. Nur auf einem vertrauenswürdigen Rechner einsetzen, lokale Prozesse können auf den Loopback-Server zugreifen.

### Tool-Beispiele für die Demo

Zuerst `status` mit `{}` aufrufen. Das Feld `p` enthält BPM, Spuren, Instanzen, Patterns, Noten, Clips und die IDs der importierten Audiodateien. Alle Zeitpositionen und Steps beginnen bei null und zählen Sechzehntel. Die UI zählt ab eins. Dynamische IDs aus dem Ergebnis übernehmen.

| Tool | Argumente |
| --- | --- |
| set_step | `{"pattern":"p1","track":"kick","step":1,"velocity":0.81}` |
| set_note | `{"pattern":"p1","track":"bass","id":"bass0n0","start":0,"length":3,"midi":31,"velocity":0.91,"glide":0.08}` |
| get_plugin | `{"plugin":"bass-clip"}` |
| set_plugin | `{"plugin":"bass-clip","params":{"threshold":-9,"output":1.5}}` |
| transport | `{"action":"loop","loop":true}`, `{"action":"play"}` oder `{"action":"stop"}` |
| save_project, open_project, export_wav | Jeweils `{"name":"Midnight Drive"}` |

Weitere Tools über `tools/list` abrufen. Für neue Noten und Clips die ID weglassen. Für Änderungen den gesamten Noten- oder Clip-Datensatz mit ID übermitteln. `get_plugin` liefert die Wertebereiche der jeweiligen Instanz. `set_plugin` akzeptiert einzelne Parameter und bei Effekten auch `bypass`. Der Transport steuert alle offenen App-Fenster. Vor dem ersten Abspielen einmal im Browser klicken, um Web Audio freizugeben. Export und Projektbearbeitung funktionieren auch bei geschlossenem Fenster, solange der Projektserver läuft.

## Technik und Tests

`public/audio.js` berechnet die Samples für Web Audio und den WAV-Export. Ein Web Worker rendert im Browser Spuren vor und verwendet unveränderte Spuren erneut. Änderungen erscheinen direkt, der Klang wechselt nach dem Neuberechnen des Puffers. Die Verzögerung hängt von der Projektgröße ab. Die App hat kein Audio-Recording, keine externe MIDI-Geräteanbindung und keinen VST-Host.

`npm test` startet DSP-Tests sowie einen automatisierten Integrationstest mit isoliertem Projektordner, Chromium und einem stdio-MCP-Client. Port 4297 muss für den Test frei sein. Standardpfad ist `/usr/bin/chromium`. Mit der Umgebungsvariable `CHROMIUM` kann eine andere ausführbare Chromium-Datei gewählt werden. Unter macOS oder Linux lässt sich der Pfad so angeben.

```sh
CHROMIUM="/pfad/zu/chromium" npm test
```

Die eigenen Samples, Presets und der Demo-Beat sind für eigene Produktionen einschließlich kommerzieller Veröffentlichungen frei nutzbar. Es wurden keine Sounds oder Plug-in-Dateien anderer DAWs eingebunden. Für eigene Imports gelten die Rechte des jeweiligen Materials. Die Oberfläche verwendet Lucide-Icons sowie Inter und Space Grotesk aus lokalen npm-Paketen. Der MCP-Adapter verwendet das offizielle TypeScript-SDK und die Eingabeprüfung Zod. Die Lizenzen dieser Abhängigkeiten stehen in ihren Paketen.
