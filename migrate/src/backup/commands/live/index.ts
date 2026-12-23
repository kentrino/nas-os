import { defineCommand } from "hacksh";
import { z } from "zod";
import { backupLive } from "./live";

export const liveCommand = defineCommand({
  description: "P0 稼働中の設定を取得",
  args: z.object({
    skipPostgres: z.boolean().default(false).meta({
      env: false,
      description: "DB と WAL が OS NVMe にあることを確認し、SQL ダンプを省略（P3 必須）",
    }),
  }),
  run: async ({ args, output }) => {
    const { dir, source } = await backupLive(args.skipPostgres);
    output.println("Mac: " + dir);
    output.println("NAS: " + source);
  },
});
