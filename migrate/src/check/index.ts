import { defineCommand } from "hacksh";
import { configCommand } from "./commands/config";
import { rescueCommand } from "./commands/rescue";

export const checkCommand = defineCommand({
  description: "P4 インストール前の個別検査",
  subCommands: {
    config: configCommand,
    rescue: rescueCommand,
  },
});
