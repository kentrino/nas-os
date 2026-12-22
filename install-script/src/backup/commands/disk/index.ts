import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { ip } from "@/lib/args";
import { backupDisk } from "./local";

const schema = z.object({
  positionals: z.tuple([ip, z.string().min(1).optional().meta({ title: "INCOMPLETE_DIR" })]),
});

async function run({ args, exec }: CommandContext<typeof schema>) {
  await backupDisk(exec, ...args.positionals);
}

export const diskCommand = defineCommand({
  description: "P3 SSH 経由で Mac に NVMe を取得・再開",
  args: schema,
  run,
});
