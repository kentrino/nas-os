#!/usr/bin/env bash
set -euo pipefail
trap 'echo "Rescue check or capture failed at line $LINENO" >&2' ERR
[[ $(hostname) == mars-rescue ]]
dev=${2:?Missing NVMe by-id path}
[[ $dev =~ ^/dev/disk/by-id/nvme-eui[.][0-9a-f]{16}$ ]]
resolved=$(readlink -e "$dev")
[[ $resolved =~ ^/dev/nvme[0-9]+n[0-9]+$ ]]
name=${resolved##*/}
[[ $(blockdev --getsize64 "$dev") == "$1" ]]
serial=$(lsblk -bdno SERIAL "$dev" | sha256sum)
[[ ${serial%% *} == df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a ]]
mounts=$(lsblk -nrpo MOUNTPOINTS "$dev")
[[ -z ${mounts//[[:space:]]/} ]]
swap=$(swapon --noheadings --show=NAME)
while read -r active; do
  [[ $active != "$resolved" && $active != "${resolved}p"* ]]
done <<< "$swap"
shopt -s nullglob
for node in "/sys/class/block/$name" "/sys/class/block/${name}p"*; do
  holders=$(ls -A "$node/holders")
  [[ -z $holders ]]
done
if compgen -G '/sys/block/md*' >/dev/null; then
  echo "Unexpected md device. Inspect the rescue environment first." >&2
  exit 1
fi
