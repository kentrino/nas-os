# Check one value per mdadm field. Device names can change between boots.
def field($name):
  [split("\n")[] | capture("^\\s*" + $name + "\\s*:\\s+(?<v>\\S(?:.*\\S)?)\\s*$").v]
  | if length == 1 then .[0] else error("Missing or duplicate RAID field: " + $name) end;

def member:
  if field("Raid Level") != "raid1" or field("Raid Devices") != "2"
  then error("Unexpected RAID layout") else . end
  | {parent: field("Parent Disk"),
     uuid: (field("Device UUID") | ascii_downcase),
     array: (field("Array UUID") | ascii_downcase),
     role: field("Device Role"),
     bytes: field("Partition Bytes")};

if length != 1 then error("Expected one disk inventory") else .[0] end
| .osPath as $path | if .osDevice != $device or (.osPath | type) != "string" or
   (any(.blockdevices[]; .path == $path and .type == "disk" and .size == $size) | not)
then error("Phase 3 NVMe identity mismatch") else . end
| $raid | split("--- /dev/") | .[1:] | map(member)
| if (map(.parent) | unique | length) != 4 or
     (map(del(.parent)) | sort_by(.uuid)) != ($expected | sort_by(.uuid))
  then error("Phase 0 and Phase 3 RAID inventories differ") else true end
