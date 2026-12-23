# Operating mars

This repository manages a live UGREEN NAS running NixOS. The working tree on the trusted Mac is the source of changes. Run the examples from the repository root in the same Bash or Zsh session. Inspect `git status --short` and the diff first. Keep unrelated edits intact.

## Find the right source

Use Semble for semantic searches and CodeGraph for callers, dependencies and impact. Initialize CodeGraph with `codegraph init -y` if the index is absent. If CodeGraph is unavailable, combine Semble definitions with exact references from `rg`. Use `rg` for literal matches and read known paths directly. Follow a search result to its file instead of repeating the query.

## Connect from the Mac

```sh
mars_host=mars.tailc3d865.ts.net
mars_opts=(-i "$HOME/.ssh/mars" -o IdentitiesOnly=yes -o BatchMode=yes
  -o ConnectTimeout=5 -o HostKeyAlias=mars-nixos -o StrictHostKeyChecking=yes)
mars_admin() { ssh "${mars_opts[@]}" "root@$mars_host" "$@"; }
ssh "${mars_opts[@]}" "kentrino@$mars_host" 'hostname; id'
mars_admin 'hostname; readlink -f /run/current-system; systemctl --failed; cat /proc/mdstat'
```

- Use Tailscale on antares (kentrino.github) for production OpenSSH and SMB. Confirm mars with `tailscale status` and the pinned host key. LAN DHCP addresses are for rescue access only. Before replacing or re-enrolling antares, update both management addresses in `nixos/modules/networking/default.nix` from a working session or the NAS console. Stop on a mismatch. The rescue environment has a separate host identity.
- Use `kentrino` for user checks. Interactive sudo requires its Linux password. Use the root key for authorized noninteractive administration. SSH is public-key only.
- Finder connects to `smb://mars.tailc3d865.ts.net/volume1` and `smb://mars.tailc3d865.ts.net/volume2` as `kentrino`. The Mac login Keychain items are `mars-smb`, `mars-sudo` and `mars-root`. Never print passwords, hashes or private keys in chat, logs or command arguments.
- Keep private keys and plaintext outside the flake and Git. The NAS age key lives at `/var/lib/sops-nix/key.txt`. Use [SOPS](docs/keys.md) for changes. With `users.mutableUsers = false`, manual password changes do not persist through activation.

## Review and stage a deployment

The flake is in `nixos/`. The installed host has a working copy at `/etc/nixos`. Git operations alone do not deploy. Use `path:` so Nix sees the ignored NVMe identifier `hosts/mars/os-device.local`. Restore it from a trusted copy if missing. The RAID inventory `hosts/mars/storage.local.json` is tracked. Never substitute a guessed device path.

```sh
(cd migrate && MARS_TEST_NIX=1 pnpm check)
(cd nixos && nix flake check --no-build --all-systems --no-update-lock-file "path:$PWD")
git status --short --untracked-files=all -- nixos
git -C nixos ls-files -- flake.nix flake.lock hosts modules
```

Review the file list for secrets. Include new source files in the index before using this transfer. It sends working-tree contents of tracked files, including uncommitted edits. Stage in a fresh directory to avoid mixing old files into the build.

```sh
stage=$(mars_admin 'mktemp -d /root/mars-config.XXXXXXXX') &&
[[ "$stage" == /root/mars-config.???????? ]] &&
(
  set -eo pipefail
  cd nixos
  test -s hosts/mars/os-device.local
  { git ls-files -z -- flake.nix flake.lock hosts modules || exit 1
    printf '%s\0' hosts/mars/os-device.local
  } | COPYFILE_DISABLE=1 tar --no-xattrs -cf - --null -T - | mars_admin "tar -xf - -C '$stage'"
  mars_admin "cd '$stage' && diff -qr /etc/nixos ."
)
```

A diff exits 1 when files differ. Review every difference, including files present only on the NAS. Resolve drift before replacing the working copy. Confirm both device inventories match the intended host. Stop on any transfer or evaluation error.

```sh
mars_admin "cd '$stage' && nixos-rebuild dry-activate --flake path:$stage#mars"
```

## Apply only the requested change

Check active clients with `mars_admin 'smbstatus --locks'`. Announce interruptions. Keep a working admin session when changing SSH. For a reviewed stage, retain the previous configuration and install the new tree.

```sh
[[ "$stage" == /root/mars-config.???????? ]] &&
mars_admin "set -e; test -f '$stage/flake.nix'; old=\$(mktemp -d /etc/mars-prev.XXXXXXXX); echo \$old; mv /etc/nixos \$old/nixos; mv '$stage' /etc/nixos || { mv \$old/nixos /etc/nixos; exit 1; }"
```

Choose one activation path.

- Service-only changes, after checking the dry activation for unexpected restarts

  ```sh
  mars_admin 'cd /etc/nixos && nixos-rebuild switch --flake "path:$PWD#mars"'
  ```

- Storage modes, kernel, initrd or mount changes

  ```sh
  mars_admin 'cd /etc/nixos && nixos-rebuild boot --flake "path:$PWD#mars"'
  mars_admin 'cd /nix/var/nix/profiles/system/etc/systemd/system && grep -E "^(Options|What|ExecStart)=" volume{1,2}.mount mars-storage.service'
  ```

  Verify the generated modes in volume1, volume2 order and the boot entry before an authorized reboot with `mars_admin 'systemctl reboot'`. Reconnect after boot. Never restart the assembly service against live arrays.

## Verify and recover

```sh
mars_admin 'systemctl --failed; systemctl is-active mars-storage volume1.mount volume2.mount samba-smbd; cat /proc/mdstat; lsblk -o NAME,RO,SIZE,UUID,MOUNTPOINTS; findmnt -M /volume1; findmnt -M /volume2'
mars_admin 'journalctl -b -u mars-storage -u samba-smbd -n 30; testparm -s 2>/dev/null'
mars_admin 'export PASSWD_FILE=/run/secrets/smb-kentrino; for v in volume1 volume2; do smbclient //127.0.0.1/$v -U kentrino -c ls >/dev/null || exit 1; done'
```

- Expect two RAID1 arrays with `[UU]`. Compare mount and block-device modes against `mars.storage.writableVolumes`. Disk letters can change. Match PARTUUID, md UUID and filesystem UUID. Both the filesystem and Samba must allow writes. Test only with disposable files.
- Both volumes retain the UGOS ext4 bit. The patched module accepts it with `ugos`. Keep the module and e2fsprogs patches in [storage](nixos/modules/storage/) together. Verify the patched module is in the initrd after kernel changes. Do not clear the bit, format disks, force assembly, run repair tools or rerun the installer during maintenance.
- Keep the volume1 share root writable for Finder. The on-disk root directory is owned by root with the sticky bit and a named POSIX ACL granting `kentrino` rwx. Verify with `getfacl -p /volume1`. Samba protects the [legacy UGOS directories](docs/issues/ugos-directories.md) individually via systemd. The old NVMe image and settings archives do not back up HDD contents.
- For a failed service switch, inspect generations with `nixos-rebuild list-generations` on mars. If the previous generation is the intended one and has identical storage modes, use `nixos-rebuild switch --rollback`. For boot failures select the known-good generation in systemd-boot. Restore the matching source tree separately. A generation rollback cannot undo data or permission changes.
