#!/bin/bash
# Installs Pandemonium on this Mac: its Python packages, the Mac app, and a service that starts with your session.
#   ./install.sh            install, or update after a git pull
#   ./install.sh remove     stop it and take the service away; your sessions, settings and this folder stay
set -euo pipefail
cd "$(dirname "$0")"
label=app.pandemonium.console
plist="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"
if [ "${1:-}" = remove ]; then
  launchctl bootout "$domain/$label" 2>/dev/null || true
  rm -f "$plist"
  echo "Removed. Sessions in tmux keep running: tmux -L pandemonium ls"
  exit
fi
[ -f config.yaml ] || { cp config.example.yaml config.yaml; echo "Edit config.yaml first: your machines, and the names you open the console by. Then run this again."; exit 1; }
command -v tmux >/dev/null || echo "Note: tmux is missing on this Mac (brew install tmux). Claude sessions need it."
[ -x .venv/bin/python ] || "${PYTHON:-python3}" -m venv .venv
.venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt
.venv/bin/python -c "from pandemonium import config; config.load('config.yaml')"
if command -v swiftc >/dev/null; then mac/build.sh; else echo "Note: without Xcode's command line tools there is no Mac app. The browser works as well."; fi
logs="$HOME/Library/Logs/Pandemonium"
mkdir -p "$logs" "$HOME/Library/LaunchAgents"
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$label</string>
<key>ProgramArguments</key><array><string>$PWD/.venv/bin/python</string><string>-m</string><string>pandemonium</string></array>
<key>WorkingDirectory</key><string>$PWD</string>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>5</integer>
<key>ProcessType</key><string>Interactive</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string><key>LANG</key><string>en_US.UTF-8</string></dict>
<key>StandardOutPath</key><string>$logs/pandemonium.log</string>
<key>StandardErrorPath</key><string>$logs/pandemonium.log</string>
</dict></plist>
PLIST
if launchctl print "$domain/$label" >/dev/null 2>&1; then launchctl kickstart -k "$domain/$label"; else launchctl bootstrap "$domain" "$plist"; fi
port=$(.venv/bin/python -c "from pandemonium import config; print(config.load('config.yaml')['port'])")
for _ in $(seq 40); do curl -sko /dev/null "https://localhost:$port/" && ok=1 && break; sleep .25; done
[ -n "${ok:-}" ] || { echo "It does not answer. Look in $logs/pandemonium.log"; exit 1; }
echo "Pandemonium runs on https://$(scutil --get LocalHostName 2>/dev/null || hostname -s).local:$port"
echo "Certificate fingerprint: $(.venv/bin/python -m pandemonium fingerprint)"
