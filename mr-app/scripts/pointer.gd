class_name RayPointer
extends Node3D
## Laser pointer for one XR controller (port of VRPianoController raycast + trigger hysteresis).
## Targets implement ray_hover(bool), ray_press(velocity:int), ray_release().

const MAX_DISTANCE := 8.0
const PRESS_THRESHOLD := 0.65
const RELEASE_THRESHOLD := 0.35
const DEFAULT_VELOCITY := 96

var controller: XRController3D
var camera: Camera3D  # desktop fallback when controller is null

var _ray: RayCast3D
var _beam: MeshInstance3D
var _dot: MeshInstance3D
var _beam_mat: StandardMaterial3D
var _hovered: Object
var _pressed: Object
var _trigger_down := false
var _trigger := 0.0


func hovered() -> Object:
	return _hovered if is_instance_valid(_hovered) else null


func _ready() -> void:
	_ray = RayCast3D.new()
	_ray.target_position = Vector3(0, 0, -MAX_DISTANCE)
	_ray.collide_with_areas = false
	add_child(_ray)
	_beam_mat = StandardMaterial3D.new()
	_beam_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_beam_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_beam_mat.albedo_color = Color(1, 1, 1, 0.45)
	var bm := BoxMesh.new()
	bm.size = Vector3(0.002, 0.002, 1.0)
	_beam = MeshInstance3D.new()
	_beam.mesh = bm
	_beam.material_override = _beam_mat
	add_child(_beam)
	var sm := SphereMesh.new()
	sm.radius = 0.006
	sm.height = 0.012
	_dot = MeshInstance3D.new()
	_dot.mesh = sm
	_dot.material_override = _beam_mat
	add_child(_dot)
	if controller == null:
		_beam.visible = false
		_dot.visible = false


func _physics_process(_delta: float) -> void:
	if controller == null and camera != null:
		var mp := get_viewport().get_mouse_position()
		global_position = camera.project_ray_origin(mp)
		look_at(global_position + camera.project_ray_normal(mp), Vector3.UP)
	_update_hover()
	var pressed := _read_trigger()
	if pressed and not _trigger_down:
		_on_press()
	elif not pressed and _trigger_down:
		_on_release()
	_trigger_down = pressed


func _update_hover() -> void:
	_ray.force_raycast_update()
	var target: Object = null
	var dist := MAX_DISTANCE
	if _ray.is_colliding():
		var col := _ray.get_collider()
		if col != null and col.has_method("ray_hover"):
			target = col
		dist = global_position.distance_to(_ray.get_collision_point())
	if target != _hovered:
		if is_instance_valid(_hovered):
			_hovered.ray_hover(false)
		_hovered = target
		if _hovered != null:
			_hovered.ray_hover(true)
			_haptic(0.08, 0.01)
	_beam.scale = Vector3(1, 1, dist)
	_beam.position = Vector3(0, 0, -dist * 0.5)
	_dot.position = Vector3(0, 0, -dist)
	_dot.visible = controller != null and _ray.is_colliding()
	_beam_mat.albedo_color = Color(0.56, 0.89, 0.78, 0.8) if _hovered != null else Color(1, 1, 1, 0.35)


func _read_trigger() -> bool:
	if controller != null:
		_trigger = controller.get_float("trigger")
		if _trigger == 0.0 and controller.is_button_pressed("trigger_click"):
			_trigger = 1.0
	elif camera != null:
		_trigger = 1.0 if Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) else 0.0
	return _trigger > RELEASE_THRESHOLD if _trigger_down else _trigger >= PRESS_THRESHOLD


func _on_press() -> void:
	if _hovered == null or not _hovered.has_method("ray_press"):
		return
	_pressed = _hovered
	var vel := clampi(roundi(lerpf(DEFAULT_VELOCITY, 127, _trigger)), 1, 127)
	_pressed.ray_press(vel)
	_haptic(0.35, 0.04)


func _on_release() -> void:
	if is_instance_valid(_pressed) and _pressed.has_method("ray_release"):
		_pressed.ray_release()
	_pressed = null


func _haptic(amp: float, dur: float) -> void:
	if controller != null:
		controller.trigger_haptic_pulse("haptic", 0.0, amp, dur, 0.0)
