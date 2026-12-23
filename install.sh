#!/bin/bash
# Installs Pandemonium on this Mac: its Python packages, the Mac app, and a service that starts with your session.
#   ./install.sh            install, or update after a git pull
#   ./install.sh remove     stop it and take the service away; your sessions, settings and this folder stay
set -euo pipefail
cd "$(dirname "$0")"
label=app.pandemonium.console
plist="$HOME/Library/LaunchAgents/$label.plist"
door=app.pandemonium.door                                  # the web server for visitors from outside, only with outside: in config.yaml
doorplist="$HOME/Library/LaunchAgents/$door.plist"
domain="gui/$(id -u)"
if [ "${1:-}" = remove ]; then
  launchctl bootout "$domain/$door" 2>/dev/null || true
  launchctl bootout "$domain/$label" 2>/dev/null || true
  rm -f "$plist" "$doorplist"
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

# ---- from outside ----
ask() { .venv/bin/python -c "from pandemonium import config; c = config.load('config.yaml'); print($1)"; }
outside=$(ask 'c["outside"]')
if [ -z "$outside" ]; then
  if [ -f "$doorplist" ]; then launchctl bootout "$domain/$door" 2>/dev/null || true; rm -f "$doorplist"; echo "The door to the outside is gone. Close the port on your router too."; fi
  exit
fi
caddy=$(command -v caddy) || { echo "For the door to the outside, install Caddy first: brew install caddy"; exit 1; }
xml() { sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g' <<<"$1"; }
loaded() { launchctl print "$domain/$door" >/dev/null 2>&1; }
data=$(ask 'c["data"]')
outside_port=$(ask 'c["outside_port"]')
mkdir -p "$data/certificates" && chmod 700 "$data/certificates"
cat > "$doorplist.new" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$door</string>
<key>ProgramArguments</key><array><string>$caddy</string><string>run</string><string>--config</string><string>$(xml "$PWD/outside/Caddyfile")</string><string>--adapter</string><string>caddyfile</string></array>
<key>WorkingDirectory</key><string>$(xml "$PWD/outside")</string>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>10</integer>
<key>EnvironmentVariables</key><dict>
<key>DOOR_NAME</key><string>${outside#https://}</string>
<key>DOOR_PORT</key><string>$outside_port</string>
<key>DOOR_SOCKET</key><string>$(xml "$data/door/outside.sock")</string>
<key>DOOR_DATA</key><string>$(xml "$data/certificates")</string>
<key>DOOR_LOGS</key><string>$(xml "$logs")</string>
<key>DOOR_WEB</key><string>$(xml "$PWD/web")</string>
</dict>
<key>StandardOutPath</key><string>$(xml "$logs/door-start.log")</string>
<key>StandardErrorPath</key><string>$(xml "$logs/door-start.log")</string>
</dict></plist>
PLIST
if loaded && cmp -s "$doorplist.new" "$doorplist"; then
  rm "$doorplist.new"; launchctl kickstart -k "$domain/$door"
else
  if loaded; then                                        # it takes a moment to end, and cannot be started again before
    launchctl bootout "$domain/$door" || true
    for _ in $(seq 40); do loaded || break; sleep .25; done
  fi
  mv "$doorplist.new" "$doorplist"; launchctl bootstrap "$domain" "$doorplist"
fi
ok=
for _ in $(seq 40); do nc -z localhost "$outside_port" 2>/dev/null && ok=1 && break; sleep .25; done
[ -n "$ok" ] || { echo "The door to the outside does not answer. Look in $logs/door.log and door-start.log"; exit 1; }
echo "From outside: $outside. On your router, forward TCP port 443 to port $outside_port of this Mac, and no other port."
