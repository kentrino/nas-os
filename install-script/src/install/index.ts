import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { install } from "./install";
import { ip, live, image } from "@/lib/args";

const schema = z.object({
  positionals: z.tuple([ip, live, image]),
  eraseNvme: z
    .boolean()
    .default(false)
    .meta({ env: false, description: "内蔵 NVMe を消去して導入する（端末で再確認）" }),
});

async function run({ args, exec }: CommandContext<typeof schema>) {
  await install(exec, ...args.positionals, args.eraseNvme);
}

export const installCommand = defineCommand({
  description: "P4 NixOS インストール（既定は検査のみ）",
  args: schema,
  run,
});
