#!/usr/bin/env bun
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dir, "..");
const NIXOS_DIR = resolve(REPO_ROOT, "nixos");
const MIGRATE_DIR = resolve(REPO_ROOT, "migrate");
const OS_DEVICE_REL = "hosts/mars/os-device.local";

const MARS_HOST = "mars.tailc3d865.ts.net";
const STAGE_RE = /^\/root\/mars-config\.[A-Za-z0-9]{8}$/;

function sshArgs(user: string, remoteCmd?: string): string[] {
  const args = [
    "-i",
    `${homedir()}/.ssh/${user === "root" ? "mars_root" : "mars"}`,
    "-o",
    "IdentitiesOnly=yes",
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=5",
    "-o",
    "HostKeyAlias=mars-nixos",
    "-o",
    "StrictHostKeyChecking=yes",
    `${user}@${MARS_HOST}`,
  ];
  if (remoteCmd !== undefined) args.push(remoteCmd);
  return args;
}

function fail(msg: string): never {
  console.error(`error: ${msg}`);
  process.exit(1);
}

function section(title: string): void {
  console.log(`\n==> ${title}`);
}

async function run(
  cmd: string[],
  opts: { cwd?: string; env?: Record<string, string | undefined>; allowExitCodes?: number[] } = {},
): Promise<number> {
  const proc = Bun.spawn(cmd, {
    cwd: opts.cwd ?? REPO_ROOT,
    env: opts.env ? { ...process.env, ...opts.env } : process.env,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await proc.exited;
  const allowed = opts.allowExitCodes ?? [0];
  if (!allowed.includes(code)) {
    fail(`command failed (exit ${code}): ${cmd.join(" ")}`);
  }
  return code;
}

async function capture(cmd: string[], opts: { cwd?: string } = {}): Promise<string> {
  const proc = Bun.spawn(cmd, {
    cwd: opts.cwd ?? REPO_ROOT,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  });
  const out = await new Response(proc.stdout).text();
  const code = await proc.exited;
  if (code !== 0) {
    fail(`command failed (exit ${code}): ${cmd.join(" ")}`);
  }
  return out;
}

async function marsAdmin(remoteCmd: string, opts: { allowExitCodes?: number[] } = {}): Promise<number> {
  return run(["ssh", ...sshArgs("root", remoteCmd)], opts);
}

async function marsAdminCapture(remoteCmd: string): Promise<string> {
  return capture(["ssh", ...sshArgs("root", remoteCmd)]);
}

async function cmdCheck(): Promise<void> {
  section("migrate check (MARS_TEST_NIX=1)");
  await run(["pnpm", "check"], { cwd: MIGRATE_DIR, env: { MARS_TEST_NIX: "1" } });

  section("nixos flake check");
  await run(
    ["nix", "flake", "check", "--no-build", "--all-systems", "--no-update-lock-file", `path:${NIXOS_DIR}`],
    { cwd: NIXOS_DIR },
  );

  section("git status (nixos/)");
  await run(["git", "status", "--short", "--untracked-files=all", "--", "nixos"]);

  section("transfer file list");
  await run(["git", "-C", "nixos", "ls-files", "--", "flake.nix", "flake.lock", "hosts", "modules"]);
}

async function cmdSsh(args: string[]): Promise<void> {
  let user = "root";
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--") {
      rest.push(...args.slice(i + 1));
      break;
    }
    if (a === "--user" || a === "-u") {
      const next = args[++i];
      if (!next) fail("--user requires a value (root or kentrino)");
      user = next;
    } else if (a.startsWith("--user=")) {
      user = a.slice("--user=".length);
    } else {
      rest.push(...args.slice(i));
      break;
    }
  }
  if (user !== "root" && user !== "kentrino") {
    fail(`unexpected SSH user "${user}" (expected "root" or "kentrino")`);
  }
  const remoteCmd = rest.length > 0 ? rest.join(" ") : undefined;
  await run(["ssh", ...sshArgs(user, remoteCmd)]);
}

async function cmdStatus(): Promise<void> {
  await marsAdmin(
    [
      "hostname",
      "readlink -f /run/current-system",
      "systemctl --failed",
      "cat /proc/mdstat",
      "smbstatus --locks",
    ].join("; "),
  );
}

