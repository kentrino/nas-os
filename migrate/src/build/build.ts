import { getContext } from "hacksh";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { ensure, keys, manifest, root } from "@/lib/io";

export async function build() {
  const { exec } = getContext();
  const dir = join(root, "migrate/rescue-usb");
  const work = mkdtempSync(join(dir, ".build-"));
  const key = join(work, "rescue.key");
  const src = join(work, "src");
  try {
    mkdirSync(src);
    for (const name of ["flake.nix", "flake.lock", "rescue.nix"]) {
      copyFileSync(join(dir, name), join(src, name));
    }
    if (process.env.RESCUE_AGE_KEY) {
      writeFileSync(key, process.env.RESCUE_AGE_KEY.trim() + "\n", { mode: 0o600 });
      delete process.env.RESCUE_AGE_KEY;
    } else {
      copyFileSync(join(keys, "rescue.key"), key);
    }
    // hacksh may have captured the environment before the key was removed.
    const env = { RESCUE_AGE_KEY: undefined };
    const pub = join(src, "rescue.pub");
    await exec(
      "sops",
      ["decrypt", "--output", pub, "--output-type", "binary", join(dir, "rescue.sops.json")],
      {
        env: { ...env, SOPS_AGE_KEY_FILE: key },
      },
    );
    await exec("ssh-keygen", ["-lf", pub], { env });
    const recipient = (await exec("age-keygen", ["-y", key], { env })).stdout.trim();
    const result = join(work, "result");
    await exec(
      "nix",
      [
        "build",
        "--out-link",
        result,
        "--no-update-lock-file",
        `path:${src}#nixosConfigurations.rescue.config.system.build.isoImage`,
      ],
      { stdout: "print", stderr: "print", env },
    );
    const folder = join(result, "iso");
    const images = readdirSync(folder).filter((file) => file.endsWith(".iso"));
    ensure(images.length === 1, "Expected one rescue ISO");
    const name = "mars-rescue.iso.age";
    await exec("age", ["-r", recipient, "-o", join(work, name), join(folder, images[0])], { env });
    writeFileSync(join(work, "SHA256SUMS"), await manifest(work, [name]));
    for (const file of [name, "SHA256SUMS"]) renameSync(join(work, file), join(dir, file));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
