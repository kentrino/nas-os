[日本語](README.ja.md)

# Phase 1 — Build and boot the mars rescue USB

For Pleiades, follow the [dedicated USB and direct capture instructions](../install-script/src/usb/README.md). Flashing with Etcher destroys the backup partition.

Complete [Phase 0](../install-script/src/backup/README.md#live) first. The NixOS live system provides SSH and disk tools. It starts no backup or installation automatically.

## Prepare the keys

Follow [key management](../docs/keys.md) (Japanese). The build decrypts the SSH public key. The USB boots without an age identity. From this directory compare both fingerprints.

```sh
export SOPS_AGE_KEY_FILE="$PWD/../secrets/rescue.key"
sops decrypt --output-type binary rescue.sops.json | ssh-keygen -lf -
ssh-keygen -lf ~/.ssh/mars.pub
```

Only when changing the SSH key, update the ciphertext, commit it and rebuild.

```sh
sops encrypt --age "$(age-keygen -y "$SOPS_AGE_KEY_FILE")" --input-type binary --output-type json ~/.ssh/mars.pub > rescue.sops.json.new && mv rescue.sops.json.new rescue.sops.json
```

## Build the ISO

1. Check the GitHub remote and register the secret once with `gh secret set RESCUE_AGE_KEY < ../secrets/rescue.key`.
2. Run **Actions → Build mars rescue ISO → Run workflow** on a trusted branch containing this directory and the [workflow](../.github/workflows/rescue.yml).
3. Use [Phase 2](../install-script/src/download/README.md) within one day. Alternatively, extract the artifact here and run the commands below. For a local build, use `../install-script/src/mars.ts build` on a trusted x86_64 Linux Nix builder with Node.js 24 and pnpm, age, sops, ssh-keygen and shasum, then run the same commands.

```sh
shasum -a 256 -c SHA256SUMS &&
  age -d -i ../secrets/rescue.key -o mars-rescue.iso mars-rescue.iso.age
```

Flash the decrypted ISO using a tool such as balenaEtcher. Check the USB device and capacity first. Flashing erases the selected device.

## Boot and verify SSH

Shut down UGOS cleanly. Keep all four HDDs connected for RAID inspection. Connect Ethernet, display and keyboard, choose USB in UEFI and check cooling and watchdog stability. Run these commands on the live console.

```sh
hostname
ip -br addr
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Confirm `mars-rescue`. On the Mac substitute the DHCP address and match the host fingerprint against the console before accepting.

```sh
ssh -i ~/.ssh/mars -o IdentitiesOnly=yes -o HostKeyAlias=mars-rescue root@192.168.0.191
```

If rebooting changes the host key, verify the new fingerprint locally before using `ssh-keygen -R mars-rescue` and reconnecting. Leave the UGOS entry intact.

## Inspect before capture

Run these commands in the SSH session.

```sh
lsblk -o NAME,SIZE,MODEL,SERIAL,TYPE,FSTYPE,MOUNTPOINTS
swapon --show
ls /sys/block/md*
```

Identify the 119 GiB NVMe by model and serial. Stop for mounted partitions, active NVMe swap or unexpected md devices. Normally the last command finds no matches. Check each HDD's second partition by name with a command such as `mdadm --examine /dev/sda2`. LVM above the arrays stays hidden while they are inactive.

The USB provides no hardware write protection. Preserve HDD data separately and leave the disks intact until recovery is verified. Run [Phase 3](../install-script/src/backup/README.md#disk) on the Mac.
