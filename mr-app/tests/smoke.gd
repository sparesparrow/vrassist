extends SceneTree
## Headless end-to-end check against a running gateway (see tests/run_smoke.py):
## loads anchors, creates one through the type picker, runs a menu prompt, sends a voice
## question as WAV, moves and deletes the anchor.

var main
var fails := 0


func check(cond: bool, what: String) -> void:
	if not cond:
		fails += 1
		printerr("FAIL ", what)
	else:
		print("ok   ", what)


func _init() -> void:
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else ""
	var cfg := ConfigFile.new()
	cfg.set_value("gateway", "url", "http://127.0.0.1:%s" % args.port)
	cfg.set_value("gateway", "token", args.token)
	cfg.save("user://vrassist.cfg")
	main = load("res://main.tscn").instantiate()
	root.add_child(main)
	_run.call_deferred()


func _run() -> void:
	await create_timer(1.0).timeout
	check(main.gateway.configured(), "settings loaded")
	check(main.anchors.size() == 0, "starts with no anchors")
	main._pending_pos = Vector3(0.5, 1.2, -1.0)
	main._on_item_pressed("type:light")
	await create_timer(1.5).timeout
	check(main.anchors.size() == 1, "anchor created through the type picker")
	var a: RoomAnchor = main.anchors.values()[0]
	check(a.label == "Světlo 1" and a.position.is_equal_approx(Vector3(0.5, 1.2, -1.0)), "anchor name and pose")
	check(a.menu.size() >= 3, "anchor has a prompt menu")
	main._on_anchor_pressed(a)
	check(main.menu.is_open() and main.menu.target == a, "menu opens on trigger")
	main._on_item_pressed("evening")
	await create_timer(2.0).timeout
	check(not main.busy and a.speaker.stream is AudioStreamMP3, "prompt reply plays from the anchor")
	check(main.hud.text.contains("čtvrt"), "reply text shown")
	var frames := PackedVector2Array()
	for i in 44100:
		var v := sin(i * 0.06) * 0.4
		frames.append(Vector2(v, v))
	var wav := MicRecorder.encode_wav(frames, 44100.0)
	check(wav.size() == 44 + 16000 * 2 and wav.slice(0, 4).get_string_from_ascii() == "RIFF", "WAV encoder 16 kHz mono")
	main._run(a, "hlas", main.gateway.ask_object_audio.bind(a.id, wav))
	await create_timer(2.0).timeout
	check(main.hud.text.begins_with("› ztlum"), "voice question transcribed with the anchor as context")
	a.global_position = Vector3(0.1, 1.0, -0.5)
	main._drag = a
	main._grip_end()
	await create_timer(1.0).timeout
	main.reload_anchors()
	await create_timer(1.0).timeout
	check((main.anchors.values()[0] as RoomAnchor).position.is_equal_approx(Vector3(0.1, 1.0, -0.5)), "moved anchor persisted")
	main.edit_mode = true
	main._on_anchor_pressed(main.anchors.values()[0])
	main._on_item_pressed("__delete")
	await create_timer(1.0).timeout
	check(main.anchors.is_empty(), "anchor deleted")
	print("mr smoke: %d failures" % fails)
	quit(1 if fails else 0)
