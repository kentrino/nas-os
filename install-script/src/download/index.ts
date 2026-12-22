import { mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { defineCommand, type CommandContext } from "hacksh";
import { z } from "zod";

import { keys } from "@/lib/io";
import { artifactHash } from "./artifact";
import { progress } from "./progress";

const dir = import.meta.dirname;
const key = join(keys, "rescue.key");
const iso = "mars-rescue.iso";

const schema = z.object({});

async function run({ exec, output, logger }: CommandContext<typeof schema>) {
  logger.step("[1/4] 復号鍵を確認");
  await exec("age-keygen", ["-y", key], { display: false });
  const work = await mkdtemp(join(dir, ".download-"));
  try {
    logger.step("[2/4] mars-rescue をダウンロード・展開");
    const cwd = join(work, "artifact");
    // Pin the run when size metadata is available, so the percentage
    // cannot refer to a newer upload that appeared after the lookup.
    const metadata = await exec(
      "gh",
      [
        "api",
        "repos/:owner/:repo/actions/artifacts?name=mars-rescue",
        "--jq",
        "[.artifacts[] | select(.expired == false)] | max_by(.created_at) | [.workflow_run.id, .size_in_bytes] | @tsv",
      ],
      { cwd: dir, display: false, reject: false, timeout: 10000 },
    );
    const match = metadata.status === "succeeded" && /^(\d+)\t(\d+)$/.exec(metadata.stdout);
    const runId = match ? [match[1]] : [];
    const total = match ? Number(match[2]) : undefined;
    const start = Date.now();
    const timer = setInterval(() => {
      logger.info(progress(work, Math.floor((Date.now() - start) / 1000), total));
    }, 5000);
    try {
      const download = await exec(
        "gh",
        ["run", "download", ...runId, "--name", "mars-rescue", "--dir", cwd],
        {
          cwd: dir,
          env: { TMPDIR: work },
          display: false,
          reject: false,
        },
      );
      if (download.status === "failed") {
        throw new Error(download.stderr || "gh で mars-rescue を取得できませんでした");
      }
    } finally {
      clearInterval(timer);
    }

    logger.step("[3/4] 暗号化 ISO の SHA-256 を照合");
    const manifest = await readFile(join(cwd, "SHA256SUMS"), "utf8");
    const expected = artifactHash(manifest);
    const { stdout } = await exec("shasum", ["-a", "256", iso + ".age"], { cwd, display: false });
    if (stdout.slice(0, 64) !== expected) {
      throw new Error("暗号化 ISO の SHA-256 が一致しません");
    }

    logger.step("[4/4] ISO を復号して保存");
    const tmp = join(work, iso);
    await exec("age", ["-d", "-i", key, "-o", tmp, iso + ".age"], { cwd, display: false });
    const dest = join(dir, iso);
    await rename(tmp, dest);
    logger.success("ISO の保存が完了しました");
    output.println(dest);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export const downloadCommand = defineCommand({
  name: "download",
  description:
    "最新の mars-rescue Artifact を検証・復号して install-script/src/download に保存する",
  args: schema,
  run,
});
