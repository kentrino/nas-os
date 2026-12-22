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
      function stage(enabled: boolean, writable: string[]) {
        writeFileSync(
          config,
          source
            .replace(/(mars\.storage = \{\s+enable = )(true|false);/, "$1" + enabled + ";")
            .replace(
              /writableVolumes = .*;/,
              "writableVolumes = [ " + writable.map((v) => JSON.stringify(v)).join(" ") + " ];",
            ),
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
      stage(false, []);
      expect(evaluate()).toMatchObject({ lvm: false, mounts: [], service: "" });
      stage(true, []);
      evaluate(true);
      const { disks, report } = fixture();
      const volumes = generate(disks, disks, inventory(report));
      writeFileSync(local, JSON.stringify(volumes));
      const ro = evaluate();
      expect(ro).toMatchObject({
        lvm: true,
        mounts: [
          "nofail,ugos,ro,noload,nodev,nosuid,noexec",
          "nofail,ugos,ro,noload,nodev,nosuid,noexec",
        ],
      });
      expect(ro.service.endsWith(" ro ro")).toBe(true);
      expect(ro.lvmConf).toContain("read_only_volume_list");
      stage(true, ["volume2"]);
      const mixed = evaluate();
      expect(mixed.service.endsWith(" ro rw")).toBe(true);
      expect(mixed.mounts).toEqual([ro.mounts[0], "nofail,ugos,rw,nodev,nosuid,noexec"]);
      expect(mixed.lvmConf).toContain("ug_test_pool1/volume1");
      expect(mixed.lvmConf).not.toContain("ug_test_pool2/volume2");
      stage(true, ["volume1", "volume2"]);
      const rw = evaluate();
      expect(rw).toMatchObject({
        lvm: true,
        mounts: ["nofail,ugos,rw,nodev,nosuid,noexec", "nofail,ugos,rw,nodev,nosuid,noexec"],
      });
      expect(rw.service.endsWith(" rw rw")).toBe(true);
      expect(rw.lvmConf).not.toContain("read_only_volume_list");

      const mock = join(dir, "activate.sh");
      writeFileSync(
        mock,
        text(join(copy, "modules/storage/activate.sh")).replace("-b $dev", "-n $dev"),
      );
      for (const [mode, second, mismatch] of [
        ["ro", "ro", false],
        ["ro", "rw", false],
        ["ro", "rw", true],
        ["rw", "rw", true],
        ["rw", "rw", false],
      ] as const) {
        const log = join(dir, mode + second + "-" + mismatch + ".log");
        const env = { ...process.env, LOG: log, ACTIVATION: mock, MISMATCH: mismatch ? "1" : "" };
        const activate = () =>
          execFileSync(
            "bash",
            [join(import.meta.dirname, "../storage/mock-activation.sh"), local, mode, second],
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
        expect(count("lock")).toBe([mode, second].filter((m) => m === "ro").length * 2);
        expect(count("promote volume1")).toBe(mode === "rw" && !mismatch ? 1 : 0);
        expect(count("promote volume2")).toBe(second === "rw" && !mismatch ? 1 : 0);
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
