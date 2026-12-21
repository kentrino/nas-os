#!/usr/bin/env bun
import { mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { defineCommand, runMain } from "hacksh@0.34.0";
import { z } from "zod@4.6.7";

import { keys } from "../lib/io";

const dir = import.meta.dir;
const key = join(keys, "rescue.key");
const iso = "mars-rescue.iso";

export function artifactHash(manifest: string) {
  const expected = /^([a-fA-F0-9]{64})  mars-rescue\.iso\.age$/.exec(manifest.trim());
  if (!expected) throw new Error("SHA256SUMS の形式が不正です");
  return expected[1].toLowerCase();
}

export const download = defineCommand({
  name: "download",
  description: "最新の mars-rescue Artifact を検証・復号して install-script/src/download に保存する",
  args: z.object({}),
  async run({ exec, output }) {
    await exec("age-keygen", ["-y", key]);
    const work = await mkdtemp(join(dir, ".download-"));
    try {
      // Without a run ID, gh selects the latest artifact with this name.
      const cwd = join(work, "artifact");
      const download = await exec(
        "gh", ["run", "download", "--name", "mars-rescue", "--dir", cwd],
        { cwd: dir, reject: false },
      );
      if (download.status === "failed") {
        throw new Error(download.stderr || "gh で mars-rescue を取得できませんでした");
      }

      const manifest = await readFile(join(cwd, "SHA256SUMS"), "utf8");
      const expected = artifactHash(manifest);
      const { stdout } = await exec("shasum", ["-a", "256", iso + ".age"], { cwd });
      if (stdout.slice(0, 64) !== expected) {
        throw new Error("暗号化 ISO の SHA-256 が一致しません");
      }

      const tmp = join(work, iso);
      await exec("age", ["-d", "-i", key, "-o", tmp, iso + ".age"], { cwd });
      const dest = join(dir, iso);
      await rename(tmp, dest);
      output.println(dest);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  },
});
