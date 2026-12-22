import { defineCommand, type CommandContext } from "hacksh";
import { run as execute } from "@/lib/io";
import { join } from "node:path";
import { z } from "zod";

const schema = z.object({
  nix: z.boolean().default(false).meta({ description: "Nix の3段階の構成評価も行う" }),
});

function run({ args }: CommandContext<typeof schema>) {
  execute(["pnpm", "test"], {
    cwd: join(import.meta.dirname, "../.."),
    interactive: true,
    env: { ...process.env, MARS_TEST_NIX: args.nix ? "1" : "0" },
  });
}

export const testCommand = defineCommand({
  description: "模擬データで検証（実機操作なし）",
  args: schema,
  run,
});
