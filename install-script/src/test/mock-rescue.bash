# Sourced by the fake SSH endpoint in a temporary directory.
hostname() { echo mars-rescue; }
readlink() { echo /dev/nvme7n1; }
blockdev() { if [[ $2 == /dev/sdb1 ]]; then echo 8589934592; else echo 7; fi; }
swapon() { if [[ $FAULT == swap ]]; then echo /dev/nvme7n1p1; fi; }
ls() { if [[ $FAULT == holder ]]; then echo dm-1; fi; }
uname() { echo x86_64; }
findmnt() { if [[ ${!#} == /iso ]]; then echo /dev/sdb1; else echo /dev/sdb2; fi; }
lsblk() {
  case $1 in
    -bdno) if [[ $FAULT == serial ]]; then echo other; else echo serial; fi ;;
    -nrpo) if [[ $2 == NAME ]]; then printf '/dev/sdb\n/dev/sdb1\n/dev/sdb2\n'; elif [[ $FAULT == mount ]]; then echo /overlay; fi ;;
    -nro) if [[ $FAULT == mounted ]]; then echo /other; fi ;;
    -dnro) if [[ $2 == TRAN ]]; then echo usb; else echo gpt; fi ;;
    -srnpo) printf '/dev/sdb1 part\n/dev/sdb disk\n' ;;
    -dnpo) printf '/dev/nvme7n1 disk\n/dev/sdb disk\n'; if [[ $FAULT == hdd ]]; then echo '/dev/sdc disk'; fi ;;
    -o) echo inventory ;;
    --json) echo '{}' ;;
    -bpnro) echo 'sda disk' ;;
    *) return 1 ;;
  esac
}
blkid() {
  case "$2 ${!#}" in
    'LABEL /dev/sdb1') echo MARSRESCUE;;
    'LABEL /dev/sdb2') if [[ $FAULT == label ]]; then echo bad; else echo MARSBACKUP; fi;;
    'TYPE /dev/sdb1') echo vfat;;
    'TYPE /dev/sdb2') echo ext4;;
    'PART_ENTRY_TYPE /dev/sdb2') echo 0fc63daf-8483-4772-8e79-3d69d8477de4;;
    *) return 1;;
  esac
}
mktemp() { echo /tmp/mars-ABCDEFGHIJ; }
mount() { echo "$*" >> "$ROOT/events"; }
umount() { echo umount >> "$ROOT/events"; }
sync() { :; }
rmdir() { if [[ $1 != "$ROOT/data" ]]; then command rmdir "$@"; fi; }
stat() { wc -c < "$3" | tr -d ' '; }
df() { echo 9999999999; }
dd() { if [[ $FAULT == drop && $4 == skip=4 ]]; then return 1; fi; command dd if="$ROOT/device" bs=1 "$4" "$5" 2>/dev/null; }
sha256sum() { shasum -a 256 "$@"; }
