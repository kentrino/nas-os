[日本語](README.ja.md)

# mars

NixOS configuration for the UGREEN NAS (`mars`).

## Layout

| Path | Purpose |
| --- | --- |
| [`nixos/`](nixos/README.md) | Long-lived NixOS flake for `mars` |
| [`AGENTS.md`](AGENTS.md) | Operational runbook for staging, deploying, verifying, and recovering `mars` |
| [`docs/keys.md`](docs/keys.md) | Age / SOPS key management |
| [`docs/issues/ugos-directories.md`](docs/issues/ugos-directories.md) | Protection notes for legacy UGOS directories on `/volume1` |
| [`migrate/`](migrate/README.md) | One-time UGOS → NixOS migration CLI, rescue USB flake, and Nix storage regression tests |

## Quick checks

```sh
(cd nixos && nix flake check --no-build --all-systems --no-update-lock-file "path:$PWD")
(cd migrate && MARS_TEST_NIX=1 pnpm check)
```

See [`AGENTS.md`](AGENTS.md) for deployment and verification procedures.
