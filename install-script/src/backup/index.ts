import { defineCommand } from "hacksh";
import { liveCommand } from "./commands/live";
import { diskCommand } from "./commands/disk";
import { verifyCommand } from "./commands/verify";

export const backupCommand = defineCommand({
  description: "UGOS のバックアップと検証",
  subCommands: {
    live: liveCommand,
    disk: diskCommand,
    verify: verifyCommand,
  },
});
