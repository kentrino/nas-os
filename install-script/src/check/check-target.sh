#!/usr/bin/env bash
# Appended to the Phase 3 preflight and executed on mars-rescue.
set -euo pipefail
[[ $(uname -m) == x86_64 && -d /sys/firmware/efi/efivars ]] || {
  echo "Boot the x86_64 rescue USB in UEFI mode" >&2
  exit 1
}
lsblk -o NAME,TYPE,TRAN,SIZE,MODEL,MOUNTPOINTS
media=$(findmnt -nro SOURCE /iso)
media_disk=$(lsblk -srnpo NAME,TYPE "$media" | awk '$2=="disk" {print $1}')
[[ -n $media_disk && $media_disk != "${resolved:?missing preflight}" ]]
[[ $(lsblk -dnro TRAN "$media_disk") == usb ]]
disks=$(lsblk -dnpo NAME,TYPE)
while read -r device kind; do
  if [[ $kind == disk && $device != "${resolved:?missing preflight}" && $device != "$media_disk" ]]; then
    echo "Unexpected disk $device. Power off and disconnect other disks." >&2
    exit 1
  fi
done <<< "$disks"
echo "Rescue USB and NVMe checks passed. No installation performed."
