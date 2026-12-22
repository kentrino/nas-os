import { lstatSync, mkdtempSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { ensure, run } from "../io";
import { query } from "./preflight";

function partition(resolved: string) {
  const media = query("findmnt", "-nro", "SOURCE", "--mountpoint", "/iso");
  ensure(/^\/dev\/sd[a-z]+1$/.test(media), "Unexpected boot partition");
  const parent = media.slice(0, -1);
  const backup = parent + "2";
  ensure(
    parent !== resolved && query("lsblk", "-dnro", "TRAN", parent) === "usb",
    "Expected USB boot disk",
  );
  ensure(query("lsblk", "-dnro", "PTTYPE", parent) === "gpt", "Expected GPT");
  ensure(
    query("lsblk", "-nrpo", "NAME", parent) === [parent, media, backup].join("\n"),
    "Unexpected USB layout",
  );
  function check(part: string, key: string, value: string, probe = false) {
    ensure(
      query("blkid", "-s", key, ...(probe ? ["-p"] : []), "-o", "value", part) === value,
      "Unexpected " + key + " on " + part,
    );
  }
  check(media, "LABEL", "MARSRESCUE");
  check(media, "TYPE", "vfat");
  ensure(query("blockdev", "--getsize64", media) === "8589934592", "Invalid rescue size");
  check(backup, "LABEL", "MARSBACKUP");
  check(backup, "TYPE", "ext4");
  check(backup, "PART_ENTRY_TYPE", "0fc63daf-8483-4772-8e79-3d69d8477de4", true);
  ensure(!query("lsblk", "-nro", "MOUNTPOINTS", backup), "Backup partition already mounted");
  return backup;
}

export async function withBackup(
  resolved: string,
  mode: "ro" | "rw",
  action: (base: string) => Promise<void>,
) {
  const backup = partition(resolved);
  const base = mkdtempSync("/tmp/mars-");
  let mounted = false;
  try {
    run(["mount", "-t", "ext4", "-o", mode + ",nosuid,nodev,noexec", backup, base]);
    mounted = true;
    ensure(
      query("findmnt", "-nro", "SOURCE", "--mountpoint", base) === backup,
      "Wrong mounted partition",
    );
    await action(base);
    if (mode === "rw") run(["sync", "-f", base]);
  } finally {
    if (mounted) run(["umount", base]);
    rmdirSync(base);
  }
}

export function copyFile(base: string, name: string, file: string) {
  const dir = join(base, name);
  ensure(lstatSync(dir).isDirectory(), "Unsafe backup directory");
  for (const marker of ["checkpoint", ".capturing"]) {
    ensure(!lstatSync(join(dir, marker), { throwIfNoEntry: false }), "Incomplete backup");
  }
  const path = join(dir, file);
  ensure(lstatSync(path).isFile(), "Unsafe backup file");
  run(["cat", path], { interactive: true });
}
