import { test, expect } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { bundleWorker } from "@/lib/remote";
import { sshSession } from "@/lib/ssh";
import { checkManifest, text } from "@/lib/io";
import { diskFiles } from "@/backup/commands/disk/disk";
import { temporary, withExec } from "./fixtures";

const input = bundleWorker().replace(
  "df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a",
  createHash("sha256").update("serial\n").digest("hex"),
);
function simulate(cwd: string, request: object, fault = "") {
  const payload = Buffer.from(
    JSON.stringify({ device: "/dev/disk/by-id/nvme-eui.0123456789abcdef", size: 7, request }),
  ).toString("base64");
  return spawnSync(
    process.execPath,
    ["--import", join(import.meta.dirname, "mock-rescue.mjs"), "--input-type=module", "-", payload],
    { input, cwd, env: { ...process.env, FAULT: fault } },
  );
}
test("offline worker checks the host before running a task", () => {
  expect(input).not.toContain("hacksh");
  const check = (fault: string) => simulate(process.cwd(), { task: "check" }, fault);
  const result = check("");
  expect(result.status, result.stderr.toString()).toBe(0);
  expect(result.stdout.toString()).toContain("checks passed");
  for (const fault of ["mount", "swap", "hdd", "md", "holder", "serial"])
    expect(check(fault).status, fault).toBe(1);
});
test("USB worker verifies boot media, captures, and streams a verified image", () =>
  temporary(async (dir) => {
    const name = "nvme-20261221T123456Z";
    const capture = { task: "capture", name, resume: false };
    expect(simulate(dir, { ...capture, name: "../../other", resume: true }).status).toBe(1);
    for (const fault of ["mounted", "label"]) expect(simulate(dir, capture, fault).status).toBe(1);
    const events = join(dir, "events");
    expect(existsSync(events)).toBe(false);
    const result = simulate(dir, capture);
    expect(result.status, result.stderr.toString()).toBe(0);
    expect(text(events)).toContain("rw,nosuid,nodev,noexec /dev/sdb2 ");
    await checkManifest(join(dir, name), diskFiles);
    const copy = { task: "copy", name, file: "disk.img.zst" };
    const data = simulate(dir, copy);
    expect(data.status, data.stderr.toString()).toBe(0);
    expect(spawnSync("zstd", ["-dc"], { input: data.stdout }).stdout.toString()).toBe("fixture");
    writeFileSync(join(dir, name, "checkpoint"), "partial");
    expect(simulate(dir, copy).status).toBe(1);
    expect(text(events).match(/^umount /gm)).toHaveLength(3);
  }));
test("SSH commands share one private socket and close it on error", () =>
  temporary(async (dir) => {
    const log = join(dir, "log");
    writeFileSync(
      join(dir, "ssh"),
      '#!/bin/sh\necho "$@" >> "$LOG"\ncase "$*" in *fail) exit 1;; *binary) cat; printf "\\000\\377\\n";; esac\n',
      { mode: 0o700 },
    );
    const { PATH, LOG } = process.env;
    process.env.PATH = dir + ":" + PATH;
    process.env.LOG = log;
    try {
      await withExec(async (exec) => {
        await using session = sshSession(exec, "mars");
        await session.execute(true, ["ok"]);
        const output = join(dir, "image");
        await session.execute(false, ["binary"], { input: "fixture", output });
        expect(readFileSync(output)).toEqual(
          Buffer.concat([Buffer.from("fixture"), Buffer.from([0, 255, 10])]),
        );

        await expect(session.execute(false, ["fail"], {})).rejects.toThrow();
      });
    } finally {
      process.env.PATH = PATH;
      if (LOG === undefined) delete process.env.LOG;
      else process.env.LOG = LOG;
    }
    const lines = text(log).trim().split("\n");
    const socket = lines[0].split(" ")[1];
    expect(lines).toEqual([
      "-S " + socket + " -o ControlMaster=auto -o ControlPersist=60 -tt mars ok",
      "-S " + socket + " -o ControlMaster=auto -o ControlPersist=60 -T mars binary",
      "-S " + socket + " -o ControlMaster=auto -o ControlPersist=60 -T mars fail",
      "-S " + socket + " -O exit mars",
    ]);
    expect(existsSync(dirname(socket))).toBe(false);
  }));
