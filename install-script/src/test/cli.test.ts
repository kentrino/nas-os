import { expect, test } from "vite-plus/test";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { artifactHash } from "@/download/artifact";
import { main } from "@/cli";
import { parseArgs } from "hacksh";
import { checkManifest, manifest, run, text } from "@/lib/io";
import { checkLive, livePayload } from "@/backup/commands/live/live";
import { capture, diskFiles } from "@/backup/commands/disk/disk";
import { compareRaid, inventory, lsblk } from "@/backup/commands/verify/verify";
import { install } from "@/install/install";
import { generate } from "@/storage/prepare";
import { fixture, temporary } from "./fixtures";

test("artifact hash is bound to a single file", () => {
  const hash = "A".repeat(64);
  expect(artifactHash(hash + "  mars-rescue.iso.age\n")).toBe(hash.toLowerCase());
  expect(() => artifactHash(hash + "  other")).toThrow();
  expect(() => artifactHash(hash + "  mars-rescue.iso.age\nextra")).toThrow();
});

test("install parses only explicit erase requests", async () => {
  const args = ["192.168.0.191", "live", "disk"];
  const parsed = await parseArgs(main.subCommands!.install, args, {
    env: { MARS_ERASE_NVME: "true" },
  });
  expect(parsed.args).toMatchObject({ eraseNvme: false });
  expect(
    (await parseArgs(main.subCommands!.install, [...args, "--erase-nvme"])).args,
  ).toMatchObject({ eraseNvme: true });
  await expect(parseArgs(main.subCommands!.install, ["bad", "a", "b"])).rejects.toThrow();
});

test("live archive and binary transfer", () =>
  temporary(async (dir) => {
    run(["bash", "-n"], { input: livePayload("/dev/disk/by-id/nvme-eui.0123456789abcdef") });
    const status = ["system", "storage", "shares", "docker", "postgres"]
      .map((k) => k + " OK\n")
      .join("");
    run(["cat"], { input: status, output: join(dir, "status.txt") });
    const file = "settings.tar.zst";
    run(["tar", "-cf", "raw.tar", "./status.txt"], { cwd: dir });
    run(["zstd", "-q", "raw.tar", "-o", file], { cwd: dir });
    writeFileSync(join(dir, "SHA256SUMS"), await manifest(dir, [file]));
    await checkLive(dir);
    appendFileSync(join(dir, file), "bad");
    await expect(checkLive(dir)).rejects.toThrow("SHA256SUMS");
  }));

test("resume skips completed frames and verifies source independently", () =>
  temporary(async (dir) => {
    const path = (name: string) => join(dir, name);
    const partial = path("disk.img.zst.partial");
    writeFileSync(partial, "");
    writeFileSync(path("checkpoint"), "fixture 0 0\n");
    const offsets: number[] = [];
    let drop = true,
      source = "changed";
    const captureFixture = () =>
      capture(dir, "fixture", 7, 4, (task, file, offset, length) => {
        if (task === "dump-os") {
          offsets.push(offset);
          if (drop && offset === 4) throw new Error("dropped");
          run(["zstd", "-qc"], { input: "fixture".slice(offset, offset + length), output: file });
        } else if (task === "hash-os") {
          writeFileSync(file, createHash("sha256").update(source).digest("hex"));
        } else writeFileSync(file, task);
      });
    await expect(captureFixture()).rejects.toThrow("dropped");
    appendFileSync(partial, "uncommitted");
    drop = false;
    await expect(captureFixture()).rejects.toThrow("Level 2");
    expect(existsSync(path("disk.img.zst"))).toBe(false);
    source = "fixture";
    await captureFixture();
    expect(offsets).toEqual([0, 4, 4]);
    await checkManifest(dir, diskFiles);
    expect(run(["zstd", "-dc", path("disk.img.zst")])).toBe("fixture");
  }));

