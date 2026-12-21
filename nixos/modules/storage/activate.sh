#!/usr/bin/env bash
# Invoked by systemd with the reviewed manifest. No create, force or repair.
set -euo pipefail
export LC_ALL=C
trap 'echo "Storage verification failed at line $LINENO (${name:-initialization})" >&2' ERR
manifest=${1:?missing manifest}
mode=${2:?missing mount mode}
[[ $mode == ro || $mode == rw ]]
field() { jq -er --arg name "$name" ".[\$name]$1" "$manifest"; }
member() { field ".members[\"$role\"].$1"; }
examine() {
  awk -F ' : ' -v key="$1" '$1 ~ "^[[:space:]]*" key "$" {print $2}' <<< "$report"
}
udevadm settle --timeout=30
for name in volume1 volume2; do
  events=
  for role in 0 1; do
    dev="/dev/disk/by-partuuid/$(member partUuid)"
    [[ -b $dev && $(blockdev --getsize64 "$dev") == "$(member bytes)" ]]
    report=$(mdadm --examine "$dev")
    [[ $(examine 'Array UUID') == "$(field .array)" ]]
    [[ $(examine 'Device UUID') == "$(member uuid)" ]]
    [[ $(examine 'Raid Level') == raid1 && $(examine 'Raid Devices') == 2 ]]
    [[ $(examine 'Device Role') == "Active device $role" ]]
    current=$(examine Events)
    [[ $current =~ ^[0-9]+$ && ( -z $events || $events == "$current" ) ]]
    events=$current
    mounts=$(lsblk -nrpo MOUNTPOINTS "$dev")
    [[ -z ${mounts//[[:space:]]/} ]]
    [[ $(lsblk -nrpo TYPE "$dev") == part ]]
    if [[ $mode == ro ]]; then blockdev --setro "$dev"; fi
  done
done

for name in volume1 volume2; do
  md="/dev/md/mars-$name"
  members=()
  for role in 0 1; do members+=("/dev/disk/by-partuuid/$(member partUuid)"); done
  mdadm --assemble --config=none --readonly --uuid="$(field .array)" "$md" "${members[@]}"
  [[ $(blockdev --getro "$md") == 1 ]]
  mapper=$(field .mapper)
  target=${mapper/-//}
  lvchange --devices "$md" --config "activation { read_only_volume_list = [ \"$target\" ] }" -ay "$target"
  udevadm settle --timeout=30
  lv="/dev/mapper/$mapper"
  [[ $(blockdev --getro "$lv") == 1 ]]
  [[ $(blkid -p -s TYPE -o value "$lv") == ext4 ]]
  [[ $(blkid -p -s UUID -o value "$lv") == "$(field .fsUuid)" ]]
done

# Promote only after both complete stacks have passed read-only checks.
if [[ $mode == rw ]]; then
  for name in volume1 volume2; do
    md="/dev/md/mars-$name"
    mapper=$(field .mapper)
    target=${mapper/-//}
    lvchange --devices "$md" -an "$target"
    mdadm --readwrite "$md"
    lvchange --devices "$md" -ay "$target"
    udevadm settle --timeout=30
    [[ $(blockdev --getro "/dev/mapper/$mapper") == 0 ]]
  done
fi
