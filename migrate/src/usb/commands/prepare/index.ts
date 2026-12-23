import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { media } from "@/usb/media";

const deviceId = z
  .string()
  .regex(/^usb-[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/)
  .meta({ title: "USB_DEVICE_ID" });
const schema = z.object({
  positionals: z.tuple([deviceId]),
  resume: z
    .boolean()
    .default(false)
    .meta({ env: false, description: "初期化済みの USB に ISO のコピーと照合のみ実行" }),
  erase: z.boolean().default(false).meta({ env: false }),
});

async function run({ args, output, prompt }: CommandContext<typeof schema>) {
  if (args.erase && args.resume) throw new Error("--resume and --erase cannot be combined");
  output.println(
    await media(
      args.positionals[0],
      args.erase ? { kind: "erase", prompt } : { kind: args.resume ? "resume" : "dry-run" },
    ),
  );
}

export const prepareCommand = defineCommand({
  description: "Pleiades を二領域に初期化（既定は検査のみ）",
  args: schema,
  run,
});
