import { defineCommand } from "hacksh";
import { backupLive } from "./live";

export const liveCommand = defineCommand({
  description: "P0 稼働中の設定を取得",
  run: ({ exec }) => backupLive(exec),
});
