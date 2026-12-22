#!/usr/bin/env bash
# Replace every privileged command with a function before sourcing the test copy.
set -euo pipefail
name="" role=""
udevadm() { :; }
lsblk() { if [[ $2 == TYPE ]]; then echo part; fi; }
blockdev() {
  case $1 in
    --getsize64) echo "$((100 * ${name#volume}))" ;;
    --setro) echo lock >> "$LOG" ;;
    --getro) if [[ $2 == "/dev/mapper/"* && -f "$LOG.$name" ]]; then echo 0; else echo 1; fi ;;
    *) exit 1 ;;
  esac
}
mdadm() {
  case $1 in
    --assemble) [[ $3 == --readonly ]]; echo assemble >> "$LOG" ;;
    --readwrite) touch "$LOG.$name"; echo "promote $name" >> "$LOG" ;;
    --detail) echo "MD_UUID=11111111:22222222:33333333:4444444${name#volume}" ;;
    --examine)
      local n=${name#volume}
      cat <<REPORT
 Array UUID : 11111111:22222222:33333333:4444444$n
 Device UUID : aaaaaaaa:bbbbbbbb:cccccccc:ddddddd$((2*(n-1)+role))
 Raid Level : raid1
 Raid Devices : 2
 Device Role : Active device $role
 Events : 123
REPORT
      ;;
    *) exit 1 ;;
  esac
}
lvchange() {
  [[ ${!#} == "ug_test_pool${name#volume}/$name" ]]
  echo lvchange >> "$LOG"
}
blkid() {
  if [[ $3 == TYPE ]]; then echo ext4
  elif [[ $name == volume2 && -n ${MISMATCH:-} ]]; then echo wrong
  else printf 'aaaaaaaa-1111-2222-3333-%012d\n' "${name#volume}"
  fi
}
# shellcheck disable=SC1090
source "$ACTIVATION"
