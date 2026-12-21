"""Compare independent mdadm reports, ignoring Linux device enumeration."""
import re
import sys
from pathlib import Path


def require(condition, message):
    if not condition:
        sys.exit("RAID check failed: " + message)


def inventory(path):
    arrays = {}
    parents = set()
    members = set()
    sections = re.split(r"^--- /dev/\S+ ---$", Path(path).read_text(), flags=re.M)[1:]
    require(len(sections) == 4, "expected four member reports")
    for section in sections:
        def field(label, pattern):
            values = re.findall(r"^[ \t]*" + label + r"[ \t]*:[ \t]*(" + pattern
                                + r")[ \t]*$", section, flags=re.M)
            require(len(values) == 1, f"missing or ambiguous {label}")
            return values[0]

        uuid = r"[0-9a-fA-F]{8}(?::[0-9a-fA-F]{8}){3}"
        array = field("Array UUID", uuid).lower()
        member = field("Device UUID", uuid).lower()
        parent = field("Parent Disk", r"\S+")
        require(parent not in parents and member not in members, "duplicate physical disk or member")
        parents.add(parent)
        members.add(member)
        field("Raid Level", "raid1")
        field("Raid Devices", "2")
        role = field("Device Role", "Active device [01]")[-1]
        capacity = int(field("Partition Bytes", "[0-9]+"))
        require(capacity > 0, "invalid capacity")
        pair = arrays.setdefault(array, {})
        require(role not in pair, "duplicate role")
        pair[role] = (member, capacity)

    require(len(arrays) == 2, "expected two distinct arrays")
    for pair in arrays.values():
        require(set(pair) == {"0", "1"}, "incomplete mirror")
        require(pair["0"][1] == pair["1"][1], "unequal partition sizes")
    return arrays


if __name__ == "__main__":
    live, offline = sys.argv[1:]
    require(inventory(live) == inventory(offline), "UUID, mirror pairing, size or role changed")
    print("Both RAID1 pairs match Phase 0.")
