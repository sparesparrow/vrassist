extends Node3D
## VR Assist MR: room anchors with prompt menus, driving android-assistant through the gateway.
##
## Right controller:
##   trigger on an anchor     open / close its menu; trigger on a tile runs that prompt
##   trigger on "Zeptej se"   hold and speak, release to send (the object is the context)
##   A (hold)                 push-to-talk; pointing at an anchor makes it the context
##   B                        edit mode on/off
##   grip (edit mode)         on empty space: new anchor at the controller; on an anchor: drag it
## Left controller: menu button reloads the anchors from the gateway.
##
## Settings (gateway url + token): adb push vrassist.cfg to
##   /sdcard/Android/data/cz.sparesparrow.vrassist.mr/files/vrassist.cfg
## [gateway]
## url="https://phone.tailnet-name.ts.net"
## token="..."

const EXTERNAL_CFG := "/sdcard/Android/data/cz.sparesparrow.vrassist.mr/files/vrassist.cfg"
const USER_CFG := "user://vrassist.cfg"
const VOICE_TILE := "__voice"
const DELETE_TILE := "__delete"
const COLORS := {
	"light": Color("#e6f5c8"), "thermostat": Color("#ff6f59"), "speaker": Color("#9cc9ff"),
	"door": Color("#c9b8ff"), "desk": Color("#8fe3c8"), "generic": Color("#8fe3c8"),
}

var xr_interface: OpenXRInterface
var xr_active := false
var passthrough := false

var gateway: Gateway
var recorder: MicRecorder
var menu: RadialMenu
var camera: Camera3D
var right: XRController3D
var left: XRController3D
var right_pointer: RayPointer
var hud: Label3D
var voice_player: AudioStreamPlayer

var anchors := {}          # id -> RoomAnchor
var types := {}            # id -> {label, color}
var edit_mode := false
var busy := false
var _talk_target: RoomAnchor   # anchor the current recording is about (null = general)
var _talk_source := ""         # "a_button" | "tile"
var _drag: RoomAnchor
var _drag_offset := Vector3.ZERO
var _grip_down := false
var _pending_pos := Vector3.ZERO


func _ready() -> void:
	_init_xr()
	_build_world()
	_build_rig()
	gateway = Gateway.new()
	add_child(gateway)
	recorder = MicRecorder.new()
	add_child(recorder)
	menu = RadialMenu.new()
	menu.visible = false
	add_child(menu)
	menu.item_pressed.connect(_on_item_pressed)
	menu.item_released.connect(_on_item_released)
	voice_player = AudioStreamPlayer.new()
	add_child(voice_player)
	_load_settings()
	if OS.get_name() == "Android":
		OS.request_permissions()
	reload_anchors()


# XR + passthrough --------------------------------------------------------------
func _init_xr() -> void:
	xr_interface = XRServer.find_interface("OpenXR") as OpenXRInterface
	if xr_interface == null or not xr_interface.is_initialized():
		push_warning("OpenXR not initialised; desktop fallback")
		return
	xr_active = true
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	get_viewport().use_xr = true
	var modes: Array = xr_interface.get_supported_environment_blend_modes()
	if XRInterface.XR_ENV_BLEND_MODE_ALPHA_BLEND in modes:
		xr_interface.environment_blend_mode = XRInterface.XR_ENV_BLEND_MODE_ALPHA_BLEND
		passthrough = true
	elif xr_interface.is_passthrough_supported() and xr_interface.start_passthrough():
		passthrough = true
	get_viewport().transparent_bg = passthrough
	xr_interface.session_begun.connect(func():
		var rates: Array = xr_interface.get_available_display_refresh_rates()
		if 90.0 in rates:
			xr_interface.display_refresh_rate = 90.0)
	print("VRAssist xr passthrough=%s modes=%s" % [passthrough, modes])


func _build_world() -> void:
	var env := Environment.new()
	if passthrough:
		env.background_mode = Environment.BG_COLOR
		env.background_color = Color(0, 0, 0, 0)
	else:
		env.background_mode = Environment.BG_COLOR
		env.background_color = Color(0.03, 0.07, 0.06)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.8, 0.85, 0.84)
	env.ambient_light_energy = 0.8
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-50, 25, 0)
	add_child(sun)


