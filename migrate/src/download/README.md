[日本語](README.ja.md)

# Phase 2 — Download the rescue ISO

For Pleiades, follow the [dedicated USB and direct capture instructions](../usb/README.md). Flashing with Etcher destroys the backup partition.

Check that the latest `mars-rescue` artifact came from a trusted build. Install Node.js 24 and pnpm, authenticate GitHub CLI and prepare age, shasum and the [rescue key](../../../docs/keys.md). From the repository root run the following command.

```sh
./install-script/src/mars.ts download
```

The command checks SHA-256 and decrypts the artifact using `secrets/rescue.key`. It replaces `install-script/src/download/mars-rescue.iso` only on success. Git ignores the ISO and temporary files. Artifacts expire after one day. Repeat [Phase 1](../../../p1-rescue-usb/README.md) if needed.

## Write the USB

Check the USB device and capacity before flashing the ISO with balenaEtcher or a similar tool. Flashing erases the selected device. Follow the [Phase 1 boot instructions](../../../p1-rescue-usb/README.md) to verify the SSH host key, then continue to [Phase 3](../backup/README.md#disk).
