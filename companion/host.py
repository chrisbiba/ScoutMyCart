"""Native messaging host and per-user setup CLI."""
import getpass
import json
import os
from pathlib import Path
import re
import struct
import sys
from account import Failure, disconnect, login, put, native_backend
from providers import PROVIDERS, discover

NAME = "org.scoutmycart.local"


def manifest_path(browser):
    home = Path.home()
    if sys.platform == "win32":
        return Path(os.environ["LOCALAPPDATA"]) / "ScoutMyCart" / (NAME + ".json")
    if sys.platform == "darwin":
        base = home / "Library/Application Support"
        folder = "Google/Chrome" if browser == "chrome" else "BraveSoftware/Brave-Browser"
    else:
        base = home / ".config"
        folder = "google-chrome" if browser == "chrome" else "BraveSoftware/Brave-Browser"
    return base / folder / "NativeMessagingHosts" / (NAME + ".json")


def install(browser, identifier=None):
    if browser not in ("chrome", "brave"):
        raise Failure("Choose chrome or brave")
    path = manifest_path(browser)
    if identifier is not None:
        if not re.fullmatch("[a-p]{32}", identifier) or not getattr(sys, "frozen", False):
            raise Failure("Use the packaged executable and exact extension ID")
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.is_symlink():
            raise Failure("Unexpected manifest path")
        path.write_text(json.dumps(dict(name=NAME, description="ScoutMyCart local companion",
                        path=str(Path(sys.executable).resolve()), type="stdio",
                        allowed_origins=["chrome-extension://" + identifier + "/"])), encoding="utf-8")
    else:
        path.unlink(missing_ok=True)
    if sys.platform == "win32":
        import winreg
        key = r"Software\Google\Chrome\NativeMessagingHosts" + "\\" + NAME
        if identifier:
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key) as handle:
                winreg.SetValueEx(handle, "", 0, winreg.REG_SZ, str(path))
        else:
            try:
                winreg.DeleteKey(winreg.HKEY_CURRENT_USER, key)
            except FileNotFoundError:
                pass


def read_frame(stream):
    length, = struct.unpack("=I", stream.read(4))
    if not 1 <= length <= 8192:
        raise Failure("Invalid message size")
    raw = stream.read(length)
    if len(raw) != length:
        raise Failure("Incomplete message")
    return json.loads(raw)


def native(origin):
    try:
        if not re.fullmatch("chrome-extension://[a-p]{32}/", origin):
            raise Failure("Invalid origin")
        paths = {manifest_path(b) for b in ("chrome", "brave")}
        if not any(path.is_file() and origin in json.loads(path.read_text(encoding="utf-8"))["allowed_origins"]
                   for path in paths):
            raise Failure("Unregistered extension")
        reply = discover(read_frame(sys.stdin.buffer))
    except Failure as exc:
        reply = {"error": str(exc)}
    except Exception:
        reply = {"error": "Provider unavailable or invalid response"}
    raw = json.dumps(reply).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(raw)) + raw)
    sys.stdout.buffer.flush()


def main(args):
    match args:
        case [origin, *_] if origin.startswith("chrome-extension://"):
            native(origin)
        case ["install", browser, identifier]:
            install(browser, identifier)
        case ["uninstall", browser]:
            install(browser)
        case ["disconnect", provider] if provider in PROVIDERS:
            disconnect(provider)
        case ["login"]:
            print("Continue with ChatGPT. Eligible requests use your plan allowance.")
            login()
        case ["configure", provider, model] if provider in PROVIDERS[:-1]:
            if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}", model) or "cloud" in model.lower():
                raise Failure("Invalid or remote model")
            config = {"model": model}
            if provider != "ollama":
                if not sys.stdin.isatty():
                    raise Failure("Use an interactive terminal")
                print("API usage and search can incur separate charges.")
                secret = getpass.getpass("API key (hidden): ")
                if not secret.strip():
                    raise Failure("Empty key")
                config["key"] = secret.strip()
            put(provider, config)
        case ["self-test"]:
            print("ScoutMyCart native host ready with", native_backend().__module__)
        case _:
            raise Failure("Use install, configure, login, disconnect, uninstall or self-test")


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except Failure as exc:
        sys.exit(str(exc))
    except Exception:
        sys.exit("Operation failed. Check credentials and connectivity. Remote revocation may be incomplete.")
