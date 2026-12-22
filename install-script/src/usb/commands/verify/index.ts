import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { media } from "@/usb/media";

const disk = z
  .string()
  .regex(/^disk[0-9]+$/)
  .meta({ title: "DISK" });
const schema = z.object({ positionals: z.tuple([disk]) });

function run({ args }: CommandContext<typeof schema>) {
  media(args.positionals[0], false, false);
}

export const verifyCommand = defineCommand({
  description: "Mac で GPT、ISO 内容と ext4 を照合",
  args: schema,
  run,
});