test("RAID checks survive renumbering and reject changed pairs", () => {
  const { report, disks } = fixture();
  const members = compareRaid(report.replaceAll("sd", "vd"), report);
  expect(Object.keys(generate(disks, disks, members))).toEqual(["volume1", "volume2"]);
  for (const changed of [
    "RAID members found: 4",
    report.replaceAll("44444441", "44444443"),
    report.replace("ddddddd0", "ddddddd9"),
    report.replaceAll("100", "300"),
    report.replace("device 0", "device 1"),
    report.replace("sd1\n", "sd0\n"),
  ]) {
    expect(() => compareRaid(report, changed)).toThrow();
  }
  expect(() => inventory(report + report)).toThrow();
});

test("install stops at every failed gate and defaults to a dry run", async () => {
  for (const failure of ["config", "backup", "key", "build", "rescue", "prompt", "dry"]) {
    const calls: string[] = [];
    function gate(name: string) {
      calls.push(name);
      if (name === failure) throw new Error(name);
      return name;
    }
    const actions = {
      checkConfig: () => gate("config"),
      verifyBackup: async () => {
        gate("backup");
      },
      recoveryKey: () => gate("key"),
      build: () => gate("build"),
      checkRescue: () => gate("rescue"),
      confirmErase: () => gate("prompt"),
      deploy: () => gate("deploy"),
    };
    const check = install("127.0.0.1", "live", "disk", failure !== "dry", actions);
    if (failure === "dry") await check;
    else await expect(check).rejects.toThrow(failure);
    expect(calls.at(-1)).toBe(failure === "dry" ? "rescue" : failure);
  }
});

test("remote preflight rejects mounts, swap and extra drives", () => {
  const preflight = text(join(import.meta.dirname, "../backup/commands/disk/scripts/preflight.sh"));
  const target = text(
    join(import.meta.dirname, "../check/commands/rescue/check-target.sh"),
  ).replace("/sys/firmware/efi/efivars", "/tmp");
  const input =
    text(join(import.meta.dirname, "mock-rescue.bash")) + "\n" + preflight + "\n" + target;
  const simulate = (fault: string) =>
    run(["bash", "-s", "--", "7", "/dev/disk/by-id/nvme-eui.0123456789abcdef"], {
      input,
      env: { ...process.env, FAULT: fault },
    });
  expect(simulate("")).toContain("checks passed");
  for (const fault of ["mount", "swap", "hdd"]) expect(() => simulate(fault)).toThrow();
});

test("UGOS lsblk accepts human-readable sizes", () => {
  const disk = { name: "sda", type: "disk", size: "10.9T", mountpoints: null };
  expect(lsblk.parse({ blockdevices: [disk] }).blockdevices[0]).toEqual(disk);
});

test("USB preparation is opt-in and restricted to physical USB media", async () => {
  const { checkDisk } = await import("@/usb/commands/inspect/inspect");
  const disk = {
    Internal: false,
    WholeDisk: true,
    VirtualOrPhysical: "Physical",
    BusProtocol: "USB",
    WritableMedia: true,
    DeviceBlockSize: 512,
    TotalSize: 500107862016,
  };
  checkDisk(disk);
  for (const change of [
    { Internal: true },
    { WholeDisk: false },
    { VirtualOrPhysical: "Virtual" },
    { BusProtocol: "PCI" },
    { WritableMedia: false },
    { DeviceBlockSize: 4096 },
    { TotalSize: 1024 },
  ]) {
    expect(() => checkDisk({ ...disk, ...change })).toThrow();
  }
  const prepare = main.subCommands!.usb.subCommands!.prepare;
  const { usbIdentity } = await import("@/usb/commands/inspect/identity");
  const device = {
    IOObjectClass: "IOUSBHostDevice",
    IORegistryEntryID: 10,
    "USB Serial Number": "SSD123",
    IORegistryEntryChildren: [{ "BSD Name": "disk4" }],
  };
  const hub = {
    ...device,
    IORegistryEntryID: 9,
    "USB Serial Number": "Hub",
    IORegistryEntryChildren: [device],
  };
  expect(usbIdentity("disk4", [hub, device], "usb-SSD123")).toEqual({
    deviceId: "usb-SSD123",
    connection: 10,
  });
  expect(() => usbIdentity("disk4", [hub], "usb-Hub")).toThrow();
  expect(() => usbIdentity("disk5", [device])).toThrow();
  expect(() => usbIdentity("disk4", [{ ...device, "USB Serial Number": "" }])).toThrow();
  expect(() =>
    usbIdentity("disk4", [
      device,
      { ...device, IORegistryEntryID: 11, IORegistryEntryChildren: [] },
    ]),
  ).toThrow();
  await expect(parseArgs(prepare, ["disk4"])).rejects.toThrow();
  const parsed = await parseArgs(prepare, ["usb-SSD123"], {
    env: { MARS_USB_PREPARE_ERASE: "true" },
  });
  expect(parsed.args).toMatchObject({ erase: false });
});

