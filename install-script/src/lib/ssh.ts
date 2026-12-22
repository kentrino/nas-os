import type { Exec } from "hacksh";

import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { transfer } from "./io";

// Short private path for macOS Unix sockets. The idle timeout also covers abrupt exits.
export function sshSession(exec: Exec, host: string, options: string[] = []) {
  const dir = mkdtempSync("/tmp/mars-ssh-");
  const socket = join(dir, "control");
  const ssh = ["-S", socket, ...options];
  async function execute(
    tty: boolean,
    command: string[],
    io: { input?: string; output?: string } = {},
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
    if (io.output !== undefined) return transfer(["ssh", ...args], io.output, { input: io.input });
    await exec("ssh", args, {
      input: io.input,
      stdin: tty ? "inherit" : "pipe",
      stdout: "inherit",
      stderr: "inherit",
      display: false,
      redact: command.slice(-1),
    });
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
