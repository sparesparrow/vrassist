# VR MIDI Piano - Integration Tests

## Test Plan

### 1. Bluetooth Connection Test
**Setup:**
- ESP32 powered on, in pairing mode
- Quest 1 with VR app installed

**Steps:**
1. Pair Quest with "VR-Piano-ESP32" in Bluetooth settings
2. Launch VR app
3. Verify ESP32 OLED shows "BT: CONNECTED"

**Pass Criteria:**
- [ ] Quest pairs successfully
- [ ] Connection persists > 5 minutes
- [ ] Reconnects automatically after disconnect

---

### 2. Protocol Validation Test
**Setup:**
- Connected Quest + ESP32
- USB connected to PC with MIDI-OX

**Steps:**
1. Point laser at piano key in VR
2. Pull trigger
3. Release trigger

**Expected Output (MIDI-OX):**
```
90 3C 64  ; Note On, Middle C, velocity 100
80 3C 00  ; Note Off, Middle C
```

**Pass Criteria:**
- [ ] Note On sent on trigger press
- [ ] Note Off sent on trigger release
- [ ] Correct note number (matching key)
- [ ] Velocity 1-127

---

### 3. Latency Measurement Test
**Setup:**
- High-speed camera or audio loopback
- DAW with low latency ASIO driver

**Steps:**
1. Record video of VR trigger press + DAW audio output
2. Measure frame delay between action and sound
3. Repeat 10 times

**Results Log:**
| Trial | Latency (ms) | Pass |
|-------|--------------|------|
| 1     |              |      |
| 2     |              |      |
| ...   |              |      |

**Pass Criteria:**
- [ ] Average latency < 50ms
- [ ] No dropped notes in 10-min stress test

---

### 4. Stress Test
**Setup:**
- Continuous operation test

**Steps:**
1. Play rapid alternating notes for 10 minutes
2. Monitor for:
   - Bluetooth disconnects
   - Stuck notes (notes without offs)
   - MIDI timing jitter

**Pass Criteria:**
- [ ] No stuck notes
- [ ] < 1% packet loss
- [ ] No crashes

---

### 5. Hardware Integration Test
**Setup:**
- Sustain pedal connected to GPIO 4
- LED strip connected to GPIO 5

**Steps:**
1. Press sustain pedal
2. Play notes in VR with colors assigned

**Expected Behavior:**
- [ ] Pedal sends CC #64 (64 = on, 0 = off)
- [ ] LEDs light up matching VR key colors
- [ ] OLED displays active note count

---

## Test Results Summary

| Test              | Date | Result | Notes |
|-------------------|------|--------|-------|
| Bluetooth Conn    |      |        |       |
| Protocol Valid    |      |        |       |
| Latency           |      |        |       |
| Stress            |      |        |       |
| Hardware Int      |      |        |       |

