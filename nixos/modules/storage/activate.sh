#!/usr/bin/env bash
# Invoked by systemd with the reviewed manifest. No create, force or repair.
set -euo pipefail
export LC_ALL=C
trap 'echo "Storage verification failed at line $LINENO (${name:-initialization})" >&2' ERR
manifest=${1:?missing manifest}
mode=${2:?missing mount mode}
# With boot.swraid disabled, udev does not create named /dev/md/ links.
declare -Ar arrays=([volume1]=/dev/md120 [volume2]=/dev/md121)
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
  md=${arrays[$name]}
  [[ ! -e $md ]]
  members=()
  for role in 0 1; do members+=("/dev/disk/by-partuuid/$(member partUuid)"); done
  mdadm --assemble --config=none --readonly --uuid="$(field .array)" "$md" "${members[@]}"
  [[ $(blockdev --getro "$md") == 1 ]]
  [[ $(mdadm --detail --export "$md" | awk -F= '$1 == "MD_UUID" {print $2}') == "$(field .array)" ]]
  mapper=$(field .mapper)
  target=${mapper/-//}
  lvchange --devices "$md" --config "activation { read_only_volume_list = [ \"$target\" ] }" -ay "$target"
  udevadm settle --timeout=30
  lv="/dev/mapper/$mapper"
  [[ $(blockdev --getro "$lv") == 1 ]]
  [[ $(blkid -p -s TYPE -o value "$lv") == ext4 ]]
  [[ $(blkid -p -s UUID -o value "$lv") == "$(field .fsUuid)" ]]
  if [[ $mode == ro ]]; then
    # Only the first 8 sectors come from tmpfs. All layers stay read-only.
    header="/run/mars-storage/$name.header"
    python3 "${3:?missing header helper}" "$lv" "$header"
    loop=$(losetup --find --show --read-only "$header")
    sectors=$(blockdev --getsz "$lv")
    dmsetup create "mars-ro-$name" --readonly --table "0 8 linear $loop 0
8 $((sectors - 8)) linear $lv 8"
    udevadm settle --timeout=30
    view="/dev/mapper/mars-ro-$name"
    [[ $(blockdev --getro "$view") == 1 && $(blockdev --getsz "$view") == "$sectors" ]]
    [[ $(blkid -p -s UUID -o value "$view") == "$(field .fsUuid)" ]]
  fi
done

# Promote only after both complete stacks have passed read-only checks.
if [[ $mode == rw ]]; then
  for name in volume1 volume2; do
    md=${arrays[$name]}
    mapper=$(field .mapper)
    target=${mapper/-//}
    lvchange --devices "$md" -an "$target"
    mdadm --readwrite "$md"
    lvchange --devices "$md" -ay "$target"
    udevadm settle --timeout=30
    [[ $(blockdev --getro "/dev/mapper/$mapper") == 0 ]]
  done
fi
