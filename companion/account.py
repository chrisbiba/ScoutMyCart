"""Interactive local OAuth and credential storage. No browser profile access."""
import base64
import hashlib
import json
import secrets
import time
import urllib.parse
import urllib.request
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.error import HTTPError

import jwt
import sys
import storage

ISSUER = "https://auth.openai.com"
AUTH = ISSUER + "/api/accounts/"
RESOURCE = "https://api.openai.com/v1"
SERVICE = "ScoutMyCart"
PLAN = "chatgpt.tokens.use.direct"


class Failure(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(url, data=None, headers=None, form=False, stream=False):
    headers = dict(headers or {})
    body = None
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        body = urllib.parse.urlencode(data).encode() if form else json.dumps(data).encode()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with opener.open(urllib.request.Request(url, body, headers), timeout=45) as response:
            raw = response.read(4_000_001)
            if len(raw) > 4_000_000:
                raise Failure("Response too large")
            if stream:
                for line in raw.splitlines():
                    if line.startswith(b"data: {"):
                        event = json.loads(line[6:])
                        if event.get("type") == "response.completed":
                            return event["response"]
                raise Failure("Incomplete response")
            return json.loads(raw) if raw else {}
    except HTTPError as exc:
        exc.close()
        if exc.code in (401, 403):
            raise Failure("Access denied. Reconnect or check workspace policy.") from None
        if exc.code == 429:
            raise Failure("Rate or quota limit reached") from None
        raise Failure("Provider rejected request. Check model and search availability.") from None


def native_backend():
    if sys.platform == "win32":
        from keyring.backends.Windows import WinVaultKeyring as Backend
    elif sys.platform == "darwin":
        from keyring.backends.macOS import Keyring as Backend
    else:
        from keyring.backends.SecretService import Keyring as Backend
    return Backend


def vault():
    try:
        backend = native_backend()
        if backend.priority > 0:
            return backend()
    except Exception:
        pass
    raise Failure("Unlock the operating system credential store")


def get(name):
    return storage.read(vault(), SERVICE, name)


def put(name, value):
    storage.write(vault(), SERVICE, name, value)


def grant(client, **params):
    return request(AUTH + "oauth/token", dict(client_id=client, resource=RESOURCE, **params), form=True)


def check_callback(query, state, previous):
    if (query.get("iss", ISSUER) != ISSUER or not secrets.compare_digest(query.get("state", ""), state)
            or "error" in query):
        raise Failure("Sign-in denied or invalid state")
    client = query.get("client_id", previous)
    if not client or client == "dynamic_agent_client" or (previous and previous != client):
        raise Failure("Invalid issued client")
    return client, query["code"]


def login():
    old = get("chatgpt")
    host = get("host") or uuid.uuid4().urn
    put("host", host)
    state, nonce, verifier = (secrets.token_urlsafe(48) for _ in range(3))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    result = {}

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            path = urllib.parse.urlsplit(self.path)
            fields = urllib.parse.parse_qs(path.query)
            if (self.headers.get("Host") != address or path.path != "/auth/callback"
                    or fields.get("state") != [state] or any(len(v) != 1 for v in fields.values())):
                self.send_error(400)
                return
            result.update({k: v[0] for k, v in fields.items()})
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b"Return to ScoutMyCart to check sign-in.")

    with HTTPServer(("127.0.0.1", 0), Callback) as server:
        server.timeout = 2
        address = f"127.0.0.1:{server.server_port}"
        redirect = "http://" + address + "/auth/callback"
        args = dict(client_id=old.get("client_id", "dynamic_agent_client"),
                    ext_agent_host_id=host, response_type="code", redirect_uri=redirect,
                    scope="openid profile email offline_access resource.invoke " + PLAN,
                    resource=RESOURCE, state=state, nonce=nonce, code_challenge=challenge,
                    code_challenge_method="S256")
        if not old:
            args["agent_name_hint"] = SERVICE
        if not webbrowser.open(AUTH + "authorize?" + urllib.parse.urlencode(args)):
            raise Failure("System browser unavailable")
        deadline = time.monotonic() + 180
        while not result and time.monotonic() < deadline:
            server.handle_request()
    client, code = check_callback(result, state, old.get("client_id"))
    tokens = grant(client, grant_type="authorization_code", code=code,
                   redirect_uri=redirect, code_verifier=verifier)
    token = tokens["id_token"]
    keys = jwt.PyJWKSet.from_dict(request(ISSUER + "/.well-known/jwks.json"))
    key = keys[jwt.get_unverified_header(token)["kid"]].key
    claims = jwt.decode(token, key, algorithms=["RS256"], audience=client, issuer=ISSUER,
                        options={"require": ["exp", "sub", "nonce"]})
    if claims["nonce"] != nonce or old.get("sub", claims["sub"]) != claims["sub"]:
        raise Failure("Unexpected identity")
    save_session(tokens, client, claims["sub"])


def save_session(tokens, client, subject):
    scopes = tokens["scope"].split()
    if not {PLAN, "resource.invoke"}.issubset(scopes):
        raise Failure("Signed in without plan usage permission")
    put("chatgpt", dict(client_id=client, sub=subject, access=tokens["access_token"],
                         refresh=tokens["refresh_token"], expires=time.time()+int(tokens["expires_in"]),
                         scope=tokens["scope"]))


def access():
    session = get("chatgpt")
    if not session or not {PLAN, "resource.invoke"}.issubset(session["scope"].split()):
        raise Failure("Continue with ChatGPT in the companion first")
    if session["expires"] < time.time()+60:
        tokens = grant(session["client_id"], grant_type="refresh_token", refresh_token=session["refresh"])
        tokens.setdefault("scope", session["scope"])
        tokens.setdefault("refresh_token", session["refresh"])
        save_session(tokens, session["client_id"], session["sub"])
        return tokens["access_token"]
    return session["access"]


def disconnect(name):
    session = get(name)
    if not session:
        return
    try:
        if name == "chatgpt":
            request(AUTH+"oauth/revoke", dict(token=session["refresh"], token_type_hint="refresh_token",
                                             client_id=session["client_id"]), form=True)
    finally:
        storage.remove(vault(), SERVICE, name)
