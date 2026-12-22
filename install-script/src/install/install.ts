import { verifyUsb } from "@/backup/commands/verify/usb";
import { getContext } from "hacksh";
import {
  closeSync,
  copyFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensure, flake, keys, sshKey, text } from "@/lib/io";
import { verifyBackup } from "@/backup/commands/verify/verify";

import { checkConfig, pubKey } from "@/check/commands/config/config";
import { checkRescue } from "@/check/commands/rescue/rescue";

const recovery = join(keys, "mars-recovery");

async function recoveryKey() {
  const { exec } = getContext();
  ensure(
    existsSync(recovery) && existsSync(recovery + ".pub"),
    "Create a separate passphrase-protected key: ssh-keygen -t ed25519 -f " + recovery,
  );
  const pub = pubKey(
    (
      await exec("ssh-keygen", ["-y", "-f", recovery], {
        stdin: "inherit",
        stderr: "inherit",
      })
    ).stdout,
  );
  ensure(
    pub.startsWith("ssh-ed25519 ") &&
      pub === pubKey(text(recovery + ".pub")) &&
      pub !== pubKey(text(sshKey + ".pub")),
    "An independent matching recovery key is required",
  );
  return pub;
}

function confirmErase(ip: string) {
  const tty = openSync("/dev/tty", "r+");
  try {
    writeSync(tty, `Erase the UGOS NVMe on ${ip}? Type ERASE MARS NVME to proceed: `);
    const buffer = Buffer.alloc(128);
    const length = readSync(tty, buffer, 0, buffer.length, null);
    ensure(buffer.toString("utf8", 0, length) === "ERASE MARS NVME\n", "Installation cancelled");
  } finally {
    closeSync(tty);
  }
}

async function deploy(ip: string, installer: string, pub: string) {
  const { exec } = getContext();
  const dir = mkdtempSync(join(tmpdir(), "mars-install-"));
  try {
    const lib = join(dir, "var/lib");
    mkdirSync(join(lib, "mars-recovery"), { recursive: true });
    mkdirSync(join(lib, "sops-nix"));
    writeFileSync(join(lib, "mars-recovery/authorized_keys"), pub + "\n", { mode: 0o600 });
    const target = join(lib, "sops-nix/key.txt");
    copyFileSync(join(keys, "sops.key"), target);
    chmodSync(target, 0o600);
    // Revalidate immediately before invoking disko. Never kexec or auto-reboot.
    await checkRescue(ip);
    await exec(
      join(installer, "bin/nixos-anywhere"),
      [
        "--flake",
        `path:${flake}#mars`,
        "--build-on",
        "remote",
        "--phases",
        "disko,install",
        "--target-host",
        "root@" + ip,
        "-i",
        sshKey,
        "--extra-files",
        dir,
      ],
      {
        interactive: true,
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
        env: { COPYFILE_DISABLE: "1" },
      },
    );
    console.log("Installation finished. Verify the target before manually rebooting.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const steps = {
  checkConfig,
  verifyBackup: async (ip: string, live: string, image: string | { usb: string }) => {
    if (typeof image !== "string") return verifyUsb(ip, live, image.usb);
    await verifyBackup(live, image);
  },
  recoveryKey,
  checkRescue,
  confirmErase,
  deploy,
  build: async () =>
    (
      await getContext().exec("nix", [
        "build",
        "--no-link",
        "--print-out-paths",
        "--no-update-lock-file",
        `path:${flake}#installer`,
      ])
    ).stdout.trim(),
};

export async function install(
  ip: string,
  live: string,
  image: string | { usb: string },
  erase: boolean,
  actions = steps,
) {
  await actions.checkConfig();
  await actions.verifyBackup(ip, live, image);
  const pub = await actions.recoveryKey();
  const installer = await actions.build();
  await actions.checkRescue(ip);
  if (!erase) {
    console.log("Checks passed. Dry run only.");
    return;
  }
  actions.confirmErase(ip);
  await actions.deploy(ip, installer, pub);
}
