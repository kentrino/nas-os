#!/usr/bin/env bash
set -euo pipefail
umask 077
ip=${1:?Usage: backup-all.sh IP [incomplete-directory]}
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ && $# -le 2 ]] || exit 2
here=$(cd "$(dirname "$0")" && pwd -P)
device=$(cat "$here/../nixos/hosts/mars/os-device.local")
[[ $device =~ ^/dev/disk/by-id/nvme-eui[.][0-9a-f]{16}$ ]] || exit 1
size=128035676160
chunk=1073741824
partial=disk.img.zst.partial

collect() {
  local task=$1
  shift
  cat "$here/scripts/"{preflight,"$task"}.sh |
    ssh -T -i "$HOME/.ssh/mars" -o IdentitiesOnly=yes -o HostKeyAlias=mars-rescue \
      -o StrictHostKeyChecking=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 \
      "root@$ip" bash -seu -- "$size" "$device" "$@"
}

if [[ $# == 2 ]]; then
  cd "$2"
  [[ -f checkpoint && -f $partial && ! -e disk.img.zst ]] || exit 1
else
  base="${BACKUP_ROOT:-$here/../backup}"
  mkdir -p "$base"
  dest="$base/nvme-$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir "$dest"
  cd "$dest"
  : > "$partial"
  echo "$device 0 0" > checkpoint
fi
echo "Mac: $(pwd -P)"
mkdir .capturing || { echo 'Another capture may be running.' >&2; exit 1; }
trap 'rmdir .capturing' EXIT
read -r id offset compressed < checkpoint
[[ $id == "$device" && $offset =~ ^[0-9]+$ && $compressed =~ ^[0-9]+$ ]]
(( offset <= size && (offset == size || offset % chunk == 0) ))
(( $(wc -c < "$partial") >= compressed ))
# Remove bytes from the interrupted frame, preserving all completed frames.
python3 -c 'import os,sys; os.truncate(sys.argv[1], int(sys.argv[2]))' "$partial" "$compressed"
if (( $(df -Pk . | awk 'END {print $4}') < (size-offset)/1024 + 5242880 )); then
  echo 'Need remaining raw bytes plus 5 GiB free.' >&2
  exit 1
fi
collect dump-disks > disks.json
collect dump-raid > raid.txt
while (( offset < size )); do
  length=$((size-offset))
  if (( length > chunk )); then length=$chunk; fi
  echo "Reading offset $offset of $size"
  collect dump-os "$offset" "$length" > frame.tmp
  bytes=$(zstd -dc frame.tmp | wc -c)
  (( bytes == length )) || { echo 'Incomplete frame' >&2; exit 1; }
  cat frame.tmp >> "$partial"
  offset=$((offset+length))
  echo "$device $offset $(wc -c < "$partial")" > checkpoint.tmp
  mv checkpoint.tmp checkpoint
  rm frame.tmp
done
echo 'Reading the source NVMe again for Level 2 verification...'
collect hash-os > source.sha256
python3 "$here/verify.py" "$partial" "$size" source.sha256
mv "$partial" disk.img.zst
shasum -a 256 disks.json raid.txt disk.img.zst source.sha256 > SHA256SUMS
shasum -a 256 -c SHA256SUMS
rm checkpoint
