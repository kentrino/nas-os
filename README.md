[日本語](README.ja.md)

# mars

For Pleiades, follow the [dedicated USB and direct capture instructions](install-script/src/usb/README.md). Flashing with Etcher destroys the backup partition.

Use Node.js 24.2+ and pnpm 10.33.2. From the repository root run `pnpm install --frozen-lockfile`, then `pnpm mars --help`. Check each phase's prerequisites and the [key setup](docs/keys.md).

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


## Development

The pnpm workspace contains `@ugreen/mars` in `install-script`. TypeScript imports starting with `@/` resolve to `install-script/src/`.
Run `pnpm check` for Vite+ lint, formatting checks, type checking and Vitest. Use `pnpm lint`, `pnpm fmt:check`, `pnpm typecheck` or `pnpm test` individually. Run `pnpm fmt` to format sources.
Use `pnpm mars test --nix` to include Nix configuration tests.
