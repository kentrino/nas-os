import { inspectStep } from "./log";
import { identity } from "./identity";
import { ensure, run } from "@/lib/io";

const diskutil = "/usr/sbin/diskutil";

export function plist(...args: string[]) {
  const input = run([diskutil, ...args]);
  return JSON.parse(run(["/usr/bin/plutil", "-convert", "json", "-o", "-", "-"], { input }));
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

export function physical(id: string) {
  ensure(/^disk[0-9]+$/.test(id), "Expected a whole disk identifier");
  const info = plist("info", "-plist", id);
  checkDisk(info);
  ensure(info.DeviceIdentifier === id, "Disk changed");
  return { id, bytes: info.TotalSize, model: info.MediaName };
}

export function inspect(expected?: string) {
  const volume = inspectStep("Pleiades の確認", () => plist("info", "-plist", "/Volumes/Pleiades"));
  ensure(
    volume.MountPoint === "/Volumes/Pleiades" &&
      volume.VolumeName === "Pleiades" &&
      volume.Internal === false &&
      volume.VolumeUUID,
    "Mount the external Pleiades APFS volume",
  );
  const [container] = inspectStep(
    "APFS 構成の取得",
    () => plist("apfs", "list", "-plist", volume.APFSContainerReference).Containers,
  );
  ensure(
    container.Volumes.length === 1 &&
      container.Volumes[0].APFSVolumeUUID === volume.VolumeUUID &&
      container.PhysicalStores.length === 1,
    "Refusing shared APFS container",
  );
  const store = container.PhysicalStores[0];
  const disk = inspectStep("物理ディスクの確認", () =>
    physical(store.DeviceIdentifier.replace(/s2$/, "")),
  );
  const parts = inspectStep(
    "パーティションの取得",
    () => plist("list", "-plist", disk.id).AllDisksAndPartitions[0].Partitions,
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
    ...identity(disk.id, expected),
    volume: volume.VolumeUUID,
    partition: store.DiskUUID,
    used: container.Volumes[0].CapacityInUse,
  };
}
