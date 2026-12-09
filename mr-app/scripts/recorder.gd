class_name MicRecorder
extends Node
## Records the headset mic through a muted "Mic" bus with an AudioEffectCapture and returns
## 16 kHz mono WAV bytes (what the gateway forwards to ElevenLabs Scribe).

const OUT_RATE := 16000
const MAX_SECONDS := 30.0

var recording := false
var level := 0.0

var _capture: AudioEffectCapture
var _player: AudioStreamPlayer
var _frames := PackedVector2Array()


func _ready() -> void:
	var idx := AudioServer.get_bus_index("Mic")
	if idx == -1:
		AudioServer.add_bus()
		idx = AudioServer.bus_count - 1
		AudioServer.set_bus_name(idx, "Mic")
		AudioServer.set_bus_mute(idx, true)  # never play the mic back
		AudioServer.add_bus_effect(idx, AudioEffectCapture.new())
	_capture = AudioServer.get_bus_effect(idx, 0) as AudioEffectCapture
	_capture.buffer_length = 0.5
	_player = AudioStreamPlayer.new()
	_player.stream = AudioStreamMicrophone.new()
	_player.bus = "Mic"
	add_child(_player)
	_player.play()


func start() -> void:
	_capture.clear_buffer()
	_frames = PackedVector2Array()
	recording = true


## Stops and returns WAV bytes, or an empty array when the recording was too short.
func stop() -> PackedByteArray:
	_drain()
	recording = false
	var mix := AudioServer.get_mix_rate()
	if _frames.size() < int(mix * 0.35):
		return PackedByteArray()
	return encode_wav(_frames, mix)


func _process(_delta: float) -> void:
	_drain()


func _drain() -> void:
	var n := _capture.get_frames_available()
	if n <= 0:
		return
	var chunk := _capture.get_buffer(n)
	var peak := 0.0
	for v in chunk:
		peak = maxf(peak, absf(v.x))
	level = lerpf(level, peak, 0.5)
	if recording and _frames.size() < int(AudioServer.get_mix_rate() * MAX_SECONDS):
		_frames.append_array(chunk)


## Stereo float frames at `src_rate` → 16-bit mono WAV at OUT_RATE (linear interpolation).
static func encode_wav(frames: PackedVector2Array, src_rate: float) -> PackedByteArray:
	var step := src_rate / OUT_RATE
	var n := int(frames.size() / step)
	var data := PackedByteArray()
	data.resize(44 + n * 2)
	data.encode_u32(0, 0x46464952)  # "RIFF"
	data.encode_u32(4, 36 + n * 2)
	data.encode_u32(8, 0x45564157)  # "WAVE"
	data.encode_u32(12, 0x20746d66)  # "fmt "
	data.encode_u32(16, 16)
	data.encode_u16(20, 1)
	data.encode_u16(22, 1)
	data.encode_u32(24, OUT_RATE)
	data.encode_u32(28, OUT_RATE * 2)
	data.encode_u16(32, 2)
	data.encode_u16(34, 16)
	data.encode_u32(36, 0x61746164)  # "data"
	data.encode_u32(40, n * 2)
	var last := frames.size() - 1
	for i in n:
		var pos := i * step
		var j := int(pos)
		var t := pos - j
		var a := frames[j]
		var b := frames[mini(j + 1, last)]
		var s := lerpf((a.x + a.y) * 0.5, (b.x + b.y) * 0.5, t)
		data.encode_s16(44 + i * 2, clampi(int(s * 32767.0), -32768, 32767))
	return data
