[日本語](README.ja.md)

# mars

For Pleiades, follow the [dedicated USB and direct capture instructions](install-script/src/usb/README.md). Flashing with Etcher destroys the backup partition.

Install Bun and run `./install-script/src/mars.ts --help` from the repository root. Check each phase's prerequisites and the [key setup](docs/keys.md).

| Phase | Command | Purpose |
|---|---|---|
| [P0](install-script/src/backup/README.md#live) | `./install-script/src/mars.ts backup live` | Save live UGOS settings on the Mac |
| [P1](p1-rescue-usb/README.md) | `./install-script/src/mars.ts build` | Build and encrypt the rescue ISO on Linux |
| [P2](install-script/src/download/README.md) | `./install-script/src/mars.ts download` | Download and decrypt the GitHub Actions artifact |
| [P3](install-script/src/backup/README.md#disk) | `./install-script/src/mars.ts backup disk IP [INCOMPLETE_DIR]` | Capture or resume the offline NVMe image and verify through Level 2 |
| [P4](install-script/src/install/README.md) | `./install-script/src/mars.ts install IP PHASE0_DIR PHASE3_DIR` | Run pre-install checks (no erase by default) |
| [P5](install-script/src/storage/README.md) | `./install-script/src/mars.ts storage PHASE0_DIR PHASE3_DIR` | Generate RAID inventory without enabling storage |

**Installing in P4 erases UGOS and all data on the internal NVMe.** Verify P0 and P3, disconnect the HDDs and follow the P4 instructions.

These checks run without connecting to the NAS. The last command reads the actual backup files.

```sh
./install-script/src/mars.ts test --nix
./install-script/src/mars.ts check config
./install-script/src/mars.ts backup verify PHASE0_DIR PHASE3_DIR
```
