class_name RoomAnchor
extends StaticBody3D
## One object anchor in the room: a glowing orb with its name, a status line and a speaker,
## so the reply comes from the object itself.

signal pressed(anchor: RoomAnchor)
signal released(anchor: RoomAnchor)

const RADIUS := 0.045

var id := ""
var type_id := "generic"
var label := ""
var menu: Array = []          # [{id, label}] from the gateway, most used first
var color := Color(0.56, 0.89, 0.78)

var speaker: AudioStreamPlayer3D
var _mat: StandardMaterial3D
var _ring_mat: StandardMaterial3D
var _name: Label3D
var _status: Label3D
var _ring: MeshInstance3D
var _hover := 0
var _busy := false
var _t := 0.0


func setup(data: Dictionary, type_color: Color) -> void:
	color = type_color
	_build()
	apply(data)


func apply(data: Dictionary) -> void:
	id = data.get("id", id)
	type_id = data.get("type", type_id)
	label = data.get("name", label)
	menu = data.get("menu", menu)
	var p: Array = data.get("pose", {}).get("p", [position.x, position.y, position.z])
	position = Vector3(p[0], p[1], p[2])
	if _name:
		_name.text = label


func _build() -> void:
	var sm := SphereMesh.new()
	sm.radius = RADIUS
	sm.height = RADIUS * 2
	_mat = StandardMaterial3D.new()
	_mat.albedo_color = color
	_mat.emission_enabled = true
	_mat.emission = color
	_mat.emission_energy_multiplier = 0.6
	_mat.roughness = 0.3
	var orb := MeshInstance3D.new()
	orb.mesh = sm
	orb.material_override = _mat
	add_child(orb)
	var tm := TorusMesh.new()
	tm.inner_radius = RADIUS * 1.45
	tm.outer_radius = RADIUS * 1.6
	tm.rings = 48
	tm.ring_segments = 4
	_ring_mat = StandardMaterial3D.new()
	_ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ring_mat.albedo_color = Color(color, 0.5)
	_ring = MeshInstance3D.new()
	_ring.mesh = tm
	_ring.material_override = _ring_mat
	_ring.rotation_degrees.x = 90
	add_child(_ring)
	var cs := CollisionShape3D.new()
	var shape := SphereShape3D.new()
	shape.radius = RADIUS * 1.6  # a little larger than the orb: easier to hit with a ray
	cs.shape = shape
	add_child(cs)
	_name = _label(Vector3(0, RADIUS + 0.035, 0), 30, Color(0.9, 0.96, 0.78))
	_status = _label(Vector3(0, -RADIUS - 0.035, 0), 24, Color(0.62, 0.69, 0.67))
	_status.width = 700
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	speaker = AudioStreamPlayer3D.new()
	speaker.unit_size = 3.0
	add_child(speaker)


func _label(pos: Vector3, size: int, col: Color) -> Label3D:
	var l := Label3D.new()
	l.position = pos
	l.font_size = size
	l.pixel_size = 0.0005
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.modulate = col
	l.outline_size = 8
	l.outline_modulate = Color(0, 0, 0, 0.6)
	l.no_depth_test = true
	add_child(l)
	return l


func set_status(text: String) -> void:
	_status.text = text


func set_busy(on: bool) -> void:
	_busy = on


func _process(delta: float) -> void:
	_t += delta
	var pulse := 0.6 + (0.5 * sin(_t * 6.0) if _busy else 0.0) + (0.5 if _hover > 0 else 0.0)
	_mat.emission_energy_multiplier = pulse
	var s := 1.0 + (0.12 if _hover > 0 else 0.0) + (0.08 * sin(_t * 6.0) if _busy else 0.0)
	_ring.scale = Vector3(s, s, s)
	_ring.rotation.y += delta * (2.0 if _busy else 0.4)


# Pointer protocol ----------------------------------------------------------------
func ray_hover(on: bool) -> void:
	_hover = maxi(0, _hover + (1 if on else -1))


func ray_press(_velocity: int) -> void:
	pressed.emit(self)


func ray_release() -> void:
	released.emit(self)


func is_hovered() -> bool:
	return _hover > 0
