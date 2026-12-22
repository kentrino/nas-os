import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { inspect } from "./inspect";

const schema = z.object({});

async function run({ exec, output }: CommandContext<typeof schema>) {
  output.println(JSON.stringify(await inspect(exec), null, 2));
}

export const inspectCommand = defineCommand({
  description: "Mac で Pleiades の物理ディスクを確認",
  args: schema,
  run,
});
