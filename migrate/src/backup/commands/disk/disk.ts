import { getContext } from "hacksh";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { ensure } from "@/lib/io";

export const diskFiles = ["disks.json", "raid.txt", "disk.img.zst", "source.sha256"];

export async function verifyImage(file: string, size: number, expected?: string) {
  const child = spawn("zstd", ["-dc", file], { stdio: ["ignore", "pipe", "pipe"] });
  let diagnostic = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    diagnostic = (diagnostic + chunk).slice(-4096);
  });
  const exited = once(child, "close").catch(() => [null]);
  const hash = createHash("sha256");
  let bytes = 0;
  try {
    for await (const buffer of child.stdout) {
      bytes += buffer.length;
      ensure(bytes <= size, "Image larger than expected");
      if (expected !== undefined) hash.update(buffer);
    }
    ensure(
      (await exited)[0] === 0 && bytes === size,
      ("Invalid or incomplete zstd stream\n" + diagnostic).trim(),
    );
    if (expected !== undefined) {
      ensure(hash.digest("hex") === expected, "Level 2 failed: NVMe SHA-256 mismatch");
      getContext().logger.info(`Level 2 verified: ${bytes} bytes match the source SHA-256`);
    }
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

export type DiskTask = "dump-disks" | "dump-raid" | "dump-os" | "hash-os";

export function parseCheckpoint(
  record: string,
  device: string,
  size: number,
  chunk: number,
  bytes: number,
) {
  const [id, start, packed, ...extra] = record.trim().split(/\s+/);
  const offset = Number(start);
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
      bytes >= compressed,
    "Invalid resume directory or checkpoint",
  );
  return { offset, compressed };
}
