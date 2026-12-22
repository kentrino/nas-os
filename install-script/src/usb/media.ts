import { cleanupIso } from "./cleanup";
import { getContext, type Prompter } from "hacksh";
import { identity } from "./commands/inspect/identity";
import { physical, plist, inspect } from "./commands/inspect/inspect";
import { closeSync, existsSync, mkdtempSync, openSync, readSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensure } from "@/lib/io";

const iso = join(import.meta.dirname, "../download/mars-rescue.iso");
const esp = "C12A7328-F81F-11D2-BA4B-00A0C93EC93B";
const linux = "0FC63DAF-8483-4772-8E79-3D69D8477DE4";
const rescueBytes = 8 * 2 ** 30;
const diskutil = "/usr/sbin/diskutil";

export async function confirmUsbErase(prompt: Pick<Prompter, "text">, id: string) {
  const phrase = "ERASE PLEIADES " + id;
  const answer = await prompt.text({
    message: `Pleiades の全パーティションを消去します。続行するには「${phrase}」を入力してください`,
  });
  ensure(answer === phrase, "確認文が一致しないため中止しました。USB は変更していません。");
}

async function showProgress(label: string, action: () => Promise<void>) {
  const { logger } = getContext();
  logger.step(label);
  const start = Date.now();
  const timer = setInterval(
    () => logger.info(`${label}（${Math.floor((Date.now() - start) / 1000)}秒経過）`),
    5000,
  );
  try {
    await action();
  } finally {
    clearInterval(timer);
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

export function partitionArgs(id: string) {
  ensure(/^disk[0-9]+$/.test(id), "Expected a whole disk identifier");
  return [
    "partitionDisk",
    "-noEFI",
    "/dev/" + id,
    "GPT",
    "%" + esp + "%",
    "%noformat%",
    rescueBytes + "B",
    "%" + linux + "%",
    "%noformat%",
    "R",
  ];
}

async function checkLayout(id: string) {
  const disk = await physical(id);
  const parts = (await plist("list", "-plist", id)).AllDisksAndPartitions[0].Partitions;
  ensure(
    parts.length === 2 &&
      parts[0].Content === "EFI" &&
      parts[0].DeviceIdentifier === id + "s1" &&
      parts[0].Size === rescueBytes &&
      parts[1].DeviceIdentifier === id + "s2" &&
      [linux, "Linux Filesystem", "Linux"].includes(parts[1].Content) &&
      parts[1].Size > disk.bytes - 9 * 2 ** 30,
    "Unexpected Rescue / Backup layout",
  );
}

// Resolve before sudo, whose PATH may omit the active Nix profile.
async function tool(name: string, pkg: string) {
  const { exec } = getContext();
  const result = await exec("/usr/bin/which", [name], { reject: false, display: false });
  ensure(
    result.status === "succeeded" && result.stdout.startsWith("/"),
    `Cannot find ${name} on PATH. Add nixpkgs#${pkg} to the Mac environment.`,
  );
  return result.stdout.trim();
}

async function extract(work: string) {
  const { exec } = getContext();
  const xorriso = await tool("xorriso", "xorriso");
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
  await exec(xorriso, ["-osirrox", "on", "-indev", iso, "-extract", "/", dir]);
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

// After formatting, the APFS volume is gone and the disk number may have changed.
export async function resumeTarget(target: string) {
  const { AllDisksAndPartitions } = await plist("list", "-plist", "external", "physical");
  const candidates = AllDisksAndPartitions.filter(
    (disk: { Partitions?: { VolumeName?: string }[] }) =>
      disk.Partitions?.[0]?.VolumeName === "MARSRESCUE",
  );
  ensure(
    candidates.length === 1,
    "Connect exactly one MARSRESCUE USB. Reconnect it if the label is missing.",
  );
  const id = candidates[0].DeviceIdentifier;
  await checkLayout(id);
  return { id, ...(await identity(id, target)) };
}

type Mode = { kind: "verify" | "resume" | "dry-run" } | { kind: "erase"; prompt: Prompter };

export async function media(target: string, mode: Mode) {
  const { exec, logger } = getContext();
  const selected =
    mode.kind === "erase" || mode.kind === "dry-run" ? await inspect(target) : undefined;
  const source = mode.kind === "resume" ? await resumeTarget(target) : selected;
  const id = source?.id ?? target;
  if (!source) await checkLayout(id);
  logger.info("USB: " + id + " (8 GiB FAT32 MARSRESCUE + ext4 MARSBACKUP)");
  const debug = await tool("debugfs", "e2fsprogs");
  const work = mkdtempSync(join(tmpdir(), "mars-iso-"));
  try {
    const dir = await extract(work);
    if (selected) {
      const mkfs = await tool("mkfs.ext4", "e2fsprogs");
      if (mode.kind !== "erase") return "Dry run only. No disk changes.";
      await confirmUsbErase(mode.prompt, selected.deviceId);
      await sudo("-v");
      const current = await inspect(target);
      const checkConnection = async () => {
        ensure((await identity(id, target)).connection === selected.connection, "USB reconnected");
      };
      const write = async (...args: string[]) => {
        await checkConnection();
        await sudo(...args);
      };
      ensure(
        current.volume === selected.volume &&
          current.partition === selected.partition &&
          current.id === id &&
          current.bytes === selected.bytes,
        "Pleiades changed",
      );
      // Disk Arbitration handles unmounting and GPT replacement together.
      // Suppress the default EFI slice so the 8 GiB rescue partition is s1.
      await checkConnection();
      await exec(diskutil, partitionArgs(id), { stdout: "print", stderr: "print" });
      await checkLayout(id);
      await exec(diskutil, ["unmountDisk", id]);
      await write("/sbin/newfs_msdos", "-F", "32", "-v", "MARSRESCUE", "/dev/r" + id + "s1");
      await showProgress("MARSBACKUP を ext4 で初期化中", () =>
        write(mkfs, "-F", "-m", "0", "-L", "MARSBACKUP", "/dev/r" + id + "s2"),
      );
    }
    if (!selected) await sudo("-v");
    await checkLayout(id);
    if (source)
      ensure((await identity(id, target)).connection === source.connection, "USB reconnected");
    const slice = id + "s1";
    const before = await plist("info", "-plist", slice);
    ensure(!before.MountPoint, "Unmount MARSRESCUE before continuing");
    // macOS filters root-owned EFI slices out of unprivileged mount requests.
    await sudo(diskutil, "mount", ...(source ? [] : ["readOnly"]), "nobrowse", slice);
    try {
      const part = await plist("info", "-plist", slice);
      ensure(
        part.DeviceIdentifier === slice &&
          part.VolumeName === "MARSRESCUE" &&
          part.FilesystemType === "msdos" &&
          part.MountPoint?.startsWith("/Volumes/") &&
          (!source || part.WritableVolume),
        "Wrong rescue volume",
      );
      const mount = part.MountPoint as string;
      const stats = (await exec("sudo", [debug, "-R", "stats", "/dev/r" + id + "s2"])).stdout;
      ensure(
        /^Filesystem volume name:\s+MARSBACKUP$/m.test(stats) &&
          /Filesystem features:.*\bextent\b/.test(stats),
        "Invalid ext4 backup volume",
      );
      if (source) {
        ensure((await identity(id, target)).connection === source.connection, "USB reconnected");
        await showProgress("MARSRESCUE に ISO をコピー中", async () => {
          await sudo("/bin/cp", "-nRX", dir + "/.", mount);
          await exec("sync", []);
        });
      }
      const files = (await exec("find", [".", "-type", "f"], { cwd: dir })).stdout
        .trim()
        .split("\n");
      await showProgress(`USB と ISO の ${files.length} ファイルを照合中`, async () => {
        for (const [index, file] of files.entries()) {
          if (index % 50 === 0 || file === "./nix-store.squashfs")
            logger.info(`${index + 1}/${files.length}  ${file}`);
          await exec("cmp", [join(dir, file), join(mount, file)], { display: false });
        }
      });
      return "Verified USB partition map, rescue files and backup filesystem.";
    } finally {
      await sudo(diskutil, "unmount", slice);
    }
  } finally {
    cleanupIso(work);
  }
}
