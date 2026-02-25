/**
 * VR MIDI Piano Controller - ESP32-S3 Firmware
 * 
 * Bridges Quest 1 VR headset to USB MIDI:
 * - Receives MIDI events via Bluetooth Serial (SPP)
 * - Forwards as USB MIDI Device to PC DAW
 * - Optional: RTP-MIDI over Wi-Fi
 * - Hardware: Sustain pedal, LED visualization, OLED display
 * 
 * Protocol: <START(0xAA)><NOTE><VEL><CMD><END(0x55)>
 */

#include <Arduino.h>
#include <BluetoothSerial.h>
#include <MIDIUSB_ESP32.h>
#include <FastLED.h>
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <AppleMIDI.h>

// ============== CONFIGURATION ==============

// Bluetooth
#define BT_DEVICE_NAME "VR-Piano-ESP32"
#define BT_PIN_CODE "0000"

// Protocol constants
#define FRAME_START     0xAA
#define FRAME_END       0x55
#define CMD_NOTE_ON     0x01
#define CMD_NOTE_OFF    0x02
#define CMD_KEEPALIVE   0xFF

// Hardware pins
#define PIN_PEDAL       4       // Sustain pedal (digital input with pullup)
#define PIN_LED_STRIP   5       // WS2812B LED strip
#define PIN_I2C_SDA     8       // OLED SDA
#define PIN_I2C_SCL     9       // OLED SCL

// LED strip
#define NUM_LEDS        88      // One per piano key
#define LED_BRIGHTNESS  128

// OLED Display
#define SCREEN_WIDTH    128
#define SCREEN_HEIGHT   64
#define OLED_RESET      -1
#define OLED_ADDRESS    0x3C

// MIDI
#define MIDI_CHANNEL    1       // Channel 1-16

// Wi-Fi (for RTP-MIDI, optional)
#define ENABLE_RTP_MIDI 0       // Set to 1 to enable
#if ENABLE_RTP_MIDI
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";
#endif

// ============== GLOBALS ==============

BluetoothSerial SerialBT;
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
CRGB leds[NUM_LEDS];

#if ENABLE_RTP_MIDI
APPLEMIDI_CREATE_INSTANCE(WiFiUDP, AppleMIDI);
#endif

// State
enum ParserState {
    STATE_WAIT_START,
    STATE_NOTE,
    STATE_VELOCITY,
    STATE_COMMAND,
    STATE_WAIT_END
};

ParserState parserState = STATE_WAIT_START;
uint8_t parserBuffer[4];
uint32_t lastKeepAlive = 0;
uint32_t packetsReceived = 0;
uint32_t notesPlayed = 0;

bool pedalState = false;
uint8_t currentColorR = 255;
uint8_t currentColorG = 255;
uint8_t currentColorB = 255;

// Active notes for LED tracking
bool activeNotes[128] = {false};
uint8_t noteColors[128][3]; // RGB for each note

// ============== FUNCTION DECLARATIONS ==============

void setupBluetooth();
void setupUSB();
void setupLEDs();
void setupDisplay();
void setupPedal();
#if ENABLE_RTP_MIDI
void setupWiFi();
void setupRTP();
#endif

void processBluetooth();
void parseByte(uint8_t b);
void handleFrame(uint8_t note, uint8_t velocity, uint8_t cmd);
void sendMIDI(uint8_t type, uint8_t channel, uint8_t data1, uint8_t data2);
void updateLEDs();
void updateDisplay();
void readPedal();

// ============== SETUP ==============

void setup() {
    Serial.begin(115200);
    delay(1000);
    
    Serial.println("\n=================================");
    Serial.println("  VR MIDI Piano Controller");
    Serial.println("  ESP32-S3 Firmware v1.0");
    Serial.println("=================================\n");

    setupLEDs();
    setupDisplay();
    setupBluetooth();
    setupUSB();
    setupPedal();
    
    #if ENABLE_RTP_MIDI
    setupWiFi();
    setupRTP();
    #endif

    Serial.println("Setup complete. Waiting for Quest connection...");
}

// ============== MAIN LOOP ==============

