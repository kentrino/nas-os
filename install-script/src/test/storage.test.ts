import { execFileSync, spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";
import { cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { flake, text } from "@/lib/io";
import { inventory } from "@/backup/commands/verify/verify";
import { generate } from "@/storage/prepare";
import { fixture, temporary } from "./fixtures";

const select = `c: {
  drv = c.system.build.toplevel.drvPath;
  lvm = c.services.lvm.enable;
  initrdLvm = c.boot.initrd.services.lvm.enable;
  swraid = c.boot.swraid.enable;
  disks = builtins.attrNames c.disko.devices.disk;
  mounts = map (m: m.options) (builtins.filter
    (m: builtins.elem m.where [ "/volume1" "/volume2" ]) c.systemd.mounts);
  service = c.systemd.services.mars-storage.serviceConfig.ExecStart or "";
  lvmConf = c.environment.etc."lvm/lvm.conf".text;
}`;

test.runIf(process.env.MARS_TEST_NIX === "1")(
  "Nix storage activation",
  async () =>
    temporary(async (dir) => {
      const copy = join(dir, "nixos");
      cpSync(flake, copy, {
        recursive: true,
        filter: (path) => !/\/(storage\.local\.json|result[^/]*)$/.test(path),
      });
      const host = join(copy, "hosts/mars");
      const config = join(host, "default.nix");
      const local = join(host, "storage.local.json");
      const source = text(config);
      function stage(enabled: boolean, readOnly: boolean) {
        writeFileSync(
          config,
          source
            .replace(/(mars\.storage = \{\s+enable = )(true|false);/, "$1" + enabled + ";")
            .replace(/readOnly = (true|false);/, "readOnly = " + readOnly + ";"),
        );
      }
      function evaluate(expectFailure = false) {
        const result = spawnSync("nix", [
          "eval",
          "--no-update-lock-file",
          "--json",
          `path:${copy}#nixosConfigurations.mars.config`,
          "--apply",
          select,
        ]);
        if (expectFailure) {
          expect(result.status).not.toBe(0);
          expect(result.stderr.toString()).toContain("two distinct verified RAID1");
          return;
        }
        if (result.status !== 0) throw new Error(result.stderr.toString());
        const cfg = JSON.parse(result.stdout.toString());
        expect(cfg).toMatchObject({ swraid: false, initrdLvm: false, disks: ["os"] });
        return cfg;
      }
      stage(false, true);
      expect(evaluate()).toMatchObject({ lvm: false, mounts: [], service: "" });
      stage(true, true);
      evaluate(true);
      const { disks, report } = fixture();
      const volumes = generate(disks, disks, inventory(report));
      writeFileSync(local, JSON.stringify(volumes));
      const ro = evaluate();
      expect(ro).toMatchObject({ lvm: true, mounts: ["nofail,ro,noload", "nofail,ro,noload"] });
      expect(ro.service.endsWith(" ro")).toBe(true);
      expect(ro.lvmConf).toContain("read_only_volume_list");
      stage(true, false);
      const rw = evaluate();
      expect(rw).toMatchObject({ lvm: true, mounts: ["nofail,rw", "nofail,rw"] });
      expect(rw.service.endsWith(" rw")).toBe(true);
      expect(rw.lvmConf).not.toContain("read_only_volume_list");

      const mock = join(dir, "activate.sh");
      writeFileSync(
        mock,
        text(join(copy, "modules/storage/activate.sh")).replace("-b $dev", "-n $dev"),
      );
      for (const [mode, mismatch] of [
        ["ro", false],
        ["rw", true],
        ["rw", false],
      ] as const) {
        const log = join(dir, mode + "-" + mismatch + ".log");
        const env = { ...process.env, LOG: log, ACTIVATION: mock, MISMATCH: mismatch ? "1" : "" };
        const activate = () =>
          execFileSync(
            "bash",
            [join(import.meta.dirname, "../storage/mock-activation.sh"), local, mode],
            {
              env,
              stdio: "pipe",
            },
          );
        if (mismatch) expect(activate).toThrow();
        else activate();
        const commands = text(log).split("\n");
        const count = (action: string) => commands.filter((x) => x === action).length;
        expect(count("assemble")).toBe(2);
        expect(count("lock")).toBe(mode === "ro" ? 4 : 0);
        expect(count("promote")).toBe(mode === "rw" && !mismatch ? 2 : 0);
      }
      volumes.volume2.array = volumes.volume1.array;
      writeFileSync(local, JSON.stringify(volumes));
      evaluate(true);
      console.log(
        "PASS disabled, read-only, read-write, missing/duplicate inventory and wrong UUID",
      );
    }),
  180_000,
);
