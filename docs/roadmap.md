# VR Assist roadmap

What is built and what comes next. Ideas come from the planning sessions in December 2026.

## Direction

- **The headset is enough.** No rooted phone, ideally no setup on a phone at all. The rooted
  phone stays a supported backend, not a requirement.
- **Keep it simple for the user.** One app, one pairing step, sensible defaults.
- **Small, testable steps.** Each feature lands on its own branch with tests that run without
  the headset, and is merged when it works on the PICO.

### Standalone on the headset, step by step

1. [ ] **Direct backend in the gateway** (branch `standalone-backend`): ElevenLabs STT/TTS and
       `claude -p` called directly, so the gateway runs on any Linux (studijko today, the headset
       tomorrow) without android-assistant.
2. [ ] **Gateway in Termux + PRoot on the PICO**: Debian PRoot with Node and Claude Code (the
       glibc binary needs PRoot, not plain Termux), the gateway on 127.0.0.1. Verify Termux
       survives the Android 14 phantom-process killer (Developer options → "Disable child process
       restrictions").
3. [ ] **Our own terminal app** instead of stock Termux: build Termux from source under our package
       name (it is GPLv3, so our app becomes GPLv3 too; the terminal-view/emulator libraries are
       separate modules worth reusing), with PRoot bootstrap, the gateway and a foreground service
       in one APK.
4. [ ] **Out of the PRoot into the OS without root**: Shizuku (paired once over wireless
       debugging, restarted after each reboot) or adb over wireless debugging to 127.0.0.1, giving
       uid-2000 powers: taps, `am start`, `uiautomator dump`, screenshots. Same tools as
       android-assistant's `droid` CLI, pointed at the headset.
5. [ ] **MCP server for the headset itself** (`pico_status`, `screen`, `act`, `open`, `install`), the
       PICO counterpart of android-assistant's server.

## Done

- **Thin voice client** (`gateway/`, `pico-app/`, browser page): the PICO records, the phone's
  android-assistant answers.
- **Room anchors with prompt menus** (`mr-app/`, `gateway/objects.py`): anchors placed in
  passthrough, a ring of prompt tiles per object type, hold-to-ask with the object as context,
  replies spoken from the object, menu order learned from use.

## Next: anchors

- [ ] Edit object properties in the headset (MQTT topic, entity, notes) instead of
      `pico-gateway.sh prop`. Voice works for this too: "nastav topic na…".
- [ ] Fast path without the LLM: tiles with a fixed MQTT payload (toggle, brightness) published
      straight from the gateway, for sub-second light switching.
- [ ] Move the prompt templates to mcp-prompts: one profile per object type (`vrassist-objects`),
      with `types.json` as the offline fallback.
- [ ] Re-align all anchors in one move after the guardian boundary is redrawn (grab one anchor,
      the others follow).
- [ ] Native PICO spatial anchors if the OpenXR vendors plugin gains them (none today).
- [ ] Hand tracking: pinch to select, palm-up to open the general assistant.

## Floating conversations (planned)

Messages from WhatsApp, Signal, Telegram and SMS, and calls, as bubbles floating around the user.

- [ ] Phone side: a conversations source in android-assistant (notification listener plus the
      existing uiautomator drivers) exposed through the gateway as `/v1/conversations`.
- [ ] Each bubble shows the last messages and a drafted reply.
- [ ] Focus: point at a bubble (ray or hand), or look at it. PICO 4 Ultra has no eye tracking,
      so "look" means head gaze with a short dwell; the focused bubble comes closer and the rest
      dim.
- [ ] Dictate into the focused conversation.
- [ ] **Send / Upravit / Zahodit buttons.** Nothing is sent without the user's click on Odeslat.
      The click is the confirmation that android-assistant's safety model already requires: the
      gateway passes it on with the tool's confirmation token. Calls get a "Zavolat" button that
      only starts dialling.
- [ ] Calendar: today's events as a strip; create events by voice with the same confirm button.

## Controller and triggers

- [ ] Wake word on the headset (openWakeWord) in the companion app and the MR app.
- [ ] Repeat the last answer (B double-press), cancel (Y double-press).
- [ ] Point and ask: "co to je?" / "zapamatuj si tohle" at a spot with no anchor creates a note
      anchor. Note: consumer PICO OS does not give apps the camera image, so the assistant can't
      see the object, only its anchor and what the user says.

## Third-party apps to build on

| App | Why | Integration |
|---|---|---|
| Home Assistant Companion (minimal flavour, no Google services) | Entities, scenes, notifications for the anchors | HA REST/WebSocket API from the gateway; the app for HA's own UI panels |
| Tailscale | Reach studijko / the phone / HA from anywhere | Sideload from pkgs.tailscale.com |
| Shizuku | adb-level OS control without root | Its API from our app (step 4 above) |
| ALVR | Open-source PC streaming, scriptable | Launch and status from the assistant |
| Termux (source) | Terminal + PRoot base for our own app | Build from GitHub in our pipeline (GPLv3) |

## APKs without the PICO store

- [ ] **Our own APKs from CI** (branch `apk-pipeline`): GitHub Actions builds `pico-app` and `mr-app`
      from source, signs them with one key, publishes the APK with its SHA-256 and the signing
      certificate fingerprint.
- [ ] **Verify before install**: `scripts/verify-apk.sh` checks the signature with apksigner and the
      certificate fingerprint against a pinned allowlist (`apk-sources.json`); `install-apk.sh` only
      installs what passes (adb now, Shizuku later).
- [ ] **Third-party APKs** from an approved source list only (GitHub releases, F-Droid repos), the
      same fingerprint pinning, updates tracked like Obtainium / Droid-ify do.
- [ ] **Assistant command** "najdi a nainstaluj X": searches the approved sources only, shows what it
      found (source, version, fingerprint) and installs after the user confirms.

## MIA agents in AR

The MIA crew as presences in the room. MIA's roles are fixed (orchestrator, evaluator,
executor) and personas are data (ADR-0015), which maps well onto anchors.

- [ ] **Agent stations**: an anchor type per role, in the role's colour from `mia/agents/AGENTS.md`
      (orchestrator gold `#e8a835`, evaluator blue `#5b8fb9`, executor cyan `#00e5ff`). The
      station's menu holds that role's prompts; its reply is spoken from its position in the
      persona's voice.
- [ ] **Personas as data**: the gateway passes a persona id to the backend (system prompt + TTS voice),
      so Holly, Rimmer and Kryten, or any future persona, are a data package, not code.
- [ ] **Visible hand-offs**: a task travels as a token from orchestrator to evaluator to executor,
      and an approval gate shows an explicit "Schválit" button, the same rule as Odeslat.
- [ ] **Avatars later**: start with abstract animated shapes (an orb or glyph that pulses with the
      voice), then original stylised 3D figures. Like ADR-0015 says for voices: original designs
      only, no likeness of the show's characters or actors.
- [ ] **New agents** for this project: a "správce domu" agent for Home Assistant anchors, an
      "instalátor" agent for the APK pipeline.

## Platform

- [ ] Stream the reply as it is generated (sentence by sentence) instead of a whole mp3.
- [ ] Add the gateway to android-assistant's `phone-services ensure` watchdog.
- [ ] Test the mic while a full-screen VR app is in front (unverified on PICO OS 5).