void loop() {
    processBluetooth();
    readPedal();
    updateLEDs();
    
    // Update display every 100ms
    static uint32_t lastDisplayUpdate = 0;
    if (millis() - lastDisplayUpdate > 100) {
        updateDisplay();
        lastDisplayUpdate = millis();
    }

    #if ENABLE_RTP_MIDI
    AppleMIDI.run();
    #endif

    // Small delay to prevent watchdog issues
    delay(1);
}

// ============== INITIALIZATION ==============

void setupBluetooth() {
    Serial.println("Initializing Bluetooth Serial...");
    
    SerialBT.begin(BT_DEVICE_NAME);
    SerialBT.setPin(BT_PIN_CODE);
    
    Serial.printf("Bluetooth device name: %s\n", BT_DEVICE_NAME);
    Serial.println("Bluetooth ready. Pair with this device from Quest.");
}

void setupUSB() {
    Serial.println("Initializing USB MIDI...");
    MidiUSB.begin();
    Serial.println("USB MIDI ready.");
}

void setupLEDs() {
    Serial.println("Initializing LED strip...");
    FastLED.addLeds<WS2812B, PIN_LED_STRIP, GRB>(leds, NUM_LEDS);
    FastLED.setBrightness(LED_BRIGHTNESS);
    
    // Startup animation
    for (int i = 0; i < NUM_LEDS; i++) {
        leds[i] = CHSV(i * 3, 255, 255);
        FastLED.show();
        delay(10);
    }
    
    // Clear
    fill_solid(leds, NUM_LEDS, CRGB::Black);
    FastLED.show();
    
    Serial.println("LED strip ready.");
}

void setupDisplay() {
    Serial.println("Initializing OLED display...");
    
    Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
    
    if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS)) {
        Serial.println("OLED display not found!");
        return;
    }
    
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("VR MIDI Piano");
    display.println("Initializing...");
    display.display();
    
    Serial.println("OLED display ready.");
}

void setupPedal() {
    pinMode(PIN_PEDAL, INPUT_PULLUP);
    Serial.println("Sustain pedal ready.");
}

#if ENABLE_RTP_MIDI
void setupWiFi() {
    Serial.println("Connecting to Wi-Fi...");
    WiFi.begin(ssid, password);
    
    int attempts = 0;
    while (WiFi.status() != WL_CONNECTED && attempts < 20) {
        delay(500);
        Serial.print(".");
        attempts++;
    }
    
    if (WiFi.status() == WL_CONNECTED) {
        Serial.printf("\nWi-Fi connected: %s\n", WiFi.localIP().toString().c_str());
    } else {
        Serial.println("\nWi-Fi connection failed.");
    }
}

void setupRTP() {
    Serial.println("Initializing RTP-MIDI...");
    AppleMIDI.begin("VR-Piano-RTP");
    Serial.println("RTP-MIDI ready.");
}
#endif

// ============== PROTOCOL PARSER ==============

void processBluetooth() {
    while (SerialBT.available()) {
        uint8_t b = SerialBT.read();
        parseByte(b);
    }
}

void parseByte(uint8_t b) {
    switch (parserState) {
        case STATE_WAIT_START:
            if (b == FRAME_START) {
                parserState = STATE_NOTE;
            }
            // Ignore bytes until start marker
            break;
            
        case STATE_NOTE:
            if (b <= 127) {
                parserBuffer[0] = b;
                parserState = STATE_VELOCITY;
            } else {
                // Invalid note, reset
                parserState = STATE_WAIT_START;
            }
            break;
            
        case STATE_VELOCITY:
            if (b <= 127) {
                parserBuffer[1] = b;
                parserState = STATE_COMMAND;
            } else {
                parserState = STATE_WAIT_START;
            }
            break;
            
        case STATE_COMMAND:
            parserBuffer[2] = b;
            parserState = STATE_WAIT_END;
            break;
            
        case STATE_WAIT_END:
            if (b == FRAME_END) {
                // Valid frame received
                handleFrame(parserBuffer[0], parserBuffer[1], parserBuffer[2]);
                packetsReceived++;
            }
            // Reset regardless of end marker validity
            parserState = STATE_WAIT_START;
            break;
    }
}

