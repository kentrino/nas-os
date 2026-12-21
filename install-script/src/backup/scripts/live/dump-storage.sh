#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $(blockdev --getsize64 "$OS_DEVICE") == 128035676160 ]]
serial=$(lsblk -bdno SERIAL "$OS_DEVICE" | sha256sum)
[[ ${serial%% *} == df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a ]]
sfdisk --dump "$OS_DEVICE" > partitions.txt
dump_raid > raid.txt
lsblk -O -J > disks.json
findmnt --json > mounts.json
df -hT > usage.txt
cat /proc/mdstat > mdstat.txt
mdadm --detail --scan > arrays.txt
for dev in /dev/md[0-9]*; do mdadm --detail "$dev" > "${dev##*/}.txt"; done
pvs -a -o +devices > pvs.txt
vgs > vgs.txt
lvs -a -o +devices > lvs.txt
vgcfgbackup -f "$PWD/vg-%s.conf"
