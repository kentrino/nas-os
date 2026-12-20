#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
mkdir "$work/src"
cp flake.{nix,lock} rescue.nix "$work/src/"
if [[ -n ${RESCUE_AGE_KEY:-} ]]; then
  printf '%s\n' "$RESCUE_AGE_KEY" > "$work/rescue.key"
  unset RESCUE_AGE_KEY
else
  cp ../secrets/rescue.key "$work/rescue.key"
fi
SOPS_AGE_KEY_FILE="$work/rescue.key" sops decrypt --output-type binary rescue.sops.json > "$work/src/rescue.pub"
ssh-keygen -lf "$work/src/rescue.pub" >/dev/null
age-keygen -y "$work/rescue.key" > "$work/recipient"
nix build --out-link "$work/result" --no-update-lock-file \
  "path:$work/src#nixosConfigurations.rescue.config.system.build.isoImage"
age -R "$work/recipient" -o "$work/mars-rescue.iso.age" "$work"/result/iso/*.iso
mv "$work/mars-rescue.iso.age" .
shasum -a 256 mars-rescue.iso.age > SHA256SUMS
