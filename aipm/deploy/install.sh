#!/bin/bash
# Installs or updates AI-PM on a machine of its own (Oracle Linux 10, as root), from the folder this file is in.
#
#   sudo aipm/deploy/install.sh          (NEW=1 in front also renews Claude Code and what is in the sandbox)
#
# Needs /data and /scratch, and /etc/aipm/aipm.yaml (see aipm.example.yaml). Two kinds of secrets are typed in afterward, each for one service only:
#   sudo /opt/aipm/bin/aipm key anthropic         an API key, for the relay
#   sudo /opt/aipm/bin/aipm key github OWNER      a token of GitHub that can only read, for the keeper; one for each owner of repositories
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/../.."
[ "$(id -u)" = 0 ] || { echo "Run this with sudo." >&2; exit 1; }
[ -f /etc/aipm/aipm.yaml ] || { echo "Write /etc/aipm/aipm.yaml first; aipm/deploy/aipm.example.yaml shows how." >&2; exit 1; }
for x in /data /scratch; do mountpoint -q $x || { echo "$x is not a disk of its own." >&2; exit 1; }; done
HERE=/opt/aipm MERMAID=11.12.0

# What it needs from the system. Some of it is in EPEL, which Oracle Linux knows by the name in its repository list.
NEEDS="git python3 python3-pip nodejs caddy bubblewrap socat ripgrep jq rsync tar unzip chromium-headless graphviz pandoc poppler-utils ImageMagick
  python3-matplotlib python3-pillow google-noto-sans-fonts google-noto-sans-mono-fonts google-noto-color-emoji-fonts dejavu-sans-fonts policycoreutils-python-utils dnf-automatic"
if ! rpm -q $NEEDS >/dev/null; then
  rpm -q caddy bubblewrap >/dev/null || { dnf -y -q install oracle-epel-release-el10
    dnf config-manager --set-enabled "$(dnf repolist --all 2>/dev/null | awk '/_developer_EPEL[[:space:]]/ {print $1}' | sort -V | tail -1)"; }
  dnf -y -q install $NEEDS
fi
# This machine is on the internet, so security updates come by themselves, every night.
printf '[commands]\nupgrade_type = security\ndownload_updates = yes\napply_updates = yes\nreboot = never\n[emitters]\nemit_via = stdio\n' > /etc/dnf/automatic.conf
systemctl enable -q --now dnf-automatic.timer

# Four accounts that cannot sign in, one for each service. Only the runner is allowed to read the projects.
for u in keeper relay run web; do
  getent passwd aipm-$u >/dev/null || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin aipm-$u
done
getent group aipm-read >/dev/null || groupadd --system aipm-read
gpasswd -M aipm-run aipm-read >/dev/null

install -d -m 755 $HERE $HERE/bin $HERE/sandbox /data /data/index /scratch
install -d -m 755 -o aipm-keeper -g aipm-keeper /data/index
install -d -m 700 -o aipm-keeper -g aipm-keeper /data/keeper
install -d -m 2750 -o aipm-keeper -g aipm-read /data/projects
install -d -m 700 -o aipm-web -g aipm-web /data/web
install -d -m 700 -o aipm-run -g aipm-run /scratch/work /scratch/home
install -d -m 700 /etc/aipm/keys /etc/aipm/keys/github
chown -R root:root /etc/aipm
chmod 755 /etc/aipm
chmod 644 /etc/aipm/aipm.yaml
[ -e /etc/aipm/keys/anthropic ] || touch /etc/aipm/keys/anthropic          # empty until there is one; the relay then says so
find /etc/aipm/keys -type f -exec chmod 600 {} +

