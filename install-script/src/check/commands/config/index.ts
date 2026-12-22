import { defineCommand } from "hacksh";
import { checkConfig } from "./config";

export const configCommand = defineCommand({
  description: "Nix 構成と SSH 管理鍵を照合",
  run: ({ exec }) => checkConfig(exec),
});