test("USB capture bundles offline and rejects unsafe resume names", async () => {
  const { captureScript } = await import("@/usb/commands/capture/capture");
  await expect(captureScript("../../other", true)).rejects.toThrow();
  const script = await captureScript("nvme-20261221T123456Z", false);
  run(["bash", "-n"], { input: script });
  expect(script).not.toContain("hacksh");
  expect(script).toContain("nvme-20261221T123456Z new");
});

test("USB mount is restricted to the second partition of the boot disk", () =>
  temporary(async (dir) => {
    const script = text(join(import.meta.dirname, "../usb/mount.sh"));
    const mock = `
set -euo pipefail
resolved=/dev/nvme0n1
mode=rw
findmnt() { if [[ $4 == /iso ]]; then echo /dev/sdb1; else echo /dev/sdb2; fi; }
lsblk() {
  case $2 in
    TRAN) echo usb ;;
    PTTYPE) echo gpt ;;
    NAME) printf '/dev/sdb\\n/dev/sdb1\\n/dev/sdb2\\n' ;;
    MOUNTPOINTS) if [[ $FAULT == mounted ]]; then echo /other; fi ;;
    *) exit 1 ;;
  esac
}
blkid() {
  case "$2 \${!#}" in
    "LABEL /dev/sdb1") echo MARSRESCUE ;;
    "LABEL /dev/sdb2") if [[ $FAULT == label ]]; then echo data; else echo MARSBACKUP; fi ;;
    "TYPE /dev/sdb1") echo vfat ;;
    "TYPE /dev/sdb2") echo ext4 ;;
    "PART_ENTRY_TYPE /dev/sdb2") echo 0fc63daf-8483-4772-8e79-3d69d8477de4 ;;
    *) exit 1 ;;
  esac
}
blockdev() { echo 8589934592; }
mount() { echo "$@" > mounted; }
umount() { :; }
`;
    const simulate = (fault: string) =>
      run(["bash", "-s"], {
        input: mock + script,
        cwd: dir,
        env: { ...process.env, FAULT: fault },
      });
    for (const fault of ["mounted", "label"]) expect(() => simulate(fault)).toThrow();
    expect(existsSync(join(dir, "mounted"))).toBe(false);
    simulate("");
    expect(text(join(dir, "mounted"))).toContain("rw,nosuid,nodev,noexec /dev/sdb2 ");
  }));

test("bundled USB worker captures and verifies a small synthetic disk", () =>
  temporary(async (dir) => {
    const { captureScript } = await import("@/usb/commands/capture/capture");
    const name = "nvme-20261221T123456Z";
    const body = await captureScript(name, false);
    const script = body.split("<<'MARS_WORKER'\n")[1].split("\nMARS_WORKER\n")[0];
    const worker = join(dir, "capture.mjs");
    writeFileSync(worker, script);
    const scripts = {
      preflight: "set -eo pipefail",
      "dump-disks": "echo '{}'",
      "dump-raid": "echo mock",
      "dump-os": "printf fixture | zstd -qc",
      "hash-os": "echo " + createHash("sha256").update("fixture").digest("hex"),
    };
    run([
      process.execPath,
      worker,
      dir,
      "fixture",
      name,
      "new",
      "7",
      Buffer.from(JSON.stringify(scripts)).toString("base64"),
    ]);
    await checkManifest(join(dir, name), diskFiles);
    expect(run(["zstd", "-dc", join(dir, name, "disk.img.zst")])).toBe("fixture");
  }));
