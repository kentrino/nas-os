import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const mib = (bytes: number) => (bytes / 1024 ** 2).toFixed(1);

// gh writes its ZIP to TMPDIR before extracting into --dir. Only inspect
// this invocation's private directory and tolerate gh removing the ZIP.
export function progress(work: string, seconds: number, total?: number) {
  const elapsed = `${seconds}秒経過`;
  try {
    const zip = readdirSync(work).find((name) => name.endsWith(".zip"));
    if (zip) {
      const bytes = statSync(join(work, zip)).size;
      if (total && bytes === total) return `受信完了・展開中（${elapsed}）`;
      const amount =
        total && bytes < total
          ? `${Math.floor((bytes * 100) / total)}%  ${mib(bytes)} / ${mib(total)} MiB`
          : `${mib(bytes)} MiB 受信済み`;
      return `${amount}（${elapsed}）`;
    }
  } catch {
    // Progress reporting must never interrupt the download.
  }
  return `取得処理中（${elapsed}）`;
}
