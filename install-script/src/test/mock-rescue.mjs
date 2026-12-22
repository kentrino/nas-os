// Loaded only in the worker test subprocess. Never forward device commands to the host.
import child from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { createHash } from "node:crypto";
const fault = process.env.FAULT;
const nvme = "/dev/nvme7n1";
const { readdirSync, statSync, rmdirSync } = fs;
fs.readdirSync = (path, ...args) => {
  if (path === "/sys/block") return fault === "md" ? ["md0"] : [];
  if (path === "/sys/class/block") return ["nvme7n1p1"];
  if (path.startsWith("/sys/")) return fault === "holder" ? ["dm-1"] : [];
  return readdirSync(path, ...args);
};
fs.statSync = (path, ...args) =>
  statSync(path === "/sys/firmware/efi/efivars" ? "." : path, ...args);
fs.mkdtempSync = () => process.cwd();
fs.rmdirSync = (path) => {
  if (path !== process.cwd()) rmdirSync(path);
};
const { spawnSync } = child;
child.spawnSync = (cmd, args, opts) => {
  const reply = (value) => ({ status: 0, stdout: Buffer.from(value + "\n") });
  switch (cmd) {
    case "hostname":
      return reply("mars-rescue");
    case "uname":
      return reply("x86_64");
    case "readlink":
      return reply(nvme);
    case "blockdev":
      return reply(args[1] === "/dev/sdb1" ? 8589934592 : 7);
    case "swapon":
      return reply(fault === "swap" ? nvme + "p1" : "");
    case "lsblk": {
      const values = {
        "-bdno": fault === "serial" ? "bad" : "serial",
        "-nrpo":
          args[1] === "NAME" ? "/dev/sdb\n/dev/sdb1\n/dev/sdb2" : fault === "mount" ? "/" : "",
        "-nro": fault === "mounted" ? "/other" : "",
        "-dnro": args[1] === "TRAN" ? "usb" : "gpt",
        "-srnpo": "/dev/sdb1 part\n/dev/sdb disk",
        "-dnpo": nvme + " disk\n/dev/sdb disk" + (fault === "hdd" ? "\n/dev/sdc disk" : ""),
        "-o": "inventory",
      };
      if (args[0] in values) return reply(values[args[0]]);
      break;
    }
    case "findmnt":
      return reply(args.at(-1) === "/iso" ? "/dev/sdb1" : "/dev/sdb2");
    case "blkid": {
      const boot = args.at(-1) === "/dev/sdb1";
      if (args[1] === "LABEL")
        return reply(boot ? "MARSRESCUE" : fault === "label" ? "bad" : "MARSBACKUP");
      if (args[1] === "TYPE") return reply(boot ? "vfat" : "ext4");
      return reply("0fc63daf-8483-4772-8e79-3d69d8477de4");
    }
    case "mount":
    case "umount":
    case "sync":
      fs.appendFileSync("events", [cmd, ...args].join(" ") + "\n");
      return reply("");
    case "bash": {
      const script = args[3];
      if (script.startsWith("dd "))
        return spawnSync("zstd", ["-qc"], {
          ...opts,
          input: "fixture",
          stdio: ["pipe", ...opts.stdio.slice(1)],
        });
      const data = script.startsWith("sha256sum")
        ? createHash("sha256").update("fixture").digest("hex")
        : "{}";
      return spawnSync("printf", ["%s\n", data], opts);
    }
    case "cat":
      return spawnSync(cmd, args, opts);
  }
  throw new Error("Unexpected command " + cmd + " " + args);
};
syncBuiltinESMExports();
