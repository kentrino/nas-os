[日本語](README.ja.md)

# Phase 3 — Capture the offline UGOS disk

Use the [Phase 2 USB](../p2-rescue-download/README.md) and complete the [Phase 1 SSH checks](../p1-rescue-usb/README.md). Verify the console fingerprint and save the host key under `mars-rescue`. Keep all four HDDs connected to collect both RAID pairs.

## NVMe identity

`../nixos/hosts/mars/os-device.local` contains the full `/dev/disk/by-id/nvme-eui.…` path on one line. This Mac is configured. Restore this Git-ignored file from a trusted copy on another Mac. Check `ls -l /dev/disk/by-id/nvme-eui.*` on the rescue system against capacity and serial. Use the whole disk link. Use `path:$PWD` in the `nixos/` directory for Nix commands to include the local file. Backup metadata includes the device ID.

## Run on the Mac

Install Python 3 and zstd and have SSH, shasum and `~/.ssh/mars` available. Allow 125 GiB on the Mac. The image is compressed and contains sensitive data. From this directory replace the example IP with the rescue address.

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

## Resume and verify

Each frame covers up to 1 GiB. After disconnecting, use the same rescue environment and pass the printed incomplete directory as the second argument. Substitute the actual IP and timestamp.

```sh
./backup-all.sh 192.168.0.191 ../backup/nvme-YYYYMMDDTHHMMSSZ
```

Completed frames are retained. If a hard stop leaves `.capturing`, remove that empty directory only after confirming no capture is running. For disk read errors consider ddrescue before retrying.

- Level 1 checks the compressed stream, decompressed length and saved file checksums.
- Level 2 rereads the entire NVMe on the NAS and compares `source.sha256` with SHA-256 of the decompressed image on the Mac. Investigate mismatches and start a new capture.

No extra encryption is applied. Never restore a partial file. Level 2 verifies byte equality at capture time. Bootability remains untested. Preserve shared data separately. [Phase 4](../p4-nixos-install/README.md) needs the Phase 0 and Phase 3 directories.

Run `bash test.sh` to simulate transfers and disconnects.
