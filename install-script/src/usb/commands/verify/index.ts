import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { media } from "@/usb/media";

const disk = z
  .string()
  .regex(/^disk[0-9]+$/)
  .meta({ title: "DISK" });
const schema = z.object({ positionals: z.tuple([disk]) });

async function run({ args, output }: CommandContext<typeof schema>) {
  output.println(await media(args.positionals[0], { kind: "verify" }));
}

export const verifyCommand = defineCommand({
  description: "Mac で GPT、ISO 内容と ext4 を照合",
  args: schema,
  run,
});
