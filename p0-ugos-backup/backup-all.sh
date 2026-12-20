#!/usr/bin/env bash
set -euo pipefail
umask 077
scripts="$(cd "$(dirname "$0")/backups-scripts" && pwd -P)"
repo="$(cd "$scripts/../.." && pwd -P)"
base="${BACKUP_ROOT:-$repo/backup}"
case ${1:-live} in
  live) ;;
  offline) exec bash "$scripts/../../p1-rescue-usb/dump-ugreen-os-partition.sh" "${2:?Specify rescue IP}" ;;
  *) echo 'Usage: backup-all.sh [live | offline RESCUE_IP]' >&2; exit 2 ;;
esac
stamp="$(date -u +%Y%m%dT%H%M%SZ)-$(openssl rand -hex 4)"
remote="/volume2/mars-backup-$stamp"
mkdir -p "$base"
mkdir "$base/$stamp"
cd "$base/$stamp"
# Send only the Mac's scripts to sudo. No executable is loaded from the NAS home.
payload=$(
  for item in system storage shares docker postgres; do
    echo "dump_$item() {"
    cat "$scripts/dump-$item.sh"
    echo "}"
    echo "export -f dump_$item"
  done
  cat "$scripts/collect-live.sh"
)
encoded=$(printf '%s' "$payload" | base64 | tr -d '\n')
echo "NAS: $remote"
ssh -tt mars "sudo /bin/bash -c \"\$(printf %s $encoded | base64 -d)\" -- $stamp"
for file in settings.tar.zst SHA256SUMS failed; do
  ssh -T mars "cat '$remote/$file'" > "$file"
done
expected=$(awk 'NR==1 {print $1}' SHA256SUMS)
actual=$(shasum -a 256 settings.tar.zst)
[[ ${actual%% *} == "$expected" ]] || { echo "Checksum mismatch" >&2; exit 1; }
zstd -dc settings.tar.zst | tar -xOf - ./status.txt
echo "Mac: $PWD"
[[ $(cat failed) == 0 ]]
