import { join } from "node:path";
import { checkManifest, destination, diskSize, rescueScript, text } from "@/lib/io";
import { diskFiles, verifyImage } from "@/backup/commands/disk/disk";
import { backup, mount } from "@/usb/mount";

export async function copy(ip: string, name: string) {
  backup.parse(name);
  const dir = destination("nvme-");
  for (const file of [...diskFiles, "SHA256SUMS"]) {
    const body = `mode=ro
${mount()}
cd "$work/data"
[[ -d ${name} && ! -L ${name} ]]
cd ${name}
[[ ! -e checkpoint && ! -e .capturing && -f ${file} && ! -L ${file} ]]
cat ${file}
cd /
`;
    rescueScript(ip, body, join(dir, file));
  }
  await checkManifest(dir, diskFiles);
  await verifyImage(join(dir, "disk.img.zst"), diskSize, text(join(dir, "source.sha256")).trim());
}
