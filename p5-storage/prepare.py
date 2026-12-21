#!/usr/bin/env python3
"""Generate a local inventory from the verified Phase 0 and 3 backups."""
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "nixos/hosts/mars/storage.local.json"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def reports(text):
    for section in text.split("\n--- ")[1:]:
        path, body = section.split(" ---\n", 1)
        fields = dict(line.strip().split(" : ", 1) for line in body.splitlines() if " : " in line.strip())
        yield path, fields


def generate(live, offline, raid):
    # Phase 0 lsblk -O -J repeats the md and LVM subtree below both parents.
    volumes = {}
    for disk in live["blockdevices"]:
        for part in disk.get("children", []):
            for md in part.get("children", []):
                if md["type"] != "raid1":
                    continue
                for lv in md.get("children", []):
                    if lv["type"] != "lvm" or lv["fstype"] != "ext4":
                        continue
                    for mount in lv["mountpoints"]:
                        if mount in ("/volume1", "/volume2"):
                            volumes[part["partuuid"]] = (mount[1:], lv["name"], lv["uuid"])

    parts = {part["path"]: part for disk in offline["blockdevices"]
             for part in disk.get("children", []) if part.get("fstype") == "linux_raid_member"}
    result = {}
    for path, fields in reports(raid):
        part = parts[path]
        part_id = part["partuuid"]
        require(part_id and part_id in volumes, f"no live LV for {path}")
        name, mapper, fs_uuid = volumes[part_id]
        # The current UGOS VG/LV names have no embedded hyphens.
        require(re.fullmatch(r"[A-Za-z0-9_]+-[A-Za-z0-9_]+", mapper), "unexpected LVM name")
        require(part["size"] == int(fields["Partition Bytes"]), "partition size mismatch")
        array = fields["Array UUID"]
        role = fields["Device Role"].split()[-1]
        volume = result.setdefault(name, dict(array=array, mapper=mapper, fsUuid=fs_uuid, members={}))
        require((volume["array"], volume["mapper"], volume["fsUuid"]) == (array, mapper, fs_uuid),
                "inconsistent mirror identity")
        volume["members"][role] = dict(partUuid=part_id, uuid=fields["Device UUID"], bytes=part["size"])
    require(set(result) == {"volume1", "volume2"}, "expected volume1 and volume2")
    for volume in result.values():
        require(set(volume["members"]) == {"0", "1"}, "incomplete mirror")
    return result


def main():
    if len(sys.argv) != 3:
        sys.exit("Usage: prepare.py PHASE0_DIR PHASE3_DIR")
    live, offline = map(Path, sys.argv[1:])
    subprocess.run([ROOT / "p4-nixos-install/check.sh", "backup", offline, live], check=True)
    with subprocess.Popen(["zstd", "-dc", live / "settings.tar.zst"], stdout=subprocess.PIPE) as src:
        disks = subprocess.check_output(["tar", "-xOf", "-", "./disks.json"], stdin=src.stdout)
        require(src.wait() == 0, "archive decompression failed")
    data = generate(json.loads(disks), json.loads((offline / "disks.json").read_text()),
                    (offline / "raid.txt").read_text())
    with OUTPUT.open("x") as dest:
        json.dump(data, dest, indent=2)
        dest.write("\n")
    print(f"Wrote {OUTPUT}. Storage remains disabled until explicitly enabled.")


if __name__ == "__main__":
    main()
