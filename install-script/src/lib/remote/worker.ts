import { diskFiles, type DiskTask } from "@/backup/commands/disk/disk";
import { captureUsb } from "@/usb/commands/capture/worker";
import { ensure } from "../io";
import { collect } from "./collect";
import { checkTarget, preflight } from "./preflight";
import { copyFile, withBackup } from "./usb";

export type Request =
  | { task: DiskTask; args: number[] }
  | { task: "check" }
  | { task: "capture"; name: string; resume: boolean }
  | { task: "copy"; name: string; file: string };

async function execute(device: string, size: number, request: Request) {
  if (request.task === "check") return checkTarget(preflight(device, size));
  if (request.task === "capture" || request.task === "copy") {
    ensure(/^nvme-\d{8}T\d{6}Z$/.test(request.name), "Invalid backup name");
    const resolved = preflight(device, size);
    if (request.task === "capture") {
      return withBackup(resolved, "rw", (base) =>
        captureUsb(base, device, size, request.name, request.resume),
      );
    }
    ensure([...diskFiles, "SHA256SUMS"].includes(request.file), "Invalid backup file");
    return withBackup(resolved, "ro", async (base) => copyFile(base, request.name, request.file));
  }
  collect(device, size, request.task, request.args);
}

process.umask(0o077);
const { device, size, request } = JSON.parse(Buffer.from(process.argv[2], "base64").toString());
await execute(device, size, request);
