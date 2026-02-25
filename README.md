# VR MIDI Piano Controller

**Meta Quest 1 + ESP32-S3 MIDI Bridge**

Turn your Quest VR headset into a MIDI controller. Point your Touch controllers at virtual piano keys, assign colors, and play music through your DAW.

## Architecture

```
Quest 1 (Unity) → Bluetooth Serial → ESP32-S3 → USB MIDI → DAW
```

- **Quest 1**: VR piano with raycast laser pointer, color assignment UI
- **ESP32-S3**: Bluetooth-to-MIDI bridge, USB Device class-compliant
- **Protocol**: Binary `<START><NOTE><VEL><CMD><END>` at 115200 baud

## Quick Start

### Prerequisites
- Meta Quest 1 (or Quest 2/3)
- ESP32-S3 dev board
- PC with DAW (Ableton, FL Studio, etc.)
- Unity 2021.3 LTS + Meta XR All-In-One SDK

### 1. ESP32 Firmware

```bash
cd esp32-firmware
pio run --target upload
```

**Connections:**
- GPIO 4: Sustain pedal (optional)
- GPIO 5: WS2812B LED strip (optional)
- GPIO 8/9: I2C OLED display (optional)
- USB: To PC for MIDI

### 2. Unity VR App

1. Open `unity-app/` in Unity 2021.3
2. Import Meta XR All-In-One SDK
3. Build for Android (API 29+)
4. Sideload to Quest via SideQuest or ADB

**Setup:**
- Pair Quest with ESP32 Bluetooth ("VR-Piano-ESP32")
- Launch VR app
- Point controller at keys, pull trigger to play
- Use color palette to assign key colors

### 3. DAW Configuration

1. Connect ESP32 to PC via USB
2. Select "VR-Piano MIDI-Bridge" as MIDI input
3. Load instrument plugin
4. Play!

## Project Structure

```
vr-midi/VRMIDIPiano/
├── docs/
│   └── architecture/
│       └── system-design.md      # Protocol & data flow specs
├── unity-app/
│   └── Assets/
│       └── Scripts/
│           ├── VRPianoController.cs   # Raycast piano interaction
│           ├── BluetoothMIDI.cs       # BT Serial communication
│           └── ColorPicker.cs         # VR color palette UI
├── esp32-firmware/
│   ├── platformio.ini            # PlatformIO config
│   └── src/
│       └── main.cpp              # ESP32 bridge firmware
├── tests/                        # Integration tests
└── PROGRESS.md                   # Development log
```

## Protocol Specification

### Binary Frame (5 bytes)

| Byte | Field     | Value    | Description              |
|------|-----------|----------|--------------------------|
| 0    | START     | 0xAA     | Frame start marker       |
| 1    | NOTE      | 0-127    | MIDI note number         |
| 2    | VEL       | 0-127    | Velocity                 |
| 3    | CMD       | 0x01/0x02| NOTE_ON / NOTE_OFF       |
| 4    | END       | 0x55     | Frame end marker         |

### MIDI Note Mapping (88 keys)

Notes 21-108 mapped to A0-C8. Middle C = Note 60.

## Hardware Features

- **Sustain Pedal**: GPIO input with pullup
- **LED Strip**: WS2812B syncs with VR key colors
- **OLED Display**: Shows connection status, note count
- **RTP-MIDI**: Optional Wi-Fi MIDI (compile-time flag)

## Latency

Target: <50ms end-to-end
- VR Input: ~14ms (72Hz)
- Bluetooth: ~10ms
- USB MIDI: <10ms
- DAW Buffer: ~20ms

## Development

### Multi-Agent Setup

Project uses `claude` CLI with specialized agents defined in `agents.json`:
- `@architect` - System design & protocols
- `@unity-dev` - Unity VR implementation  
- `@esp32-dev` - Embedded firmware
- `@tester` - QA & latency testing
- `@reviewer` - Code review
- `@innovator` - Advanced features

### Building

```bash
# ESP32
pio run -e esp32-s3

# Unity (manual)
# Build → Build Settings → Android → Build And Run
```

## License

MIT - See LICENSE file

## Credits

Built with:
- [MIDIUSB_ESP32](https://github.com/aselectroworks/MIDIUSB_ESP32)
- [Arduino-AppleMIDI](https://github.com/lathoub/Arduino-AppleMIDI-Library)
- [FastLED](https://github.com/FastLED/FastLED)
- Meta XR SDK
