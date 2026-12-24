[日本語](rex-domain.ja.md)

# Keep Rex on `*.ts.net` via Tailscale Serve

## Decision

Keep the Rex login server on `mars` exposed through Tailscale Serve (`https://mars.tailc3d865.ts.net:7297`) rather than a custom domain such as `rex.mars.hane.dad`.

## Rationale

- Tailscale Serve only terminates TLS for `*.ts.net` hostnames.
- `rex-login-server` listens on `tailnet-serve:///run/rex/serve.sock` and verifies both the Tailscale caller identity (`tailscale:kentrino@github`) and that the socket peer UID matches `tailscaled` (`root`).
- Fronting Rex with Caddy (`*.mars.hane.dad`) cannot forward that verified Tailscale identity and would require enabling an anonymous loopback listener (`allowAnonymous = true`), weakening per-user authorization across the tailnet.

## Consequences

- Per-user Tailscale authentication (`tailscale:kentrino@github`) stays enforced end-to-end without maintaining separate Caddy IP restrictions.
- The `rex` CLI automatically tries ports `443` and `7297`, so clients only need `mars.tailc3d865.ts.net` (or a short alias via `rex hosts`).
