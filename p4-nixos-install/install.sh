#!/usr/bin/env bash
# Only --erase-nvme plus the typed confirmation permits installation.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd -P)
flake=$(cd "$here/../nixos" && pwd -P)
if [[ $# -lt 3 || $# -gt 4 || (${4:-} != "" && ${4:-} != --erase-nvme) ]]; then
  echo 'Usage: install.sh RESCUE_IP PHASE0_DIR PHASE3_DIR [--erase-nvme]' >&2
  exit 2
fi
ip=$1
keys="$here/../secrets"
recovery="$keys/mars-recovery"
"$here/check.sh" config
"$here/check.sh" backup "$3" "$2"

# Keep both private SSH keys outside the target and outside the flake.
if [[ ! -s "$recovery" || ! -s "$recovery.pub" ]]; then
  echo "Create an independent passphrase-protected SSH key with ssh-keygen -t ed25519 -f $recovery" >&2
  exit 1
fi
pub=$(ssh-keygen -y -f "$recovery" | awk '{print $1, $2}')
[[ $pub == "ssh-ed25519 "* && $pub == "$(awk '{print $1, $2}' "$recovery.pub")" ]]
[[ $pub != "$(awk '{print $1, $2}' "$HOME/.ssh/mars.pub")" ]]
installer=$(nix build --no-link --print-out-paths --no-update-lock-file "path:$flake#installer")
"$here/check.sh" rescue "$ip"
if [[ ${4:-} != --erase-nvme ]]; then
  echo 'Checks passed. Dry run only.'
  exit 0
fi

printf 'Erase the UGOS NVMe on %s? Type ERASE MARS NVME to proceed: ' "$ip" >/dev/tty
read -r reply </dev/tty
[[ $reply == 'ERASE MARS NVME' ]] || exit 1
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
mkdir -p "$tmp/var/lib/"{mars-recovery,sops-nix}
printf '%s\n' "$pub" > "$tmp/var/lib/mars-recovery/authorized_keys"
install -m 600 "$keys/sops.key" "$tmp/var/lib/sops-nix/key.txt"
# Revalidate the target after any delay at the prompt. No kexec or auto reboot.
"$here/check.sh" rescue "$ip"
COPYFILE_DISABLE=1 "$installer/bin/nixos-anywhere" \
  --flake "path:$flake#mars" --build-on remote --phases disko,install \
  --target-host "root@$ip" -i "$HOME/.ssh/mars" --extra-files "$tmp"
echo 'Installation finished. Verify the target before manually rebooting.'
