# Quick Start Guide

## Hardware Setup

### ESP32-S3 Wiring

```
ESP32-S3 DevKitC
├── USB-C → PC (MIDI output)
├── GPIO 4 → Sustain pedal (NC, pulled to GND when pressed)
├── GPIO 5 → WS2812B DIN (LED strip, optional)
├── GPIO 8 → OLED SDA (I2C, optional)
├── GPIO 9 → OLED SCL (I2C, optional)
└── 3.3V/GND → Power for peripherals
```

### Bill of Materials

| Component | Qty | Notes |
|-----------|-----|-------|
| ESP32-S3-DevKitC | 1 | Any S3 dev board |
| Sustain Pedal | 1 | Keyboard damper pedal |
| WS2812B Strip | 1m | 88 LEDs for full piano |
| SSD1306 OLED | 1 | 128x64 I2C display |
| Resistors | 2 | 10k for pedal pullup |

## Software Setup

### 1. ESP32 Firmware

```bash
cd esp32-firmware

# Install dependencies
pio pkg install

# Build and upload
pio run --target upload --upload-port /dev/ttyUSB0

# Monitor serial output
pio device monitor
```

**Expected Serial Output:**
```
=================================
  VR MIDI Piano Controller
  ESP32-S3 Firmware v1.0
=================================

Initializing LED strip...
LED strip ready.
Initializing OLED display...
OLED display ready.
Initializing Bluetooth Serial...
Bluetooth device name: VR-Piano-ESP32
Bluetooth ready. Pair with this device from Quest.
Initializing USB MIDI...
USB MIDI ready.
Setup complete. Waiting for Quest connection...
```

### 2. Quest Pairing

1. On Quest: Settings → Bluetooth
2. Search for "VR-Piano-ESP32"
3. Pair (PIN: 0000)
4. Verify ESP32 OLED shows "BT: CONNECTED"

### 3. Unity Build

1. Open `unity-app` folder in Unity Hub
2. Switch platform to Android
3. Import Meta XR All-In-One SDK (from Unity Asset Store)
4. Set up OVR Camera Rig
5. Assign scripts to scene objects:
   - `VRPianoController` → Empty GameObject
   - `BluetoothMIDI` → Same GameObject
   - `ColorPicker` → World Space Canvas
6. Build & Run to Quest

### 4. DAW Setup

**Windows (MIDI-OX for testing):**
1. Install MIDI-OX
2. Options → MIDI Devices → Input = "VR-Piano MIDI-Bridge"
3. Press keys in VR, watch MIDI events

**Ableton Live:**
1. Preferences → Link/Tempo/MIDI
2. Input: "VR-Piano MIDI-Bridge" → Track: On
3. Load instrument on MIDI track
4. Arm track for recording

## Troubleshooting

### Bluetooth Won't Pair
- Ensure ESP32 is powered and LED animating
- Check serial output for errors
- Try removing device from Quest and re-pairing

### No MIDI Output
- Verify USB cable is data-capable (not charge-only)
- Check Device Manager (Windows) for MIDI device
- Try different USB port

### Stuck Notes
- Press "Stop" in DAW
- Restart VR app (sends All Notes Off)
- Check for Bluetooth disconnects

### High Latency
- Close other Bluetooth devices
- Use USB 3.0 port for ESP32
- Reduce DAW buffer size

