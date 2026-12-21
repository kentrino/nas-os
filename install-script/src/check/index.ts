import { existsSync } from "node:fs";
import { join } from "node:path";
import { ensure, flake, host, keys, osDevice, rescue, run, sshKey, text } from "../lib/io";

const system = "nixosConfigurations.mars.config";
export const pubKey = (s: string) => s.trim().split(/\s+/).slice(0, 2).join(" ");

function sops() {
  if (process.env.SOPS_BIN) return process.env.SOPS_BIN;
  if (!Bun.which("sops") && process.platform === "darwin" && process.arch === "arm64" && Bun.which("mise")) {
    return join(run(["mise", "where", "github:getsops/sops@3.12.2"]).trim(), "sops-v3.12.2.darwin.arm64");
  }
  return "sops";
}

export function checkConfig() {
  osDevice();
  const evaluate = (attr: string, format = "--raw") =>
    run(["nix", "eval", "--no-update-lock-file", format, `path:${flake}#${attr}`]).trim();
  ensure(evaluate(system + ".mars.storage.enable", "--json") === "false", "Phase 4 requires storage disabled");
  for (const attr of [system + ".system.build.toplevel", system + ".system.build.diskoScript", "installer"]) {
    console.log(evaluate(attr + ".drvPath"));
  }
  const key = join(keys, "sops.key");
  ensure(existsSync(key), "Missing production age key");
  const env = { ...process.env };
  delete env.SOPS_AGE_KEY;
  delete env.SOPS_AGE_KEY_CMD;
  env.SOPS_AGE_KEY_FILE = key;
  const decrypted = run([sops(), "decrypt", "--output-type", "binary", join(host, "admin.sops.json")], { env });
  const admin = text(sshKey + ".pub");
  ensure(decrypted === admin && pubKey(run(["ssh-keygen", "-y", "-f", sshKey])) === pubKey(admin),
    "SSH administrator key mismatch");
  console.log("Configuration and administrator key verified.");
}

export function checkRescue(ip: string) {
  rescue(ip, join(import.meta.dir, "check-target.sh"));
}
