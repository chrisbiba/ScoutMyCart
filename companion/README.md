# Optional companion

Quick and Deep work without this executable. Use only a build you trust.
The host accepts one registered extension ID per browser. Keep the executable
in a permanent personal folder. Copy your ID from Dashboard. An unpacked
extension moved to another path can get a different ID.

On Intel Macs, install Xcode command line tools, Rust and OpenSSL 3 before building.
In the activated virtual environment run
`OPENSSL_STATIC=1 OPENSSL_DIR="$(brew --prefix openssl@3)" python -m pip install --no-binary=cryptography cryptography==51.0.1`
to build the pinned dependency first.

To build from source use Python 3.14 in a virtual environment at the repo root.
Run `python -m pip install --only-binary=:all: -r companion/requirements.txt`,
`python -m unittest discover -s companion` and
`python -m PyInstaller --onefile --collect-all keyring --name scoutmycart-host companion/host.py`.
Find the host in `dist`.

## Fedora / Linux

Use native Chrome or Brave with an unlocked Secret Service keyring.
Flatpak browser isolation can prevent host discovery. Keep its sandbox enabled.
Run `chmod +x ./scoutmycart-host`, then `./scoutmycart-host install brave EXTENSION_ID`.
Use `chrome` instead for Google Chrome. Remove with
`./scoutmycart-host uninstall brave` or `./scoutmycart-host uninstall chrome`.

## macOS

Use Keychain and a locally built or trusted executable for your CPU.
Run `chmod +x ./scoutmycart-host`, then `./scoutmycart-host install chrome EXTENSION_ID`
or replace chrome with brave. To uninstall, run
`./scoutmycart-host uninstall chrome` or `./scoutmycart-host uninstall brave`.

## Windows

In PowerShell run `.\scoutmycart-host.exe install chrome EXTENSION_ID`.
Registration uses HKCU and the Chrome-compatible host key shared with Brave.
Use Credential Manager. Run `.\scoutmycart-host.exe uninstall chrome` to remove it.

## Connect and disconnect

Run these commands from the host directory, replacing the executable name on Windows.
Enable the companion permission in Dashboard. Open Sources in the checkout panel,
enter a two-letter region and review what will be shared before each request.

- **Continue with ChatGPT** via `./scoutmycart-host login`. This opens the system
  browser for [local registration](https://developers.openai.com/siwc/token-sharing-open-source/sign-in).
  Eligible accounts must grant plan usage. The first listed model is used.
  Web search may be disabled by the model or workspace. One active account per
  installation. Disconnect before switching accounts.
- OpenAI or Claude API search and Gemini API ranking can incur separate charges.
  Use `./scoutmycart-host configure openai MODEL_ID`, substituting `claude` or
  `gemini` as needed. Choose a search-capable model for OpenAI or Claude.
  Enter your own API key at the hidden prompt only. No subscription allowance
  is assumed for these integrations.
- For local ranking configure Ollama with cloud access disabled, install a local
  model and run `./scoutmycart-host configure ollama MODEL_ID`. Ranking requires
  a published merchant feed. Gemini and Ollama receive only the domain,
  country and public feed codes. Search receives the domain and country.
  No checkout path, local history, personal coupons or payment details are sent.
- Review linked terms and include eligible offers before starting Deep.
  Search requires cited HTTPS sources on the merchant host. Search results
  and model responses are untrusted and may be incomplete.
- Disconnect in Dashboard to withdraw browser permission. Before uninstalling,
  run `./scoutmycart-host disconnect PROVIDER` for each of `openai`, `claude`,
  `gemini`, `ollama`, `chatgpt` that you configured. This deletes stored
  credentials and requests ChatGPT revocation. Check account settings if
  remote revocation fails. API keys can be revoked in each provider console.
  After uninstalling, delete the executable. No system service is installed.

Provider tests use deterministic fakes. No live paid calls or real sign-ins
are exercised by CI.
