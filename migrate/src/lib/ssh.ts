import { getContext } from "hacksh";

import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { transfer } from "./io";

// Short private path for macOS Unix sockets. The idle timeout also covers abrupt exits.
export function sshSession(host: string, options: string[] = []) {
  const { exec } = getContext();
  const dir = mkdtempSync("/tmp/mars-ssh-");
  const socket = join(dir, "control");
  const ssh = ["-S", socket, ...options];
  async function execute(
    tty: boolean,
    command: string[],
    io: { input?: string; output?: string; print?: boolean } = {},
  ) {
    const args = [
      ...ssh,
      "-o",
      "ControlMaster=auto",
      "-o",
      "ControlPersist=60",
      tty ? "-tt" : "-T",
      host,
      ...command,
    ];
    if (io.output !== undefined) {
      transfer(["ssh", ...args], io.output, { input: io.input });
      return "";
    }
    const result = await exec("ssh", args, {
      input: io.input,
      stdin: tty ? "inherit" : "pipe",
      stdout: io.print ? "print" : tty ? "inherit" : "pipe",
      stderr: tty ? (io.print ? "print" : "inherit") : "pipe",
      reject: false,
      display: false,
      redact: command.slice(-1),
    });
    if (result.status === "failed") {
      const reason = result.reason === "exit-code" ? "exit " + result.exitCode : result.reason;
      throw new Error("ssh failed (" + reason + ")" + (result.stderr ? "\n" + result.stderr : ""));
    }
    return result.stdout;
  }
  return {
    execute,
    async [Symbol.asyncDispose]() {
      try {
        await exec("ssh", [...ssh, "-O", "exit", host], {
          reject: false,
          display: false,
          timeout: 5000,
        });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
