import { identity } from "./commands/inspect/identity";
import { physical, plist, inspect } from "./commands/inspect/inspect";
import { closeSync, existsSync, mkdtempSync, openSync, readSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasCommand, ensure, run } from "@/lib/io";

const iso = join(import.meta.dirname, "../download/mars-rescue.iso");
const esp = "C12A7328-F81F-11D2-BA4B-00A0C93EC93B";
const linux = "0FC63DAF-8483-4772-8E79-3D69D8477DE4";
const sectors = 8 * 2 ** 21;
const diskutil = "/usr/sbin/diskutil";

function confirm(id: string) {
  const fd = openSync("/dev/tty", "r+");
  try {
    const phrase = "ERASE PLEIADES " + id;
    writeSync(fd, "All partitions will be lost. Type " + phrase + ": ");
    const data = Buffer.alloc(128);
    const n = readSync(fd, data, 0, data.length, null);
    ensure(data.toString("utf8", 0, n) === phrase + "\n", "Cancelled");
  } finally {
    closeSync(fd);
  }
}

function sudo(...args: string[]) {
  run(["/usr/bin/sudo", ...args], { interactive: true });
}

function checkLayout(id: string) {
  const disk = physical(id);
  const parts = plist("list", "-plist", id).AllDisksAndPartitions[0].Partitions;
  ensure(
    parts.length === 2 &&
      parts[0].Content === "EFI" &&
      parts[0].Size === sectors * 512 &&
      [linux, "Linux Filesystem", "Linux"].includes(parts[1].Content) &&
      parts[1].Size > disk.bytes - 9 * 2 ** 30,
    "Unexpected Rescue / Backup layout",
  );
}

function tools() {
  const mkfs = join(run(["brew", "--prefix", "e2fsprogs"]).trim(), "sbin/mkfs.ext4");
  const debug = join(mkfs, "../debugfs");
  ensure(
    existsSync(mkfs) && existsSync(debug) && hasCommand("xorriso"),
    "brew install e2fsprogs xorriso",
  );
  return { mkfs, debug };
}

function extract(work: string) {
  const dir = join(work, "iso");
  // ISO 9660 primary volume descriptor at logical sector 16.
  const fd = openSync(iso, "r");
  try {
    const header = Buffer.alloc(72);
    ensure(
      readSync(fd, header, 0, header.length, 16 * 2048) === header.length &&
        header[0] === 1 &&
        header.toString("ascii", 1, 6) === "CD001" &&
        header.toString("ascii", 40, 72).trim() === "MARSRESCUE",
      "Rebuild the MARSRESCUE ISO first",
    );
  } finally {
    closeSync(fd);
  }
  run(["xorriso", "-osirrox", "on", "-indev", iso, "-extract", "/", dir]);
  for (const file of [
    "EFI/BOOT/BOOTX64.EFI",
    "EFI/BOOT/grub.cfg",
    "EFI/nixos-installer-image",
    "nix-store.squashfs",
  ]) {
    ensure(existsSync(join(dir, file)), "Missing " + file);
  }
  ensure(
    !run(["find", dir, "!", "-type", "d", "!", "-type", "f", "-print"]).trim(),
    "Unexpected non-regular ISO entry",
  );
  ensure(!run(["find", dir, "-size", "+4294967295c"]).trim(), "ISO file too large for FAT32");
  return dir;
}

function mounted(id: string) {
  run([diskutil, "mount", id + "s1"]);
  const part = plist("info", "-plist", id + "s1");
  ensure(
    part.VolumeName === "MARSRESCUE" && part.MountPoint?.startsWith("/Volumes/"),
    "Wrong rescue volume",
  );
  return part.MountPoint as string;
}

export function media(target: string, prepare: boolean, erase: boolean) {
  const selected = prepare ? inspect(target) : undefined;
  const initial = selected ?? physical(target);
  const id = initial.id;
  console.log(initial, "8 GiB FAT32 MARSRESCUE + remaining unencrypted ext4 MARSBACKUP");
  const { mkfs, debug } = tools();
  const work = mkdtempSync(join(tmpdir(), "mars-iso-"));
  try {
    const dir = extract(work);
    if (selected) {
      if (!erase) return console.log("Dry run only. No disk changes.");
      confirm(selected.deviceId);
      sudo("-v");
      const current = inspect(target);
      const write = (...args: string[]) => {
        ensure(identity(id, target).connection === selected.connection, "USB reconnected");
        sudo(...args);
      };
      ensure(
        current.volume === selected.volume &&
          current.partition === selected.partition &&
          current.id === id &&
          current.bytes === initial.bytes,
        "Pleiades changed",
      );
      const dev = "/dev/" + id;
      const gpt = (...args: string[]) => {
        run([diskutil, "unmountDisk", id]);
        write("/usr/sbin/gpt", ...args, dev);
      };
      gpt("destroy");
      gpt("create", "-f");
      gpt("add", "-i", "1", "-b", "2048", "-s", String(sectors), "-t", esp);
      const remaining = Math.floor((initial.bytes / 512 - 2048 - sectors - 33) / 2048) * 2048;
      gpt("add", "-i", "2", "-b", String(2048 + sectors), "-s", String(remaining), "-t", linux);
      checkLayout(id);
      run([diskutil, "unmountDisk", id]);
      write("/sbin/newfs_msdos", "-F", "32", "-v", "MARSRESCUE", "/dev/r" + id + "s1");
      write(mkfs, "-F", "-m", "0", "-L", "MARSBACKUP", "/dev/r" + id + "s2");
    }
    checkLayout(id);
    const mount = mounted(id);
    try {
      if (selected) {
        ensure(identity(id, target).connection === selected.connection, "USB reconnected");
        sudo("/bin/cp", "-RX", dir + "/.", mount);
        run(["sync"]);
      }
      const files = run(["find", ".", "-type", "f"], { cwd: dir }).trim().split("\n");
      for (const file of files) run(["cmp", join(dir, file), join(mount, file)]);
      const stats = run(["sudo", debug, "-R", "stats", "/dev/r" + id + "s2"]);
      ensure(
        /^Filesystem volume name:\s+MARSBACKUP$/m.test(stats) &&
          /Filesystem features:.*\bextent\b/.test(stats),
        "Invalid ext4 backup volume",
      );
      console.log("Verified USB partition map, rescue files and backup filesystem.");
    } finally {
      run([diskutil, "unmount", id + "s1"]);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
