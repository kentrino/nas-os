[日本語](README.ja.md)

# Phase 0 — Back up the running UGOS system

Run this on the Mac before changing settings or shutting down UGOS. Check that `ssh mars` connects to UGOS and that OpenSSL, zstd, shasum and tar are installed. From this directory, run the command below and enter the NAS sudo password when prompted.

```sh
./backup-all.sh live
```

On the original Mac, `~/backup-all.sh` and `~/backups-scripts` link to the launcher and its scripts. A fresh checkout can use the command above directly.

Keep all four HDDs connected. The collector checks the NVMe by-id from `../nixos/hosts/mars/os-device.local`, size and serial. Phase 4 needs the new `raid.txt` inside this archive. Repeat older captures. Both the NAS and Mac copies use compression without additional encryption.

| Collector | Contents |
| --- | --- |
| dump-system.sh | OS, network, services, packages, /etc, UGREEN settings and cron |
| dump-storage.sh | NVMe partition table, RAID metadata and LVM layout |
| dump-shares.sh | Accounts, groups, share root ACLs and Samba |
| dump-docker.sh | Containers, image list, network and volume definitions |
| dump-postgres.sh | Logical PostgreSQL dump as postgres on port 5432 |

The Mac sends the scripts over SSH, copies the compressed archive from `/volume2/mars-backup-<timestamp>-<id>/` to the repository's `backup/` directory and checks SHA-256. To use an external disk, verify its mount and set `BACKUP_ROOT` to an absolute directory there.

Review `status.txt` in the archive. Resolve any FAILED results, including database authentication errors, and rerun before proceeding. Live files may change during collection. Back up shared files, Docker volume contents and application data separately.

The archive may include password hashes, keys and environment variables. Restrict access and decide whether to keep the NAS copy after verification. Continue with [Phase 1](../p1-rescue-usb/README.md).
