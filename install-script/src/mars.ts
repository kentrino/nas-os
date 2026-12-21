#!/usr/bin/env bun
import { usb } from "./usb";
import { defineCommand, runMain } from "hacksh@0.34.0";
import { z } from "zod@4.6.7";

import { download } from "./download";
import { checkConfig, checkRescue } from "./check";
import { backupLive } from "./backup/live";
import { build } from "./build";
import { backupDisk } from "./backup/disk";
import { install } from "./install";
import { verifyBackup } from "./backup/verify";
import { prepareStorage } from "./storage/prepare";

const ip = z.ipv4().meta({ title: "RESCUE_IP" });
const live = z.string().min(1).meta({ title: "PHASE0_DIR" });
const image = z.string().min(1).meta({ title: "PHASE3_DIR" });
const pair = z.object({ positionals: z.tuple([live, image]) });
const installArgs = z.object({
  positionals: z.tuple([ip, live, image]),
  eraseNvme: z.boolean().default(false).meta({ env: false, description: "内蔵 NVMe を消去して導入する（端末で再確認）" }),
});

export const main = defineCommand({
  name: "mars",
  description: "mars のバックアップと NixOS 導入",
  subCommands: {
    usb,
    test: defineCommand({
      description: "模擬データで検証（実機操作なし）",
      args: z.object({ nix: z.boolean().default(false).meta({ description: "Nix の3段階の構成評価も行う" }) }),
      async run({ args }) {
        await import("./test/cli");
        if (args.nix) await import("./test/storage");
      },
    }),
    check: defineCommand({
      description: "P4 インストール前の個別検査",
      subCommands: {
        config: defineCommand({ description: "Nix 構成と SSH 管理鍵を照合", run: checkConfig }),
        rescue: defineCommand({
          description: "レスキュー USB と NVMe を確認",
          args: z.object({ positionals: z.tuple([ip]) }),
          run: ({ args }) => checkRescue(args.positionals[0]),
        }),
      },
    }),
    build: defineCommand({
      description: "P1 レスキュー ISO をビルドして暗号化",
      run: build,
    }),
    download,
    backup: defineCommand({
      description: "UGOS のバックアップと検証",
      subCommands: {
        live: defineCommand({
          description: "P0 稼働中の設定を取得",
          run: backupLive,
        }),
        disk: defineCommand({
          description: "P3 SSH 経由で Mac に NVMe を取得・再開",
          args: z.object({ positionals: z.tuple([ip, z.string().min(1).optional().meta({ title: "INCOMPLETE_DIR" })]) }),
          run({ args }) {
            const [host, resume] = args.positionals;
            return backupDisk(host, resume);
          },
        }),
        verify: defineCommand({
          description: "P0 と P3 のバックアップを照合",
          args: pair,
          async run({ args }) {
            await verifyBackup(...args.positionals);
          },
        }),
      },
    }),
    install: defineCommand({
      description: "P4 NixOS インストール（既定は検査のみ）",
      args: installArgs,
      run: ({ args }) => install(...args.positionals, args.eraseNvme),
    }),
    storage: defineCommand({
      description: "P5 ストレージ情報を生成（有効化なし）",
      args: pair,
      run: ({ args }) => prepareStorage(...args.positionals),
    }),
  },
});

if (import.meta.main) {
  process.umask(0o077);
  await runMain(main);
}
