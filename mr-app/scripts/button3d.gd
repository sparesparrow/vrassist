class_name Button3D
extends StaticBody3D
## Ray-pressable 3D button with a label.

signal activated
signal released

var _mat: StandardMaterial3D
var _label: Label3D
var base_color := Color(0.0, 0.27, 0.235)
var text_color := Color(0.9, 0.96, 0.78)
var active := false
var _hover := 0
var _mesh: MeshInstance3D


func setup(text: String, size: Vector2, color: Color = Color(0.0, 0.27, 0.235)) -> void:
	base_color = color
	var bm := BoxMesh.new()
	bm.size = Vector3(size.x, size.y, 0.012)
	_mat = StandardMaterial3D.new()
	_mat.roughness = 0.5
	_mesh = MeshInstance3D.new()
	_mesh.mesh = bm
	_mesh.material_override = _mat
	add_child(_mesh)
	var cs := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = bm.size
	cs.shape = shape
	add_child(cs)
	_label = Label3D.new()
	_label.text = text
	_label.font_size = 36
	_label.pixel_size = 0.0005
	_label.width = size.x / 0.0005 * 0.92
	_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_label.position = Vector3(0, 0, 0.0065)
	_label.modulate = text_color
	_label.outline_size = 0
	add_child(_label)
	_refresh()


func set_text(t: String) -> void:
	_label.text = t


func set_active(on: bool) -> void:
	active = on
	_refresh()


func ray_hover(on: bool) -> void:
	_hover = maxi(0, _hover + (1 if on else -1))
	_refresh()


func ray_press(_velocity: int) -> void:
	_mesh.position.z = -0.004
	activated.emit()


func ray_release() -> void:
	_mesh.position.z = 0.0
	released.emit()


func _refresh() -> void:
	if _mat == null:
		return
	var c := base_color
	if active:
		c = Color(1.0, 0.435, 0.35) if base_color.v < 0.5 else base_color.lightened(0.25)
	if _hover > 0:
		c = c.lightened(0.18)
	_mat.albedo_color = c
	_mat.emission_enabled = active
	_mat.emission = c
	_mat.emission_energy_multiplier = 0.3
	if _label != null:
		_label.modulate = Color(0.06, 0.12, 0.11) if c.get_luminance() > 0.55 else text_color
