#!/usr/bin/env bash
# Run on the Mac. Stream the whole disk including GPT, EFI and overlay.
set -euo pipefail
umask 077
ip=${1:?Specify rescue IP}
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
repo="$(cd "$(dirname "$0")/.." && pwd -P)"
device=$(cat "$repo/p4-nixos-install/os-device.local")
[[ $device =~ ^/dev/disk/by-id/nvme-eui[.][0-9a-f]{16}$ ]] || exit 1
base="${BACKUP_ROOT:-$repo/backup}"
mkdir -p "$base"
cd "$base"
size=128035676160
if (( $(df -Pk . | awk 'END {print $4}') < size/1024 + 5242880 )); then
  echo 'Insufficient free space for the worst-case image plus 5 GiB' >&2
  exit 1
fi
dest="nvme-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir "$dest"
cd "$dest"
echo "Mac: $PWD"
collect() {
  cat "$repo/p3-disk-backup/scripts/"{preflight,"$1"}.sh |
    ssh -T -i "$HOME/.ssh/mars" -o IdentitiesOnly=yes -o HostKeyAlias=mars-rescue \
      -o StrictHostKeyChecking=yes "root@$ip" bash -seu -- "$size" "$device"
}
collect dump-disks > disks.json
collect dump-raid > raid.txt
collect dump-os > disk.img.zst.partial
bytes=$(zstd -dc disk.img.zst.partial | wc -c)
(( bytes == size )) || { echo "Unexpected image size: $bytes" >&2; exit 1; }
mv disk.img.zst.partial disk.img.zst
shasum -a 256 disks.json raid.txt disk.img.zst > SHA256SUMS
echo "Verified decompressed size: $size bytes."
