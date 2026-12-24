import { getContext } from "hacksh";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ensure, flake, host, keys, osDevice, rootSshKey, text } from "@/lib/io";

const system = "nixosConfigurations.mars.config";
export const pubKey = (s: string) => s.trim().split(/\s+/).slice(0, 2).join(" ");

async function sops() {
  const { exec } = getContext();
  if (process.env.SOPS_BIN) return process.env.SOPS_BIN;
  if (
    (await exec("which", ["sops"], { reject: false })).status === "failed" &&
    process.platform === "darwin" &&
    process.arch === "arm64" &&
    (await exec("which", ["mise"], { reject: false })).status === "succeeded"
  ) {
    return join(
      (await exec("mise", ["where", "github:getsops/sops@3.12.2"])).stdout.trim(),
      "sops-v3.12.2.darwin.arm64",
    );
  }
  return "sops";
}

export async function checkConfig() {
  const { exec } = getContext();
  osDevice();
  const evaluate = async (attr: string, format = "--raw") =>
    (
      await exec("nix", ["eval", "--no-update-lock-file", format, `path:${flake}#${attr}`])
    ).stdout.trim();
  ensure(
    (await evaluate(system + ".mars.storage.enable", "--json")) === "false",
    "Phase 4 requires storage disabled",
  );
  for (const attr of [
    system + ".system.build.toplevel",
    system + ".system.build.diskoScript",
    "installer",
  ]) {
    console.log(await evaluate(attr + ".drvPath"));
  }
  const key = join(keys, "sops.key");
  ensure(existsSync(key), "Missing production age key");
  const env = { SOPS_AGE_KEY: undefined, SOPS_AGE_KEY_CMD: undefined, SOPS_AGE_KEY_FILE: key };
  const { stdout: decrypted } = await exec(
    await sops(),
    ["decrypt", "--output-type", "binary", join(host, "admin.sops.json")],
    { env },
  );
  const admin = text(rootSshKey + ".pub");
  ensure(
    decrypted.trimEnd() === admin.replace(/\r?\n$/, "") &&
      pubKey(
        (
          await exec("ssh-keygen", ["-y", "-f", rootSshKey], {
            stdin: "inherit",
            stderr: "inherit",
          })
        ).stdout,
      ) === pubKey(admin),
    "SSH administrator key mismatch",
  );
  console.log("Configuration and administrator key verified.");
}
