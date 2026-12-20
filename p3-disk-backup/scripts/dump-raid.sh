#!/usr/bin/env bash
# Discover members by signature, independent of USB/SATA enumeration.
devices=$(lsblk -pnro NAME,TYPE,FSTYPE)
count=0
while read -r path kind fs; do
  if [[ $kind == part && $fs == linux_raid_member ]]; then
    printf '\n--- %s ---\n' "$path"
    mdadm --examine "$path"
    count=$((count + 1))
  fi
done <<< "$devices"
echo "RAID members found: $count" >&2
echo "RAID members found: $count"
if (( count != 4 )); then
  echo "Expected four members with both HDD pairs attached. Check raid.txt separately." >&2
fi
