import type { DiskTask } from "@/backup/commands/disk/disk";
import { join } from "node:path";
import { ensure, text } from "../io";
import { command } from "../remote";
import { guard } from "./preflight";

export const raid = text(
  join(import.meta.dirname, "../../backup/commands/disk/scripts/dump-raid.sh"),
);

export function diskCommand(device: string, size: number, task: DiskTask, args: number[]) {
  const check = guard(device, size);
  switch (task) {
    case "dump-disks":
      return (
        check +
        `lsblk --json --bytes -o NAME,PATH,SIZE,MODEL,SERIAL,TYPE,FSTYPE,UUID,PARTUUID,MOUNTPOINTS |
jq --arg id "$dev" --arg path "$resolved" '. + {osDevice: $id, osPath: $path}'`
      );
    case "dump-raid":
      return check + raid;
    case "dump-os": {
      const [offset, length] = args;
      ensure(
        Number.isSafeInteger(offset) &&
          offset >= 0 &&
          Number.isSafeInteger(length) &&
          length > 0 &&
          offset + length <= size,
        "Invalid disk range",
      );
      return (
        check +
        command`dd if="$dev" bs=4M iflag=fullblock,skip_bytes,count_bytes skip=${offset} count=${length} status=none | zstd -T2 -3 -c`
      );
    }
    case "hash-os":
      return check + `sha256sum < "$dev" | cut -d' ' -f1`;
  }
}
