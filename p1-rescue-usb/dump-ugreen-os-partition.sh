#!/usr/bin/env bash
# Run on the Mac. Stream the whole disk including GPT, EFI and overlay.
set -euo pipefail
umask 077
ip=${1:?Specify rescue IP}
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
repo="$(cd "$(dirname "$0")/.." && pwd -P)"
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
ssh -T -i "$HOME/.ssh/mars" -o IdentitiesOnly=yes -o HostKeyAlias=mars-rescue \
  "root@$ip" bash -seu -- "$size" > disk.img.zst.partial <<'REMOTE'
set -o pipefail
[[ $(hostname) == mars-rescue ]]
dev=/dev/nvme0n1
[[ $(blockdev --getsize64 "$dev") == "$1" ]]
serial=$(lsblk -bdno SERIAL "$dev" | sha256sum)
[[ ${serial%% *} == df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a ]]
mounts=$(lsblk -nrpo MOUNTPOINTS "$dev")
[[ -z ${mounts//[[:space:]]/} ]]
swap=$(swapon --noheadings --show=NAME)
[[ $swap != *nvme0n1* ]]
for node in /sys/class/block/nvme0n1*; do
  [[ -z $(ls -A "$node/holders") ]]
done
dd if="$dev" bs=4M iflag=fullblock status=progress | zstd -T2 -3 -c
REMOTE
bytes=$(zstd -dc disk.img.zst.partial | wc -c)
(( bytes == size ))
mv disk.img.zst.partial disk.img.zst
shasum -a 256 disk.img.zst > SHA256SUMS
echo "Verified $size bytes before compression."
