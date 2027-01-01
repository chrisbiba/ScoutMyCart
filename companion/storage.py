"""Keep serialized credentials within the Windows vault's 2560-byte blob limit."""
import json
import secrets


def parts(value):
    if not value:
        return []
    meta = json.loads(value)
    if not isinstance(meta, dict) or "_parts" not in meta:
        return []
    count = meta["_parts"]
    if not isinstance(count, int) or not 1 <= count <= 128:
        raise ValueError("Invalid credential size")
    return [f"ScoutMyCart.{meta['generation']}.{i}" for i in range(count)]


def read(backend, service, name):
    value = backend.get_password(service, name)
    keys = parts(value)
    if keys:
        value = "".join(backend.get_password(key, name) for key in keys)
    return json.loads(value) if value else {}


def write(backend, service, name, value):
    old = parts(backend.get_password(service, name))
    text = json.dumps(value, ensure_ascii=True)
    created = []
    try:
        if len(text) > 1024:
            meta = json.dumps({"_parts": (len(text)+1023)//1024, "generation": secrets.token_hex(16)})
            for i, key in enumerate(parts(meta)):
                backend.set_password(key, name, text[i*1024:(i+1)*1024])
                created.append(key)
            text = meta
        backend.set_password(service, name, text)
    except Exception:
        for key in created:
            backend.delete_password(key, name)
        raise
    for key in old:
        backend.delete_password(key, name)


def remove(backend, service, name):
    keys = parts(backend.get_password(service, name))
    for key in keys:
        backend.delete_password(key, name)
    backend.delete_password(service, name)
