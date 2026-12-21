#!/usr/bin/env bash
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $(hostname) == DXP4800PLUS-710D && $EUID == 0 ]]
mountpoint -q /volume2
[[ $(findmnt -no FSTYPE /volume2) == ext4 ]]
[[ $(df -Pk /volume2 | awk 'END {print $4}') -gt 10485760 ]]
dir=/volume2/mars-backup-$1
mkdir -m 700 "$dir"
cd "$dir"
trap 'rm -r -- "$dir/work"' EXIT
mkdir work
cd work
failed=0
for item in system storage shares docker postgres; do
  echo "Collecting $item"
  if bash -euo pipefail -c "dump_$item"; then
    echo "$item OK" >> status.txt
  else
    echo "$item FAILED" >> status.txt
    failed=1
  fi
done
cat status.txt
cd ..
tar -C work -cf - . | zstd -q -T2 -o settings.tar.zst
sha256sum settings.tar.zst > SHA256SUMS
echo "$failed" > failed
chown "$SUDO_UID" settings.tar.zst SHA256SUMS failed
rm -r -- "$dir/work"
trap - EXIT
chown "$SUDO_UID" .
