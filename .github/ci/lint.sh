#!/usr/bin/env bash
set -euo pipefail

# Keep legacy formatting visible without rewriting the deployed modules.
# Newly added files and the CI policy must pass all three checks.
git ls-files -z -- '*.nix' | xargs -0 nixfmt --check || echo "::warning::Nix formatting differs"
statix check nixos || echo "::warning::Review statix findings in nixos"
statix check migrate/rescue-usb || echo "::warning::Review statix findings in rescue-usb"
deadnix -f nixos migrate/rescue-usb || echo "::warning::Review unused Nix declarations"

check_file() {
  nixfmt --check "$1"
  statix check "$1"
  deadnix -f "$1"
}

check_file .github/ci/security.nix
if [[ -n "${BASE:-}" ]] && git cat-file -e "$BASE^{commit}" 2>/dev/null; then
  while IFS= read -r -d '' file; do
    check_file "$file"
  done < <(git diff --diff-filter=A --name-only -z "$BASE" HEAD -- '*.nix')
fi
