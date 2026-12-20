[日本語](README.ja.md)

# Phase 3 — Capture the offline UGOS disk

Use the [Phase 2 USB](../p2-rescue-download/README.md) and complete the [Phase 1 SSH checks](../p1-rescue-usb/README.md). Verify the console fingerprint and save the host key under `mars-rescue`. Keep all four HDDs connected to collect both RAID pairs.

## NVMe identity

`../p4-nixos-install/os-device.local` contains the full `/dev/disk/by-id/nvme-eui.…` path on one line. This Mac is configured. Restore this Git-ignored file from a trusted copy on another Mac. Check `ls -l /dev/disk/by-id/nvme-eui.*` on the rescue system against capacity and serial. Use the whole disk link. Use `path:$PWD` in the Phase 4 directory for Nix commands to include the local file. Backup metadata includes the device ID.

## Run on the Mac

Install zstd and have SSH, shasum and `~/.ssh/mars` available. Allow 125 GiB on encrypted storage. The image is compressed and contains sensitive data. From this directory replace the example IP with the rescue address.

```sh
./backup-all.sh 192.168.0.191
```

The existing Mac shortcut `~/backup-all.sh offline 192.168.0.191` also works. The launcher sends scripts over SSH without installing them. Each connection checks the rescue hostname, NVMe size and serial fingerprint, mounts, swap, holders and unexpected md devices. No RAID assembly is required.

## Check the result

Open the printed directory under the repository's `backup/nvme-<UTC timestamp>/` or set `BACKUP_ROOT` to an absolute path before starting.

| File | Check |
| --- | --- |
| disks.json | Compare device models, serials and partition UUIDs with Phase 0. |
| raid.txt | Check the mdadm reports for four members, two array UUIDs, roles and event counters. A count warning allows the NVMe capture to continue. |
| disk.img.zst | The full NVMe including GPT, EFI and overlay. The launcher checks the decompressed size of 128035676160 bytes. |
| SHA256SUMS | Run `shasum -a 256 -c SHA256SUMS` in the output directory after copying. |

Never restore a partial file. On read errors, consider ddrescue before retrying. Checksums and length alone cannot prove bootability. Test recovery on a spare disk and back up HDD contents separately before overwriting any original disk.

Run `bash test.sh` to test with simulated SSH and disks.

After testing recovery, continue to [Phase 4 preparation](../p4-nixos-install/README.md).
