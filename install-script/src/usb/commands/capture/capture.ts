import { getContext } from "hacksh";
import { diskFiles, parseCheckpoint } from "@/backup/commands/disk/disk";
import { ensure } from "@/lib/io";
import { command, quote } from "@/lib/remote";
import { diskCommand } from "@/lib/remote/collect";
import type { Mounted } from "@/lib/remote/usb";
import { backup } from "@/usb/mount";

export async function captureUsb(
  usb: Mounted,
  device: string,
  size: number,
  name: string,
  resume: boolean,
  chunk = 2 ** 30,
) {
  backup.parse(name);
  const enter = command`[[ -d ${name} && ! -L ${name} ]]
cd ${name}
`;
  const run = (line: string) => usb.run(enter + line);
  if (!resume)
    await usb.run(command`mkdir ${name}
cd ${name}
touch disk.img.zst.partial
echo ${device} 0 0 > checkpoint`);
  const state =
    await run(`bad=$(find . -mindepth 1 -maxdepth 1 \\( ! -type f -o ! -links 1 \\) -print -quit)
[[ -z $bad && ! -e disk.img.zst && -f checkpoint && -f disk.img.zst.partial ]]
stat -c %s disk.img.zst.partial
cat checkpoint
mkdir .capturing`);
  try {
    const [bytes, ...record] = state.split("\n");
    let { offset, compressed } = parseCheckpoint(
      record.join("\n"),
      device,
      size,
      chunk,
      Number(bytes),
    );
    const space = await run(command`truncate -s ${compressed} disk.img.zst.partial
df -B1 --output=avail . | tail -1`);
    ensure(
      Number(space) >= size - offset + 5 * 2 ** 30,
      "Need remaining raw bytes plus 5 GiB free",
    );
    await run("(" + diskCommand(device, size, "dump-disks", []) + ") > disks.json");
    await run("(" + diskCommand(device, size, "dump-raid", []) + ") > raid.txt");
    while (offset < size) {
      const length = Math.min(chunk, size - offset);
      getContext().logger.info(`Reading ${offset} / ${size}`);
      const frame = diskCommand(device, size, "dump-os", [offset, length]);
      await run(
        "(" +
          frame +
          ") > frame.tmp\n" +
          command`actual=$(zstd -dc frame.tmp | wc -c)
[[ $actual -eq ${length} ]]
cat frame.tmp >> disk.img.zst.partial
packed=$(stat -c %s disk.img.zst.partial)
echo ${device} ${offset + length} "$packed" > checkpoint.tmp
mv checkpoint.tmp checkpoint
rm frame.tmp`,
      );
      offset += length;
    }
    getContext().logger.info("Re-reading the source NVMe for Level 2 verification...");
    await run("(" + diskCommand(device, size, "hash-os", []) + ") > source.sha256");
    const files = diskFiles.map(quote).join(" ");
    await run(`bytes=$(zstd -dc disk.img.zst.partial | wc -c)
[[ $bytes -eq ${size} ]]
hash=$(zstd -dc disk.img.zst.partial | sha256sum | cut -d' ' -f1)
[[ $hash == "$(cat source.sha256)" ]]
mv disk.img.zst.partial disk.img.zst
sha256sum ${files} > SHA256SUMS
sha256sum -c SHA256SUMS
rm checkpoint`);
  } finally {
    await run("rmdir .capturing");
  }
}
