# Porting android-assistant to the PICO 4 Ultra: why the thin client

Research summary, December 2026. Items marked *unverified* come from forum or hobby-repo
reports, not official PICO documentation.

## The platform

- PICO 4 Ultra runs PICO OS 5.x, which is Android 14 (API 34). The current firmware is 5.15.7.U.
  PICO OS 6 is not coming to this headset.
- Developer mode, USB debugging and `adb install` work. `adb tcpip` and wireless debugging work
  but reset at every reboot; only a root boot script makes adb-on-loopback persistent.
- Root exists only as a kernel exploit (DFRoot / `KernelSU_Sparrow`) pinned to firmware
  5.15.4–5.15.7. It's flaky, breaks with the next OTA and its maintainer is stopping. Don't
  build on it.

## Options compared

| | A: everything on the headset | B: headset as thin client (chosen) |
|---|---|---|
| Existing stack | Rebuild and re-validate | Unchanged on the phone |
| adb on loopback | Needs root | Not needed |
| Microphone | Foreground only; uid-2000 trick *unverified* | Foreground service in our own app |
| Background survival | Phantom-process killer, needs hacks | One foreground service |
| AI-app drivers | Blocked (no Google Play Services) | Stay on the phone |
| Compute and heat | STT/LLM/TTS on a battery headset | On the phone and the cloud |

## Constraints that shaped the code

- **Android 14 microphone rule:** a `microphone` foreground service can only start while the
  app is visible. `MainActivity` starts it in `onResume`; after that it keeps listening in the
  background.
- **No assistant hook:** consumer PICO OS has no way to replace the system assistant or remap
  the PICO button (that is Enterprise-SDK only). Triggers are hands-free VAD, the notification
  action, and tap-to-talk.
- **Off-head sleep:** the proximity sensor puts the headset to sleep and there is no official
  switch. Design target: works while worn.
- **HTTPS for the browser client:** `getUserMedia` needs a secure context, so the gateway sits
  behind `tailscale serve`.
- **Mic under an immersive app:** *unverified*. A hobby project (PICO-VRAgent) records from a 2D
  overlay; test it with VR MIDI Piano in front.

## Next steps

1. Wake word on the headset (openWakeWord ONNX model or Porcupine) in `VoiceService`, replacing
   the energy VAD as the trigger in hands-free mode.
2. Stream the reply as it is generated (assistant.sh `--speak` already splits sentences) instead
   of waiting for the whole mp3.
3. Add the gateway to `phone-services ensure` so the watchdog keeps it up.

## Sources

- PICO 4 Ultra 5.15.7.U update: https://blog.pikegadge.com/pico-4-ultra-5-15-7-u-update/
- PICO OS version table: https://pico.crx.moe/docs/picoos-research/version-table/
- KernelSU_Sparrow: https://github.com/aeongdesu/KernelSU_Sparrow
- Android 14 foreground service types: https://developer.android.com/about/versions/14/changes/fgs-types-required
- PICO AudioHelper sample: https://github.com/picoxr/AudioHelper
- PICO 4 Ultra sleep workaround: https://github.com/ryium/pico4u-vr-sleep-workaround
- ADB over Wi-Fi limits: https://developer.android.com/tools/adb
