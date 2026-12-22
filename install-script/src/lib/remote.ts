import type { Exec } from "hacksh";
import { sshSession } from "./ssh";
import { join } from "node:path";
import { buildSync } from "esbuild";
import { diskSize, osDevice, sshKey } from "./io";
import type { Request } from "./remote/worker";

export function bundleWorker() {
  return buildSync({
    entryPoints: [join(import.meta.dirname, "remote/worker.ts")],
    platform: "node",
    format: "esm",
    target: "node24",
    bundle: true,
    write: false,
    minify: true,
    loader: { ".sh": "text" },
  }).outputFiles[0].text;
}

// Reuse the bundle, but preflight each new SSH session.
export function remote(exec: Exec, ip: string) {
  const input = bundleWorker();
  const device = osDevice();
  const session = sshSession(exec, "root@" + ip, [
    "-i",
    sshKey,
    "-o",
    "IdentitiesOnly=yes",
    "-o",
    "HostKeyAlias=mars-rescue",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ServerAliveCountMax=3",
  ]);
  function execute(request: Request, output?: string) {
    const payload = Buffer.from(JSON.stringify({ device, size: diskSize, request })).toString(
      "base64",
    );
    return session.execute(false, ["node", "--input-type=module", "-", payload], {
      input,
      output,
    });
  }
  return Object.assign(execute, { [Symbol.asyncDispose]: session[Symbol.asyncDispose] });
}
