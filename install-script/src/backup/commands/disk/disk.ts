import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  renameSync,
  rmdirSync,
  statfsSync,
  truncateSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  checkManifest,
  destination,
  diskSize,
  ensure,
  manifest,
  osDevice,
  rescue,
  run,
  text,
} from "@/lib/io";

export const diskFiles = ["disks.json", "raid.txt", "disk.img.zst", "source.sha256"];

export async function verifyImage(file: string, size: number, expected?: string) {
  const child = spawn("zstd", ["-dc", file], { stdio: ["ignore", "pipe", "inherit"] });
  const exited = once(child, "close").catch(() => [null]);
  const hash = createHash("sha256");
  let bytes = 0;
  try {
    for await (const buffer of child.stdout) {
      bytes += buffer.length;
      ensure(bytes <= size, "Image larger than expected");
      if (expected !== undefined) hash.update(buffer);
    }
    ensure((await exited)[0] === 0 && bytes === size, "Invalid or incomplete zstd stream");
    if (expected !== undefined) {
      ensure(hash.digest("hex") === expected, "Level 2 failed: NVMe SHA-256 mismatch");
      console.log("Level 2 verified:", bytes, "bytes match the source SHA-256");
    }
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

type Collect = (task: string, path: string, ...args: number[]) => void;

// Only advance the checkpoint after a full, independently readable zstd frame.
export async function capture(
  dir: string,
  device: string,
  size: number,
  chunk: number,
  collect: Collect,
) {
  const path = (name: string) => join(dir, name);
  const partial = path("disk.img.zst.partial");
  const checkpoint = path("checkpoint");
  mkdirSync(path(".capturing"));
  try {
    const [id, start, packed, ...extra] = text(checkpoint).trim().split(/\s+/);
    let offset = Number(start);
    const compressed = Number(packed);
    ensure(
      id === device &&
        !extra.length &&
        Number.isSafeInteger(offset) &&
        offset >= 0 &&
        offset <= size &&
        (offset === size || offset % chunk === 0) &&
        Number.isSafeInteger(compressed) &&
        compressed >= 0 &&
        lstatSync(partial).isFile() &&
        lstatSync(partial).size >= compressed &&
        !existsSync(path("disk.img.zst")),
      "Invalid resume directory or checkpoint",
    );
    truncateSync(partial, compressed);
    const space = statfsSync(dir);
    ensure(
      space.bavail * space.bsize >= size - offset + 5 * 2 ** 30,
      "Need remaining raw bytes plus 5 GiB free",
    );
    collect("dump-disks", path("disks.json"));
    collect("dump-raid", path("raid.txt"));
    const frame = path("frame.tmp");
    while (offset < size) {
      const length = Math.min(chunk, size - offset);
      console.log(`Reading ${offset} / ${size}`);
      collect("dump-os", frame, offset, length);
      await verifyImage(frame, length);
      // The native append path avoids buffering a whole frame in JS.
      run(["cat", frame], { output: partial, append: true });
      offset += length;
      writeFileSync(path("checkpoint.tmp"), `${device} ${offset} ${lstatSync(partial).size}\n`);
      renameSync(path("checkpoint.tmp"), checkpoint);
      unlinkSync(frame);
    }
    console.log("Re-reading the source NVMe for Level 2 verification...");
    collect("hash-os", path("source.sha256"));
    await verifyImage(partial, size, text(path("source.sha256")).trim());
    renameSync(partial, path("disk.img.zst"));
    writeFileSync(path("SHA256SUMS"), await manifest(dir, diskFiles));
    await checkManifest(dir, diskFiles);
    unlinkSync(checkpoint);
  } finally {
    rmdirSync(path(".capturing"));
  }
}

export async function backupDisk(ip: string, resume?: string) {
  const device = osDevice();
  const dir = resume ? resolve(resume) : destination("nvme-");
  initialize(dir, device, resume !== undefined);
  await capture(dir, device, diskSize, 2 ** 30, (task, file, ...args) =>
    rescue(ip, join(import.meta.dirname, "scripts", task + ".sh"), file, args),
  );
}

export function initialize(dir: string, device: string, resume: boolean) {
  if (resume) console.log("Resuming:", dir);
  else {
    writeFileSync(join(dir, "disk.img.zst.partial"), "", { flag: "wx" });
    writeFileSync(join(dir, "checkpoint"), device + " 0 0\n", { flag: "wx" });
  }
}
