import type { Exec } from "hacksh";
import { remote } from "@/lib/remote";
import { join } from "node:path";
import { checkManifest, destination, diskSize, text } from "@/lib/io";
import { diskFiles, verifyImage } from "@/backup/commands/disk/disk";
import { backup } from "@/usb/mount";

export async function copy(exec: Exec, ip: string, name: string) {
  backup.parse(name);
  const dir = destination("nvme-");
  await using $ = remote(exec, ip);
  for (const file of [...diskFiles, "SHA256SUMS"]) {
    await $({ task: "copy", name, file }, join(dir, file));
  }
  await checkManifest(dir, diskFiles);
  await verifyImage(join(dir, "disk.img.zst"), diskSize, text(join(dir, "source.sha256")).trim());
}
