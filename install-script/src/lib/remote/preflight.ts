import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { basename } from "node:path";
import { ensure, run } from "../io";

export function query(...args: string[]) {
  return run(args).trim();
}

export function preflight(device: string, size: number) {
  ensure(query("hostname") === "mars-rescue", "Unexpected rescue hostname");
  ensure(/^\/dev\/disk\/by-id\/nvme-eui\.[a-f0-9]{16}$/.test(device), "Invalid NVMe ID");
  const resolved = query("readlink", "-e", device);
  ensure(/^\/dev\/nvme\d+n\d+$/.test(resolved), "Invalid NVMe path");
  ensure(query("blockdev", "--getsize64", device) === String(size), "Unexpected disk size");
  const serial = run(["lsblk", "-bdno", "SERIAL", device]);
  ensure(
    createHash("sha256").update(serial).digest("hex") ===
      "df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a",
    "Unexpected disk serial",
  );
  ensure(!query("lsblk", "-nrpo", "MOUNTPOINTS", device), "Mounted NVMe");
  for (const swap of query("swapon", "--noheadings", "--show=NAME").split(/\s+/)) {
    ensure(swap !== resolved && !swap.startsWith(resolved + "p"), "Active NVMe swap");
  }
  const name = basename(resolved);
  const partitions = readdirSync("/sys/class/block").filter((node) => node.startsWith(name + "p"));
  for (const node of [name, ...partitions]) {
    ensure(!readdirSync(`/sys/class/block/${node}/holders`).length, "Active holder on " + node);
  }
  ensure(!readdirSync("/sys/block").some((node) => node.startsWith("md")), "Unexpected md device");
  return resolved;
}

export function checkTarget(resolved: string) {
  ensure(
    query("uname", "-m") === "x86_64" && statSync("/sys/firmware/efi/efivars").isDirectory(),
    "Boot rescue USB in x86_64 UEFI mode",
  );
  run(["lsblk", "-o", "NAME,TYPE,TRAN,SIZE,MODEL,MOUNTPOINTS"], { interactive: true });
  const media = query("findmnt", "-nro", "SOURCE", "/iso");
  const disks = query("lsblk", "-srnpo", "NAME,TYPE", media)
    .split("\n")
    .map((row) => row.split(/\s+/))
    .filter(([, kind]) => kind === "disk");
  ensure(disks.length === 1, "Ambiguous rescue disk");
  const usb = disks[0][0];
  ensure(usb !== resolved && query("lsblk", "-dnro", "TRAN", usb) === "usb", "Invalid rescue USB");
  for (const row of query("lsblk", "-dnpo", "NAME,TYPE").split("\n")) {
    const [disk, kind] = row.split(/\s+/);
    ensure(kind !== "disk" || disk === resolved || disk === usb, "Unexpected disk " + disk);
  }
  console.log("Rescue USB and NVMe checks passed. No installation performed.");
}
