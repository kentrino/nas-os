import { sshKey } from "./io";
import { sshSession } from "./ssh";

export function quote(value: string | number) {
  return "'" + String(value).replaceAll("'", "'\\''") + "'";
}

// Interpolations are always individual arguments. Only literals supply shell syntax.
export function command(parts: TemplateStringsArray, ...args: (string | number)[]) {
  return parts.reduce((line, part, i) => line + quote(args[i - 1]) + part);
}

export function remote(host: string) {
  const session =
    host === "mars"
      ? sshSession(host)
      : sshSession("root@" + host, [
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
        ]);
  const bash = (line: string) => "bash -euo pipefail -c " + quote("umask 077\n" + line);
  const run = (line: string) => session.execute(false, [bash(line)]);
  return Object.assign((...args: Parameters<typeof command>) => run(command(...args)), {
    run,
    print: (...args: Parameters<typeof command>) =>
      session.execute(false, [bash(command(...args))], { print: true }),
    download: async (line: string, output: string) => {
      await session.execute(false, [bash(line)], { output });
    },
    sudo: async (line: string, { print = false } = {}) => {
      // hacksh prints complete lines. End the sudo prompt with a newline before it waits.
      const sudo = print ? command`sudo -p ${"[sudo] password for %p:\n"}` : "sudo";
      await session.execute(true, [sudo + " /bin/" + bash(line)], { print });
    },
    [Symbol.asyncDispose]: session[Symbol.asyncDispose],
  });
}
export type Remote = ReturnType<typeof remote>;
