# vrassist

The [android-assistant](https://github.com/sparesparrow/android-assistant) voice assistant,
in a PICO 4 Ultra headset.

The headset is a thin client. The whole stack (ElevenLabs STT, `claude -p` with the
android-assistant MCP tools, ElevenLabs TTS, the AI-app drivers, Tasker) keeps running where it
already works: the rooted phone. The PICO only records the question and plays the answer.

```
PICO 4 Ultra                               rooted phone (Debian PRoot)
┌───────────────────────────┐   Tailscale   ┌──────────────────────────────────────────────┐
│ VR Assist app (pico-app/) │──── HTTPS ───▶│ tailscale serve :443                          │
│  mic foreground service,  │               │  └─ gateway/pico_gateway.py  127.0.0.1:8790   │
│  VAD, hands-free loop     │◀── reply mp3 ─│      └─ voice/http_trigger.py 127.0.0.1:8780  │
│ or the PICO browser page  │               │          └─ assistant.sh: STT → claude → TTS  │
└───────────────────────────┘               └──────────────────────────────────────────────┘
```

Why not run everything on the headset: PICO OS 5 (Android 14) can't be rooted reliably, adb on
loopback does not survive a reboot without root, the Android 14 phantom-process killer reaps
Termux/PRoot jobs, and without Google Play Services the AI-app drivers don't work. The full
comparison is in [docs/pico-port.md](docs/pico-port.md).

## What is in here

| Path | What it is |
|---|---|
| `gateway/pico_gateway.py` | The only thing the headset talks to. One voice turn, its status and stop: no shell, adb or MCP tools. Python stdlib only. |
| `gateway/web/` | A browser client for the PICO browser: tap to talk, or hands-free with voice-activity detection. No install needed. |
| `gateway/pico-gateway.sh` | `setup` (token + the `tailscale serve` line), `run`, `token`. |
| `pico-app/` | The native companion APK: a microphone foreground service that keeps listening when you switch to another panel. Java, no dependencies, about 32 KB. |
| `docs/legacy-midi-piano.md`, `unity-app/`, `esp32-firmware/` | The original Quest 1 MIDI piano prototype. It continues in [VRMIDIPiano](https://github.com/sparesparrow/VRMIDIPiano). |

## Setup

### 1. Phone (where android-assistant runs)

```bash
cd /root && git clone https://github.com/sparesparrow/vrassist
vrassist/gateway/pico-gateway.sh setup        # token in ~/.config/vrassist/pico-token
tailscale serve --bg --https=443 http://127.0.0.1:8790
vrassist/gateway/pico-gateway.sh run          # or add it to phone-services ensure
```

- The gateway uses the existing trigger, so `phone/phone-services ensure` must have
  `http_trigger.py` running. Its token is read from `/root/voice-assistant/state/http-token`.
- `--audio-dir` must be the trigger's `VA_OUT_DIR` (default `/sdcard/VoiceAssistant`), because
  the trigger only accepts recordings from there. Recordings go to `pico/` inside it and are
  deleted after each turn.
- `tailscale serve` gives a real TLS certificate. The browser client needs it: the PICO browser
  only allows the microphone on HTTPS pages.

### 2. Headset

1. Developer mode: Settings → General → About → tap Software Version 7 times; turn on USB debugging.
2. Sideload Tailscale (`adb install tailscale.apk` from pkgs.tailscale.com) and sign in to the same tailnet.
3. Pick a client:
   - **Browser (try it first):** open `https://<phone>.<tailnet>.ts.net/#token=<token>` once.
     The token is kept in the browser and removed from the address bar.
   - **App (for hands-free in the background):**
     ```bash
     adb install -r vrassist-pico.apk
     adb shell am start -n cz.sparesparrow.vrassist/.MainActivity \
       --es url https://<phone>.<tailnet>.ts.net --es token "$(ssh phone cat ~/.config/vrassist/pico-token)"
     ```
     Allow the microphone and notifications when asked. The app must be opened once after each
     reboot: Android 14 lets a microphone foreground service start only from a visible app.

## Using it

- **Mluvit**: tap, speak, tap again (or just stop talking: 1.3 s of silence sends it).
- **Handsfree**: listens continuously; speech above 2 % of full scale for 100 ms starts a
  question, 1.3 s of silence sends it. These are the same thresholds as android-assistant's
  `audio.env`. The mic is closed while the answer plays, so the reply is never heard as the
  next question.
- **Nová konverzace**: the next question starts a new Claude session (otherwise follow-ups
  within 10 minutes continue the same one, so "send it?" → "yes" confirmations work).
- **Stop**: ends the running turn on the phone (`/stop`).
- Typed questions go to `/v1/text`.

## Limits on the PICO

- The headset sleeps soon after you take it off, and nothing official turns that off. The
  assistant is meant to be used while you wear it.
- Whether the mic keeps working while a full-screen VR game is in front is not verified yet.
  It works while a 2D panel is in front.
- There is no way to bind the PICO button to the assistant on consumer PICO OS. Hands-free mode
  or the notification's "Mluvit" button are the triggers. A wake word (openWakeWord) is the next step.

## Tests

```bash
cd gateway && python3 -m pytest -q                       # 11 tests, fake trigger
cd pico-app && ./gradlew testReleaseUnitTest assembleRelease   # VAD, WAV, client tests + APK
```
