import { captureUsb } from "./capture";
import { diskSize, osDevice } from "@/lib/io";
import { withBackup } from "@/lib/remote/usb";
import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { ip } from "@/lib/args";
import { remote } from "@/lib/remote";
import { backup } from "@/usb/mount";

const schema = z.object({ positionals: z.tuple([ip, backup.optional()]) });

async function run({ args, output }: CommandContext<typeof schema>) {
  const [host, resume] = args.positionals;
  const name = resume ?? "nvme-" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  output.println("MARSBACKUP: " + name);
  await using $ = remote(host);
  const device = osDevice();
  await withBackup($, device, diskSize, "rw", (usb) =>
    captureUsb(usb, device, diskSize, name, !!resume),
  );
}

export const captureCommand = defineCommand({
  description: "P3 起動 USB の第2領域へ直接取得・再開",
  args: schema,
  run,
});
