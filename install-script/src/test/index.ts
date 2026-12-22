import { defineCommand, type CommandContext } from "hacksh";
import { join } from "node:path";
import { z } from "zod";

const schema = z.object({
  nix: z.boolean().default(false).meta({ description: "Nix の3段階の構成評価も行う" }),
});

async function run({ args, exec }: CommandContext<typeof schema>) {
  await exec("pnpm", ["test"], {
    cwd: join(import.meta.dirname, "../.."),
    stdout: "inherit",
    stderr: "inherit",
    env: { ...process.env, MARS_TEST_NIX: args.nix ? "1" : "0" },
  });
}

export const testCommand = defineCommand({
  description: "模擬データで検証（実機操作なし）",
  args: schema,
  run,
});
