import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createReadStream, closeSync, constants, mkdirSync, openSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const root = resolve(import.meta.dirname, "../../..");
export const flake = join(root, "nixos");
export const host = join(flake, "hosts/mars");
export const keys = join(root, "secrets");
export const sshKey = join(homedir(), ".ssh/mars");
export const diskSize = 128035676160;
export const text = (file: string) => readFileSync(file, "utf8");

export function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function osDevice() {
  const id = text(join(host, "os-device.local")).trim();
  ensure(/^\/dev\/disk\/by-id\/nvme-eui\.[a-f0-9]{16}$/.test(id), "Invalid os-device.local");
  ensure(
    createHash("sha256").update(id).digest("hex") ===
      "0a7a1ea84988f5951472a8d910852fa4a042036b3c13904291045a58f24b3499",
    "Unexpected NVMe identity",
  );
  return id;
}

export function destination(prefix: string, suffix = "") {
  const base = resolve(process.env.BACKUP_ROOT || join(root, "backup"));
  mkdirSync(base, { recursive: true, mode: 0o700 });
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  const dir = join(base, prefix + stamp + suffix);
  mkdirSync(dir, { mode: 0o700 });
  console.log("Mac:", dir);
  return dir;
}

// Use inherited terminal descriptors for prompts and direct file descriptors
// for binary transfers. Only bounded command output is captured in memory.
type Options = {
  input?: string;
  output?: string;
  append?: boolean;
  interactive?: boolean;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
};
export function run(cmd: string[], opts: Options = {}) {
  const fd =
    opts.output === undefined
      ? undefined
      : openSync(
          opts.output,
          constants.O_WRONLY |
            (opts.append ? constants.O_APPEND : constants.O_TRUNC) |
            constants.O_CREAT |
            constants.O_NOFOLLOW,
          0o600,
        );
  try {
    const result = spawnSync(cmd[0], cmd.slice(1), {
      input: opts.input,
      cwd: opts.cwd,
      env: opts.env,
      maxBuffer: 64 * 1024 * 1024,
      stdio: [
        opts.input !== undefined ? "pipe" : "inherit",
        fd ?? (opts.interactive ? "inherit" : "pipe"),
        "inherit",
      ],
    });
    if (result.error) throw result.error;
    ensure(result.status === 0, `${cmd[0]} failed (${result.signal ?? result.status})`);
    return result.stdout?.toString() ?? "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function rescue(ip: string, script: string, output?: string, args: number[] = []) {
  return rescueScript(ip, text(script), output, args);
}

export function rescueScript(ip: string, body: string, output?: string, args: number[] = []) {
  const preflight = text(join(import.meta.dirname, "../backup/commands/disk/scripts/preflight.sh"));
  return run(
    [
      "ssh",
      "-T",
      "-i",
      sshKey,
      "-o",
      "IdentitiesOnly=yes",
      "-o",
      "HostKeyAlias=mars-rescue",
      "-o",
      "StrictHostKeyChecking=yes",
      "-o",
      "ServerAliveInterval=15",
      "-o",
      "ServerAliveCountMax=3",
      "root@" + ip,
      "bash",
      "-seu",
      "--",
      String(diskSize),
      osDevice(),
      ...args.map(String),
    ],
    { input: preflight + "\n" + body, output, interactive: !output },
  );
}

export async function manifest(dir: string, files: string[]) {
  let lines = "";
  for (const file of files) {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(join(dir, file))) hash.update(chunk);
    lines += hash.digest("hex") + "  " + file + "\n";
  }
  return lines;
}

export async function checkManifest(dir: string, files: string[]) {
  ensure(
    text(join(dir, "SHA256SUMS")) === (await manifest(dir, files)),
    "SHA256SUMS mismatch: " + dir,
  );
}

export function hasCommand(name: string) {
  return spawnSync("which", [name], { stdio: "ignore" }).status === 0;
}
