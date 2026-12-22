import { getContext, withContext } from "hacksh";
import { test, expect } from "vite-plus/test";

import { createHash } from "node:crypto";
import { unlinkSync, mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { copyFiles } from "@/usb/commands/copy/copy";
import { remote } from "@/lib/remote";
import { sshSession } from "@/lib/ssh";
import { checkManifest, text } from "@/lib/io";
import { diskFiles } from "@/backup/commands/disk/disk";
import { temporary } from "./fixtures";

import { checkTarget, serialHash } from "@/lib/remote/preflight";
import { withBackup } from "@/lib/remote/usb";
import { captureUsb } from "@/usb/commands/capture/capture";
import { diskCommand } from "@/lib/remote/collect";

const device = "/dev/disk/by-id/nvme-eui.0123456789abcdef";
const name = "nvme-20261221T123456Z";
test(
  "remote commands guard disk reads and capture directly to USB across a retry",
  () =>
    temporary(async (dir) => {
      const data = join(dir, "data");
      mkdirSync(data);
      writeFileSync(join(dir, "device"), "fixture");
      const hash = createHash("sha256").update("serial\n").digest("hex");
      const endpoint = join(dir, "ssh");
      writeFileSync(
        endpoint,
        String.raw`#!/usr/bin/env bash
set -eu
[[ " $* " != *" -O exit "* ]] || exit 0
cd "$ROOT"
line=${"${!#}"}
[[ $line == bash* ]] || exit 2
line=${"${line//"}${serialHash}/${hash}}
line=$(printf '%s' "$line" | sed "s|/tmp/mars-ABCDEFGHIJ|$ROOT/data|g;s|/sys/firmware/efi/efivars|$ROOT|g;s|/sys/block/md|$ROOT/md|g;s|< \"\$dev\"|< $ROOT/device|g")
export BASH_ENV="$MOCK"
exec bash -c "$line"
`,
        { mode: 0o700 },
      );
      const env = { ...process.env };
      Object.assign(process.env, {
        ROOT: dir,
        MOCK: join(import.meta.dirname, "mock-rescue.bash"),
        PATH: dir + ":" + env.PATH,
        FAULT: "",
      });
      try {
        const { exec } = getContext();
        await using $ = remote("127.0.0.1");
        const literal = "it's $(exit 1) ; *";
        expect(await $`printf %s ${literal}`).toBe(literal);
        await checkTarget($, device, 7);
        for (const fault of ["mount", "swap", "holder", "hdd", "serial"]) {
          process.env.FAULT = fault;
          await expect(checkTarget($, device, 7)).rejects.toThrow();
        }
        process.env.FAULT = "";
        writeFileSync(join(dir, "md0"), "");
        await expect(checkTarget($, device, 7)).rejects.toThrow();
        unlinkSync(join(dir, "md0"));
        const capture = (resume = false) =>
          withBackup($, device, 7, "rw", (usb) => captureUsb(usb, device, 7, name, resume, 4));
        for (const fault of ["mounted", "label"]) {
          process.env.FAULT = fault;
          await expect(capture()).rejects.toThrow();
        }
        const events = join(dir, "events");
        expect(existsSync(events)).toBe(false);
        process.env.FAULT = "drop";
        await expect(capture()).rejects.toThrow();
        expect(text(join(data, name, "checkpoint"))).toContain(device + " 4 ");
        process.env.FAULT = "";
        await capture(true);
        await checkManifest(join(data, name), diskFiles);
        expect(text(events)).toContain("rw,nosuid,nodev,noexec /dev/sdb2 ");
        expect(text(events).match(/^umount/gm)).toHaveLength(2);
        const output = join(dir, "frame");
        await $.download(diskCommand(device, 7, "dump-os", [0, 7]), output);
        expect((await exec("zstd", ["-dc", output])).stdout).toBe("fixture");
        const dest = join(dir, "copied");
        mkdirSync(dest);
        const copy = () => withBackup($, device, 7, "ro", (usb) => copyFiles(usb, name, dest));
        await copy();
        await checkManifest(dest, diskFiles);
        writeFileSync(join(data, name, "checkpoint"), "partial");
        await expect(copy()).rejects.toThrow();
      } finally {
        for (const key of ["PATH", "ROOT", "MOCK", "FAULT"]) {
          if (env[key] === undefined) delete process.env[key];
          else process.env[key] = env[key];
        }
      }
    }),
  30000,
);
test("SSH commands share one private socket and close it on error", () =>
  temporary(async (dir) => {
    const log = join(dir, "log");
    writeFileSync(
      join(dir, "ssh"),
      '#!/bin/sh\necho "$@" >> "$LOG"\ncase "$*" in *fail) echo "remote read failed" >&2; exit 1;; *query) echo "result"; echo "diagnostic" >&2;; *binary) cat; printf "\\000\\377\\n";; esac\n',
      { mode: 0o700 },
    );
    const { PATH, LOG } = process.env;
    process.env.PATH = dir + ":" + PATH;
    process.env.LOG = log;
    try {
      const original = getContext().exec;
      const calls: string[] = [];
      const exec: typeof original = (file, args = [], options) => {
        calls.push([file, ...args].join(" "));
        if (args.includes("-tt"))
          expect(options).toMatchObject({ stdin: "inherit", stdout: "inherit", stderr: "inherit" });
        if (args.includes("-T")) expect(options).toMatchObject({ stdout: "pipe", stderr: "pipe" });
        return original(file, args, options);
      };
      await withContext({ exec }, async () => {
        await using session = sshSession("mars");
        await session.execute(true, ["ok"]);
        const output = join(dir, "image");
        await session.execute(false, ["binary"], { input: "fixture", output });
        expect(readFileSync(output)).toEqual(
          Buffer.concat([Buffer.from("fixture"), Buffer.from([0, 255, 10])]),
        );

        expect(await session.execute(false, ["query"])).toBe("result");
        await expect(session.execute(false, ["fail"])).rejects.toThrow("remote read failed");
      });
      expect(calls).toHaveLength(4);
      expect(calls.at(-1)).toContain("-O exit mars");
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
      "-S " + socket + " -o ControlMaster=auto -o ControlPersist=60 -T mars query",
      "-S " + socket + " -o ControlMaster=auto -o ControlPersist=60 -T mars fail",
      "-S " + socket + " -O exit mars",
    ]);
    expect(existsSync(dirname(socket))).toBe(false);
  }));
