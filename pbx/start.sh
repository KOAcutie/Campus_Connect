#!/bin/bash
set -eu
[[ ${WSL_DISTRO_NAME:-} == CampusConnect ]] || exit 1
install -d -o asterisk -g asterisk -m 750 /run/asterisk
echo "Lab SIP server: $(hostname -I) UDP 5060"
exec /usr/sbin/asterisk -f -U asterisk -G asterisk
