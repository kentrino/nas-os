[English](README.md)

# mars 移行ツール

`mars` の初回 UGOS → NixOS 移行用 CLI とレスキュー ISO 用 flake。移行後の本番運用は [`nixos/`](../nixos/README.ja.md) および [`AGENTS.md`](../AGENTS.md) を参照。

Pleiades を使う場合は [専用 USB の作成と直接バックアップ](src/usb/README.ja.md) に従う。Etcher で書き込むと Backup 領域も消える。

Node.js 24.2 以上と pnpm 10.33.2 を用意し、`migrate/` 直下で `pnpm install --frozen-lockfile`、`pnpm mars --help` の順に実行する。各フェーズの前提条件と[鍵の構成](../docs/keys.md)を確認する。

| Phase | コマンド | 目的 |
| --- | --- | --- |
| [P0](src/backup/README.ja.md#live) | `pnpm mars backup live` | 稼働中の UGOS の設定を Mac に保存 |
| [P1](rescue-usb/README.ja.md) | `pnpm mars build` | Linux でレスキュー ISO をビルドして暗号化 |
| [P2](src/download/README.ja.md) | `pnpm mars download` | GitHub Actions から ISO を取得して復号 |
| [P3](src/usb/README.ja.md) | `pnpm mars usb inspect` / `prepare` / `capture` | 専用 USB の作成と、NVMe イメージの USB 直接取得 |
| [P4](src/install/README.ja.md) | `pnpm mars check rescue IP` / `pnpm mars install IP` | インストール前の検査（既定では消去しない） |
| [P5](src/storage/README.ja.md) | `pnpm mars storage PHASE0_DIR PHASE3_DIR` | RAID の識別情報を生成（有効化は別途） |

**P4 のインストールは UGOS と内蔵 NVMe の全データを消去する。** P0 と P3 を検証し、HDD を外してから P4 の手順に進むこと。

以下は NAS に接続せず実行できる。最後は実際のバックアップを読む。

```sh
pnpm mars test --nix
pnpm mars check config
pnpm mars backup verify PHASE0_DIR PHASE3_DIR
```

## 開発

`migrate/` は独立した `@ugreen/mars` パッケージ。TypeScript の `@/` は `migrate/src/` を指す。
`pnpm check` で Vite+ の lint・整形チェック、型チェック、Vitest を実行する。個別には `pnpm lint`、`pnpm fmt:check`、`pnpm typecheck`、`pnpm test` を使う。`pnpm fmt` で整形する。
Nix 構成の検証も行う場合は `MARS_TEST_NIX=1 pnpm check` または `pnpm mars test --nix` を実行する。
