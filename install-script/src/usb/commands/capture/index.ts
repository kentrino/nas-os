import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { ip } from "@/lib/args";
import { rescueScript } from "@/lib/io";
import { backup } from "@/usb/mount";
import { captureScript } from "./capture";

const schema = z.object({ positionals: z.tuple([ip, backup.optional()]) });

async function run({ args, output }: CommandContext<typeof schema>) {
  const [host, resume] = args.positionals;
  const name = resume ?? "nvme-" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  output.println("MARSBACKUP: " + name);
  rescueScript(host, await captureScript(name, !!resume));
}

export const captureCommand = defineCommand({
  description: "P3 起動 USB の第2領域へ直接取得・再開",
  args: schema,
  run,
});
