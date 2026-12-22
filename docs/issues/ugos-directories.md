# Decide how to handle legacy UGOS directories

**Open as of 2026-12-23.** The permission migration covers only `/volume1/data` and `/volume1/disks`. Leave the remaining UGOS directories in place until their contents and intended use have been reviewed.

| Location | What to check |
| --- | --- |
| `/volume1/@docker` | Old Docker engine state. Docker was inactive on NixOS at inspection. The `volumes` subtree used about 2.5 MiB. Check container settings, writable layers and persistent data separately. |
| `/volume1/docker`, `/volume1/app` | Separate user shares. Check for configuration files and data from bind mounts. |
| `/volume1/@home/kentrino` | Identify personal files, their destination and who should have access. |
| `@appstore`, `@exif`, `@thumbnail`, `@search`, `@FileManager`, `@video`, `@upload`, `@uninstall` on volume1 and `@tmp` on both volumes | Distinguish original data from caches that can be regenerated. |

Keep `lost+found` out of UGOS cleanup. It belongs to ext4 recovery.

## Open decisions

- Which directories should be retained, migrated or removed?
- Which numeric owners, permissions and extended attributes are needed to restore legacy services?
- Which paths should be hidden from SMB or exposed read-only? Check for container secrets before exposing any files.
