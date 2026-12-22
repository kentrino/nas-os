import { getContext } from "hacksh";
import { join, resolve } from "node:path";
import { diskSize, osDevice, text } from "@/lib/io";
import { command, quote, remote } from "@/lib/remote";
import { withBackup, type Mounted } from "@/lib/remote/usb";
import { backup } from "@/usb/mount";
import { diskFiles } from "../disk/disk";
import { archiveEntry, checkLive } from "../live/live";
import { inventory } from "./verify";

const metadata = text(join(import.meta.dirname, "metadata.jq"));

export async function verifyMounted(
  usb: Pick<Mounted, "run">,
  name: string,
  device: string,
  size: number,
  raid: string,
) {
  backup.parse(name);
  const expected = inventory(raid).map(({ uuid, array, role, bytes }) => ({
    uuid,
    array,
    role: "Active device " + role,
    bytes: String(bytes),
  }));
  const files = diskFiles.map(quote).join(" ");
  const enter =
    command`[[ -d ${name} && ! -L ${name} ]] || { echo "Backup directory missing or unsafe" >&2; exit 1; }
cd ${name}
[[ ! -e checkpoint && ! -L checkpoint && ! -e .capturing && ! -L .capturing ]] || { echo "Incomplete USB capture" >&2; exit 1; }
` +
    `for file in ${files} SHA256SUMS; do
  [[ -f "$file" && ! -L "$file" ]] || { echo "Invalid backup file: $file" >&2; exit 1; }
done
`;
  const { logger } = getContext();
  logger.step("NAS で NVMe と RAID メンバーを P0 の記録と照合");
  await usb.run(
    enter +
      command`jq -se --arg device ${device} --argjson size ${size} --argjson expected ${JSON.stringify(expected)} --rawfile raid raid.txt ${metadata} disks.json >/dev/null`,
  );
  logger.step("NAS で USB 上の全ファイルの SHA-256 を照合");
  // Rebuild the manifest from fixed names. Never follow paths supplied by the USB.
  await usb.run(enter + `sha256sum ${files} | cmp - SHA256SUMS`);
  logger.step("NAS でイメージの展開サイズを検証");
  await usb.run(
    enter +
      command`bytes=$(zstd -dc disk.img.zst | wc -c)
[[ $bytes -eq ${size} ]] || { echo "Invalid image size: $bytes" >&2; exit 1; }`,
  );
  logger.step("NAS で展開したイメージを取得時の NVMe SHA-256 と照合");
  await usb.run(
    enter +
      `hash=$(zstd -dc disk.img.zst | sha256sum | cut -d' ' -f1)
[[ $hash == "$(cat source.sha256)" ]] || { echo "Level 2 SHA-256 mismatch" >&2; exit 1; }`,
  );
}

export async function verifyUsb(ip: string, settings: string, name: string) {
  backup.parse(name);
  const live = resolve(settings);
  await checkLive(live);
  const raid = await archiveEntry(live, "raid.txt");
  const device = osDevice();
  await using $ = remote(ip);
  await withBackup($, device, diskSize, "ro", (usb) =>
    verifyMounted(usb, name, device, diskSize, raid),
  );
  getContext().logger.success("USB 上の P3 バックアップを検証しました: " + name);
}