func _build_rig() -> void:
	var origin := XROrigin3D.new()
	add_child(origin)
	camera = XRCamera3D.new()
	camera.position = Vector3(0, 1.6, 0)
	camera.near = 0.02
	origin.add_child(camera)
	hud = Label3D.new()
	hud.font_size = 28
	hud.pixel_size = 0.0005
	hud.width = 520
	hud.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hud.modulate = Color(0.9, 0.96, 0.78)
	hud.outline_size = 8
	hud.outline_modulate = Color(0, 0, 0, 0.7)
	hud.no_depth_test = true
	if xr_active:
		right = _controller(origin, "right_hand")
		left = _controller(origin, "left_hand")
		right_pointer = RayPointer.new()
		right_pointer.controller = right
		right.add_child(right_pointer)
		hud.position = Vector3(0, 0.07, -0.02)
		hud.rotation_degrees = Vector3(-35, 0, 0)
		left.add_child(hud)
		right.button_pressed.connect(_on_right_button)
		right.button_released.connect(_on_right_button_released)
		left.button_pressed.connect(func(b: String): if b == "menu_button": reload_anchors())
	else:
		camera.current = true
		camera.position = Vector3(0, 1.4, 0.8)
		right_pointer = RayPointer.new()
		right_pointer.camera = camera
		add_child(right_pointer)
		hud.position = Vector3(0, 1.75, -0.4)
		add_child(hud)


func _controller(origin: XROrigin3D, tracker: String) -> XRController3D:
	var c := XRController3D.new()
	c.tracker = tracker
	c.pose = "aim"
	origin.add_child(c)
	var tip := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = 0.011
	cm.height = 0.08
	tip.mesh = cm
	tip.rotation_degrees = Vector3(90, 0, 0)
	tip.position = Vector3(0, 0, 0.03)
	var m := StandardMaterial3D.new()
	m.albedo_color = Color("#e6f5c8") if tracker == "right_hand" else Color("#8fe3c8")
	tip.material_override = m
	c.add_child(tip)
	return c


# Settings + anchors ------------------------------------------------------------------
func _load_settings() -> void:
	var cfg := ConfigFile.new()
	for path in [EXTERNAL_CFG, USER_CFG]:
		if cfg.load(path) == OK and str(cfg.get_value("gateway", "token", "")).length() >= 32:
			gateway.base_url = cfg.get_value("gateway", "url", "")
			gateway.token = cfg.get_value("gateway", "token", "")
			if path == EXTERNAL_CFG:
				cfg.save(USER_CFG)  # keep a private copy; the external file can be deleted
			break
	if not gateway.configured():
		say("Chybí nastavení brány. Pošli vrassist.cfg přes adb (viz README).")


func reload_anchors() -> void:
	if not gateway.configured():
		return
	say("Načítám kotvy…")
	var r := await gateway.list_objects()
	if r.code != 200 or typeof(r.json) != TYPE_DICTIONARY:
		say(r.error if r.error != "" else "Kotvy se nepodařilo načíst.")
		return
	types = r.json.get("types", {})
	var seen := {}
	for o in r.json.get("objects", []):
		seen[o.id] = true
		_upsert_anchor(o)
	for id in anchors.keys():
		if not seen.has(id):
			anchors[id].queue_free()
			anchors.erase(id)
	say("%d kotev. Ukaž na kotvu a zmáčkni spoušť.%s" % [anchors.size(), " (bez passthrough)" if xr_active and not passthrough else ""])


func _upsert_anchor(o: Dictionary) -> RoomAnchor:
	var a: RoomAnchor = anchors.get(o.id)
	if a == null:
		a = RoomAnchor.new()
		add_child(a)
		a.setup(o, _type_color(o.get("type", "generic")))
		a.pressed.connect(_on_anchor_pressed)
		anchors[o.id] = a
	else:
		a.apply(o)
	return a


func _type_color(t: String) -> Color:
	if types.has(t) and types[t].has("color"):
		return Color(types[t].color)
	return COLORS.get(t, COLORS.generic)


# Menus ---------------------------------------------------------------------------------
func _on_anchor_pressed(a: RoomAnchor) -> void:
	if menu.is_open() and menu.target == a:
		menu.close()
		return
	var items: Array = []
	for m in a.menu:
		items.append({"id": m.id, "label": m.label})
	items.append({"id": VOICE_TILE, "label": "Zeptej se (drž)", "color": Color("#173d35")})
	if edit_mode:
		items.append({"id": DELETE_TILE, "label": "Smazat", "color": Color("#8a2b1f")})
	menu.open_at(a.global_position, items, camera.global_position, a)


func _open_type_picker(pos: Vector3) -> void:
	_pending_pos = pos
	var items: Array = []
	for t in ["light", "thermostat", "speaker", "door", "desk", "generic"]:
		var label: String = types.get(t, {}).get("label", t)
		items.append({"id": "type:" + t, "label": label, "color": _type_color(t).darkened(0.55)})
	menu.open_at(pos, items, camera.global_position, null)
	say("Vyber typ nové kotvy.")


