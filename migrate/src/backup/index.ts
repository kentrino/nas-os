import { defineCommand } from "hacksh";
import { liveCommand } from "./commands/live";
import { verifyCommand } from "./commands/verify";

export const backupCommand = defineCommand({
  description: "UGOS のバックアップと検証",
  subCommands: {
    live: liveCommand,
    verify: verifyCommand,
  },
});
