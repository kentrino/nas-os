[English](README.md)

# mars

Pleiades を使う場合は [専用 USB の作成と直接バックアップ](install-script/src/usb/README.ja.md) に従う。Etcher で書き込むと Backup 領域も消える。

Node.js 24.2 以上と pnpm 10.33.2 を用意し、リポジトリ直下で `pnpm install --frozen-lockfile`、`pnpm mars --help` の順に実行する。各フェーズの前提条件と[鍵の構成](docs/keys.md)を確認する。

| 手順 | コマンド | 動作 |
|---|---|---|
| [P0](install-script/src/backup/README.ja.md#live) | `./install-script/src/mars.ts backup live` | 稼働中の UGOS の設定を Mac に保存 |
| [P1](p1-rescue-usb/README.ja.md) | `./install-script/src/mars.ts build` | Linux でレスキュー ISO をビルドして暗号化 |
| [P2](install-script/src/download/README.ja.md) | `./install-script/src/mars.ts download` | GitHub Actions から ISO を取得して復号 |
| [P3](install-script/src/backup/README.ja.md#disk) | `./install-script/src/mars.ts backup disk IP [INCOMPLETE_DIR]` | USB 起動後に NVMe を取得・再開し、Level 2 まで検証 |
| [P4](install-script/src/install/README.ja.md) | `./install-script/src/mars.ts install IP PHASE0_DIR PHASE3_DIR` | インストール前の検査（既定では消去しない） |
| [P5](install-script/src/storage/README.ja.md) | `./install-script/src/mars.ts storage PHASE0_DIR PHASE3_DIR` | RAID の識別情報を生成（有効化は別途） |

**P4 で実際にインストールすると UGOS と内蔵 NVMe の全データが消える。** P0 と P3 を照合し、HDD を取り外してから P4 の手順に従う。

以下は NAS に接続せずに実行できる。最後のコマンドでは実際のバックアップを読み取る。

```sh
./install-script/src/mars.ts test --nix
./install-script/src/mars.ts check config
./install-script/src/mars.ts backup verify PHASE0_DIR PHASE3_DIR
```


## 開発

`install-script` は pnpm ワークスペースの `@ugreen/mars`。TypeScript の `@/` は `install-script/src/` を指す。
`pnpm check` で Vite+ の lint・整形チェック、型チェック、Vitest を実行する。個別には `pnpm lint`、`pnpm fmt:check`、`pnpm typecheck`、`pnpm test` を使う。`pnpm fmt` で整形する。
Nix 構成の検証も行う場合は `pnpm mars test --nix` を実行する。
