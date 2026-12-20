[日本語](README.ja.md)

# Phase 2 — Download the rescue ISO

Check that the latest `mars-rescue` artifact came from a trusted build. Install Bun, authenticate GitHub CLI and prepare age, shasum and the [rescue key](../docs/keys.md). From the repository root run the following commands.

```sh
bun install --cwd p2-rescue-download --frozen-lockfile
bun run --cwd p2-rescue-download download
```

The command checks SHA-256 and decrypts the artifact using `secrets/rescue.key`. It replaces `p2-rescue-download/mars-rescue.iso` only on success. Git ignores the ISO and temporary files. Artifacts expire after one day. Repeat [Phase 1](../p1-rescue-usb/README.md) if needed.

## Write the USB

Check the USB device and capacity before flashing the ISO with balenaEtcher or a similar tool. Flashing erases the selected device. Follow the [Phase 1 boot instructions](../p1-rescue-usb/README.md) to verify the SSH host key, then continue to [Phase 3](../p3-disk-backup/README.md).
