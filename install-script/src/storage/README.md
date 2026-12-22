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

| enable | writableVolumes | Result |
| --- | --- | --- |
| false | `[]` | Default. Data RAID, LVM and mounts disabled |
| true | `[]` | Members, arrays and LVs read-only, ext4 mounted with `ugos,ro,noload,nodev,nosuid,noexec` |
| true | `[ "volume2" ]` | After verification only volume2 mounts with `ugos,rw,nodev,nosuid,noexec`. Volume1 stays read-only. |
| true | `[ "volume1" "volume2" ]` | Both volumes allow writes after verification. Samba limits which paths clients may write. |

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

## UGOS ext4

[The Nix derivations](../../../nixos/modules/storage/ugos.nix) build an ext4 module for the configured kernel and a separate e2fsprogs package for administration. Only mounts with the `ugos` option ignore bit `0x20000000` in the ext4 compatibility check. The bit remains on disk. After kernel upgrades, verify that the new module is in the initrd before rebooting.

Vendor ACL behavior and write compatibility are unverified. Only volumes listed in `writableVolumes` allow writes. The list defaults to empty. SMB shares have their own read-only policy.
