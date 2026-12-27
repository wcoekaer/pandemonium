#!/bin/bash
# Optional: puts LibreOffice into the sandbox of AI-PM, so that slides and documents can be looked at before they are handed over.
# It is only unpacked, not installed, and nothing outside the sandbox uses it.   sudo aipm/deploy/office.sh [VERSION]
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo." >&2; exit 1; }
SITE=https://download.documentfoundation.org/libreoffice/stable TO=/opt/aipm/sandbox/office
rpm -q libXinerama >/dev/null || dnf -y -q install libXinerama
KEY=C2839ECAD9408FBE9531C3E9F434A1EFAFEEAEA3          # LibreOffice Build Team (CODE SIGNING KEY)
v=${1:-$(curl -fsS $SITE/ | grep -oE 'href="[0-9]+\.[0-9]+\.[0-9]+/' | grep -oE '[0-9.]+' | sort -V | tail -1)}
[ "$(cat $TO/version 2>/dev/null)" = "$v" ] && { echo "LibreOffice $v is there already."; exit 0; }
t=$(mktemp -d -p /scratch); trap 'rm -rf "$t"' EXIT; cd "$t"
f=LibreOffice_${v}_Linux_x86-64_rpm.tar.gz
curl -fsSLO "$SITE/$v/rpm/x86_64/$f"; curl -fsSLO "$SITE/$v/rpm/x86_64/$f.asc"
export GNUPGHOME=$t/gpg; install -d -m 700 "$GNUPGHOME"
curl -fsSL "https://keyserver.ubuntu.com/pks/lookup?op=get&options=mr&search=0x$KEY" | gpg -q --import
gpg --status-fd 1 --verify "$f.asc" "$f" 2>/dev/null | grep -q "^\[GNUPG:\] VALIDSIG .*$KEY" || { echo "The signature of $f is not right; nothing was changed." >&2; exit 1; }
tar xzf "$f"; mkdir out; cd out
for r in ../LibreOffice_*/RPMS/*.rpm; do
  case "$r" in *kde*|*gnome*|*onlineupdate*|*dict*|*freedesktop*|*libreofficekit*|*firebird*|*postgresql*) continue ;; esac
  rpm2cpio "$r" | cpio -idm --quiet
done
chown -R root:root opt; chmod -R go-w opt
rm -rf $TO.new; mv opt/libreoffice* $TO.new; echo "$v" > $TO.new/version
rm -rf $TO; mv $TO.new $TO
echo "LibreOffice $v is in the sandbox."
