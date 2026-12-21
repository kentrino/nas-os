#!/usr/bin/env bash
# No SSH or real block devices.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
echo /dev/disk/by-id/nvme-eui.0123456789abcdef > "$tmp/os-device.local"
sed 's/^size=.*/size=7/;s/0a7a1ea84988f5951472a8d910852fa4a042036b3c13904291045a58f24b3499/3f976a4a093ebfb12ac695da561f77de53812358ee6a8a88c79c62119c8ace62/' check.sh > "$tmp/check.sh"
sed "s|/sys/firmware/efi/efivars|$tmp|" check-target.sh > "$tmp/target.sh"
mkdir "$tmp/p3-disk-backup" "$tmp/p4" "$tmp/live" "$tmp/offline"
cp ../p3-disk-backup/verify.py "$tmp/p3-disk-backup/"
cp verify-raid.py "$tmp/p4/"
mkdir -p "$tmp/nixos/hosts/mars"
mv "$tmp/os-device.local" "$tmp/nixos/hosts/mars/"
mv "$tmp/check.sh" "$tmp/p4/"
(
  cd "$tmp/live"
  printf '%s OK\n' system storage shares docker postgres > status.txt
  for n in 0 1 2 3; do
    cat >> raid.txt <<REPORT
--- /dev/sd${n}2 ---
Partition Bytes : $((100 + n/2))
Parent Disk : sd$n
    Raid Level : raid1
    Raid Devices : 2
    Array UUID : 11111111:22222222:33333333:4444444$((n/2))
    Device UUID : aaaaaaaa:bbbbbbbb:cccccccc:ddddddd$n
    Device Role : Active device $((n%2))
REPORT
  done
  tar -cf - ./status.txt ./raid.txt | zstd -q -o settings.tar.zst
  shasum -a 256 settings.tar.zst > SHA256SUMS
)
(
  cd "$tmp/offline"
  echo '{"osDevice":"/dev/disk/by-id/nvme-eui.0123456789abcdef","osPath":"/dev/nvme7n1","blockdevices":[{"type":"disk","path":"/dev/nvme7n1","size":7}]}' > disks.json
  printf fixture | zstd -q -o disk.img.zst
  printf fixture | shasum -a 256 | cut -d' ' -f1 > source.sha256
  verify() {
    shasum -a 256 disks.json raid.txt disk.img.zst source.sha256 > SHA256SUMS
    bash ../p4/check.sh backup . ../live
  }
  sed 's/sd/vd/g' ../live/raid.txt > raid.txt
  verify
  for change in 's/44444440/44444442/' 's/ddddddd0/ddddddd9/' 's/100/200/' 's/device 0/device 1/'; do
    sed "$change" ../live/raid.txt > raid.txt
    if verify; then exit 1; fi
  done
  echo 'RAID members found: 4' > raid.txt
  if verify; then exit 1; fi
  cp ../live/raid.txt .
  printf changed | shasum -a 256 | cut -d' ' -f1 > source.sha256
  if verify; then exit 1; fi
  echo bad >> disk.img.zst
  if bash ../p4/check.sh backup . ../live; then exit 1; fi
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

# A simulated installer must never run on a failed gate or in default mode.
mkdir -p "$tmp"/{bin,secrets,home/.ssh}
cp install.sh "$tmp/p4/"
cat > "$tmp/p4/check.sh" <<'MOCK'
#!/usr/bin/env bash
echo "$1" >> "$LOG"
[[ $1 != "${FAIL_AT:-}" ]]
MOCK
cat > "$tmp/bin/nix" <<'MOCK'
#!/usr/bin/env bash
echo "$WORK"
MOCK
cat > "$tmp/bin/nixos-anywhere" <<'MOCK'
#!/usr/bin/env bash
touch "$WORK/invoked"
MOCK
chmod +x "$tmp/p4/check.sh" "$tmp/bin/"*
export HOME="$tmp/home" PATH="$tmp/bin:$PATH" LOG="$tmp/checks" WORK="$tmp"
ssh-keygen -q -t ed25519 -N '' -f "$HOME/.ssh/mars"
ssh-keygen -q -t ed25519 -N '' -f "$tmp/secrets/mars-recovery"
for gate in config backup rescue; do
  if FAIL_AT="$gate" bash "$tmp/p4/install.sh" 127.0.0.1 live offline --erase-nvme; then exit 1; fi
  [[ $(tail -1 "$LOG") == "$gate" && ! -e "$tmp/invoked" ]]
done
: > "$LOG"
bash "$tmp/p4/install.sh" 127.0.0.1 live offline
printf 'config\nbackup\nrescue\n' | cmp - "$LOG"
[[ ! -e "$tmp/invoked" ]]
echo 'Installation gates passed.'
