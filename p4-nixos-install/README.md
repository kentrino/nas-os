[日本語](README.ja.md)

# Phase 4 — Prepare NixOS for mars

Review the configuration and recovery options here. The checks never start the installer. **Running disko would erase UGOS and every partition on the internal NVMe.** These manual checks cannot prevent a direct disko invocation.

## NVMe identity

`os-device.local` contains the full `/dev/disk/by-id/nvme-eui.…` path on one line. This Mac is configured. Restore this Git-ignored file from a trusted copy on another Mac. Check `ls -l /dev/disk/by-id/nvme-eui.*` on the rescue system against capacity and serial. Use the whole disk link. Use `path:$PWD` in the Phase 4 directory for Nix commands to include the local file. Backup metadata includes the device ID.

## Proposed layout

- NixOS 26.05 on x86_64 Linux with UEFI and systemd-boot. GPT on `/dev/disk/by-id/nvme-eui.…` only, with a 1 GiB EFI partition and ext4 root in the remaining space. No disk encryption or swap is configured.
- Hostname `mars`, wired DHCP, Asia/Tokyo. Only root SSH public-key login is enabled. Use a trusted management network.
- Existing HDDs stay disconnected. Automatic RAID assembly is disabled.
- sops-nix decrypts the admin SSH public key using the [production age identity](../docs/keys.md) and exposes it at `/run/secrets/mars-admin`.

## Checks from the Mac

Run in this directory with Nix flakes, SOPS, SSH, jq, zstd and shasum. Set `SOPS_BIN` to the SOPS executable if necessary.

```sh
./check.sh config
./test.sh
```

These evaluate the configuration, match the Mac keys and exercise fixtures. A Linux build and hardware boot test remain separate.

1. Confirm all [Phase 0](../p0-ugos-backup/README.md) collectors succeeded and preserve shared data independently. Substitute the actual [Phase 3](../p3-disk-backup/README.md) directory.

   ```sh
   ./check.sh backup ../backup/nvme-YYYYMMDDTHHMMSSZ
   ```

   Check all three hashes, NVMe capacity, RAID member count and decompressed size. Review array UUIDs and roles manually and test restoration on a spare disk.

2. Power down, record bay positions and remove all four HDDs and other storage. Boot in UEFI mode with only the NVMe and rescue USB. Verify the SSH host key again per [Phase 1](../p1-rescue-usb/README.md) and substitute the real IP.

   ```sh
   ./check.sh rescue 192.168.0.191
   ```

   This runs the Phase 3 serial, size and device-use checks over SSH and checks UEFI, USB boot media and extra disks.

## Installation handoff

Stop here. Recheck device identity and recovery options immediately before deployment. Inspect the pinned installer with `nix run "path:$PWD#installer" -- --help`.

For deployment, target this flake's `mars` configuration with [nixos-anywhere](https://github.com/nix-community/nixos-anywhere/blob/main/docs/howtos/secrets.md) and build on Linux. Prepare a private temporary directory outside the repository for `--extra-files`. Copy only `../secrets/sops.key` to `var/lib/sops-nix/key.txt` beneath it with mode 600. **SSH login depends on that key being present before first activation.** Keep it out of the Nix store, Git and rescue ISO.

Leave HDDs disconnected on first boot. Verify the new host fingerprint on the console and connect with `HostKeyAlias=mars-nixos`. Confirm root and EFI mounts, reboot and retest SSH before storage migration.
