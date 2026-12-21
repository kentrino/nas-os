#!/usr/bin/env bash
# Read-only checks. No installer, partitioning or file upload.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
flake=$(cd "$here/../nixos" && pwd -P)
size=128035676160
device=$(cat "$flake/hosts/mars/os-device.local")
[[ $device =~ ^/dev/disk/by-id/nvme-eui[.][0-9a-f]{16}$ ]] || exit 1
identity=$(printf %s "$device" | shasum -a 256)
[[ ${identity%% *} == 0a7a1ea84988f5951472a8d910852fa4a042036b3c13904291045a58f24b3499 ]] || { echo "Unexpected NVMe identity" >&2; exit 1; }
fail() { echo "$*" >&2; exit 1; }

check_config() {
  local attr sops_bin
  [[ $(nix eval --no-update-lock-file --json "path:$flake#nixosConfigurations.mars.config.mars.storage.enable") == false ]] ||
    fail "Phase 4 requires mars.storage.enable = false"
  for attr in nixosConfigurations.mars.config.system.build.{toplevel,diskoScript} installer; do
    nix eval --no-update-lock-file --raw "path:$flake#$attr.drvPath"
    echo
  done
  sops_bin=${SOPS_BIN:-sops}
  if [[ $sops_bin == sops ]] && ! command -v sops >/dev/null && command -v mise >/dev/null && [[ $(uname -sm) == "Darwin arm64" ]]; then
    sops_bin="$(mise where github:getsops/sops@3.12.2)/sops-v3.12.2.darwin.arm64"
  fi
  [[ -s "$here/../secrets/sops.key" ]] || fail "Missing production age identity"
  unset SOPS_AGE_KEY SOPS_AGE_KEY_CMD
  SOPS_AGE_KEY_FILE="$here/../secrets/sops.key" "$sops_bin" decrypt --output-type binary \
    "$flake/hosts/mars/admin.sops.json" | cmp - "$HOME/.ssh/mars.pub"
  local expected actual
  expected=$(ssh-keygen -lf "$HOME/.ssh/mars.pub" | awk '{print $2}')
  actual=$(ssh-keygen -y -f "$HOME/.ssh/mars" | ssh-keygen -lf - | awk '{print $2}')
  [[ -n $expected && $expected == "$actual" ]] || fail "SSH key mismatch"
  echo "Configuration and administrator key verified."
}

check_backup() (
  local live tmp
  live=$(cd "${2:?Specify the Phase 0 backup directory}" && pwd -P)
  tmp=$(mktemp -d)
  trap 'rm -r "$tmp"' EXIT
  (
    cd "$live"
    shasum -a 256 settings.tar.zst | cmp - SHA256SUMS
    zstd -dc settings.tar.zst | tar -xOf - ./status.txt > "$tmp/status"
    printf '%s OK\n' system storage shares docker postgres | cmp - "$tmp/status"
    zstd -dc settings.tar.zst | tar -xOf - ./raid.txt > "$tmp/live-raid"
  )
  cd "${1:?Specify the Phase 3 backup directory}"
  for file in disks.json raid.txt disk.img.zst source.sha256; do
    [[ -s $file ]] || fail "Missing or empty $file"
  done
  shasum -a 256 disks.json raid.txt disk.img.zst source.sha256 | cmp - SHA256SUMS
  jq -e --arg id "$device" --argjson size "$size" '
    .osPath as $path | .osDevice == $id and
    any(.blockdevices[]; .path == $path and .size == $size and .type == "disk")
  ' disks.json >/dev/null || fail "Phase 3 NVMe identity mismatch"
  python3 "$here/verify-raid.py" "$tmp/live-raid" raid.txt
  python3 "$here/../p3-disk-backup/verify.py" disk.img.zst "$size" source.sha256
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
  backup) check_backup "${2:-}" "${3:-}" ;;
  rescue) check_rescue "${2:-}" ;;
  *) fail "Usage: check.sh [config | backup PHASE3_DIR PHASE0_DIR | rescue IP]" ;;
esac
