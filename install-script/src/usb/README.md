[日本語](README.ja.md)

# Dedicated mars USB

Keep the Mac connected during capture. It controls each chunk over SSH. The image stays on the NAS and the rescue ISO needs no Node.js.

Complete P0, rebuild the [rescue ISO](../../../p1-rescue-usb/README.md) on Linux with this revision and [download it](../download/README.md). On the Mac, run from the repository root.

```sh
pnpm install --frozen-lockfile
brew install xorriso e2fsprogs
mars=./install-script/src/mars.ts
"$mars" usb inspect
device=usb-XXXXXXXX
"$mars" usb prepare "$device"
```

Check model and capacity. Replace `usb-XXXXXXXX` with the displayed `deviceId` (USB serial prefixed with `usb-`). Missing or duplicate serials stop preparation. For verification and ejection, replace diskN with the current `id`. Preparation expects a single external APFS volume at /Volumes/Pleiades, 512-byte sectors and at least 150 GiB. The default is a dry run.

**The next --erase command destroys all data on the selected disk.** Save anything needed elsewhere first. Enter the confirmation at the terminal and allow sudo. Keep all devices connected until verification completes.

```sh
"$mars" usb prepare "$device" --erase
"$mars" usb verify diskN
diskutil eject diskN
```

The GPT contains an 8 GiB FAT32 EFI system partition MARSRESCUE and unencrypted ext4 MARSBACKUP in the remaining space. Ignore macOS prompts to initialize ext4. Preparation includes verification of files and filesystem metadata. Test boot separately. Reflashing the disk destroys backups.

Boot in UEFI mode with all four HDDs attached. Verify the SSH host key per P1. Substitute the actual address, capture name and directories below.

```sh
ip=192.168.0.191
"$mars" usb capture "$ip"
"$mars" usb copy "$ip" nvme-YYYYMMDDTHHMMSSZ
"$mars" backup verify PHASE0_DIR PHASE3_DIR
```

Capture writes directly to the boot USB and performs Level 2 verification. Save the printed nvme-… name. To resume, pass it after the IP to capture. See [P3](../backup/README.md#disk) for stale locks. Copy needs 125 GiB free on the Mac and verifies the independent copy over SSH. Use the printed Mac directory as PHASE3_DIR. Protect both copies and preserve shared data separately. Shut down, disconnect all HDDs and boot the same USB for [P4](../install/README.md).
