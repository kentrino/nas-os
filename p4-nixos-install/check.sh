#!/usr/bin/env bash
# Read-only checks. No installer, partitioning or file upload.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
size=128035676160
device=$(cat "$here/os-device.local")
[[ $device =~ ^/dev/disk/by-id/nvme-eui[.][0-9a-f]{16}$ ]] || exit 1
identity=$(printf %s "$device" | shasum -a 256)
[[ ${identity%% *} == 0a7a1ea84988f5951472a8d910852fa4a042036b3c13904291045a58f24b3499 ]] || { echo "Unexpected NVMe identity" >&2; exit 1; }
fail() { echo "$*" >&2; exit 1; }

check_config() {
  local attr sops_bin
  for attr in nixosConfigurations.mars.config.system.build.{toplevel,diskoScript} installer; do
    nix eval --no-update-lock-file --raw "path:$here#$attr.drvPath"
    echo
  done
  sops_bin=${SOPS_BIN:-sops}
  if [[ $sops_bin == sops ]] && ! command -v sops >/dev/null && command -v mise >/dev/null && [[ $(uname -sm) == "Darwin arm64" ]]; then
    sops_bin="$(mise where github:getsops/sops@3.12.2)/sops-v3.12.2.darwin.arm64"
  fi
  SOPS_AGE_KEY_FILE="$here/../secrets/sops.key" "$sops_bin" decrypt --output-type binary \
    "$here/admin.sops.json" | cmp - "$HOME/.ssh/mars.pub"
  local expected actual
  expected=$(ssh-keygen -lf "$HOME/.ssh/mars.pub" | awk '{print $2}')
  actual=$(ssh-keygen -y -f "$HOME/.ssh/mars" | ssh-keygen -lf - | awk '{print $2}')
  [[ -n $expected && $expected == "$actual" ]] || fail "SSH key mismatch"
  echo "Configuration and administrator key verified."
}

check_backup() (
  cd "${1:?Specify the Phase 3 backup directory}"
  for file in disks.json raid.txt disk.img.zst; do
    [[ -s $file ]] || fail "Missing or empty $file"
  done
  shasum -a 256 disks.json raid.txt disk.img.zst | cmp - SHA256SUMS
  jq -e --arg id "$device" --argjson size "$size" '
    .osPath as $path | .osDevice == $id and
    any(.blockdevices[]; .path == $path and .size == $size and .type == "disk")
  ' disks.json >/dev/null || fail "Phase 3 NVMe identity mismatch"
  grep -Fxq 'RAID members found: 4' raid.txt || fail "Review missing HDD metadata"
  bytes=$(zstd -dc disk.img.zst | wc -c)
  (( bytes == size )) || fail "Incorrect disk image length"
  echo "Phase 3 image and metadata verified. Check restoration separately."
)

check_rescue() {
  local ip=${1:?Specify rescue IPv4 address}
  [[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Invalid IPv4 address"
  cat "$here/../p3-disk-backup/scripts/preflight.sh" "$here/check-target.sh" |
    ssh -T -i "$HOME/.ssh/mars" -o IdentitiesOnly=yes -o HostKeyAlias=mars-rescue \
      -o StrictHostKeyChecking=yes "root@$ip" bash -seu -- "$size" "$device"
}

case ${1:-config} in
  config) check_config ;;
  backup) check_backup "${2:-}" ;;
  rescue) check_rescue "${2:-}" ;;
  *) fail "Usage: check.sh [config | backup DIRECTORY | rescue IP]" ;;
esac
