#!/usr/bin/env bash
# No SSH or real block devices.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
echo /dev/disk/by-id/nvme-eui.0123456789abcdef > "$tmp/os-device.local"
sed 's/^size=.*/size=7/;s/0a7a1ea84988f5951472a8d910852fa4a042036b3c13904291045a58f24b3499/3f976a4a093ebfb12ac695da561f77de53812358ee6a8a88c79c62119c8ace62/' check.sh > "$tmp/check.sh"
sed "s|/sys/firmware/efi/efivars|$tmp|" check-target.sh > "$tmp/target.sh"
(
  cd "$tmp"
  echo '{"osDevice":"/dev/disk/by-id/nvme-eui.0123456789abcdef","osPath":"/dev/nvme7n1","blockdevices":[{"type":"disk","path":"/dev/nvme7n1","size":7}]}' > disks.json
  echo 'RAID members found: 4' > raid.txt
  printf fixture | zstd -q -o disk.img.zst
  shasum -a 256 disks.json raid.txt disk.img.zst > SHA256SUMS
  bash check.sh backup .
  echo bad >> disk.img.zst
  if bash check.sh backup .; then exit 1; fi
)
uname() { echo x86_64; }
findmnt() { echo /dev/sda1; }
lsblk() {
  case $1 in
    -o) echo 'mock inventory' ;;
    -srnpo) printf '/dev/sda1 part\n/dev/sda disk\n' ;;
    -dnro) echo usb ;;
    -dnpo) printf '/dev/nvme7n1 disk\n/dev/sda disk\n%s\n' "${OTHER:-}" ;;
    *) exit 1 ;;
  esac
}
export resolved=/dev/nvme7n1
export -f uname findmnt lsblk
bash "$tmp/target.sh"
if OTHER='/dev/sdb disk' bash "$tmp/target.sh"; then exit 1; fi
echo 'Fixture tests passed.'
