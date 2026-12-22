import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { ip } from "@/lib/args";
import { backup } from "@/usb/mount";
import { copy } from "./copy";

const schema = z.object({ positionals: z.tuple([ip, backup]) });

async function run({ args, exec }: CommandContext<typeof schema>) {
  await copy(exec, ...args.positionals);
}

export const copyCommand = defineCommand({
  description: "取得済みイメージを Mac に複製して P4 用に検証",
  args: schema,
  run,
});
