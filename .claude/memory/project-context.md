# VR MIDI Piano Controller - Project Context

## User Profile
- **Name**: sparesparrow (Brno, CZ)
- **Expertise**: Embedded systems (ESP32, C/C++, Python), OpenSSL, IoT, CI/CD
- **GitHub**: https://github.com/sparesparrow
- **Key Projects**: 
  - mcp-prompts (MCP server for prompt management)
  - github-events, TinyMCP integrations

## Technology Stack
- **VR Platform**: Meta Quest 1 (Android-based, Qualcomm Snapdragon 835, 72Hz)
- **Engine**: Unity 2021.3 LTS + Meta XR All-In-One SDK
- **Hardware Bridge**: ESP32-S3 (USB Device, BT Classic, Wi-Fi)
- **Target DAW**: PC at 192.168.223.x with RTP-MIDI / USB MIDI

## Architecture Goals
1. Quest generates MIDI events from VR raycast piano
2. ESP32 receives via BT Serial, forwards as USB MIDI
3. Optional: RTP-MIDI for network flexibility
4. Latency budget: <50ms end-to-end
5. Hardware expansion: pedals, LEDs, OLED display

## Research Findings
- Quest 1 **does NOT support BLE-MIDI** natively (android.media.midi broken)
- Quest **supports Bluetooth Classic Serial (SPP)** - verified working
- ESP32 can bridge: BT Serial → USB MIDI (lowest latency) or RTP-MIDI (network)
- Unity raycast + LineRenderer pattern for laser pointer confirmed
- AppleMIDI/RTP adds jitter on Wi-Fi; USB is cleanest for studio use

## Integration with MCP-Prompts
- Use sparesparrow/mcp-prompts for:
  - Versioned development prompts (e.g., "unity-raycast-v1")
  - Multi-agent workflow templates
  - AWS DynamoDB storage for prompt history
  - Tag-based filtering (e.g., #VR #MIDI #ESP32)
