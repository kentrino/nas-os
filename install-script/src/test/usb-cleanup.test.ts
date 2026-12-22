import { chmodSync, existsSync, mkdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { cleanupIso } from "@/usb/cleanup";
import { temporary } from "./fixtures";

test("ISO cleanup handles read-only directories without following symlinks", () =>
  temporary(async (dir) => {
    const work = join(dir, "work");
    const iso = join(work, "iso");
    const boot = join(iso, "EFI");
    const outside = join(dir, "outside");
    mkdirSync(boot, { recursive: true });
    mkdirSync(outside);
    writeFileSync(join(boot, "boot.efi"), "data", { mode: 0o444 });
    symlinkSync(outside, join(iso, "link"));
    for (const path of [boot, iso, outside]) chmodSync(path, 0o555);
    try {
      cleanupIso(work);
      expect(existsSync(work)).toBe(false);
      expect(statSync(outside).mode & 0o777).toBe(0o555);
    } finally {
      chmodSync(outside, 0o700);
    }
  }));
