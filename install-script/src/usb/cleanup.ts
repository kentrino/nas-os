import { chmodSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

// xorriso restores read-only ISO directories. Unlinking their entries requires
// write access to the parent, even on a partially extracted tree.
function makeWritable(dir: string) {
  chmodSync(dir, 0o700);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) makeWritable(join(dir, entry.name));
  }
}

export function cleanupIso(work: string) {
  makeWritable(work);
  rmSync(work, { recursive: true });
}
