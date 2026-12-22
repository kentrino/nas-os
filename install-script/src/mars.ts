#!/usr/bin/env node
import { runMain } from "hacksh";
import { plain } from "hacksh/printer";
import { register } from "tsx/esm/api";
import { join } from "node:path";

process.umask(0o077);
register({ tsconfig: join(import.meta.dirname, "../tsconfig.json") });
const { main } = await import("./cli");
// Keep progress visible when SSH or sudo takes control of the terminal.
const [, , group, action] = process.argv;
const printer =
  group === "backup" && action === "live"
    ? (await import("./backup/commands/live/printer")).livePrinter()
    : group === "usb" && (action === "prepare" || action === "verify")
      ? plain()
      : undefined;
await runMain(main, { printer });
