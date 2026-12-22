import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { temporary } from "./fixtures";

test("UGOS dump selects the ugreen role and only saves complete SQL", () =>
  temporary(async (dir) => {
    const script = join(import.meta.dirname, "../backup/commands/live/scripts/dump-postgres.sh");
    writeFileSync(
      join(dir, "runuser"),
      `#!/bin/sh
[ "$*" = "-u postgres -- pg_dumpall -U ugreen -h /var/run/postgresql -p 5432" ] || exit 2
[ "$MODE" = empty ] && exit 0
echo 'SELECT 1;'
[ "$MODE" = ok ]
`,
      { mode: 0o700 },
    );
    const dump = (mode: string) =>
      spawnSync("bash", [script], {
        cwd: dir,
        env: { ...process.env, PATH: dir + ":" + process.env.PATH, MODE: mode },
      });
    for (const mode of ["partial", "empty"]) {
      expect(dump(mode).status).toBe(1);
      expect(existsSync(join(dir, "postgres.sql"))).toBe(false);
      expect(existsSync(join(dir, "postgres.sql.partial"))).toBe(false);
    }
    expect(dump("ok").status).toBe(0);
    expect(readFileSync(join(dir, "postgres.sql"), "utf8")).toBe("SELECT 1;\n");
  }));

test("skip requires explicit selection and verified local PostgreSQL storage", () =>
  temporary(async (dir) => {
    const { livePayload } = await import("@/backup/commands/live/live");
    const { parseArgs } = await import("hacksh");
    const { liveCommand } = await import("@/backup/commands/live");
    expect(
      (await parseArgs(liveCommand, [], { env: { MARS_BACKUP_LIVE_SKIP_POSTGRES: "true" } })).args
        .skipPostgres,
    ).toBe(false);
    expect((await parseArgs(liveCommand, ["--skip-postgres"])).args.skipPostgres).toBe(true);
    const payload = livePayload("/dev/nvme0n1", true);
    expect(payload).not.toContain("pg_dumpall");
    expect(spawnSync("bash", ["-n"], { input: payload }).status).toBe(0);
    const script = readFileSync(
      join(import.meta.dirname, "../backup/commands/live/scripts/check-postgres.sh"),
      "utf8",
    )
      .replace("data=/usr/ugreen/etc/psql", 'data="$FIXTURE"')
      .replaceAll("/overlay/upper$path", "$path");
    const mock = `
runuser() { echo "$FIXTURE"; }
readlink() { echo "$2"; }
findmnt() {
  case "$2" in
    TARGET,FSTYPE) echo '/ overlay';;
    OPTIONS) echo 'rw,upperdir=/overlay/upper';;
    SOURCE) echo /dev/nvme0n1p7;;
    TARGET) echo /; echo "$EXTRA";;
  esac
}
lsblk() { echo "$DISK"; }
`;
    const check = (disk = "/dev/nvme0n1", extra = "") =>
      spawnSync("bash", ["-c", mock + script], {
        env: { ...process.env, OS_DEVICE: "/dev/nvme0n1", FIXTURE: dir, DISK: disk, EXTRA: extra },
      });
    for (const name of ["base", "global", "pg_wal", "pg_tblspc"]) mkdirSync(join(dir, name));
    const normal = check();
    expect(normal.status, normal.stderr.toString()).toBe(0);
    expect(check("/dev/sda").status).not.toBe(0);
    expect(check(undefined, dir + "/pg_wal").status).not.toBe(0);
    renameSync(join(dir, "pg_wal"), join(dir, "external"));
    symlinkSync(join(dir, "external"), join(dir, "pg_wal"));
    expect(check().status).not.toBe(0);
    unlinkSync(join(dir, "pg_wal"));
    mkdirSync(join(dir, "pg_wal"));
    writeFileSync(join(dir, "pg_tblspc", "123"), "");
    expect(check().status).not.toBe(0);
  }));