func _on_item_pressed(item_id: String) -> void:
	if item_id.begins_with("type:"):
		menu.close()
		var r := await gateway.create_object(item_id.substr(5), _pending_pos)
		if r.code == 201 and typeof(r.json) == TYPE_DICTIONARY:
			var a := _upsert_anchor(r.json)
			say("Kotva „%s“ je uložená. Vlastnosti (MQTT topic) nastavíš v bráně." % a.label)
		else:
			say(r.error)
		return
	var a := menu.target as RoomAnchor
	if a == null:
		return
	if item_id == VOICE_TILE:
		_start_talk(a, "tile")
		return
	if item_id == DELETE_TILE:
		menu.close()
		var r := await gateway.delete_object(a.id)
		if r.code == 200:
			anchors.erase(a.id)
			a.queue_free()
			say("Kotva smazána.")
		else:
			say(r.error)
		return
	menu.close()
	var label := item_id
	for m in a.menu:
		if m.id == item_id:
			label = m.label
	_run(a, label, gateway.ask_prompt.bind(a.id, item_id))


func _on_item_released(item_id: String) -> void:
	if item_id == VOICE_TILE and _talk_source == "tile":
		menu.close()
		_finish_talk()


# Voice ----------------------------------------------------------------------------------
func _start_talk(target: RoomAnchor, source: String) -> void:
	if busy or recorder.recording:
		return
	_talk_target = target
	_talk_source = source
	recorder.start()
	if target:
		target.set_status("Poslouchám…")
	say("Poslouchám… pusť tlačítko, až domluvíš.")


func _finish_talk() -> void:
	if not recorder.recording:
		return
	var wav := recorder.stop()
	var target := _talk_target
	_talk_source = ""
	if wav.is_empty():
		if target:
			target.set_status("")
		say("Moc krátké, zkus to znovu.")
		return
	if target:
		_run(target, "hlasová otázka", gateway.ask_object_audio.bind(target.id, wav))
	else:
		_run(null, "hlasová otázka", gateway.turn.bind(wav))


## Awaits a gateway call that returns reply audio, then plays it from the anchor (or the HUD).
func _run(a: RoomAnchor, what: String, call: Callable) -> void:
	busy = true
	if a:
		a.set_busy(true)
		a.set_status("Přemýšlím… (%s)" % what)
	say("Přemýšlím…")
	var r: Dictionary = await call.call()
	busy = false
	if a:
		a.set_busy(false)
	if r.code != 200:
		if a:
			a.set_status(r.error)
		say(r.error)
		return
	var text: String = ("› %s\n" % r.heard if r.heard != "" else "") + str(r.reply)
	if a:
		a.set_status(r.reply.left(160))
	say(text)
	var s := AudioStreamMP3.load_from_buffer(r.body)
	if s == null:
		return
	if a:
		a.speaker.stream = s
		a.speaker.play()
	else:
		voice_player.stream = s
		voice_player.play()


# Controller buttons -----------------------------------------------------------------------
func _on_right_button(b: String) -> void:
	match b:
		"ax_button":
			var h = right_pointer.hovered()
			_start_talk(h as RoomAnchor if h is RoomAnchor else null, "a_button")
		"by_button":
			edit_mode = not edit_mode
			menu.close()
			say("Úpravy zapnuté: grip = nová kotva nebo přesun, v menu je Smazat." if edit_mode else "Úpravy vypnuté.")


func _on_right_button_released(b: String) -> void:
	if b == "ax_button" and _talk_source == "a_button":
		_finish_talk()


func _physics_process(_delta: float) -> void:
	if right == null:
		return
	var grip := right.get_float("grip") > 0.7
	if grip and not _grip_down:
		_grip_start()
	elif not grip and _grip_down:
		_grip_end()
	_grip_down = grip
	if _drag:
		_drag.global_position = right.global_position + _drag_offset


func _grip_start() -> void:
	if not edit_mode:
		return
	var h = right_pointer.hovered()
	if h is RoomAnchor:
		_drag = h
		_drag_offset = _drag.global_position - right.global_position
		menu.close()
		return
	_open_type_picker(right.global_position - right.global_transform.basis.z * 0.12)


func _grip_end() -> void:
	if _drag == null:
		return
	var a := _drag
	_drag = null
	var r := await gateway.move_object(a.id, a.global_position)
	say("Kotva „%s“ přesunuta." % a.label if r.code == 200 else r.error)


func say(text: String) -> void:
	if hud:
		hud.text = text
	print("VRAssist: ", text)
