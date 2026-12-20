[English](README.md)

# Phase 4 — mars の NixOS インストール準備

このフェーズでは構成と復旧手段を確認する。`check.sh` はインストーラーを起動しない。**disko を実行すると内蔵 NVMe の UGOS と全パーティションが消える。** チェックは手動で実行するもので、直接 disko を実行した場合の保護機能ではない。

## NVMe の識別

`os-device.local` に内蔵 NVMe の `/dev/disk/by-id/nvme-eui.…` を 1 行で保存する。この Mac では設定済み。Git 管理外のため、別の Mac では信頼できる控えから復元する。レスキュー環境で `ls -l /dev/disk/by-id/nvme-eui.*` を確認し、容量・シリアルと照合する。パーティションのリンクは使わない。Phase 4 の Nix コマンドはこのローカルファイルを含めるため、Phase 4 ディレクトリで `path:$PWD` を使う。バックアップには固有 ID が記録される。

## 構成案

- NixOS 26.05、x86_64-linux、UEFI、systemd-boot。内蔵 `/dev/disk/by-id/nvme-eui.…` のみを GPT、EFI 1 GiB、残り ext4 のルートにする。ディスク暗号化と swap は未設定。
- ホスト名は `mars`、有線 DHCP、Asia/Tokyo。SSH は root の公開鍵認証だけを許可する。初回は管理用 LAN で起動する。
- 既存の HDD と RAID はこのフェーズでは使わない。RAID の自動組み立てを抑止する。
- 本番用の [age 鍵](../docs/keys.md) で暗号化した SSH 公開鍵を sops-nix が `/run/secrets/mars-admin` に復号する。

## Mac での確認

このディレクトリで Nix（flakes 有効）、SOPS、SSH、jq、zstd、shasum を使う。必要に応じて `SOPS_BIN` に実行ファイルを指定する。

```sh
./check.sh config
./test.sh
```

構成の評価と Mac の鍵の照合、模擬テストを行う。Linux のビルドや実機の起動テストは別途必要。

1. [Phase 0](../p0-ugos-backup/README.ja.md) の全項目を確認し、共有データも別媒体に保全する。[Phase 3](../p3-disk-backup/README.ja.md) の実際のディレクトリ名を指定する。

   ```sh
   ./check.sh backup ../backup/nvme-YYYYMMDDTHHMMSSZ
   ```

   3 ファイルの SHA-256、NVMe の容量、RAID メンバー数、展開サイズを確認する。RAID の UUID と役割を目視で照合し、予備ディスクで復旧を試す。

2. 電源を切り、ベイ位置を記録して HDD 4 台と他のストレージを外す。内蔵 NVMe とレスキュー USB だけで UEFI 起動する。[Phase 1](../p1-rescue-usb/README.ja.md) の手順で SSH ホスト鍵を再確認し、実際の IP を指定する。

   ```sh
   ./check.sh rescue 192.168.0.191
   ```

   Phase 3 のシリアル・容量・使用状態の確認に加え、UEFI、USB 起動元、余分なディスクの有無を SSH 経由で確認する。

## インストール時の引き継ぎ

ここで止める。実行直前にディスクと復旧手段を再確認する。インストーラーのヘルプは `nix run "path:$PWD#installer" -- --help` で参照できる。

実際の導入時は [nixos-anywhere](https://github.com/nix-community/nixos-anywhere/blob/main/docs/howtos/secrets.md) の対象をこの flake の `mars`、ビルド先を Linux にする。`--extra-files` 用の非公開一時ディレクトリをリポジトリ外に作り、`../secrets/sops.key` だけをその下の `var/lib/sops-nix/key.txt` に権限 600 で配置する。**初回の有効化前にこの鍵がないと SSH ログインできない。** 秘密鍵を Nix ストア、Git、レスキュー ISO に含めない。

初回起動後は HDD を外したままコンソールでホスト鍵の指紋を確認し、`HostKeyAlias=mars-nixos` で接続してルートと EFI のマウント、再起動、SSH を検証する。
