class_name Gateway
extends Node
## Client for vrassist/gateway/pico_gateway.py. Every call is awaitable and returns a Dictionary:
## {code: int, body: PackedByteArray, heard: String, reply: String, json: Variant, error: String}

var base_url := ""
var token := ""


func configured() -> bool:
	return base_url.begins_with("http") and token.length() >= 32


func list_objects() -> Dictionary:
	return await _call(HTTPClient.METHOD_GET, "/v1/objects")


func create_object(type_id: String, pos: Vector3, name_: String = "") -> Dictionary:
	var body := {"type": type_id, "pose": _pose(pos)}
	if name_ != "":
		body.name = name_
	return await _call(HTTPClient.METHOD_POST, "/v1/objects", JSON.stringify(body).to_utf8_buffer(), "application/json")


func move_object(id: String, pos: Vector3) -> Dictionary:
	return await _call(HTTPClient.METHOD_PUT, "/v1/objects/" + id.uri_encode(),
		JSON.stringify({"pose": _pose(pos)}).to_utf8_buffer(), "application/json")


func delete_object(id: String) -> Dictionary:
	return await _call(HTTPClient.METHOD_DELETE, "/v1/objects/" + id.uri_encode())


func ask_prompt(id: String, prompt_id: String) -> Dictionary:
	return await _call(HTTPClient.METHOD_POST, "/v1/objects/%s/ask" % id.uri_encode(),
		JSON.stringify({"prompt": prompt_id}).to_utf8_buffer(), "application/json", 330.0)


func ask_object_audio(id: String, wav: PackedByteArray) -> Dictionary:
	return await _call(HTTPClient.METHOD_POST, "/v1/objects/%s/ask-audio" % id.uri_encode(), wav, "audio/wav", 330.0)


func turn(wav: PackedByteArray) -> Dictionary:
	return await _call(HTTPClient.METHOD_POST, "/v1/turn", wav, "audio/wav", 330.0)


func stop() -> Dictionary:
	return await _call(HTTPClient.METHOD_POST, "/v1/stop", PackedByteArray(), "application/json")


func _pose(p: Vector3) -> Dictionary:
	return {"p": [snappedf(p.x, 0.0001), snappedf(p.y, 0.0001), snappedf(p.z, 0.0001)], "r": [0, 0, 0, 1]}


func _call(method: int, path: String, body := PackedByteArray(), ctype := "", timeout := 20.0) -> Dictionary:
	var out := {"code": 0, "body": PackedByteArray(), "heard": "", "reply": "", "json": null, "error": ""}
	if not configured():
		out.error = "Chybí adresa brány nebo token."
		return out
	var req := HTTPRequest.new()
	req.timeout = timeout
	req.use_threads = true
	add_child(req)
	var headers := PackedStringArray(["Authorization: Bearer " + token])
	if ctype != "":
		headers.append("Content-Type: " + ctype)
	var err := req.request_raw(base_url.trim_suffix("/") + path, headers, method, body)
	if err != OK:
		req.queue_free()
		out.error = "Požadavek nešel odeslat (%s)." % error_string(err)
		return out
	var res: Array = await req.request_completed
	req.queue_free()
	var result: int = res[0]
	out.code = res[1]
	out.body = res[3]
	if result != HTTPRequest.RESULT_SUCCESS:
		out.error = "Brána nedostupná (%d)." % result
		return out
	for h in (res[2] as PackedStringArray):
		var lower := h.to_lower()
		if lower.begins_with("x-heard:"):
			out.heard = h.substr(8).strip_edges().uri_decode()
		elif lower.begins_with("x-reply:"):
			out.reply = h.substr(8).strip_edges().uri_decode()
		elif lower.begins_with("content-type:") and lower.contains("json"):
			out.json = JSON.parse_string(out.body.get_string_from_utf8())
	if out.code >= 400:
		var msg: String = out.body.get_string_from_utf8().strip_edges()
		out.error = {401: "Neplatný token.", 503: "Asistent je zaneprázdněný.", 422: "Nic jsem neslyšel."}.get(out.code, "Chyba %d: %s" % [out.code, msg])
	return out
