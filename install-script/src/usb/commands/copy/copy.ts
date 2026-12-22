import { withBackup, type Mounted } from "@/lib/remote/usb";
import { remote, command } from "@/lib/remote";
import { join } from "node:path";
import { checkManifest, osDevice, destination, diskSize, text } from "@/lib/io";
import { diskFiles, verifyImage } from "@/backup/commands/disk/disk";
import { backup } from "@/usb/mount";

export async function copy(ip: string, name: string) {
  backup.parse(name);
  const dir = destination("nvme-");
  await using $ = remote(ip);
  await withBackup($, osDevice(), diskSize, "ro", (usb) => copyFiles(usb, name, dir));
  await checkManifest(dir, diskFiles);
  await verifyImage(join(dir, "disk.img.zst"), diskSize, text(join(dir, "source.sha256")).trim());
}

export async function copyFiles(usb: Mounted, name: string, dir: string) {
  backup.parse(name);
  for (const file of [...diskFiles, "SHA256SUMS"]) {
    await usb.download(
      command`[[ -d ${name} && ! -L ${name} ]]
cd ${name}
[[ ! -e checkpoint && ! -L checkpoint && ! -e .capturing && ! -L .capturing && -f ${file} && ! -L ${file} ]]
cat ${file}`,
      join(dir, file),
    );
  }
}
