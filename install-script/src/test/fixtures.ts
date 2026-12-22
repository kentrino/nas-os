import { defineCommand, runCommand, type Exec } from "hacksh";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lsblk } from "@/backup/commands/verify/verify";

export async function temporary(fn: (dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), "mars-test-"));
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function fixture() {
  let report = "";
  const blockdevices = Array.from({ length: 4 }, (_, i) => {
    const n = Math.floor(i / 2) + 1;
    const path = "/dev/sd" + i + "2";
    const lv = {
      name: `ug_test_pool${n}-volume${n}`,
      type: "lvm",
      fstype: "ext4",
      mountpoints: ["/volume" + n],
      uuid: "aaaaaaaa-1111-2222-3333-" + String(n).padStart(12, "0"),
    };
    const part = {
      name: "sd" + i + "2",
      type: "part",
      path,
      fstype: "linux_raid_member",
      size: 100 * n,
      partuuid: "bbbbbbbb-1111-2222-3333-" + String(i).padStart(12, "0"),
      children: [{ name: "md" + n, type: "raid1", children: [lv] }],
    };
    report += `
--- ${path} ---
Partition Bytes : ${part.size}
Parent Disk : sd${i}
    Raid Level : raid1
    Raid Devices : 2
    Array UUID : 11111111:22222222:33333333:4444444${n}
    Device UUID : aaaaaaaa:bbbbbbbb:cccccccc:ddddddd${i}
    Device Role : Active device ${i % 2}
`;
    return { name: "sd" + i, type: "disk", children: [part] };
  });
  return { report, disks: lsblk.parse({ blockdevices }) };
}

export async function withExec(action: (exec: Exec) => Promise<void>) {
  const command = defineCommand({ name: "fixture", run: ({ exec }) => action(exec) });
  if ((await runCommand(command, [])) !== 0) throw new Error("Fixture command failed");
}
