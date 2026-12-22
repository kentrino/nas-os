import type { Exec } from "hacksh";
import { inspectStep } from "./log";
import { identity } from "./identity";
import { ensure } from "@/lib/io";

const diskutil = "/usr/sbin/diskutil";

export async function plist(exec: Exec, ...args: string[]) {
  const { stdout: input } = await exec(diskutil, args, { display: false });
  return JSON.parse(
    (await exec("/usr/bin/plutil", ["-convert", "json", "-o", "-", "-"], { input, display: false }))
      .stdout,
  );
}

export function checkDisk(info: Record<string, unknown>) {
  ensure(
    info.Internal === false &&
      info.WholeDisk === true &&
      info.VirtualOrPhysical === "Physical" &&
      info.BusProtocol === "USB" &&
      info.WritableMedia === true &&
      info.DeviceBlockSize === 512 &&
      Number(info.TotalSize) >= 150 * 2 ** 30,
    "Expected a writable external USB disk (512-byte sectors, >=150 GiB)",
  );
}

export async function physical(exec: Exec, id: string) {
  ensure(/^disk[0-9]+$/.test(id), "Expected a whole disk identifier");
  const info = await plist(exec, "info", "-plist", id);
  checkDisk(info);
  ensure(info.DeviceIdentifier === id, "Disk changed");
  return { id, bytes: info.TotalSize, model: info.MediaName };
}

export async function inspect(exec: Exec, expected?: string) {
  const volume = await inspectStep("Pleiades の確認", () =>
    plist(exec, "info", "-plist", "/Volumes/Pleiades"),
  );
  ensure(
    volume.MountPoint === "/Volumes/Pleiades" &&
      volume.VolumeName === "Pleiades" &&
      volume.Internal === false &&
      volume.VolumeUUID,
    "Mount the external Pleiades APFS volume",
  );
  const [container] = await inspectStep(
    "APFS 構成の取得",
    async () =>
      (await plist(exec, "apfs", "list", "-plist", volume.APFSContainerReference)).Containers,
  );
  ensure(
    container.Volumes.length === 1 &&
      container.Volumes[0].APFSVolumeUUID === volume.VolumeUUID &&
      container.PhysicalStores.length === 1,
    "Refusing shared APFS container",
  );
  const store = container.PhysicalStores[0];
  const disk = await inspectStep("物理ディスクの確認", () =>
    physical(exec, store.DeviceIdentifier.replace(/s2$/, "")),
  );
  const parts = await inspectStep(
    "パーティションの取得",
    async () => (await plist(exec, "list", "-plist", disk.id)).AllDisksAndPartitions[0].Partitions,
  );
  ensure(
    parts.length === 2 &&
      parts[0].Content === "EFI" &&
      parts[1].Content === "Apple_APFS" &&
      parts[1].DiskUUID === store.DiskUUID &&
      store.DiskUUID,
    "Unexpected Pleiades partition map",
  );
  return {
    ...disk,
    ...(await identity(exec, disk.id, expected)),
    volume: volume.VolumeUUID,
    partition: store.DiskUUID,
    used: container.Volumes[0].CapacityInUse,
  };
}
