#!/bin/bash
# Installed in the dedicated WSL guest. Only the authenticated account's
# numeric extension is supplied by the API. No user text enters PJSIP config.
set -euo pipefail
[[ ${WSL_DISTRO_NAME:-} == CampusConnect && $EUID == 0 ]]
[[ $1 =~ ^[129][0-9]{3}$ ]]
umask 077
cd /root/campus
exec 9>provision.lock
flock -w 6 9
if [[ ! -s $1 ]]; then
  od -An -N18 -tx1 /dev/urandom | tr -d ' \n' > "$1.tmp"
  mv "$1.tmp" "$1"
fi
config=/etc/asterisk/campus-phones.conf
if ! grep -Fqx "[$1](phone)" "$config"; then
  cp "$config" phones.new
  cat >> phones.new <<EOF

[$1](phone)
auth=auth-$1
aors=$1
callerid="Campus $1" <$1>

[auth-$1]
type=auth
auth_type=userpass
username=$1
password=$(cat "$1")

[$1](location)
EOF
  install -g asterisk -m 640 phones.new "$config.tmp"
  mv "$config.tmp" "$config"
fi
present() {
  asterisk -rx "pjsip show endpoint $ext" | grep -E "Endpoint: +$ext/" >/dev/null
}
ext=$1
if ! present; then
  asterisk -rx 'module reload res_pjsip.so' >/dev/null
  for i in {1..15}; do
    if present; then break; fi
    sleep .2
  done
  present
fi
cat "$1"
