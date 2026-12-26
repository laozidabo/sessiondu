"""Synthetic records. No home directory or transcript is read for the demo."""

import io
import json


def _encode(records):
    return io.BytesIO(b"".join(json.dumps(r, separators=(",", ":")).encode() + b"\n"
                               for r in records))


def _response(kind, **fields):
    return {"type": "response_item", "payload": {"type": kind, **fields}}


def _rollout():
    yield {"type": "session_meta", "payload": {"version": 1}}
    for i in range(16):
        yield _response("message", role="user", content=[{"type": "input_text", "text": "z" * 2048}])
        yield _response("function_call", name="shell", arguments="{}")
        yield _response("function_call_output", output="x" * (64 * 1024))
        yield _response("message", role="assistant", content=[{"type": "output_text", "text": "x" * 20480}])
        if i in (3, 7, 11, 15):
            image = {"type": "input_image", "image_url": "data:image/png;base64," + "A" * 1048576}
            history = [{"type": "message", "role": "user", "content": [image]}]
            yield {"type": "compacted", "payload": {"replacement_history": history,
                                                     "message": "m" * (65536 + i * 16384)}}


def _claude():
    for i in range(10):
        yield {"type": "assistant", "message": {"role": "assistant", "content": [
            {"type": "tool_use", "name": "Read", "input": {}}]}}
        yield {"type": "progress", "data": {"type": "hook_progress", "value": "p" * 16384}}
        yield {"type": "user", "message": {"role": "user", "content": [
            {"type": "tool_result", "content": "z" * (1310720 if i == 4 else 65536)}]}}


def demo_streams():
    yield "Codex", _encode(_rollout())
    yield "Claude Code", _encode(_claude())
    yield "Codex", _encode(_response("message", role="assistant", content=[
        {"type": "output_text", "text": "s" * 16384}]) for _ in range(32))
