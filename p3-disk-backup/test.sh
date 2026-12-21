#!/usr/bin/env bash
# Only fixtures. The fake SSH endpoint runs the same preflight as the USB.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
export BACKUP_ROOT="$tmp/out" PATH="$tmp:$PATH" LOG="$tmp/log"
mkdir -p "$tmp/p3" "$tmp/nixos/hosts/mars"
echo /dev/disk/by-id/nvme-eui.0123456789abcdef > "$tmp/nixos/hosts/mars/os-device.local"
cp -R scripts verify.py "$tmp/p3/"
sed 's/^size=.*/size=7/;s/^chunk=.*/chunk=4/' backup-all.sh > "$tmp/p3/backup-all.sh"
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
    -bpnro) printf '/dev/sda1 part vfat 10\n/dev/sdb2 part linux_raid_member 100\n' ;;
    -ndro) echo sdb ;;
    --json) echo '{}' ;;
    *) exit 1 ;;
  esac
}
sha256sum() {
  if [[ $(cat) == serial ]]; then
    echo df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a
  else
    printf '%s' "${SOURCE:-fixture}" | shasum -a 256
  fi
}
swapon() { echo "${SWAP:-}"; }
ls() { :; }
compgen() { return 1; }
mdadm() { [[ "$*" == '--examine /dev/sdb2' ]] && echo member; }
dd() {
  [[ $1 == if=/dev/disk/by-id/nvme-eui.0123456789abcdef ]] || exit 1
  echo "$4" >> "$LOG"
  if [[ $4 == skip=0 ]]; then printf fixt
  elif [[ ${DROP:-} ]]; then exit 255
  else printf ure
  fi
}
while [[ $1 != -- ]]; do shift; done
shift
sed 's#sha256sum < .* | cut#echo disk | sha256sum | cut#' | (
  # Run the received script with mock functions in this shell.
  source /dev/stdin
)
MOCK
chmod +x "$tmp/ssh"
cd "$tmp/p3"
if DROP=1 bash backup-all.sh 127.0.0.1; then exit 1; fi
dir=$(echo "$BACKUP_ROOT"/nvme-*)
test -s "$dir/checkpoint"
echo garbage >> "$dir/disk.img.zst.partial"
bash backup-all.sh 127.0.0.1 "$dir"
[[ $(grep -c skip=0 "$LOG") == 1 ]]
(cd "$dir" && shasum -a 256 -c SHA256SUMS && grep -qx member raid.txt)
for fault in MOUNT=/overlay SWAP=/dev/nvme7n1p5 SOURCE=changed; do
  export BACKUP_ROOT="$tmp/${fault%%=*}"
  if env "$fault" bash backup-all.sh 127.0.0.1; then exit 1; fi
  [[ -z $(find "$BACKUP_ROOT" -name disk.img.zst) ]]
done
