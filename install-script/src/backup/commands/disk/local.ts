import type { Exec } from "hacksh";
import { resolve } from "node:path";
import { destination, diskSize, osDevice } from "@/lib/io";
import { remote } from "@/lib/remote";
import { capture, initialize } from "./disk";

export async function backupDisk(exec: Exec, ip: string, resume?: string) {
  const device = osDevice();
  const dir = resume ? resolve(resume) : destination("nvme-");
  initialize(dir, device, resume !== undefined);
  await using $ = remote(exec, ip);
  await capture(dir, device, diskSize, 2 ** 30, (task, file, ...args) => $({ task, args }, file));
}