async function cmdStage(): Promise<void> {
  const osDevicePath = resolve(NIXOS_DIR, OS_DEVICE_REL);
  try {
    const st = statSync(osDevicePath);
    if (!st.isFile() || st.size === 0) {
      fail(`${osDevicePath} is missing or empty`);
    }
  } catch {
    fail(`${osDevicePath} does not exist (restore from trusted copy)`);
  }

  section("creating remote stage directory");
  const stage = (await marsAdminCapture("mktemp -d /root/mars-config.XXXXXXXX")).trim();
  if (!STAGE_RE.test(stage)) {
    fail(`unexpected stage path from remote: ${JSON.stringify(stage)}`);
  }
  console.log(`stage: ${stage}`);

  section("transferring nixos/ working tree + os-device.local");
  const trackedZ = await capture(
    ["git", "ls-files", "-z", "--", "flake.nix", "flake.lock", "hosts", "modules"],
    { cwd: NIXOS_DIR },
  );
  const fileListBytes = new TextEncoder().encode(`${trackedZ}${OS_DEVICE_REL}\0`);

  const tarProc = Bun.spawn(["tar", "--no-xattrs", "-cf", "-", "--null", "-T", "-"], {
    cwd: NIXOS_DIR,
    env: { ...process.env, COPYFILE_DISABLE: "1" },
    stdin: fileListBytes,
    stdout: "pipe",
    stderr: "inherit",
  });

  const sshProc = Bun.spawn(["ssh", ...sshArgs("root", `tar -xf - -C '${stage}'`)], {
    cwd: REPO_ROOT,
    stdin: tarProc.stdout,
    stdout: "inherit",
    stderr: "inherit",
  });

  const [tarCode, sshCode] = await Promise.all([tarProc.exited, sshProc.exited]);
  if (tarCode !== 0) fail(`local tar failed (exit ${tarCode})`);
  if (sshCode !== 0) fail(`remote untar failed (exit ${sshCode})`);

  const nixosStatus = (await capture(["git", "status", "--porcelain", "--", "nixos"])).trim();
  if (nixosStatus === "") {
    const rev = (await capture(["git", "rev-parse", "HEAD"])).trim();
    if (/^[0-9a-f]{40}$/.test(rev)) {
      await marsAdmin(`printf '%s\\n' '${rev}' > '${stage}.rev'`);
    }
  } else {
    console.log("note: nixos/ has uncommitted changes; apply will not update last-applied-sha");
  }

  section("diff against /etc/nixos");
  const diffCode = await marsAdmin(`cd '${stage}' && diff -qr /etc/nixos .`, {
    allowExitCodes: [0, 1],
  });
  if (diffCode === 0) {
    console.log("(no differences from /etc/nixos)");
  }

  section("nixos-rebuild dry-activate");
  await marsAdmin(`cd '${stage}' && nixos-rebuild dry-activate --flake "path:${stage}#mars"`);

  section("stage ready");
  console.log(`Stage path: ${stage}`);
  console.log(`Apply with: mise run apply ${stage} --mode switch|boot`);
}

async function cmdApply(args: string[]): Promise<void> {
  let stage = "";
  let mode = "";
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--mode" || a === "-m") {
      mode = args[++i] ?? "";
    } else if (a.startsWith("--mode=")) {
      mode = a.slice("--mode=".length);
    } else if (!stage && !a.startsWith("-")) {
      stage = a;
    } else {
      fail(`unknown argument: ${a}`);
    }
  }

  if (!STAGE_RE.test(stage)) {
    fail(`invalid stage path ${JSON.stringify(stage)} (expected /root/mars-config.XXXXXXXX)`);
  }
  if (mode !== "switch" && mode !== "boot") {
    fail(`--mode must be "switch" or "boot" (got ${JSON.stringify(mode)})`);
  }

  section("active SMB locks");
  await marsAdmin("smbstatus --locks");

  section("installing staged tree to /etc/nixos");
  await marsAdmin(
    [
      "set -e",
      `test -f '${stage}/flake.nix'`,
      "old=$(mktemp -d /etc/mars-prev.XXXXXXXX)",
      'echo "previous config saved to: $old/nixos"',
      'mv /etc/nixos "$old/nixos"',
      `mv '${stage}' /etc/nixos || { mv "$old/nixos" /etc/nixos; exit 1; }`,
    ].join("; "),
  );

  if (mode === "switch") {
    section("nixos-rebuild switch");
    await marsAdmin('cd /etc/nixos && nixos-rebuild switch --flake "path:$PWD#mars"');
  } else {
    section("nixos-rebuild boot");
    await marsAdmin('cd /etc/nixos && nixos-rebuild boot --flake "path:$PWD#mars"');

    section("generated storage unit modes (verify volume1, volume2 order)");
    await marsAdmin(
      'cd /nix/var/nix/profiles/system/etc/systemd/system && grep -E "^(Options|What|ExecStart)=" volume{1,2}.mount mars-storage.service',
    );
    console.log('\nVerify the output above before rebooting with: mise run ssh -- systemctl reboot');
  }

  await marsAdmin(
    [
      "set -e",
      `if [ -f '${stage}.rev' ]; then`,
      "  install -d -m 0700 /var/lib/mars-auto-update",
      `  install -m 0600 '${stage}.rev' /var/lib/mars-auto-update/last-applied-sha`,
      "  rm -f /var/lib/mars-auto-update/last-manual-sha /var/lib/mars-auto-update/last-failed-sha /var/lib/mars-auto-update/last-failed-at",
      `  rm -f '${stage}.rev'`,
      '  echo "recorded last-applied-sha: $(cat /var/lib/mars-auto-update/last-applied-sha)"',
      "fi",
    ].join("\n"),
  );
}

async function cmdVerify(): Promise<void> {
  section("systemd, RAID, block devices, mounts");
  await marsAdmin(
    [
      "systemctl --failed",
      "systemctl is-active mars-storage volume1.mount volume2.mount samba-smbd",
      "cat /proc/mdstat",
      "lsblk -o NAME,RO,SIZE,UUID,MOUNTPOINTS",
      "findmnt -M /volume1",
      "findmnt -M /volume2",
    ].join("; "),
  );

  section("recent logs & Samba config");
  await marsAdmin("journalctl -b -u mars-storage -u samba-smbd -n 30; testparm -s 2>/dev/null");

  section("SMB smoke test (volume1, volume2)");
  await marsAdmin(
    'export PASSWD_FILE=/run/secrets/smb-kentrino; for v in volume1 volume2; do smbclient //127.0.0.1/$v -U kentrino -c ls >/dev/null || exit 1; done; echo "SMB OK: volume1, volume2"',
  );
}

const [subcmd, ...rest] = process.argv.slice(2);

switch (subcmd) {
  case "check":
    await cmdCheck();
    break;
  case "ssh":
    await cmdSsh(rest);
    break;
  case "status":
    await cmdStatus();
    break;
  case "stage":
    await cmdStage();
    break;
  case "apply":
    await cmdApply(rest);
    break;
  case "verify":
    await cmdVerify();
    break;
  default:
    console.error("Usage: mars.ts <check|ssh|status|stage|apply|verify> [args...]");
    process.exit(2);
}
