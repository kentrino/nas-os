[日本語](README.ja.md)

# Phase 5 — Bring the two existing mirrors online

Verify NVMe boot and SSH in [Phase 4](../install/README.md) first. Preserve important HDD files separately.

## 1. Generate the inventory

Run on the Mac from this directory, substituting both backup directories.

```sh
../mars.ts storage ../../../backup/PHASE0_DIRECTORY ../../../backup/nvme-YYYYMMDDTHHMMSSZ
```

This repeats Phase 4 backup verification, then matches Phase 0 LVM and ext4 records to Phase 3 RAID members using PARTUUID. Review `../../../nixos/hosts/mars/storage.local.json` against both records for array and member UUIDs, sizes, roles, mountpoints and filesystem UUIDs. The generator refuses to overwrite an inventory or guess an unsupported layout.

## 2. Select the next boot configuration

Edit `mars.storage` in the [host configuration](../../../nixos/hosts/mars/default.nix) and follow the [production flake instructions](../../../nixos/README.md) to prepare the next boot.

| enable | readOnly | Result |
| --- | --- | --- |
| false | true | Default. Data RAID, LVM and mounts disabled |
| true | true | Members, arrays and LVs read-only, ext4 mounted with `ro,noload` |
| true | false | Enable writes after verifying both stacks and mount ext4 with `rw` |

Start with read-only mode. Power down, reconnect the four HDDs in their original bays, then boot. Avoid disko. A dedicated service handles the specified devices with generic RAID assembly and LVM autoactivation disabled.

## 3. Check on the NAS

```sh
systemctl status mars-storage.service volume1.mount volume2.mount
journalctl -b -u mars-storage.service
cat /proc/mdstat
lsblk -o NAME,TYPE,SIZE,RO,UUID,MOUNTPOINTS
findmnt --mountpoint /volume1
findmnt --mountpoint /volume2
```

Check both mirrors show `[UU]`, all member partitions, arrays and LVs are read-only, and both mountpoints contain the expected data. With `noload`, ext4 skips journal replay, so an unclean shutdown can leave inconsistent data. Investigate failures before permitting writes. Partial activation may leave devices active. Avoid forcing restarts, creating arrays or forcing assembly.

Only after verification, set `readOnly = false;` for the next boot. Repeat the checks and start sharing services only after both mountpoints are present.

On the Mac, `../mars.ts test --nix` evaluates staged configurations and simulates activation with fixture IDs without applying changes.
