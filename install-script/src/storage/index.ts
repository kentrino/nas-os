import { defineCommand, type CommandContext } from "hacksh";
import { prepareStorage } from "./prepare";
import { pair as schema } from "@/lib/args";

async function run({ args, exec }: CommandContext<typeof schema>) {
  return prepareStorage(exec, ...args.positionals);
}

export const storageCommand = defineCommand({
  description: "P5 ストレージ情報を生成（有効化なし）",
  args: schema,
  run,
});
