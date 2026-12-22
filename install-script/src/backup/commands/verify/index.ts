import { defineCommand, type CommandContext } from "hacksh";
import { pair } from "@/lib/args";
import { verifyBackup } from "./verify";

const schema = pair;

async function run({ args, exec }: CommandContext<typeof schema>) {
  await verifyBackup(exec, ...args.positionals);
}

export const verifyCommand = defineCommand({
  description: "P0 と P3 のバックアップを照合",
  args: schema,
  run,
});
