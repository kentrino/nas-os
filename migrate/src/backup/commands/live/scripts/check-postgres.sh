#!/usr/bin/env bash
# Only accept the known UGOS layout. P3 must capture the whole OS disk offline.
set -euo pipefail
trap 'echo "Cannot verify PostgreSQL storage on the OS NVMe (line $LINENO)" >&2' ERR
data=/usr/ugreen/etc/psql
actual=$(cd / && runuser -u postgres -- /usr/lib/postgresql/15/bin/postgres -D "$data" -C data_directory)
[[ $actual == "$data" && $(readlink -e "$data") == "$data" ]]
[[ $(findmnt -nro TARGET,FSTYPE -T "$data") == "/ overlay" ]]
options=$(findmnt -nro OPTIONS -T "$data")
[[ ,$options, == *,upperdir=/overlay/upper,* ]]
disk=$(readlink -e "$OS_DEVICE")
[[ $disk =~ ^/dev/nvme[0-9]+n[0-9]+$ ]]
for path in "$data" "$data/base" "$data/global" "$data/pg_wal" "$data/pg_tblspc"; do
  [[ -d $path && ! -L $path && -d /overlay/upper$path ]]
  source=$(findmnt -nro SOURCE -T "/overlay/upper$path")
  [[ $(lsblk -ndpo PKNAME "$source") == "$disk" ]]
done
mounts=$(findmnt -nro TARGET)
while read -r target; do
  [[ $target != "$data/"* ]]
done <<< "$mounts"
external=$(find "$data/pg_tblspc" -mindepth 1 -print -quit)
[[ -z $external ]]
echo 'PostgreSQL data and WAL on OS NVMe. No SQL dump. Offline P3 image required.'
