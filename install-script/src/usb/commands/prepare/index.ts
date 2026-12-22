import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { media } from "@/usb/media";

const deviceId = z
  .string()
  .regex(/^usb-[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/)
  .meta({ title: "USB_DEVICE_ID" });
const schema = z.object({
  positionals: z.tuple([deviceId]),
  erase: z.boolean().default(false).meta({ env: false }),
});

async function run({ args, exec }: CommandContext<typeof schema>) {
  await media(exec, args.positionals[0], true, args.erase);
}

export const prepareCommand = defineCommand({
  description: "Pleiades を二領域に初期化（既定は検査のみ）",
  args: schema,
  run,
});
