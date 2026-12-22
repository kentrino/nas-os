import { join } from "node:path";
import { build } from "esbuild";
import { text } from "@/lib/io";
import { backup, mount } from "@/usb/mount";

export async function captureScript(name: string, resume: boolean) {
  backup.parse(name);
  const bundle = await build({
    entryPoints: [join(import.meta.dirname, "worker.ts")],
    platform: "node",
    format: "esm",
    bundle: true,
    write: false,
    minify: true,
  });
  const tasks = ["preflight", "dump-disks", "dump-raid", "dump-os", "hash-os"];
  const scripts = Object.fromEntries(
    tasks.map((task) => [
      task,
      text(join(import.meta.dirname, "../../../backup/commands/disk/scripts", task + ".sh")),
    ]),
  );
  const encoded = Buffer.from(JSON.stringify(scripts)).toString("base64");
  return `mode=rw
${mount()}
cat > "$work/capture.mjs" <<'MARS_WORKER'
${bundle.outputFiles[0].text}
MARS_WORKER
node "$work/capture.mjs" "$work/data" "$dev" ${name} ${resume ? "resume" : "new"} "$1" ${encoded}
sync -f "$work/data"
umount "$work/data"
trap - EXIT
rm "$work/capture.mjs"
rmdir "$work/data" "$work"
`;
}
