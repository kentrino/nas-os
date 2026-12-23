import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";
import { confirmErase, install } from "./install";
import { ip } from "@/lib/args";

const schema = z.object({
  positionals: z.tuple([ip]),
  debugConfirm: z
    .boolean()
    .default(false)
    .meta({ env: false, description: "確認文の入力だけをテスト（接続・消去なし）" }),
  eraseNvme: z
    .boolean()
    .default(false)
    .meta({ env: false, description: "内蔵 NVMe を消去して導入する（端末で再確認）" }),
});

async function run({ args, prompt, output }: CommandContext<typeof schema>) {
  if (args.debugConfirm) {
    if (args.eraseNvme) throw new Error("--debug-confirm と --erase-nvme は併用できません");
    await confirmErase(prompt, args.positionals[0], true);
    output.println("確認文が完全一致しました。入力テストのみで、NAS には接続していません。");
    return;
  }
  await install(args.positionals[0], args.eraseNvme ? prompt : undefined);
}

export const installCommand = defineCommand({
  description: "P4 NixOS インストール（既定は検査のみ）",
  args: schema,
  run,
});
