# Development Pipeline Workflow

## Phase 1: Architecture & Planning (Architect)
1. Define Quest ↔ ESP32 protocol (JSON or binary)
2. Specify MIDI mapping (88 keys, velocity curves)
3. Create component diagram
4. Output: `docs/architecture/system-design.md`

## Phase 2: Unity VR Implementation (Unity-Dev)
1. Setup Meta XR SDK in Unity project
2. Implement raycast piano interaction
3. Create color assignment UI
4. Integrate Bluetooth Serial plugin
5. Output: `unity-app/Assets/Scripts/` + test scene

## Phase 3: ESP32 Firmware (ESP32-Dev)
1. Setup PlatformIO project
2. Implement BT Serial receiver
3. Add USB MIDI Device (MIDIUSB_ESP32)
4. Optional: RTP-MIDI with Arduino-AppleMIDI
5. Output: `esp32-firmware/src/main.cpp`

## Phase 4: Integration Testing (Tester)
1. Test Quest → ESP32 BT pairing
2. Verify MIDI output in DAW
3. Measure latency with MIDI-OX
4. Stress test (rapid notes, long sessions)
5. Output: `tests/integration-results.md`

## Phase 5: Code Review (Reviewer)
1. Review all code commits
2. Check architecture compliance
3. Validate MIDI spec adherence
4. Output: `docs/review-checklist.md`

## Phase 6: Innovation & Polish (Innovator)
1. Add LED sync (VR colors → ESP32 WS2812B)
2. Implement OLED status display
3. Explore MPE support
4. MCP workflow automation
5. Output: `docs/advanced-features.md`
