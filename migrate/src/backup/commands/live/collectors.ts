import { join } from "node:path";
import { diskSize, text } from "@/lib/io";
import { command } from "@/lib/remote";
import { serialHash } from "@/lib/remote/preflight";
import { raid } from "@/lib/remote/collect";

export const collectors = ["system", "storage", "shares", "docker", "postgres"] as const;

// Each group runs with pipefail. Its files and command output stay on the NAS.
export function collectorCommands(
  name: (typeof collectors)[number],
  skipPostgres: boolean,
): string[] {
  switch (name) {
    case "system":
      return [
        "hostnamectl > hostname.txt",
        "uname -a > kernel.txt",
        "cp /etc/os-release os-release",
        "dpkg-query -W > packages.tsv",
        "systemctl list-unit-files --no-pager > units.txt",
        "systemctl list-timers --all --no-pager > timers.txt",
        "ip -details addr > addresses.txt",
        "ip route show table all > routes.txt",
        "ss -lntu > ports.txt",
        "tar --acls --xattrs --numeric-owner -cpf config.tar -C / etc ugreen/data var/lib/ugb var/spool/cron",
      ];
    case "storage":
      return [
        command`[[ $(blockdev --getsize64 "$OS_DEVICE") == ${diskSize} ]]`,
        'serial=$(lsblk -bdno SERIAL "$OS_DEVICE" | sha256sum | cut -d" " -f1)',
        command`[[ $serial == ${serialHash} ]]`,
        'sfdisk --dump "$OS_DEVICE" > partitions.txt',
        "(" + raid + "\n) > raid.txt",
        "lsblk -O -J > disks.json",
        "findmnt --json > mounts.json",
        "df -hT > usage.txt",
        "cat /proc/mdstat > mdstat.txt",
        "mdadm --detail --scan > arrays.txt",
        'for dev in /dev/md[0-9]*; do mdadm --detail "$dev" > "${dev##*/}.txt"; done',
        "pvs -a -o +devices > pvs.txt",
        "vgs > vgs.txt",
        "lvs -a -o +devices > lvs.txt",
        'vgcfgbackup -f "$PWD/vg-%s.conf"',
      ];
    case "shares":
      return [
        "getent passwd > users.txt",
        "getent group > groups.txt",
        "find /volume1 /volume2 -mindepth 1 -maxdepth 1 -type d -exec getfacl -p {} + > share-acls.txt",
        "tar --acls --xattrs --numeric-owner -cpf samba.tar -C / var/lib/samba",
      ];
    case "docker":
      return [
        "docker ps -a --no-trunc > containers.txt",
        "docker image ls --digests > images.txt",
        "docker compose ls -a --format json > compose.json",
        "docker ps -aq | xargs -r docker inspect > containers.json",
        "docker network ls -q | xargs -r docker network inspect > networks.json",
        "docker volume ls -q | xargs -r docker volume inspect > volumes.json",
      ];
    case "postgres":
      return [
        text(
          join(
            import.meta.dirname,
            "scripts",
            skipPostgres ? "check-postgres.sh" : "dump-postgres.sh",
          ),
        ),
      ];
  }
}
