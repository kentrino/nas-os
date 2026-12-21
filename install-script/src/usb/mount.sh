# Appended after NVMe preflight. Never mount by label alone.
umask 077
media=$(findmnt -nro SOURCE --mountpoint /iso)
[[ $media =~ ^/dev/sd[a-z]+1$ ]]
parent=${media%1}
backup=${parent}2
[[ $parent != "$resolved" && $(lsblk -dnro TRAN "$parent") == usb ]]
[[ $(lsblk -dnro PTTYPE "$parent") == gpt ]]
[[ $(lsblk -nrpo NAME "$parent") == "$(printf '%s\n' "$parent" "$media" "$backup")" ]]
[[ $(blkid -s LABEL -o value "$media") == MARSRESCUE ]]
[[ $(blkid -s TYPE -o value "$media") == vfat ]]
[[ $(blockdev --getsize64 "$media") == 8589934592 ]]
[[ $(blkid -s LABEL -o value "$backup") == MARSBACKUP ]]
[[ $(blkid -s TYPE -o value "$backup") == ext4 ]]
[[ $(blkid -s PART_ENTRY_TYPE -p -o value "$backup") == 0fc63daf-8483-4772-8e79-3d69d8477de4 ]]
[[ -z $(lsblk -nro MOUNTPOINTS "$backup") ]]
work=$(mktemp -d)
mkdir "$work/data"
trap 'umount "$work/data" && rm -f "$work/capture.js" && rmdir "$work/data" "$work"' EXIT
mount -t ext4 -o "$mode,nosuid,nodev,noexec" "$backup" "$work/data"
[[ $(findmnt -nro SOURCE --mountpoint "$work/data") == "$backup" ]]
