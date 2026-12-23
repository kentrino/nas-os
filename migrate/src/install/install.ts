import { getContext, type Prompter } from "hacksh";
import { copyFileSync, chmodSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { flake, keys, sshKey } from "@/lib/io";

import { checkConfig } from "@/check/commands/config/config";
import { checkRescue } from "@/check/commands/rescue/rescue";

function describeChar(char: string | undefined) {
  if (char === undefined) return "入力末尾";
  const code = char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
  const label = char === " " ? "半角スペース" : /^[!-~]$/.test(char) ? char : "文字";
  return `${label} (U+${code})`;
}

export async function confirmErase(prompt: Pick<Prompter, "text">, ip: string, debug = false) {
  const phrase = "ERASE MARS NVME";
  const message = debug
    ? "入力テストのみ。消去は行いません。"
    : `${ip} の内蔵 NVMe から UGOS と全パーティションを消去します。`;
  const answer = await prompt.text({
    message: `${message}「${phrase}」を入力してください`,
  });
  if (answer === phrase) return;
  const chars = Array.from(answer);
  let index = 0;
  while (index < phrase.length && chars[index] === phrase[index]) index++;
  throw new Error(
    [
      "確認文が一致しないため中止しました。NVMe は変更していません。",
      `期待値: ${phrase}（${phrase.length}文字） / 入力: ${chars.length}文字`,
      `${index + 1}文字目: 期待値 ${describeChar(phrase[index])} / 入力 ${describeChar(chars[index])}`,
    ].join("\n"),
  );
}

async function deploy(ip: string, installer: string) {
  const { exec } = getContext();
  const dir = mkdtempSync(join(tmpdir(), "mars-install-"));
  try {
    const lib = join(dir, "var/lib");
    mkdirSync(join(lib, "sops-nix"), { recursive: true, mode: 0o700 });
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
  checkRescue,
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

export async function install(ip: string, prompt?: Pick<Prompter, "text">, actions = steps) {
  await actions.checkConfig();
  const installer = await actions.build();
  await actions.checkRescue(ip);
  if (!prompt) {
    console.log("Checks passed. Dry run only.");
    return;
  }
  await confirmErase(prompt, ip);
  await actions.deploy(ip, installer);
}
