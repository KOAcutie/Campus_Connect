#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ ${WSL_DISTRO_NAME:-} == CampusConnect && $EUID == 0 ]] || { echo 'Run only in CampusConnect as root'; exit 1; }
if ! command -v asterisk >/dev/null; then
 export DEBIAN_FRONTEND=noninteractive
 apt-get -o Acquire::Languages=none update
 apt-get install -y --no-install-recommends asterisk ca-certificates
fi
etc=/etc/asterisk
# Keep the stock configuration for reference on first setup.
if [[ ! -d /root/asterisk-original ]]; then cp -a "$etc" /root/asterisk-original; fi
if asterisk -rx 'core show version' >/dev/null 2>&1; then
 echo 'Stop the lab PBX before applying configuration.'
 exit 1
fi
umask 077
mkdir -p /root/campus
install -m 700 provision.sh /usr/local/sbin/campus-provision
for ext in 1001 2001 2002; do
 if [[ ! -s /root/campus/$ext ]]; then
  od -An -N18 -tx1 /dev/urandom | tr -d ' \n' >"/root/campus/$ext"
 fi
done
for file in /root/campus/[129][0-9][0-9][0-9]; do
 ext=${file##*/}
 cat <<EOF
[$ext](phone)
auth=auth-$ext
aors=$ext
callerid="Campus $ext" <$ext>

[auth-$ext]
type=auth
auth_type=userpass
username=$ext
password=$(cat "/root/campus/$ext")

[$ext](location)
EOF
done > /root/campus/phones
install -o root -g asterisk -m 640 /root/campus/phones "$etc/campus-phones.conf"
for f in pjsip.conf rtp.conf queues.conf extensions.conf cdr_custom.conf; do
 install -o root -g asterisk -m 640 "$f" "$etc/$f"
done
# Disable unrelated stock listeners in this dedicated lab.
for f in iax.conf manager.conf http.conf; do
 printf '[general]\nenabled=no\n' > "$etc/$f"
 chown root:asterisk "$etc/$f"
 chmod 640 "$etc/$f"
done
for module in chan_iax2 chan_sip chan_mgcp chan_skinny res_pjsip_config_wizard; do
 grep -q "^noload => $module.so" "$etc/modules.conf" || sed -i "/^\\[modules\\]/a noload => $module.so" "$etc/modules.conf"
done
install -d -o asterisk -g asterisk -m 750 /run/asterisk /var/log/asterisk/cdr-custom
echo 'CampusConnect configuration installed.'
