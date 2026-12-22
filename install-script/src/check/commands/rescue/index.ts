import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { ip } from "@/lib/args";
import { checkRescue } from "./rescue";

const schema = z.object({ positionals: z.tuple([ip]) });

async function run({ args, exec }: CommandContext<typeof schema>) {
  await checkRescue(exec, args.positionals[0]);
}

export const rescueCommand = defineCommand({
  description: "レスキュー USB と NVMe を確認",
  args: schema,
  run,
});
