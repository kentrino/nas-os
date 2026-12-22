import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { inspect } from "./inspect";

const schema = z.object({});

function run({ output }: CommandContext<typeof schema>) {
  output.println(JSON.stringify(inspect(), null, 2));
}

export const inspectCommand = defineCommand({
  description: "Mac で Pleiades の物理ディスクを確認",
  args: schema,
  run,
});
