#!/usr/bin/env node
import { runMain } from "hacksh";
import { register } from "tsx/esm/api";
import { join } from "node:path";

process.umask(0o077);
register({ tsconfig: join(import.meta.dirname, "../tsconfig.json") });
const { main } = await import("./cli");
// The interactive view suspends while SSH owns stdin and clears logs on success.
// Keep the live sudo prompt and collector diagnostics visible in terminal history.
const live = process.argv[2] === "backup" && process.argv[3] === "live";
const printer = live ? (await import("./backup/commands/live/printer")).livePrinter() : undefined;
await runMain(main, { printer });
