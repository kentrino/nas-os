import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { run } from "./io";

// Short private path for macOS Unix sockets. The idle timeout also covers abrupt exits.
export function sshSession(host: string, options: string[] = []) {
  const dir = mkdtempSync("/tmp/mars-ssh-");
  const socket = join(dir, "control");
  const ssh = ["ssh", "-S", socket, ...options];
  function execute(tty: boolean, command: string[], io: Parameters<typeof run>[1]) {
    return run(
      [
        ...ssh,
        "-o",
        "ControlMaster=auto",
        "-o",
        "ControlPersist=60",
        tty ? "-tt" : "-T",
        host,
        ...command,
      ],
      io,
    );
  }
  return {
    execute,
    [Symbol.dispose]() {
      try {
        spawnSync("ssh", [...ssh.slice(1), "-O", "exit", host], { stdio: "ignore", timeout: 5000 });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
