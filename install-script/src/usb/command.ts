import { defineCommand } from "hacksh";
import { inspectCommand } from "./commands/inspect";
import { prepareCommand } from "./commands/prepare";
import { verifyCommand } from "./commands/verify";
import { captureCommand } from "./commands/capture";
import { copyCommand } from "./commands/copy";

export const usbCommand = defineCommand({
  description: "mars 専用 Rescue + Backup USB",
  subCommands: {
    inspect: inspectCommand,
    prepare: prepareCommand,
    verify: verifyCommand,
    capture: captureCommand,
    copy: copyCommand,
  },
});
