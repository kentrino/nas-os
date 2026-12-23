[English](README.md)

# mars

UGREEN NAS（`mars`）の NixOS 構成リポジトリ。

## 構成

| パス | 役割 |
| --- | --- |
| [`nixos/`](nixos/README.ja.md) | `mars` の本番 NixOS flake |
| [`AGENTS.md`](AGENTS.md) | ステージング・デプロイ・検証・復旧の運用ランブック |
| [`docs/keys.md`](docs/keys.md) | age / SOPS 鍵の管理手順 |
| [`docs/issues/ugos-directories.md`](docs/issues/ugos-directories.md) | `/volume1` 上の旧 UGOS ディレクトリ保護に関するメモ |
| [`migrate/`](migrate/README.ja.md) | 初回の UGOS → NixOS 移行用 CLI、レスキュー USB flake、Nix ストレージ回帰テスト |

## 検証コマンド

```sh
(cd nixos && nix flake check --no-build --all-systems --no-update-lock-file "path:$PWD")
(cd migrate && MARS_TEST_NIX=1 pnpm check)
```

デプロイや実機確認の手順は [`AGENTS.md`](AGENTS.md) を参照してください。
