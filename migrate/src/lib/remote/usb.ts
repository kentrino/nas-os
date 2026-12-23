import { ensure } from "../io";
import { command, quote, type Remote } from "../remote";
import { guard } from "./preflight";

async function partition($: Remote, resolved: string) {
  const query = (...args: string[]) => $.run(args.map(quote).join(" "));
  const media = await query("findmnt", "-nro", "SOURCE", "--mountpoint", "/iso");
  ensure(/^\/dev\/sd[a-z]+1$/.test(media), "Unexpected boot partition");
  const parent = media.slice(0, -1);
  const backup = parent + "2";
  ensure(
    parent !== resolved && (await query("lsblk", "-dnro", "TRAN", parent)) === "usb",
    "Expected USB boot disk",
  );
  ensure((await query("lsblk", "-dnro", "PTTYPE", parent)) === "gpt", "Expected GPT");
  ensure(
    (await query("lsblk", "-nrpo", "NAME", parent)) === [parent, media, backup].join("\n"),
    "Unexpected USB layout",
  );
  async function check(part: string, key: string, value: string, probe = false) {
    ensure(
      (await query("blkid", "-s", key, ...(probe ? ["-p"] : []), "-o", "value", part)) === value,
      "Unexpected " + key + " on " + part,
    );
  }
  await check(media, "LABEL", "MARSRESCUE");
  await check(media, "TYPE", "vfat");
  ensure((await query("blockdev", "--getsize64", media)) === "8589934592", "Invalid rescue size");
  await check(backup, "LABEL", "MARSBACKUP");
  await check(backup, "TYPE", "ext4");
  await check(backup, "PART_ENTRY_TYPE", "0fc63daf-8483-4772-8e79-3d69d8477de4", true);
  ensure(
    !(await query("lsblk", "-nro", "MOUNTPOINTS", backup)),
    "Backup partition already mounted",
  );
  return backup;
}

export type Mounted = {
  run: (line: string) => Promise<string>;
  download: (line: string, file: string) => Promise<void>;
};

export async function withBackup(
  $: Remote,
  device: string,
  size: number,
  mode: "ro" | "rw",
  action: (usb: Mounted) => Promise<void>,
) {
  const resolved = await $.run(guard(device, size) + 'echo "$resolved"');
  const part = await partition($, resolved);
  const base = await $`mktemp -d /tmp/mars-XXXXXXXXXX`;
  ensure(/^\/tmp\/mars-[a-zA-Z0-9]{10}$/.test(base), "Unexpected mount directory");
  const verify = command`[[ $(findmnt -nro SOURCE --mountpoint ${base}) == ${part} ]]
cd ${base}
`;
  let mounted = false;
  try {
    await $`mount -t ext4 -o ${mode + ",nosuid,nodev,noexec"} ${part} ${base}`;
    mounted = true;
    await action({
      run: (line) => $.run(verify + line),
      download: (line, file) => $.download(guard(device, size) + verify + line, file),
    });
    if (mode === "rw") await $.run(verify + "sync -f .");
  } finally {
    if (mounted) await $`umount ${base}`;
    await $`rmdir ${base}`;
  }
}
