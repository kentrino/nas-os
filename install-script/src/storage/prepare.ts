import type { Exec } from "hacksh";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import { ensure, host } from "@/lib/io";
import { archiveEntry } from "@/backup/commands/live/live";
import { compareRaid, lsblk, verifyBackup } from "@/backup/commands/verify/verify";

type Disks = z.infer<typeof lsblk>;
type Volume = {
  array: string;
  mapper: string;
  fsUuid: string;
  members: Record<string, { partUuid: string; uuid: string; bytes: number }>;
};

export function generate(live: Disks, offline: Disks, members: ReturnType<typeof compareRaid>) {
  const byPartition = new Map<string, { name: string; mapper: string; fsUuid: string }>();
  for (const disk of live.blockdevices) {
    for (const part of disk.children ?? []) {
      for (const md of part.children ?? []) {
        if (md.type !== "raid1") continue;
        for (const lv of md.children ?? []) {
          if (lv.type !== "lvm" || lv.fstype !== "ext4") continue;
          for (const mount of lv.mountpoints ?? []) {
            if (mount !== "/volume1" && mount !== "/volume2") continue;
            ensure(
              part.partuuid && lv.uuid && !byPartition.has(part.partuuid),
              "Missing or ambiguous live LV",
            );
            ensure(/^[A-Za-z0-9_]+-[A-Za-z0-9_]+$/.test(lv.name), "Unexpected LVM name");
            byPartition.set(part.partuuid, {
              name: mount.slice(1),
              mapper: lv.name,
              fsUuid: lv.uuid,
            });
          }
        }
      }
    }
  }
  const parts = offline.blockdevices.flatMap((d) => d.children ?? []);
  const result: Record<string, Volume> = {};
  for (const { path, array, role, bytes, uuid } of members) {
    const part = parts.find((p) => p.path === path && p.fstype === "linux_raid_member");
    ensure(part?.partuuid && part.size === bytes, "Invalid member: " + path);
    const layout = byPartition.get(part.partuuid);
    ensure(layout, "Missing Phase 0 LV for " + path);
    const { name, mapper, fsUuid } = layout;
    const volume: Volume = (result[name] ??= { array, mapper, fsUuid, members: {} });
    ensure(
      volume.array === array &&
        volume.mapper === mapper &&
        volume.fsUuid === fsUuid &&
        !volume.members[role],
      "Inconsistent mirror identity",
    );
    volume.members[role] = { partUuid: part.partuuid, uuid, bytes };
  }
  for (const name of ["volume1", "volume2"]) {
    ensure(result[name]?.members[0] && result[name]?.members[1], "Incomplete mirror " + name);
  }
  return result;
}

export async function prepareStorage(exec: Exec, settings: string, image: string) {
  const { live, offline, members } = await verifyBackup(exec, settings, image);
  const data = generate(
    lsblk.parse(JSON.parse(await archiveEntry(exec, live, "disks.json"))),
    offline,
    members,
  );
  const file = join(host, "storage.local.json");
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  console.log("Inventory created. Storage remains disabled:", file);
}
