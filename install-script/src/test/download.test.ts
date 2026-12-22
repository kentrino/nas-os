import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { progress } from "@/download/progress";
import { temporary } from "./fixtures";

test("download progress reports elapsed time even without a ZIP or metadata", () =>
  temporary(async (dir) => {
    expect(progress(dir, 5)).toContain("5秒経過");
    writeFileSync(join(dir, "gh-artifact.42.zip"), Buffer.alloc(1024 ** 2));
    expect(progress(dir, 10)).toContain("1.0 MiB 受信済み");
    expect(progress(dir, 15, 2 * 1024 ** 2)).toContain("50%  1.0 / 2.0 MiB");
    expect(progress(dir, 20, 1024 ** 2)).toContain("展開中");
  }));
