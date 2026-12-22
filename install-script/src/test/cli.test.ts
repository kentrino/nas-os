import { expect, test } from "vite-plus/test";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { artifactHash } from "@/download/artifact";
import { main } from "@/cli";
import { getContext, parseArgs } from "hacksh";
import { checkManifest, manifest, transfer } from "@/lib/io";
import { checkLive, livePayload } from "@/backup/commands/live/live";
import { capture, diskFiles } from "@/backup/commands/disk/disk";
import { compareRaid, inventory, lsblk } from "@/backup/commands/verify/verify";
import { confirmErase, install } from "@/install/install";
import { generate } from "@/storage/prepare";
import { fixture, temporary } from "./fixtures";

test("artifact hash is bound to a single file", () => {
  const hash = "A".repeat(64);
  expect(artifactHash(hash + "  mars-rescue.iso.age\n")).toBe(hash.toLowerCase());
  expect(() => artifactHash(hash + "  other")).toThrow();
  expect(() => artifactHash(hash + "  mars-rescue.iso.age\nextra")).toThrow();
});

test("install parses only explicit erase requests", async () => {
  const args = ["192.168.0.191"];
  const parsed = await parseArgs(main.subCommands!.install, args, {
    env: { MARS_ERASE_NVME: "true" },
  });
  expect(parsed.args).toMatchObject({ eraseNvme: false });
  expect(
    (await parseArgs(main.subCommands!.install, [...args, "--erase-nvme"])).args,
  ).toMatchObject({ eraseNvme: true });
  await expect(parseArgs(main.subCommands!.install, ["bad"])).rejects.toThrow();
});

test("live archive and binary transfer", () =>
  temporary(async (dir) => {
    const { exec } = getContext();
    await exec("bash", ["-n"], {
      input: livePayload("/dev/disk/by-id/nvme-eui.0123456789abcdef"),
    });
    const status = ["system", "storage", "shares", "docker", "postgres"]
      .map((k) => k + " OK\n")
      .join("");
    const file = "settings.tar.zst";
    async function verify(result: string) {
      transfer(["cat"], join(dir, "status.txt"), { input: result });
      await exec("tar", ["-cf", "raw.tar", "./status.txt"], { cwd: dir });
      await exec("zstd", ["-qf", "raw.tar", "-o", file], { cwd: dir });
      writeFileSync(join(dir, "SHA256SUMS"), await manifest(dir, [file]));
      await checkLive(dir);
    }
    await verify(status);
    const skipped = status.replace("postgres OK", "postgres SKIPPED_NVME");
    await verify(skipped);
    await expect(verify(status.replace("postgres OK", "postgres FAILED"))).rejects.toThrow(
      "Incomplete",
    );
    await expect(verify(skipped.replace("storage OK", "storage FAILED"))).rejects.toThrow(
      "Incomplete",
    );
    appendFileSync(join(dir, file), "bad");
    await expect(checkLive(dir)).rejects.toThrow("SHA256SUMS");
  }));

test("resume skips completed frames and verifies source independently", () =>
  temporary(async (dir) => {
    const { exec } = getContext();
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
          transfer(["zstd", "-qc"], file, { input: "fixture".slice(offset, offset + length) });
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
    expect((await exec("zstd", ["-dc", path("disk.img.zst")])).stdout).toBe("fixture");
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
  for (const failure of ["config", "build", "rescue", "prompt", "dry"]) {
    const calls: string[] = [];
    function gate(name: string) {
      calls.push(name);
      if (name === failure) throw new Error(name);
      return name;
    }
    const actions = {
      checkConfig: async () => void gate("config"),
      build: async () => gate("build"),
      checkRescue: async () => void gate("rescue"),
      deploy: async () => void gate("deploy"),
    };
    const prompt = failure === "dry" ? undefined : { text: async () => gate("prompt") };
    const check = install("127.0.0.1", prompt, actions);
    if (failure === "dry") await check;
    else await expect(check).rejects.toThrow(failure);
    expect(calls.at(-1)).toBe(failure === "dry" ? "rescue" : failure);
  }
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

test("NVMe erase waits for a complete exact confirmation before deploying", async () => {
  const ip = "192.0.2.1";
  let deployments = 0;
  const actions = {
    checkConfig: async () => {},
    build: async () => "fixture",
    checkRescue: async () => {},
    deploy: async () => {
      deployments++;
    },
  };
  const phrase = "ERASE MARS NVME";
  for (const answer of ["E", "", phrase + " ", "ERASE PLEIADES", "\x1b[<65;77;62M"]) {
    await expect(install(ip, { text: async () => answer }, actions)).rejects.toThrow("確認文");
  }
  await install(
    ip,
    {
      text: async ({ message }) => {
        expect(message).toContain(ip);
        expect(message).toContain(phrase);
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(deployments).toBe(0);
        return phrase;
      },
    },
    actions,
  );
  expect(deployments).toBe(1);
});

test("NVMe confirmation locates the first mismatch including invisible input", async () => {
  const check = (answer: string) => confirmErase({ text: async () => answer }, "192.0.2.1", true);
  await expect(check("ERACE MARS NVME")).rejects.toThrow(
    "4文字目: 期待値 S (U+0053) / 入力 C (U+0043)",
  );
  await expect(check("ERASE MARS NVME ")).rejects.toThrow(
    "16文字目: 期待値 入力末尾 / 入力 半角スペース",
  );
  await expect(check("ERASE\u3000MARS NVME")).rejects.toThrow("U+3000");
  await expect(check("E")).rejects.toThrow("2文字目: 期待値 R (U+0052) / 入力 入力末尾");
  await check("ERASE MARS NVME");
});
