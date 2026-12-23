import { getContext, parseArgs } from "hacksh";
import { test, expect } from "vite-plus/test";
import { mkdirSync, writeFileSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { diskFiles } from "@/backup/commands/disk/disk";
import { verifyMounted } from "@/backup/commands/verify/usb";
import { manifest } from "@/lib/io";
import { fixture, temporary } from "./fixtures";

test("USB verification runs on the mounted host and rejects unsafe or inconsistent captures", () =>
  temporary(async (cwd) => {
    const { exec } = getContext();
    const name = "nvme-20261222T071836Z";
    const dir = join(cwd, name);
    mkdirSync(dir);
    const file = (part: string) => join(dir, part);
    const { report } = fixture();
    const device = "/dev/disk/by-id/nvme-eui.0123456789abcdef";
    const path = "/dev/nvme0n1";
    writeFileSync(
      file("disks.json"),
      JSON.stringify({
        osDevice: device,
        osPath: path,
        blockdevices: [{ path, name: "nvme0n1", type: "disk", size: 7 }],
      }),
    );
    writeFileSync(file("raid.txt"), report.replaceAll("sd", "vd"));
    writeFileSync(
      file("source.sha256"),
      createHash("sha256").update("fixture").digest("hex") + "\n",
    );
    await exec("zstd", ["-q", "-o", file("disk.img.zst")], { input: "fixture" });
    const seal = async () => writeFileSync(file("SHA256SUMS"), await manifest(dir, diskFiles));
    await seal();
    const usb = {
      run: async (line: string) =>
        (await exec("bash", ["-euo", "pipefail", "-c", line], { cwd, display: false })).stdout,
    };
    const verify = (raid = report) => verifyMounted(usb, name, device, 7, raid);
    await verify();
    await expect(verify(report.replaceAll("100", "300"))).rejects.toThrow();
    await expect(verifyMounted(usb, name, device + "1", 7, report)).rejects.toThrow();
    await expect(verifyMounted(usb, "../" + name, device, 7, report)).rejects.toThrow();
    symlinkSync("missing", file("checkpoint"));
    await expect(verify()).rejects.toThrow();
    unlinkSync(file("checkpoint"));
    writeFileSync(file("source.sha256"), "0".repeat(64));
    await expect(verify()).rejects.toThrow();
    await seal();
    await expect(verify()).rejects.toThrow();
    unlinkSync(file("disk.img.zst"));
    symlinkSync("raid.txt", file("disk.img.zst"));
    await expect(verify()).rejects.toThrow();
  }));

test("USB backup arguments belong only to standalone verification", async () => {
  const { verifyCommand } = await import("@/backup/commands/verify");
  const { installCommand } = await import("@/install");
  const pair = ["backup/live", "nvme-20261222T071836Z"];
  const ip = "192.168.0.193";
  expect((await parseArgs(verifyCommand, [...pair, "--usb-ip", ip])).args.usbIp).toBe(ip);
  await expect(parseArgs(installCommand, [ip, ...pair])).rejects.toThrow();
  await expect(parseArgs(installCommand, [ip, "--usb"])).rejects.toThrow();
});
