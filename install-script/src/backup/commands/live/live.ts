import type { Exec } from "hacksh";
import { sshSession } from "@/lib/ssh";
import { randomBytes } from "node:crypto";
import { basename, join } from "node:path";
import { checkManifest, destination, ensure, osDevice, text } from "@/lib/io";

const collectors = ["system", "storage", "shares", "docker", "postgres"];
const scripts = join(import.meta.dirname, "scripts");

export function livePayload(device: string) {
  const functions = ["raid", ...collectors].map((name) => {
    const dir = name === "raid" ? join(import.meta.dirname, "../disk/scripts") : scripts;
    return `dump_${name}() {\n${text(join(dir, "dump-" + name + ".sh"))}\n}\nexport -f dump_${name}`;
  });
  return [`export OS_DEVICE=${device}`, ...functions, text(join(scripts, "collect-live.sh"))].join(
    "\n",
  );
}

export async function archiveEntry(exec: Exec, dir: string, name: string) {
  return (
    await exec("tar", ["-xOf", join(dir, "settings.tar.zst"), "./" + name], { display: false })
  ).stdout;
}

export async function checkLive(exec: Exec, dir: string) {
  await checkManifest(dir, ["settings.tar.zst"]);
  const status = await archiveEntry(exec, dir, "status.txt");
  console.log(status.trimEnd());
  ensure(status === collectors.map((name) => name + " OK").join("\n"), "Incomplete Phase 0 backup");
}

export async function backupLive(exec: Exec) {
  const encoded = Buffer.from(livePayload(osDevice())).toString("base64");
  const dir = destination("", "-" + randomBytes(4).toString("hex"));
  const stamp = basename(dir);
  const remote = "/volume2/mars-backup-" + stamp;
  console.log("NAS:", remote);
  await using session = sshSession(exec, "mars");
  await session.execute(true, [
    `sudo /bin/bash -c "$(printf %s ${encoded} | base64 -d)" -- ${stamp}`,
  ]);
  for (const name of ["settings.tar.zst", "SHA256SUMS", "failed"]) {
    await session.execute(false, ["cat " + remote + "/" + name], { output: join(dir, name) });
  }
  await checkLive(exec, dir);
  ensure(text(join(dir, "failed")).trim() === "0", "Phase 0 collector failed");
}
