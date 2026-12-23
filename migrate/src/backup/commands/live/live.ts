import { getContext } from "hacksh";
import { remote, command, quote } from "@/lib/remote";
import { collectors, collectorCommands } from "./collectors";
import { randomBytes } from "node:crypto";
import { basename, join } from "node:path";
import { checkManifest, destination, ensure, osDevice, text } from "@/lib/io";

// Keep all privileged commands on one PTY for sudo and the optional database prompt.
export function livePayload(device: string, skipPostgres = false) {
  const groups = collectors.map((name) => {
    const skip = name === "postgres" && skipPostgres;
    const task = collectorCommands(name, skip).join("\n");
    const status = skip ? "SKIPPED_NVME" : "OK";
    return command`echo Collecting ${name}
if /bin/bash -euo pipefail -c ${task}; then
  echo ${name + " " + status} >> status.txt
else
  echo ${name + " FAILED"} >> status.txt
  failed=1
fi`;
  });
  return [
    "export OS_DEVICE=" + quote(device),
    `export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $(hostname) == DXP4800PLUS-710D && $EUID == 0 ]]
mountpoint -q /volume2
[[ $(findmnt -no FSTYPE /volume2) == ext4 ]]
[[ $(df -Pk /volume2 | awk 'END {print $4}') -gt 10485760 ]]
[[ $dir =~ ^/volume2/mars-backup-[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}$ ]]
mkdir -m 700 "$dir"
cd "$dir"
trap 'rm -r -- "$dir/work"' EXIT
mkdir work
cd work
failed=0`,
    ...groups,
    `cd ..
tar -C work -cf - . | zstd -q -T2 -o settings.tar.zst
sha256sum settings.tar.zst > SHA256SUMS
echo "$failed" > failed
chown "$SUDO_UID" settings.tar.zst SHA256SUMS failed
rm -r -- "$dir/work"
trap - EXIT
chown "$SUDO_UID" .`,
  ].join("\n");
}

export async function archiveEntry(dir: string, name: string) {
  const { exec } = getContext();
  return (
    await exec("tar", ["-xOf", join(dir, "settings.tar.zst"), "./" + name], { display: false })
  ).stdout;
}

export async function checkLive(dir: string) {
  await checkManifest(dir, ["settings.tar.zst"]);
  const status = await archiveEntry(dir, "status.txt");
  const { logger } = getContext();
  for (const line of status.trimEnd().split("\n")) logger.info(line);
  const expected = collectors.map((name) => name + " OK").join("\n");
  if (status === expected.replace("postgres OK", "postgres SKIPPED_NVME")) {
    logger.warn("PostgreSQL 論理ダンプなし。停止後の P3 NVMe 全体バックアップが必要です。");
    return;
  }
  ensure(status === expected, "Incomplete Phase 0 backup");
}

export async function backupLive(skipPostgres: boolean) {
  const device = osDevice();
  const dir = destination("", "-" + randomBytes(4).toString("hex"), false);
  const source = "/volume2/mars-backup-" + basename(dir);

  await using $ = remote("mars");
  ensure((await $`hostname`) === "DXP4800PLUS-710D", "Unexpected UGOS hostname");
  // pg_dumpall may issue its own prompt without a newline.
  await $.sudo(command`dir=${source}` + "\n" + livePayload(device, skipPostgres), {
    print: skipPostgres,
  });
  for (const name of ["settings.tar.zst", "SHA256SUMS", "failed"]) {
    await $.download(command`cat ${join(source, name)}`, join(dir, name));
  }
  await checkLive(dir);
  ensure(text(join(dir, "failed")).trim() === "0", "Phase 0 collector failed");
  return { dir, source };
}
