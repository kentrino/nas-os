[日本語](README.ja.md)

<a id="live"></a>

# Phase 0 — Back up the running UGOS system

Run this on the Mac before changing settings or shutting down UGOS. Check that `ssh mars` connects to UGOS and that Node.js 24 and pnpm, zstd and tar are installed. From this directory, run the command below and enter the NAS sudo password when prompted.

```sh
../mars.ts backup live
```

On the original Mac, `~/backup-all.sh` and `~/backups-scripts` link to the launcher and its scripts. A fresh checkout can use the command above directly.

Keep all four HDDs connected. The collector checks the NVMe by-id from `../../../nixos/hosts/mars/os-device.local`, size and serial. Phase 4 needs the new `raid.txt` inside this archive. Repeat older captures. Both the NAS and Mac copies use compression without additional encryption.

| Collector | Contents |
| --- | --- |
| system | OS, network, services, packages, /etc, UGREEN settings and cron |
| storage | NVMe partition table, RAID metadata and LVM layout |
| shares | Accounts, groups, share root ACLs and Samba |
| docker | Containers, image list, network and volume definitions |
| postgres | Logical PostgreSQL dump as database role `ugreen` on port 5432 |

The collector runs as OS user `postgres` and uses its PostgreSQL password file when available. If prompted, enter the database password for `ugreen` in the terminal. This is separate from sudo authentication. Stop if you do not know it.

If the database password is unknown, run `pnpm mars backup live --skip-postgres` from the repository root. Only a verified OS NVMe layout with local WAL and no external tablespaces permits `postgres SKIPPED_NVME`. This omits the SQL dump. Shut down UGOS cleanly and capture and verify the entire NVMe offline in P3. Previous FAILED results remain invalid.

The Mac groups privileged commands into one interactive sudo session over SSH, copies the compressed archive from `/volume2/mars-backup-<timestamp>-<id>/` to the repository's `backup/` directory and checks SHA-256. To use an external disk, verify its mount and set `BACKUP_ROOT` to an absolute directory there.

Review `status.txt` in the archive. Resolve any FAILED results, including database authentication errors, and rerun before proceeding. Live files may change during collection. Back up shared files, Docker volume contents and application data separately.

The archive may include password hashes, keys and environment variables. Restrict access and decide whether to keep the NAS copy after verification. Continue with [Phase 1](../../../p1-rescue-usb/README.md).

<a id="disk"></a>

# Phase 3 — Capture the offline UGOS disk

For Pleiades, follow the [dedicated USB and direct capture instructions](../usb/README.md). Flashing with Etcher destroys the backup partition.

Use the [Phase 2 USB](../download/README.md) and complete the [Phase 1 SSH checks](../../../p1-rescue-usb/README.md). Verify the console fingerprint and save the host key under `mars-rescue`. Keep all four HDDs connected to collect both RAID pairs.

## NVMe identity

`../../../nixos/hosts/mars/os-device.local` contains the full `/dev/disk/by-id/nvme-eui.…` path on one line. This Mac is configured. Restore this Git-ignored file from a trusted copy on another Mac. Check `ls -l /dev/disk/by-id/nvme-eui.*` on the rescue system against capacity and serial. Use the whole disk link. Use `path:$PWD` in the `nixos/` directory for Nix commands to include the local file. Backup metadata includes the device ID.

## Run on the Mac

Install Node.js 24 and pnpm and zstd and have SSH, shasum and `~/.ssh/mars` available. Allow 125 GiB on the Mac. The image is compressed and contains sensitive data. From this directory replace the example IP with the rescue address.

```sh
../mars.ts backup disk 192.168.0.191
```

The existing Mac shortcut `~/backup-all.sh offline 192.168.0.191` also works. TypeScript runs on the Mac. The rescue host only runs shell commands over SSH. OpenSSH shares the connection within the command and closes it on exit. Each disk task checks the rescue hostname, NVMe size and serial fingerprint, mounts, swap, holders and unexpected md devices. No RAID assembly is required.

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
../mars.ts backup disk 192.168.0.191 ../../../backup/nvme-YYYYMMDDTHHMMSSZ
```

Completed frames are retained. If a hard stop leaves `.capturing`, remove that empty directory only after confirming no capture is running. For disk read errors consider ddrescue before retrying.

- Level 1 checks the compressed stream, decompressed length and saved file checksums.
- Level 2 rereads the entire NVMe on the NAS and compares `source.sha256` with SHA-256 of the decompressed image on the Mac. Investigate mismatches and start a new capture.

No extra encryption is applied. Never restore a partial file. Level 2 verifies byte equality at capture time. Bootability remains untested. Preserve shared data separately. [Phase 4](../install/README.md) needs the Phase 0 and Phase 3 directories.

Run `../mars.ts test` to simulate transfers and disconnects.
