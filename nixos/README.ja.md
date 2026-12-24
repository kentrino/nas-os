[English](README.md)

# mars の NixOS 構成

本番の設定はこの flake で管理する。初回導入は [Phase 4](../migrate/src/install/README.ja.md)、既存データの接続は [Phase 5](../migrate/src/storage/README.ja.md) を参照。

| パス | 役割 |
| --- | --- |
| `hosts/mars/default.nix` | ホスト、ハードウェア、モジュール、ストレージの段階 |
| `hosts/mars/disk.nix` | 検証済み by-id で指定する内蔵 NVMe のみ |
| `hosts/mars/admin.sops.json` | 暗号化済み SSH 管理者公開鍵 |
| `hosts/mars/kentrino.sops.json` | kentrino の暗号化済み SSH 公開鍵 |
| `modules/networking/` | 有線 DHCP とファイアウォール |
| `modules/services/access.nix` | SSH、SOPS |
| `modules/storage/` | 既存ミラーの組み立てとマウント |

`hosts/mars/os-device.local` は信頼できる Mac から復元する。`hosts/mars/storage.local.json` は Phase 5 で検証済みバックアップから生成する。Git 管理外なのは `os-device.local` のみ。`storage.local.json` は Git 管理下にある。[適用手順](../AGENTS.md)を参照。秘密鍵は flake の外に保管する。[鍵の管理](../docs/keys.md) を参照。

このディレクトリでローカルファイルを含む path flake を指定し、実機に適用せず評価する。

```sh
nix flake check --no-build --all-systems --no-update-lock-file "path:$PWD"
nix eval --json "path:$PWD#nixosConfigurations.mars.config.mars.storage.enable"
```

ストレージの段階を変更するときは、ローカル設定を含むこのディレクトリを導入済みサーバーに用意する。サーバー側で `sudo nixos-rebuild boot --flake "path:$PWD#mars"` を実行して結果を確認し、保守時間に再起動する。稼働中の RAID のモード切替やインストーラーの再実行は避ける。
