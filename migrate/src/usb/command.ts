import { defineCommand } from "hacksh";
import { inspectCommand } from "./commands/inspect";
import { prepareCommand } from "./commands/prepare";
import { captureCommand } from "./commands/capture";

export const usbCommand = defineCommand({
  description: "mars 専用 Rescue + Backup USB",
  subCommands: {
    inspect: inspectCommand,
    prepare: prepareCommand,
    capture: captureCommand,
  },
});
