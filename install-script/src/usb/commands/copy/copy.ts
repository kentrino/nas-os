import { remote } from "@/lib/remote";
import { join } from "node:path";
import { checkManifest, destination, diskSize, text } from "@/lib/io";
import { diskFiles, verifyImage } from "@/backup/commands/disk/disk";
import { backup } from "@/usb/mount";

export async function copy(ip: string, name: string) {
  backup.parse(name);
  const dir = destination("nvme-");
  using $ = remote(ip);
  for (const file of [...diskFiles, "SHA256SUMS"]) {
    $({ task: "copy", name, file }, join(dir, file));
  }
  await checkManifest(dir, diskFiles);
  await verifyImage(join(dir, "disk.img.zst"), diskSize, text(join(dir, "source.sha256")).trim());
}
