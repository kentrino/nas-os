import { getContext } from "hacksh";
import { identity } from "./commands/inspect/identity";
import { physical, plist, inspect } from "./commands/inspect/inspect";
import { closeSync, existsSync, mkdtempSync, openSync, readSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensure } from "@/lib/io";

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

async function sudo(...args: string[]) {
  const { exec } = getContext();
  await exec("/usr/bin/sudo", args, {
    interactive: true,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
}

async function checkLayout(id: string) {
  const disk = await physical(id);
  const parts = (await plist("list", "-plist", id)).AllDisksAndPartitions[0].Partitions;
  ensure(
    parts.length === 2 &&
      parts[0].Content === "EFI" &&
      parts[0].Size === sectors * 512 &&
      [linux, "Linux Filesystem", "Linux"].includes(parts[1].Content) &&
      parts[1].Size > disk.bytes - 9 * 2 ** 30,
    "Unexpected Rescue / Backup layout",
  );
}

async function tools() {
  const { exec } = getContext();
  const mkfs = join(
    (await exec("brew", ["--prefix", "e2fsprogs"])).stdout.trim(),
    "sbin/mkfs.ext4",
  );
  const debug = join(mkfs, "../debugfs");
  ensure(
    existsSync(mkfs) &&
      existsSync(debug) &&
      (await exec("which", ["xorriso"], { reject: false })).status === "succeeded",
    "brew install e2fsprogs xorriso",
  );
  return { mkfs, debug };
}

async function extract(work: string) {
  const { exec } = getContext();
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
  await exec("xorriso", ["-osirrox", "on", "-indev", iso, "-extract", "/", dir]);
  for (const file of [
    "EFI/BOOT/BOOTX64.EFI",
    "EFI/BOOT/grub.cfg",
    "EFI/nixos-installer-image",
    "nix-store.squashfs",
  ]) {
    ensure(existsSync(join(dir, file)), "Missing " + file);
  }
  ensure(
    !(await exec("find", [dir, "!", "-type", "d", "!", "-type", "f", "-print"])).stdout.trim(),
    "Unexpected non-regular ISO entry",
  );
  ensure(
    !(await exec("find", [dir, "-size", "+4294967295c"])).stdout.trim(),
    "ISO file too large for FAT32",
  );
  return dir;
}

async function mounted(id: string) {
  const { exec } = getContext();
  await exec(diskutil, ["mount", id + "s1"]);
  const part = await plist("info", "-plist", id + "s1");
  ensure(
    part.VolumeName === "MARSRESCUE" && part.MountPoint?.startsWith("/Volumes/"),
    "Wrong rescue volume",
  );
  return part.MountPoint as string;
}

export async function media(target: string, prepare: boolean, erase: boolean) {
  const { exec } = getContext();
  const selected = prepare ? await inspect(target) : undefined;
  const initial = selected ?? (await physical(target));
  const id = initial.id;
  console.log(initial, "8 GiB FAT32 MARSRESCUE + remaining unencrypted ext4 MARSBACKUP");
  const { mkfs, debug } = await tools();
  const work = mkdtempSync(join(tmpdir(), "mars-iso-"));
  try {
    const dir = await extract(work);
    if (selected) {
      if (!erase) return console.log("Dry run only. No disk changes.");
      confirm(selected.deviceId);
      await sudo("-v");
      const current = await inspect(target);
      const write = async (...args: string[]) => {
        ensure((await identity(id, target)).connection === selected.connection, "USB reconnected");
        await sudo(...args);
      };
      ensure(
        current.volume === selected.volume &&
          current.partition === selected.partition &&
          current.id === id &&
          current.bytes === initial.bytes,
        "Pleiades changed",
      );
      const dev = "/dev/" + id;
      const gpt = async (...args: string[]) => {
        await exec(diskutil, ["unmountDisk", id]);
        await write("/usr/sbin/gpt", ...args, dev);
      };
      await gpt("destroy");
      await gpt("create", "-f");
      await gpt("add", "-i", "1", "-b", "2048", "-s", String(sectors), "-t", esp);
      const remaining = Math.floor((initial.bytes / 512 - 2048 - sectors - 33) / 2048) * 2048;
      await gpt(
        "add",
        "-i",
        "2",
        "-b",
        String(2048 + sectors),
        "-s",
        String(remaining),
        "-t",
        linux,
      );
      await checkLayout(id);
      await exec(diskutil, ["unmountDisk", id]);
      await write("/sbin/newfs_msdos", "-F", "32", "-v", "MARSRESCUE", "/dev/r" + id + "s1");
      await write(mkfs, "-F", "-m", "0", "-L", "MARSBACKUP", "/dev/r" + id + "s2");
    }
    await checkLayout(id);
    const mount = await mounted(id);
    try {
      if (selected) {
        ensure((await identity(id, target)).connection === selected.connection, "USB reconnected");
        await sudo("/bin/cp", "-RX", dir + "/.", mount);
        await exec("sync", []);
      }
      const files = (await exec("find", [".", "-type", "f"], { cwd: dir })).stdout
        .trim()
        .split("\n");
      for (const file of files) await exec("cmp", [join(dir, file), join(mount, file)]);
      const stats = (await exec("sudo", [debug, "-R", "stats", "/dev/r" + id + "s2"])).stdout;
      ensure(
        /^Filesystem volume name:\s+MARSBACKUP$/m.test(stats) &&
          /Filesystem features:.*\bextent\b/.test(stats),
        "Invalid ext4 backup volume",
      );
      console.log("Verified USB partition map, rescue files and backup filesystem.");
    } finally {
      await exec(diskutil, ["unmount", id + "s1"]);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
