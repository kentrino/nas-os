# Operating mars

This repository manages a live UGREEN NAS (`mars`) running NixOS. The working tree on the trusted Mac is the source of changes; the installed copy lives at `/etc/nixos` on `mars` (Git operations alone do not deploy). Inspect `git status --short` and diffs first, and keep unrelated edits intact.

## Workflow (`mise`)

Operational commands are wrapped in [mise.toml](mise.toml) and [scripts/mars.ts](scripts/mars.ts).

```sh
mise run status                              # host health, RAID, active SMB locks
mise run check                               # migrate tests, nix flake check, transfer file list
mise run stage                               # transfer nixos/ to /root/mars-config.*, diff, dry-activate
mise run apply <stage> --mode switch|boot    # backup /etc/nixos, install stage, rebuild
mise run verify                              # systemd, RAID1, mounts, logs, Samba & SMB smoke test
mise run ssh [--user kentrino] -- '<cmd>'    # pinned Tailscale SSH (default: root)
```

1. **Check**: Run `mise run check`. Review the file list for secrets and `git add` any new source files (`stage` transfers working-tree contents of tracked files plus `hosts/mars/os-device.local`).
2. **Stage**: Run `mise run stage`. Review every diff against `/etc/nixos` (including files present only on the NAS) and resolve drift before replacing. Confirm both device inventories match `mars`. Stop on any transfer or evaluation error.
3. **Apply**: Check active clients (`mise run status`), announce interruptions, and keep a working admin session when changing SSH.
   - Service-only changes (after confirming no unexpected restarts in dry-activate): `mise run apply <stage> --mode switch`
   - Storage modes, kernel, initrd, or mount changes: `mise run apply <stage> --mode boot`, verify the generated `volume1`, `volume2` unit modes and boot entry, then run an authorized `mise run ssh -- systemctl reboot` and reconnect. Never restart `mars-storage.service` against live arrays.
4. **Verify**: Run `mise run verify`.

## Access & secrets

- Use Tailscale on `antares` (`kentrino.github`) for production SSH and SMB. Confirm `mars` with `tailscale status` and the pinned host key (`HostKeyAlias=mars-nixos`). LAN DHCP is rescue-only (separate host identity). Before replacing or re-enrolling `antares`, update both management addresses in [nixos/modules/networking/default.nix](nixos/modules/networking/default.nix) from a working session or the NAS console. Stop on a mismatch.
- SSH is public-key only. Use `kentrino` for user checks (interactive `sudo` requires its Linux password) and `root` for authorized noninteractive administration.
- Finder mounts `smb://mars.tailc3d865.ts.net/volume1` and `volume2` as `kentrino`. Mac login Keychain items: `mars-smb`, `mars-sudo`, `mars-root`. Never print passwords, hashes, or private keys in chat, logs, or command arguments.
- Keep private keys and plaintext outside the flake and Git. The NAS age key is `/var/lib/sops-nix/key.txt`; use [docs/keys.md](docs/keys.md) (SOPS) for secret changes. With `users.mutableUsers = false`, manual password changes do not persist.

## Storage & recovery invariants

- **Device inventories**: `nixos/hosts/mars/os-device.local` is git-ignored (restore from a trusted copy if missing; Nix sees it via `path:`). `nixos/hosts/mars/storage.local.json` is tracked. Never substitute a guessed device path.
- **RAID & mounts**: Expect two RAID1 arrays with `[UU]`. Compare mount and block-device modes against `mars.storage.writableVolumes`. Disk letters can change—match PARTUUID, md UUID, and filesystem UUID. Both filesystem and Samba must allow writes; test only with disposable files.
- **UGOS ext4 bit**: Both volumes retain the UGOS ext4 bit, accepted via `ugos` by the patched module. Keep the module and e2fsprogs patches in [nixos/modules/storage/](nixos/modules/storage/) together, and verify the patched module is in the initrd after kernel changes. Never clear the bit, format disks, force assembly, run repair tools, or rerun the installer during maintenance.
- **`/volume1` root**: Must stay writable for Finder (root-owned with sticky bit and a named POSIX ACL granting `kentrino` `rwx`; verify with `getfacl -p /volume1`). Samba protects [legacy UGOS directories](docs/issues/ugos-directories.md) individually via systemd. Old NVMe images and settings archives do not back up HDD contents.
- **Rollback**: For a failed service switch, inspect `nixos-rebuild list-generations` on `mars`; if the previous generation is intended and has identical storage modes, run `nixos-rebuild switch --rollback`. For boot failures, pick the known-good generation in `systemd-boot`. Restore `/etc/nixos` separately—a generation rollback cannot undo data or permission changes.
