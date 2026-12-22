import type { Exec } from "hacksh";
import { join, resolve } from "node:path";
import { z } from "zod";
import { checkManifest, diskSize, ensure, osDevice, text } from "@/lib/io";
import { archiveEntry, checkLive } from "@/backup/commands/live/live";
import { diskFiles, verifyImage } from "@/backup/commands/disk/disk";

const mdUuid = /^[\da-f]{8}(?::[\da-f]{8}){3}$/i;
export function inventory(report: string) {
  const sections = [...report.matchAll(/^--- (\/dev\/\S+) ---$/gm)];
  ensure(sections.length === 4, "Expected four RAID members");
  const parents = new Set<string>();
  const members = new Set<string>();
  const pairs = new Map<string, Map<string, number>>();
  return sections
    .map(([header, path], index) => {
      const body = report.slice(sections[index].index! + header.length, sections[index + 1]?.index);
      const field = (key: string, pattern: RegExp) => {
        const values = body
          .split("\n")
          .map((line) => line.trim().split(/\s+:\s+/))
          .filter(([name]) => name === key);
        ensure(
          values.length === 1 && values[0].length === 2 && pattern.test(values[0][1]),
          "Invalid RAID field: " + key,
        );
        return values[0][1];
      };
      const array = field("Array UUID", mdUuid).toLowerCase();
      const uuid = field("Device UUID", mdUuid).toLowerCase();
      const parent = field("Parent Disk", /^\S+$/);
      ensure(!parents.has(parent) && !members.has(uuid), "Duplicate RAID member or parent");
      parents.add(parent);
      members.add(uuid);
      field("Raid Level", /^raid1$/);
      field("Raid Devices", /^2$/);
      const role = field("Device Role", /^Active device [01]$/).slice(-1);
      const bytes = Number(field("Partition Bytes", /^[1-9]\d*$/));
      const pair = pairs.get(array) ?? new Map<string, number>();
      ensure(
        Number.isSafeInteger(bytes) &&
          !pair.has(role) &&
          (!pair.size || pair.values().next().value === bytes),
        "Invalid RAID size or duplicate role",
      );
      pair.set(role, bytes);
      pairs.set(array, pair);
      ensure(pairs.size <= 2, "Expected two RAID1 mirrors");
      return { path, array, uuid, role, bytes };
    })
    .sort((a, b) => a.uuid.localeCompare(b.uuid));
}

export function compareRaid(live: string, offline: string) {
  const expected = inventory(live);
  const actual = inventory(offline);
  for (const [i, member] of actual.entries()) {
    const match = expected[i];
    ensure(
      member.uuid === match.uuid &&
        member.array === match.array &&
        member.role === match.role &&
        member.bytes === match.bytes,
      "RAID UUID, pairing, size or role changed",
    );
  }
  return actual;
}

const device = z.object({
  name: z.string(),
  type: z.string(),
  path: z.string().optional(),
  size: z.union([z.number(), z.string()]).nullish(),
  uuid: z.string().nullish(),
  partuuid: z.string().nullish(),
  fstype: z.string().nullish(),
  mountpoints: z.array(z.string().nullable()).nullish(),
});
type Device = z.infer<typeof device> & { children?: Device[] };
const tree: z.ZodType<Device> = device.extend({ children: z.lazy(() => tree.array()).optional() });
export const lsblk = z.object({ blockdevices: tree.array() });

export async function verifyBackup(exec: Exec, settings: string, image: string) {
  const live = resolve(settings);
  const dir = resolve(image);
  const id = osDevice();
  await checkLive(exec, live);
  await checkManifest(dir, diskFiles);
  const offline = lsblk
    .extend({ osDevice: z.literal(id), osPath: z.string() })
    .parse(JSON.parse(text(join(dir, "disks.json"))));
  ensure(
    offline.blockdevices.some(
      (d) => d.path === offline.osPath && d.size === diskSize && d.type === "disk",
    ),
    "Phase 3 NVMe identity mismatch",
  );
  const members = compareRaid(
    await archiveEntry(exec, live, "raid.txt"),
    text(join(dir, "raid.txt")),
  );
  await verifyImage(join(dir, "disk.img.zst"), diskSize, text(join(dir, "source.sha256")).trim());
  return { live, offline, members };
}
