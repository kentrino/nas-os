#!/usr/bin/env node
import { runMain } from "hacksh";
import { register } from "tsx/esm/api";
import { join } from "node:path";

process.umask(0o077);
register({ tsconfig: join(import.meta.dirname, "../tsconfig.json") });
const { main } = await import("./cli");
await runMain(main);
