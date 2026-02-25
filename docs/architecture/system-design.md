# VR MIDI Piano Controller - System Architecture

## Overview
Quest 1 VR headset sends MIDI events via Bluetooth Serial to ESP32-S3, which bridges to USB MIDI for DAW integration.

## Data Flow
```
┌─────────────┐      BT Serial      ┌─────────────┐     USB MIDI     ┌─────────┐
│  Quest 1    │ ═══════════════════► │  ESP32-S3   │ ═══════════════► │   DAW   │
│  (Unity)    │  115200 baud, SPP    │  (Bridge)   │   Class-Compliant│  (PC)   │
└─────────────┘                      └─────────────┘                  └─────────┘
      │                                    │
      │         Binary Protocol            │
      │    <START><NOTE><VEL><CMD><END>    │
      │         5 bytes/frame              │
```

## Binary Protocol Specification

### Frame Format
| Byte | Name   | Value Range | Description                    |
|------|--------|-------------|--------------------------------|
| 0    | START  | 0xAA        | Frame start marker             |
| 1    | NOTE   | 0-127       | MIDI note number               |
| 2    | VEL    | 0-127       | Velocity (0 = note off)        |
| 3    | CMD    | 0x01/0x02   | 0x01=NOTE_ON, 0x02=NOTE_OFF    |
| 4    | END    | 0x55        | Frame end marker               |

### Special Commands
| CMD | Description                    |
|-----|--------------------------------|
| 0xF0 | SysEx start (extended)        |
| 0xF7 | SysEx end                     |
| 0xFF | Keep-alive ping (every 1s)    |

## MIDI Note Mapping (88-Key Piano)

### Range: Note 21 (A0) to 108 (C8)
```
Octave  C   C#  D   D#  E   F   F#  G   G#  A   A#  B
───────────────────────────────────────────────────────
0       -   -   -   -   -   -   -   -   -   21  22  23
1       24  25  26  27  28  29  30  31  32  33  34  35
2       36  37  38  39  40  41  42  43  44  45  46  47
3       48  49  50  51  52  53  54  55  56  57  58  59
4       60  61  62  63  64  65  66  67  68  69  70  71
5       72  73  74  75  76  77  78  79  80  81  82  83
6       84  85  86  87  88  89  90  91  92  93  94  95
7       96  97  98  99  100 101 102 103 104 105 106 107
8       108 -   -   -   -   -   -   -   -   -   -   -
```

### Middle C = Note 60 (C4)

## Latency Budget (< 50ms Target)

| Stage                    | Budget | Notes                              |
|--------------------------|--------|------------------------------------|
| VR Input → Unity Event   | 5ms    | OVR poll at 72Hz (~14ms max)       |
| Unity → BT Serial TX     | 3ms    | Android BT stack                   |
| BT Transmission          | 10ms   | SPP at 115200 baud                 |
| ESP32 Parse → MIDI       | 5ms    | Simple state machine               |
| USB MIDI → DAW           | 20ms   | USB + OS audio buffer              |
| DAW → Audio Out          | 7ms    | ASIO/CoreAudio low-latency mode    |
| **Total**                | **50ms** | Worst-case estimate              |

## Component Responsibilities

### Unity (Quest 1)
- Raycast from controller to piano keys
- LineRenderer for laser pointer visual
- Color assignment UI in VR space
- Binary protocol encoding
- Bluetooth Serial transmission (SPP)

### ESP32-S3
- Bluetooth Serial receiver (Classic BT)
- Protocol parser with state machine
- USB MIDI device emulation
- GPIO for hardware expansion (pedals, LEDs)

## Error Handling

### BT Disconnect
- Unity: Show reconnect UI, buffer events locally (1s max)
- ESP32: Enter advertising mode, blink LED

### Protocol Errors
- Frame corruption: Discard, wait for next START byte
- Timeout: Reset parser state
- Buffer overflow: Drop oldest frame

## Future Extensions
1. **RTP-MIDI**: Wi-Fi alternative for network DAWs
2. **BLE-MIDI**: For devices that support it (not Quest 1)
3. **MPE**: Polyphonic expression, per-note pitch bend
4. **LED Sync**: WS2812B strip mirrors VR key colors
5. **OLED Display**: Show current octave, channel, connection status

---
*Document Version: 1.0*
*Created: 2025-02-25*
