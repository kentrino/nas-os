[日本語](README.ja.md)

# Phase 4 — Prepare NixOS for mars

Review the configuration and recovery options here. The checks never start the installer. **Running disko would erase UGOS and every partition on the internal NVMe.** These manual checks cannot prevent a direct disko invocation.

## NVMe identity

`../../../nixos/hosts/mars/os-device.local` contains the full `/dev/disk/by-id/nvme-eui.…` path on one line. This Mac is configured. Restore this Git-ignored file from a trusted copy on another Mac. Check `ls -l /dev/disk/by-id/nvme-eui.*` on the rescue system against capacity and serial. Use the whole disk link. Use `path:$PWD` in the `nixos/` directory for Nix commands to include the local file. Backup metadata includes the device ID.

## Proposed layout

- NixOS 26.05 on x86_64 Linux with UEFI and systemd-boot. GPT on `/dev/disk/by-id/nvme-eui.…` only, with a 1 GiB EFI partition and ext4 root in the remaining space. No disk encryption or swap is configured.
- Hostname `mars`, wired DHCP, Asia/Tokyo. Only root SSH public-key login is enabled. Use a trusted management network.
- Existing HDDs stay disconnected. Automatic RAID assembly is disabled.
- sops-nix decrypts the admin SSH public key using the [production age identity](../../../docs/keys.md) and exposes it at `/run/secrets/mars-admin`.

## Checks from the Mac

Run in this directory with Node.js 24 and pnpm, Nix flakes, SOPS, SSH, zstd and tar. Set `SOPS_BIN` to the SOPS executable if necessary.

```sh
../mars.ts check config
../mars.ts test
```

These evaluate the configuration, match the Mac keys and exercise fixtures. A Linux build and hardware boot test remain separate.

## Backup checks and emergency access

Complete [Phase 0](../backup/README.md#live) and [Phase 3](../backup/README.md#disk) through Level 2. Preserve shared data separately. Replace directory names and the IP below.

```sh
live=../../../backup/PHASE0_DIRECTORY
image=../../../backup/nvme-YYYYMMDDTHHMMSSZ
../mars.ts backup verify "$live" "$image"
```

To keep P3 on USB only, run this while booted into rescue. The Mac checks P0 and the NAS verifies the RAID inventory and disk image. For the install command below, set `image` to the same capture name and append `--usb`. The USB is your only recovery copy.

```sh
ip=192.168.0.191
image=nvme-YYYYMMDDTHHMMSSZ
../mars.ts backup verify "$live" "$image" --usb-ip "$ip"
```

The checks cover both manifests, collector results, NVMe identity, decompressed size and source SHA-256. They compare two RAID1 array UUIDs, four member UUIDs, pairings, partition sizes and roles 0/1. Check event counters separately. Repeat captures made with older scripts.

Once, generate a distinct emergency SSH key with a passphrase and back it up securely on separate media. Never overwrite an existing key.

```sh
ssh-keygen -t ed25519 -f ../../../secrets/mars-recovery
```

## Installation gate

Power down, record bay positions and disconnect all four HDDs and other storage. Boot in UEFI mode with only the internal NVMe and rescue USB. Verify the host key as in [Phase 1](../../../p1-rescue-usb/README.md).

```sh
ip=192.168.0.191
../mars.ts check rescue "$ip"
../mars.ts install "$ip" "$live" "$image"
```

The default run only checks configuration, backups, emergency key, USB boot source, UEFI, NVMe identity and use, and extra disks. Any failure stops the wrapper.

**Deployment erases UGOS.** Only when ready, append `--erase-nvme` and enter `ERASE MARS NVME` at the terminal. The wrapper checks the target again after confirmation. Running disko or nixos-anywhere directly bypasses these checks. There is no automatic reboot.

The wrapper stages the production age key and emergency SSH public key via `--extra-files`. SSH private keys remain on the Mac. Boot the installed disk without HDDs or USB and verify its new console host fingerprint. If SSH starts but SOPS fails, use the independent key.

```sh
ssh -i ../../../secrets/mars-recovery -o IdentitiesOnly=yes -o HostKeyAlias=mars-nixos "root@$ip"
```

If SSH cannot start, boot the rescue USB and inspect the installed system's `/var/lib/sops-nix/key.txt`. Check both logins, mounts and reboot before storage migration. Revocation also requires updating `/var/lib/mars-recovery/authorized_keys` on the NAS.

The [production flake](../../../nixos/README.md) must keep storage disabled during installation. Continue to [Phase 5](../storage/README.md) after verifying the NVMe boot.
