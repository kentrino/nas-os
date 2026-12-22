import type { DiskTask } from "@/backup/commands/disk/disk";
import raid from "@/backup/commands/disk/scripts/dump-raid.sh";
import { ensure, run } from "../io";
import { preflight } from "./preflight";

export function collect(
  device: string,
  size: number,
  task: DiskTask,
  args: number[],
  output?: string,
) {
  const resolved = preflight(device, size);
  const options = { output, interactive: !output };
  switch (task) {
    case "dump-disks":
      return run(
        [
          "bash",
          "-euo",
          "pipefail",
          "-c",
          `lsblk --json --bytes -o NAME,PATH,SIZE,MODEL,SERIAL,TYPE,FSTYPE,UUID,PARTUUID,MOUNTPOINTS |
jq --arg id "$1" --arg path "$2" '. + {osDevice: $id, osPath: $path}'`,
          "--",
          device,
          resolved,
        ],
        options,
      );
    case "dump-raid":
      return run(["bash", "-euo", "pipefail", "-c", raid], options);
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
      return run(
        [
          "bash",
          "-euo",
          "pipefail",
          "-c",
          'dd if="$1" bs=4M iflag=fullblock,skip_bytes,count_bytes skip="$2" count="$3" status=none | zstd -T2 -3 -c',
          "--",
          device,
          String(offset),
          String(length),
        ],
        options,
      );
    }
    case "hash-os":
      return run(
        ["bash", "-euo", "pipefail", "-c", `sha256sum < "$1" | cut -d' ' -f1`, "--", device],
        options,
      );
    default:
      throw new Error("Unknown disk task");
  }
}
