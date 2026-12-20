[日本語](README.ja.md)

# Phase 0 — Back up the running UGOS system

Run this on the Mac before changing settings or shutting down UGOS. Check that `ssh mars` connects to UGOS and that OpenSSL, zstd, shasum and tar are installed. From this directory, run the command below and enter the NAS sudo password when prompted.

```sh
./backup-all.sh live
```

On the original Mac, `~/backup-all.sh` and `~/backups-scripts` link to the launcher and its scripts. A fresh checkout can use the command above directly.

| Collector | Contents |
| --- | --- |
| dump-system.sh | OS, network, services, packages, /etc, UGREEN settings and cron |
| dump-storage.sh | NVMe partition table, RAID metadata and LVM layout |
| dump-shares.sh | Accounts, groups, share root ACLs and Samba |
| dump-docker.sh | Containers, image list, network and volume definitions |
| dump-postgres.sh | Logical PostgreSQL dump as postgres on port 5432 |

The Mac sends the scripts over SSH, copies the compressed archive from `/volume2/mars-backup-<timestamp>-<id>/` to the repository's `backup/` directory and checks SHA-256. To use an external disk, verify its mount and set `BACKUP_ROOT` to an absolute directory there.

Review `status.txt` in the archive. Resolve any FAILED results, including database authentication errors, and rerun before proceeding. Live files may change during collection. Back up shared files, Docker volume contents and application data separately.

The archive may include password hashes, keys and environment variables. Use encrypted storage and decide whether to keep the NAS copy after verification. Continue with [Phase 1](../p1-rescue-usb/README.md).
