import { sshSession } from "@/lib/ssh";
import { randomBytes } from "node:crypto";
import { basename, join } from "node:path";
import { checkManifest, destination, ensure, osDevice, run, text } from "@/lib/io";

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

export function archiveEntry(dir: string, name: string) {
  return run(["tar", "-xOf", join(dir, "settings.tar.zst"), "./" + name]);
}

export async function checkLive(dir: string) {
  await checkManifest(dir, ["settings.tar.zst"]);
  const status = archiveEntry(dir, "status.txt");
  console.log(status.trimEnd());
  ensure(status === collectors.map((name) => name + " OK\n").join(""), "Incomplete Phase 0 backup");
}

export async function backupLive() {
  const encoded = Buffer.from(livePayload(osDevice())).toString("base64");
  const dir = destination("", "-" + randomBytes(4).toString("hex"));
  const stamp = basename(dir);
  const remote = "/volume2/mars-backup-" + stamp;
  console.log("NAS:", remote);
  using session = sshSession("mars");
  session.execute(true, [`sudo /bin/bash -c "$(printf %s ${encoded} | base64 -d)" -- ${stamp}`], {
    interactive: true,
  });
  for (const name of ["settings.tar.zst", "SHA256SUMS", "failed"]) {
    session.execute(false, ["cat " + remote + "/" + name], { output: join(dir, name) });
  }
  await checkLive(dir);
  ensure(text(join(dir, "failed")).trim() === "0", "Phase 0 collector failed");
}