# The program. Everything here belongs to root, so no service can change what it runs.
rsync -a --chown=root:root --chmod=go-w --delete --delete-excluded --exclude __pycache__ --exclude '/aipm/console.*' --exclude '/aipm/picture.webp' aipm pandemonium $HERE/lib/
install -D -m 644 -t $HERE/lib/web/js web/js/util.js web/js/markdown.js
[ -x $HERE/venv/bin/python ] || python3 -m venv $HERE/venv
$HERE/venv/bin/pip -q install --disable-pip-version-check 'aiohttp>=3.14.2' 'PyYAML>=6'
$HERE/venv/bin/python -m compileall -q $HERE/lib || true
install -m 755 aipm/deploy/aipm-credential $HERE/bin/aipm-credential
install -m 755 aipm/deploy/aipm $HERE/bin/aipm

# What is in the sandbox besides the system.
rsync -a --chown=root:root --chmod=go-w aipm/sandbox/ $HERE/sandbox/
install -d -m 755 $HERE/sandbox/py $HERE/sandbox/js
[ -d $HERE/sandbox/py/pptx ] && [ -z "${NEW:-}" ] || $HERE/venv/bin/pip -q install --disable-pip-version-check --upgrade --target $HERE/sandbox/py python-docx python-pptx
if [ "$(cat $HERE/sandbox/js/version 2>/dev/null)" != $MERMAID ]; then
  t=$(mktemp -d)
  (cd "$t" && npm pack --silent mermaid@$MERMAID >/dev/null && tar xzf mermaid-*.tgz package/dist/mermaid.min.js)
  install -m 644 "$t/package/dist/mermaid.min.js" $HERE/sandbox/js/ && echo $MERMAID > $HERE/sandbox/js/version
  rm -rf "$t"
fi
# Claude Code as Anthropic publishes it, installed by an account that has nothing else, and copied to where only root can write.
# A new version comes once a week at most, or with NEW=1.
if [ -n "${NEW:-}" ] || [ -z "$(find $HERE/sandbox/bin/claude -mtime -7 2>/dev/null)" ]; then
t=$(mktemp -d) && chown nobody "$t"
if runuser -u nobody -- env HOME="$t" bash -c 'cd "$HOME" && curl -fsSL https://claude.ai/install.sh -o i.sh && bash i.sh >/dev/null 2>&1'; then
  install -m 755 "$(readlink -f "$t/.local/bin/claude")" $HERE/sandbox/bin/claude.new && mv -f $HERE/sandbox/bin/claude.new $HERE/sandbox/bin/claude
fi
rm -rf "$t"
fi
[ -x $HERE/sandbox/bin/claude ] || { echo "Claude Code could not be installed." >&2; exit 1; }
chown -R root:root $HERE
chmod -R go-w $HERE
restorecon -RF $HERE /etc/aipm 2>/dev/null || true

# The services.
install -m 644 aipm/deploy/*.service aipm/deploy/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q aipm-relay aipm-run aipm-web aipm-keeper.timer
systemctl restart aipm-relay aipm-run aipm-web
systemctl start aipm-keeper.timer

# The web server in front, with a certificate from Let's Encrypt. It needs the name to lead to this machine.
name=$(sed -n 's|^address: *https://||p' /etc/aipm/aipm.yaml | tr -d ' "'"'")
port=$(sed -n 's|^port: *||p' /etc/aipm/aipm.yaml)
[ -e /etc/caddy/Caddyfile.dist ] || cp -a /etc/caddy/Caddyfile /etc/caddy/Caddyfile.dist
sed -e "s|@NAME@|$name|" -e "s|@PORT@|${port:-8008}|" aipm/deploy/Caddyfile > /etc/caddy/Caddyfile
install -d -o caddy -g caddy -m 750 /var/log/caddy
# SELinux keeps a web server from connecting to other programs, except on the ports for that: 8008 is one of them.
command -v setsebool >/dev/null && setsebool -P httpd_can_network_relay on || true
firewall-cmd -q --permanent --add-service=http --add-service=https && firewall-cmd -q --reload || true
systemctl enable -q caddy && systemctl restart caddy
echo "AI-PM $(git describe --always --dirty 2>/dev/null || true) is installed for https://$name"
