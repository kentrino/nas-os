#!/usr/bin/env bash
# Shared between the running NAS and rescue USB. Keep the raw superblocks.
export LC_ALL=C
devices=$(lsblk -bpnro NAME,TYPE,FSTYPE,SIZE)
count=0
while read -r path kind fs bytes; do
  if [[ $kind == part && $fs == linux_raid_member ]]; then
    parent=$(lsblk -ndro PKNAME "$path")
    printf '\n--- %s ---\nPartition Bytes : %s\nParent Disk : %s\n' "$path" "$bytes" "$parent"
    mdadm --examine "$path"
    count=$((count + 1))
  fi
done <<< "$devices"
echo "RAID members found: $count" >&2
echo "RAID members found: $count"
if (( count != 4 )); then
  echo "Incomplete RAID inventory. Phase 4 will refuse installation." >&2
fi
