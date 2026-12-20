#!/usr/bin/env bash
set -euo pipefail
umask 077
lsblk -O -J > disks.json
findmnt --json > mounts.json
df -hT > usage.txt
cat /proc/mdstat > mdstat.txt
mdadm --detail --scan > arrays.txt
for dev in /dev/md[0-9]*; do mdadm --detail "$dev" > "${dev##*/}.txt"; done
while read -r dev type; do
  if [[ $type == linux_raid_member ]]; then
    mdadm --examine "$dev" > "${dev##*/}-superblock.txt"
  fi
done < <(lsblk -pnro NAME,FSTYPE)
pvs -a -o +devices > pvs.txt
vgs > vgs.txt
lvs -a -o +devices > lvs.txt
vgcfgbackup -f "$PWD/vg-%s.conf"
sfdisk --dump /dev/nvme0n1 > partitions.txt
