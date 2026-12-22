// Bundled on the Mac and run from tmpfs on mars-rescue, without npm access.
import { lstatSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { capture, initialize } from "@/backup/commands/disk/disk";
import { ensure, run } from "@/lib/io";

const [base, device, name, mode, bytes, encoded] = process.argv.slice(2);
const diskSize = Number(bytes);
ensure(Number.isSafeInteger(diskSize) && diskSize > 0, "Invalid preflight size");
const scripts = JSON.parse(Buffer.from(encoded, "base64").toString());
const dir = join(base, name);
process.umask(0o077);
if (mode === "new") mkdirSync(dir);
ensure(lstatSync(dir).isDirectory(), "Unsafe backup directory");
for (const entry of readdirSync(dir)) {
  const stat = lstatSync(join(dir, entry));
  ensure(stat.isFile() && stat.nlink === 1, "Unexpected entry in resume directory: " + entry);
}
initialize(dir, device, mode === "resume");
await capture(dir, device, diskSize, 2 ** 30, (task, output, ...args) => {
  run(["bash", "-seu", "--", String(diskSize), device, ...args.map(String)], {
    input: scripts.preflight + "\n" + scripts[task],
    output,
  });
});
