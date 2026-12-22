import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { getContext, runCommand } from "hacksh";
import { test, expect, vi } from "vite-plus/test";
import { main } from "@/cli";
import { manifest } from "@/lib/io";
import { temporary } from "./fixtures";

vi.mock(import("@/lib/io"), async (original) => ({
  ...(await original()),
  osDevice: () => "/dev/disk/by-id/nvme-eui.0123456789abcdef",
}));

test("live --skip-postgres routes the sudo prompt, collection and results through hacksh", () =>
  temporary(async (dir) => {
    const { exec } = getContext();
    writeFileSync(
      join(dir, "status.txt"),
      "system OK\nstorage OK\nshares OK\ndocker OK\npostgres SKIPPED_NVME\n",
    );
    await exec("tar", ["-cf", "raw.tar", "./status.txt"], { cwd: dir });
    await exec("zstd", ["-q", "raw.tar", "-o", "settings.tar.zst"], { cwd: dir });
    writeFileSync(join(dir, "SHA256SUMS"), await manifest(dir, ["settings.tar.zst"]));
    writeFileSync(
      join(dir, "ssh"),
      String.raw`#!/bin/bash
case "${"${!#}"}" in
sudo*) [[ ${"${!#}"} == *$'password for %p:\n'* ]] || exit 2
printf '[sudo] password for mock:\r\n'
# Wait for the renderer before simulating authentication.
for i in {1..80}; do [[ -f "$FIX/prompt" ]] && break; sleep 0.025; done
[[ -f "$FIX/prompt" ]] || exit 3
printf 'Collecting system\r\n'
echo 'Collecting storage' >&2 ;;
*hostname*) echo DXP4800PLUS-710D ;;
*settings.tar.zst*) cat "$FIX/settings.tar.zst" ;;
*SHA256SUMS*) cat "$FIX/SHA256SUMS" ;;
*failed*) echo 0 ;;
mars) exit 0 ;;
*) exit 4 ;;
esac
`,
      { mode: 0o700 },
    );
    vi.stubEnv("FIX", dir);
    vi.stubEnv("BACKUP_ROOT", join(dir, "backup"));
    vi.stubEnv("PATH", dir + ":" + process.env.PATH);
    try {
      let log = "";
      const output = {
        write: (line: string) => {
          log += line;
          if (line.includes("[sudo] password for mock:")) writeFileSync(join(dir, "prompt"), "");
          return true;
        },
      };
      const code = await runCommand(main, ["backup", "live", "--skip-postgres"], {
        stdout: output,
        stderr: output,
      });
      expect(code, log).toBe(0);
      for (const label of [
        "Mac:",
        "NAS:",
        "[sudo] password for mock:",
        "Collecting system",
        "Collecting storage",
        "postgres SKIPPED_NVME",
        "PostgreSQL 論理ダンプなし",
      ])
        expect(log).toContain(label);
    } finally {
      vi.unstubAllEnvs();
    }
  }));

test("live SSH output returns to column zero on a raw terminal only", async () => {
  const { livePrinter } = await import("@/backup/commands/live/printer");
  for (const isTTY of [true, false]) {
    let text = "";
    const printer = livePrinter({
      isTTY,
      write: (chunk) => {
        text += chunk;
      },
    });
    for (const stream of ["stdout", "stderr"] as const) {
      await printer.print({ type: "exec-output", stream, text: "Collecting " + stream });
    }
    expect(text.match(/\r?\n/g)).toEqual(Array(2).fill(isTTY ? "\r\n" : "\n"));
  }
});
