[日本語](README.ja.md)

# mars migration tools

One-time UGOS → NixOS migration CLI and rescue ISO flake for `mars`. For ongoing NixOS operation, see [`nixos/`](../nixos/README.md) and [`AGENTS.md`](../AGENTS.md).

For Pleiades, follow the [dedicated USB and direct capture instructions](src/usb/README.md). Flashing with Etcher destroys the backup partition.

Use Node.js 24.2+ and pnpm 10.33.2. From `migrate/`, run `pnpm install --frozen-lockfile`, then `pnpm mars --help`. Check each phase's prerequisites and the [key setup](../docs/keys.md).

| Phase | Command | Purpose |
| --- | --- | --- |
| [P0](src/backup/README.md#live) | `pnpm mars backup live` | Save live UGOS settings on the Mac |
| [P1](rescue-usb/README.md) | `pnpm mars build` | Build and encrypt the rescue ISO on Linux |
| [P2](src/download/README.md) | `pnpm mars download` | Download and decrypt the GitHub Actions artifact |
| [P3](src/usb/README.md) | `pnpm mars usb inspect` / `prepare` / `capture` | Prepare Pleiades USB and capture the offline NVMe image directly to USB |
| [P4](src/install/README.md) | `pnpm mars check rescue IP` / `pnpm mars install IP` | Run pre-install checks (no erase by default) |
| [P5](src/storage/README.md) | `pnpm mars storage PHASE0_DIR PHASE3_DIR` | Generate RAID inventory without enabling storage |

**Installing in P4 erases UGOS and all data on the internal NVMe.** Verify P0 and P3, disconnect the HDDs and follow the P4 instructions.

These checks run without connecting to the NAS. The last command reads the actual backup files.

```sh
pnpm mars test --nix
pnpm mars check config
pnpm mars backup verify PHASE0_DIR PHASE3_DIR
```

## Development

`migrate/` is the standalone `@ugreen/mars` package. TypeScript imports starting with `@/` resolve to `migrate/src/`.
Run `pnpm check` for Vite+ lint, formatting checks, type checking and Vitest. Use `pnpm lint`, `pnpm fmt:check`, `pnpm typecheck` or `pnpm test` individually. Run `pnpm fmt` to format sources.
Use `MARS_TEST_NIX=1 pnpm check` or `pnpm mars test --nix` to include Nix configuration tests.