void handleFrame(uint8_t note, uint8_t velocity, uint8_t cmd) {
    // Handle keepalive
    if (cmd == CMD_KEEPALIVE) {
        lastKeepAlive = millis();
        return;
    }
    
    uint8_t midiVelocity = velocity;
    if (midiVelocity == 0) midiVelocity = 1; // 0 is note off in MIDI
    
    switch (cmd) {
        case CMD_NOTE_ON:
            sendMIDI(0x90, MIDI_CHANNEL - 1, note, midiVelocity); // Note On
            activeNotes[note] = true;
            noteColors[note][0] = currentColorR;
            noteColors[note][1] = currentColorG;
            noteColors[note][2] = currentColorB;
            notesPlayed++;
            break;
            
        case CMD_NOTE_OFF:
            sendMIDI(0x80, MIDI_CHANNEL - 1, note, 0); // Note Off
            activeNotes[note] = false;
            break;
            
        default:
            Serial.printf("Unknown command: 0x%02X\n", cmd);
            break;
    }
}

void sendMIDI(uint8_t type, uint8_t channel, uint8_t data1, uint8_t data2) {
    uint8_t message[4] = {
        type | channel,
        data1,
        data2,
        0
    };
    
    // Send via USB MIDI
    MidiUSB.write(message, 4);
    MidiUSB.flush();
    
    #if ENABLE_RTP_MIDI
    // Send via RTP-MIDI
    if (type == 0x90) {
        AppleMIDI.noteOn(data1, data2, channel + 1);
    } else if (type == 0x80) {
        AppleMIDI.noteOff(data1, data2, channel + 1);
    }
    #endif
    
    // Debug output
    const char* msgType = (type == 0x90) ? "ON " : "OFF";
    Serial.printf("MIDI %s ch=%d note=%d vel=%d\n", msgType, channel + 1, data1, data2);
}

// ============== HARDWARE HANDLING ==============

void readPedal() {
    bool newPedalState = !digitalRead(PIN_PEDAL); // Inverted due to pullup
    
    if (newPedalState != pedalState) {
        pedalState = newPedalState;
        
        // Send sustain pedal CC (CC #64)
        uint8_t value = pedalState ? 127 : 0;
        sendMIDI(0xB0, MIDI_CHANNEL - 1, 64, value);
        
        Serial.printf("Sustain pedal: %s\n", pedalState ? "ON" : "OFF");
    }
}

void updateLEDs() {
    // Map MIDI notes 21-108 (88 keys) to LEDs 0-87
    for (int note = 21; note <= 108; note++) {
        int ledIndex = note - 21;
        if (ledIndex >= NUM_LEDS) break;
        
        if (activeNotes[note]) {
            leds[ledIndex] = CRGB(
                noteColors[note][0],
                noteColors[note][1],
                noteColors[note][2]
            );
        } else {
            // Dim key (optional - show keyboard layout)
            bool isBlackKey = (note % 12 == 1) || (note % 12 == 3) || 
                              (note % 12 == 6) || (note % 12 == 8) || 
                              (note % 12 == 10);
            if (isBlackKey) {
                leds[ledIndex] = CRGB(10, 10, 10); // Dim white for black keys
            } else {
                leds[ledIndex] = CRGB::Black;
            }
        }
    }
    
    FastLED.show();
}

void updateDisplay() {
    display.clearDisplay();
    display.setCursor(0, 0);
    
    // Header
    display.setTextSize(1);
    display.println("VR MIDI Piano");
    display.drawFastHLine(0, 9, SCREEN_WIDTH, SSD1306_WHITE);
    
    // Connection status
    display.setCursor(0, 12);
    bool btConnected = SerialBT.hasClient();
    display.printf("BT: %s\n", btConnected ? "CONNECTED" : "WAITING");
    
    // Stats
    display.printf("Pkts: %lu\n", packetsReceived);
    display.printf("Notes: %lu\n", notesPlayed);
    
    // Pedal status
    display.printf("Pedal: %s\n", pedalState ? "ON" : "off");
    
    // Active notes (show first few)
    display.print("Active: ");
    int count = 0;
    for (int i = 0; i < 128 && count < 8; i++) {
        if (activeNotes[i]) {
            display.printf("%d ", i);
            count++;
        }
    }
    if (count == 0) display.print("-");
    
    display.display();
}
