import { join } from "node:path";
import { defineCommand } from "hacksh@0.34.0";
import { z } from "zod@4.6.7";
import { checkManifest, destination, diskSize, ensure, rescueScript, text } from "../lib/io";
import { diskFiles, verifyImage } from "../backup/disk";
import { inspect, media } from "./media";

const disk = z.string().regex(/^disk[0-9]+$/).meta({ title: "DISK" });
const ip = z.ipv4().meta({ title: "RESCUE_IP" });
const backup = z.string().regex(/^nvme-\d{8}T\d{6}Z$/).meta({ title: "BACKUP_NAME" });
const mount = () => text(join(import.meta.dir, "mount.sh"));

export async function captureScript(name: string, resume: boolean) {
  backup.parse(name);
  const bundle = await Bun.build({
    entrypoints: [join(import.meta.dir, "worker.ts")], target: "bun", minify: true,
  });
  ensure(bundle.success && bundle.outputs.length === 1, "Could not bundle USB capture");
  const tasks = ["preflight", "dump-disks", "dump-raid", "dump-os", "hash-os"];
  const scripts = Object.fromEntries(tasks.map(task =>
    [task, text(join(import.meta.dir, "../backup/scripts/disk", task + ".sh"))]));
  const encoded = Buffer.from(JSON.stringify(scripts)).toString("base64");
  return `mode=rw
${mount()}
cat > "$work/capture.js" <<'MARS_WORKER'
${await bundle.outputs[0].text()}
MARS_WORKER
bun "$work/capture.js" "$work/data" "$dev" ${name} ${resume ? "resume" : "new"} "$1" ${encoded}
sync -f "$work/data"
umount "$work/data"
trap - EXIT
rm "$work/capture.js"
rmdir "$work/data" "$work"
`;
}

async function copy(ip: string, name: string) {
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

export const usb = defineCommand({
  description: "mars 専用 Rescue + Backup USB",
  subCommands: {
    inspect: defineCommand({
      description: "Mac で Pleiades の物理ディスクを確認",
      run() { console.log(inspect()); },
    }),
    prepare: defineCommand({
      description: "Pleiades を二領域に初期化（既定は検査のみ）",
      args: z.object({ positionals: z.tuple([disk]), erase: z.boolean().default(false).meta({ env: false }) }),
      run({ args }) { media(args.positionals[0], true, args.erase); },
    }),
    verify: defineCommand({
      description: "Mac で GPT、ISO 内容と ext4 を照合",
      args: z.object({ positionals: z.tuple([disk]) }),
      run({ args }) { media(args.positionals[0], false, false); },
    }),
    capture: defineCommand({
      description: "P3 起動 USB の第2領域へ直接取得・再開",
      args: z.object({ positionals: z.tuple([ip, backup.optional()]) }),
      async run({ args }) {
        const [host, resume] = args.positionals;
        const name = resume ?? "nvme-" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
        console.log("MARSBACKUP:", name);
        rescueScript(host, await captureScript(name, !!resume));
      },
    }),
    copy: defineCommand({
      description: "取得済みイメージを Mac に複製して P4 用に検証",
      args: z.object({ positionals: z.tuple([ip, backup]) }),
      run: ({ args }) => copy(...args.positionals),
    }),
  },
});
