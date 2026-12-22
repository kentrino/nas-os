[English](README.md)

# Phase 4 — mars の NixOS インストール準備

このフェーズでは構成と復旧手段を確認する。`../mars.ts check` はインストーラーを起動しない。**disko を実行すると内蔵 NVMe の UGOS と全パーティションが消える。** チェックは手動で実行するもので、直接 disko を実行した場合の保護機能ではない。

## NVMe の識別

`../../../nixos/hosts/mars/os-device.local` に内蔵 NVMe の `/dev/disk/by-id/nvme-eui.…` を 1 行で保存する。この Mac では設定済み。Git 管理外のため、別の Mac では信頼できる控えから復元する。レスキュー環境で `ls -l /dev/disk/by-id/nvme-eui.*` を確認し、容量・シリアルと照合する。パーティションのリンクは使わない。ローカル設定を含めるため、Nix コマンドは `nixos/` で `path:$PWD` を使う。バックアップには固有 ID が記録される。

## 構成案

- NixOS 26.05、x86_64-linux、UEFI、systemd-boot。内蔵 `/dev/disk/by-id/nvme-eui.…` のみを GPT、EFI 1 GiB、残り ext4 のルートにする。ディスク暗号化と swap は未設定。
- ホスト名は `mars`、有線 DHCP、Asia/Tokyo。SSH は root の公開鍵認証だけを許可する。初回は管理用 LAN で起動する。
- 既存の HDD と RAID はこのフェーズでは使わない。RAID の自動組み立てを抑止する。
- 本番用の [age 鍵](../../../docs/keys.md) で暗号化した SSH 公開鍵を sops-nix が `/run/secrets/mars-admin` に復号する。

## Mac での確認

このディレクトリで Node.js 24 と pnpm、Nix（flakes 有効）、SOPS、SSH、zstd、tar を使う。必要に応じて `SOPS_BIN` に実行ファイルを指定する。

```sh
../mars.ts check config
../mars.ts test
```

構成の評価と Mac の鍵の照合、模擬テストを行う。Linux のビルドや実機の起動テストは別途必要。

## 準備と緊急 SSH 鍵

[Phase 0](../backup/README.ja.md#live) の設定退避と [Phase 3](../backup/README.ja.md#disk) の Level 2 検証を完了する。共有データは別途保全する。以下のディレクトリ名と IP は実際の値に置き換える。

```sh
live=../../../backup/PHASE0_DIRECTORY
image=../../../backup/nvme-YYYYMMDDTHHMMSSZ
../mars.ts backup verify "$live" "$image"
```

Mac に P3 を複製しない場合は、レスキュー起動中に以下を実行する。P0 は Mac で検査し、RAID 照合とイメージ検証は NAS 上で行う。下のインストール手順では `image` に同じ取得名を指定し、`install` に `--usb` を追加する。USB が唯一の復元用コピーになる。

```sh
ip=192.168.0.191
image=nvme-YYYYMMDDTHHMMSSZ
../mars.ts backup verify "$live" "$image" --usb-ip "$ip"
```

両バックアップのハッシュ、全収集項目の成功、NVMe の識別・展開サイズ・元ディスクの SHA-256 を確認する。RAID1 は 2 組のアレイ UUID、4 台のメンバー UUID、ペア、パーティション容量、役割 0/1 を照合する。イベント数は別途確認する。旧形式のバックアップは取り直す。

初回だけ、パスフレーズを設定して通常の鍵と異なる緊急鍵を作り、別媒体にも安全に保管する。既存の鍵は上書きしない。

```sh
ssh-keygen -t ed25519 -f ../../../secrets/mars-recovery
```

## インストール前チェック

NAS を停止し、ベイ位置を記録して HDD 4 台と他のストレージを外す。内蔵 NVMe とレスキュー USB だけで UEFI 起動し、[Phase 1](../../../p1-rescue-usb/README.ja.md) の手順でホスト鍵を確認する。

```sh
ip=192.168.0.191
../mars.ts check rescue "$ip"
../mars.ts install "$ip" "$live" "$image"
```

既定は検査のみ。構成、両バックアップ、緊急鍵、USB 起動元と UEFI、NVMe の識別・使用状態、他ディスクの有無を確認する。検査が失敗したら停止する。

**次の操作で UGOS は消える。** 導入時に限り上記コマンド末尾に `--erase-nvme` を追加し、端末で `ERASE MARS NVME` と入力する。確認後に接続先を再検査する。直接 disko や nixos-anywhere を起動すると検査を迂回する。自動再起動はしない。

本番用 age 鍵と緊急用 SSH 公開鍵は一時ディレクトリから `--extra-files` で配置する。SSH 秘密鍵は Mac に残す。インストール後は HDD を外したまま USB を抜いて内蔵ディスクを起動し、コンソールで新しいホスト鍵を照合する。SSH が起動していれば SOPS が失敗しても次の鍵で入れる。

```sh
ssh -i ../../../secrets/mars-recovery -o IdentitiesOnly=yes -o HostKeyAlias=mars-nixos "root@$ip"
```

SSH 自体が起動しない場合はレスキュー USB から再起動し、本番の `/var/lib/sops-nix/key.txt` を確認する。通常鍵と緊急鍵の接続、マウント、再起動を検証してから HDD の移行に進む。緊急鍵の失効には NAS 上の `/var/lib/mars-recovery/authorized_keys` も更新する。

インストール時は [本番 flake](../../../nixos/README.ja.md) でストレージを無効にする。NVMe 起動を確認してから [Phase 5](../storage/README.ja.md) に進む。
