#!/usr/bin/env bun
import { runMain } from "hacksh@0.34.0";
import { main } from "../mars";

// Preserve the existing ~/backup-all.sh shortcut.
process.umask(0o077);
const [mode = "live", ...args] = Bun.argv.slice(2);
await runMain(main, { argv: ["backup", mode === "offline" ? "disk" : mode, ...args] });
