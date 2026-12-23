[English](README.md)

# Phase 5 — 既存の RAID1 を段階的に接続する

[Phase 4](../install/README.ja.md) で NVMe 単体の起動と SSH を確認してから進む。HDD 上の重要なファイルは別途保全する。

## 1. 識別情報を生成する

Mac のこのディレクトリで両引数を実際のバックアップ先に置き換える。

```sh
../mars.ts storage ../../../backup/PHASE0_DIRECTORY ../../../backup/nvme-YYYYMMDDTHHMMSSZ
```

Phase 4 のバックアップ検査を再実行し、Phase 0 の LVM と ext4 を Phase 3 の RAID メンバーに PARTUUID で対応付ける。出力は `../../../nixos/hosts/mars/storage.local.json`。既存ファイルは上書きしない。2 組のアレイ UUID、各メンバーの UUID・容量・役割、マウント先とファイルシステム UUID を元の記録と照合する。未対応のレイアウトでは中止する。

## 2. 次回起動の設定を選ぶ

[ホスト設定](../../../nixos/hosts/mars/default.nix) の `mars.storage` を編集し、[本番構成の手順](../../../nixos/README.ja.md) で次回起動に反映する。

| enable | writableVolumes | 動作 |
| --- | --- | --- |
| false | `[]` | 初期状態。データ用 RAID、LVM とマウントを無効化 |
| true | `[]` | 既存メンバーを読み取り専用にし、RAID と LV も読み取り専用で開始。ext4 は `ugos,ro,noload,nodev,nosuid,noexec` |
| true | `[ "volume2" ]` | 照合後に volume2 のみ `ugos,rw,nodev,nosuid,noexec` でマウント。volume1 は読み取り専用。 |
| true | `[ "volume1" "volume2" ]` | 照合後に両方を読み書き可能にする。SMB の書き込み先は共有設定で制限する。 |

最初は読み取り専用を選ぶ。電源を切って HDD を元のベイに戻し、起動する。disko は使わない。自動検出による組み立てと LVM 自動有効化は抑止し、専用サービスで対象を限定する。

## 3. NAS で確認する

```sh
systemctl status mars-storage.service volume1.mount volume2.mount
journalctl -b -u mars-storage.service
cat /proc/mdstat
lsblk -o NAME,TYPE,SIZE,RO,UUID,MOUNTPOINTS
findmnt --mountpoint /volume1
findmnt --mountpoint /volume2
```

2 組とも `[UU]` で、対象のメンバー・アレイ・LV が読み取り専用、両マウント先が想定したデータであることを確認する。`noload` ではジャーナルを再生しないため、異常終了後の内容は不整合の可能性がある。異常時は書き込みを許可せず、ログとバックアップを調べる。失敗時には一部のデバイスが有効なまま残る場合がある。サービスの強制再実行や RAID の作成・強制組み立ては行わない。

## UGOS の ext4

[ビルド定義](../../../nixos/modules/storage/ugos.nix) は稼働カーネルに対応する ext4 モジュールと管理用 e2fsprogs をビルドする。`ugos` マウントオプションを指定した場合に限り、ext4 は互換性検査で `0x20000000` を無視する。ディスク上のビットは保持される。カーネル更新時は起動前に新しいモジュールが initrd に含まれることを確認する。

独自 ACL の扱いや書き込み時の互換性は未保証。`writableVolumes` の既定値は空で、指定したボリュームだけに書き込みを許可する。SMB の読み取り専用設定は独立している。
