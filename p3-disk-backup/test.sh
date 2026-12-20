#!/usr/bin/env bash
# Exercise the Mac launcher and remote checks without network or disk devices.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
export BACKUP_ROOT="$tmp/out"
export PATH="$tmp:$PATH"
mkdir "$tmp/p3-disk-backup" "$tmp/p4-nixos-install"
echo /dev/disk/by-id/nvme-eui.0123456789abcdef > "$tmp/p4-nixos-install/os-device.local"
cp -R scripts "$tmp/p3-disk-backup/"
sed 's/^size=.*/size=7/' backup-all.sh > "$tmp/p3-disk-backup/backup-all.sh"
cat > "$tmp/ssh" <<'MOCK'
#!/usr/bin/env bash
set -eu
readlink() { echo /dev/nvme7n1; }
hostname() { echo mars-rescue; }
blockdev() { echo 7; }
lsblk() {
  case $1 in
    -bdno) echo serial ;;
    -nrpo) echo "${MOUNT:-}" ;;
    -pnro) printf '/dev/sda1 part vfat\n/dev/sdb2 part linux_raid_member\n' ;;
    --json) echo '{}' ;;
    *) exit 1 ;;
  esac
}
sha256sum() { cat >/dev/null; echo df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a; }
swapon() { echo "${SWAP:-}"; }
ls() { :; }
compgen() { return 1; }
mdadm() { [[ "$*" == '--examine /dev/sdb2' ]] && echo member; }
dd() { [[ $1 == if=/dev/disk/by-id/nvme-eui.0123456789abcdef ]] || exit 1; printf '%s' "${IMAGE:-fixture}"; }
set -- 7 "${!#}"
source /dev/stdin
MOCK
chmod +x "$tmp/ssh"
cd "$tmp/p3-disk-backup"
bash backup-all.sh 127.0.0.1
(cd "$BACKUP_ROOT"/nvme-* && shasum -a 256 -c SHA256SUMS && grep -qx member raid.txt)
export BACKUP_ROOT="$tmp/mounted"
if MOUNT=/overlay bash backup-all.sh 127.0.0.1; then exit 1; fi
[[ -z $(find "$BACKUP_ROOT" -name 'disk.img*') ]]
export BACKUP_ROOT="$tmp/swap"
if SWAP=/dev/nvme7n1p5 bash backup-all.sh 127.0.0.1; then exit 1; fi
export BACKUP_ROOT="$tmp/short"
if IMAGE=short bash backup-all.sh 127.0.0.1; then exit 1; fi
[[ -z $(find "$BACKUP_ROOT" -name disk.img.zst) ]]
