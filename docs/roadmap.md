# VR Assist roadmap

What is built and what comes next. Ideas come from the planning sessions in December 2026.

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

## Platform

- [ ] Stream the reply as it is generated (sentence by sentence) instead of a whole mp3.
- [ ] Add the gateway to android-assistant's `phone-services ensure` watchdog.
- [ ] Test the mic while a full-screen VR app is in front (unverified on PICO OS 5).
