[日本語](README.ja.md)

# mars NixOS configuration

This flake is the long-lived configuration. Use [Phase 4](../migrate/src/install/README.md) for the one-time installation and [Phase 5](../migrate/src/storage/README.md) for bringing existing data online.

| Path | Responsibility |
| --- | --- |
| `hosts/mars/default.nix` | Host settings, hardware, imports and storage stage |
| `hosts/mars/disk.nix` | Only the internal NVMe, identified by its verified by-id path |
| `hosts/mars/admin.sops.json` | Encrypted administrator public key |
| `hosts/mars/kentrino.sops.json` | Encrypted SSH public key for kentrino |
| `modules/networking/` | Wired DHCP and firewall |
| `modules/services/access.nix` | SSH and SOPS |
| `modules/storage/` | Assembly and mounting of existing mirrors |

Restore `hosts/mars/os-device.local` from the trusted Mac. Only this identifier is ignored. The Phase 5 RAID inventory `hosts/mars/storage.local.json` is tracked. See the [deployment runbook](../AGENTS.md). Never put private keys under this flake. See [key management](../docs/keys.md).

From this directory evaluate without deploying. Use a path flake to include local files.

```sh
nix flake check --no-build --all-systems --no-update-lock-file "path:$PWD"
nix eval --json "path:$PWD#nixosConfigurations.mars.config.mars.storage.enable"
```

For a storage mode change, build the next boot generation on the installed server from a trusted copy of this directory including the local files. Run `sudo nixos-rebuild boot --flake "path:$PWD#mars"`, review the result and reboot in a maintenance window. Avoid live transitions between RAID modes. Never rerun the installer for configuration changes.
