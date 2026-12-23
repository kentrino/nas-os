#!/usr/bin/env node
import process from "node:process";
// Preserve the existing ~/backup-all.sh shortcut.
const [mode = "live", ...args] = process.argv.slice(2);
process.argv.splice(2, Infinity, "backup", mode === "offline" ? "disk" : mode, ...args);
await import("../mars.ts");
