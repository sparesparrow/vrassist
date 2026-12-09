class_name RadialMenu
extends Node3D
## Tiles laid out in a ring around an anchor, facing the user. Each item is {id, label, color?}.

signal item_pressed(item_id: String)
signal item_released(item_id: String)

const RING := 0.19
const TILE := Vector2(0.15, 0.06)

var target: Node3D
var _tiles: Array[Button3D] = []


func open_at(center: Vector3, items: Array, look_from: Vector3, owner_node: Node3D = null) -> void:
	close()
	target = owner_node
	global_position = center
	if (look_from - center).length() > 0.01:
		look_at(look_from, Vector3.UP)
		rotate_object_local(Vector3.UP, PI)  # face the user, not away
	var n := items.size()
	for i in n:
		var it: Dictionary = items[i]
		var angle := PI * 0.5 - TAU * i / maxf(n, 1)  # first item at the top, clockwise
		var b := Button3D.new()
		b.position = Vector3(cos(angle) * RING * (1.25 if n > 4 else 1.0), sin(angle) * RING, 0)
		add_child(b)
		b.setup(it.get("label", "?"), TILE, it.get("color", Color(0.0, 0.27, 0.235)))
		var id: String = it.get("id", "")
		b.activated.connect(func(): item_pressed.emit(id))
		b.released.connect(func(): item_released.emit(id))
		_tiles.append(b)
	visible = true
	scale = Vector3.ONE * 0.6
	var tw := create_tween()
	tw.tween_property(self, "scale", Vector3.ONE, 0.12).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func close() -> void:
	for t in _tiles:
		t.queue_free()
	_tiles.clear()
	visible = false
	target = null


func is_open() -> bool:
	return visible and not _tiles.is_empty()
