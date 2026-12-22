import { defineCommand } from "hacksh";
import { build } from "./build";

export const buildCommand = defineCommand({
  description: "P1 レスキュー ISO をビルドして暗号化",
  run: ({ exec }) => build(exec),
});
