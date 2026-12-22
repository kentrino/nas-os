// Bundled on the Mac and run via stdin on mars-rescue, without npm access.
import { lstatSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { capture, initialize } from "@/backup/commands/disk/disk";
import { ensure } from "@/lib/io";
import { collect } from "@/lib/remote/collect";

export async function captureUsb(
  base: string,
  device: string,
  diskSize: number,
  name: string,
  resume: boolean,
) {
  const dir = join(base, name);

  if (!resume) mkdirSync(dir);
  ensure(lstatSync(dir).isDirectory(), "Unsafe backup directory");
  for (const entry of readdirSync(dir)) {
    const stat = lstatSync(join(dir, entry));
    ensure(stat.isFile() && stat.nlink === 1, "Unexpected entry in resume directory: " + entry);
  }
  initialize(dir, device, resume);
  await capture(dir, device, diskSize, 2 ** 30, (task, output, ...args) => {
    collect(device, diskSize, task, args, output);
  });
}
